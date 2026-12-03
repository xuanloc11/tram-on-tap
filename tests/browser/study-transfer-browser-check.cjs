const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs'), { createServer } = require('../../server.cjs');
const Engine = require('../../dist/engine'), Learning = require('../../dist/learning-state'), Library = require('../../dist/library');
const Toolkit = require('../../dist/study-toolkit'), Transfer = require('../../dist/study-transfer');
const TZ = 'Asia/Ho_Chi_Minh'; process.env.TZ = TZ;
const NOW = new Date(2026, 11, 3, 12).getTime();
const KEY = 'tram-on-tap-v1', LIB = 'tram-on-tap-library-v2', TK = Toolkit.KEY;
const BOOK = 'tram-on-tap-bookmarks-v1', GOALS = 'tram-on-tap-study-goals-v1';
const OUTPUT = path.join(PROJECT_ROOT, 'output', 'playwright');
const INJECTION = '<img src=x onerror="window.__transferInjected=1">';
const HEADERS = ['chapter', 'question', 'A', 'B', 'C', 'D', 'answer', 'explanation', 'source', 'topic', 'level'];
const csv = rows => '\ufeff' + [HEADERS, ...rows].map(row => row.map(value => '"' + String(value ?? '').replace(/"/g, '""') + '"').join(',')).join('\r\n') + '\r\n';
const row = (text, chapter = 1, patch = {}) => { const values = { chapter, question: text, A: 'Một', B: 'Hai', C: 'Ba', D: 'Bốn', answer: 'A', explanation: 'Giải thích cho ' + text, source: 'Tệp QA', topic: 'Đường biên', level: 'Cơ bản', ...patch }; return HEADERS.map(key => values[key]); };
const action = (page, name) => page.locator('[data-transfer-action="' + name + '"]');
const questionForm = page => page.locator('[data-transfer-form="questions"]');
const courseForm = page => page.locator('[data-transfer-form="course"]');
const preview = (page, kind) => page.locator('#transfer-' + kind + '-preview');
const apply = (page, kind) => action(page, 'import-' + kind);
const blocked = async (page, kind) => !await apply(page, kind).count() || await apply(page, kind).isDisabled();
const submit = form => form.locator('button[type="submit"], button:not([type])').first().click();
function contrast(foreground, background) {
  const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => { value /= 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  const a = luminance(foreground), b = luminance(background); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

function fixture() {
  const subjects = [
    { id: 'transfer-main', name: 'Môn chuyển nội dung ' + INJECTION, code: 'QA07', description: 'Môn kiểm tra trao đổi nội dung', examDate: '2027-02-13', chapters: [{ id: 1, title: 'Chương một' }, { id: 2, title: 'Chương hai' }] },
    { id: 'transfer-other', name: 'Môn hiện có độc lập', examDate: '2027-03-14', chapters: [{ id: 1, title: 'Đại cương' }] }
  ];
  const questions = [
    { id: 'tq0', subjectId: subjects[0].id, chapter: 1, question: 'Câu có sẵn ' + INJECTION, options: ['Một', 'Hai', 'Ba', 'Bốn'], answer: 0, explanation: 'Giải thích cũ', source: 'Nguồn cũ', topic: 'Đường biên', level: 'Cơ bản' },
    { id: 'tq1', subjectId: subjects[0].id, chapter: 2, question: '=SUM(1,2)\nDòng mới, dấu "nháy" ' + INJECTION, options: ['=A1', '+B2', '-C3', '@D4'], answer: 1, explanation: "'Giữ dấu nháy\r\nDòng kế tiếp", source: '=nguồn', topic: '+chủ đề', level: 'Vận dụng' },
    { id: 'tq-other', subjectId: subjects[1].id, chapter: 1, question: 'Câu môn khác', options: ['Một', 'Hai', 'Ba', 'Bốn'], answer: 0, explanation: 'Giữ nguyên', source: 'Nguồn khác' }
  ];
  const library = { version: 2, subjects, questions, exams: [{ id: 'te0', subjectId: subjects[0].id, name: 'Đề thi được chia sẻ', durationMinutes: 15, chapterCounts: [{ chapterId: 1, count: 1 }, { chapterId: 2, count: 1 }], seed: 42 }], materials: [
    { id: 'tm0', subjectId: subjects[0].id, chapter: 1, title: 'Lý thuyết chương một ' + INJECTION, content: '# Lý thuyết\n\nDữ liệu UTF-8 và **Markdown**.\n\n' + INJECTION, tags: ['Biên'], createdAt: NOW, updatedAt: NOW },
    { id: 'tm1', subjectId: subjects[0].id, chapter: null, title: 'Tài liệu chung', content: 'Nội dung chung, không có chương.', tags: ['Chung'], createdAt: NOW, updatedAt: NOW },
    { id: 'tm-other', subjectId: subjects[1].id, chapter: 1, title: 'Riêng môn khác', content: 'Không được xuất cùng môn chính.', tags: [], createdAt: NOW, updatedAt: NOW }
  ] };
  Library.validate(library);
  const attempt = Engine.makeAttempt([questions[0]], { seed: 7, mode: 'practice', chapter: 1, subjectId: subjects[0].id, subjectName: subjects[0].name, chapters: subjects[0].chapters, now: NOW - 86400000 });
  attempt.status = 'done'; attempt.finishedAt = attempt.startedAt + 60000; attempt.answers.tq0 = 0;
  const toolkit = Toolkit.empty(NOW);
  toolkit.notes = [{ id: 'private-note', subjectId: subjects[0].id, questionId: 'tq0', text: 'PRIVATE_NOTE_DO_NOT_EXPORT', updatedAt: NOW }];
  toolkit.collections = [{ id: 'private-collection', subjectId: subjects[0].id, name: 'PRIVATE_COLLECTION', questionIds: ['tq0'] }];
  toolkit.weeklyGoals = [{ subjectId: subjects[0].id, target: 35 }];
  toolkit.preferences = { theme: 'light', reading: 'normal', compact: true, pinnedTools: ['flash', 'notes'] };
  Toolkit.normalize(toolkit);
  return { library, state: { subjectId: subjects[0].id, active: null, history: [attempt], learning: Learning.applyAttempt(Learning.empty(), attempt), reviewId: null, todaySettings: {} }, toolkit, bookmarks: { 'transfer-main': ['tq0'] }, goals: { 'transfer-main': { questions: 31, minutes: 22 } } };
}

async function harness(browser, server, mode, temporary) {
  const base = mode === 'file' ? pathToFileURL(path.join(PROJECT_ROOT, 'dist/index.html')).href : 'http://127.0.0.1:' + server.address().port;
  const context = await browser.newContext({ timezoneId: TZ, viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await context.addInitScript(now => { const Actual = Date; globalThis.Date = class extends Actual { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }; }, NOW);
  const page = await context.newPage(), errors = [], f = fixture();
  page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(10000);
  await page.goto(base); await page.locator('main h1').waitFor();
  await page.evaluate(async ({ f, KEY, LIB, TK, BOOK, GOALS, mode }) => {
    localStorage.clear(); sessionStorage.clear();
    for (const [key, value] of [[KEY, f.state], [LIB, f.library], [TK, f.toolkit], [BOOK, f.bookmarks], [GOALS, f.goals]]) localStorage.setItem(key, JSON.stringify(value));
    localStorage.setItem('tram-on-tap-w07-applied', '1');
    if (mode === 'server') { const current = await (await fetch('/api/library')).json(); const response = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library: f.library, expectedRevision: current.revision }) }); if (!response.ok) throw Error('Seed failed: ' + response.status); }
  }, { f, KEY, LIB, TK, BOOK, GOALS, mode });
  await page.reload(); await page.locator('main h1').waitFor();
  const saved = key => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const readLibrary = async () => mode === 'server' ? (await (await page.request.get(base + '/api/library')).json()).library : saved(LIB);
  const personal = async () => ({ state: await saved(KEY), toolkit: await saved(TK), bookmarks: await saved(BOOK), goals: await saved(GOALS) });
  const screenshot = async name => { await fs.mkdir(OUTPUT, { recursive: true }); const target = path.join(OUTPUT, 'transfer-' + mode + '-' + name + '.png'); await page.screenshot({ path: target, fullPage: false }); console.log('SCREENSHOT ' + target); };
  const download = async locator => { const [file] = await Promise.all([page.waitForEvent('download'), locator.click()]); return { name: file.suggestedFilename(), text: await fs.readFile(await file.path(), 'utf8') }; };
  const go = async kind => { await page.goto(base + '#' + (kind === 'questions' ? 'manage-questions' : 'manage-data')); await page.locator('#transfer-' + kind).waitFor(); };
  return { page, context, mode, temporary, base, errors, f, saved, readLibrary, personal, screenshot, download, go };
}

async function previewQuestions(h, text, file = false) {
  const { page } = h;
  const workflow = page.locator('#transfer-question-workflow');
  if (await workflow.count() && !await workflow.getAttribute('open').then(value => value !== null)) await workflow.locator(':scope > summary').click();
  if (file) await page.locator('#transfer-question-file').setInputFiles({ name: 'cau-hoi-đa-dòng.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
  else await page.locator('#transfer-question-text').fill(text);
  const before = await h.readLibrary(); await submit(questionForm(page));
  await preview(page, 'question').waitFor({ state: 'visible' });
  assert.deepEqual(await h.readLibrary(), before, 'Preview never applies content');
}
async function waitQuestionCount(h, count) {
  await h.page.waitForFunction(async ({ mode, LIB, count }) => { const library = mode === 'server' ? (await (await fetch('/api/library', { cache: 'no-store' })).json()).library : JSON.parse(localStorage.getItem(LIB)); return library.questions.length === count; }, { mode: h.mode, LIB, count });
}
async function confirmIfPresent(h) {
  const dialog = h.page.locator('#confirm-dialog[open]');
  if (await dialog.count()) { await dialog.locator('[value=submit]').click(); await dialog.waitFor({ state: 'hidden' }); }
}
async function assertPersonal(h, expected) { assert.deepEqual(await h.personal(), expected, 'Content transfer preserves current subject, learning, history, goals, bookmarks, notes, collections and preferences'); }
async function freshCourse(before, after, source) {
  const ids = new Set([...before.subjects, ...before.questions, ...before.exams, ...(before.materials || [])].map(item => item.id));
  const subject = after.subjects.find(item => !before.subjects.some(old => old.id === item.id)); assert(subject, 'Course import creates one new subject');
  assert.equal(after.subjects.length, before.subjects.length + 1);
  const safe = { ...source.subject }; delete safe.id;
  const copied = { ...subject }; delete copied.id;
  assert.deepEqual(copied, safe, 'Copied course has content-only subject metadata');
  assert.equal(Object.hasOwn(subject, 'examDate'), false, 'Personal exam date is not copied');
  for (const key of ['questions', 'exams', 'materials']) {
    const result = (after[key] || []).filter(item => item.subjectId === subject.id);
    assert.equal(result.length, source[key].length, key + ' count preserved');
    for (const [index, item] of result.entries()) { assert(!ids.has(item.id)); assert(!source[key].some(old => old.id === item.id), key + ' IDs remapped'); ids.add(item.id); const { id, subjectId, ...content } = item; const { id: oldId, subjectId: oldSubject, ...expected } = source[key][index]; assert.deepEqual(content, expected); }
    assert.deepEqual((after[key] || []).filter(item => item.subjectId !== subject.id), before[key] || [], key + ' outside copied course stays intact');
  }
  Library.validate(after); return subject;
}

async function questionChecks(h) {
  const { page } = h; await h.go('questions'); const baseline = await h.personal(), initial = await h.readLibrary();
  const incoming = csv([row('Dán nội dung mới ' + INJECTION), row(initial.questions[0].question), row(initial.questions[0].question)]);
  await previewQuestions(h, incoming);
  assert.match(await preview(page, 'question').innerText(), /trùng/iu); assert.equal(await apply(page, 'questions').isEnabled(), true);
  await apply(page, 'questions').click(); await confirmIfPresent(h); await waitQuestionCount(h, initial.questions.length + 1);
  const first = await h.readLibrary(); assert.equal(first.questions.filter(q => q.question === 'Dán nội dung mới ' + INJECTION).length, 1); assert.deepEqual(first.questions.slice(0, initial.questions.length), initial.questions); await assertPersonal(h, baseline);
  await page.reload(); await page.locator('#transfer-questions').waitFor(); assert.deepEqual(await h.readLibrary(), first, 'Question paste import persists across reload');
  await previewQuestions(h, incoming); assert.equal(await blocked(page, 'questions'), true, 'Duplicates are skipped by default'); assert.deepEqual(await h.readLibrary(), first);

  await page.locator('#transfer-question-text').fill(csv([row('Tạo bản sao cho phép')])); await submit(questionForm(page)); await preview(page, 'question').waitFor();
  await page.locator('#transfer-question-text').fill(csv([row('Văn bản đã thay đổi')]));
  assert.equal(await blocked(page, 'questions'), true, 'Editing source invalidates an approved preview');
  await submit(questionForm(page)); await preview(page, 'question').waitFor();
  await questionForm(page).locator('[name=transferSkipDuplicates]').uncheck();
  assert.equal(await blocked(page, 'questions'), true, 'Changing an import option invalidates preview');
  await questionForm(page).locator('[name=transferSkipDuplicates]').check();

  const mixed = csv([row('Dòng hợp lệ cùng tệp lỗi', 2), row('Dòng lỗi đáp án', 1, { answer: 'Z' })]);
  await previewQuestions(h, mixed, true); assert.match(await preview(page, 'question').innerText(), /không hợp lệ|lỗi/iu); assert.equal(await blocked(page, 'questions'), true, 'Invalid rows block the entire import by default'); assert.deepEqual(await h.readLibrary(), first);
  await questionForm(page).locator('[name=transferAllowPartial]').check(); assert.equal(await blocked(page, 'questions'), true, 'Partial import requires a new explicit preview');
  await submit(questionForm(page)); await preview(page, 'question').waitFor(); assert.equal(await apply(page, 'questions').isEnabled(), true);
  await apply(page, 'questions').click(); await confirmIfPresent(h); await waitQuestionCount(h, first.questions.length + 1);
  const partial = await h.readLibrary(); assert.equal(partial.questions.filter(q => q.question === 'Dòng hợp lệ cùng tệp lỗi').length, 1); assert.equal(partial.questions.filter(q => q.question === 'Dòng lỗi đáp án').length, 0); await assertPersonal(h, baseline);
  await page.reload(); await page.locator('#transfer-questions').waitFor(); assert.deepEqual(await h.readLibrary(), partial);

  await previewQuestions(h, csv([row('Không được nhập sau thay đổi thư viện')]));
  const tab = await h.context.newPage();
  try {
    await tab.goto(h.base + '#manage-questions'); await tab.locator('[data-manage-action=edit-question][data-id=tq0]').click();
    await tab.locator('#manage-editor [name=question]').fill(initial.questions[0].question + ' chỉnh từ cửa sổ khác');
    await tab.locator('#manage-editor button[type=submit]').click(); await tab.locator('#manage-editor[open]').waitFor({ state: 'hidden' });
    const changed = await h.readLibrary(); assert.notDeepEqual(changed, partial);
    await apply(page, 'questions').click(); await confirmIfPresent(h);
    await page.waitForFunction(() => /thay đổi|cửa sổ|tải lại/iu.test(document.querySelector('#toast')?.textContent + ' ' + document.querySelector('#transfer-questions')?.textContent));
    assert.deepEqual(await h.readLibrary(), changed, 'Stale preview cannot overwrite a concurrent library update');
  } finally { await tab.close(); }
  await page.reload(); await page.locator('#transfer-questions').waitFor(); await assertPersonal(h, baseline);
  assert.equal(await page.locator('#transfer-questions img,#transfer-questions script,#transfer-questions iframe').count(), 0); assert.equal(await page.evaluate(() => window.__transferInjected || 0), 0);
  console.log('PASS ' + h.mode + ' question transfer: real paste/file preview + explicit apply, duplicate skipping, atomic validation, partial opt-in, source/option invalidation, stale-library guard and reload persistence.');
}

async function exportAndCourseChecks(h) {
  const { page } = h; await h.go('questions'); const personal = await h.personal(); let current = await h.readLibrary();
  const questionExport = await h.download(page.locator('#transfer-question-export')); assert.match(questionExport.name, /\.csv$/i);
  const report = Transfer.analyzeQuestions(current, { subjectId: 'transfer-main', text: questionExport.text, skipDuplicates: false });
  assert.equal(report.counts.invalid, 0); const expectedQuestions = current.questions.filter(q => q.subjectId === 'transfer-main'); assert.equal(report.rows.length, expectedQuestions.length);
  for (let index = 0; index < report.rows.length; index++) { const { id, ...expected } = expectedQuestions[index]; assert.deepEqual(report.rows[index].question, expected, 'CSV multiline, quotes and formula-like text round-trip losslessly'); }
  assert.match(questionExport.text, /'=SUM\(1,2\)/); assert.match(questionExport.text, /'\+B2/);
  await previewQuestions(h, questionExport.text, true); await questionForm(page).locator('[name=transferSkipDuplicates]').uncheck(); await submit(questionForm(page));
  assert.equal(await apply(page, 'questions').isEnabled(), true, 'Duplicate import is allowed only after opt-out and another preview');
  await apply(page, 'questions').click(); await waitQuestionCount(h, current.questions.length + expectedQuestions.length);
  const csvCopy = await h.readLibrary();
  for (const [index, imported] of csvCopy.questions.slice(current.questions.length).entries()) { const { id, ...actual } = imported; const { id: previousId, ...expected } = expectedQuestions[index]; assert.notEqual(id, previousId); assert.deepEqual(actual, expected, 'Real UI CSV file import preserves multiline/CRLF, quotes and original formula-like values'); }
  current = csvCopy; await assertPersonal(h, personal);
  await page.reload(); await page.locator('#transfer-questions').waitFor(); assert.deepEqual(await h.readLibrary(), current);
  await h.go('course'); const courseExport = await h.download(action(page, 'export-course')); assert.match(courseExport.name, /\.json$/i);
  const pack = JSON.parse(courseExport.text); assert.deepEqual(pack, Transfer.exportCourse(current, 'transfer-main'));
  for (const secret of ['examDate', 'PRIVATE_NOTE', 'PRIVATE_COLLECTION', 'learning', 'history', 'bookmarks', 'preferences', 'todaySettings', '2027-02-13', '2027-03-14']) assert(!courseExport.text.includes(secret), 'Course export excludes private data: ' + secret);
  assert.equal(pack.subject.id, 'transfer-main'); assert(pack.materials.every(item => item.subjectId === 'transfer-main'));
  const markdown = await h.download(action(page, 'export-markdown')); assert.match(markdown.name, /\.md$/i); assert.equal(markdown.text, Transfer.courseMarkdown(current, 'transfer-main')); assert(markdown.text.includes(current.materials[0].content)); assert(!markdown.text.includes('Không được xuất cùng môn chính.'));
  await assertPersonal(h, personal);
  await page.locator('#transfer-course-file').setInputFiles({ name: 'mon-hoc.json', mimeType: 'application/json', buffer: Buffer.from(courseExport.text) });
  await submit(courseForm(page)); await preview(page, 'course').waitFor({ state: 'visible' }); assert.deepEqual(await h.readLibrary(), current, 'Course preview does not apply');
  assert.equal(await apply(page, 'course').isEnabled(), true); await apply(page, 'course').click(); await confirmIfPresent(h);
  await page.waitForFunction(count => document.querySelector('#subject-select').options.length === count, current.subjects.length + 1);
  const copied = await h.readLibrary(); await freshCourse(current, copied, pack); await assertPersonal(h, personal);
  await page.reload(); await page.locator('#transfer-course').waitFor(); assert.deepEqual(await h.readLibrary(), copied, 'Imported course persists after reload'); assert.equal(await page.locator('#subject-select').inputValue(), 'transfer-main');

  const duplicate = action(page, 'duplicate-course');
  if (await duplicate.count()) { await duplicate.click(); await confirmIfPresent(h); await page.waitForFunction(count => document.querySelector('#subject-select').options.length === count, copied.subjects.length + 1); await freshCourse(copied, await h.readLibrary(), { ...pack, subject: { ...pack.subject, name: pack.subject.name.slice(0, 139) + ' (bản sao)' } }); await assertPersonal(h, personal); }
  await page.locator('#transfer-course-file').setInputFiles({ name: 'broken.json', mimeType: 'application/json', buffer: Buffer.from('{invalid') });
  const beforeBad = await h.readLibrary(); await submit(courseForm(page)); assert.equal(await blocked(page, 'course'), true); assert.deepEqual(await h.readLibrary(), beforeBad);
  await page.locator('#transfer-course-file').setInputFiles({ name: 'private-data.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...pack, history: personal.state.history })) });
  await submit(courseForm(page)); assert.equal(await blocked(page, 'course'), true); assert.deepEqual(await h.readLibrary(), beforeBad);
  await assertPersonal(h, personal);
  console.log('PASS ' + h.mode + ' exports/course: CSV lossless round-trip + spreadsheet safety, content-only package, explicit preview/import, fresh-ID content copy, duplicate action, invalid/private package rejection and reload persistence.');
}

async function failedSaveChecks(h) {
  const { page } = h; await h.go('questions');
  const before = await h.readLibrary(), personal = await h.personal(), text = csv([row('Nguồn được giữ để thử lưu lại')]);
  await previewQuestions(h, text);
  if (h.mode === 'server') await page.route('**/api/library', route => route.request().method() === 'PUT' ? route.fulfill({ status: 507, contentType: 'application/json', body: JSON.stringify({ error: 'Máy chủ kiểm thử không ghi được thư viện. Hãy thử lại.' }) }) : route.continue());
  else await page.evaluate(key => { window.__transferSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('QA storage quota', 'QuotaExceededError'); return window.__transferSetItem.call(this, name, value); }; }, LIB);
  try {
    await apply(page, 'questions').click(); await page.locator('#transfer-questions [data-transfer-error]:not([hidden])').waitFor();
    assert.deepEqual(await h.readLibrary(), before, 'Failed content write leaves persisted library intact');
    assert.equal(await page.locator('#transfer-question-text').inputValue(), text.replace(/\r\n/g, '\n'), 'Failed write retains source text for retry');
    assert.equal(await apply(page, 'questions').isEnabled(), true, 'Failed write keeps checked preview available for retry');
    assert(!/Đã nối thêm|Đã thêm môn/iu.test(await page.locator('#transfer-questions [data-transfer-status]').innerText()), 'Failed write never claims success');
    await assertPersonal(h, personal);
  } finally {
    if (h.mode === 'server') await page.unroute('**/api/library');
    else await page.evaluate(() => { Storage.prototype.setItem = window.__transferSetItem; delete window.__transferSetItem; });
  }
  await apply(page, 'questions').click(); await waitQuestionCount(h, before.questions.length + 1); await assertPersonal(h, personal);
  await page.reload(); await page.locator('#transfer-questions').waitFor(); assert.equal((await h.readLibrary()).questions.filter(item => item.question === 'Nguồn được giữ để thử lưu lại').length, 1);
  console.log('PASS ' + h.mode + ' failure/retry: ' + (h.mode === 'file' ? 'browser quota' : 'server 507') + ' preserves source, checked preview, library and personal state; retry saves exactly once and survives reload.');
}

async function layoutChecks(h) {
  const { page } = h;
  for (const [theme, reading, widths] of [['light', 'normal', [320, 375, 414, 768, 1024, 1280, 1440]], ['dark', 'large', [320, 375, 768, 1440]]]) {
    await page.goto(h.base + '#settings?tool=preferences'); await page.locator('#tk-preferences [name=theme]').selectOption(theme); await page.locator('#tk-preferences [name=reading]').selectOption(reading); await submit(page.locator('#tk-preferences-form'));
    for (const width of widths) {
      await page.setViewportSize({ width, height: 1000 });
      for (const kind of ['questions', 'course']) {
        await h.go(kind);
        if (kind === 'questions') await previewQuestions(h, csv([row('Chuỗidàikhôngngắt'.repeat(35) + INJECTION), row('Câu lỗi kiểm tra kích thước', 999)]));
        else { const pack = Transfer.exportCourse(await h.readLibrary(), 'transfer-main'); await page.locator('#transfer-course-file').setInputFiles({ name: 'preview.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(pack)) }); await submit(courseForm(page)); await preview(page, 'course').waitFor(); }
        await page.evaluate(() => document.fonts.ready);
        const size = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
        const scope = '#transfer-' + kind;
        const primary = page.locator(scope + ' [data-transfer-analyze]');
        for (const hover of [false, true]) {
          if (hover) await primary.hover(); else await page.mouse.move(1, 1);
          await page.locator(scope).evaluate(async node => { await Promise.all(node.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))); });
          const colors = await primary.evaluate(node => { const style = getComputedStyle(node); return { color: style.color, background: style.backgroundColor, opacity: style.opacity, disabled: node.disabled }; });
          assert.equal(colors.disabled, false); assert.equal(colors.opacity, '1'); assert(contrast(colors.color, colors.background) >= 4.5, 'Enabled analyze control contrast >=4.5:1: ' + JSON.stringify({ kind, theme, width, hover, ...colors }));
        }
        await page.mouse.move(1, 1); await page.locator(scope).evaluate(async node => { await Promise.all(node.getAnimations({ subtree: true }).map(animation => animation.finished.catch(() => {}))); });
        const controls = await page.locator(scope + ' button,' + scope + ' select,' + scope + ' input:not([type=checkbox]),' + scope + ' textarea,' + scope + ' a.btn').evaluateAll(nodes => nodes.filter(node => node.getClientRects().length).map(node => { const r = node.getBoundingClientRect(), style = getComputedStyle(node); return { id: node.id, tag: node.tagName, text: (node.textContent || node.getAttribute('aria-label') || '').slice(0, 80), left: r.left, right: r.right, width: r.width, height: r.height, scroll: node.scrollWidth, client: node.clientWidth, label: node.labels ? [...node.labels].map(label => label.innerText.trim()).join(' ') : '', font: style.fontSize }; }));
        const bad = controls.filter(item => item.left < -1 || item.right > width + 1 || item.width < 24 || item.height < 40 || item.tag === 'BUTTON' && item.scroll > item.client + 2 || ['INPUT', 'SELECT', 'TEXTAREA'].includes(item.tag) && !item.label);
        const duplicateIds = await page.locator('[id]').evaluateAll(nodes => { const seen = new Set(), result = []; for (const node of nodes) { if (seen.has(node.id)) result.push(node.id); seen.add(node.id); } return result; });
        if (size.document > width || size.body > width || bad.length) { console.error('TRANSFER LAYOUT ' + JSON.stringify({ kind, theme, reading, width, size, bad })); await h.screenshot('layout-' + kind + '-' + theme + '-' + width + '-failure'); }
        assert(size.document <= width && size.body <= width, kind + ' ' + theme + ' ' + reading + ' ' + width + ' has no horizontal overflow: ' + JSON.stringify(size));
        assert.deepEqual(bad, [], kind + ' ' + theme + ' ' + width + ' primary controls fit, have visible labels and >=40px heights'); assert.deepEqual(duplicateIds, []); assert.equal(await page.locator('h1').count(), 1);
        assert.equal(await page.locator(scope + ' img,' + scope + ' script,' + scope + ' iframe').count(), 0); assert.equal(await page.evaluate(() => window.__transferInjected || 0), 0);
        if (h.mode === 'file' && ((theme === 'light' && [320, 1440].includes(width)) || theme === 'dark' && width === 320)) { await page.locator(scope).scrollIntoViewIfNeeded(); await h.screenshot(kind + '-' + theme + '-' + reading + '-' + width); }
      }
    }
  }
  console.log('PASS ' + h.mode + ' transfer layout: question/course previews, light at 320/375/414/768/1024/1280/1440 and dark/large at 320/375/768/1440, labels/tap targets/unique IDs/escaping and enabled+hover contrast >=4.5:1.');
}

async function main() {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'tram-transfer-')), dataDir = path.join(temporary, 'server-data'); await fs.mkdir(dataDir);
  const server = createServer({ dataDir, staticDir: path.join(PROJECT_ROOT, 'dist') }); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' }); console.log('Transfer isolated data: ' + temporary);
    for (const mode of ['file', 'server']) {
      if (process.env.TRANSFER_MODE && process.env.TRANSFER_MODE !== mode) continue;
      const h = await harness(browser, server, mode, temporary);
      try { if (!process.env.TRANSFER_FOCUS || process.env.TRANSFER_FOCUS === 'functional') { await questionChecks(h); await failedSaveChecks(h); await exportAndCourseChecks(h); } if (!process.env.TRANSFER_FOCUS || process.env.TRANSFER_FOCUS === 'layout') await layoutChecks(h); assert.deepEqual(h.errors, []); console.log('PASS ' + mode + ' v0.7 transfer browser regression.'); }
      catch (error) { await h.screenshot('failure').catch(() => {}); throw error; }
      finally { await h.context.close(); }
    }
  } finally { try { if (browser) await browser.close(); } finally { await new Promise(resolve => server.close(resolve)); } }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
