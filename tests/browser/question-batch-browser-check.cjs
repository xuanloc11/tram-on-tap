'use strict';

// Standalone browser regression. Both origins use disposable fixtures; the real
// application's data/ directory is never passed to createServer or written here.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const PROJECT_ROOT = require('../helpers/project-root.cjs');
const { chromium } = require('../helpers/browser-runtime.cjs');
const { createServer } = require('../../server.cjs');
const Library = require('../../dist/library');
const Engine = require('../../dist/engine');
const Learning = require('../../dist/learning-state');
const Toolkit = require('../../dist/study-toolkit');
const Transfer = require('../../dist/study-transfer');

const TZ = 'Asia/Ho_Chi_Minh';
process.env.TZ = TZ;
const NOW = new Date(2026, 11, 3, 12).getTime();
const KEY = 'tram-on-tap-v1', LIB = 'tram-on-tap-library-v2', TK = Toolkit.KEY;
const BOOK = 'tram-on-tap-bookmarks-v1', GOALS = 'tram-on-tap-study-goals-v1';
const OUTPUT = path.join(PROJECT_ROOT, 'output', 'playwright', 'question-batch');
const MAIN = 'batch-main', OTHER = 'batch-other';
const INJECTION = '<img src=x onerror="window.__batchInjected=1">';
const clone = value => JSON.parse(JSON.stringify(value));
const batch = page => page.locator('#question-batch');
const action = (page, name) => page.locator('[data-batch-action="' + name + '"]');
const form = page => page.locator('[data-batch-form]');
const field = (page, name) => form(page).locator('[name="' + name + '"]');
const checkbox = (page, id) => page.locator('input[data-batch-id="' + id + '"]');
const submit = element => element.locator('button[type="submit"],button:not([type])').first().click();

function contrast(foreground, background) {
  const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => { value /= 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  const a = luminance(foreground), b = luminance(background); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

function fixture() {
  const subjects = [
    { id: MAIN, name: 'Môn kiểm tra lô ' + INJECTION, code: 'BATCH', examDate: '2027-02-13', chapters: [{ id: 1, title: 'Chương một' }, { id: 2, title: 'Chương hai cần giữ đủ đề thi' }, { id: 3, title: 'Chương trống để nhận bản sao' }] },
    { id: OTHER, name: 'Môn riêng độc lập', chapters: [{ id: 1, title: 'Đại cương' }, { id: 2, title: 'Nâng cao' }] }
  ];
  const questions = Array.from({ length: 28 }, (_, index) => ({
    id: 'bq' + String(index).padStart(2, '0'), subjectId: MAIN, chapter: index < 26 ? 1 : 2,
    question: index === 0 ? '=SUM(1,2)\nDòng mới, dấu "nháy" ' + INJECTION : 'Câu lô ' + String(index).padStart(2, '0') + (index % 5 === 0 ? ' Gomnhom' : ''),
    options: index === 0 ? ['=A1', '+B2', '-C3', '@D4'] : ['Một ' + index, 'Hai ' + index, 'Ba ' + index, 'Bốn ' + index],
    answer: index % 4, explanation: 'Giải thích gốc ' + index, source: index === 0 ? '=nguồn' : 'Nguồn ' + index,
    topic: index % 3 === 0 ? 'Alpha' : 'Beta', level: index % 2 ? 'Vận dụng' : 'Cơ bản'
  }));
  questions.push({ id: 'bq-other', subjectId: OTHER, chapter: 1, question: 'Không được đụng câu môn khác', options: ['A riêng', 'B riêng', 'C riêng', 'D riêng'], answer: 2, topic: 'Riêng', level: 'Cơ bản' });
  const library = { version: 2, subjects, questions, exams: [
    { id: 'be-main', subjectId: MAIN, name: 'Đề cần giữ cấu trúc', durationMinutes: 15, chapterCounts: [{ chapterId: 1, count: 2 }, { chapterId: 2, count: 2 }], seed: 42 },
    { id: 'be-other', subjectId: OTHER, name: 'Đề độc lập', durationMinutes: 10, chapterCounts: [{ chapterId: 1, count: 1 }], seed: 9 }
  ], materials: [{ id: 'bm-main', subjectId: MAIN, chapter: 1, title: 'Tài liệu không đổi', content: '# Nội dung riêng', tags: ['Gốc'], createdAt: NOW, updatedAt: NOW }] };
  Library.validate(library);
  const attempt = Engine.makeAttempt([questions[0], questions[1]], { seed: 7, mode: 'practice', chapter: 1, subjectId: MAIN, subjectName: subjects[0].name, chapters: subjects[0].chapters, now: NOW - 86400000 });
  attempt.status = 'done'; attempt.finishedAt = attempt.startedAt + 60000; attempt.answers.bq00 = 0; attempt.answers.bq01 = 1;
  const active = Engine.makeAttempt([questions[0]], { seed: 8, mode: 'practice', chapter: 1, subjectId: MAIN, subjectName: subjects[0].name, chapters: subjects[0].chapters, now: NOW - 30000 });
  const toolkit = Toolkit.empty(NOW);
  toolkit.notes = [{ id: 'bn-main', subjectId: MAIN, questionId: 'bq00', text: 'Ghi chú cá nhân giữ nguyên', updatedAt: NOW }];
  toolkit.collections = [{ id: 'bc-main', subjectId: MAIN, name: 'Bộ câu đã học', questionIds: ['bq00', 'bq01'] }];
  toolkit.weeklyGoals = [{ subjectId: MAIN, target: 35 }];
  toolkit.preferences = { theme: 'light', reading: 'normal', compact: true, pinnedTools: ['flash', 'notes'] };
  Toolkit.normalize(toolkit);
  return { library, state: { subjectId: MAIN, active, history: [attempt], learning: Learning.applyAttempt(Learning.empty(), attempt), reviewId: null, todaySettings: {} }, toolkit, bookmarks: { [MAIN]: ['bq00', 'bq01'], [OTHER]: ['bq-other'] }, goals: { [MAIN]: { questions: 31, minutes: 22 } } };
}

async function harness(browser, server, mode) {
  const base = mode === 'file' ? pathToFileURL(path.join(PROJECT_ROOT, 'dist', 'index.html')).href : 'http://127.0.0.1:' + server.address().port;
  const context = await browser.newContext({ timezoneId: TZ, viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await context.addInitScript(now => { const Actual = Date; globalThis.Date = class extends Actual { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }; }, NOW);
  const page = await context.newPage(), errors = [];
  page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message));
  await page.goto(base); await page.locator('main h1').waitFor();
  const saved = key => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const readLibrary = async () => mode === 'server' ? (await (await page.request.get(base + '/api/library')).json()).library : saved(LIB);
  const personal = async () => ({ state: await saved(KEY), toolkit: await saved(TK), bookmarks: await saved(BOOK), goals: await saved(GOALS) });
  const reset = async (f = fixture()) => {
    await page.evaluate(async ({ f, mode, KEY, LIB, TK, BOOK, GOALS }) => {
      localStorage.clear(); sessionStorage.clear();
      for (const [key, value] of [[KEY, f.state], [LIB, f.library], [TK, f.toolkit], [BOOK, f.bookmarks], [GOALS, f.goals]]) localStorage.setItem(key, JSON.stringify(value));
      localStorage.setItem('tram-on-tap-w07-applied', '1');
      if (mode === 'server') { const current = await (await fetch('/api/library')).json(); const response = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library: f.library, expectedRevision: current.revision }) }); if (!response.ok) throw Error('Fixture save failed: ' + response.status); }
    }, { f, mode, KEY, LIB, TK, BOOK, GOALS });
    await page.goto(base + '#manage-questions'); await page.reload(); await batch(page).waitFor();
    assert.deepEqual(await readLibrary(), f.library, 'Fixture stays isolated and valid');
  };
  const screenshot = async name => { await fs.mkdir(OUTPUT, { recursive: true }); const target = path.join(OUTPUT, mode + '-' + name + '.png'); await page.screenshot({ path: target, fullPage: false }); console.log('SCREENSHOT ' + target); return target; };
  const waitLibrary = expected => page.waitForFunction(async ({ mode, LIB, expected }) => { const actual = mode === 'server' ? (await (await fetch('/api/library', { cache: 'no-store' })).json()).library : JSON.parse(localStorage.getItem(LIB)); return JSON.stringify(actual) === JSON.stringify(expected); }, { mode, LIB, expected });
  const waitCount = count => page.waitForFunction(async ({ mode, LIB, count }) => { const actual = mode === 'server' ? (await (await fetch('/api/library', { cache: 'no-store' })).json()).library : JSON.parse(localStorage.getItem(LIB)); return actual.questions.length === count; }, { mode, LIB, count });
  return { base, context, page, errors, mode, saved, readLibrary, personal, reset, screenshot, waitLibrary, waitCount };
}

async function selected(page, count) {
  await page.waitForFunction(count => Number(document.querySelector('[data-batch-count]')?.textContent.match(/\d+/)?.[0]) === count, count);
}
async function query(page, text) { await page.locator('[data-manage-form="filter"] [name="query"]').fill(text); await submit(page.locator('[data-manage-form="filter"]')); }
async function choose(page, ids) { for (const id of ids) { await query(page, id); await checkbox(page, id).check(); } await query(page, ''); await selected(page, ids.length); }
async function openForm(page) { const details = page.locator('[data-batch-workflow]'); if (await details.getAttribute('open') === null) await details.locator(':scope > summary').click(); await form(page).waitFor({ state: 'visible' }); }
async function operation(page, kind, chapter) { await openForm(page); await field(page, 'batchOperation').selectOption(kind); if (chapter !== undefined) await field(page, 'batchChapter').selectOption(String(chapter)); }
async function analyze(h) { const before = await h.readLibrary(); await submit(form(h.page)); await h.page.locator('[data-batch-preview]').waitFor({ state: 'visible' }); assert.deepEqual(await h.readLibrary(), before, 'Preview does not modify the library'); }
async function disabledApply(page) { return !await action(page, 'apply').count() || await action(page, 'apply').isDisabled() || !await action(page, 'apply').isVisible(); }
async function ready(page) { await page.locator('[data-batch-action="apply"]:not([disabled])').waitFor({ state: 'visible' }); }
async function personalUnchanged(h, before) { assert.deepEqual(await h.personal(), before, 'Batch operations preserve history snapshots, active attempt, learning, bookmarks, goals, notes, collections and preferences'); }
async function reload(h, expected) { await h.page.reload(); await batch(h.page).waitFor(); assert.deepEqual(await h.readLibrary(), expected, 'Saved result survives reload'); }

async function selectionChecks(h) {
  const { page } = h; await h.reset();
  const box = checkbox(page, 'bq00'); await box.focus(); await page.keyboard.press('Space'); await selected(page, 1);
  await page.locator('[data-manage-action="next-page"]').click(); await checkbox(page, 'bq12').check(); await selected(page, 2);
  await query(page, 'bq00'); assert.equal(await checkbox(page, 'bq00').isChecked(), true); await selected(page, 2);
  assert.match(await page.locator('[data-batch-outside]').innerText(), /1/, 'Hidden selected rows remain counted outside the filter');
  await query(page, 'Gomnhom'); await action(page, 'select-filtered').click(); await selected(page, 7);
  await query(page, ''); await action(page, 'clear').click(); await selected(page, 0);
  await action(page, 'select-page').click(); await selected(page, 12); assert.equal(await page.locator('input[data-batch-id]:checked').count(), 12);
  await page.locator('#subject-select').selectOption(OTHER); await checkbox(page, 'bq-other').waitFor(); await selected(page, 0); await checkbox(page, 'bq-other').check(); await selected(page, 1);
  await page.locator('#subject-select').selectOption(MAIN); await checkbox(page, 'bq00').waitFor(); await selected(page, 12); assert.equal(await page.locator('input[data-batch-id]:checked').count(), 12, 'Selections remain scoped to their own subject');
  await action(page, 'clear').click(); await selected(page, 0);
  console.log('PASS ' + h.mode + ' selection: keyboard checkbox, pagination, filtered select-all/outside count, page select-all, clear and subject scope.');
}

async function searchChecks(h) {
  const { page } = h, f = fixture(); f.library.questions[2].explanation = 'Đường biên độc nhất'; f.library.questions[3].source = 'TríchnguồnQA'; f.library.questions[4].options[2] = 'LựachọnQA'; await h.reset(f);
  for (const [text, id] of [['duong bien doc nhat', 'bq02'], ['trichnguonqa', 'bq03'], ['luachonqa', 'bq04']]) {
    await query(page, text); assert.equal(await page.locator('.manage-question-item').count(), 1, 'Bank search includes source, options and explanation with Vietnamese folding: ' + text); assert.equal(await checkbox(page, id).count(), 1);
  }
  await query(page, ''); assert.deepEqual(await h.readLibrary(), f.library);
  console.log('PASS ' + h.mode + ' bank search: explanation/source/options and accent-insensitive Vietnamese đ.');
}

async function previewChecks(h) {
  const { page } = h; await h.reset(); await choose(page, ['bq00', 'bq01']);
  await operation(page, 'copy', 3); await analyze(h); await ready(page);
  await page.locator('.manage-tabs a[href="#manage-exams"]').click();
  await page.locator('.manage-tabs a[href="#manage-questions"]').click();
  await selected(page, 2); await openForm(page);
  assert.equal(await disabledApply(page), true, 'Leaving the bank via navigation invalidates the preview, preserving selection');
  await analyze(h); await ready(page);
  await field(page, 'batchChapter').selectOption('2'); assert.equal(await disabledApply(page), true, 'Changing target invalidates preview');
  await analyze(h); await ready(page); await checkbox(page, 'bq01').uncheck(); await selected(page, 1); assert.equal(await disabledApply(page), true, 'Changing selection invalidates preview');
  await analyze(h); await ready(page); await field(page, 'batchOperation').selectOption('update'); assert.equal(await disabledApply(page), true, 'Changing operation invalidates preview');
  await field(page, 'batchSetTopic').check(); await field(page, 'batchTopic').fill('Mới ' + INJECTION); await analyze(h); await ready(page);
  await field(page, 'batchTopic').fill('Khác'); assert.equal(await disabledApply(page), true, 'Changing metadata invalidates preview');
  await analyze(h); await ready(page); await page.locator('#subject-select').selectOption(OTHER); await checkbox(page, 'bq-other').waitFor(); assert.equal(await disabledApply(page), true, 'Preview cannot be applied in another subject');
  await page.locator('#subject-select').selectOption(MAIN); await checkbox(page, 'bq00').waitFor(); assert.equal(await disabledApply(page), true, 'Returning to the subject requires a fresh preview');
  console.log('PASS ' + h.mode + ' preview: no write; target, operation, selection, topic and subject changes invalidate approval.');
}

async function mutationsChecks(h) {
  const { page } = h; await h.reset(); const personal = await h.personal(), before = await h.readLibrary();
  await choose(page, ['bq00', 'bq01']); await operation(page, 'copy', 3); await analyze(h); await ready(page);
  let release, writes = 0;
  if (h.mode === 'server') {
    const gate = new Promise(resolve => { release = resolve; });
    await page.route('**/api/library', async route => { if (route.request().method() !== 'PUT') return route.continue(); writes++; await gate; await route.continue(); });
    const reached = page.waitForRequest(request => request.method() === 'PUT' && request.url().endsWith('/api/library'));
    await page.evaluate(() => { const button = document.querySelector('[data-batch-action="apply"]'); button.click(); button.click(); });
    await reached;
    assert.equal(await batch(page).getAttribute('aria-busy'), 'true', 'Pending save is exposed accessibly');
    assert.equal(await batch(page).locator('button:enabled').count(), 0, 'Batch actions cannot double-submit while save is pending');
    await selected(page, 2); release();
  } else {
    await page.evaluate(key => { window.__batchSetItem = Storage.prototype.setItem; window.__batchWrites = 0; Storage.prototype.setItem = function (name, value) { if (name === key) window.__batchWrites++; return window.__batchSetItem.call(this, name, value); }; }, LIB);
    await page.evaluate(() => { const button = document.querySelector('[data-batch-action="apply"]'); button.click(); button.click(); });
  }
  try { await h.waitCount(before.questions.length + 2); await selected(page, 0); if (h.mode === 'file') writes = await page.evaluate(() => window.__batchWrites); assert.equal(writes, 1, 'Double activation persists exactly once'); }
  finally { if (h.mode === 'server') { release?.(); await page.unroute('**/api/library'); } else await page.evaluate(() => { Storage.prototype.setItem = window.__batchSetItem; delete window.__batchSetItem; }); }
  const copied = await h.readLibrary(); assert.deepEqual(copied.questions.slice(0, before.questions.length), before.questions); const additions = copied.questions.slice(before.questions.length); assert.equal(new Set(additions.map(q => q.id)).size, 2);
  additions.forEach((q, index) => { assert(!before.questions.some(old => old.id === q.id)); const { id, ...actual } = q; const { id: oldId, ...source } = before.questions[index]; assert.deepEqual(actual, { ...source, chapter: 3 }); });
  assert.deepEqual(copied.exams, before.exams); assert.deepEqual(copied.materials, before.materials); await personalUnchanged(h, personal); await reload(h, copied);
  await choose(page, ['bq00', 'bq01']); await operation(page, 'update'); await field(page, 'batchSetLevel').check(); await field(page, 'batchLevel').selectOption('Vận dụng'); await field(page, 'batchSetTopic').check(); await field(page, 'batchTopic').fill('Chủ đề mới ' + INJECTION); await analyze(h); await ready(page); await action(page, 'apply').click();
  const updated = clone(copied); for (const q of updated.questions.filter(q => ['bq00', 'bq01'].includes(q.id))) { q.level = 'Vận dụng'; q.topic = 'Chủ đề mới ' + INJECTION; }
  await h.waitLibrary(updated); await selected(page, 0); await personalUnchanged(h, personal); await reload(h, updated);
  await choose(page, ['bq04', 'bq05']); await operation(page, 'move', 3); await analyze(h); await ready(page); await action(page, 'apply').click(); const moved = clone(updated); for (const q of moved.questions.filter(q => ['bq04', 'bq05'].includes(q.id))) q.chapter = 3;
  await h.waitLibrary(moved); await selected(page, 0); await personalUnchanged(h, personal); await reload(h, moved); Library.validate(moved);
  assert.equal(await page.locator('#question-batch img,.manage-question-list img').count(), 0); assert.equal(await page.evaluate(() => window.__batchInjected || 0), 0);
  console.log('PASS ' + h.mode + ' mutations: exactly-once async copy with fresh IDs, metadata update, same-ID move, unchanged surrounding records and personal progress, persistence and HTML escaping.');
}

async function deletionChecks(h) {
  const { page } = h; await h.reset(); const before = await h.readLibrary(), personal = await h.personal();
  await choose(page, ['bq26', 'bq27']); await operation(page, 'delete'); await analyze(h); assert.equal(await disabledApply(page), true, 'Delete that causes an exam shortage is blocked'); assert.match(await page.locator('[data-batch-preview]').innerText(), /Đề cần giữ cấu trúc/); assert.deepEqual(await h.readLibrary(), before);
  await operation(page, 'move', 3); await analyze(h); assert.equal(await disabledApply(page), true, 'Move that causes an exam shortage is blocked'); assert.deepEqual(await h.readLibrary(), before);
  await action(page, 'clear').click(); await choose(page, ['bq00', 'bq01']); await operation(page, 'delete'); await analyze(h); await ready(page); await action(page, 'apply').click(); await page.locator('#confirm-dialog[open]').waitFor(); assert.deepEqual(await h.readLibrary(), before, 'Opening delete confirmation performs no write');
  await page.keyboard.press('Escape'); await page.locator('#confirm-dialog[open]').waitFor({ state: 'hidden' }); await selected(page, 2); assert.deepEqual(await h.readLibrary(), before, 'Cancelling deletion retains content and selection');
  await action(page, 'apply').click(); await page.locator('#confirm-dialog[open]').waitFor(); await page.locator('#confirm-dialog [value="submit"]').click(); await page.locator('#confirm-dialog[open]').waitFor({ state: 'hidden' }); const after = clone(before); after.questions = after.questions.filter(q => !['bq00', 'bq01'].includes(q.id)); await h.waitLibrary(after); await selected(page, 0); await personalUnchanged(h, personal); await reload(h, after); Library.validate(after);
  console.log('PASS ' + h.mode + ' deletion: exam-shortage move/delete blocked atomically, confirmation Escape keeps selection, explicit confirmation deletes exactly chosen IDs and preserves historical snapshots.');
}

async function failureChecks(h) {
  const { page } = h; await h.reset(); const before = await h.readLibrary(), personal = await h.personal(); await choose(page, ['bq00', 'bq01']); await operation(page, 'copy', 3); await analyze(h); await ready(page);
  if (h.mode === 'server') await page.route('**/api/library', route => route.request().method() === 'PUT' ? route.fulfill({ status: 507, contentType: 'application/json', body: JSON.stringify({ error: 'Máy chủ kiểm thử chưa ghi được. Hãy thử lại.' }) }) : route.continue());
  else await page.evaluate(key => { window.__batchSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('QA quota failure', 'QuotaExceededError'); return window.__batchSetItem.call(this, name, value); }; }, LIB);
  try { await action(page, 'apply').click(); await page.locator('[data-batch-error]:not([hidden])').waitFor(); await selected(page, 2); assert.deepEqual(await h.readLibrary(), before); assert.equal(await field(page, 'batchOperation').inputValue(), 'copy'); assert.equal(await field(page, 'batchChapter').inputValue(), '3'); await ready(page); await personalUnchanged(h, personal); }
  finally { if (h.mode === 'server') await page.unroute('**/api/library'); else await page.evaluate(() => { Storage.prototype.setItem = window.__batchSetItem; delete window.__batchSetItem; }); }
  await action(page, 'apply').click(); await h.waitCount(before.questions.length + 2); await selected(page, 0); const after = await h.readLibrary(); await personalUnchanged(h, personal); await reload(h, after);
  console.log('PASS ' + h.mode + ' failed save: ' + (h.mode === 'server' ? 'server 507' : 'storage quota') + ' retains selection, options and preview; retry persists exactly once.');
}

async function conflictChecks(h) {
  const { page } = h; await h.reset(); const personal = await h.personal(); await choose(page, ['bq00', 'bq01']); await operation(page, 'copy', 3); await analyze(h); await ready(page);
  const tab = await h.context.newPage();
  try {
    await tab.goto(h.base + '#manage-questions'); await tab.locator('[data-manage-action="edit-question"][data-id="bq00"]').click(); await tab.locator('#manage-editor [name="topic"]').fill('Thay đổi đồng thời từ thẻ khác'); await tab.locator('#manage-editor button[type="submit"]').click(); await tab.locator('#manage-editor[open]').waitFor({ state: 'hidden' });
    const changed = await h.readLibrary(); assert.equal(changed.questions.find(q => q.id === 'bq00').topic, 'Thay đổi đồng thời từ thẻ khác');
    if (!await disabledApply(page)) await action(page, 'apply').click();
    await page.waitForFunction(() => { const root = document.querySelector('#question-batch'); const apply = root?.querySelector('[data-batch-action="apply"]'); return !apply || apply.disabled || /thay đổi|xem trước|cửa sổ|tải lại/iu.test(root?.querySelector('[data-batch-error]')?.textContent || ''); });
    assert.deepEqual(await h.readLibrary(), changed, 'Stale preview never overwrites a concurrent change'); await selected(page, 2); await personalUnchanged(h, personal);
  } finally { await tab.close(); }
  console.log('PASS ' + h.mode + ' conflict: real second-tab edit rejects stale batch approval and keeps selection and latest library.');
}

async function exportChecks(h) {
  const { page } = h; await h.reset(); const before = await h.readLibrary(), personal = await h.personal(); await choose(page, ['bq00', 'bq12']); await query(page, 'NoSuchQuestion'); await selected(page, 2);
  const [download] = await Promise.all([page.waitForEvent('download'), action(page, 'export').click()]); assert.match(download.suggestedFilename(), /\.csv$/i); const text = await fs.readFile(await download.path(), 'utf8');
  const report = Transfer.analyzeQuestions(before, { subjectId: MAIN, text, skipDuplicates: false }); assert.equal(report.counts.invalid, 0); assert.equal(report.rows.length, 2, 'CSV contains selected IDs only, including rows hidden by filters');
  report.rows.forEach((row, index) => { const { id, ...expected } = before.questions.find(q => q.id === ['bq00', 'bq12'][index]); assert.deepEqual(row.question, expected, 'CSV round-trips multiline content, quotes, formulas and all selected content'); });
  for (const formula of ["'=SUM(1,2)", "'=A1", "'+B2", "'-C3", "'@D4", "'=nguồn"]) assert(text.includes(formula), 'CSV neutralizes spreadsheet formula ' + formula);
  assert(!text.includes('Không được đụng câu môn khác')); assert.deepEqual(await h.readLibrary(), before); await personalUnchanged(h, personal); await selected(page, 2);
  console.log('PASS ' + h.mode + ' CSV: exact selected IDs across pages/filter, multiline/quotes round-trip, spreadsheet formula safety and no state write.');
}

async function metadataEdgeChecks(h) {
  const { page } = h; await h.reset(); const before = await h.readLibrary(), personal = await h.personal(); await choose(page, ['bq00', 'bq01']);
  await operation(page, 'move', 1); await analyze(h); assert.equal(await disabledApply(page), true, 'Moving to the existing chapter is a no-op');
  await operation(page, 'update'); await analyze(h); assert.equal(await disabledApply(page), true, 'Metadata update requires an explicitly selected field');
  await field(page, 'batchSetTopic').check(); const draft = 'Chủ đề dự thảo'; await field(page, 'batchTopic').fill(draft); await field(page, 'batchTopic').press('Home'); await field(page, 'batchTopic').press('ArrowRight'); await page.keyboard.insertText('X');
  const edited = draft.slice(0, 1) + 'X' + draft.slice(1); assert.equal(await field(page, 'batchTopic').inputValue(), edited); assert.equal(await field(page, 'batchTopic').evaluate(node => node.selectionStart), 2, 'Typing preserves the topic caret while invalidating preview');
  await checkbox(page, 'bq02').check(); await selected(page, 3); assert.equal(await field(page, 'batchTopic').inputValue(), edited, 'Changing row selection retains the metadata draft');
  await field(page, 'batchSetTopic').uncheck(); await field(page, 'batchSetLevel').check(); await field(page, 'batchLevel').selectOption('Vận dụng'); await analyze(h); await ready(page); await action(page, 'apply').click();
  const changed = clone(before); for (const q of changed.questions.filter(q => ['bq00', 'bq01', 'bq02'].includes(q.id))) q.level = 'Vận dụng'; await h.waitLibrary(changed); await selected(page, 0); await personalUnchanged(h, personal);
  await choose(page, ['bq00', 'bq01']); await analyze(h); assert.equal(await disabledApply(page), true, 'Updating identical metadata offers no write');
  await field(page, 'batchSetTopic').check(); await field(page, 'batchTopic').fill(''); await analyze(h); await ready(page); await action(page, 'apply').click(); const cleared = clone(changed); for (const q of cleared.questions.filter(q => ['bq00', 'bq01'].includes(q.id))) delete q.topic;
  await h.waitLibrary(cleared); await selected(page, 0); await personalUnchanged(h, personal); await reload(h, cleared);
  console.log('PASS ' + h.mode + ' metadata edges: no-op/field opt-in, topic draft and caret, opted-out topic preserved, explicit empty topic removes only chosen values.');
}

async function confirmationConflictChecks(h) {
  const { page } = h; await h.reset(); const personal = await h.personal(); await choose(page, ['bq00', 'bq01']); await operation(page, 'delete'); await analyze(h); await ready(page); await action(page, 'apply').click(); await page.locator('#confirm-dialog[open]').waitFor();
  const tab = await h.context.newPage();
  try {
    await tab.goto(h.base + '#manage-exams'); await tab.locator('[data-manage-action="edit-exam"][data-id="be-main"]').click(); await tab.locator('#manage-editor [name="count-1"]').fill('26'); await tab.locator('#manage-editor button[type="submit"]').click(); await tab.locator('#manage-editor[open]').waitFor({ state: 'hidden' }); const latest = await h.readLibrary(); assert.equal(latest.exams.find(exam => exam.id === 'be-main').chapterCounts.find(item => item.chapterId === 1).count, 26);
    await page.locator('#confirm-dialog [value="submit"]').click(); await page.locator('#confirm-dialog[open]').waitFor({ state: 'hidden' }); await page.locator('[data-batch-error]:not([hidden])').waitFor(); assert.deepEqual(await h.readLibrary(), latest, 'A change made while delete confirmation is open cannot be overwritten or create an invalid exam'); await selected(page, 2); await personalUnchanged(h, personal); Library.validate(latest);
  } finally { await tab.close(); }
  console.log('PASS ' + h.mode + ' deferred confirmation: real second-tab exam allocation change rejects the pending delete, keeps latest exam/content, selection and progress.');
}

async function layoutChecks(h) {
  const { page } = h; const f = fixture(); f.library.subjects[0].chapters[2].title = 'Chươngđíchdàikhôngngắt'.repeat(6); f.library.questions[0].topic = 'Chủđềdàikhôngngắt'.repeat(10); f.library.questions[0].question += '\n' + 'Nộidungdàikhôngngắt'.repeat(24); await h.reset(f);
  for (const [theme, reading, widths] of [['light', 'normal', [320, 375, 414, 768, 1024, 1280, 1440]], ['dark', 'large', [320, 375, 414, 768, 1024, 1280, 1440]]]) {
    await page.goto(h.base + '#settings?tool=preferences'); await page.locator('#tk-preferences [name="theme"]').selectOption(theme); await page.locator('#tk-preferences [name="reading"]').selectOption(reading); await submit(page.locator('#tk-preferences-form'));
    await page.goto(h.base + '#manage-questions'); await batch(page).waitFor(); if (await action(page, 'clear').count()) await action(page, 'clear').click(); await choose(page, ['bq00', 'bq01']); await operation(page, 'copy', 3); await analyze(h); await ready(page);
    for (const width of widths) {
      await page.setViewportSize({ width, height: 1000 }); await page.evaluate(() => document.fonts.ready); await batch(page).scrollIntoViewIfNeeded();
      const result = await page.evaluate(() => {
        const root = document.querySelector('#question-batch'); const visible = node => node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden';
        const fields = [...root.querySelectorAll('button,select,input,summary')].filter(visible).map(node => { const target = node.matches('input[type="checkbox"]') ? node.closest('label') || node : node; const box = target.getBoundingClientRect(); return { name: node.name || node.dataset.batchAction || node.tagName, left: box.left, right: box.right, width: box.width, height: box.height, label: node.labels ? [...node.labels].map(label => label.textContent.trim()).join(' ') || node.getAttribute('aria-label') : null }; });
        const rowChecks = [...document.querySelectorAll('input[data-batch-id]')].filter(visible).map(node => { const box = (node.closest('label') || node).getBoundingClientRect(); return { name: node.dataset.batchId, left: box.left, right: box.right, width: box.width, height: box.height, label: node.getAttribute('aria-label') || [...node.labels].map(label => label.textContent.trim()).join(' ') }; });
        const elements = [...document.querySelectorAll('[id]')], ids = elements.map(node => node.id); return { viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth, fields, rowChecks, duplicates: ids.filter((id, index) => ids.indexOf(id) !== index) };
      });
      const invalid = [...result.fields, ...result.rowChecks].filter(item => item.left < -1 || item.right > width + 1 || item.width < 43.5 || item.height < 43.5 || item.label !== null && !item.label);
      if (result.document > width || result.body > width || invalid.length) { await h.screenshot('layout-' + theme + '-' + width + '-failure'); console.error(JSON.stringify({ theme, reading, width, ...result, invalid }, null, 2)); }
      assert(result.document <= width && result.body <= width, 'No horizontal page overflow at ' + theme + '/' + reading + '/' + width); assert.deepEqual(invalid, [], 'Batch controls and row selection have labels, fit viewport and provide 44px targets at ' + theme + '/' + width); assert.deepEqual(result.duplicates, []);
      const primary = action(page, 'apply'); await primary.hover();
      const samples = await primary.evaluate(async node => { const samples = [], collect = () => { const style = getComputedStyle(node); samples.push({ color: style.color, background: style.backgroundColor }); }; collect(); for (let i = 0; i < 5; i++) { await new Promise(requestAnimationFrame); collect(); } await Promise.all(node.getAnimations().map(animation => animation.finished.catch(() => {}))); collect(); return samples; });
      for (const sample of samples) assert(contrast(sample.color, sample.background) >= 4.5, 'Primary text remains >=4.5:1 through hover at ' + theme + '/' + width + ': ' + JSON.stringify(sample));
      await page.mouse.move(0, 0);
      await field(page, 'batchOperation').focus(); await page.keyboard.press('Tab'); const focus = await page.evaluate(() => { const el = document.activeElement, style = getComputedStyle(el), box = el.getBoundingClientRect(); return { inBatch: Boolean(el.closest('#question-batch')), visible: el.getClientRects().length > 0 && box.right <= innerWidth + 1 && box.left >= -1, focusVisible: el.matches(':focus-visible'), outlineStyle: style.outlineStyle, outlineWidth: parseFloat(style.outlineWidth), boxShadow: style.boxShadow }; });
      assert(focus.inBatch && focus.visible && focus.focusVisible, 'Keyboard navigation reaches a visible batch field'); assert(focus.outlineWidth > 0 && focus.outlineStyle !== 'none' || focus.boxShadow !== 'none', 'Keyboard focus has a visible indicator');
      assert.equal(await page.locator('#question-batch img,#question-batch script,#question-batch iframe,.manage-question-list img').count(), 0); assert.equal(await page.evaluate(() => window.__batchInjected || 0), 0);
      if (h.mode === 'file' || [320, 1440].includes(width)) { await batch(page).scrollIntoViewIfNeeded(); await h.screenshot(theme + '-' + reading + '-' + width); }
    }
  }
  console.log('PASS ' + h.mode + ' layout: visible form/preview in light/normal and dark/large at 320/375/414/768/1024/1280/1440; no overflow, 44px controls/selection targets, labels, keyboard focus, unique IDs and escaped text.');
}

async function main() {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'tram-question-batch-')), dataDir = path.join(temporary, 'server-data'); await fs.mkdir(dataDir);
  const server = createServer({ dataDir, staticDir: path.join(PROJECT_ROOT, 'dist') }); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' }); console.log('Batch isolated data: ' + temporary);
    for (const mode of ['file', 'server']) {
      if (process.env.BATCH_MODE && process.env.BATCH_MODE !== mode) continue;
      const h = await harness(browser, server, mode);
      try {
        if (!process.env.BATCH_FOCUS || process.env.BATCH_FOCUS === 'functional') {
          const checks = [selectionChecks, searchChecks, previewChecks, mutationsChecks, deletionChecks, failureChecks, conflictChecks, exportChecks, metadataEdgeChecks, confirmationConflictChecks];
          const only = process.env.BATCH_CHECK?.split(',');
          for (const [index, check] of checks.entries()) if ((!only || only.includes(check.name)) && (!process.env.BATCH_START || index >= checks.findIndex(check => check.name === process.env.BATCH_START))) { console.log('RUN ' + mode + ' ' + check.name); await check(h); }
        }
        if (!process.env.BATCH_FOCUS || process.env.BATCH_FOCUS === 'layout') await layoutChecks(h);
        assert.deepEqual(h.errors, [], 'No uncaught browser error'); console.log('PASS ' + mode + ' question batch real-browser regression.');
      } catch (error) { await h.screenshot('failure').catch(() => {}); throw error; }
      finally { await h.context.close(); }
    }
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
