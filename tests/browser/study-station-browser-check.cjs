const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs'), { createServer } = require('../../server.cjs');
const Engine = require('../../dist/engine'), Learning = require('../../dist/learning-state'), Library = require('../../dist/library'), Toolkit = require('../../dist/study-toolkit');
const TZ = 'Asia/Ho_Chi_Minh'; process.env.TZ = TZ;
const NOW = new Date(2026, 11, 3, 12).getTime(), DAY = 86400000;
const KEY = 'tram-on-tap-v1', LIB = 'tram-on-tap-library-v2', TK = Toolkit.KEY;
const INJECTION = '<img src=x onerror="window.__stationInjected=1">';
const OUTPUT = path.join(PROJECT_ROOT, 'output', 'playwright');

function fixture(clean = false) {
  const subjects = [
    { id: 'station-alpha', name: clean ? 'Kiểm thử phần mềm' : 'Môn A · Đặc tả & ' + INJECTION, description: clean ? 'Từ nguyên lý đến các kỹ thuật thiết kế kiểm thử.' : 'Mô tả ' + 'Chuỗimô­tảkhôngngắt'.repeat(65), examDate: '2026-12-10', chapters: [{ id: 1, title: clean ? 'Đặc tả & yêu cầu' : 'Chương ' + 'Tênchươngkhôngngắt'.repeat(6) + INJECTION.slice(0, 20) }, { id: 2, title: 'Thiết kế kiểm thử' }] },
    { id: 'station-beta', name: clean ? 'Cơ sở dữ liệu' : 'Môn B · Thiết kế ' + INJECTION, examDate: '2026-12-02', chapters: [{ id: 1, title: 'Mô hình dữ liệu' }] },
    { id: 'station-empty', name: clean ? 'Môn học mới của bạn' : 'Môn chưa có chương ' + INJECTION, chapters: [] }
  ];
  const question = (id, subjectId, chapter, index) => ({ id, subjectId, chapter, question: 'Kiến thức ' + index + (index === 0 ? ' ' + INJECTION + 'Điềukiệndài'.repeat(30) : ''), options: ['Đáp án một', 'Đáp án hai', 'Đáp án ba', 'Đáp án bốn'], answer: index % 4, explanation: 'Giải thích ' + index, topic: 'Chủ đề ' + chapter });
  const alpha = Array.from({ length: 48 }, (_, i) => question('sa' + i, subjects[0].id, i < 45 ? 1 : 2, i));
  const beta = Array.from({ length: 6 }, (_, i) => question('sb' + i, subjects[1].id, 1, i + 100));
  const materials = [
    { id: 'sm-alpha-1', subjectId: subjects[0].id, chapter: 1, title: clean ? 'Các nguyên lý cần nhớ' : 'Lý thuyết ' + INJECTION + 'Tiêuđềdài'.repeat(10), content: '# Ý chính\n\nĐọc để hiểu trước khi luyện câu hỏi.', tags: ['Nền tảng'], createdAt: NOW - DAY, updatedAt: NOW - DAY },
    { id: 'sm-alpha-2', subjectId: subjects[0].id, chapter: 2, title: 'Kỹ thuật thiết kế', content: 'Một ví dụ cho chương hai.', tags: [], createdAt: NOW - DAY, updatedAt: NOW - DAY },
    { id: 'sm-beta', subjectId: subjects[1].id, chapter: 1, title: 'Ôn mô hình dữ liệu', content: 'Tài liệu riêng của môn B.', tags: [], createdAt: NOW - DAY, updatedAt: NOW - DAY },
    { id: 'sm-empty', subjectId: subjects[2].id, chapter: null, title: 'Bắt đầu bằng lý thuyết chung', content: '# Nền tảng\n\nMôn chưa có chương vẫn có tài liệu để đọc.', tags: [], createdAt: NOW - DAY, updatedAt: NOW - DAY }
  ];
  const exams = subjects.slice(0, 2).map((subject, i) => ({ id: 'se-' + i, subjectId: subject.id, name: 'Đề ôn ' + (i + 1), durationMinutes: 10, chapterCounts: [{ chapterId: 1, count: 2 }], seed: 900 + i }));
  const library = { version: 2, subjects, questions: [...alpha, ...beta], exams, materials }; Library.validate(library);
  let learning = Learning.empty(), seed = 10;
  function reviewed(q, outcome, finishedAt, subject = subjects.find(subject => subject.id === q.subjectId)) {
    const attempt = Engine.makeAttempt([q], { seed: seed++, mode: 'practice', chapter: q.chapter, subjectId: q.subjectId, subjectName: subject.name, chapters: subject.chapters, now: finishedAt - 60000 });
    attempt.status = 'done'; attempt.finishedAt = finishedAt;
    if (outcome !== 'skip') attempt.answers[q.id] = outcome === 'correct' ? q.answer : (q.answer + 1) % 4;
    learning = Learning.applyAttempt(learning, attempt);
  }
  for (let i = 0; i < 14; i++) reviewed(alpha[i], 'correct', NOW - 2 * DAY);
  for (let i = 14; i < 27; i++) reviewed(alpha[i], 'wrong', NOW - DAY);
  reviewed(alpha[27], 'skip', NOW - DAY); reviewed({ ...alpha[42], question: 'Phiên bản cũ của câu hỏi' }, 'correct', NOW - 3 * DAY);
  reviewed(alpha[43], 'correct', NOW + DAY); reviewed(alpha[44], 'correct', NOW - 3600000);
  reviewed(beta[0], 'correct', NOW - 2 * DAY); reviewed(beta[1], 'wrong', NOW - DAY); reviewed(beta[2], 'correct', NOW - 3600000);
  reviewed({ ...beta[4], question: 'Nội dung B cũ' }, 'wrong', NOW - DAY);
  reviewed({ ...beta[5], id: 'removed-question', subjectId: 'removed-subject' }, 'wrong', NOW - DAY, { name: 'Môn đã xóa', chapters: [{ id: 1, title: 'Chương cũ' }] });
  const active = Engine.makeAttempt([beta[0], beta[3]], { seed: 123, mode: 'exam', chapterCounts: [{ chapterId: 1, count: 2 }], durationMinutes: 10, now: NOW - 120000, subjectId: subjects[1].id, subjectName: subjects[1].name, chapters: subjects[1].chapters, examId: exams[1].id, label: 'Bài đang làm của môn B' });
  active.answers[beta[0].id] = (beta[0].answer + 1) % 4; active.flags = [beta[3].id]; active.current = 1;
  return { library, state: { subjectId: subjects[0].id, active, history: [], learning, reviewId: null, todaySettings: {} }, expected: { due: 30, wrong: 15, questions: 54, materials: 4, alpha: { answered: 28, total: 48, coverage: 58 }, beta: { answered: 3, total: 6, coverage: 50 }, chapter: { scheduled: 28, mistakes: 14, unseen: 17, practice: 45 } }, pools: { scheduled: alpha.slice(0, 28).map(q => q.id), mistakes: alpha.slice(14, 28).map(q => q.id), unseen: [alpha[27], ...alpha.slice(28, 44)].map(q => q.id), practice: alpha.slice(0, 45).map(q => q.id) } };
}

async function harness(browser, server, mode) {
  const base = mode === 'file' ? pathToFileURL(path.join(PROJECT_ROOT, 'dist/index.html')).href : 'http://127.0.0.1:' + server.address().port;
  const context = await browser.newContext({ timezoneId: TZ, viewport: { width: 1440, height: 1000 } });
  await context.addInitScript(now => { const ActualDate = Date; globalThis.Date = class extends ActualDate { constructor(...args) { super(...(args.length ? args : [Number(sessionStorage.getItem('station-now')) || now])); } static now() { return Number(sessionStorage.getItem('station-now')) || now; } }; }, NOW);
  const page = await context.newPage(), errors = [], f = fixture(Boolean(process.env.STATION_SCREENSHOTS_ONLY)); page.on('pageerror', error => errors.push(error.message)); page.setDefaultTimeout(10000);
  await page.goto(base); await page.locator('main h1').waitFor();
  async function seed({ state = f.state, library = f.library, route = 'home', toolkit = Toolkit.empty(NOW) } = {}) {
    await page.evaluate(async ({ state, library, KEY, LIB, TK, toolkit, mode }) => {
      localStorage.clear(); sessionStorage.clear(); localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(LIB, JSON.stringify(library)); localStorage.setItem(TK, JSON.stringify(toolkit)); localStorage.setItem('tram-on-tap-w07-applied', '1');
      if (mode === 'server') { const current = await (await fetch('/api/library')).json(); const response = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library, expectedRevision: current.revision }) }); if (!response.ok) throw Error('Isolated seed failed: ' + response.status); }
    }, { state, library, KEY, LIB, TK, mode, toolkit });
    await page.goto(base + '#' + route); await page.reload(); await page.locator('main h1').waitFor();
  }
  await seed();
  const saved = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY), raw = () => page.evaluate(key => localStorage.getItem(key), KEY);
  const go = async route => { await page.goto(base + '#' + route); await page.locator('main h1').waitFor(); };
  const confirm = async () => { await page.locator('#confirm-dialog[open]').waitFor(); await page.locator('#confirm-dialog [value=submit]').click(); await page.locator('#confirm-dialog[open]').waitFor({ state: 'hidden' }); };
  const cancel = async () => { await page.locator('#confirm-dialog[open]').waitFor(); await page.keyboard.press('Escape'); await page.locator('#confirm-dialog[open]').waitFor({ state: 'hidden' }); };
  const uniqueIds = async () => assert.deepEqual(await page.locator('[id]').evaluateAll(nodes => { const seen = new Set(), duplicates = []; for (const node of nodes) { if (seen.has(node.id)) duplicates.push(node.id); seen.add(node.id); } return duplicates; }), [], 'Unique native IDs on ' + page.url());
  async function screenshot(name) { await fs.mkdir(OUTPUT, { recursive: true }); const target = path.join(OUTPUT, 'station-' + mode + '-' + name + '.png'); await page.screenshot({ path: target, fullPage: false }); console.log('SCREENSHOT ' + target); }
  async function layout(label) {
    const size = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
    if (size.document > size.viewport || size.body > size.viewport) { console.error('Overflow ' + label, await page.locator('.workspace *').evaluateAll(nodes => nodes.map(node => ({ tag: node.tagName, class: String(node.className), id: node.id, right: Math.round(node.getBoundingClientRect().right), width: Math.round(node.getBoundingClientRect().width) })).filter(node => node.width && node.right > innerWidth + 1).slice(0, 20))); await screenshot(label + '-overflow'); }
    assert(size.document <= size.viewport && size.body <= size.viewport, label + ' overflow: ' + JSON.stringify(size)); await uniqueIds();
  }
  return { page, context, errors, f, mode, base, seed, saved, raw, go, confirm, cancel, uniqueIds, screenshot, layout };
}

const stationButton = (page, action, subject, extra = '') => page.locator('[data-action="station-' + action + '"][data-subject="' + subject + '"]' + extra);
async function home(h) { await h.go('home'); await h.page.locator('.station-page').waitFor(); assert.equal(await h.page.locator('h1').count(), 1); await h.uniqueIds(); }
async function roadmap(h, subjectId = 'station-alpha') { await h.go('roadmap'); await h.page.locator('.roadmap-page').waitFor(); if (await h.page.locator('#subject-select').inputValue() !== subjectId) await h.page.locator('#subject-select').selectOption(subjectId); await h.page.locator('.roadmap-page[data-subject=' + subjectId + ']').waitFor(); assert.equal(await h.page.locator('h1').count(), 1); await h.uniqueIds(); }
async function escaped(h) { assert.equal(await h.page.locator('.station-page img,.station-page script,.roadmap-page img,.roadmap-page script,.station-page [onerror],.roadmap-page [onerror]').count(), 0); assert.equal(await h.page.evaluate(() => window.__stationInjected || 0), 0); }
async function metricsAndNavigation(h) {
  const { page, f } = h; await h.seed(); await home(h); const before = await h.saved(), bytes = await h.raw();
  assert.equal(await page.locator('main h1').innerText(), 'Trạm ôn tập của bạn');
  for (const key of ['due', 'wrong', 'questions', 'materials']) assert.equal(await page.locator('[data-station-metric=' + key + '] strong').innerText(), String(f.expected[key]));
  assert.deepEqual(await page.locator('.st-priority-card').evaluateAll(cards => cards.map(card => card.dataset.subject)), ['station-alpha', 'station-beta', 'station-empty']);
  assert.equal(await page.locator('.st-subject-card').count(), 3); assert.equal(await page.locator('.st-subject-card.is-current').getAttribute('data-subject'), 'station-alpha');
  for (const [id, expected] of [['station-alpha', f.expected.alpha], ['station-beta', f.expected.beta]]) {
    const card = page.locator('.st-subject-card[data-subject=' + id + ']'); assert.equal(await card.locator('progress').getAttribute('value'), String(expected.coverage)); assert((await card.locator('progress').getAttribute('aria-label')).startsWith('Đã trả lời ' + expected.answered + ' trên ' + expected.total + ' câu'));
  }
  assert.equal(await page.locator('.st-subject-card[data-subject=station-empty] progress').count(), 0); await escaped(h); assert.equal(await h.raw(), bytes, 'Station read is durable-only and never commits unfinished answers or reconstructs history');
  await page.locator('.st-hero [data-action=station-open][data-destination=roadmap]').click(); await page.locator('.roadmap-page[data-subject=station-beta]').waitFor(); assert.equal(await page.locator('#subject-select').inputValue(), 'station-beta'); assert.deepEqual((await h.saved()).active, before.active);
  await page.reload(); await page.locator('.roadmap-page[data-subject=station-beta]').waitFor(); assert.equal(new URL(page.url()).hash, '#roadmap');
  await roadmap(h); const chapter = page.locator('#roadmap-chapter-1');
  assert.deepEqual(await chapter.locator('.rm-step').evaluateAll(steps => steps.map(step => step.dataset.kind)), ['scheduled', 'mistakes', 'unseen', 'practice']);
  for (const [kind, n] of Object.entries(f.expected.chapter)) assert.equal(await chapter.locator('.rm-step[data-kind=' + kind + '] .rm-step-count strong').innerText(), String(n));
  assert.equal(await page.locator('#roadmap-chapter-2 .rm-step[data-kind=scheduled] button').isDisabled(), true);
  await chapter.locator('[data-action=station-material][data-id=sm-alpha-1]').click(); await page.locator('.mt-reader-layout').waitFor(); assert.equal(new URLSearchParams(page.url().split('?')[1]).get('material'), 'sm-alpha-1'); assert.equal(await page.locator('#subject-select').inputValue(), 'station-alpha'); assert.deepEqual((await h.saved()).active, before.active);
  await roadmap(h); await page.locator('#roadmap-chapter-1 [data-action=station-open][data-destination=materials]').click(); await page.locator('#material-filter').waitFor(); assert.equal(await page.locator('#material-filter [name=chapter]').inputValue(), '1'); assert.deepEqual(await page.locator('.mt-card').evaluateAll(cards => cards.map(card => card.dataset.id)), ['sm-alpha-1']);
  await home(h); await page.locator('.st-subject-card[data-subject=station-empty] [data-action=station-open][data-destination=roadmap]').click(); await page.locator('.roadmap-page[data-subject=station-empty]').waitFor();
  assert.equal(await page.locator('.rm-chapter').count(), 0); assert.equal(await page.locator('.roadmap-page progress').count(), 0); assert.match(await page.locator('#roadmap-empty-title').innerText(), /chưa có chương/);
  await page.locator('.rm-general [data-action=station-material]').click(); await page.locator('.mt-reader-layout').waitFor(); assert.equal(await page.locator('main h1').innerText(), 'Bắt đầu bằng lý thuyết chung'); assert.equal(await page.locator('#subject-select').inputValue(), 'station-empty');
  await page.keyboard.press('Control+k'); await page.locator('#tk-command-query').fill('lo trinh'); const routeLink = page.locator('#tk-command-results a[href="#roadmap"]'); assert.equal(await routeLink.count(), 1); await routeLink.focus(); await page.keyboard.press('Enter'); await page.locator('.roadmap-page[data-subject=station-empty]').waitFor();
  await home(h); for (const key of ['due', 'wrong', 'questions', 'materials']) assert.equal(await page.locator('[data-station-metric=' + key + '] strong').innerText(), String(f.expected[key]));
  await page.locator('.st-hero [data-action=resume]').click(); await page.locator('#question-title').waitFor(); assert.equal(await page.locator('#subject-select').inputValue(), 'station-beta'); assert.deepEqual((await h.saved()).active, before.active);
  const after = await h.saved(); assert.deepEqual(after.learning, before.learning); assert.deepEqual(after.history, []); await escaped(h);
  console.log('PASS ' + h.mode + ' metrics/navigation: cross-course durable totals, old/future/deleted records excluded, skipped overlap, coverage, roadmap reload/theory/general links, picker/palette/resume, no draft overwrite.');
}
function assertPool(h, attempt, kind) {
  assert.equal(attempt.subjectId, 'station-alpha'); assert.equal(attempt.chapter, 1); assert.equal(attempt.mode, 'practice'); assert.equal(attempt.practiceKind, kind === 'practice' ? null : kind); assert.equal(attempt.questions.length, 12);
  const allowed = new Set(h.f.pools[kind]); assert(attempt.questions.every(item => allowed.has(item.id)), kind + ' must use only eligible current-content questions from this course/chapter'); assert(attempt.questionSnapshots.every(q => q.subjectId === 'station-alpha' && q.chapter === 1));
}
async function quotaReplacement(h) {
  const { page, f } = h; await h.seed({ state: { ...f.state, subjectId: 'station-beta' } }); const before = await h.saved(), bytes = await h.raw();
  const launch = () => page.locator('.st-priorities [data-action=station-practice][data-subject=station-alpha][data-kind=scheduled]').click();
  await launch(); await page.locator('#confirm-dialog[open]').waitFor(); assert.equal(await h.raw(), bytes); assert.equal(await page.locator('#subject-select').inputValue(), 'station-beta'); await h.cancel(); assert.equal(await h.raw(), bytes);
  await page.evaluate(key => { window.__stationSetItem = Storage.prototype.setItem; Storage.prototype.setItem = function (name, value) { if (name === key) throw new DOMException('Test progress quota', 'QuotaExceededError'); return window.__stationSetItem.call(this, name, value); }; }, KEY);
  try {
    await launch(); await h.confirm(); await page.waitForFunction(() => /không|chưa|giữ|nhớ/i.test(document.querySelector('#toast').textContent));
    assert.equal(await h.raw(), bytes); assert.equal(new URL(page.url()).hash, '#home'); assert.equal(await page.locator('#subject-select').inputValue(), 'station-beta'); assert.deepEqual((await h.saved()).active, before.active);
  } finally { await page.evaluate(() => { Storage.prototype.setItem = window.__stationSetItem; delete window.__stationSetItem; }); }
  await launch(); await h.confirm(); await page.locator('#question-title').waitFor(); const after = await h.saved(); assertPool(h, after.active, 'scheduled'); assert.deepEqual(after.learning, before.learning); assert.deepEqual(after.history, before.history); assert.notEqual(after.active.id, before.active.id);
  console.log('PASS ' + h.mode + ' cross-course replacement: cancel keeps subject+active; quota failure keeps original state; explicit retry starts the eligible course.');
}
async function practiceKinds(h) {
  for (const kind of ['scheduled', 'mistakes', 'unseen', 'practice']) {
    await h.seed({ route: 'roadmap' }); const before = await h.raw(), button = h.page.locator('#roadmap-chapter-1 [data-action=station-practice][data-kind=' + kind + ']');
    await button.click(); await h.page.locator('#confirm-dialog[open]').waitFor(); assert.equal(await h.raw(), before); await h.cancel(); assert.equal(await h.raw(), before);
    await button.click(); await h.confirm(); await h.page.locator('#question-title').waitFor(); const state = await h.saved(); assertPool(h, state.active, kind); assert.deepEqual(state.history, []); assert.deepEqual(state.learning, h.f.state.learning); await h.uniqueIds();
  }
  console.log('PASS ' + h.mode + ' roadmap practice: all four pools respect course/chapter/current content, cap at 12 and require replacement confirmation.');
}
async function resultsNext(h) {
  const { page, f } = h; await h.seed({ state: { ...f.state, active: null }, route: 'roadmap' }); await page.locator('#roadmap-chapter-1 [data-action=station-practice][data-kind=scheduled]').click(); await page.locator('#question-title').waitFor(); const active = (await h.saved()).active; assertPool(h, active, 'scheduled');
  const lookup = new Map(active.questionSnapshots.map(q => [q.id, q]));
  for (let i = 0; i < active.questions.length; i++) { await page.locator('[data-action=jump][data-index="' + i + '"]').click(); const q = lookup.get(active.questions[i].id); if (i === 0) await page.keyboard.press(String(active.questions[i].order.indexOf(q.answer) + 1)); else await page.locator('input[name=answer][value="' + q.answer + '"]').check(); }
  await page.locator('[data-action=submit]').first().click(); await h.confirm(); await page.locator('.result-overview').waitFor(); await page.locator('.st-next').waitFor(); await h.uniqueIds(); assert.equal(await page.locator('h1').count(), 1);
  const completed = await h.saved(), done = completed.history[0]; assert.equal(Engine.grade(done, []).score, 10); assert.equal(await page.locator('.st-next').getAttribute('data-subject'), 'station-alpha'); assert.equal(await page.locator('.st-next [data-action=station-practice]').count(), 0); assert.doesNotMatch(await page.locator('.st-next').innerText(), /đã nắm vững|thành thạo|hoàn tất môn/iu);
  assert((await page.locator('.st-next [data-destination=review]').innerText()).includes('16')); const next = page.locator('.st-next [data-destination=roadmap]'); await next.focus(); await page.keyboard.press('Enter'); await page.locator('.roadmap-page[data-subject=station-alpha]').waitFor(); assert.deepEqual(await h.saved(), completed);
  const library = Library.clone(f.library); library.subjects = library.subjects.filter(s => s.id !== 'station-alpha'); library.questions = library.questions.filter(q => q.subjectId !== 'station-alpha'); library.materials = library.materials.filter(m => m.subjectId !== 'station-alpha'); library.exams = library.exams.filter(e => e.subjectId !== 'station-alpha');
  await h.seed({ library, state: { ...completed, subjectId: 'station-beta' }, route: 'result' }); await page.locator('.result-overview').waitFor(); assert.equal(await page.locator('.st-next').count(), 0, 'A deleted course has no misleading live next-step CTA'); assert.equal(Engine.grade((await h.saved()).history[0], []).score, 10);
  console.log('PASS ' + h.mode + ' completion: snapshot grade retained, 16 remaining due, next-step opens context without auto-start/mastery claims, deleted-course result omits live CTA.');
}
async function blockedProgress(h) {
  const { page, f } = h, invalid = { ...f.state, learning: { ...f.state.learning, version: 99 } }; await h.seed({ state: invalid }); const bytes = await h.raw();
  await page.locator('.station-page[data-progress-available=false]').waitFor(); assert.match(await page.locator('.st-notice').innerText(), /Chưa đọc được tiến độ/); for (const key of ['due', 'wrong']) assert.equal(await page.locator('[data-station-metric=' + key + '] strong').innerText(), '—');
  assert.equal(await page.locator('[data-station-metric=questions] strong').innerText(), '54'); assert.equal(await page.locator('.st-subject-card progress').count(), 0); await roadmap(h);
  for (const kind of ['scheduled', 'mistakes', 'unseen']) { const step = page.locator('#roadmap-chapter-1 .rm-step[data-kind=' + kind + ']'); assert.equal(await step.locator('.rm-step-count strong').innerText(), '—'); assert.equal(await step.locator('button').isDisabled(), true); }
  assert.equal(await page.locator('#roadmap-chapter-1 [data-kind=practice] button').isDisabled(), true); assert.equal(await page.locator('.roadmap-page [data-action=station-practice]:not([disabled])').count(), 0); assert.equal(await h.raw(), bytes); assert.equal(await page.locator('#confirm-dialog[open]').count(), 0);
  console.log('PASS ' + h.mode + ' blocked progress: explicit unknown metrics, content counts stay available, no inferred zeros or replacement writes.');
}
async function layoutChecks(h) {
  const toolkit = Toolkit.empty(NOW); toolkit.preferences.pinnedTools = ['flash', 'notes', 'calendar', 'backup'];
  await h.seed({ toolkit }); const { page } = h;
  for (const theme of ['light', 'dark']) {
    await h.go('settings?tool=preferences'); await page.locator('#tk-preferences [name=theme]').selectOption(theme); await page.locator('#tk-preferences-form button:not([type=button])').click();
    for (const width of [320, 375, 414, 768, 1024, 1280, 1440]) { await page.setViewportSize({ width, height: 1000 }); for (const route of ['home', 'roadmap']) { await h.go(route); await page.locator(route === 'home' ? '.station-page' : '.roadmap-page').waitFor(); assert.equal(await page.locator('h1').count(), 1); await h.layout(theme + '-' + route + '-' + width); await escaped(h); } }
  }
  console.log('PASS ' + h.mode + ' layout: home/roadmap long unsafe content, light/dark, 320/375/414/768/1024/1280/1440, unique IDs and no page errors/XSS.');
}
async function screenshots(h) {
  for (const [theme, width] of [['light', 1440], ['dark', 320]]) { await h.go('settings?tool=preferences'); await h.page.locator('#tk-preferences [name=theme]').selectOption(theme); await h.page.locator('#tk-preferences-form button:not([type=button])').click(); await h.page.locator('#toast.visible').waitFor({ state: 'hidden' }); await h.page.setViewportSize({ width, height: 1000 }); for (const route of ['home', 'roadmap']) { await h.go(route); await h.page.locator(route === 'home' ? '.station-page' : '.roadmap-page').waitFor(); await h.page.evaluate(() => document.fonts.ready); await h.page.evaluate(() => scrollTo(0, 0)); await h.screenshot(theme + '-' + route + '-' + width); } }
}
async function checks(h) {
  if (process.env.STATION_SCREENSHOTS_ONLY) return screenshots(h);
  const phase = process.env.STATION_FOCUS;
  for (const [name, run] of [['navigation', metricsAndNavigation], ['quota', quotaReplacement], ['practice', practiceKinds], ['results', resultsNext], ['blocked', blockedProgress], ['layout', layoutChecks]]) if ((!phase || phase === name) && !(name === 'layout' && process.env.STATION_SKIP_LAYOUT)) await run(h);
}
async function main() {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'tram-station-')), dataDir = path.join(temporary, 'server-data'); await fs.mkdir(dataDir);
  const server = createServer({ dataDir, staticDir: path.join(PROJECT_ROOT, 'dist') }); await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); }); let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' }); console.log('Station isolated data: ' + temporary);
    for (const mode of ['file', 'server']) {
      if (process.env.STATION_MODE && process.env.STATION_MODE !== mode) continue;
      const h = await harness(browser, server, mode);
      try { await checks(h); assert.deepEqual(h.errors, []); console.log('PASS ' + mode + ' station regression.'); } catch (error) { await h.screenshot('failure').catch(() => {}); throw error; } finally { await h.context.close(); }
    }
  } finally { try { if (browser) await browser.close(); } finally { await new Promise(resolve => server.close(resolve)); } }
}
if (require.main === module) main().catch(error => { console.error(error); process.exitCode = 1; });
module.exports = { fixture };
