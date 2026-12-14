const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs'), { createServer } = require('../../server.cjs');
const E = require('../../dist/engine'), Learning = require('../../dist/learning-state'), Library = require('../../dist/library'), Toolkit = require('../../dist/study-toolkit');
const TZ = 'Asia/Ho_Chi_Minh'; process.env.TZ = TZ;
const NOW = new Date(2026, 11, 3, 12).getTime(), MINUTE = 60000;
const KEY = 'tram-on-tap-v1', LIB = 'tram-on-tap-library-v2', BOOK = 'tram-on-tap-bookmarks-v1', TK = Toolkit.KEY;
const clone = value => JSON.parse(JSON.stringify(value));
function fixture() {
  const injection = '<img src=x onerror="window.__injected=1">';
  const subject = { id: 'toolkit', name: 'Môn & ' + injection, examDate: '2026-12-10', chapters: [{ id: 1, title: 'Chương một' }, { id: 2, title: 'Chương hai' }] };
  const other = { id: 'other', name: 'Môn khác', chapters: [{ id: 1, title: 'Một' }] };
  const questions = Array.from({ length: 8 }, (_, i) => ({ id: 'tq' + i, subjectId: subject.id, chapter: i < 6 ? 1 : 2, question: 'Kiến thức ' + i + ' ' + injection + (i === 2 ? 'Chuỗidàikhôngngắt'.repeat(18) : ''), options: ['A ' + injection, 'B', 'C', 'D'], answer: i % 4, explanation: 'Giải thích ' + i + ' ' + injection, source: 'Tài liệu', ...(i >= 2 ? { topic: i < 5 ? 'Biên' : 'Luồng', level: i % 2 ? 'Vận dụng' : 'Cơ bản' } : {}) }));
  const library = { version: 2, subjects: [subject, other], questions: [...questions, { ...questions[0], id: 'foreign', subjectId: 'other' }], exams: [] };
  Library.validate(library);
  const history = [0, 2].map((i, index) => {
    const q = questions[i], a = E.makeAttempt([q], { seed: index + 10, mode: 'practice', chapter: q.chapter, subjectId: subject.id, subjectName: subject.name, chapters: subject.chapters, now: NOW - (index + 1) * 86400000 });
    a.status = 'done'; a.finishedAt = a.startedAt + MINUTE; a.answers[q.id] = index ? q.answer : (q.answer + 1) % 4;
    return a;
  });
  let learning = Learning.empty();
  for (const a of [...history].reverse()) learning = Learning.applyAttempt(learning, a);
  return { subject, library, state: { subjectId: subject.id, active: null, history, learning, reviewId: null }, bookmarks: { toolkit: ['tq0', 'tq2', 'tq6'] } };
}
async function main() {
  const output = await fs.mkdtemp(path.join(os.tmpdir(), 'tram-toolkit-')), dataDir = path.join(output, 'server-data');
  await fs.mkdir(dataDir);
  const server = createServer({ dataDir, staticDir: path.join(PROJECT_ROOT, 'dist') });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
    console.log('Toolkit browser isolated data: ' + output);
    for (const [mode, url] of [['file', pathToFileURL(path.join(PROJECT_ROOT, 'dist/index.html')).href], ['server', 'http://127.0.0.1:' + server.address().port]]) {
      const context = await browser.newContext({ timezoneId: TZ, viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
      try {
        await context.addInitScript(now => {
          const ActualDate = Date;
          globalThis.Date = class extends ActualDate {
            constructor(...args) { super(...(args.length ? args : [Number(sessionStorage.getItem('toolkit-now')) || now])); }
            static now() { return Number(sessionStorage.getItem('toolkit-now')) || now; }
          };
        }, NOW);
        const page = await context.newPage(), errors = [], f = fixture();
        page.on('pageerror', e => errors.push(e.message)); page.setDefaultTimeout(10000);
        await page.goto(url); await page.locator('main h1').waitFor();
        const saved = async key => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
        const raw = async key => page.evaluate(key => localStorage.getItem(key), key);
        const submit = id => page.locator('#' + id + ' button:not([type="button"])').first().click();
        const control = action => page.locator('[data-tk="' + action + '"]');
        async function putLibrary(library) {
          await page.evaluate(async ({ library, mode, LIB }) => {
            localStorage.setItem(LIB, JSON.stringify(library));
            if (mode === 'server') {
              const current = await (await fetch('/api/library')).json();
              const response = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library, expectedRevision: current.revision }) });
              if (!response.ok) throw Error('Isolated library seed failed: ' + response.status);
            }
          }, { library, mode, LIB });
        }
        async function seed(state = f.state, library = f.library, toolkit = Toolkit.empty(NOW)) {
          await page.evaluate(({ state, toolkit, bookmarks, KEY, TK, BOOK }) => {
            localStorage.clear(); sessionStorage.clear();
            localStorage.setItem(KEY, JSON.stringify(state)); localStorage.setItem(TK, JSON.stringify(toolkit)); localStorage.setItem(BOOK, JSON.stringify(bookmarks)); localStorage.setItem('tram-on-tap-w07-applied', '1');
          }, { state, toolkit, bookmarks: f.bookmarks, KEY, TK, BOOK });
          await putLibrary(library); await page.goto(url + '#toolkit'); await page.reload(); await page.locator('#tk-filter').waitFor();
        }
        async function reload() { await page.reload(); await page.locator('#tk-filter').waitFor(); }
        async function filter(values = {}) {
          await page.locator('#tk-filter [name=query]').fill(values.query || '');
          for (const name of ['chapter', 'topic', 'level', 'collection']) await page.locator('#tk-filter [name="' + name + '"]').selectOption(values[name] || '');
          await page.locator('#tk-filter [name=savedOnly]').setChecked(Boolean(values.savedOnly)); await submit('tk-filter');
        }
        async function count(expected) { assert((await page.locator('.tk-filter-count').innerText()).startsWith(expected + ' câu phù hợp')); }
        async function clock(at) { await page.evaluate(at => { sessionStorage.setItem('toolkit-now', String(at)); document.dispatchEvent(new Event('visibilitychange')); }, at); }
        async function confirm() { await page.locator('#confirm-dialog[open]').waitFor(); await page.locator('#confirm-dialog [value=submit]').click(); await page.locator('#confirm-dialog[open]').waitFor({ state: 'hidden' }); }
        async function cancel() { await page.locator('#confirm-dialog[open]').waitFor(); await page.keyboard.press('Escape'); await page.locator('#confirm-dialog[open]').waitFor({ state: 'hidden' }); }
        async function download(action) {
          const [file] = await Promise.all([page.waitForEvent('download'), control(action).click()]);
          return { name: file.suggestedFilename(), text: await fs.readFile(await file.path(), 'utf8') };
        }
        async function upload(payload) { await page.locator('#tk-import').setInputFiles({ name: 'toolkit.json', mimeType: 'application/json', buffer: Buffer.from(typeof payload === 'string' ? payload : JSON.stringify(payload)) }); }
        async function addNote(text, question = '') { await page.locator('#tk-note textarea').fill(text); await page.locator('#tk-note [name=questionId]').selectOption(question); await submit('tk-note'); }
        async function backToToolkit() { await page.goto(url + '#toolkit'); await page.locator('#tk-filter').waitFor(); }
        const group = name => page.locator('[data-tk=workspace-group][data-group="' + name + '"]');
        const pin = id => page.locator('[data-tk=pin-tool][data-id="' + id + '"]');
        async function visibleTools(expected) {
          const cards = await page.locator('.toolkit-card:not([hidden])').evaluateAll(items => items.map(item => item.dataset.feature));
          const entries = await page.locator('.tk-tool-entry:not([hidden])').evaluateAll(items => items.map(item => item.dataset.toolEntry));
          assert.deepEqual(cards, expected); assert.deepEqual(entries, expected, 'Directory and cards show the same tools');
          assert((await page.locator('#tk-workspace-status').innerText()).startsWith(expected.length + ' / 20 công cụ'));
        }
        const allTools = ['random', 'flash', 'recall', 'custom', 'notes', 'collections', 'focus', 'pomodoro', 'streak', 'activity', 'goal', 'trend', 'topics', 'levels', 'compare', 'calendar', 'csv', 'print', 'preferences', 'backup'];
        async function checkPinReloadFocus() {
          await pin('notes').click(); assert.equal(await pin('notes').getAttribute('aria-pressed'), 'true');
          assert.deepEqual((await saved(TK)).preferences.pinnedTools, ['notes']);
          await group('pinned').click(); await visibleTools(['notes']);
          await reload(); assert.equal(await pin('notes').getAttribute('aria-pressed'), 'true');
          await group('pinned').click(); await pin('notes').focus(); await page.keyboard.press('Enter'); await visibleTools([]);
          assert.equal(await page.evaluate(() => document.activeElement.id), 'tk-tool-search', 'Unpinning the focused final tool moves focus to visible search');
          assert.deepEqual((await saved(TK)).preferences.pinnedTools, []);
          await group('all').click(); await visibleTools(allTools);
        }
        async function checkPrintState() {
          const progressBeforePrint = await raw(KEY), toolkitBeforePrint = await raw(TK);
          await filter(); await page.locator('#tk-print [name=count]').fill('2'); await page.locator('#tk-print [name=answers]').uncheck(); await submit('tk-print');
          assert.equal(await page.locator('.toolkit-print>article').count(), 2); assert.equal(await page.locator('.tk-print-key').count(), 0);
          assert.equal(await page.locator('.toolkit-print ol li').count(), 8); assert.equal(await control('print-now').isDisabled(), false);
          await page.evaluate(() => { window.print = () => { window.__print = { flag: document.body.dataset.toolkitPrint, display: getComputedStyle(document.querySelector('.toolkit-print')).display, heading: document.querySelector('.toolkit-print>h2').textContent }; }; });
          await page.emulateMedia({ media: 'print' }); await control('print-now').click();
          assert.equal(await page.evaluate(() => window.__print.flag), 'true'); assert.equal(await page.evaluate(() => window.__print.display), 'block');
          assert.equal(await page.evaluate(() => document.body.dataset.toolkitPrint), undefined); await page.emulateMedia({ media: 'screen' });
          assert.equal(await page.locator('#tk-print [name=count]').inputValue(), '2');
          const preparedWithoutAnswers = await page.locator('.toolkit-print').innerHTML();
          await page.locator('#tk-print [name=answers]').check();
          assert.equal(await control('print-now').isDisabled(), true, 'Changed options require preparing a new print snapshot');
          assert((await page.locator('#tk-print-ready').innerText()).includes('Cài đặt phiếu đã thay đổi'));
          assert.equal(await page.locator('.tk-print-key').count(), 0);
          assert.equal(await page.locator('.toolkit-print').innerHTML(), preparedWithoutAnswers, 'Editing options leaves the prepared snapshot intact');
          await submit('tk-print'); assert.equal(await page.locator('.tk-print-key article').count(), 2);
          assert.equal(await control('print-now').isDisabled(), false);
          assert.equal(await page.locator('#tk-print [name=count]').inputValue(), '2'); assert.equal(await page.locator('#tk-print [name=answers]').isChecked(), true);
          const preparedWithAnswers = await page.locator('.toolkit-print').innerHTML();
          await page.locator('#tk-print [name=count]').fill('3'); assert.equal(await control('print-now').isDisabled(), true);
          assert((await page.locator('#tk-print-ready').innerText()).includes('Cài đặt phiếu đã thay đổi'));
          assert.equal(await page.locator('.toolkit-print').innerHTML(), preparedWithAnswers);
          await page.locator('#tk-print [name=count]').fill('2'); assert.equal(await control('print-now').isDisabled(), false);
          assert.equal(await page.locator('#tk-print-ready').innerText(), '2 câu đã chuẩn bị.');
          await page.evaluate(() => { window.print = () => { window.__printFailureFlag = document.body.dataset.toolkitPrint; throw Error('Lỗi máy in kiểm thử'); }; });
          await control('print-now').click();
          assert.equal(await page.evaluate(() => window.__printFailureFlag), 'true');
          assert.equal(await page.evaluate(() => document.body.dataset.toolkitPrint), undefined, 'Print failure clears the temporary print flag in finally');
          assert((await page.locator('#toast').innerText()).includes('Lỗi máy in kiểm thử'));
          assert.equal(await page.locator('.toolkit-print').innerHTML(), preparedWithAnswers);
          assert.equal(await raw(KEY), progressBeforePrint); assert.equal(await raw(TK), toolkitBeforePrint);
        }

        await seed(); assert.equal(await page.locator('.tk-number').count(), 20); await count(8);
        const duplicateIds = await page.evaluate(() => {
          const seen = new Set(), duplicates = [];
          for (const node of document.querySelectorAll('[id]')) {
            if (seen.has(node.id)) duplicates.push(node.id);
            seen.add(node.id);
          }
          return duplicates;
        });
        assert.deepEqual(duplicateIds, [], 'Toolkit forms and sections have unique native IDs');
        assert.equal(await page.locator('#tk-compare-form').count(), 1, 'Fixture exposes comparison form with two completed attempts');
        if (process.env.TOOLKIT_IDS_ONLY === '1') { console.log('PASS ' + mode + ': unique HTML IDs, including comparison form.'); continue; }
        if (process.env.TOOLKIT_PRINT_PIN_ONLY === '1') {
          await checkPinReloadFocus(); await checkPrintState(); assert.deepEqual(errors, []);
          console.log('PASS ' + mode + ': persistent pin/unpin focus; print option invalidation/reprepare/count restoration; throw cleanup/toast; learning and toolkit data unchanged.'); continue;
        }
        await visibleTools(allTools);
        // Workspace filters change visibility in place, preserving unsaved work and node identity.
        await control('recall-new').click(); await page.locator('#tk-recall-draft').fill('Bản nháp tự viết chưa lưu');
        await page.locator('#tk-note textarea').fill('Bản nháp ghi chú chưa lưu');
        await page.evaluate(() => { window.__noteNode = document.querySelector('#tk-note textarea'); window.__recallNode = document.querySelector('#tk-recall-draft'); });
        const beforeWorkspace = await raw(TK), beforeWorkspaceLearning = await raw(KEY);
        for (const [name, tools] of [['learn', allTools.slice(0, 4)], ['organize', allTools.slice(4, 8)], ['insights', allTools.slice(8, 15)], ['export', allTools.slice(15)], ['pinned', []], ['all', allTools]]) {
          await group(name).click(); await visibleTools(tools); assert.equal(await group(name).getAttribute('aria-pressed'), 'true');
        }
        await page.locator('#tk-tool-search').fill('  SO  ca NHAN  '); await visibleTools(['notes']);
        assert.equal(await page.locator('#tk-tool-empty').isVisible(), false);
        await page.locator('#tk-tool-search').fill('khong-co-cong-cu-nao'); await visibleTools([]);
        assert.equal(await page.locator('#tk-tool-empty').isVisible(), true);
        await page.locator('#tk-tool-search').fill(''); await visibleTools(allTools);
        assert.equal(await page.locator('#tk-note textarea').inputValue(), 'Bản nháp ghi chú chưa lưu');
        assert.equal(await page.locator('#tk-recall-draft').inputValue(), 'Bản nháp tự viết chưa lưu');
        assert(await page.evaluate(() => window.__noteNode === document.querySelector('#tk-note textarea') && window.__recallNode === document.querySelector('#tk-recall-draft')));
        assert.equal(await raw(TK), beforeWorkspace); assert.equal(await raw(KEY), beforeWorkspaceLearning);
        await checkPinReloadFocus();
        console.log('PASS ' + mode + ' workspace: groups/search/empty, unsaved drafts, in-place DOM, persistent pins and hidden focus.');
        const beforeSelfStudy = await raw(KEY);
        await group('insights').click(); assert.equal(await page.locator('#tk-flash').isVisible(), false);
        await page.locator('#tk-topics tr').filter({ has: page.getByRole('rowheader', { name: 'Chưa có chủ đề', exact: true }) }).getByRole('button', { name: 'Chọn nhóm' }).click();
        assert.equal(await page.locator('#tk-filter [name=topic]').inputValue(), '~none'); await count(2);
        await visibleTools(allTools); assert.equal(await page.evaluate(() => document.activeElement.id), 'tk-title-flash');
        await group('insights').click(); await page.locator('#tk-tool-search').fill('phan tich do kho'); await visibleTools(['levels']);
        await page.locator('#tk-levels tr').filter({ has: page.getByRole('rowheader', { name: 'Chưa phân loại', exact: true }) }).getByRole('button', { name: 'Chọn nhóm' }).click();
        assert.equal(await page.locator('#tk-filter [name=level]').inputValue(), '~none'); await count(2);
        await visibleTools(allTools); assert.equal(await page.locator('#tk-tool-search').inputValue(), ''); assert.equal(await page.evaluate(() => document.activeElement.id), 'tk-title-flash');
        await control('random').click(); assert.equal(await page.locator('.tk-question').count(), 1);
        await control('quick-answer').first().click(); assert.equal(await page.locator('#tk-random .tk-feedback').count(), 1);
        assert.equal(await control('quick-answer').first().isDisabled(), true);
        await control('flash-start').click(); await control('flash-flip').focus(); await page.keyboard.press('Enter');
        assert.equal(await page.locator('#tk-flash .tk-feedback').count(), 1);
        assert.equal(await page.evaluate(() => document.activeElement.dataset.tk), 'flash-flip', 'Flipping keeps keyboard focus on its control');
        await page.keyboard.press('Enter'); assert.equal(await page.locator('#tk-flash .tk-feedback').count(), 0);
        await page.keyboard.press('Enter'); await control('flash-remember').click();
        assert((await page.locator('.tk-flash').innerText()).includes('1 thẻ đã nhớ'));
        await control('flash-retry').click(); assert((await page.locator('.tk-flash').innerText()).includes('Thẻ 1/1'));
        await control('recall-new').click(); await page.locator('#tk-recall-draft').fill('Tự nhớ <b>ý chính</b>'); await control('recall-reveal').click();
        assert.equal(await page.locator('#tk-recall-draft').inputValue(), 'Tự nhớ <b>ý chính</b>'); assert.equal(await page.locator('#tk-recall .tk-feedback').count(), 1);
        assert.equal(await raw(KEY), beforeSelfStudy, 'Self-check, flash and recall do not change learning or history');
        await filter({ query: 'kien thuc 2', chapter: '1', topic: 'Biên', level: 'Cơ bản', savedOnly: true }); await count(1);
        await filter({ query: 'khong-ton-tai' }); await count(0); assert.equal(await control('random').isDisabled(), true); assert.equal(await page.locator('#tk-custom button').isDisabled(), true);
        await control('filter-reset').click(); await count(8);

        await addNote('Nhớ kỹ phân vùng <img src=x onerror="window.__injected=1">', 'tq2');
        assert.equal(await page.locator('#tk-notes .tk-notes li').count(), 1); assert.equal((await saved(TK)).notes[0].questionId, 'tq2');
        await control('note-edit').click(); assert.equal(await page.locator('#tk-note textarea').inputValue(), (await saved(TK)).notes[0].text);
        await page.locator('#tk-note textarea').fill('Đã sửa ghi chú dài ' + 'Khôngngắt'.repeat(35)); await submit('tk-note');
        const noteText = (await saved(TK)).notes[0].text;
        await reload(); assert.equal(await page.locator('#tk-notes .tk-notes li p').innerText(), noteText);
        await page.locator('#subject-select').selectOption('other'); assert.equal(await page.locator('#tk-notes .tk-notes li').count(), 0);
        await addNote('Ghi chú riêng của môn khác'); await page.locator('#subject-select').selectOption('toolkit');
        assert.equal(await page.locator('#tk-notes .tk-notes li').count(), 1);
        await addNote('Ghi chú để xóa'); await control('note-delete').first().click(); await cancel(); assert.equal((await saved(TK)).notes.length, 3);
        await control('note-delete').first().click(); await confirm(); assert.equal((await saved(TK)).notes.length, 2);
        await page.locator('#tk-note-search input').fill('KHONGNGAT'); await submit('tk-note-search'); assert.equal(await page.locator('#tk-notes .tk-notes li').count(), 1);
        await page.locator('#tk-note-search input').fill(''); await submit('tk-note-search');

        await filter({ topic: 'Biên' }); await count(3);
        await page.locator('#tk-collection input').fill('Bộ câu biên'); await submit('tk-collection');
        const collection = (await saved(TK)).collections[0]; assert.deepEqual(collection.questionIds.sort(), ['tq2', 'tq3', 'tq4']);
        await reload(); await group('organize').click(); assert.equal(await page.locator('#tk-flash').isVisible(), false);
        await control('collection-use').click(); await count(3); await visibleTools(allTools); assert.equal(await page.evaluate(() => document.activeElement.id), 'tk-title-flash');
        const reducedLibrary = clone(f.library); reducedLibrary.questions = reducedLibrary.questions.filter(q => q.id !== 'tq4');
        await putLibrary(reducedLibrary); await reload(); assert((await page.locator('#tk-collections li').innerText()).includes('2/3 câu còn'));
        await control('collection-use').click(); await count(2);
        assert.equal(await page.locator('#tk-filter [name=collection]').inputValue(), collection.id);
        await control('flash-start').click(); assert((await page.locator('.tk-flash').innerText()).includes('1/2'));

        await page.locator('#tk-focus-config input').fill('1'); await submit('tk-focus-config');
        await page.locator('[data-tk=timer-start][data-kind=focus]').click(); await clock(NOW + 30_000); assert.equal(await page.locator('#tk-focus-clock').innerText(), '00:30');
        await page.locator('#tk-focus [data-tk=timer-pause][data-kind=focus]').click(); await reload(); await clock(NOW + 10 * MINUTE);
        assert.equal(await page.locator('#tk-focus-clock').innerText(), '00:30');
        await page.locator('[data-tk=timer-start][data-kind=focus]').click(); await clock(NOW + 10 * MINUTE + 30_000);
        assert.equal(await page.locator('#tk-focus-clock').innerText(), '00:00'); assert.equal((await saved(TK)).timers.focus.cycles, 1);
        const pomoStart = NOW + 10 * MINUTE + 30_000;
        await page.locator('[data-tk=timer-start][data-kind=pomodoro]').click(); await clock(pomoStart + 25 * MINUTE + 1000);
        assert((await page.locator('#tk-pomodoro-status').innerText()).includes('Nghỉ 5 phút')); assert.equal(await page.locator('#tk-pomodoro-clock').innerText(), '04:59');
        await reload(); assert.equal(await page.locator('#tk-pomodoro-clock').innerText(), '04:59');
        await clock(pomoStart + 30 * MINUTE); assert.equal((await saved(TK)).timers.pomodoro.cycles, 1); assert.equal((await saved(TK)).timers.pomodoro.running, false);
        console.log('PASS ' + mode + ' learning tools: filters/self-study, notes/collections and timer reload/transitions.');

        // Delete callbacks run after a dialog closes, so exercise actual stale-tab write conflicts.
        async function changeInOtherTab() {
          const otherPage = await context.newPage(); otherPage.on('pageerror', e => errors.push(e.message));
          try { await otherPage.goto(url + '#toolkit'); await otherPage.locator('#tk-note textarea').fill('Được thêm từ tab khác'); await otherPage.locator('#tk-note [type=submit]').click(); }
          finally { await otherPage.close(); }
        }
        await changeInOtherTab(); const newerNotes = await raw(TK);
        await control('note-delete').click(); await confirm(); assert.equal(await raw(TK), newerNotes); assert((await page.locator('#toast').innerText()).includes('cửa sổ khác'));
        await reload(); await changeInOtherTab(); const newerCollection = await raw(TK);
        await control('collection-delete').click(); await confirm(); assert.equal(await raw(TK), newerCollection); assert((await page.locator('#toast').innerText()).includes('cửa sổ khác'));
        await reload(); await control('collection-use').click(); await count(2);

        // Custom exams use the chosen pool and ordinary, durable completion pipeline.
        await page.locator('#tk-custom [name=count]').fill('3'); await submit('tk-custom');
        assert.equal((await saved(KEY)).active, null); assert((await page.locator('#toast').innerText()).includes('chỉ có 2 câu'));
        await page.locator('#tk-custom [name=count]').fill('2'); await page.locator('#tk-custom [name=minutes]').fill('7'); await submit('tk-custom'); await page.locator('#question-title').waitFor();
        let a = (await saved(KEY)).active;
        assert.equal(a.questions.length, 2); assert.equal(a.durationMinutes, 7); assert.equal(a.deadline - a.startedAt, 7 * MINUTE);
        assert.deepEqual(a.questions.map(q => q.id).sort(), ['tq2', 'tq3']);
        const beforeExamLearning = JSON.stringify((await saved(KEY)).learning), beforeExamHistory = JSON.stringify((await saved(KEY)).history);
        for (let n = 1; n <= 4; n++) {
          const expected = a.questions[0].order[n - 1]; await page.keyboard.press(String(n));
          assert.equal((await saved(KEY)).active.answers[a.questions[0].id], expected, 'Number keys use displayed, shuffled option order');
        }
        await page.keyboard.press('f'); assert.deepEqual((await saved(KEY)).active.flags, [a.questions[0].id]);
        await page.keyboard.press('ArrowRight'); assert.equal((await saved(KEY)).active.current, 1);
        await page.keyboard.press('ArrowLeft'); assert.equal((await saved(KEY)).active.current, 0);
        await page.keyboard.press('Control+k'); await page.locator('#tk-command-dialog[open]').waitFor(); const beforeDialog = await raw(KEY);
        await page.keyboard.press('1'); assert.equal(await raw(KEY), beforeDialog, 'Exam shortcuts ignore an open dialog'); await page.keyboard.press('Escape');
        const draft = (await saved(KEY)).active; await page.reload(); await page.locator('#question-title').waitFor(); assert.deepEqual((await saved(KEY)).active, draft);
        const changedLibrary = clone(reducedLibrary); const changedQuestion = changedLibrary.questions.find(q => q.id === a.questions[0].id);
        changedQuestion.answer = (changedQuestion.answer + 1) % 4; changedQuestion.question = 'Nội dung đã sửa sau khi tạo đề';
        await putLibrary(changedLibrary); await page.reload(); await page.locator('#question-title').waitFor();
        for (let index = 0; index < a.questions.length; index++) {
          await page.locator('[data-action=jump][data-index="' + index + '"]').click();
          const q = a.questionSnapshots.find(q => q.id === a.questions[index].id); await page.locator('input[name=answer][value="' + q.answer + '"]').check();
        }
        assert.equal(JSON.stringify((await saved(KEY)).learning), beforeExamLearning); assert.equal(JSON.stringify((await saved(KEY)).history), beforeExamHistory);
        await page.locator('[data-action=submit]').first().click(); await cancel(); assert.equal((await saved(KEY)).active.status, 'active');
        await page.locator('[data-action=submit]').first().click(); await confirm(); await page.locator('.result-overview').waitFor();
        const completed = (await saved(KEY)).active; assert.equal(E.grade(completed, []).score, 10); assert.equal(await page.locator('.score-circle strong').innerText(), '10.0');
        assert.equal((await saved(KEY)).history.length, f.state.history.length + 1); assert.notEqual(JSON.stringify((await saved(KEY)).learning), beforeExamLearning);
        await page.locator('[data-action=retry]').click(); await page.locator('#question-title').waitFor();
        const retryDraft = (await saved(KEY)).active; assert.equal(retryDraft.questions.length, 2); assert.equal(retryDraft.durationMinutes, 7);
        assert(retryDraft.questionSnapshots.some(q => q.question === changedQuestion.question), 'Retry takes current bank snapshots');
        await page.goto(url + '#result'); await page.locator('[data-action=retry]').waitFor(); await page.locator('[data-action=retry]').click(); await cancel();
        assert.deepEqual((await saved(KEY)).active, retryDraft, 'Cancelling a retry preserves the active draft');
        await backToToolkit();
        console.log('PASS ' + mode + ' exams: stale-tab conflicts, shuffled keyboard answers, snapshot grade and retry cancellation.');

        const csv = await download('csv-export'); assert.equal(csv.name, 'ket-qua-toolkit.csv');
        assert(csv.text.startsWith('\uFEFF"Môn học"')); assert(csv.text.includes('"10.00"')); assert(!csv.text.includes('Môn khác'));
        const ics = await download('calendar-export'), calendar = ics.text.replace(/\r\n /g, '');
        assert.equal(ics.name, 'lich-on-toolkit.ics'); assert(calendar.includes('DTSTART;VALUE=DATE:20261210')); assert(calendar.includes('UID:toolkit-review-'));
        for (const line of ics.text.split('\r\n')) assert(Buffer.byteLength(line, 'utf8') <= 75);
        const json = await download('backup'), toolkitBackup = JSON.parse(json.text); assert.equal(json.name, 'tram-on-tap-toolkit.json'); Toolkit.normalize(toolkitBackup);
        assert(toolkitBackup.notes.some(n => n.subjectId === 'other')); assert.equal(toolkitBackup.collections.length, 1);
        const beforeImport = await raw(TK), progressBeforeImport = await raw(KEY);
        await upload({ ...toolkitBackup, version: 99 }); await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('không hợp lệ'));
        assert.equal(await raw(TK), beforeImport); assert.equal(await page.locator('#confirm-dialog[open]').count(), 0);
        const replacement = clone(toolkitBackup); replacement.notes[0].text = 'Đã khôi phục <img src=x onerror="window.__injected=1">';
        await upload(replacement); await cancel(); assert.equal(await raw(TK), beforeImport);
        // A v1 backup without pinnedTools can be restored while only Backup is visible.
        await pin('backup').click(); await group('pinned').click(); await visibleTools(['backup']);
        delete replacement.preferences.pinnedTools;
        await upload(replacement); await confirm();
        // Native dialog.close removes [open] before the queued close handler imports the backup.
        await page.locator('[data-tk="workspace-group"][data-group="all"][aria-pressed="true"]').waitFor();
        assert.equal((await saved(TK)).notes[0].text, replacement.notes[0].text);
        await visibleTools(allTools); assert.equal(await group('all').getAttribute('aria-pressed'), 'true');
        assert.equal(await page.locator('#tk-tool-search').inputValue(), ''); assert.equal(await page.evaluate(() => document.activeElement.id), 'tk-import');
        assert.deepEqual((await saved(TK)).preferences.pinnedTools, [], 'Legacy import normalizes missing pins to an empty array');
        assert.equal(await raw(KEY), progressBeforeImport, 'Toolkit restore leaves exam draft, history and durable learning unchanged');
        await reload(); assert.equal((await saved(TK)).notes[0].text, replacement.notes[0].text);

        await checkPrintState();

        await page.locator('#tk-preferences [name=theme]').selectOption('dark'); await page.locator('#tk-preferences [name=reading]').selectOption('large'); await submit('tk-preferences');
        assert.equal(await page.locator('html').getAttribute('data-toolkit-theme'), 'dark'); assert.equal(await page.locator('html').getAttribute('data-toolkit-reading'), 'large');
        await control('random').click(); assert((await page.locator('.tk-question h3').evaluate(el => parseFloat(getComputedStyle(el).fontSize))) >= 22);
        for (const width of [320, 375, 414, 768, 1024, 1280, 1440]) {
          await page.setViewportSize({ width, height: 1000 });
          const v = await page.evaluate(() => ({ width: innerWidth, doc: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
          assert(v.doc <= v.width && v.body <= v.width, 'Toolkit overflow at ' + JSON.stringify(v));
        }
        await reload(); assert.equal(await page.locator('html').getAttribute('data-toolkit-reading'), 'large');
        await control('palette').focus(); await page.keyboard.press('Control+k'); await page.locator('#tk-command-query').fill('lich su');
        assert.equal(await page.locator('#tk-command-results a').count(), 1); assert.equal(await page.locator('#tk-command-results a').getAttribute('href'), '#history');
        await page.keyboard.press('Escape'); assert.equal(await page.evaluate(() => document.activeElement.dataset.tk), 'palette');
        assert.equal(await page.evaluate(() => window.__injected || 0), 0); assert.deepEqual(errors, []);
        console.log('PASS ' + mode + ': workspace/pins/legacy restore, filters and missing groups, self-study isolation/focus, notes/collections persistence and subject scope, stale-tab deletes, independent timers, shuffled keyboard exam/snapshot grading/retry cancel, CSV/ICS/JSON downloads/imports, answer-free print, dark/large responsive matrix, palette and escaped content.');
      } finally { await context.close(); }
    }
  } finally { try { if (browser) await browser.close(); } finally { await new Promise(resolve => server.close(resolve)); } }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
