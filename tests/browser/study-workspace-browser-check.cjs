const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs'), { createServer } = require('../../server.cjs');
const Engine = require('../../dist/engine'), Learning = require('../../dist/learning-state'), Library = require('../../dist/library'), Toolkit = require('../../dist/study-toolkit');
const TZ = 'Asia/Ho_Chi_Minh'; process.env.TZ = TZ;
const NOW = new Date(2026, 11, 3, 12).getTime(), MINUTE = 60000;
const KEY = 'tram-on-tap-v1', LIB = 'tram-on-tap-library-v2', BOOK = 'tram-on-tap-bookmarks-v1', TK = Toolkit.KEY;
const ROUTES = {
  chapters: ['random', 'flash', 'recall'], exams: ['custom', 'print'], notebook: ['notes', 'collections'], focus: ['focus', 'pomodoro'],
  progress: ['streak', 'activity', 'goal', 'trend', 'topics', 'levels'], history: ['compare', 'csv'], review: ['calendar'], settings: ['preferences'], 'manage-data': ['backup']
};
function fixture() {
  const injection = '<img src=x onerror="window.__workspaceInjected=1">';
  const subject = { id: 'workspace', name: 'Môn tích hợp & ' + injection, examDate: '2026-12-10', chapters: [{ id: 1, title: 'Chương một' }, { id: 2, title: 'Chương hai' }] };
  const other = { id: 'other', name: 'Môn khác', chapters: [{ id: 1, title: 'Chương khác' }] };
  const questions = Array.from({ length: 8 }, (_, i) => ({ id: 'wq' + i, subjectId: subject.id, chapter: i < 6 ? 1 : 2, question: 'Kiến thức ' + i + ' ' + injection + (i === 2 ? 'Chuỗidàikhôngngắt'.repeat(20) : ''), options: ['A ' + injection, 'B', 'C', 'D'], answer: i % 4, explanation: 'Giải thích ' + i + ' ' + injection, source: 'Tài liệu kiểm thử', ...(i > 1 ? { topic: i < 5 ? 'Biên' : 'Luồng', level: i % 2 ? 'Vận dụng' : 'Cơ bản' } : {}) }));
  const library = { version: 2, subjects: [subject, other], questions: [...questions, { ...questions[0], id: 'foreign', subjectId: 'other' }], exams: [] }; Library.validate(library);
  const history = [0, 2].map((i, index) => {
    const q = questions[i], a = Engine.makeAttempt([q], { seed: index + 11, mode: 'practice', chapter: q.chapter, subjectId: subject.id, subjectName: subject.name, chapters: subject.chapters, now: NOW - (index + 1) * 86400000 });
    a.status = 'done'; a.finishedAt = a.startedAt + MINUTE; a.answers[q.id] = index ? q.answer : (q.answer + 1) % 4; return a;
  });
  let learning = Learning.empty(); for (const a of [...history].reverse()) learning = Learning.applyAttempt(learning, a);
  return { library, state: { subjectId: subject.id, active: null, history, learning, reviewId: null }, bookmarks: { workspace: ['wq0', 'wq2', 'wq6'] } };
}
async function main() {
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'tram-workspace-')), dataDir = path.join(temporary, 'server-data'); await fs.mkdir(dataDir);
  const server = createServer({ dataDir, staticDir: path.join(PROJECT_ROOT, 'dist') });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  let browser;
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
    console.log('Workspace integration isolated data: ' + temporary);
    if (process.env.WORKSPACE_SCREENSHOTS_ONLY) {
      const context = await browser.newContext({ timezoneId: TZ, viewport: { width: 1440, height: 1000 } });
      try {
        const page = await context.newPage(), base = pathToFileURL(path.join(PROJECT_ROOT, 'dist/index.html')).href;
        const directory = path.join(PROJECT_ROOT, 'output', 'playwright'); await fs.mkdir(directory, { recursive: true });
        await page.goto(base + '#home'); await page.locator('main h1').waitFor(); await page.evaluate(() => document.fonts.ready);
        for (const shot of [
          { name: 'workspace-desktop-home-light', route: 'home', width: 1440, theme: 'light' },
          { name: 'workspace-mobile-320-chapters-light', route: 'chapters?tool=flash', width: 320, theme: 'light' },
          { name: 'workspace-desktop-focus-dark', route: 'focus?tool=focus', width: 1440, theme: 'dark' },
          { name: 'workspace-mobile-320-focus-dark', route: 'focus?tool=pomodoro', width: 320, theme: 'dark' }
        ]) {
          await page.goto(base + '#settings?tool=preferences'); await page.locator('#tk-preferences [name=theme]').selectOption(shot.theme);
          await page.locator('#tk-preferences button:not([type=button])').click(); await page.setViewportSize({ width: shot.width, height: 1000 });
          await page.goto(base + '#' + shot.route); await page.locator('main h1').waitFor();
          await page.evaluate(() => document.fonts.ready); await page.locator('#toast.visible').waitFor({ state: 'hidden' }); await page.evaluate(() => scrollTo(0, 0));
          const screenshot = path.join(directory, shot.name + '.png'); await page.screenshot({ path: screenshot, fullPage: false }); console.log('SCREENSHOT ' + screenshot);
        }
      } finally { await context.close(); }
      return;
    }
    for (const [mode, url] of [['file', pathToFileURL(path.join(PROJECT_ROOT, 'dist/index.html')).href], ['server', 'http://127.0.0.1:' + server.address().port]]) {
      const context = await browser.newContext({ timezoneId: TZ, viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
      try {
        await context.addInitScript(now => {
          const ActualDate = Date;
          globalThis.Date = class extends ActualDate {
            constructor(...args) { super(...(args.length ? args : [Number(sessionStorage.getItem('workspace-now')) || now])); }
            static now() { return Number(sessionStorage.getItem('workspace-now')) || now; }
          };
        }, NOW);
        const page = await context.newPage(), errors = [], f = fixture(); page.on('pageerror', e => errors.push(e.message)); page.setDefaultTimeout(10000);
        await page.goto(url); await page.locator('main h1').waitFor();
        await page.evaluate(async ({ f, mode, KEY, LIB, BOOK, TK, toolkit }) => {
          localStorage.clear(); sessionStorage.clear();
          localStorage.setItem(KEY, JSON.stringify(f.state)); localStorage.setItem(LIB, JSON.stringify(f.library)); localStorage.setItem(BOOK, JSON.stringify(f.bookmarks));
          localStorage.setItem(TK, JSON.stringify(toolkit)); localStorage.setItem('tram-on-tap-w07-applied', '1');
          if (mode === 'server') {
            const current = await (await fetch('/api/library')).json();
            const response = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library: f.library, expectedRevision: current.revision }) });
            if (!response.ok) throw Error('Isolated library seed failed: ' + response.status);
          }
        }, { f, mode, KEY, LIB, BOOK, TK, toolkit: Toolkit.empty(NOW) });
        await page.reload(); await page.locator('main h1').waitFor();
        const saved = key => page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
        const raw = key => page.evaluate(key => localStorage.getItem(key), key);
        const control = action => page.locator('[data-tk="' + action + '"]');
        const submit = id => page.locator('#' + id + ' button:not([type="button"])').first().click();
        async function uniqueIds() {
          const duplicates = await page.evaluate(() => {
            const seen = new Set(), duplicates = [];
            for (const node of document.querySelectorAll('[id]')) { if (seen.has(node.id)) duplicates.push(node.id); seen.add(node.id); }
            return duplicates;
          });
          assert.deepEqual(duplicates, [], 'No duplicated native IDs on ' + page.url());
        }
        async function inspectRoute(route, feature) {
          await page.locator('#tk-' + (feature || ROUTES[route][0])).waitFor();
          assert.equal(await page.locator('h1').count(), 1, route + ' has exactly one native page heading'); await uniqueIds();
          assert.deepEqual(await page.locator('main .toolkit-card').evaluateAll(cards => cards.map(card => card.dataset.feature)), ROUTES[route], route + ' physically renders only its assigned tools');
          assert.equal(await page.locator('.sidebar nav [aria-current=page]').count(), 1, route + ' has one active main navigation destination'); assert.equal(await page.locator('.sidebar nav [aria-current=page]').getAttribute('href'), '#' + route);
          assert.equal(await page.locator('.tk-workspace-hero,.tk-launchpad').count(), 0, 'Embedded tools omit the old all-tools launchpad');
          if (feature) await page.waitForFunction(id => document.activeElement.id === id, 'tk-title-' + feature);
        }
        async function go(route, feature) {
          await page.goto(url + '#' + route + (feature ? '?tool=' + feature : '')); await inspectRoute(route, feature);
        }
        async function filter(values = {}) {
          await page.locator('#tk-filter [name=query]').fill(values.query || '');
          for (const name of ['chapter', 'topic', 'level', 'collection']) await page.locator('#tk-filter [name="' + name + '"]').selectOption(values[name] || '');
          await page.locator('#tk-filter [name=savedOnly]').setChecked(Boolean(values.savedOnly)); await submit('tk-filter');
        }
        const count = async n => assert((await page.locator('.tk-filter-count').innerText()).startsWith(n + ' câu phù hợp'));
        const clock = at => page.evaluate(at => { sessionStorage.setItem('workspace-now', String(at)); document.dispatchEvent(new Event('visibilitychange')); }, at);
        async function addNote(text, questionId = '') { await page.locator('#tk-note textarea').fill(text); await page.locator('#tk-note [name=questionId]').selectOption(questionId); await submit('tk-note'); }
        async function download(action) { const [item] = await Promise.all([page.waitForEvent('download'), control(action).click()]); return { name: item.suggestedFilename(), text: await fs.readFile(await item.path(), 'utf8') }; }
        async function checkLayout(theme, route) {
          const v = await page.evaluate(() => ({ width: innerWidth, doc: document.documentElement.scrollWidth, body: document.body.scrollWidth }));
          if (v.doc > v.width || v.body > v.width) {
            const overflowing = await page.locator('.workspace *').evaluateAll(nodes => nodes.map(node => ({ tag: node.tagName, id: node.id, class: String(node.className), text: (node.textContent || '').slice(0, 80), right: Math.round(node.getBoundingClientRect().right), width: Math.round(node.getBoundingClientRect().width), minWidth: getComputedStyle(node).minWidth })).filter(node => node.width && node.right > innerWidth + 1).slice(0, 20));
            const directory = path.join(PROJECT_ROOT, 'output', 'playwright'); await fs.mkdir(directory, { recursive: true });
            const screenshot = path.join(directory, 'workspace-' + mode + '-' + theme + '-' + route + '-' + v.width + '-overflow.png'); await page.screenshot({ path: screenshot, fullPage: false });
            console.error('Overflow diagnostics:', JSON.stringify({ ...v, route, theme, screenshot, overflowing }));
          }
          assert(v.doc <= v.width && v.body <= v.width, theme + ' ' + route + ' overflow: ' + JSON.stringify(v));
        }

        if (process.env.WORKSPACE_DOCK_FOCUS_ONLY) {
          const waitFocused = selector => page.waitForFunction(selector => document.activeElement === document.querySelector(selector), selector);
          const pauseDock = async kind => { const button = page.locator('.study-focus-dock [data-dock-kind=' + kind + '] [data-tk=timer-pause]'); await button.focus(); await page.keyboard.press('Enter'); assert.equal((await saved(TK)).timers[kind].running, false); };
          await go('focus', 'focus'); await page.locator('#tk-focus [data-tk=timer-start]').click(); await go('notebook', 'notes');
          await pauseDock('focus'); await waitFocused('main h1'); assert.equal(await page.locator('.study-focus-dock').isVisible(), false);
          await go('focus', 'focus'); await page.locator('#tk-focus [data-tk=timer-start]').click(); await page.locator('#tk-pomodoro [data-tk=timer-start]').click();
          await go('notebook', 'notes'); await pauseDock('focus'); await waitFocused('.study-focus-dock [data-dock-kind=pomodoro] a');
          assert.equal(await page.locator('.study-focus-dock').isVisible(), true); await pauseDock('pomodoro'); await waitFocused('main h1');
          assert.equal(await page.locator('.study-focus-dock').isVisible(), false); assert.deepEqual(errors, []);
          console.log('PASS ' + mode + ' dock keyboard focus: sole timer → page heading; two timers → remaining timer link → page heading.'); continue;
        }
        if (process.env.WORKSPACE_LAYOUT_PROBE) {
          await go('exams', 'print'); await filter(); await page.locator('#tk-print [name=count]').fill('2'); await page.locator('#tk-print [name=answers]').check(); await submit('tk-print');
          await page.setViewportSize({ width: 320, height: 1000 }); await checkLayout('light', 'exams');
          console.log('PASS ' + mode + ' focused 320px exams layout.'); continue;
        }

        assert.equal(await page.locator('nav a[href="#toolkit"]').count(), 0); assert(!(await page.locator('.sidebar').innerText()).includes('Bộ công cụ 20'));
        for (const route of ['notebook', 'focus', 'settings']) {
          await page.locator('.sidebar nav a[href="#' + route + '"]').click(); await inspectRoute(route);
          await page.waitForFunction(() => document.activeElement.tagName === 'H1');
        }
        const initialProgress = await raw(KEY), initialToolkit = await raw(TK);
        for (const [route, features] of Object.entries(ROUTES)) for (const feature of features) {
          await go(route, feature); await page.reload(); await inspectRoute(route, feature);
        }
        assert.equal(await raw(KEY), initialProgress); assert.equal(await raw(TK), initialToolkit, 'Opening twenty tool deep links does not mutate learner data');
        console.log('PASS ' + mode + ' routes: twenty deep links/reload/focus, assigned cards, single h1, unique IDs and active navigation.');

        await go('chapters', 'flash'); await filter({ chapter: '1', topic: 'Biên' }); await count(3);
        await control('flash-start').click(); assert((await page.locator('.tk-flash').innerText()).includes('Thẻ 1/3'));
        await control('flash-flip').focus(); await page.keyboard.press('Enter'); assert.equal(await page.locator('#tk-flash .tk-feedback').count(), 1);
        assert.equal(await page.evaluate(() => document.activeElement.dataset.tk), 'flash-flip');
        assert.equal(await raw(KEY), initialProgress, 'Embedded flash self-check leaves learning/history unchanged');
        await go('notebook', 'collections'); await count(3); await page.locator('#tk-collection input').fill('Bộ biên tích hợp'); await submit('tk-collection');
        const collection = (await saved(TK)).collections[0]; assert.deepEqual([...collection.questionIds].sort(), ['wq2', 'wq3', 'wq4']);
        await control('collection-use').click(); await page.waitForURL('**#chapters?tool=flash'); await inspectRoute('chapters', 'flash');
        assert.equal(await page.locator('#tk-filter [name=collection]').inputValue(), collection.id); await count(3);
        await control('flash-start').click(); assert((await page.locator('.tk-flash').innerText()).includes('Thẻ 1/3'));
        await go('progress', 'topics'); await page.locator('#tk-topics tr').filter({ has: page.getByRole('rowheader', { name: 'Chưa có chủ đề', exact: true }) }).getByRole('button', { name: 'Chọn nhóm' }).click();
        await page.waitForURL('**#chapters?tool=flash'); await inspectRoute('chapters', 'flash');
        assert.equal(await page.locator('#tk-filter [name=topic]').inputValue(), '~none'); await count(2);
        await go('progress', 'levels'); await page.locator('#tk-levels tr').filter({ has: page.getByRole('rowheader', { name: 'Chưa phân loại', exact: true }) }).getByRole('button', { name: 'Chọn nhóm' }).click();
        await page.waitForURL('**#chapters?tool=flash'); await inspectRoute('chapters', 'flash'); assert.equal(await page.locator('#tk-filter [name=level]').inputValue(), '~none'); await count(2);

        await go('notebook', 'notes'); await addNote('Ghi chú môn chính <img src=x onerror="window.__workspaceInjected=1"> ' + 'Khôngngắt'.repeat(90), 'wq2');
        const mainNote = (await saved(TK)).notes[0].text;
        await page.reload(); await inspectRoute('notebook', 'notes'); assert.equal(await page.locator('#tk-notes .tk-notes li p').innerText(), mainNote);
        await page.locator('#subject-select').selectOption('other'); assert.equal(await page.locator('#tk-notes .tk-notes li').count(), 0);
        await addNote('Ghi chú chỉ ở môn khác'); await page.locator('#subject-select').selectOption('workspace');
        assert.equal(await page.locator('#tk-notes .tk-notes li').count(), 1); assert.equal(await page.locator('#tk-notes .tk-notes li p').innerText(), mainNote);
        assert.equal((await saved(TK)).collections[0].id, collection.id);
        console.log('PASS ' + mode + ' study integration: chapter flash, notebook collection hand-off, analysis hand-off and subject-scoped notes.');

        const beforePrint = await raw(KEY);
        await go('exams', 'print'); await filter(); await page.locator('#tk-print [name=count]').fill('2'); await submit('tk-print');
        assert.equal(await page.locator('.toolkit-print>article').count(), 2); assert.equal(await page.locator('.tk-print-key').count(), 0); await uniqueIds();
        await page.locator('#tk-print [name=answers]').check(); assert.equal(await control('print-now').isDisabled(), true);
        await submit('tk-print'); assert.equal(await page.locator('.tk-print-key article').count(), 2); assert.equal(await control('print-now').isDisabled(), false);
        await page.evaluate(() => { window.print = () => { window.__printed = { flag: document.body.dataset.toolkitPrint, display: getComputedStyle(document.querySelector('.toolkit-print')).display }; }; });
        await page.emulateMedia({ media: 'print' }); await control('print-now').click();
        assert.deepEqual(await page.evaluate(() => window.__printed), { flag: 'true', display: 'block' }); assert.equal(await page.evaluate(() => document.body.dataset.toolkitPrint), undefined); await page.emulateMedia({ media: 'screen' });
        assert.equal(await raw(KEY), beforePrint, 'Printing is separate from exam learning/history');
        await go('manage-data', 'backup'); const backupFile = await download('backup'); assert.equal(backupFile.name, 'tram-on-tap-toolkit.json');
        const backup = Toolkit.normalize(JSON.parse(backupFile.text)); assert.equal(backup.notes.length, 2); assert.equal(backup.collections[0].id, collection.id);
        assert(backup.notes.some(n => n.subjectId === 'other')); assert(backup.notes.some(n => n.subjectId === 'workspace'));

        await go('settings', 'preferences'); await control('palette').focus(); await page.keyboard.press('Control+k');
        await page.locator('#tk-command-query').fill('the ghi nho');
        const flashLink = page.locator('#tk-command-results a[href="#chapters?tool=flash"]'); assert.equal(await flashLink.count(), 1);
        await flashLink.focus(); await page.keyboard.press('Enter'); await inspectRoute('chapters', 'flash');
        assert.equal(await page.locator('#tk-command-dialog[open]').count(), 0);
        await page.keyboard.press('Control+k'); await page.locator('#tk-command-query').fill('khong-co-trang-phu-hop'); assert.equal(await page.locator('#tk-command-results a').count(), 0); await page.keyboard.press('Escape');
        console.log('PASS ' + mode + ' utilities: exam print payload/options, management backup and keyboard palette hand-off.');

        await go('focus', 'focus'); await page.locator('#tk-focus-config input').fill('1'); await submit('tk-focus-config');
        await page.locator('[data-tk=timer-start][data-kind=focus]').click();
        await go('chapters', 'random'); await clock(NOW + 30_000); assert.equal((await saved(TK)).timers.focus.running, true);
        const dock = page.locator('.study-focus-dock');
        assert.equal(await dock.isVisible(), true, 'Running focus timer remains visible on another study page');
        assert.equal(await dock.locator('[data-dock-kind=focus] [data-focus-dock-clock=focus]').innerText(), '00:30');
        await go('focus', 'focus'); assert.equal(await page.locator('#tk-focus-clock').innerText(), '00:30');
        await page.locator('#tk-focus [data-tk=timer-pause][data-kind=focus]').click(); await page.reload(); await inspectRoute('focus', 'focus');
        await clock(NOW + 10 * MINUTE); assert.equal(await page.locator('#tk-focus-clock').innerText(), '00:30');
        assert.equal((await saved(TK)).timers.focus.running, false);

        await go('exams', 'custom'); await filter();
        const beforeExam = await saved(KEY);
        await page.locator('#tk-custom [name=count]').fill('2'); await page.locator('#tk-custom [name=minutes]').fill('7'); await submit('tk-custom');
        await page.locator('#question-title').waitFor(); await page.waitForURL('**#exam');
        assert.equal(await page.locator('main .toolkit-card').count(), 0, 'Taking a custom exam omits the embedded exam tools');
        assert.equal(await page.locator('h1').count(), 1); await uniqueIds();
        const custom = (await saved(KEY)).active; assert.equal(custom.questions.length, 2); assert.equal(custom.durationMinutes, 7);
        await page.keyboard.press('1'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('2');
        await page.locator('[data-action=submit]').first().click(); await page.locator('#confirm-dialog[open]').waitFor();
        await page.locator('#confirm-dialog [value=submit]').click(); await page.locator('.result-overview').waitFor();
        assert.equal(await page.locator('main .toolkit-card').count(), 0, 'Custom exam results omit embedded tools');
        assert.equal(await page.locator('h1').count(), 1); await uniqueIds(); assert.equal((await saved(KEY)).history.length, beforeExam.history.length + 1);
        console.log('PASS ' + mode + ' exam integration: requested count/time, keyboard flow and clean exam/result surfaces.');

        // Reuse real long question/note content across every destination and screen width.
        await go('chapters', 'flash'); await filter({ query: 'kien thuc 2' }); await control('flash-start').click(); await control('flash-flip').click();
        for (const theme of ['light', 'dark']) {
          await go('settings', 'preferences'); await page.locator('#tk-preferences [name=theme]').selectOption(theme); await submit('tk-preferences');
          assert.equal(await page.locator('html').getAttribute('data-toolkit-theme'), theme);
          for (const width of [320, 375, 414, 768, 1024, 1280, 1440]) {
            await page.setViewportSize({ width, height: 1000 });
            if ([320, 375, 1440].includes(width)) { await page.goto(url + '#home'); await page.locator('main h1').waitFor(); await uniqueIds(); await checkLayout(theme, 'home'); }
            for (const route of Object.keys(ROUTES)) {
              await go(route);
              await checkLayout(theme, route);
            }
          }
        }
        await page.goto(url + '#toolkit'); await page.locator('#tk-random').waitFor();
        assert.equal(await page.locator('main .toolkit-card').count(), 20); await uniqueIds();
        assert.equal(await page.evaluate(() => window.__workspaceInjected || 0), 0); assert.deepEqual(errors, []);
        console.log('PASS ' + mode + ': integrated timers, light/dark route matrix 320..1440, escaped content, legacy route and no page errors.');
      } finally { await context.close(); }
    }
  } finally { try { if (browser) await browser.close(); } finally { await new Promise(resolve => server.close(resolve)); } }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
