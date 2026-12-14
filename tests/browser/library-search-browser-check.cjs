'use strict';

// Real Chrome regression. Both origins use disposable fixtures. The real data/
// directory is never read, written, or passed to createServer by this harness.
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

const TZ = 'Asia/Ho_Chi_Minh'; process.env.TZ = TZ;
const NOW = new Date(2026, 11, 3, 12).getTime();
const KEY = 'tram-on-tap-v1', LIB = 'tram-on-tap-library-v2', TK = Toolkit.KEY;
const BOOK = 'tram-on-tap-bookmarks-v1', GOALS = 'tram-on-tap-study-goals-v1';
const MAIN = 'search-main', OTHER = 'search-other', EMPTY = 'search-empty';
const OUTPUT = path.join(PROJECT_ROOT, 'output', 'playwright', 'library-search');
const INJECTION = '<img src=x onerror="window.__librarySearchInjected=1">';
const clone = value => JSON.parse(JSON.stringify(value));
const root = page => page.locator('#library-search');
const form = page => page.locator('#library-search-form');
const field = (page, name) => form(page).locator('[name="' + name + '"]');
const action = (page, name) => page.locator('[data-library-search-action="' + name + '"]');
const cards = page => page.locator('[data-library-search-result]');
const card = (page, id) => page.locator('[data-library-search-result][data-library-search-id="' + id + '"]');
const dialog = page => page.locator('#library-search-dialog[open]');
const detailAction = (page, name) => dialog(page).locator('[data-library-search-action="' + name + '"]');
const submit = element => element.locator('button[type="submit"],button:not([type])').first().click();

function fixture() {
  const subjects = [
    { id: MAIN, name: 'Môn Đường dẫn Cầunối ' + INJECTION, code: 'QA-MAIN', description: 'Môn kiểm tra thư viện', chapters: [{ id: 1, title: 'Đặc tả yêu cầu ChươngAlpha', short: 'Yêu cầu' }, { id: 2, title: 'Thiết kế ChươngBeta', short: 'Thiết kế' }] },
    { id: OTHER, name: 'Môn thứ hai độc lập', code: 'QA-OTHER', chapters: [{ id: 1, title: 'Đại cương' }, { id: 2, title: 'Nâng cao' }] },
    { id: EMPTY, name: 'Môn chỉ có lý thuyết', chapters: [] }
  ];
  const questions = Array.from({ length: 30 }, (_, index) => ({
    id: 'sq' + String(index).padStart(2, '0'), subjectId: MAIN, chapter: index < 24 ? 1 : 2,
    question: 'Câu cầu nối ' + String(index).padStart(2, '0') + (index === 0 ? ' ' + INJECTION + '\n' + 'Nộidungdàikhôngngắt'.repeat(30) : index === 9 ? ' MệnhđềIota' : ''),
    options: ['Một lựa chọn ' + index, index === 1 ? 'Lựa chọn bí mật Đỗquyên' : 'Hai lựa chọn ' + index, 'Ba lựa chọn ' + index, 'Bốn lựa chọn ' + index],
    answer: index % 4, explanation: index === 2 ? 'Đường biên đỏ độc nhất' : 'Giải thích nguyên bản ' + index,
    source: index === 3 ? 'Tríchnguồn kiểm định NguồnZeta' : 'Nguồn chuẩn ' + index,
    topic: index === 4 ? 'Đồ thị trạng thái ChủđềOmega' : 'Chủ đề thông thường', level: index % 2 ? 'Vận dụng' : 'Cơ bản'
  }));
  for (let index = 0; index < 3; index++) questions.push({ id: 'sq-other-' + index, subjectId: OTHER, chapter: index < 2 ? 1 : 2, question: 'Cầu nối môn khác ' + index, options: ['A riêng ' + index, 'B riêng ' + index, 'C riêng ' + index, 'D riêng ' + index], answer: 1, explanation: 'Lời giải môn khác ' + index, topic: 'Riêng', source: 'Nguồn riêng' });
  const materials = Array.from({ length: 17 }, (_, index) => ({
    id: 'sm' + String(index).padStart(2, '0'), subjectId: MAIN, chapter: index === 16 ? null : index < 12 ? 1 : 2,
    title: index === 0 ? 'Tiêu đề Đặcbiệt ' + INJECTION : 'Bài cầu nối ' + String(index).padStart(2, '0'),
    content: '# Kiến thức nền\n\nCầu nối kiến thức đã lưu. ' + (index === 1 ? 'Đặc tả đường biên NộiDungTheta.' : 'Nội dung đọc hiểu ' + index) + (index === 0 ? '\n\nHTML là chữ: ' + INJECTION + '\n\n' + 'Chữdàikhôngngắt'.repeat(60) : ''),
    tags: index === 2 ? ['NhãnĐỏ', 'Đồ thị'] : ['Cơ bản'], createdAt: NOW + index, updatedAt: NOW + index
  }));
  materials.push({ id: 'sm-other', subjectId: OTHER, chapter: 1, title: 'Lý thuyết môn riêng', content: '# Bài môn khác\n\nCầu nối độc lập an toàn.', tags: ['Riêng'], createdAt: NOW, updatedAt: NOW });
  materials.push({ id: 'sm-other-general', subjectId: OTHER, chapter: null, title: 'Tổng quan môn khác', content: 'Cầu nối chung môn khác.', tags: ['Chung'], createdAt: NOW, updatedAt: NOW });
  materials.push({ id: 'sm-empty-general', subjectId: EMPTY, chapter: null, title: 'Bài không cần chương', content: 'Cầu nối chung của môn chỉ có lý thuyết.', tags: ['Chung'], createdAt: NOW, updatedAt: NOW });
  const library = { version: 2, subjects, questions, materials, exams: [] }; Library.validate(library);
  const done = Engine.makeAttempt(questions.slice(0, 2), { seed: 5, mode: 'practice', subjectId: MAIN, subjectName: subjects[0].name, chapter: 1, chapters: subjects[0].chapters, now: NOW - 86400000 });
  done.status = 'done'; done.finishedAt = done.startedAt + 60000; done.answers.sq00 = 0; done.answers.sq01 = 1;
  const active = Engine.makeAttempt(questions.slice(0, 3), { seed: 7, mode: 'practice', subjectId: MAIN, subjectName: subjects[0].name, chapter: 1, chapters: subjects[0].chapters, now: NOW - 30000 });
  active.answers.sq00 = 0; active.current = 1; active.flags = ['sq01'];
  const toolkit = Toolkit.empty(NOW);
  toolkit.notes = [{ id: 'sn-main', subjectId: MAIN, questionId: 'sq00', text: 'Ghi chú cần giữ', updatedAt: NOW }];
  toolkit.collections = [{ id: 'sc-main', subjectId: MAIN, name: 'Bộ câu giữ nguyên', questionIds: ['sq00', 'sq01'] }];
  toolkit.weeklyGoals = [{ subjectId: MAIN, target: 32 }];
  toolkit.preferences = { theme: 'light', reading: 'normal', compact: true, pinnedTools: ['flash', 'notes'] }; Toolkit.normalize(toolkit);
  return { library, state: { subjectId: MAIN, active, history: [done], learning: Learning.applyAttempt(Learning.empty(), done), reviewId: null, todaySettings: {} }, toolkit, bookmarks: { [MAIN]: ['sq01'], [OTHER]: ['sq-other-1'] }, goals: { [MAIN]: { questions: 25, minutes: 15 } } };
}

async function harness(browser, server, mode) {
  const base = mode === 'file' ? pathToFileURL(path.join(PROJECT_ROOT, 'dist', 'index.html')).href : 'http://127.0.0.1:' + server.address().port;
  const context = await browser.newContext({ timezoneId: TZ, viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(now => { const ActualDate = Date; const current = () => Number(sessionStorage.getItem('library-search-now')) || now; globalThis.Date = class extends ActualDate { constructor(...args) { super(...(args.length ? args : [current()])); } static now() { return current(); } }; }, NOW);
  const page = await context.newPage(), errors = []; page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message));
  await page.goto(base); await page.locator('main h1').waitFor();
  const saved = key => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const personal = () => page.evaluate(keys => Object.fromEntries(keys.map(key => [key, JSON.parse(localStorage.getItem(key))])), [KEY, TK, BOOK, GOALS]);
  const readLibrary = async () => mode === 'file' ? saved(LIB) : (await (await page.request.get(base + '/api/library')).json()).library;
  const go = async (params = {}) => { const query = typeof params === 'string' ? params : new URLSearchParams(params).toString(); await page.goto(base + '#library-search' + (query ? '?' + query : '')); await root(page).waitFor(); };
  const reset = async (f = fixture()) => {
    await page.evaluate(async ({ f, mode, KEY, LIB, TK, BOOK, GOALS }) => {
      localStorage.clear(); sessionStorage.clear();
      for (const [key, value] of [[KEY, f.state], [LIB, f.library], [TK, f.toolkit], [BOOK, f.bookmarks], [GOALS, f.goals]]) localStorage.setItem(key, JSON.stringify(value));
      localStorage.setItem('tram-on-tap-w07-applied', '1');
      if (mode === 'server') { const before = await (await fetch('/api/library')).json(); const result = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library: f.library, expectedRevision: before.revision }) }); if (!result.ok) throw Error('Isolated fixture seed failed: ' + result.status); }
    }, { f, mode, KEY, LIB, TK, BOOK, GOALS });
    await go(); await page.reload(); await root(page).waitFor(); assert.deepEqual(await readLibrary(), f.library);
  };
  const screenshot = async label => { await fs.mkdir(OUTPUT, { recursive: true }); const target = path.join(OUTPUT, mode + '-' + label + '.png'); await page.screenshot({ path: target, fullPage: false }); console.log('SCREENSHOT ' + target); return target; };
  const advance = time => page.evaluate(time => sessionStorage.setItem('library-search-now', String(time)), time);
  return { base, context, page, mode, errors, saved, personal, readLibrary, go, reset, screenshot, advance };
}

async function search(h, values = {}) {
  const { page } = h;
  await field(page, 'query').fill(values.query || '');
  await field(page, 'subjectId').selectOption(values.subjectId || '');
  await field(page, 'kind').selectOption(values.kind || 'all');
  if (await field(page, 'chapter').isEnabled()) await field(page, 'chapter').selectOption(values.chapter || '');
  await submit(form(page)); await root(page).waitFor();
  assert.equal(new URLSearchParams(page.url().split('?')[1] || '').get('page') || '1', '1', 'Applying filters resets URL pagination');
}
const resultIds = page => cards(page).evaluateAll(nodes => nodes.map(node => node.dataset.librarySearchId));
async function only(h, id) { assert.deepEqual(await resultIds(h.page), [id]); }
async function unchanged(h, before) { assert.deepEqual(await h.personal(), before, 'Search and reading preserve active answers, history, learning, notes, collections, goals, bookmarks and preferences'); }
async function unchangedExceptSubject(h, before) { const actual = await h.personal(), expected = clone(before); expected[KEY].subjectId = actual[KEY].subjectId; assert.deepEqual(actual, expected, 'Navigation changes only the explicitly selected subject'); }
async function escaped(h, scope = '#library-search,#library-search-dialog') { assert.equal(await h.page.locator(scope.split(',').map(s => s + ' img,' + s + ' script,' + s + ' iframe,' + s + ' [onerror]').join(',')).count(), 0); assert.equal(await h.page.evaluate(() => window.__librarySearchInjected || 0), 0); }
async function close(h) { await h.page.keyboard.press('Escape'); await dialog(h.page).waitFor({ state: 'hidden' }); }
async function openQuestion(h, id) { await card(h.page, id).locator('[data-library-search-action="question"]').click(); await dialog(h.page).waitFor(); }
async function counts(h, expected) {
  const actual = await h.page.locator('#library-search-status').evaluate(node => ({ total: Number(node.dataset.total), question: Number(node.dataset.questionCount), material: Number(node.dataset.materialCount), text: node.textContent }));
  assert.equal(actual.total, expected.total, 'Applied kind count: ' + actual.text);
  assert.equal(actual.question, expected.question, 'Question count remains before kind filter: ' + actual.text);
  assert.equal(actual.material, expected.material, 'Material count remains before kind filter: ' + actual.text);
}

async function queryChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal(), library = await h.readLibrary();
  for (const [query, id] of [
    ['lua chon bi mat doquyen', 'sq01'], ['duong bien do doc nhat', 'sq02'], ['trichnguon nguonzeta', 'sq03'], ['do thi chudeomega', 'sq04'], ['sq07', 'sq07'], ['menhdeiota cau', 'sq09'],
    ['tieu de dacbiet', 'sm00'], ['noidungtheta duong bien', 'sm01'], ['nhando do thi', 'sm02'], ['sm05', 'sm05']
  ]) { await search(h, { query }); await only(h, id); }
  await search(h, { query: 'QA-MAIN chuongbeta' }); assert.equal(await cards(page).count(), 10, 'Course code and chapter labels join the AND-search index');
  assert((await resultIds(page)).every(id => /^sq2[4-9]$|^sm1[2-5]$/.test(id)));
  await search(h, { query: 'đường dẫn chươngalpha sq08' }); await only(h, 'sq08');
  await search(h, { query: 'khôngtồntại cầu nối' }); assert.equal(await cards(page).count(), 0, 'All words must match rather than OR-match');
  await search(h, { query: INJECTION }); assert.equal(await cards(page).count(), 12); await escaped(h);
  await unchanged(h, before); assert.deepEqual(await h.readLibrary(), library);
  console.log('PASS ' + h.mode + ' field search: prompt/options/explanation/source/topic/IDs/course/chapter and material title/content/tags; Vietnamese accents/đ, AND words, escaping and read-only state.');
}

async function scopePaginationChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal();
  await search(h); await counts(h, { total: 53, question: 33, material: 20 }); assert.equal(await cards(page).count(), 12);
  await search(h, { subjectId: MAIN }); await counts(h, { total: 47, question: 30, material: 17 });
  await search(h, { subjectId: MAIN, kind: 'question' }); await counts(h, { total: 30, question: 30, material: 17 });
  await search(h, { subjectId: MAIN, kind: 'question', query: 'cau', chapter: '1' }); await counts(h, { total: 24, question: 24, material: 12 });
  assert.equal(await cards(page).count(), 12); const first = await resultIds(page);
  await page.locator('[data-library-search-action="page"][data-library-search-page="2"]').click();
  assert.equal(new URLSearchParams(page.url().split('?')[1]).get('page'), '2'); assert.equal(await cards(page).count(), 12); const second = await resultIds(page); assert(second.every(id => !first.includes(id)), 'Only the current 12 items are mounted');
  assert.equal(await page.locator('[data-library-search-result][hidden]').count(), 0);
  await page.reload(); await root(page).waitFor(); assert.deepEqual(await resultIds(page), second); assert.equal(await field(page, 'subjectId').inputValue(), MAIN); assert.equal(await field(page, 'kind').inputValue(), 'question'); assert.equal(await field(page, 'query').inputValue(), 'cau'); assert.equal(await field(page, 'chapter').inputValue(), '1');
  await page.goBack(); await root(page).waitFor(); assert.deepEqual(await resultIds(page), first, 'Native Back restores URL filters and page');
  await page.goForward(); await root(page).waitFor(); assert.deepEqual(await resultIds(page), second);
  await h.go({ page: '5' }); assert.equal(await cards(page).count(), 5, 'Last global page contains only the final five results');
  await search(h, { subjectId: MAIN, kind: 'material', chapter: 'general' }); await only(h, 'sm16'); await counts(h, { total: 1, question: 0, material: 1 });
  await search(h, { subjectId: MAIN, kind: 'question', chapter: 'general' }); assert.equal(await cards(page).count(), 0); await counts(h, { total: 0, question: 0, material: 1 });
  await search(h, { subjectId: OTHER, chapter: '2' }); await only(h, 'sq-other-2'); await counts(h, { total: 1, question: 1, material: 0 });
  await search(h, { subjectId: EMPTY, chapter: 'general' }); await only(h, 'sm-empty-general');
  await search(h, { subjectId: MAIN, query: 'sq00', kind: 'question', chapter: '1' });
  const applied = page.url(); await field(page, 'query').fill('bản nháp chưa gửi'); await field(page, 'kind').selectOption('material');
  await page.locator('#subject-select').dispatchEvent('change'); await root(page).waitFor();
  assert.equal(await field(page, 'query').inputValue(), 'bản nháp chưa gửi', 'Incidental shell rerender preserves unsubmitted query'); assert.equal(await field(page, 'kind').inputValue(), 'material'); assert.equal(page.url(), applied); await only(h, 'sq00');
  await unchanged(h, before);
  console.log('PASS ' + h.mode + ' filters/counts: strict course/chapter/general/kind, per-kind totals before kind, only 12 mounted, URL page/reload/Back/Forward and dirty form after incidental render.');
}

async function readerBookmarkChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal();
  await search(h, { query: 'sq00' }); const opener = card(page, 'sq00').locator('[data-library-search-action="question"]'); await opener.click(); await dialog(page).waitFor();
  assert.equal(await dialog(page).evaluate(node => node.tagName === 'DIALOG' && node.matches(':modal')), true, 'Question reader is a real native modal');
  assert.equal(await dialog(page).locator('ol li').count(), 4, 'All original choices are readable'); assert.equal(await dialog(page).locator('input[name="answer"]').count(), 0, 'Reader cannot submit an answer');
  assert.equal(await dialog(page).locator('[data-library-search-answer]').getAttribute('open'), null); await detailAction(page, 'close').focus(); await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('#library-search-dialog'))), true);
  await dialog(page).locator('[data-library-search-reveal]').click(); assert.notEqual(await dialog(page).locator('[data-library-search-answer]').getAttribute('open'), null); assert.match(await dialog(page).innerText(), /Giải thích nguyên bản 0/); await escaped(h); await unchanged(h, before);
  await close(h); assert.equal(await opener.evaluate(node => document.activeElement === node), true, 'Escape restores the opening result button'); await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('#library-search-dialog'))), false, 'Closed reader leaves no focus trap');
  await opener.click(); await dialog(page).waitFor(); assert.equal(await dialog(page).locator('[data-library-search-answer]').getAttribute('open'), null, 'Answer is collapsed on every new reader open'); await close(h);
  await search(h, { query: 'sq-other-0' }); await openQuestion(h, 'sq-other-0'); assert.equal(await detailAction(page, 'bookmark').getAttribute('aria-pressed'), 'false'); await detailAction(page, 'bookmark').click(); assert.equal(await detailAction(page, 'bookmark').getAttribute('aria-pressed'), 'true');
  const marked = await h.saved(BOOK); assert.deepEqual(marked[MAIN], before[BOOK][MAIN], 'Bookmark uses the result course rather than selected shell course'); assert.deepEqual(marked[OTHER], ['sq-other-1', 'sq-other-0']);
  const expected = clone(before); expected[BOOK] = marked; await unchanged(h, expected); await close(h); await page.reload(); await root(page).waitFor(); await openQuestion(h, 'sq-other-0'); assert.equal(await detailAction(page, 'bookmark').getAttribute('aria-pressed'), 'true', 'Explicit bookmark persists'); await close(h);
  await search(h, { query: 'sq05' }); await openQuestion(h, 'sq05'); const durable = await h.personal();
  await page.evaluate(key => { window.__searchSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('Isolated search quota test', 'QuotaExceededError'); return window.__searchSetItem.call(this, name, value); }; }, BOOK);
  try { await detailAction(page, 'bookmark').click(); const warning = dialog(page).locator('[data-library-search-reader-error]'); await warning.waitFor({ state: 'visible' }); assert.match(await warning.innerText(), /chưa|không|phiên|bộ nhớ/iu, 'Failed persistence is reported truthfully'); await unchanged(h, durable); }
  finally { await page.evaluate(() => { Storage.prototype.setItem = window.__searchSetItem; delete window.__searchSetItem; }); }
  await close(h); await page.reload(); await root(page).waitFor(); await openQuestion(h, 'sq05'); assert.equal(await detailAction(page, 'bookmark').getAttribute('aria-pressed'), 'false', 'Failed bookmark is not claimed durable after reload'); await close(h);
  console.log('PASS ' + h.mode + ' native question reader: full choices, collapsed answer, read-only state, Escape/focus return/no leaked trap, course-scoped bookmark persistence and quota failure truth.');
}

async function bookmarkLimitChecks(h) {
  const { page } = h, f = fixture();
  f.bookmarks[MAIN] = ['sq01', ...Array.from({ length: 9999 }, (_, index) => 'saved-limit-' + index)];
  require('../../dist/bookmarks').normalizeData({ version: 1, subjects: f.bookmarks });
  await h.reset(f); const before = await h.personal(), raw = await page.evaluate(key => localStorage.getItem(key), BOOK);
  await search(h, { query: 'sq00' }); await openQuestion(h, 'sq00'); assert.equal(await detailAction(page, 'bookmark').getAttribute('aria-pressed'), 'false');
  await detailAction(page, 'bookmark').click(); const warning = dialog(page).locator('[data-library-search-reader-error]'); await warning.waitFor({ state: 'visible' });
  assert((await warning.innerText()).trim().length > 0, 'The per-course bookmark limit is reported visibly'); assert.equal(await detailAction(page, 'bookmark').getAttribute('aria-pressed'), 'false', 'Rejected addition does not claim saved state');
  assert.equal(await page.evaluate(key => localStorage.getItem(key), BOOK) === raw, true, 'Rejected 10001st bookmark preserves the exact durable raw store'); await unchanged(h, before);
  if (h.mode === 'file') await h.screenshot('bookmark-limit-rejected');
  await close(h); await search(h, { query: 'sq01' }); await openQuestion(h, 'sq01'); assert.equal(await detailAction(page, 'bookmark').getAttribute('aria-pressed'), 'true');
  await detailAction(page, 'bookmark').click(); assert.equal(await detailAction(page, 'bookmark').getAttribute('aria-pressed'), 'false', 'Removing a saved current question still works after a rejected addition');
  const removed = await h.saved(BOOK); assert.equal(removed[MAIN].length, 9999); assert.equal(removed[MAIN].includes('sq01'), false); assert.deepEqual(removed[OTHER], before[BOOK][OTHER]);
  const expected = clone(before); expected[BOOK] = removed; await unchanged(h, expected);
  await close(h); await search(h, { query: 'sq00' }); await openQuestion(h, 'sq00'); await detailAction(page, 'bookmark').click(); assert.equal(await detailAction(page, 'bookmark').getAttribute('aria-pressed'), 'true', 'Store remains usable and accepts a new bookmark after space is freed');
  assert.equal(await dialog(page).locator('[data-library-search-reader-error]').isVisible(), false); const recovered = await h.saved(BOOK); assert.equal(recovered[MAIN].length, 10000); assert.equal(recovered[MAIN].includes('sq00'), true); assert.equal(recovered[MAIN].includes('sq01'), false); expected[BOOK] = recovered; await unchanged(h, expected);
  await close(h); await page.reload(); await root(page).waitFor(); await openQuestion(h, 'sq00'); assert.equal(await detailAction(page, 'bookmark').getAttribute('aria-pressed'), 'true', 'Successful recovery remains saved after reload'); await close(h);
  console.log('PASS ' + h.mode + ' bookmark limit: valid 10000-ID course rejects the 10001st visibly with unchanged aria/raw/personal state; removal succeeds, new save recovers and persists after reload.');
}

async function navigationChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal();
  await search(h, { subjectId: MAIN, kind: 'material' }); await page.locator('[data-library-search-action="page"][data-library-search-page="2"]').click(); const list = page.url(), ids = await resultIds(page), id = ids[0];
  await card(page, id).locator('[data-library-search-action="material"]').click(); await page.locator('.materials-page[data-material-mode="reader"]').waitFor(); assert.equal(new URLSearchParams(page.url().split('?')[1]).get('material'), id); await unchanged(h, before);
  await page.goBack(); await root(page).waitFor(); assert.equal(page.url(), list); assert.deepEqual(await resultIds(page), ids); await page.reload(); await root(page).waitFor(); assert.deepEqual(await resultIds(page), ids);
  await search(h, { subjectId: OTHER, kind: 'material' }); await card(page, 'sm-other').locator('[data-library-search-action="material"]').click(); await page.locator('#material-prose').waitFor(); assert.match(await page.locator('#material-prose').innerText(), /Bài môn khác/); assert.equal(await page.locator('#subject-select').inputValue(), OTHER); await unchangedExceptSubject(h, before);
  await page.goBack(); await root(page).waitFor(); assert.equal(await field(page, 'subjectId').inputValue(), OTHER);
  await search(h, { query: 'sq00' }); await openQuestion(h, 'sq00'); await detailAction(page, 'explore').click(); await page.locator('#explorer-form').waitFor(); assert.equal(await page.locator('#subject-select').inputValue(), MAIN); assert.equal(await page.locator('#explorer-form [name="chapter"]').inputValue(), '1'); await unchangedExceptSubject(h, before);
  await page.goBack(); await root(page).waitFor(); assert.equal(await field(page, 'query').inputValue(), 'sq00');
  await page.goto(h.base + '#materials?material=missing-saved-material'); await page.locator('.materials-page').waitFor(); assert.match(await page.locator('main h1').innerText(), /Không tìm thấy/); await unchangedExceptSubject(h, before);
  console.log('PASS ' + h.mode + ' navigation: saved theory opens existing reader in its course, native Back restores page/scope, question opens correct explorer chapter, missing saved theory is safe.');
}

async function practiceChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal(); await search(h, { query: 'sq-other-2' }); await openQuestion(h, 'sq-other-2');
  await detailAction(page, 'practice').click(); await page.locator('#confirm-dialog[open]').waitFor(); await unchanged(h, before); assert.equal(await page.locator('#subject-select').inputValue(), MAIN, 'Course does not switch before replacing active attempt is confirmed');
  await page.keyboard.press('Escape'); await page.locator('#confirm-dialog[open]').waitFor({ state: 'hidden' }); await unchanged(h, before); assert(page.url().includes('#library-search'));
  if (!await dialog(page).count()) await openQuestion(h, 'sq-other-2');
  await detailAction(page, 'practice').click(); await page.locator('#confirm-dialog[open]').waitFor(); await page.locator('#confirm-dialog [value="submit"]').click(); await page.locator('#question-title').waitFor();
  const after = await h.personal(), active = after[KEY].active;
  assert.equal(active.subjectId, OTHER); assert.equal(active.chapter, 2); assert.equal(active.mode, 'practice'); assert.equal(active.status, 'active'); assert.equal(after[KEY].subjectId, OTHER);
  assert(active.questionSnapshots.length > 0 && active.questionSnapshots.every(q => q.subjectId === OTHER && q.chapter === 2), 'Practice uses only the clicked course/chapter');
  assert.deepEqual(after[KEY].history, before[KEY].history); assert.deepEqual(after[KEY].learning, before[KEY].learning); assert.deepEqual(after[BOOK], before[BOOK]); assert.deepEqual(after[TK], before[TK]); assert.deepEqual(after[GOALS], before[GOALS]);
  console.log('PASS ' + h.mode + ' practice: active answers/history/learning survive reading and cancellation; only confirmed replacement changes course and creates correct chapter practice.');
}

async function invalidChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal();
  for (const params of [{ subjectId: 'missing-subject' }, { subjectId: MAIN, chapter: '999' }, { subjectId: MAIN, chapter: '-1' }, { kind: 'not-a-kind' }, { page: 'NaN' }, { page: '-7' }, { subjectId: INJECTION }]) {
    await h.go(params); const message = page.locator('#library-search-error'); await message.waitFor({ state: 'visible' }); assert((await message.innerText()).trim().length > 0, 'Invalid route provides a safe visible error'); assert.equal(await cards(page).count(), 0, 'Stale or invalid URL never silently widens to all courses'); await escaped(h); await unchanged(h, before);
  }
  await h.go({ subjectId: MAIN, kind: 'material', chapter: 'general', query: 'khôngcó' }); assert.equal(await cards(page).count(), 0); assert.equal(await field(page, 'subjectId').inputValue(), MAIN); assert.equal(await field(page, 'chapter').inputValue(), 'general');
  await action(page, 'reset').first().click(); assert.equal(await field(page, 'query').inputValue(), ''); assert.equal(await cards(page).count(), 12); await unchanged(h, before);
  console.log('PASS ' + h.mode + ' URL safety: real missing course/chapter, invalid kind/page, malicious scope, safe errors, no silent scope widening and useful zero-result recovery.');
}

async function entryChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal();
  await page.goto(h.base + '#home'); await page.locator('main h1').waitFor();
  assert(await page.locator('main a[href="#library-search"]').count() > 0, 'Home offers library search entry');
  assert(await page.locator('.sidebar a[href="#library-search"]').count() > 0, 'Desktop navigation offers library search');
  await page.locator('.library-search-shortcut').click(); await root(page).waitFor(); assert.equal(await field(page, 'query').evaluate(node => document.activeElement === node), true);
  await page.goto(h.base + '#home'); await page.locator('main h1').focus(); await page.keyboard.press('Control+Shift+F'); await root(page).waitFor(); assert.equal(await field(page, 'query').evaluate(node => document.activeElement === node), true, 'Ctrl+Shift+F opens search and focuses query');
  await field(page, 'query').fill('Bản nháp phím tắt'); const url = page.url(); await page.keyboard.press('Control+Shift+F'); assert.equal(page.url(), url); assert.equal(await field(page, 'query').inputValue(), 'Bản nháp phím tắt', 'Shortcut does not hijack input');
  await search(h, { query: 'sq00' }); await openQuestion(h, 'sq00'); const readerURL = page.url(); await page.keyboard.press('Control+Shift+F'); assert.equal(page.url(), readerURL); assert.equal(await dialog(page).count(), 1, 'Shortcut does not close a modal reader'); await close(h); await unchanged(h, before);
  console.log('PASS ' + h.mode + ' entry: home/nav/topbar, Ctrl+Shift+F focuses search, input/modal guards preserve context and active attempt.');
}

async function timedExpiryChecks(h) {
  const { page } = h, f = fixture(), course = f.library.subjects[0];
  f.state.active = Engine.makeAttempt(f.library.questions.filter(q => q.subjectId === MAIN), { seed: 11, mode: 'exam', chapterCounts: [{ chapterId: 1, count: 2 }], durationMinutes: 1, subjectId: MAIN, subjectName: course.name, chapters: course.chapters, now: NOW - 30000 });
  f.state.active.answers[f.state.active.questions[0].id] = 1;
  await h.reset(f); const timed = await h.personal(); await search(h, { query: 'sq00' }); await openQuestion(h, 'sq00'); await unchanged(h, timed);
  await h.advance(NOW + 31000); await page.waitForURL(/#result$/); await page.locator('main h1').waitFor(); assert.equal(await page.locator('#library-search-dialog').count(), 0, 'Timed attempt expiry removes the old native reader');
  assert.equal(await page.locator('main h1').evaluate(node => document.activeElement === node), true, 'Expiry restores focus to the resulting route');
  const after = await h.personal(); assert.equal(after[KEY].active.status, 'done'); assert.equal(after[KEY].active.reason, 'timeout'); assert.deepEqual(after[KEY].active.answers, timed[KEY].active.answers); assert.equal(after[KEY].history.length, timed[KEY].history.length + 1); assert.deepEqual(after[KEY].history.slice(1), timed[KEY].history); assert.deepEqual(after[TK], timed[TK]); assert.deepEqual(after[BOOK], timed[BOOK]); assert.deepEqual(after[GOALS], timed[GOALS]);
  console.log('PASS ' + h.mode + ' expiry: timed attempt auto-submit closes reader, preserves answers/history and focuses result.');
}

async function homeEntryLayoutChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal();
  for (const width of [320, 375, 1440]) {
    await page.setViewportSize({ width, height: 1000 }); await page.goto(h.base + '#home');
    const entry = page.locator('main .study-start-panel a[href="#library-search"]'); await entry.waitFor(); await entry.scrollIntoViewIfNeeded();
    await geometry(h, 'main .study-start-panel .section-heading', 'home-search-entry-' + width);
    await entry.focus(); assert.equal(await entry.evaluate(node => document.activeElement === node), true); if (h.mode === 'file') await h.screenshot('home-search-entry-' + width);
    await page.keyboard.press('Enter'); await root(page).waitFor(); assert.equal(await field(page, 'query').evaluate(node => document.activeElement === node), true, 'Home search entry focuses query at ' + width);
  }
  await unchanged(h, before); console.log('PASS ' + h.mode + ' Home entry layout: 320/375/1440, no overflow, 44px search CTA and keyboard Enter focuses search without personal writes.');
}

async function draftBackChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal();
  await h.go({ subjectId: MAIN, kind: 'question', chapter: '1', query: 'cau', page: '2' }); const applied = page.url(), ids = await resultIds(page);
  await field(page, 'query').fill('Bản nháp rời trang chưa gửi'); await field(page, 'kind').selectOption('material');
  await page.locator('.sidebar a.nav-item[href="#home"]').click(); await page.locator('main h1').waitFor(); await page.goBack(); await root(page).waitFor();
  assert.equal(page.url(), applied); assert.equal(await field(page, 'query').inputValue(), 'cau', 'Back restores the applied query after leaving a dirty search form'); assert.equal(await field(page, 'kind').inputValue(), 'question'); assert.equal(await field(page, 'subjectId').inputValue(), MAIN); assert.equal(await field(page, 'chapter').inputValue(), '1'); assert.deepEqual(await resultIds(page), ids);
  await page.reload(); await root(page).waitFor(); assert.equal(await field(page, 'query').inputValue(), 'cau'); assert.deepEqual(await resultIds(page), ids); await unchanged(h, before);
  console.log('PASS ' + h.mode + ' dirty search leave/Back: URL query/kind/course/chapter/page replace abandoned draft and survive reload without personal writes.');
}

async function expiryFailureChecks(h) {
  const { page } = h, f = fixture(), course = f.library.subjects[0];
  f.state.active = Engine.makeAttempt(f.library.questions.filter(q => q.subjectId === MAIN), { seed: 13, mode: 'exam', chapterCounts: [{ chapterId: 1, count: 2 }], durationMinutes: 1, subjectId: MAIN, subjectName: course.name, chapters: course.chapters, now: NOW - 30000 });
  f.state.active.answers[f.state.active.questions[0].id] = 2;
  await h.reset(f); const before = await h.personal(); await search(h, { query: 'sq00' }); await openQuestion(h, 'sq00');
  await page.evaluate(key => { window.__searchProgressSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('Isolated completion quota test', 'QuotaExceededError'); return window.__searchProgressSetItem.call(this, name, value); }; }, KEY);
  try {
    await h.advance(NOW + 31000); await page.locator('.progress-save-warning').waitFor();
    assert.equal(await page.locator('#library-search-dialog').count(), 0, 'Failed timed completion closes the reader before displaying retry UI');
    await unchanged(h, before); await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('#library-search-dialog'))), false, 'Retry UI has no orphan modal focus trap');
  } finally { await page.evaluate(() => { Storage.prototype.setItem = window.__searchProgressSetItem; delete window.__searchProgressSetItem; }); }
  await page.locator('.progress-save-warning [data-action="submit"]').click(); await page.waitForURL(/#result$/); assert.equal((await h.saved(KEY)).active.status, 'done');
  console.log('PASS ' + h.mode + ' failed expiry: quota preserves durable active attempt and personal state, removes old reader without hashchange, and retry commits completion.');
}

function contrast(foreground, background) {
  const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => { value /= 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  const a = luminance(foreground), b = luminance(background); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}
async function textContrastChecks(h) {
  const { page } = h; await h.reset();
  for (const [theme, reading] of [['light', 'normal'], ['dark', 'large']]) {
    await page.goto(h.base + '#settings?tool=preferences'); await page.locator('#tk-preferences [name="theme"]').selectOption(theme); await page.locator('#tk-preferences [name="reading"]').selectOption(reading); await submit(page.locator('#tk-preferences-form')); await h.go({ subjectId: MAIN });
    for (const width of [320, 375, 414, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 1000 }); await openQuestion(h, 'sq01'); await dialog(page).locator('[data-library-search-reveal]').click();
      const samples = await page.locator('#library-search p,#library-search label,#library-search h1,#library-search h2,#library-search h3,#library-search-dialog p,#library-search-dialog li,#library-search-dialog h2,#library-search-dialog h3,#library-search-dialog h4,#library-search-dialog summary').evaluateAll(nodes => nodes.filter(node => node.getClientRects().length && node.textContent.trim()).map(node => {
        let background = node; while (background && /^(transparent|rgba\(0, 0, 0, 0\))$/.test(getComputedStyle(background).backgroundColor)) background = background.parentElement;
        return { text: node.textContent.slice(0, 90), foreground: getComputedStyle(node).color, background: background ? getComputedStyle(background).backgroundColor : 'rgb(255, 255, 255)' };
      }));
      const bad = samples.map(sample => ({ ...sample, ratio: contrast(sample.foreground, sample.background) })).filter(sample => sample.ratio < 4.5);
      if (bad.length) { console.error('SEARCH TEXT CONTRAST ' + JSON.stringify({ theme, reading, width, bad }, null, 2)); await h.screenshot('text-contrast-' + theme + '-' + width + '-failure'); }
      assert.deepEqual(bad, [], 'Search and reader body/metadata text have >=4.5:1 contrast at ' + theme + '/' + width);
      if (h.mode === 'file' && [320, 1440].includes(width)) await h.screenshot(theme + '-' + reading + '-reader-readable-' + width);
      await close(h);
    }
  }
  console.log('PASS ' + h.mode + ' text contrast: search labels/results/metadata and revealed question options/answer/explanation/source >=4.5:1 at all 7 widths in light/normal and dark/large.');
}
async function geometry(h, selector, label) {
  const { page } = h;
  const result = await page.locator(selector).evaluate(node => {
    const visible = item => item.getClientRects().length && getComputedStyle(item).visibility !== 'hidden';
    const controls = [...node.querySelectorAll('input,select,button,a.btn,summary')].filter(visible).map(item => { const r = item.getBoundingClientRect(); return { tag: item.tagName, text: (item.textContent || item.name || '').slice(0, 70), left: r.left, right: r.right, width: r.width, height: r.height, scroll: item.scrollWidth, client: item.clientWidth, label: item.labels ? [...item.labels].map(label => label.textContent.trim()).join(' ') || item.getAttribute('aria-label') : null }; });
    const ids = [...document.querySelectorAll('[id]')].map(item => item.id);
    return { viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth, controls, duplicates: ids.filter((id, index) => ids.indexOf(id) !== index), dialogScroll: node.scrollWidth, dialogWidth: node.clientWidth };
  });
  const invalid = result.controls.filter(item => item.left < -1 || item.right > result.viewport + 1 || item.width < 43.5 || item.height < 43.5 || item.label !== null && !item.label || item.tag === 'BUTTON' && item.scroll > item.client + 2);
  if (result.document > result.viewport || result.body > result.viewport || invalid.length || result.dialogScroll > result.dialogWidth + 1) { await h.screenshot(label + '-failure'); console.error('SEARCH LAYOUT ' + JSON.stringify({ label, ...result, invalid }, null, 2)); }
  assert(result.document <= result.viewport && result.body <= result.viewport, label + ': no horizontal page overflow'); assert(result.dialogScroll <= result.dialogWidth + 1, label + ': content fits its container'); assert.deepEqual(invalid, [], label + ': visible labeled 44px targets fit without clipped button text'); assert.deepEqual(result.duplicates, []);
  await escaped(h);
}
async function layoutChecks(h) {
  const { page } = h; await h.reset();
  for (const [theme, reading] of [['light', 'normal'], ['dark', 'large']]) {
    await page.goto(h.base + '#settings?tool=preferences'); await page.locator('#tk-preferences [name="theme"]').selectOption(theme); await page.locator('#tk-preferences [name="reading"]').selectOption(reading); await submit(page.locator('#tk-preferences-form')); await h.go({ subjectId: MAIN });
    for (const width of [320, 375, 414, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 1000 }); await page.evaluate(() => document.fonts.ready); await root(page).scrollIntoViewIfNeeded(); await geometry(h, '#library-search', theme + '-' + reading + '-results-' + width);
      await field(page, 'query').focus(); await page.keyboard.press('Tab'); const focus = await page.evaluate(() => { const item = document.activeElement, style = getComputedStyle(item); return { inForm: Boolean(item.closest('#library-search-form')), visible: item.matches(':focus-visible'), outline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 || style.boxShadow !== 'none' }; }); assert(focus.inForm && focus.visible && focus.outline, 'Visible keyboard focus at ' + width);
      const primary = form(page).locator('button[type="submit"]');
      for (const hover of [false, true]) { if (hover) await primary.hover(); else await page.mouse.move(0, 0); await primary.evaluate(async node => { await Promise.all(node.getAnimations().map(animation => animation.finished.catch(() => {}))); }); const colors = await primary.evaluate(node => { const style = getComputedStyle(node); return { foreground: style.color, background: style.backgroundColor }; }); assert(contrast(colors.foreground, colors.background) >= 4.5, theme + '/' + width + ': enabled search contrast >=4.5:1: ' + JSON.stringify(colors)); }
      await page.mouse.move(0, 0); await root(page).scrollIntoViewIfNeeded(); if (h.mode === 'file') await h.screenshot(theme + '-' + reading + '-results-' + width);
      await openQuestion(h, 'sq00'); await geometry(h, '#library-search-dialog[open]', theme + '-' + reading + '-dialog-' + width); assert.equal(await dialog(page).locator('[data-library-search-answer]').getAttribute('open'), null); await dialog(page).locator('[data-library-search-reveal]').click(); await geometry(h, '#library-search-dialog[open]', theme + '-' + reading + '-revealed-' + width);
      if (h.mode === 'file') await h.screenshot(theme + '-' + reading + '-dialog-' + width); await close(h); assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('[data-library-search-result]'))), true);
    }
  }
  console.log('PASS ' + h.mode + ' layout: forms/results/native reader+answer at all 320/375/414/768/1024/1280/1440 in light/normal and dark/large; 44px labeled targets, visible keyboard focus, Escape/return, contrast, unique IDs and no overflow.');
}

async function main() {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'tram-library-search-')), dataDir = path.join(temporary, 'server-data'); await fs.mkdir(dataDir);
  const server = createServer({ dataDir, staticDir: path.join(PROJECT_ROOT, 'dist') }); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' }); console.log('Search isolated data: ' + temporary);
    for (const mode of ['file', 'server']) {
      if (process.env.SEARCH_MODE && process.env.SEARCH_MODE !== mode) continue; const h = await harness(browser, server, mode);
      try {
        if (!process.env.SEARCH_FOCUS || process.env.SEARCH_FOCUS === 'functional') {
          const checks = [queryChecks, scopePaginationChecks, readerBookmarkChecks, bookmarkLimitChecks, navigationChecks, practiceChecks, invalidChecks, entryChecks, timedExpiryChecks, homeEntryLayoutChecks, draftBackChecks, expiryFailureChecks], only = process.env.SEARCH_CHECK?.split(',');
          if (only) assert.deepEqual(only.filter(name => !checks.some(check => check.name === name)), [], 'SEARCH_CHECK names must match an existing functional group');
          for (const check of checks) if (!only || only.includes(check.name)) { console.log('RUN ' + mode + ' ' + check.name); await check(h); }
        }
        if (!process.env.SEARCH_FOCUS || process.env.SEARCH_FOCUS === 'layout') await layoutChecks(h);
        if (!process.env.SEARCH_FOCUS || process.env.SEARCH_FOCUS === 'contrast') await textContrastChecks(h);
        assert.deepEqual(h.errors, [], 'No uncaught browser errors'); console.log('PASS ' + mode + ' global library search real-browser regression.');
      } catch (error) { await h.screenshot('failure').catch(() => {}); throw error; } finally { await h.context.close(); }
    }
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
