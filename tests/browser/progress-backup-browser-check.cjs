const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs');
const { createServer } = require('../../server.cjs');

const PROGRESS_KEYS = [
  'tram-on-tap-v1',
  'tram-on-tap-study-goals-v1',
  'tram-on-tap-bookmarks-v1'
];
const VIEWPORTS = [320, 375, 414, 768, 1024, 1280, 1440];
const FIXTURE_SCRIPT = String.raw`(() => {
  const E = globalThis.QuizEngine, L = globalThis.StudyLibrary;
  if (!E || !L || !globalThis.QUESTION_PART_12 || !globalThis.QUESTION_PART_3 || !globalThis.QUESTION_PART_45) {
    throw new Error('Quiz engine and question seed modules must be loaded before browser fixture setup.');
  }
  const library = L.createDefault([...QUESTION_PART_12, ...QUESTION_PART_3, ...QUESTION_PART_45], E.CHAPTERS);
  L.mergeBugReportWeek7(library, globalThis.QUESTION_PART_7 || []);
  const primary = library.subjects[0];
  const secondaryId = 'progress-backup-subject';
  const secondary = {
    id: secondaryId,
    name: 'Môn phụ cho kiểm tra sao lưu',
    code: 'PB',
    description: 'Môn thứ hai trong fixture browser.',
    chapters: [{ id: 1, title: 'Chương phụ', short: 'Chương phụ', detail: '', color: 'sage' }]
  };
  const sourceQuestions = library.questions.filter(q => q.subjectId === primary.id && q.chapter === 1).slice(0, 3);
  if (sourceQuestions.length < 3) throw new Error('The seed library needs at least three questions in chapter 1.');
  library.subjects.push(secondary);
  library.questions.push(...sourceQuestions.map((q, i) => ({
    ...JSON.parse(JSON.stringify(q)),
    id: 'progress-backup-q-' + (i + 1),
    subjectId: secondaryId,
    question: q.question + ' (môn phụ ' + (i + 1) + ')'
  })));
  library.exams = library.exams.filter(exam => exam.subjectId === primary.id);
  L.validate(library);

  function attempt(subject, seed, now, label) {
    const a = E.makeAttempt(library.questions, {
      seed, mode: 'practice', chapter: 1, now, subjectId: subject.id,
      subjectName: subject.name, chapters: subject.chapters, label
    });
    for (const [index, item] of a.questions.entries()) {
      const snapshot = a.questionSnapshots.find(q => q.id === item.id);
      if (index === 2) continue;
      a.answers[item.id] = index === 1 ? (snapshot.answer + 1) % 4 : snapshot.answer;
    }
    a.status = 'done';
    a.finishedAt = now + 45_000;
    return a;
  }
  const now = Date.now() - 120_000;
  const oldA = attempt(primary, 401, now, 'Bài cũ môn chính');
  const oldB = attempt(secondary, 402, now + 1, 'Bài cũ môn phụ');
  const active = E.makeAttempt(library.questions, {
    seed: 403, mode: 'practice', chapter: 1, now: now + 2, subjectId: primary.id,
    subjectName: primary.name, chapters: primary.chapters, label: 'Bài đang làm, không sao lưu'
  });
  const state = { active, history: [oldB, oldA], reviewId: oldA.id, subjectId: secondaryId };
  const goals = {
    [primary.id]: { questions: 17, minutes: 23 },
    [secondaryId]: { questions: 29, minutes: 31 }
  };
  const bookmarks = {
    [primary.id]: [library.questions.find(q => q.subjectId === primary.id).id],
    [secondaryId]: library.questions.filter(q => q.subjectId === secondaryId).map(q => q.id)
  };
  const restoredA = attempt(primary, 411, now + 3, 'Bài khôi phục môn chính');
  const restoredB = attempt(secondary, 412, now + 4, 'Bài khôi phục môn phụ');
  const imported = {
    format: 'tram-on-tap-progress',
    version: 1,
    exportedAt: new Date(now + 5).toISOString(),
    history: [restoredB, restoredA],
    goals: {
      [primary.id]: { questions: 37, minutes: 41 },
      [secondaryId]: { questions: 43, minutes: 47 }
    },
    bookmarks: {
      version: 1,
      subjects: {
        [primary.id]: library.questions.filter(q => q.subjectId === primary.id).slice(0, 2).map(q => q.id),
        [secondaryId]: library.questions.filter(q => q.subjectId === secondaryId).slice(1).map(q => q.id)
      }
    }
  };
  return { library, primaryId: primary.id, secondaryId, state, goals, bookmarks, imported, restoredA, restoredB };
})()`;

async function snapshotDirectory(root) {
  let info;
  try { info = await fs.lstat(root); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  if (info.isSymbolicLink()) return [{ path: '.', type: 'symlink', target: await fs.readlink(root) }];
  if (!info.isDirectory()) return [{ path: '.', type: 'file', hash: crypto.createHash('sha256').update(await fs.readFile(root)).digest('hex') }];
  const result = [];
  async function walk(directory, relative) {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const filename = path.join(directory, entry.name), rel = path.join(relative, entry.name);
      if (entry.isSymbolicLink()) result.push({ path: rel, type: 'symlink', target: await fs.readlink(filename) });
      else if (entry.isDirectory()) { result.push({ path: rel, type: 'directory' }); await walk(filename, rel); }
      else if (entry.isFile()) result.push({ path: rel, type: 'file', hash: crypto.createHash('sha256').update(await fs.readFile(filename)).digest('hex') });
      else result.push({ path: rel, type: 'other' });
    }
  }
  await walk(root, '');
  return result;
}

function chromeOptions() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:/Program Files/Google/Chrome/Application/chrome.exe'
  ].filter(Boolean);
  const executablePath = candidates.find(candidate => require('node:fs').existsSync(candidate));
  return executablePath ? { headless: true, executablePath } : { headless: true, channel: 'chrome' };
}

async function seedMode(page, mode, url) {
  await page.goto(url);
  await page.locator('h1').waitFor();
  return page.evaluate(async ({ mode, fixtureScript }) => {
    const fixture = (0, eval)(fixtureScript);
    if (mode === 'server') {
      const currentResponse = await fetch('/api/library', { cache: 'no-store' });
      assertResponse(currentResponse, 'Read server library');
      const current = await currentResponse.json();
      const saveResponse = await fetch('/api/library', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ library: fixture.library, expectedRevision: current.revision })
      });
      assertResponse(saveResponse, 'Seed isolated server library');
    } else {
      localStorage.setItem('tram-on-tap-library-v2', JSON.stringify(fixture.library));
    }
    localStorage.setItem('tram-on-tap-w07-applied', '1');
    localStorage.setItem('tram-on-tap-v1', JSON.stringify(fixture.state));
    localStorage.setItem('tram-on-tap-study-goals-v1', JSON.stringify(fixture.goals));
    localStorage.setItem('tram-on-tap-bookmarks-v1', JSON.stringify(fixture.bookmarks));
    return fixture;

    function assertResponse(response, label) {
      if (!response.ok) throw new Error(label + ' failed with HTTP ' + response.status + ': ' + response.statusText);
    }
  }, { mode, fixtureScript: FIXTURE_SCRIPT });
}

async function readStores(page) {
  return page.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), PROGRESS_KEYS);
}

async function readLibrary(page, mode) {
  if (mode === 'server') {
    const result = await page.evaluate(async () => {
      const response = await fetch('/api/library', { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not inspect isolated server library: HTTP ' + response.status);
      return response.json();
    });
    return result.library;
  }
  return page.evaluate(() => JSON.parse(localStorage.getItem('tram-on-tap-library-v2')));
}

async function expectError(page, label) {
  const message = await page.waitForFunction(() => {
    const toast = document.querySelector('#toast.visible');
    const alert = [...document.querySelectorAll('[role="alert"]')].find(element => !element.hidden && element.getClientRects().length);
    return (toast?.textContent || alert?.textContent || '').trim() || false;
  }, null, { timeout: 5000 }).then(handle => handle.jsonValue());
  assert(message, label + ' should show a user-visible validation or storage error');
  const visibleAlert = page.locator('[role="alert"]:visible').filter({ hasText: /.+/ }).first();
  if (await visibleAlert.count()) {
    assert.equal(await visibleAlert.evaluate(element => document.activeElement === element), true,
      label + ' should move keyboard focus to its inline error');
  }
  assert.doesNotMatch(await page.locator('#toast').innerText(), /đã khôi phục tiến độ học tập/i,
    label + ' must not display a restore-success message');
  assert.equal(await page.locator('#confirm-dialog[open]').count(), 0, label + ' must not open confirmation');
}

async function waitForManageData(page) {
  await page.waitForURL(url => url.hash === '#manage-data');
  await page.locator('a.nav-item[aria-current="page"][href="#manage-data"]').waitFor();
}

async function inputBackup(page, json, name = 'progress-backup.json') {
  await page.locator('input[name="progress-backup"]').setInputFiles({
    name, mimeType: 'application/json', buffer: Buffer.from(typeof json === 'string' ? json : JSON.stringify(json), 'utf8')
  });
  await page.locator('form[data-manage-form="import-progress"] button[type="submit"]').click();
}

async function assertNoHorizontalOverflow(page, width, dialogExpected) {
  const dimensions = await page.evaluate(() => {
    const dialog = document.querySelector('#confirm-dialog');
    const rect = dialog?.open ? dialog.getBoundingClientRect() : null;
    return {
      innerWidth,
      innerHeight,
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      dialogOpen: Boolean(dialog?.open),
      dialog: rect && { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
    };
  });
  assert(dimensions.documentWidth <= dimensions.innerWidth, 'document horizontal overflow at ' + width + 'px: ' + JSON.stringify(dimensions));
  assert(dimensions.bodyWidth <= dimensions.innerWidth, 'body horizontal overflow at ' + width + 'px: ' + JSON.stringify(dimensions));
  if (dialogExpected) {
    assert(dimensions.dialogOpen, 'confirmation dialog should be open at ' + width + 'px');
    assert(dimensions.dialog.left >= 0 && dimensions.dialog.right <= dimensions.innerWidth + 1,
      'confirmation dialog exceeds viewport at ' + width + 'px: ' + JSON.stringify(dimensions));
    assert(dimensions.dialog.top >= 0 && dimensions.dialog.bottom <= dimensions.innerHeight + 1,
      'confirmation dialog exceeds vertical viewport at ' + width + 'px: ' + JSON.stringify(dimensions));
  } else assert.equal(dimensions.dialogOpen, false);
}

async function runMode({ browser, mode, url }) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, acceptDownloads: true });
  let page;
  try {
    page = await context.newPage();
    const pageErrors = [];
    page.on('pageerror', error => pageErrors.push(error.message));
    const fixture = await seedMode(page, mode, url);
    await page.reload();
    await page.goto(url + '#manage-data');
    await waitForManageData(page);
    await page.locator('[data-manage-action="export-progress"]').waitFor();
    await page.locator('form[data-manage-form="import-progress"] input[name="progress-backup"]').waitFor();

    // Export verifies the public backup contract, immutable attempt snapshots, both subjects' settings, and no active attempt.
    const downloadEvent = page.waitForEvent('download');
    await page.locator('[data-manage-action="export-progress"]').click();
    const download = await downloadEvent;
    const exported = JSON.parse((await fs.readFile(await download.path())).toString('utf8'));
    assert.equal(exported.format, 'tram-on-tap-progress');
    assert.equal(exported.version, 2);
    const expectedLearning = await page.evaluate(history => StudyLearningState.migrate(history, []), fixture.state.history);
    assert.deepEqual(exported.learning, expectedLearning, 'v2 export includes migrated durable learning');
    assert.equal(new Date(exported.exportedAt).toISOString(), exported.exportedAt, 'exportedAt must be an ISO timestamp');
    assert.deepEqual(exported.history, fixture.state.history, 'export must preserve complete done attempt snapshots and answers');
    assert(exported.history.every(attempt => attempt.status === 'done' && Number.isFinite(attempt.finishedAt)));
    assert.equal(exported.history.some(attempt => attempt.id === fixture.state.active.id), false, 'active attempt must not be backed up');
    assert.equal(Object.hasOwn(exported, 'active'), false);
    assert.deepEqual(exported.goals, fixture.goals, 'export must include every subject goal');
    assert.deepEqual(exported.bookmarks, { version: 1, subjects: fixture.bookmarks }, 'export must include bookmarks from every subject');

    // A deliberate cancel and Escape both leave all three target stores byte-for-byte intact.
    const originalStores = await readStores(page);
    await inputBackup(page, fixture.imported, 'cancel-progress.json');
    await page.locator('#confirm-dialog[open]').waitFor();
    assert.equal(await page.locator('#confirm-dialog[open] button[value="cancel"]').count(), 1);
    assert.equal(await page.locator('#confirm-dialog[open] button[value="submit"]').count(), 1);
    await page.locator('#confirm-dialog[open] button[value="cancel"]').click();
    await page.locator('#confirm-dialog').waitFor({ state: 'hidden' });
    assert.deepEqual(await readStores(page), originalStores, 'explicit cancel must not change progress, goals, or bookmarks');

    await inputBackup(page, fixture.imported, 'escape-progress.json');
    await page.locator('#confirm-dialog[open]').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('#confirm-dialog').waitFor({ state: 'hidden' });
    assert.notEqual(await page.locator('#confirm-dialog').evaluate(dialog => dialog.returnValue), 'submit');
    assert.deepEqual(await readStores(page), originalStores, 'Escape must cancel without changing stored data');

    // Bad JSON, unsupported schema, active history rows, and duplicate history IDs are rejected before confirmation.
    const activeHistory = JSON.parse(JSON.stringify(fixture.imported));
    activeHistory.history[0].status = 'active';
    const duplicateHistory = JSON.parse(JSON.stringify(fixture.imported));
    duplicateHistory.history.push(JSON.parse(JSON.stringify(duplicateHistory.history[0])));
    const invalidInputs = [
      ['malformed JSON', '{"format":'],
      ['invalid schema', { ...fixture.imported, format: 'not-a-progress-backup' }],
      ['active history row', activeHistory],
      ['duplicate history entry', duplicateHistory]
    ];
    for (const [label, payload] of invalidInputs) {
      await page.evaluate(() => { const toast = document.getElementById('toast'); toast.classList.remove('visible'); toast.textContent = ''; });
      await inputBackup(page, payload, label.replaceAll(' ', '-') + '.json');
      await expectError(page, label);
      assert.deepEqual(await readStores(page), originalStores, label + ' must preserve all progress stores');
    }

    // Fail exactly once on the second progress-store write to exercise atomic rollback and retained in-memory stores.
    await page.evaluate(keys => {
      const original = Storage.prototype.setItem;
      let writes = 0, thrown = false;
      Storage.prototype.setItem = function (key, value) {
        if (!thrown && keys.includes(key) && ++writes === 2) {
          thrown = true;
          throw new DOMException('Injected one-time quota failure', 'QuotaExceededError');
        }
        return original.call(this, key, value);
      };
      window.__progressStorageFault = { original, get thrown() { return thrown; } };
    }, PROGRESS_KEYS);
    await page.evaluate(() => { const toast = document.getElementById('toast'); toast.classList.remove('visible'); toast.textContent = ''; });
    await inputBackup(page, fixture.imported, 'quota-failure-progress.json');
    await page.locator('#confirm-dialog[open]').waitFor();
    await page.locator('#confirm-dialog[open] button[value="submit"]').click();
    await page.locator('#confirm-dialog').waitFor({ state: 'hidden' });
    await expectError(page, 'injected quota failure');
    assert.equal(await page.evaluate(() => window.__progressStorageFault.thrown), true, 'the injected second write must be reached');
    await page.evaluate(() => { Storage.prototype.setItem = window.__progressStorageFault.original; delete window.__progressStorageFault; });
    assert.deepEqual(await readStores(page), originalStores, 'a failed multi-store restore must roll all stores back');

    const postFailureDownloadEvent = page.waitForEvent('download');
    await page.locator('[data-manage-action="export-progress"]').click();
    const postFailureDownload = await postFailureDownloadEvent;
    const postFailureExport = JSON.parse((await fs.readFile(await postFailureDownload.path())).toString('utf8'));
    assert.deepEqual(postFailureExport.history, fixture.state.history, 'failed restore must not replace in-memory history');
    assert.deepEqual(postFailureExport.learning, expectedLearning, 'failed restore must not replace durable learning');
    assert.deepEqual(postFailureExport.goals, fixture.goals, 'failed restore must not replace in-memory goals');
    assert.deepEqual(postFailureExport.bookmarks, { version: 1, subjects: fixture.bookmarks }, 'failed restore must not replace in-memory bookmarks');

    // Successful submit replaces all progress stores, while retaining the target's active attempt, selected subject, and library.
    const targetLibraryBeforeRestore = await readLibrary(page, mode);
    await inputBackup(page, fixture.imported, 'restore-progress.json');
    await page.locator('#confirm-dialog[open]').waitFor();
    await page.locator('#confirm-dialog[open] button[value="submit"]').click();
    await page.locator('#confirm-dialog').waitFor({ state: 'hidden' });
    await page.waitForFunction(() => {
      try {
        const state = JSON.parse(localStorage.getItem('tram-on-tap-v1'));
        return state?.history?.[0]?.id?.includes('-411') || state?.history?.[0]?.id?.includes('-412');
      } catch { return false; }
    });
    let restoredStores = await readStores(page);
    let restoredState = JSON.parse(restoredStores[PROGRESS_KEYS[0]]);
    assert.deepEqual(restoredState.history, fixture.imported.history, 'restore replaces history with imported done snapshots');
    assert.deepEqual(JSON.parse(restoredStores[PROGRESS_KEYS[1]]), fixture.imported.goals, 'restore replaces all subject goals');
    assert.deepEqual(JSON.parse(restoredStores[PROGRESS_KEYS[2]]), fixture.imported.bookmarks.subjects, 'restore replaces all subject bookmarks');
    assert.deepEqual(restoredState.active, fixture.state.active, 'restore preserves the target active attempt');
    assert.equal(restoredState.subjectId, fixture.secondaryId, 'restore preserves the selected subject');
    assert.equal(restoredState.reviewId, null, 'restore resets stale review selection');
    assert.deepEqual(await readLibrary(page, mode), targetLibraryBeforeRestore, 'progress restore must not replace the target library');

    await page.reload();
    await waitForManageData(page);
    restoredStores = await readStores(page);
    restoredState = JSON.parse(restoredStores[PROGRESS_KEYS[0]]);
    assert.deepEqual(restoredState.history, fixture.imported.history, 'restored history persists through reload');
    assert.deepEqual(JSON.parse(restoredStores[PROGRESS_KEYS[1]]), fixture.imported.goals, 'restored goals persist through reload');
    assert.deepEqual(JSON.parse(restoredStores[PROGRESS_KEYS[2]]), fixture.imported.bookmarks.subjects, 'restored bookmarks persist through reload');
    assert.deepEqual(restoredState.active, fixture.state.active, 'active attempt remains after reload');
    assert.equal(restoredState.subjectId, fixture.secondaryId);
    assert.equal(restoredState.reviewId, null);
    assert.equal(await page.locator('#subject-select').inputValue(), fixture.secondaryId, 'UI retains selected subject after reload');

    // Change current bank answers after restore; result grading must still use the imported question snapshots.
    const snapshotExpectedScore = await page.evaluate(attempt => QuizEngine.grade(attempt, []).score.toFixed(1), fixture.restoredB);
    await page.evaluate(async ({ mode, secondaryId }) => {
      let library;
      if (mode === 'server') {
        const response = await fetch('/api/library', { cache: 'no-store' });
        library = (await response.json()).library;
      } else library = JSON.parse(localStorage.getItem('tram-on-tap-library-v2'));
      const ids = new Set(JSON.parse(localStorage.getItem('tram-on-tap-v1')).history
        .find(attempt => attempt.subjectId === secondaryId).questionSnapshots.map(question => question.id));
      for (const question of library.questions) if (ids.has(question.id)) question.answer = (question.answer + 1) % 4;
      if (mode === 'server') {
        const currentResponse = await fetch('/api/library', { cache: 'no-store' });
        const current = await currentResponse.json();
        const saved = await fetch('/api/library', {
          method: 'PUT', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ library, expectedRevision: current.revision })
        });
        if (!saved.ok) throw new Error('Could not change bank after restore: HTTP ' + saved.status);
      } else localStorage.setItem('tram-on-tap-library-v2', JSON.stringify(library));
    }, { mode, secondaryId: fixture.secondaryId });
    await page.reload();
    await waitForManageData(page);
    await page.locator('a[href="#history"]').first().click();
    await page.waitForURL(url => url.hash === '#history');
    await page.locator('[data-action="review"][data-id="' + fixture.restoredB.id + '"]').click();
    await page.locator('.score-circle strong').waitFor();
    assert.equal(await page.locator('.score-circle strong').innerText(), snapshotExpectedScore,
      'historical grade must remain based on imported snapshots even after current bank answers change');
    const postReviewStores = await readStores(page);

    // At all requested viewport widths, the management form and open confirmation remain within the viewport.
    await page.goto(url + '#manage-data');
    await waitForManageData(page);
    for (const width of VIEWPORTS) {
      await page.setViewportSize({ width, height: 1050 });
      await assertNoHorizontalOverflow(page, width, false);
      await inputBackup(page, fixture.imported, 'responsive-progress.json');
      await page.locator('#confirm-dialog[open]').waitFor();
      await assertNoHorizontalOverflow(page, width, true);
      if (width === 320) await page.keyboard.press('Escape');
      else await page.locator('#confirm-dialog[open] button[value="cancel"]').click();
      await page.locator('#confirm-dialog').waitFor({ state: 'hidden' });
      await assertNoHorizontalOverflow(page, width, false);
    }
    assert.deepEqual(await readStores(page), postReviewStores, 'responsive dialog cancellation must retain imported data');
    assert.deepEqual(pageErrors, [], mode + ' must not produce uncaught browser page errors');
    console.log('PASS ' + mode + ' progress backup: export contract and snapshots; cancel/Escape; malformed/schema/active/duplicate rejection; second-write quota rollback with in-memory retention; confirmed replacement of history/goals/multisubject bookmarks while preserving active/subject/library; reload and snapshot grading after bank edits; dialog/form responsive 320–1440; no page errors.');
  } finally {
    await context.close();
  }
}

(async () => {
  const outputRoot = path.resolve(PROJECT_ROOT, 'output');
  await fs.mkdir(outputRoot, { recursive: true });
  const actualOutputRoot = await fs.realpath(outputRoot);
  const realDataPath = path.resolve(PROJECT_ROOT, 'data');
  const dataSnapshotBefore = await snapshotDirectory(realDataPath);
  const dataDir = await fs.mkdtemp(path.join(actualOutputRoot, 'progress-backup-browser-data-'));
  await fs.writeFile(path.join(dataDir, '.test-owner'), 'progress-backup-browser-check');
  const resolvedDataDir = await fs.realpath(dataDir);
  assert.notEqual(resolvedDataDir, realDataPath, 'browser check dataDir must never be the real data directory');
  assert(path.relative(realDataPath, resolvedDataDir).startsWith('..'), 'temporary server dataDir must be outside real data/');
  const server = createServer({ dataDir, staticDir: path.resolve(PROJECT_ROOT, 'dist') });
  let serverListening = false, browser;
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    serverListening = true;
    browser = await chromium.launch(chromeOptions());
    const fileUrl = pathToFileURL(path.resolve(PROJECT_ROOT, 'dist/index.html')).href;
    await runMode({ browser, mode: 'file', url: fileUrl });
    const serverUrl = 'http://127.0.0.1:' + server.address().port;
    await runMode({ browser, mode: 'server', url: serverUrl });
  } finally {
    if (browser) await browser.close();
    if (serverListening) await new Promise(resolve => server.close(resolve));
    const finalDataDir = await fs.realpath(dataDir);
    if (path.dirname(finalDataDir) !== actualOutputRoot || !path.basename(finalDataDir).startsWith('progress-backup-browser-data-') || await fs.readFile(path.join(finalDataDir, '.test-owner'), 'utf8') !== 'progress-backup-browser-check') {
      throw new Error('Refusing to remove unverified progress-backup browser test directory.');
    }
    await fs.rm(finalDataDir, { recursive: true, force: true });
    assert.deepEqual(await snapshotDirectory(realDataPath), dataSnapshotBefore, 'real data/ must remain byte-for-byte unchanged by this browser check');
    assert.equal(await fs.stat(finalDataDir).then(() => true, error => error.code === 'ENOENT' ? false : Promise.reject(error)), false, 'verified temporary data directory must be cleaned up');
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
