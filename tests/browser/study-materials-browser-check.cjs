const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs'), { createServer } = require('../../server.cjs');
const Library = require('../../dist/library'), Learning = require('../../dist/learning-state'), Toolkit = require('../../dist/study-toolkit');
const TZ = 'Asia/Ho_Chi_Minh'; process.env.TZ = TZ;
const NOW = new Date(2026, 11, 3, 12).getTime();
const KEY = 'tram-on-tap-v1', LIB = 'tram-on-tap-library-v2', TK = Toolkit.KEY;
const INJECTION = '<img src=x onerror="window.__materialsInjected=1">';
const OUTPUT = path.join(PROJECT_ROOT, 'output', 'playwright');
const TITLE = 'Đặc tả yêu cầu ' + INJECTION;
const CONTENT = ['# Kiến thức nền', 'Đặc tả đúng giúp hiểu yêu cầu trước khi kiểm thử.', '## Đường biên', '**Giá trị biên** và `mã kiểm thử`.', '- Giá trị nhỏ nhất\n- Giá trị lớn nhất', '## Ví dụ', '> Đọc kỹ điều kiện trước khi chọn câu trả lời.', '```js\nconst literal = ' + JSON.stringify(INJECTION) + ';\n```', 'HTML là chữ: ' + INJECTION, '[Liên kết giả](javascript:window.__materialsInjected=1)', '## ' + 'Tiêuđềmụcdàikhôngngắt'.repeat(20), 'Chuỗidàikhôngngắt'.repeat(100)].join('\n\n');
const DRAFT_PREFIX = 'tram-on-tap-material-draft-v1:';

function fixture() {
  const subjects = [
    { id: 'materials-main', name: 'Môn lý thuyết & ' + INJECTION, chapters: [{ id: 1, title: 'Đặc tả & yêu cầu' }, { id: 2, title: 'Thiết kế kiểm thử' }] },
    { id: 'materials-other', name: 'Môn độc lập', chapters: [{ id: 1, title: 'Đại cương' }] },
    { id: 'materials-empty', name: 'Môn chưa có chương', chapters: [] }
  ];
  const questions = Array.from({ length: 4 }, (_, i) => ({ id: 'mq' + i, subjectId: subjects[0].id, chapter: i < 2 ? 1 : 2, question: 'Câu liên quan ' + i + ' ' + INJECTION, options: ['Một', 'Hai', 'Ba', 'Bốn'], answer: i % 4, explanation: 'Giải thích ' + i, topic: i < 2 ? 'Đặc tả' : 'Thiết kế' }));
  const library = { version: 2, subjects, questions: [...questions, { ...questions[0], id: 'mq-other', subjectId: subjects[1].id }], exams: [] };
  if (process.env.MATERIALS_FOCUS) library.materials = [
    { id: 'material-main', subjectId: subjects[0].id, title: TITLE, content: CONTENT, chapter: 1, tags: ['Biên', 'Đặc tả'], createdAt: NOW, updatedAt: NOW },
    { id: 'material-second', subjectId: subjects[0].id, title: 'Bảng thiết kế', content: 'Thiết kế kiểm thử ở chương hai.', chapter: 2, tags: ['Thiết kế'], createdAt: NOW + 1000, updatedAt: NOW + 1000 },
    { id: 'material-general', subjectId: subjects[0].id, title: 'A đầu chương', content: 'Kiến thức chung cho toàn môn.', chapter: null, tags: ['Chung'], createdAt: NOW + 2000, updatedAt: NOW + 2000 },
    { id: 'material-foreign', subjectId: subjects[1].id, title: 'Bài của môn độc lập', content: 'Nội dung môn khác.', chapter: 1, tags: ['Riêng'], createdAt: NOW, updatedAt: NOW },
    { id: 'material-empty', subjectId: subjects[2].id, title: 'Bài chung môn chưa có chương', content: 'Không cần chương để soạn bài.', chapter: null, tags: [], createdAt: NOW, updatedAt: NOW }
  ];
  Library.validate(library);
  return { library, state: { subjectId: subjects[0].id, active: null, history: [], learning: Learning.empty(), reviewId: null, todaySettings: {} } };
}

async function harness(browser, server, mode, temporary) {
  const base = mode === 'file' ? pathToFileURL(path.join(PROJECT_ROOT, 'dist/index.html')).href : 'http://127.0.0.1:' + server.address().port;
  const context = await browser.newContext({ timezoneId: TZ, viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await context.addInitScript(now => {
    const ActualDate = Date;
    globalThis.Date = class extends ActualDate {
      constructor(...args) { super(...(args.length ? args : [Number(sessionStorage.getItem('materials-now')) || now])); }
      static now() { return Number(sessionStorage.getItem('materials-now')) || now; }
    };
  }, NOW);
  const page = await context.newPage(), errors = [], f = fixture(); page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(10000);
  await page.goto(base); await page.locator('main h1').waitFor();
  await page.evaluate(async ({ f, KEY, LIB, TK, toolkit, mode }) => {
    localStorage.clear(); sessionStorage.clear(); localStorage.setItem(KEY, JSON.stringify(f.state)); localStorage.setItem(LIB, JSON.stringify(f.library));
    localStorage.setItem(TK, JSON.stringify(toolkit)); localStorage.setItem('tram-on-tap-w07-applied', '1');
    if (mode === 'server') {
      const current = await (await fetch('/api/library')).json();
      const response = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library: f.library, expectedRevision: current.revision }) });
      if (!response.ok) throw Error('Isolated library seed failed: ' + response.status);
    }
  }, { f, KEY, LIB, TK, mode, toolkit: Toolkit.empty(NOW) });
  await page.reload(); await page.locator('main h1').waitFor();
  const saved = key => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const readLibrary = async () => mode === 'server' ? (await (await page.request.get(base + '/api/library')).json()).library : saved(LIB);
  const waitLibrary = expected => page.waitForFunction(async ({ mode, LIB, expected }) => {
    const actual = mode === 'server' ? (await (await fetch('/api/library', { cache: 'no-store' })).json()).library : JSON.parse(localStorage.getItem(LIB));
    return JSON.stringify(actual) === JSON.stringify(expected);
  }, { mode, LIB, expected });
  const progress = async () => { const value = await saved(KEY); return { active: value.active, history: value.history, learning: value.learning }; };
  const go = async query => { await page.goto(base + '#materials' + (query ? '?' + query : '')); await page.locator('main h1').waitFor(); };
  const confirm = async () => { await page.locator('#confirm-dialog[open]').waitFor(); await page.locator('#confirm-dialog [value=submit]').click(); await page.locator('#confirm-dialog[open]').waitFor({ state: 'hidden' }); };
  const cancel = async () => { await page.locator('#confirm-dialog[open]').waitFor(); await page.keyboard.press('Escape'); await page.locator('#confirm-dialog[open]').waitFor({ state: 'hidden' }); };
  const advance = at => page.evaluate(at => sessionStorage.setItem('materials-now', String(at)), at);
  const uniqueIds = async () => assert.deepEqual(await page.locator('[id]').evaluateAll(nodes => { const seen = new Set(), duplicates = []; for (const node of nodes) { if (seen.has(node.id)) duplicates.push(node.id); seen.add(node.id); } return duplicates; }), [], 'Native IDs remain unique on ' + page.url());
  const download = async locator => { const [item] = await Promise.all([page.waitForEvent('download'), locator.click()]); return { name: item.suggestedFilename(), text: await fs.readFile(await item.path(), 'utf8') }; };
  const screenshot = async name => { await fs.mkdir(OUTPUT, { recursive: true }); const target = path.join(OUTPUT, 'materials-' + mode + '-' + name + '.png'); await page.screenshot({ path: target, fullPage: false }); console.log('SCREENSHOT ' + target); return target; };
  async function layout(label) {
    const size = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    if (size.document > size.viewport || size.body > size.viewport) {
      const nodes = await page.locator('.workspace *').evaluateAll(nodes => nodes.map(node => ({ tag: node.tagName, id: node.id, class: String(node.className), text: node.textContent.slice(0, 70), right: Math.round(node.getBoundingClientRect().right), width: Math.round(node.getBoundingClientRect().width), minWidth: getComputedStyle(node).minWidth })).filter(node => node.width && node.right > innerWidth + 1).slice(0, 20));
      console.error('Overflow diagnostics ' + label, JSON.stringify({ size, nodes })); await screenshot(label + '-overflow');
    }
    assert(size.document <= size.viewport && size.body <= size.viewport, label + ' overflows: ' + JSON.stringify(size)); await uniqueIds();
  }
  return { page, context, errors, f, base, mode, temporary, saved, readLibrary, waitLibrary, progress, go, confirm, cancel, advance, uniqueIds, download, screenshot, layout };
}

const action = (page, name) => page.locator('[data-material-action="' + name + '"]');
async function surface(h, query, mode) { await h.go(query); await h.page.locator('.materials-page[data-material-mode=' + mode + ']').waitFor(); await h.uniqueIds(); assert.equal(await h.page.locator('h1').count(), 1); }
async function saveEditor(h) { await h.page.locator('#material-save').click(); await h.page.locator('.materials-page[data-material-mode=reader]').waitFor(); const id = new URLSearchParams(h.page.url().split('?')[1]).get('material'); return (await h.readLibrary()).materials.find(item => item.id === id); }
async function createMaterial(h, values) {
  await surface(h, 'new=1', 'editor');
  await h.page.locator('#material-title').fill(values.title); await h.page.locator('#material-content').fill(values.content);
  await h.page.locator('#material-chapter').selectOption(values.chapter == null ? '' : String(values.chapter)); await h.page.locator('#material-tags').fill((values.tags || []).join(', '));
  return saveEditor(h);
}
async function filter(h, values = {}) {
  await surface(h, '', 'list'); const form = h.page.locator('#material-filter'); await form.locator('[name=query]').fill(values.query || '');
  for (const key of ['chapter', 'tag', 'sort']) await form.locator('[name=' + key + ']').selectOption(values[key] || (key === 'sort' ? 'updated' : ''));
  await form.locator('button[type=submit]').click();
}
const cardIds = h => h.page.locator('.mt-card').evaluateAll(cards => cards.map(card => card.dataset.id));
async function assertEscaped(h) { assert.equal(await h.page.locator('.materials-page img,.materials-page script,.materials-page iframe,.materials-page [onerror]').count(), 0); assert.equal(await h.page.evaluate(() => window.__materialsInjected || 0), 0); }

async function persistenceChecks(h, main, second) {
  const { page, readLibrary, go } = h, draftKey = DRAFT_PREFIX + main.subjectId + ':' + main.id;
  const original = (await readLibrary()).materials.find(item => item.id === main.id), draft = 'Bản nháp giữ qua tải lại · ' + 'nội dung dài '.repeat(80);
  await surface(h, 'edit=' + main.id, 'editor'); await page.locator('#material-content').fill(draft);
  await page.waitForFunction(({ key, draft }) => { try { return JSON.parse(localStorage.getItem(key)).content === draft; } catch { return false; } }, { key: draftKey, draft });
  await page.reload(); await page.locator('#material-editor').waitFor(); assert.equal(await page.locator('#material-content').inputValue(), draft);
  assert.deepEqual((await readLibrary()).materials.find(item => item.id === main.id), original);
  await page.locator('#material-editor [data-material-action=cancel]').click(); await page.locator('.materials-page[data-material-mode=list]').waitFor();
  assert.deepEqual((await readLibrary()).materials.find(item => item.id === main.id), original); assert.equal(await page.evaluate(key => JSON.parse(localStorage.getItem(key)).content, draftKey), draft);
  await page.evaluate(key => localStorage.removeItem(key), draftKey);

  await surface(h, 'edit=' + second.id, 'editor'); const beforeFailure = await readLibrary(), pending = 'Nội dung phải còn sau lỗi lưu thư viện.';
  await page.locator('#material-content').fill(pending);
  if (h.mode === 'file') await page.evaluate(key => { window.__materialSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('Test library quota', 'QuotaExceededError'); return window.__materialSetItem.call(this, name, value); }; }, LIB);
  else await page.route('**/api/library', route => route.request().method() === 'PUT' ? route.fulfill({ status: 507, contentType: 'application/json', body: JSON.stringify({ error: 'Bộ nhớ máy chủ đã đầy trong kiểm thử.' }) }) : route.continue());
  try {
    await page.locator('#material-save').click(); await page.locator('#material-error:not([hidden])').waitFor();
    assert.equal(await page.locator('#material-content').inputValue(), pending); assert.equal(await page.evaluate(() => document.activeElement.id), 'material-error'); assert.deepEqual(await readLibrary(), beforeFailure);
  } finally {
    if (h.mode === 'file') await page.evaluate(() => { Storage.prototype.setItem = window.__materialSetItem; delete window.__materialSetItem; }); else await page.unroute('**/api/library');
  }
  await page.reload(); await page.locator('#material-editor').waitFor(); assert.equal(await page.locator('#material-content').inputValue(), pending);
  await h.advance(NOW + 4000); const recovered = await saveEditor(h); assert.equal(recovered.content, pending);

  await surface(h, 'edit=' + main.id, 'editor'); const tab = await h.context.newPage(); tab.setDefaultTimeout(10000); tab.on('pageerror', error => h.errors.push(error.message));
  try {
    await tab.goto(h.base + '#materials?edit=' + main.id); await tab.locator('#material-editor').waitFor();
    const loser = 'Nội dung cửa sổ B phải được giữ khi xung đột.'; await tab.locator('#material-content').fill(loser);
    await tab.waitForFunction(({ key, loser }) => { try { return JSON.parse(localStorage.getItem(key)).content === loser; } catch { return false; } }, { key: draftKey, loser });
    await h.advance(NOW + 5000); await page.locator('#material-title').fill('Đặc tả từ cửa sổ A ' + INJECTION); const winner = await saveEditor(h);
    await tab.locator('#material-save').click(); await tab.locator('#material-error:not([hidden])').waitFor(); assert.match(await tab.locator('#material-error').innerText(), /khác|thay đổi|sửa|xung đột/iu);
    assert.equal(await tab.locator('#material-content').inputValue(), loser); assert.deepEqual((await readLibrary()).materials.find(item => item.id === main.id), winner);
    assert.equal(await tab.evaluate(() => document.activeElement.id), 'material-error');
  } finally { await tab.close(); }
  await go(); await page.evaluate(key => localStorage.removeItem(key), draftKey);
  console.log('PASS ' + h.mode + ' persistence: draft reload/cancel, failed library write retains form, retry and real two-tab stale edit.');
}

async function layoutChecks(h, main) {
  const { page } = h;
  for (const theme of ['light', 'dark']) {
    await page.goto(h.base + '#settings?tool=preferences'); await page.locator('#tk-preferences [name=theme]').selectOption(theme); await page.locator('#tk-preferences-form button[type=submit],#tk-preferences-form button:not([type])').first().click();
    assert.equal(await page.locator('html').getAttribute('data-toolkit-theme'), theme);
    if (h.mode === 'file') await page.locator('#toast.visible').waitFor({ state: 'hidden' });
    for (const width of [320, 375, 414, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      for (const [name, query] of [['list', ''], ['reader', 'material=' + main.id], ['editor', 'edit=' + main.id]]) {
        await surface(h, query, name); if (name === 'editor') { assert.equal(await page.locator('#material-content').inputValue(), main.content); await action(page, 'preview').click(); await page.locator('#material-preview:not([hidden])').waitFor(); }
        await h.layout(theme + '-' + name + '-' + width); await assertEscaped(h);
        if (h.mode === 'file' && ((theme === 'light' && (width === 320 || width === 1440 && name === 'reader')) || (theme === 'dark' && width === 320 && name !== 'list'))) {
          await page.evaluate(() => scrollTo(0, 0)); await h.screenshot(theme + '-' + name + '-' + width);
        }
      }
    }
  }
  console.log('PASS ' + h.mode + ' layout: list/reader/editor+preview, light/dark, 320/375/414/768/1024/1280/1440.');
}

async function backupChecks(h) {
  const { page, readLibrary } = h;
  await page.goto(h.base + '#manage-data'); await page.locator('[data-manage-action=export]').waitFor();
  const before = await readLibrary(), file = await h.download(page.locator('[data-manage-action=export]')); assert.match(file.name, /^tram-on-tap-sao-luu-.*\.json$/);
  const backup = JSON.parse(file.text); Library.validate(backup); assert.deepEqual(backup, before); assert(backup.materials.length >= 4);
  if (h.mode === 'server') {
    const baseline = await (await page.request.get(h.base + '/api/library')).json(), sample = backup.materials[0];
    const invalid = [{ materials: {} }, { materials: [null] }, { materials: [sample, sample] }, ...[{ subjectId: 'missing' }, { chapter: 0 }, { title: '' }, { content: null }, { tags: 'unsafe' }, { tags: ['x'.repeat(41)] }, { updatedAt: -1 }, { id: 'constructor' }].map(patch => ({ materials: [{ ...sample, ...patch }] }))];
    for (const patch of invalid) {
      const response = await page.request.put(h.base + '/api/library', { data: { library: { ...backup, ...patch }, expectedRevision: baseline.revision } }); assert.equal(response.status(), 422);
      assert.deepEqual(await (await page.request.get(h.base + '/api/library')).json(), baseline, 'Invalid materials API update cannot change saved library/revision');
    }
  }
  const importFile = async value => { await page.locator('[data-manage-form=import] [name=backup]').setInputFiles({ name: 'materials-test.json', mimeType: 'application/json', buffer: Buffer.from(value) }); await page.locator('[data-manage-form=import] button[type=submit], [data-manage-form=import] button:not([type])').first().click(); };
  await importFile('{invalid'); await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('JSON')); assert.equal(await page.locator('#confirm-dialog[open]').count(), 0); assert.deepEqual(await readLibrary(), before);
  await importFile(JSON.stringify({ ...backup, materials: {} })); await page.waitForFunction(() => /tài liệu|mảng/.test(document.querySelector('#toast').textContent)); assert.equal(await page.locator('#confirm-dialog[open]').count(), 0); assert.deepEqual(await readLibrary(), before);
  const old = Library.clone(h.f.library); delete old.materials;
  await importFile(JSON.stringify(old)); await page.locator('#confirm-dialog[open]').waitFor(); assert.deepEqual(await readLibrary(), before); await h.cancel(); assert.deepEqual(await readLibrary(), before);
  await importFile(JSON.stringify(old)); await h.confirm(); await h.waitLibrary(old);
  await page.reload(); await page.locator('main h1').waitFor(); assert.equal((await readLibrary()).materials?.length || 0, 0, 'Legacy backup is valid and replaces materials only after confirmation');
  await importFile(JSON.stringify(backup)); await h.confirm(); await h.waitLibrary(backup); await page.reload(); await page.locator('main h1').waitFor(); assert.deepEqual(await readLibrary(), backup);
  console.log('PASS ' + h.mode + ' backup/API: materials export, invalid JSON/schema unchanged, legacy import cancel/confirm and complete restore.');
}

async function integrationChecks(h) {
  const { page, readLibrary } = h, beforeProgress = await h.progress(), imported = await readLibrary();
  let main = imported.materials.find(item => item.subjectId === 'materials-main' && item.chapter === 1), second = imported.materials.find(item => item.subjectId === 'materials-main' && item.chapter === 2);
  const noTags = imported.materials.find(item => item.id === second.id); delete noTags.tags; noTags.title = 'Bài nhập không nhãn'; Library.validate(imported);
  await page.goto(h.base + '#manage-data');
  await page.locator('[data-manage-form=import] [name=backup]').setInputFiles({ name: 'old-no-tags.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(imported)) });
  await page.locator('[data-manage-form=import] button').click(); await h.confirm(); await h.waitLibrary(imported); await page.reload(); await page.locator('main h1').waitFor();
  assert.equal(Object.hasOwn((await readLibrary()).materials.find(item => item.id === second.id), 'tags'), false);
  await surface(h, '', 'list'); assert((await cardIds(h)).includes(second.id)); await surface(h, 'material=' + second.id, 'reader'); assert.equal(await page.locator('main h1').innerText(), noTags.title); await assertEscaped(h);

  const beforeChapter = await readLibrary(), beforeSecond = beforeChapter.materials.find(item => item.id === second.id);
  const openChapterDelete = async () => { await page.goto(h.base + '#manage-subjects'); await page.locator('[data-manage-action=chapters][data-id=materials-main]').click(); await page.locator('[data-manage-action=delete-chapter][data-subject=materials-main][data-id="2"]').click(); };
  await openChapterDelete(); await h.cancel(); assert.deepEqual(await readLibrary(), beforeChapter);
  await openChapterDelete(); await h.confirm(); await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Đã xóa chương'));
  const afterChapter = await readLibrary(), afterSecond = afterChapter.materials.find(item => item.id === second.id);
  assert.equal(afterSecond.chapter, null); assert(afterSecond.updatedAt > beforeSecond.updatedAt, 'Deleting a chapter advances timestamp strictly'); assert.deepEqual(afterSecond, { ...beforeSecond, chapter: null, updatedAt: afterSecond.updatedAt });
  for (const item of beforeChapter.materials.filter(item => item.id !== second.id)) assert.deepEqual(afterChapter.materials.find(value => value.id === item.id), item, 'Other chapter/subject material remains unchanged');
  assert.equal(afterChapter.subjects.find(item => item.id === 'materials-main').chapters.some(item => item.id === 2), false);
  await surface(h, 'material=' + second.id, 'reader'); assert.match(await page.locator('.page-sub').innerText(), /Lý thuyết chung/);

  for (const subjectId of ['materials-other', 'materials-empty']) {
    const before = await readLibrary(); await page.goto(h.base + '#manage-subjects'); await page.locator('[data-manage-action=delete-subject][data-id=' + subjectId + ']').click(); await h.confirm();
    await page.waitForFunction(subjectId => ![...document.querySelectorAll('#subject-select option')].some(option => option.value === subjectId), subjectId);
    const after = await readLibrary(); assert.deepEqual(after.materials, before.materials.filter(item => item.subjectId !== subjectId)); assert.equal(after.subjects.some(item => item.id === subjectId), false);
  }
  const last = await readLibrary(); await page.goto(h.base + '#manage-subjects'); await page.locator('[data-manage-action=delete-subject][data-id=materials-main]').click();
  await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('ít nhất một môn')); assert.equal(await page.locator('#confirm-dialog[open]').count(), 0); assert.deepEqual(await readLibrary(), last);

  await surface(h, 'material=' + main.id, 'reader'); await page.locator('[data-action=material-explore][data-chapter="1"]').click(); await page.locator('#explorer-form').waitFor();
  assert.equal(new URL(page.url()).hash, '#explorer'); assert.equal(await page.locator('#explorer-form [name=chapter]').inputValue(), '1');
  assert.deepEqual(await page.locator('[data-question-id]').evaluateAll(cards => cards.map(card => card.dataset.questionId).sort()), ['mq0', 'mq1']);
  await page.goto(h.base + '#chapters'); await page.locator('.chapter-material-link[href="#materials?chapter=1"]').click(); await page.locator('#material-filter').waitFor();
  assert.equal(await page.locator('#material-filter [name=chapter]').inputValue(), '1'); assert.deepEqual(await cardIds(h), [main.id]);
  await surface(h, 'material=' + main.id, 'reader'); await page.locator('[data-action=material-practice][data-chapter="1"]').focus(); await page.keyboard.press('Enter'); await page.locator('#question-title').waitFor();
  const attempt = (await h.saved(KEY)).active; assert.equal(attempt.mode, 'practice'); assert.equal(attempt.chapter, 1); assert.equal(attempt.subjectId, 'materials-main'); assert.deepEqual(attempt.questions.map(item => item.id).sort(), ['mq0', 'mq1']);
  assert.equal(await page.locator('main .toolkit-card').count(), 0); await h.uniqueIds(); await page.reload(); await page.locator('#question-title').waitFor(); assert.deepEqual((await h.saved(KEY)).active, attempt);
  const afterProgress = await h.progress(); assert.deepEqual(afterProgress.history, beforeProgress.history); assert.deepEqual(afterProgress.learning, beforeProgress.learning);
  console.log('PASS ' + h.mode + ' integration: optional-tag import; chapter → general with monotonic update; subject-only cascade/last-subject guard; reader → filtered explorer/chapter link/practice snapshot/reload.');
}

async function runChecks(h) {
  const { page, go, uniqueIds, progress, readLibrary } = h, initial = await progress();
  if (process.env.MATERIALS_FOCUS) {
    const materials = (await readLibrary()).materials, main = materials.find(item => item.id === 'material-main'), second = materials.find(item => item.id === 'material-second');
    if (process.env.MATERIALS_FOCUS === 'layout') await layoutChecks(h, main); else if (process.env.MATERIALS_FOCUS === 'persistence') await persistenceChecks(h, main, second); else if (process.env.MATERIALS_FOCUS === 'integration') await integrationChecks(h); else throw Error('Unknown MATERIALS_FOCUS'); return;
  }
  await page.locator('.sidebar nav a[href="#materials"]').click(); await go(); await uniqueIds();
  assert.equal(await page.locator('h1').count(), 1); assert.equal(await page.locator('.sidebar [aria-current=page]').getAttribute('href'), '#materials'); assert.equal(await page.locator('.mt-empty').count(), 1);
  assert.deepEqual(await progress(), initial); assert.equal((await readLibrary()).materials?.length || 0, 0);

  const main = await createMaterial(h, { title: TITLE, content: CONTENT, chapter: 1, tags: ['Biên', 'Đặc tả', 'Biên'] }); assert(main); assert.equal(main.chapter, 1); assert.deepEqual(main.tags, ['Biên', 'Đặc tả']); assert.equal(main.content, CONTENT); assert.equal(main.title, TITLE); assert.equal(main.subjectId, 'materials-main');
  assert.equal(await page.locator('main h1').innerText(), TITLE); assert.equal(await page.locator('#material-prose').innerText().then(text => text.includes(INJECTION)), true); await assertEscaped(h); await uniqueIds();
  assert.equal(await page.locator('.mt-prose pre code').count(), 1); assert.equal(await page.locator('.mt-prose strong').innerText(), 'Giá trị biên'); assert.equal(await page.locator('.mt-prose li').count(), 2);
  const toc = action(page, 'toc'); assert.equal(await toc.count(), 4); const target = await toc.nth(1).getAttribute('data-target'), hash = new URL(page.url()).hash; await toc.nth(1).focus(); await page.keyboard.press('Enter');
  assert.equal(new URL(page.url()).hash, hash); assert.equal(await page.evaluate(() => document.activeElement.id), target); assert.equal(await page.locator('#' + target).innerText(), 'Đường biên');
  assert.match(await page.locator('.mt-related').innerText(), /2 câu hỏi/); assert.equal(await page.locator('[data-action=material-practice]').getAttribute('data-chapter'), '1');
  await page.reload(); await page.locator('.mt-reader-layout').waitFor(); assert.equal(await page.locator('main h1').innerText(), TITLE); await assertEscaped(h);
  await h.advance(NOW + 1000); const second = await createMaterial(h, { title: 'Bảng thiết kế', content: 'Thiết kế kiểm thử ở chương hai.', chapter: 2, tags: ['Thiết kế'] });
  await h.advance(NOW + 2000); const general = await createMaterial(h, { title: 'A đầu chương', content: 'Kiến thức chung cho toàn môn.', chapter: null, tags: ['Chung'] });
  await filter(h); assert.deepEqual(await cardIds(h), [general.id, second.id, main.id]); assert.match(await page.locator('.mt-stat').innerText(), /3/);
  await filter(h, { query: 'dac ta duong bien' }); assert.deepEqual(await cardIds(h), [main.id], 'Search folds Đ/diacritics and requires all terms across title/content/tags');
  await filter(h, { chapter: '2', tag: 'Thiết kế' }); assert.deepEqual(await cardIds(h), [second.id]);
  await filter(h, { chapter: 'general' }); assert.deepEqual(await cardIds(h), [general.id]);
  await filter(h, { sort: 'title' }); assert.deepEqual(await cardIds(h), [general.id, second.id, main.id]);
  await filter(h, { query: 'khong-co-bai' }); assert.equal(await page.locator('.mt-card').count(), 0); assert.match(await page.locator('#material-results').innerText(), /^0 bài/); await action(page, 'reset').last().click(); assert.equal(await page.locator('.mt-card').count(), 3);
  await page.goto(h.base + '#materials?chapter=1'); await page.locator('#material-filter').waitFor(); assert.deepEqual(await cardIds(h), [main.id]); assert.equal(await page.locator('#material-filter [name=chapter]').inputValue(), '1');
  console.log('PASS ' + h.mode + ' CRUD/reader/search: escaped Markdown, TOC keyboard focus, related questions, counts, accent folding, filters, sorting and chapter deep link.');

  await go(); await page.locator('#subject-select').selectOption('materials-other'); await page.locator('.mt-empty').waitFor();
  const foreign = await createMaterial(h, { title: 'Đặc tả riêng môn khác', content: 'Nội dung môn khác không được rò sang môn chính.', chapter: 1, tags: ['Đặc tả'] });
  await go(); assert.deepEqual(await cardIds(h), [foreign.id]);
  // A saved article link resolves its own subject, just like opening it from global search.
  await page.goto(h.base + '#materials?material=' + main.id); await page.locator('.mt-reader-layout').waitFor();
  assert.equal(await page.locator('#subject-select').inputValue(), main.subjectId);
  assert.equal(await page.locator('main h1').innerText(), main.title);
  await page.goto(h.base + '#materials?material=missing-article');
  assert.match(await page.locator('main h1').innerText(), /Không tìm thấy/); assert.equal(await page.locator('.mt-prose').count(), 0);
  await go(); await page.locator('#subject-select').selectOption('materials-empty'); await page.locator('.mt-empty').waitFor(); await surface(h, 'new=1', 'editor'); assert.deepEqual(await page.locator('#material-chapter option').evaluateAll(options => options.map(option => option.value)), ['']);
  const empty = await createMaterial(h, { title: 'Lý thuyết chung không chương', content: 'Môn chưa có chương vẫn lưu được lý thuyết.', tags: ['Chung'] }); assert.equal(empty.chapter, null); assert.equal(await page.locator('.mt-related a[href="#chapters"]').count(), 1); assert.equal(await page.locator('[data-action=material-practice]').count(), 0);
  await go(); await page.locator('#subject-select').selectOption('materials-main'); await page.locator('#material-filter').waitFor(); assert.equal(await page.locator('.mt-card').count(), 3);
  await persistenceChecks(h, main, second);
  await surface(h, 'material=' + general.id, 'reader'); await action(page, 'delete').click(); await h.cancel(); assert((await readLibrary()).materials.some(item => item.id === general.id));
  await action(page, 'delete').click(); await h.confirm(); await page.locator('.materials-page[data-material-mode=list]').waitFor(); assert.equal((await readLibrary()).materials.some(item => item.id === general.id), false);
  assert.deepEqual((await readLibrary()).questions, h.f.library.questions); assert.deepEqual((await readLibrary()).exams, h.f.library.exams); assert.equal((await readLibrary()).materials.length, 4);
  await backupChecks(h); assert.deepEqual(await progress(), initial, 'Theory CRUD/import does not change learner history/learning/active attempt');
  const latest = (await readLibrary()).materials.find(item => item.id === main.id); await layoutChecks(h, latest); await assertEscaped(h); await integrationChecks(h);
}

async function main() {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'tram-materials-')), dataDir = path.join(temporary, 'server-data'); await fs.mkdir(dataDir);
  const server = createServer({ dataDir, staticDir: path.join(PROJECT_ROOT, 'dist') }); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' }); console.log('Materials isolated data: ' + temporary);
    for (const mode of ['file', 'server']) {
      if (process.env.MATERIALS_MODE && process.env.MATERIALS_MODE !== mode) continue;
      const h = await harness(browser, server, mode, temporary);
      try { await runChecks(h); assert.deepEqual(h.errors, []); console.log('PASS ' + mode + ' materials regression.'); }
      catch (error) { await h.screenshot('failure').catch(() => {}); throw error; }
      finally { await h.context.close(); }
    }
  } finally { try { if (browser) await browser.close(); } finally { await new Promise(resolve => server.close(resolve)); } }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
