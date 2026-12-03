'use strict';

// Real Chrome, disposable library and profile only. Never seed from real data/.
// Each check resets its fixture; HEALTH_CHECK permits a narrow repair rerun.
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
const PERSONAL = [KEY, TK, BOOK, GOALS];
const MAIN = 'health-main', OTHER = 'health-other', CLEAN = 'health-clean', EMPTY = 'health-empty';
const TYPES = ['missing_explanation', 'missing_source', 'missing_topic', 'duplicate_question', 'chapter_without_questions', 'chapter_without_materials'];
const WIDTHS = [320, 375, 414, 768, 1024, 1280, 1440];
const OUTPUT = path.join(PROJECT_ROOT, 'output', 'playwright', 'library-health');
const INJECTION = '<img src=x onerror="window.__libraryHealthInjected=1">';
const clone = value => JSON.parse(JSON.stringify(value));
const root = page => page.locator('#library-health');
const form = page => page.locator('#library-health-form');
const field = (page, name) => form(page).locator('[name="' + name + '"]');
const action = (page, name) => root(page).locator('[data-library-health-action="' + name + '"]');
const cards = page => root(page).locator('[data-library-health-issue]');
const typed = (page, type) => root(page).locator('[data-library-health-issue][data-library-health-type="' + type + '"]');
const issueIds = page => cards(page).evaluateAll(nodes => nodes.map(node => node.dataset.libraryHealthId));
const submit = page => form(page).locator('button[type="submit"],button:not([type])').first().click();
const params = page => new URLSearchParams(page.url().split('?')[1] || '');
const countsObject = values => Object.fromEntries(TYPES.map((type, index) => [type, values[index]]));
const EXPECTED = {
  '': { counts: countsObject([17, 3, 3, 1, 4, 4]), totals: { subjects: 4, chapters: 8, questions: 29, materials: 6, issues: 32, affectedQuestions: 24, duplicateGroups: 1 } },
  [MAIN]: { counts: countsObject([16, 2, 2, 1, 2, 2]), totals: { subjects: 1, chapters: 4, questions: 26, materials: 3, issues: 25, affectedQuestions: 23, duplicateGroups: 1 } },
  [OTHER]: { counts: countsObject([1, 1, 1, 0, 2, 2]), totals: { subjects: 1, chapters: 3, questions: 2, materials: 1, issues: 7, affectedQuestions: 1, duplicateGroups: 0 } },
  [CLEAN]: { counts: countsObject([0, 0, 0, 0, 0, 0]), totals: { subjects: 1, chapters: 1, questions: 1, materials: 1, issues: 0, affectedQuestions: 0, duplicateGroups: 0 } },
  [EMPTY]: { counts: countsObject([0, 0, 0, 0, 0, 0]), totals: { subjects: 1, chapters: 0, questions: 0, materials: 1, issues: 0, affectedQuestions: 0, duplicateGroups: 0 } }
};

function fixture() {
  const subjects = [
    { id: MAIN, name: 'Môn thư viện biên tập ' + INJECTION, code: 'QA-HEALTH', chapters: [{ id: 1, title: 'Câu trùng và đề xuất' }, { id: 2, title: 'Chương có câu chưa có bài' }, { id: 3, title: 'Chương trống ' + INJECTION }, { id: 4, title: 'Chỉ có bài lý thuyết' }] },
    { id: OTHER, name: 'Môn thứ hai riêng biệt', chapters: [{ id: 1, title: 'Cùng chữ khác môn' }, { id: 2, title: 'Chương khác chưa có câu' }, { id: 3, title: 'Chương cuối chưa có câu' }] },
    { id: CLEAN, name: 'Môn đầy đủ nội dung', chapters: [{ id: 1, title: 'Nội dung đã bổ sung' }] },
    { id: EMPTY, name: 'Môn lý thuyết chung không có chương', chapters: [] }
  ];
  const base = { subjectId: MAIN, chapter: 1, question: 'Bảo toàn dấu tiếng Việt và thứ tự?', options: ['Đáp án đúng', 'Đáp án hai', 'Đáp án ba', 'Đáp án bốn'], answer: 0, explanation: 'Giải thích đầy đủ', source: 'https://example.invalid/nguon?x=<script>alert(1)</script>', topic: 'Chủ đề đầy đủ' };
  const questions = Array.from({ length: 8 }, (_, index) => {
    const order = index % 2 ? [2, 0, 3, 1] : [0, 1, 2, 3];
    const question = { ...clone(base), id: 'hd-dup-' + index, options: order.map(i => base.options[i]), answer: order.indexOf(0) };
    if (index === 0) { delete question.explanation; question.source = ' \n '; question.topic = ''; }
    if (index === 1) { question.question = '  Bảo toàn dấu tiếng Việt và thứ tự?  '; question.topic = 'Khác siêu dữ liệu'; }
    return question;
  });
  questions.push({ ...clone(base), id: 'hd-answer', answer: 1 });
  questions.push({ ...clone(base), id: 'hd-accent', question: 'Bao toan dau tieng Viet va thu tu?' });
  for (let index = 0; index < 15; index++) {
    const q = { ...clone(base), id: 'hd-sparse-' + String(index).padStart(2, '0'), question: 'Câu cần bổ sung ' + index + (index === 2 ? ' ' + INJECTION + '\n' + 'Từdàikhôngngắt'.repeat(60) : ''), explanation: index % 2 ? ' \n ' : '' };
    if (index === 0) delete q.source;
    if (index === 1) q.topic = '  \n ';
    questions.push(q);
  }
  questions.push({ ...clone(base), id: 'hd-chapter-copy', chapter: 2 });
  questions.push({ ...clone(base), id: 'hd-subject-copy', subjectId: OTHER });
  const blank = { ...clone(base), id: 'hd-other-blank', subjectId: OTHER, question: 'Câu thiếu cả ba trường trong môn khác', explanation: '', source: '', topic: '' }; questions.push(blank);
  questions.push({ ...clone(base), id: 'hd-clean', subjectId: CLEAN, question: 'Câu hoàn thiện của môn sạch' });
  const material = (id, subjectId, chapter) => ({ id, subjectId, chapter, title: 'Bài đã lưu ' + id, content: 'Lý thuyết an toàn ' + INJECTION, tags: ['QA'], createdAt: NOW, updatedAt: NOW });
  const materials = [material('hm-main-one', MAIN, 1), material('hm-main-four', MAIN, 4), material('hm-main-general', MAIN, null), material('hm-other-one', OTHER, 1), material('hm-clean', CLEAN, 1), material('hm-empty-general', EMPTY, null)];
  const library = { version: 2, subjects, questions, materials, exams: [] }; Library.validate(library);
  const done = Engine.makeAttempt(questions.slice(0, 2), { seed: 5, mode: 'practice', subjectId: MAIN, subjectName: subjects[0].name, chapter: 1, chapters: subjects[0].chapters, now: NOW - 86400000 });
  done.status = 'done'; done.finishedAt = done.startedAt + 60000; done.answers['hd-dup-0'] = 0; done.answers['hd-dup-1'] = 1;
  const active = Engine.makeAttempt(questions.slice(0, 3), { seed: 7, mode: 'practice', subjectId: MAIN, subjectName: subjects[0].name, chapter: 1, chapters: subjects[0].chapters, now: NOW - 30000 });
  active.answers['hd-dup-0'] = 0; active.current = 1; active.flags = ['hd-dup-1'];
  const toolkit = Toolkit.empty(NOW);
  toolkit.notes = [{ id: 'hn-main', subjectId: MAIN, questionId: 'hd-dup-0', text: 'GHI CHÚ CÁ NHÂN KHÔNG ĐƯỢC XUẤT', updatedAt: NOW }];
  toolkit.collections = [{ id: 'hc-main', subjectId: MAIN, name: 'BỘ CÁ NHÂN KHÔNG ĐƯỢC XUẤT', questionIds: ['hd-dup-0', 'hd-dup-1'] }];
  toolkit.weeklyGoals = [{ subjectId: MAIN, target: 32 }];
  toolkit.preferences = { theme: 'light', reading: 'normal', compact: true, pinnedTools: ['flash', 'notes'] }; Toolkit.normalize(toolkit);
  return { library, state: { active, history: [done], reviewId: null, subjectId: MAIN, learning: Learning.applyAttempt(Learning.empty(), done), todaySettings: {} }, toolkit, bookmarks: { [MAIN]: ['hd-dup-1'], [OTHER]: ['hd-other-blank'] }, goals: { [MAIN]: { questions: 25, minutes: 15 } } };
}

async function harness(browser, server, mode) {
  const base = mode === 'file' ? pathToFileURL(path.join(PROJECT_ROOT, 'dist', 'index.html')).href : 'http://127.0.0.1:' + server.address().port;
  const context = await browser.newContext({ timezoneId: TZ, viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
  await context.addInitScript(now => { const ActualDate = Date; const current = () => Number(sessionStorage.getItem('library-health-now')) || now; globalThis.Date = class extends ActualDate { constructor(...args) { super(...(args.length ? args : [current()])); } static now() { return current(); } }; }, NOW);
  const page = await context.newPage(), errors = []; page.setDefaultTimeout(10000); page.on('pageerror', error => errors.push(error.message));
  await page.goto(base); await page.locator('main h1').waitFor();
  const saved = key => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  const personal = () => page.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), PERSONAL);
  const readLibrary = async () => mode === 'file' ? saved(LIB) : (await (await page.request.get(base + '/api/library')).json()).library;
  const go = async (value = {}) => { const query = typeof value === 'string' ? value : new URLSearchParams(value).toString(); await page.goto(base + '#library-health' + (query ? '?' + query : '')); await root(page).waitFor(); };
  const reset = async (f = fixture(), rawProgress = null) => {
    await page.evaluate(async ({ f, rawProgress, mode, KEY, LIB, TK, BOOK, GOALS }) => {
      localStorage.clear(); sessionStorage.clear();
      for (const [key, value] of [[KEY, f.state], [LIB, f.library], [TK, f.toolkit], [BOOK, f.bookmarks], [GOALS, f.goals]]) localStorage.setItem(key, key === KEY && rawProgress !== null ? rawProgress : JSON.stringify(value));
      localStorage.setItem('tram-on-tap-w07-applied', '1');
      if (mode === 'server') { const before = await (await fetch('/api/library')).json(); const response = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library: f.library, expectedRevision: before.revision }) }); if (!response.ok) throw Error('Isolated health seed failed: ' + response.status); }
    }, { f, rawProgress, mode, KEY, LIB, TK, BOOK, GOALS });
    await page.goto(base + '#library-health'); await page.reload(); await root(page).waitFor(); assert.deepEqual(await readLibrary(), f.library);
    return f;
  };
  const screenshot = async label => { await fs.mkdir(OUTPUT, { recursive: true }); const target = path.join(OUTPUT, mode + '-' + label + '.png'); await page.screenshot({ path: target, fullPage: false }); console.log('SCREENSHOT ' + target); return target; };
  return { base, context, page, mode, errors, saved, personal, readLibrary, go, reset, screenshot };
}

async function apply(h, subjectId = '', type = 'all') {
  await field(h.page, 'subjectId').selectOption(subjectId); await field(h.page, 'type').selectOption(type); await submit(h.page); await root(h.page).waitFor();
  assert.equal(params(h.page).get('page') || '1', '1', 'Explicit filters reset pagination');
}
async function unchanged(h, before, library) {
  assert.deepEqual(await h.personal(), before, 'Inspection preserves raw active attempt, answers, history, learning, toolkit, goals, bookmarks, preferences');
  if (library) assert.deepEqual(await h.readLibrary(), library, 'Inspection never edits the library');
}
async function escaped(h) {
  assert.equal(await root(h.page).locator('img,script,iframe,[onerror],a[href^="javascript:"]').count(), 0, 'Library text cannot create executable HTML');
  assert.equal(await h.page.evaluate(() => window.__libraryHealthInjected || 0), 0);
}
async function status(h, total, pageNumber = 1) {
  const actual = await h.page.locator('#library-health-status').evaluate(node => ({ total: Number(node.dataset.total), page: Number(node.dataset.page) }));
  assert.deepEqual(actual, { total, page: pageNumber });
}
async function report(h) {
  const pending = h.page.waitForEvent('download'); await action(h.page, 'export').click(); const download = await pending;
  assert.match(download.suggestedFilename(), /^tram-on-tap-library-health-2026-12-03\.json$/);
  const file = await download.path(); assert(file, 'Report has real downloaded bytes'); const raw = await fs.readFile(file, 'utf8'); return { payload: JSON.parse(raw), raw };
}

async function countsAndScopeChecks(h) {
  const { page } = h, f = await h.reset(), before = await h.personal();
  assert.match(await root(page).innerText(), /gợi ý/i); assert.match(await root(page).innerText(), /chồng|trùng|nhiều|cùng một/i, 'Explains overlapping suggestions');
  assert.equal(await root(page).locator('input[name="answer"]').count(), 0);
  for (const subjectId of ['', MAIN, OTHER, CLEAN, EMPTY]) {
    await apply(h, subjectId); const expected = EXPECTED[subjectId]; await status(h, expected.totals.issues);
    const { payload } = await report(h); assert.deepEqual(payload.totals, expected.totals); assert.deepEqual(payload.counts, expected.counts);
    for (const type of TYPES) assert.equal(Number((await root(page).locator('[data-library-health-count="' + type + '"]').innerText()).replace(/\D/g, '')), expected.counts[type], 'Visible category count remains before type filtering');
    assert.deepEqual(await root(page).locator('[data-library-health-subject]').evaluateAll(nodes => nodes.map(node => node.dataset.libraryHealthSubject)), subjectId ? [subjectId] : [MAIN, OTHER, CLEAN, EMPTY], 'Subject overview order and scope');
    assert.equal(payload.issues.length, expected.totals.issues); assert.equal(payload.scope.subjectId, subjectId);
    assert.equal(new Set(payload.issues.map(issue => issue.id)).size, payload.issues.length, 'Issue identifiers are unique');
    if (subjectId) assert(payload.issues.every(issue => issue.subjectId === subjectId), 'No current-course scope leakage');
    for (const type of TYPES) {
      await apply(h, subjectId, type); await status(h, expected.counts[type]); assert.equal(await cards(page).count(), Math.min(12, expected.counts[type]));
      assert((await cards(page).evaluateAll(nodes => nodes.map(node => node.dataset.libraryHealthType))).every(value => value === type));
    }
  }
  await apply(h, MAIN, 'duplicate_question'); const duplicate = typed(page, 'duplicate_question'); assert.equal(await duplicate.count(), 1);
  const links = duplicate.locator('[data-library-health-action="question"]'); assert.equal(await links.count(), 6, 'Duplicate groups render only the first six links');
  assert.deepEqual(await links.evaluateAll(nodes => nodes.map(node => node.dataset.libraryHealthQuestionId)), Array.from({ length: 6 }, (_, index) => 'hd-dup-' + index));
  assert.match(await duplicate.innerText(), /2/, 'Shows two remaining duplicate members');
  const { payload } = await report(h); assert.deepEqual(payload.issues[0].questionIds, Array.from({ length: 8 }, (_, index) => 'hd-dup-' + index), 'Reordered choices match, while answer, accent, chapter and subject variants stay distinct');
  await apply(h, MAIN, 'chapter_without_materials');
  const missing = await cards(page).locator('[data-library-health-action="chapter"]').evaluateAll(nodes => nodes.map(node => Number(node.dataset.libraryHealthChapter)));
  assert.deepEqual(missing, [2, 3], 'General material does not cover chapter 2 or 3');
  await escaped(h); await unchanged(h, before, f.library);
  console.log('PASS ' + h.mode + ' counts/scopes: all six types, distinct affected-question overlap, all/each subject, duplicate reorder versus answer/accent/chapter/subject, six links, chapter/general coverage.');
}

async function legacyCoverageChecks(h) {
  const f = fixture(); delete f.library.materials; Library.validate(f.library); await h.reset(f); const before = await h.personal();
  await apply(h, '', 'chapter_without_materials'); await status(h, 8); assert.equal(await cards(h.page).count(), 8);
  const { payload } = await report(h); assert.equal(payload.totals.materials, 0); assert.equal(payload.totals.issues, 36); assert.equal(payload.counts.chapter_without_materials, 8); assert(payload.issues.every(issue => issue.questionIds.length === 0));
  await unchanged(h, before, f.library); console.log('PASS ' + h.mode + ' legacy coverage: optional absent materials array yields exactly one suggestion per existing chapter and never mutates input.');
}

async function filterHistoryChecks(h) {
  const { page } = h, f = await h.reset(), before = await h.personal();
  await status(h, 32); assert.equal(await cards(page).count(), 12); const globalIds = await issueIds(page), initialURL = page.url();
  await field(page, 'subjectId').selectOption(MAIN); await field(page, 'type').selectOption('missing_explanation');
  assert.equal(page.url(), initialURL, 'Draft filters require explicit submit'); assert.deepEqual(await issueIds(page), globalIds);
  await page.locator('#subject-select').dispatchEvent('change'); await root(page).waitFor();
  assert.equal(await field(page, 'subjectId').inputValue(), MAIN); assert.equal(await field(page, 'type').inputValue(), 'missing_explanation', 'Incidental same-hash shell render preserves draft'); assert.deepEqual(await issueIds(page), globalIds);
  await submit(page); await status(h, 16); const first = await issueIds(page);
  await action(page, 'page').filter({ hasText: /sau|tiếp|→/i }).click(); await status(h, 16, 2); assert.equal(await cards(page).count(), 4); const second = await issueIds(page); assert(second.every(id => !first.includes(id)));
  assert.equal(await cards(page).locator('[hidden]').count(), 0, 'Only active page cards are mounted');
  await page.reload(); await root(page).waitFor(); await status(h, 16, 2); assert.deepEqual(await issueIds(page), second); assert.equal(await field(page, 'subjectId').inputValue(), MAIN); assert.equal(await field(page, 'type').inputValue(), 'missing_explanation');
  await page.goBack(); await root(page).waitFor(); await status(h, 16); assert.deepEqual(await issueIds(page), first);
  await page.goForward(); await root(page).waitFor(); await status(h, 16, 2); assert.deepEqual(await issueIds(page), second);
  await field(page, 'type').selectOption('missing_source'); await page.goto(h.base + '#home'); await page.locator('main h1').waitFor(); await page.goBack(); await root(page).waitFor();
  assert.equal(await field(page, 'type').inputValue(), 'missing_explanation', 'Leaving and Back discard abandoned draft in favor of applied URL'); await status(h, 16, 2);
  await h.go({ subjectId: MAIN, page: '3' }); await status(h, 25, 3); assert.equal(await cards(page).count(), 1);
  await apply(h, CLEAN); await status(h, 0); assert.equal(await cards(page).count(), 0); assert.match(await root(page).innerText(), /không có|chưa có|chưa thấy/i); assert.equal(await field(page, 'subjectId').inputValue(), CLEAN);
  await action(page, 'reset').first().click(); await status(h, 32); assert.equal(await cards(page).count(), 12);
  await unchanged(h, before, f.library); console.log('PASS ' + h.mode + ' filter/history: explicit drafts, incidental render, 12/page, selected-type pagination, reload, Back/Forward, abandoned draft, last page and empty/reset.');
}

async function invalidRouteChecks(h) {
  const { page } = h, f = await h.reset(), before = await h.personal();
  const badRoutes = ['subjectId=missing-scope', 'subjectId=' + encodeURIComponent(INJECTION), 'type=not-a-type', 'type=Missing_Source', 'page=0', 'page=-1', 'page=1.5', 'page=NaN', 'page=01', 'page=9007199254740992', 'subjectId=' + MAIN + '&subjectId=' + OTHER, 'type=all&type=missing_source', 'page=1&page=2', 'chapter=1', 'type=%E0%A4%A', 'subjectId=' + MAIN + '&page=999'];
  for (const query of badRoutes) {
    await h.go(query); const alert = root(page).locator('[role="alert"]'); await alert.first().waitFor({ state: 'visible' }); assert((await alert.first().innerText()).trim().length > 0, 'Visible route validation: ' + query);
    assert.equal(await cards(page).count(), 0, 'Invalid/duplicate route cannot silently broaden scope: ' + query); assert.equal(await action(page, 'export').count() > 0 && await action(page, 'export').first().isEnabled(), false, 'Invalid report cannot export');
    await escaped(h); await unchanged(h, before, f.library);
  }
  console.log('PASS ' + h.mode + ' strict URLs: absent scope target, malicious scope, unknown/cased/malformed type, unsafe page and duplicate/unknown params fail visibly without scope widening.');
}

async function navigationChecks(h) {
  const { page } = h, f = await h.reset(), before = await h.personal();
  await apply(h, OTHER, 'missing_explanation'); const opener = typed(page, 'missing_explanation').locator('[data-library-health-action="question"]');
  assert.equal(await opener.getAttribute('data-library-health-subject-id'), OTHER); assert.equal(await opener.getAttribute('data-library-health-question-id'), 'hd-other-blank');
  assert.match(await opener.innerText(), /Xem câu hỏi/); const originalURL = page.url(); await opener.focus(); await page.keyboard.press('Enter'); const reader = page.locator('#library-search-dialog[open]'); await reader.waitFor();
  assert(await reader.evaluate(node => node.tagName === 'DIALOG' && node.matches(':modal')), 'Uses shared native reader'); assert.match(await reader.innerText(), /Câu thiếu cả ba trường trong môn khác/); assert.match(await reader.locator('#library-search-dialog-scope').innerText(), /Môn thứ hai riêng biệt/); assert.equal(await reader.locator('input[name="answer"]').count(), 0);
  assert.equal(page.url(), originalURL, 'Exact question opens without approximating an ID search'); assert.equal(await page.locator('#subject-select').inputValue(), MAIN, 'Shared reader preserves shell course'); await unchanged(h, before, f.library);
  await page.keyboard.press('Escape'); await reader.waitFor({ state: 'hidden' }); assert(await opener.evaluate(node => document.activeElement === node), 'Escape returns focus to health card');
  await apply(h, OTHER, 'chapter_without_questions'); const chapter = typed(page, 'chapter_without_questions').first().locator('[data-library-health-action="chapter"]');
  assert.equal(await chapter.getAttribute('data-library-health-destination'), 'explorer'); await chapter.click(); await page.locator('#library-search').waitFor();
  for (const [name, value] of [['subjectId', OTHER], ['chapter', '2'], ['kind', 'question']]) assert.equal(await page.locator('#library-search-form [name="' + name + '"]').inputValue(), value);
  assert.equal(await page.locator('[data-library-search-result]').count(), 0); const chapterURL = page.url(); await page.reload(); await page.locator('#library-search').waitFor(); assert.equal(page.url(), chapterURL); assert.equal(await page.locator('#library-search-form [name="chapter"]').inputValue(), '2'); await unchanged(h, before, f.library);
  await page.goBack(); await root(page).waitFor(); assert.equal(await field(page, 'subjectId').inputValue(), OTHER); await page.goForward(); await page.locator('#library-search').waitFor(); assert.equal(await page.locator('#library-search-form [name="subjectId"]').inputValue(), OTHER);
  await h.reset(); const materialBefore = await h.personal(); await apply(h, OTHER, 'chapter_without_materials'); const material = typed(page, 'chapter_without_materials').first().locator('[data-library-health-action="chapter"]');
  assert.equal(await material.getAttribute('data-library-health-destination'), 'materials'); await material.click(); await page.locator('#library-search').waitFor();
  for (const [name, value] of [['subjectId', OTHER], ['chapter', '2'], ['kind', 'material']]) assert.equal(await page.locator('#library-search-form [name="' + name + '"]').inputValue(), value);
  assert.equal(await page.locator('[data-library-search-result]').count(), 0); await unchanged(h, materialBefore, f.library);
  console.log('PASS ' + h.mode + ' actions: exact scoped shared native question reader, Escape/return-focus; chapter destinations use strict scoped global search, reload/Back/Forward, preserving all active work.');
}

async function exportChecks(h) {
  const { page } = h, f = await h.reset(), before = await h.personal(); await h.go({ subjectId: MAIN, type: 'missing_explanation', page: '2' });
  const { payload, raw } = await report(h);
  assert.deepEqual(Object.keys(payload).sort(), ['format', 'version', 'generatedAt', 'scope', 'totals', 'counts', 'issues'].sort());
  assert.equal(payload.format, 'tram-on-tap-library-health'); assert.equal(payload.version, 1); assert.equal(new Date(payload.generatedAt).toISOString(), payload.generatedAt);
  assert.deepEqual(payload.scope, { subjectId: MAIN, type: 'missing_explanation' }); assert.deepEqual(payload.totals, EXPECTED[MAIN].totals); assert.deepEqual(payload.counts, EXPECTED[MAIN].counts);
  assert.equal(payload.issues.length, 16, 'Export includes selected type on every page'); assert(payload.issues.every(issue => issue.subjectId === MAIN && issue.type === 'missing_explanation'));
  assert.equal(payload.issues.filter(issue => issue.questionIds.includes('hd-dup-0')).length, 1); assert.equal(payload.issues.filter(issue => issue.questionIds.includes('hd-sparse-14')).length, 1);
  for (const issue of payload.issues) { assert(issue.excerpt.length <= 240); assert(!/[\ud800-\udbff]$/.test(issue.excerpt)); assert.equal(typeof issue.title, 'string'); }
  for (const privateText of ['GHI CHÚ CÁ NHÂN', 'BỘ CÁ NHÂN', 'learning', 'bookmarks', 'todaySettings', 'weeklyGoals', 'startedAt', KEY, TK, BOOK, GOALS]) assert(!raw.includes(privateText), 'Diagnostic JSON excludes personal state: ' + privateText);
  assert.match(await root(page).innerText(), /tổng|phạm vi/i); assert.match(await root(page).innerText(), /loại|bộ lọc/i); assert.match(await root(page).innerText(), /sao lưu|khôi phục|nhập lại/i, 'Diagnostic versus backup purpose is disclosed');
  await unchanged(h, before, f.library);
  console.log('PASS ' + h.mode + ' JSON report: real dated download, selected scope/type all pages, pre-type totals/counts, bounded excerpts, honest metadata and no personal data.');
}

async function isolatedUI(h, query = { subjectId: MAIN }) {
  await h.go(query);
  await h.page.evaluate(library => {
    document.getElementById('app').remove();
    const host = document.createElement('div'); host.id = 'health-isolated-host'; document.body.append(host);
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    window.__healthModel = { library, calls: [], notices: [], scans: 0 };
    const inspect = StudyLibraryHealth.inspect;
    window.StudyLibraryHealth = { ...StudyLibraryHealth, inspect(...args) { window.__healthModel.scans++; return inspect.apply(this, args); } };
    const ui = StudyLibraryHealthUI.create({ getLibrary: () => window.__healthModel.library, esc, heading: (k, title, sub, aside) => '<div><p>' + esc(k) + '</p><h1>' + esc(title) + '</h1><p>' + sub + '</p>' + (aside || '') + '</div>', toast: message => window.__healthModel.notices.push(message), navigate: values => { location.hash = 'library-health?' + new URLSearchParams(values); window.__renderHealth(); }, openQuestion: (...args) => window.__healthModel.calls.push(['question', ...args]), openChapter: (...args) => window.__healthModel.calls.push(['chapter', ...args]) });
    window.__renderHealth = () => { host.innerHTML = ui.render(); }; ui.mount(host); window.__renderHealth();
  }, fixture().library);
  await root(h.page).waitFor();
}

async function staleAndValidationChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal(); await isolatedUI(h);
  const initialScans = await page.evaluate(() => window.__healthModel.scans); assert(initialScans >= 1);
  await field(page, 'type').selectOption('missing_source'); await submit(page); await status(h, 2);
  assert.equal(await page.evaluate(() => window.__healthModel.scans), initialScans, 'Type filters reuse inspected snapshot');
  const question = action(page, 'question').first(); await question.evaluate(node => { node.dataset.libraryHealthQuestionId = 'hd-other-blank'; node.dataset.libraryHealthSubjectId = 'health-other'; }); await question.click();
  assert.deepEqual(await page.evaluate(() => window.__healthModel.calls), [], 'Forged valid entity from another issue/course is rejected');
  await page.evaluate(() => window.__renderHealth());
  await page.evaluate(() => { const q = window.__healthModel.library.questions.find(item => item.id === 'hd-sparse-00'); q.source = 'Nguồn được bổ sung sau quét'; });
  await action(page, 'question').last().click(); assert.deepEqual(await page.evaluate(() => window.__healthModel.calls), [], 'Action revalidates snapshot even before a rerender');
  await page.evaluate(() => window.__renderHealth()); assert.match(await root(page).innerText(), /thay đổi|quét lại/i);
  for (const name of ['question', 'chapter', 'export']) { const buttons = action(page, name); for (let i = 0; i < await buttons.count(); i++) assert(await buttons.nth(i).isDisabled(), 'Stale ' + name + ' disabled'); }
  const scannedBefore = await page.evaluate(() => window.__healthModel.scans); await action(page, 'refresh').click(); await status(h, 1); assert((await page.evaluate(() => window.__healthModel.scans)) > scannedBefore, 'Explicit refresh inspects again'); assert(await action(page, 'export').isEnabled());
  await action(page, 'question').first().click(); assert.deepEqual(await page.evaluate(() => window.__healthModel.calls), [['question', MAIN, 'hd-dup-0']]);
  await field(page, 'type').selectOption('chapter_without_questions'); await submit(page); const chapter = action(page, 'chapter').first();
  await chapter.evaluate(node => { node.dataset.libraryHealthChapter = '1'; node.dataset.libraryHealthDestination = 'materials'; }); await chapter.click(); assert.equal((await page.evaluate(() => window.__healthModel.calls)).length, 1, 'Chapter issue/destination is revalidated');
  await unchanged(h, before); console.log('PASS ' + h.mode + ' model safety: cached type filter, forged question/chapter rejection, action-time snapshot recheck, stale disabled actions/export, explicit refresh removes resolved issue and reenables valid actions.');
}

async function exportFailureChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal(); await isolatedUI(h, { subjectId: MAIN, type: 'missing_source' });
  await page.evaluate(() => { window.__healthURL = URL.createObjectURL; URL.createObjectURL = () => { throw new DOMException('Isolated blocked report probe', 'SecurityError'); }; });
  try { await action(page, 'export').click(); assert.match(await page.locator('#library-health-error').innerText(), /không|chưa|lỗi|bị|chặn/i, 'Blocked Blob download reports a truthful failure'); }
  finally { await page.evaluate(() => { URL.createObjectURL = window.__healthURL; }); }
  await page.evaluate(() => { window.__healthBlob = Blob; window.__healthModel.notices = []; window.__healthCreated = 0; URL.createObjectURL = blob => { window.__healthCreated++; return window.__healthURL.call(URL, blob); }; window.Blob = class extends window.__healthBlob { constructor(...args) { super(...args); Object.defineProperty(this, 'size', { value: 5 * 1024 * 1024 + 1 }); } }; });
  try { await action(page, 'export').click(); assert.equal(await page.evaluate(() => window.__healthCreated), 0, '5MiB limit blocks URL creation for oversized payload'); assert.match(await page.locator('#library-health-error').innerText(), /5|lớn|dung lượng|giới hạn/i, 'Oversized diagnostic reports are explained'); }
  finally { await page.evaluate(() => { window.Blob = window.__healthBlob; URL.createObjectURL = window.__healthURL; }); }
  await unchanged(h, before); console.log('PASS ' + h.mode + ' export errors: blocked download API and isolated >5MiB Blob sizing probe fail truthfully without personal writes.');
}

async function entryKeyboardChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal();
  await page.goto(h.base + '#home'); assert(await page.locator('.sidebar a[href="#library-health"]').count() > 0, 'Persistent desktop health entry');
  await page.locator('.sidebar a[href="#library-health"]').focus(); await page.keyboard.press('Enter'); await root(page).waitFor(); assert.match(await page.locator('main h1').innerText(), /Kiểm tra thư viện/);
  await field(page, 'subjectId').focus(); await page.keyboard.press('Tab'); assert.equal(await field(page, 'type').evaluate(node => document.activeElement === node), true, 'Native filter Tab order');
  await page.setViewportSize({ width: 320, height: 1000 }); const open = page.locator('[data-mobile-action="open"][data-mobile-entry="header"]'); await open.focus(); await page.keyboard.press('Enter');
  const menu = page.locator('#mobile-menu[open]'); await menu.waitFor(); assert(await menu.evaluate(node => node.tagName === 'DIALOG' && node.matches(':modal')), 'Mobile entry retains native menu');
  const menuHealth = menu.locator('a[href="#library-health"]'); await menuHealth.focus(); await page.keyboard.press('Enter'); await root(page).waitFor(); assert.equal(await page.locator('#mobile-menu[open]').count(), 0);
  await unchanged(h, before); await page.setViewportSize({ width: 1440, height: 1000 }); console.log('PASS ' + h.mode + ' entries/keyboard: desktop and native mobile menu, keyboard activation/Tab and personal-state preservation.');
}

async function managementEntryChecks(h) {
  const { page } = h; await h.reset(); const before = await h.personal();
  for (const width of [320, 1440]) {
    await page.setViewportSize({ width, height: 1000 }); await page.goto(h.base + '#manage-questions'); const entry = page.locator('main .page-heading a[href="#library-health?subjectId=' + MAIN + '"]'); await entry.waitFor(); await entry.scrollIntoViewIfNeeded();
    const layout = await page.locator('main .page-heading').evaluate(node => { const link = node.querySelector('a[href^="#library-health"]'), box = link.getBoundingClientRect(); return { viewport: innerWidth, width: document.documentElement.scrollWidth, rootWidth: node.clientWidth, rootScroll: node.scrollWidth, left: box.left, right: box.right, height: box.height, buttonWidth: box.width }; });
    assert(layout.width <= width && layout.rootScroll <= layout.rootWidth + 1 && layout.left >= 0 && layout.right <= width && layout.height >= 43.5 && layout.buttonWidth >= 43.5, 'Manage-questions health heading fits at ' + width + ': ' + JSON.stringify(layout));
    if (h.mode === 'file') await h.screenshot('management-health-entry-' + width);
    await entry.focus(); await page.keyboard.press('Enter'); await root(page).waitFor(); assert.equal(await field(page, 'subjectId').inputValue(), MAIN); await status(h, 25);
  }
  await unchanged(h, before); console.log('PASS ' + h.mode + ' management entry: scoped heading link at320/1440, no overflow,44px target, keyboard Enter, no personal writes.');
}

async function sharedReaderExpiryChecks(h) {
  const { page } = h;
  for (const failPersistence of [false, true]) {
    const f = fixture(), course = f.library.subjects[0]; f.state.active = Engine.makeAttempt(f.library.questions.filter(q => q.subjectId === MAIN), { seed: 13, mode: 'exam', chapterCounts: [{ chapterId: 1, count: 2 }], durationMinutes: 1, subjectId: MAIN, subjectName: course.name, chapters: course.chapters, now: NOW - 30000 }); f.state.active.answers[f.state.active.questions[0].id] = 2;
    await h.reset(f); const before = await h.personal(); await apply(h, OTHER, 'missing_explanation'); await action(page, 'question').click(); await page.locator('#library-search-dialog[open]').waitFor();
    if (failPersistence) await page.evaluate(key => { window.__healthSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('Isolated health expiry quota test', 'QuotaExceededError'); return window.__healthSetItem.call(this, name, value); }; }, KEY);
    try {
      await page.evaluate(time => sessionStorage.setItem('library-health-now', String(time)), NOW + 31000);
      if (failPersistence) {
        await page.locator('.progress-save-warning').waitFor(); assert.equal(await page.locator('#library-search-dialog').count(), 0, 'Failed completion shell removes shared health reader'); await unchanged(h, before); await page.keyboard.press('Tab'); assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('#library-search-dialog'))), false);
      } else {
        await page.waitForURL(/#result$/); assert.equal(await page.locator('#library-search-dialog').count(), 0); assert(await page.locator('main h1').evaluate(node => document.activeElement === node), 'Timed result regains focus');
      }
    } finally { if (failPersistence) await page.evaluate(() => { Storage.prototype.setItem = window.__healthSetItem; delete window.__healthSetItem; }); }
    if (failPersistence) { await page.locator('.progress-save-warning [data-action="submit"]').click(); await page.waitForURL(/#result$/); }
    const after = await h.personal(), state = JSON.parse(after[KEY]), old = JSON.parse(before[KEY]); assert.equal(state.active.status, 'done'); assert.equal(state.active.reason, 'timeout'); assert.deepEqual(state.active.answers, old.active.answers); assert.equal(state.history.length, old.history.length + 1); assert.deepEqual(state.history.slice(1), old.history);
    for (const key of [TK, BOOK, GOALS]) assert.equal(after[key], before[key]);
  }
  console.log('PASS ' + h.mode + ' shared-reader expiry: native health reader closes on successful or quota-failed timed shell render; durable active answers/history survive failure and explicit retry commits once.');
}

async function corruptProgressChecks(h) {
  const { page } = h, raw = '{"history":[],"active":"corrupt-health-fixture"}'; await h.reset(fixture(), raw); const before = await h.personal();
  await apply(h, OTHER, 'missing_explanation'); await status(h, 1); await action(page, 'question').click(); await page.locator('#library-search-dialog[open]').waitFor();
  assert.match(await page.locator('#library-search-dialog-scope').innerText(), /Môn thứ hai riêng biệt/); await page.keyboard.press('Escape'); await unchanged(h, before); assert.equal((await h.personal())[KEY], raw, 'Malformed progress remains byte-for-byte recoverable');
  await apply(h, OTHER, 'chapter_without_questions'); await action(page, 'chapter').first().click(); await page.locator('#library-search').waitFor(); assert.equal(await page.locator('#library-search-form [name="subjectId"]').inputValue(), OTHER); await page.reload(); await page.locator('#library-search').waitFor(); assert.equal(await page.locator('#library-search-form [name="chapter"]').inputValue(), '2'); await unchanged(h, before);
  await h.go({ subjectId: MAIN, type: 'missing_source' }); const { payload } = await report(h); assert.equal(payload.issues.length, 2); await action(page, 'refresh').click(); await status(h, 2); await unchanged(h, before);
  console.log('PASS ' + h.mode + ' corrupt progress: read-only health/filter/search/report remain available and preserve original damaged progress bytes.');
}

function contrast(foreground, background) {
  const luminance = color => color.match(/[\d.]+/g).slice(0, 3).map(Number).map(value => { value /= 255; return value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4; }).reduce((sum, value, index) => sum + value * [.2126, .7152, .0722][index], 0);
  const a = luminance(foreground), b = luminance(background); return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}
async function preferences(h, theme, reading) {
  const f = fixture(); f.toolkit.preferences.theme = theme; f.toolkit.preferences.reading = reading; await h.reset(f); await h.go({ subjectId: MAIN, type: 'missing_explanation' });
  assert.equal(await h.page.locator('html').getAttribute('data-toolkit-theme'), theme); assert.equal(await h.page.locator('html').getAttribute('data-toolkit-reading'), reading);
}
async function geometry(h, label) {
  const result = await root(h.page).evaluate(node => {
    const visible = item => item.getClientRects().length && getComputedStyle(item).visibility !== 'hidden';
    const controls = [...node.querySelectorAll('input,select,button,a')].filter(visible).map(item => { const r = item.getBoundingClientRect(); return { tag: item.tagName, text: (item.textContent || item.name || '').slice(0, 65), left: r.left, right: r.right, width: r.width, height: r.height, scroll: item.scrollWidth, client: item.clientWidth, font: parseFloat(getComputedStyle(item).fontSize), label: item.labels ? [...item.labels].map(label => label.textContent.trim()).join(' ') || item.getAttribute('aria-label') : null }; });
    const ids = [...document.querySelectorAll('[id]')].map(item => item.id);
    return { viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth, controls, duplicateIds: ids.filter((id, index) => ids.indexOf(id) !== index), contentWidth: node.clientWidth, contentScroll: node.scrollWidth };
  });
  const invalid = result.controls.filter(item => item.left < -1 || item.right > result.viewport + 1 || item.width < 43.5 || item.height < 43.5 || item.label !== null && !item.label || ['INPUT', 'SELECT'].includes(item.tag) && item.font < 16 || item.tag === 'BUTTON' && item.scroll > item.client + 2);
  if (result.document > result.viewport || result.body > result.viewport || result.contentScroll > result.contentWidth + 1 || invalid.length) { console.error('HEALTH LAYOUT ' + JSON.stringify({ label, ...result, invalid }, null, 2)); await h.screenshot(label + '-failure'); }
  assert(result.document <= result.viewport && result.body <= result.viewport, label + ': no horizontal document overflow'); assert(result.contentScroll <= result.contentWidth + 1, label + ': root content fits'); assert.deepEqual(invalid, [], label + ': labeled 44px targets and 16px fields fit'); assert.deepEqual(result.duplicateIds, []); await escaped(h);
}
async function layoutChecks(h) {
  const { page } = h;
  for (const [theme, reading] of [['light', 'normal'], ['dark', 'large']]) {
    await preferences(h, theme, reading); const before = await h.personal();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 1000 }); await page.evaluate(() => document.fonts.ready); await root(page).scrollIntoViewIfNeeded();
      await geometry(h, theme + '-' + reading + '-results-' + width); await field(page, 'subjectId').focus(); await page.keyboard.press('Tab');
      const focus = await field(page, 'type').evaluate(node => { const style = getComputedStyle(node); return { active: document.activeElement === node, visible: node.matches(':focus-visible'), outline: style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0 || style.boxShadow !== 'none' }; }); assert(focus.active && focus.visible && focus.outline, 'Visible keyboard focus at ' + width);
      if (h.mode === 'file' && [320, 1440].includes(width)) { await root(page).scrollIntoViewIfNeeded(); await h.screenshot(theme + '-' + reading + '-overview-' + width); await cards(page).first().scrollIntoViewIfNeeded(); await h.screenshot(theme + '-' + reading + '-cards-' + width); }
      await apply(h, MAIN, 'duplicate_question'); await geometry(h, theme + '-' + reading + '-duplicates-' + width);
      if (h.mode === 'file' && [320, 1440].includes(width)) { await typed(page, 'duplicate_question').scrollIntoViewIfNeeded(); await h.screenshot(theme + '-' + reading + '-duplicates-' + width); }
      await apply(h, MAIN, 'missing_explanation');
    }
    await unchanged(h, before);
  }
  await page.emulateMedia({ reducedMotion: 'reduce' }); const animated = await root(page).locator('*').evaluateAll(nodes => nodes.filter(node => { const s = getComputedStyle(node); return s.animationDuration.split(',').some(value => parseFloat(value) > 0) || s.transitionDuration.split(',').some(value => parseFloat(value) > 0); }).map(node => node.tagName)); assert.deepEqual(animated, [], 'Reduced motion removes health animation/transition');
  await page.emulateMedia({ reducedMotion: 'no-preference' }); console.log('PASS ' + h.mode + ' layout: seven widths, light/normal + dark/large, results/duplicate cards, 44px targets, 16px fields, focus, reduced motion, no overflow.');
}
async function textContrastChecks(h) {
  const { page } = h;
  for (const [theme, reading] of [['light', 'normal'], ['dark', 'large']]) {
    await preferences(h, theme, reading);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 1000 }); await page.evaluate(() => document.fonts.ready);
      const samples = await root(page).locator('p,label,h1,h2,h3,span,strong,dt,dd,th,td,button,select,a').evaluateAll(nodes => nodes.filter(node => node.getClientRects().length && node.textContent.trim() && !node.disabled && getComputedStyle(node).visibility !== 'hidden').map(node => {
        let background = node; while (background && /^(transparent|rgba\(0, 0, 0, 0\))$/.test(getComputedStyle(background).backgroundColor)) background = background.parentElement;
        return { text: node.textContent.slice(0, 85), foreground: getComputedStyle(node).color, background: background ? getComputedStyle(background).backgroundColor : 'rgb(255, 255, 255)' };
      }));
      const bad = samples.map(sample => ({ ...sample, ratio: contrast(sample.foreground, sample.background) })).filter(sample => sample.ratio < 4.5);
      if (bad.length) { console.error('HEALTH CONTRAST ' + JSON.stringify({ theme, reading, width, bad }, null, 2)); await h.screenshot('contrast-' + theme + '-' + width + '-failure'); }
      assert.deepEqual(bad, [], theme + '/' + width + ': health text contrast >=4.5:1');
      const button = form(page).locator('button[type="submit"]'); await button.hover(); await button.evaluate(async node => { await Promise.all(node.getAnimations().map(animation => animation.finished.catch(() => {}))); });
      const colors = await button.evaluate(node => { const s = getComputedStyle(node); return { foreground: s.color, background: s.backgroundColor }; }); assert(contrast(colors.foreground, colors.background) >= 4.5, theme + '/' + width + ': primary hover contrast'); await page.mouse.move(0, 0);
    }
  }
  console.log('PASS ' + h.mode + ' text contrast: labels, metadata, counts, cards, controls and hover >=4.5:1 at all seven widths in both preference modes.');
}

async function main() {
  const modes = process.env.HEALTH_MODE ? process.env.HEALTH_MODE.split(',') : ['file', 'server']; assert(modes.every(mode => ['file', 'server'].includes(mode)), 'HEALTH_MODE=file|server');
  const focus = process.env.HEALTH_FOCUS; assert(!focus || ['functional', 'layout', 'contrast'].includes(focus), 'HEALTH_FOCUS=functional|layout|contrast');
  const functional = [countsAndScopeChecks, legacyCoverageChecks, filterHistoryChecks, invalidRouteChecks, navigationChecks, exportChecks, staleAndValidationChecks, exportFailureChecks, entryKeyboardChecks, managementEntryChecks, sharedReaderExpiryChecks, corruptProgressChecks];
  const checks = [...functional, layoutChecks, textContrastChecks], only = process.env.HEALTH_CHECK?.split(',').filter(Boolean); if (only) assert.deepEqual(only.filter(name => !checks.some(check => check.name === name)), [], 'HEALTH_CHECK=functionName,...');
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'tram-library-health-')), dataDir = path.join(temporary, 'server-data'); await fs.mkdir(dataDir);
  const server = createServer({ dataDir, staticDir: path.join(PROJECT_ROOT, 'dist') }); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' }); console.log('Health isolated data: ' + temporary);
    for (const mode of modes) {
      const h = await harness(browser, server, mode);
      try {
        const selected = only ? checks.filter(check => only.includes(check.name)) : focus === 'layout' ? [layoutChecks] : focus === 'contrast' ? [textContrastChecks] : focus === 'functional' ? functional : checks;
        for (const check of selected) { console.log('RUN ' + mode + ' ' + check.name); await check(h); }
        assert.deepEqual(h.errors, [], 'No uncaught health browser errors'); console.log('PASS ' + mode + ' library health real-browser regression.');
      } catch (error) { await h.screenshot('failure').catch(() => {}); throw error; } finally { await h.context.close(); }
    }
  } finally { if (browser) await browser.close(); await new Promise(resolve => server.close(resolve)); await fs.rm(temporary, { recursive: true, force: true }); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
