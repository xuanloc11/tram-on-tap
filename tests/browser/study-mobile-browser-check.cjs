/* Focused v0.6 mobile shell QA. Run with node tests/browser/study-mobile-browser-check.cjs.
 * All library writes use an isolated temporary server; production data is never opened.
 * MOBILE_MODES=file,server and MOBILE_SECTIONS=interaction,exam,dock,matrix,offline,dark,screenshots
 * narrow a diagnostic run without changing the default full coverage.
 * MOBILE_SECTIONS=files checks only the asynchronous file-route focus regression.
 */
const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises'), os = require('node:os'), path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs'), { createServer } = require('../../server.cjs');
const Engine = require('../../dist/engine'), Learning = require('../../dist/learning-state');
const Library = require('../../dist/library'), Toolkit = require('../../dist/study-toolkit');
const TZ = 'Asia/Ho_Chi_Minh'; process.env.TZ = TZ;
const NOW = new Date(2026, 11, 3, 12).getTime();
const KEY = 'tram-on-tap-v1', LIB = 'tram-on-tap-library-v2', TK = Toolkit.KEY;
const OUTPUT = path.join(PROJECT_ROOT, 'output', 'playwright');
const INJECTION = '<img src=x onerror="window.__mobileInjected=1">';
const READER = 'materials?material=mobile-material';
const OPEN = entry => '[data-mobile-action="open"][data-mobile-entry="' + entry + '"]';
const result = { checks: [], screenshots: [], matrix: [], contrast: [], failures: [] };

function fixture(clean = false) {
  const subject = { id: 'mobile-alpha', name: clean ? 'Kiểm thử phần mềm' : 'Môn học ' + INJECTION + 'Tênkhôngngắt'.repeat(7), description: clean ? 'Học từ nguyên lý, luyện từ những điều đã hiểu.' : 'Nộidungdàikhôngngắt'.repeat(45), examDate: '2026-12-10', chapters: [{ id: 1, title: clean ? 'Nguyên lý kiểm thử' : 'Chương ' + 'Tênchươngkhôngngắt'.repeat(7) }] };
  const other = { id: 'mobile-beta', name: 'Cơ sở dữ liệu', chapters: [{ id: 1, title: 'Mô hình dữ liệu' }] };
  const questions = Array.from({ length: 4 }, (_, i) => ({ id: 'mobile-q' + i, subjectId: subject.id, chapter: 1, question: 'Câu hỏi ' + (i + 1) + ': Điều gì giúp một buổi học hiệu quả?' + (!clean && i === 0 ? ' ' + INJECTION + 'Câuhỏikhôngngắt'.repeat(18) : ''), options: ['Đọc để hiểu và tự kiểm tra lại' + (!clean && i === 0 ? ' ' + INJECTION + 'Đápánkhôngngắt'.repeat(15) : ''), 'Học liên tục không nghỉ', 'Chỉ ghi nhớ đáp án', 'Bỏ qua phần giải thích'], answer: 0, explanation: 'Đọc một ý, luyện một câu và xem lại lý do sẽ giúp bạn hiểu chắc hơn.', source: 'Thư viện của bạn' }));
  const material = { id: 'mobile-material', subjectId: subject.id, chapter: 1, title: clean ? 'Hiểu kiến thức, rồi thử sức' : 'Bài lý thuyết ' + INJECTION + 'Tiêuđềkhôngngắt'.repeat(8), content: '# Từ nguyên lý đến thực hành\n\nĐọc chậm một ý chính, rồi tự giải thích bằng lời của mình.\n\n## Ghi nhớ chủ động\n\nDừng lại để đặt câu hỏi: điều này có ý nghĩa gì?\n\n' + (!clean ? INJECTION + '\n\n' + 'Chuỗidàikhôngngắt'.repeat(70) + '\n\n````\n' + 'code-line-'.repeat(80) + '\n````\n\n' : '') + '## Sau khi đọc\n\n- Luyện câu hỏi trong chương.\n- Xem lại các ý chưa chắc.\n', tags: ['Nguyên lý'], createdAt: NOW - 86400000, updatedAt: NOW - 3600000 };
  const library = { version: 2, subjects: [subject, other], questions: [...questions, { ...questions[1], id: 'mobile-foreign', subjectId: other.id }], exams: [{ id: 'mobile-exam', subjectId: subject.id, name: 'Một lượt thử sức', durationMinutes: 15, chapterCounts: [{ chapterId: 1, count: 4 }], seed: 20261203 }], materials: [material] };
  Library.validate(library);
  const active = Engine.makeAttempt(questions, { seed: 808, mode: 'exam', chapterCounts: [{ chapterId: 1, count: 4 }], durationMinutes: 15, now: NOW - 60000, subjectId: subject.id, subjectName: subject.name, chapters: subject.chapters, examId: 'mobile-exam', label: 'Một lượt thử sức' });
  active.questions.sort((a, b) => a.id.localeCompare(b.id));
  active.answers[active.questions[0].id] = 0;
  return { library, state: { subjectId: subject.id, active, history: [], learning: Learning.empty(), reviewId: null, todaySettings: {} } };
}

async function main() {
  for (const name of ['study-mobile.js', 'study-mobile.css']) await fs.access(path.join(PROJECT_ROOT, 'dist', name));
  await fs.mkdir(OUTPUT, { recursive: true });
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'tram-mobile-'));
  const dataDir = path.join(temporary, 'server-data'); await fs.mkdir(dataDir);
  const server = createServer({ dataDir, staticDir: path.join(PROJECT_ROOT, 'dist') });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  let browser;
  console.log('Mobile browser QA isolated server data: ' + temporary);
  const modes = (process.env.MOBILE_MODES || 'file,server').split(',');
  const sections = (process.env.MOBILE_SECTIONS || 'interaction,exam,dock,matrix,offline,dark,screenshots').split(',');
  try {
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
    for (const mode of modes) {
      const context = await browser.newContext({ timezoneId: TZ, viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
      try {
        const base = mode === 'file' ? pathToFileURL(path.join(PROJECT_ROOT, 'dist/index.html')).href : 'http://127.0.0.1:' + server.address().port;
        await context.addInitScript(now => { const ActualDate = Date; globalThis.Date = class extends ActualDate { constructor(...args) { super(...(args.length ? args : [now])); } static now() { return now; } }; }, NOW);
        const page = await context.newPage(), errors = [], foreignRequests = [];
        page.setDefaultTimeout(5000);
        page.on('pageerror', error => errors.push(error.message));
        page.on('request', request => {
          const optionalFont = /^(https:\/\/fonts\.googleapis\.com\/|https:\/\/fonts\.gstatic\.com\/)/.test(request.url()) && ['stylesheet', 'font'].includes(request.resourceType());
          if (!optionalFont && !/^(file:|data:|blob:|http:\/\/127\.0\.0\.1:)/.test(request.url())) foreignRequests.push(request.url());
        });
        await page.goto(base); await page.locator('main h1').waitFor();
        async function seed({ clean = false, active = true, attemptMode = 'exam', route = 'home', theme = 'light', reading = 'normal', timers = 0 } = {}) {
          const f = fixture(clean), toolkit = Toolkit.empty(NOW);
          if (attemptMode === 'practice') {
            const subject = f.library.subjects[0];
            f.state.active = Engine.makeAttempt(f.library.questions, { seed: 809, mode: 'practice', chapter: 1, now: NOW, subjectId: subject.id, subjectName: subject.name, chapters: subject.chapters, label: 'Luyện nguyên lý kiểm thử' });
            assert(Engine.isValidAttempt(f.state.active), 'Practice contrast fixture validates');
          }
          if (!active) f.state.active = null;
          toolkit.preferences.theme = theme; toolkit.preferences.reading = reading;
          for (const kind of ['focus', 'pomodoro'].slice(0, timers)) { toolkit.timers[kind].running = true; toolkit.timers[kind].endsAt = NOW + 15 * 60000; toolkit.timers[kind].remainingMs = 15 * 60000; }
          Toolkit.normalize(toolkit);
          await context.setOffline(false);
          await page.evaluate(async ({ f, toolkit, mode, KEY, LIB, TK }) => {
            localStorage.clear(); sessionStorage.clear();
            localStorage.setItem(KEY, JSON.stringify(f.state)); localStorage.setItem(LIB, JSON.stringify(f.library)); localStorage.setItem(TK, JSON.stringify(toolkit)); localStorage.setItem('tram-on-tap-w07-applied', '1');
            if (mode === 'server') {
              const current = await (await fetch('/api/library')).json();
              const response = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library: f.library, expectedRevision: current.revision }) });
              if (!response.ok) throw Error('Isolated seed failed: ' + response.status);
            }
          }, { f, toolkit, mode, KEY, LIB, TK });
          await page.goto(base + '#' + route); await page.reload(); await ready(); return f;
        }
        async function ready() { await page.locator('main h1').waitFor(); await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))); }
        async function go(route) { await page.goto(base + '#' + route); await ready(); }
        async function shot(name) { const target = path.join(OUTPUT, 'mobile-' + mode + '-' + name + '.png'); await page.screenshot({ path: target, fullPage: false }); result.screenshots.push(target); console.log('SCREENSHOT ' + target); return target; }
        async function check(name, run) {
          try { await run(); result.checks.push({ mode, name, status: 'pass' }); console.log('PASS ' + mode + ' ' + name); }
          catch (error) { const screenshot = await shot('failure-' + name.replace(/[^a-z0-9]+/gi, '-').slice(0, 90)).catch(() => null); const item = { mode, name, message: error.message, screenshot }; result.failures.push(item); result.checks.push({ ...item, status: 'fail' }); console.error('FAIL ' + mode + ' ' + name + ': ' + error.message); }
        }
        const state = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEY);
        const unlocked = () => page.evaluate(() => ![document.body, document.documentElement].some(el => ['hidden', 'clip'].includes(getComputedStyle(el).overflowY) || getComputedStyle(el).position === 'fixed'));
        async function focusIs(selector) {
          try { await page.waitForFunction(selector => document.activeElement === document.querySelector(selector), selector); }
          catch (_) { throw Error('Expected focus ' + selector + ' at ' + new URL(page.url()).hash + '; active ' + await page.evaluate(() => JSON.stringify({ tag: document.activeElement.tagName, id: document.activeElement.id, class: document.activeElement.className }))); }
        }
        async function open(entry = 'header') { await page.locator(OPEN(entry)).click(); await page.locator('#mobile-menu[open]').waitFor(); }
        async function closed() { await page.locator('#mobile-menu[open]').waitFor({ state: 'hidden' }); assert(await unlocked(), 'Closing restores page scroll'); }
        async function layout(label, menu = false) {
          const measured = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth, height: innerHeight, h1s: document.querySelectorAll('main h1').length }));
          const overflow = measured.document > measured.viewport + 1 || measured.body > measured.viewport + 1;
          if (overflow) measured.offenders = await page.locator('#app *').evaluateAll(nodes => nodes.map(node => { const r = node.getBoundingClientRect(); return { tag: node.tagName, id: node.id, class: String(node.className).slice(0, 100), left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) }; }).filter(node => node.width && (node.right > innerWidth + 1 || node.left < -1)).slice(0, 18));
          result.matrix.push({ mode, label, ...measured });
          assert(!overflow, label + ' horizontal overflow ' + JSON.stringify(measured));
          assert.equal(measured.h1s, 1, label + ' has one main h1');
          assert.deepEqual(await page.locator('[id]').evaluateAll(nodes => { const seen = new Set(); return nodes.map(n => n.id).filter(id => seen.has(id) || !seen.add(id)); }), [], label + ' unique IDs');
          if (measured.viewport < 1050) {
            assert.equal(await page.locator('.sidebar').isVisible(), false, label + ' desktop sidebar hidden');
            assert(await page.locator('.mobile-header').isVisible(), label + ' mobile header visible');
            const picker = await page.locator('#subject-select').evaluate(el => ({ height: el.getBoundingClientRect().height, font: parseFloat(getComputedStyle(el).fontSize) }));
            assert(picker.height >= 44 && picker.font >= 16, label + ' subject picker requires 44px/16px ' + JSON.stringify(picker));
            if (menu) {
              const clipped = await page.locator('.mobile-menu-heading').evaluate(el => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, right: r.right }; });
              assert(clipped.top >= -1 && clipped.bottom <= measured.height && clipped.right <= measured.viewport + 1, label + ' menu heading reachable ' + JSON.stringify(clipped));
              const short = await page.locator('.mobile-menu-link,.mobile-menu-close').evaluateAll(nodes => nodes.map(el => ({ text: el.textContent, height: el.getBoundingClientRect().height })).filter(el => el.height < 44));
              assert.deepEqual(short, [], label + ' menu touch targets >=44px');
            } else if (new URL(page.url()).hash !== '#exam') {
              assert(await page.locator('.mobile-tabs').isVisible(), label + ' tabs visible');
              const short = await page.locator('.mobile-tabs>a,.mobile-tabs>button').evaluateAll(nodes => nodes.map(el => ({ text: el.textContent, height: el.getBoundingClientRect().height, width: el.getBoundingClientRect().width })).filter(el => el.height < 44 || el.width < 44));
              assert.deepEqual(short, [], label + ' bottom navigation touch targets >=44px');
            }
          } else {
            assert(await page.locator('.sidebar').isVisible(), label + ' sidebar visible');
            assert.equal(await page.locator('.mobile-header').isVisible(), false, label + ' mobile header hidden');
            assert.equal(await page.locator('.mobile-tabs').isVisible(), false, label + ' mobile tabs hidden');
          }
          assert.equal(await page.evaluate(() => window.__mobileInjected || 0), 0, 'Fixture markup cannot execute');
        }

        if (sections.includes('interaction')) {
          await check('menu entries, Escape, backdrop, focus return and Tab trap', async () => {
            await seed({ active: false }); await page.setViewportSize({ width: 375, height: 812 });
            for (const entry of ['header', 'tabs']) {
              await open(entry);
              assert(await page.locator('#mobile-menu').evaluate(el => el.contains(document.activeElement)), 'Opening places focus in menu');
              assert.equal(await page.locator(OPEN(entry)).getAttribute('aria-expanded'), 'true');
              assert.equal(await unlocked(), false, 'Open dialog locks background scroll');
              for (const key of ['Tab', 'Shift+Tab']) for (let i = 0; i < 26; i++) {
                await page.keyboard.press(key);
                const active = await page.locator('#mobile-menu').evaluate(el => ({ inside: el.contains(document.activeElement), body: document.activeElement === document.body, browserFocused: document.hasFocus(), modal: el.matches(':modal') }));
                // Native dialogs may traverse browser chrome. No background app element may receive focus.
                assert(active.inside || (active.body && !active.browserFocused && active.modal), key + ' cannot focus background app content: ' + JSON.stringify(active));
                if (!active.inside) { await page.keyboard.press(key); assert(await page.locator('#mobile-menu').evaluate(el => el.contains(document.activeElement)), 'Next ' + key + ' returns from browser chrome to native modal'); }
              }
              assert(await page.locator('#subject-select').evaluate(el => { el.focus(); return document.activeElement !== el; }), 'Native modal makes background subject control inert');
              await page.keyboard.press('Escape'); await closed(); await focusIs(OPEN(entry));
            }
            await open();
            const point = await page.locator('.mobile-menu-panel').evaluate(el => { const r = el.getBoundingClientRect(); for (const [x, y] of [[2, 2], [innerWidth - 2, 2], [2, innerHeight - 2]]) if (x < r.left || x > r.right || y < r.top || y > r.bottom) return { x, y }; return null; });
            assert(point, 'At least one visible backdrop click target exists'); await page.mouse.click(point.x, point.y); await closed(); await focusIs(OPEN('header'));
          });
          await check('all canonical menu routes, same hash focus and history back', async () => {
            await seed({ active: false });
            const routes = await page.locator('.sidebar nav a').evaluateAll(nodes => nodes.map(a => a.getAttribute('href')));
            assert.deepEqual(await page.locator('.mobile-menu-link').evaluateAll(nodes => nodes.map(a => a.getAttribute('href'))), routes, 'Full mobile menu mirrors canonical routes');
            assert.deepEqual(await page.locator('.mobile-tabs>a').evaluateAll(nodes => nodes.map(a => a.getAttribute('href'))), ['#home', '#today', '#roadmap', '#materials']);
            for (const href of routes) { await open(); await page.locator('.mobile-menu-link[href="' + href + '"]').click(); await ready(); await closed(); assert.equal(new URL(page.url()).hash, href); await focusIs(href === '#library-search' ? '#library-search-query' : 'main h1'); }
            await go('home'); await open('tabs'); await page.locator('.mobile-menu-link[href="#home"]').click(); await closed(); await focusIs('main h1');
            await page.locator('.mobile-tabs>a[href="#roadmap"]').click(); await ready(); await page.goBack(); await ready(); assert.equal(new URL(page.url()).hash, '#home'); await focusIs('main h1');
          });
          await check('resize and rerender menu cleanup', async () => {
            await seed({ active: false }); await open('tabs'); await page.setViewportSize({ width: 1050, height: 812 }); await closed(); await focusIs('main h1');
            await page.setViewportSize({ width: 375, height: 812 }); await open();
            // Simulate a legitimate out-of-band model refresh while the page is inert.
            await page.locator('#subject-select').evaluate(el => { el.value = 'mobile-beta'; el.dispatchEvent(new Event('change', { bubbles: true })); });
            await page.waitForFunction(() => document.querySelector('#subject-select')?.value === 'mobile-beta' && !document.querySelector('#mobile-menu')?.open); await closed();
            await open(); await page.locator('[data-mobile-action=close]').click(); await closed(); await focusIs(OPEN('header'));
          });
        }
        if (sections.includes('exam')) await check('exam sheet collapse, retention, jump and durable answers', async () => {
          const f = await seed({ route: 'exam' }); await page.setViewportSize({ width: 375, height: 812 });
          assert.equal(await page.locator('#app').getAttribute('data-mobile-exam'), 'true'); assert.equal(await page.locator('.mobile-tabs').getAttribute('hidden'), '');
          assert.equal(await page.locator('#answer-sheet-panel').isVisible(), false); assert.equal(await page.locator('[data-mobile-action=sheet]').getAttribute('aria-expanded'), 'false');
          const first = f.state.active.questions[0].id;
          await page.locator('.answer:has(input[value="1"])').click(); assert.equal((await state()).active.answers[first], 1);
          await page.locator('[data-mobile-action=sheet]').click(); assert(await page.locator('#answer-sheet-panel').isVisible());
          await page.locator('[data-action=jump][data-index="2"]').click(); await ready(); assert.equal((await state()).active.current, 2); assert(await page.locator('#answer-sheet-panel').isVisible(), 'Expansion survives question rerender');
          await page.locator('.answer:has(input[value="2"])').click(); const third = (await state()).active.questions[2].id;
          await page.locator('[data-mobile-action=sheet]').click(); await page.locator('[data-action=prev]').click(); await ready(); assert.equal(await page.locator('#answer-sheet-panel').isVisible(), false, 'Collapsed state survives question rerender');
          await page.reload(); await ready(); assert.equal((await state()).active.answers[first], 1); assert.equal((await state()).active.answers[third], 2); assert.equal((await state()).active.current, 1);
          await page.setViewportSize({ width: 1050, height: 812 }); assert(await page.locator('#answer-sheet-panel').isVisible(), 'Desktop sheet is always visible');
          assert.equal(await page.locator('[data-mobile-action=sheet]').isVisible(), false); assert.equal(await page.locator('.mobile-tabs').isVisible(), false);
        });
        if (sections.includes('exam')) await check('jump brings the new question into view above the answer controls', async () => {
          await seed({ clean: true, route: 'exam', theme: 'dark', reading: 'large' });
          for (const width of [320, 920, 1280]) {
            await page.setViewportSize({ width, height: 510 });
            const toggle = page.locator('[data-mobile-action=sheet]');
            if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') === 'false') await toggle.click();
            await page.evaluate(() => scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' }));
            const target = width === 920 ? 1 : 2;
            await page.locator('[data-action=jump][data-index="' + target + '"]').click();
            await ready(); await focusIs('#question-title');
            const bounds = await page.locator('#question-title').evaluate(title => {
              const rect = title.getBoundingClientRect(), controls = document.querySelector('.question-controls').getBoundingClientRect();
              return { top: rect.top, bottom: rect.bottom, limit: Math.min(innerHeight, controls.top) };
            });
            assert(bounds.top >= 0 && bounds.bottom <= bounds.limit, width + ' visible question in reduced motion: ' + JSON.stringify(bounds));
            assert.equal((await state()).active.current, target);
          }
        });
        if (sections.includes('files')) await check('asynchronous file-management route preserves main heading focus', async () => {
          await seed({ active: false }); await page.setViewportSize({ width: 375, height: 812 });
          await open(); await page.locator('.mobile-menu-link[href="#manage-files"]').click(); await ready(); await closed();
          if (mode === 'server') await page.waitForFunction(() => !document.querySelector('[data-manage-action="refresh-files"]')?.disabled);
          await focusIs('main h1');
          // Focus must remain on the replacement heading after any pending files API result.
          await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 250)));
          await focusIs('main h1'); assert.equal(new URL(page.url()).hash, '#manage-files');
        });
        if (sections.includes('history')) await check('same-hash mobile link and browser Back focus the main heading', async () => {
          await seed({ active: false }); await page.setViewportSize({ width: 375, height: 812 });
          await open('tabs'); await page.locator('.mobile-menu-link[href="#home"]').click(); await closed(); await focusIs('main h1');
          await page.locator('.mobile-tabs>a[href="#roadmap"]').click(); await ready(); await focusIs('main h1');
          await page.goBack(); await ready(); assert.equal(new URL(page.url()).hash, '#home'); await focusIs('main h1');
        });
        if (sections.includes('dark')) await check('dark exam/practice answer, counter and explanation contrast', async () => {
          await page.setViewportSize({ width: 375, height: 812 });
          async function contrast(label, selectors) {
            const metrics = await page.evaluate(selectors => {
              const canvas = document.createElement('canvas'); canvas.width = canvas.height = 1;
              const ctx = canvas.getContext('2d', { willReadFrequently: true });
              const rgba = css => { ctx.clearRect(0, 0, 1, 1); ctx.fillStyle = css; ctx.fillRect(0, 0, 1, 1); return Array.from(ctx.getImageData(0, 0, 1, 1).data); };
              const composite = (top, bottom) => top.slice(0, 3).map((v, i) => v * (top[3] / 255) + bottom[i] * (1 - top[3] / 255));
              const luminance = rgb => rgb.map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
              return selectors.map(selector => {
                const el = document.querySelector(selector); if (!el) throw Error('Contrast target missing: ' + selector);
                let background = [255, 255, 255];
                const ancestors = []; for (let node = el; node; node = node.parentElement) ancestors.unshift(node);
                for (const node of ancestors) background = composite(rgba(getComputedStyle(node).backgroundColor), background);
                const style = getComputedStyle(el), foreground = composite(rgba(style.color), background), a = luminance(foreground), b = luminance(background);
                return { selector, foreground: foreground.map(Math.round), background: background.map(Math.round), ratio: Math.round(((Math.max(a, b) + .05) / (Math.min(a, b) + .05)) * 100) / 100, font: style.fontSize };
              });
            }, selectors);
            result.contrast.push({ mode, label, metrics }); console.log('CONTRAST ' + mode + ' ' + label + ' ' + JSON.stringify(metrics));
            for (const value of metrics) assert(value.ratio >= 4.5, label + ' readable text requires 4.5:1 ' + JSON.stringify(value));
          }
          await seed({ clean: true, theme: 'dark', reading: 'large', route: 'exam' });
          await page.locator('.answer:has(input[value="1"])').click();
          await contrast('exam selected/counter', ['.answer.selected .answer-text', '.question-counter', '.question-counter span']);
          await page.evaluate(() => scrollTo(0, 0)); await shot('exam-375-dark-large');
          for (const [name, answer] of [['correct', '0'], ['incorrect', '1']]) {
            await seed({ clean: true, attemptMode: 'practice', theme: 'dark', reading: 'large', route: 'exam' });
            await page.locator('.answer:has(input[value="' + answer + '"])').click(); await page.locator('.explanation').waitFor();
            await contrast('practice ' + name, ['.answer.' + name + ' .answer-text', '.answer.' + name + ' .answer-status', '.explanation strong', '.explanation p', '.explanation small']);
            await page.locator('.explanation').scrollIntoViewIfNeeded(); await shot('practice-' + name + '-375-dark-large');
          }
        });
        if (sections.includes('exam')) await check('Today sheet, saved answers, pause/resume and no premature learning write', async () => {
          await page.setViewportSize({ width: 375, height: 812 }); await seed({ active: false, route: 'today' });
          const before = await state();
          await page.locator('#today-start').click(); await page.locator('#question-title').waitFor(); await ready();
          assert.equal((await state()).active.mode, 'today'); assert.equal(await page.locator('.mobile-tabs').getAttribute('hidden'), '');
          assert.equal(await page.locator('#answer-sheet-panel').isVisible(), false);
          await page.locator('[data-mobile-action=sheet]').click(); assert(await page.locator('#answer-sheet-panel').isVisible());
          await page.locator('.answer:has(input[value="1"])').click(); assert(await page.locator('#answer-sheet-panel').isVisible(), 'Today answer rerender retains expansion');
          const first = (await state()).active.questions[0].id;
          await page.locator('[data-action=next]').click(); await ready(); assert.equal((await state()).active.current, 1); assert(await page.locator('#answer-sheet-panel').isVisible());
          await page.reload(); await ready(); assert.equal((await state()).active.answers[first], 1); assert.equal((await state()).active.current, 1);
          await page.locator('[data-mobile-action=sheet]').click();
          await page.locator('#answer-sheet-panel [data-action=today-pause]').click(); await page.locator('.today-paused').waitFor();
          assert.equal((await state()).active.today.paused, true);
          await page.locator('.today-paused [data-action=today-resume]').click(); await page.locator('#question-title').waitFor();
          const after = await state(); assert.equal(after.active.today.paused, false); assert.equal(after.active.answers[first], 1); assert.equal(after.active.current, 1);
          assert.deepEqual(after.learning, before.learning, 'Unfinished Today never updates durable learning'); assert.deepEqual(after.history, before.history, 'Unfinished Today never enters history');
          await layout('today-running-375');
        });
        if (sections.includes('dock')) for (const timers of [0, 1, 2]) await check(timers + ' timers clear bottom navigation and remain clickable', async () => {
          await seed({ timers }); await page.setViewportSize({ width: 320, height: 740 });
          const dock = page.locator('.study-focus-dock'); assert.equal(await dock.isVisible(), timers > 0);
          if (!timers) return;
          const boxes = await page.evaluate(() => { const d = document.querySelector('.study-focus-dock').getBoundingClientRect(), t = document.querySelector('.mobile-tabs').getBoundingClientRect(); return { dock: { top: d.top, bottom: d.bottom, left: d.left, right: d.right }, tabs: { top: t.top, bottom: t.bottom }, height: innerHeight }; });
          assert(boxes.dock.bottom <= boxes.tabs.top + 1 && boxes.dock.top >= 0 && boxes.dock.left >= 0 && boxes.dock.right <= 320, 'Dock above tabs and inside viewport ' + JSON.stringify(boxes));
          for (const kind of ['focus', 'pomodoro'].slice(0, timers)) {
            const row = page.locator('.study-focus-dock [data-dock-kind=' + kind + ']');
            for (const selector of ['a', 'button']) assert(await row.locator(selector).evaluate(el => { const r = el.getBoundingClientRect(), target = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return el === target || el.contains(target); }), 'Timer ' + kind + ' ' + selector + ' is hit-test reachable');
          }
          await page.locator('.study-focus-dock [data-dock-kind=focus] button').click(); assert.equal((await page.evaluate(key => JSON.parse(localStorage.getItem(key)), TK)).timers.focus.running, false);
          if (timers === 2) await page.locator('.study-focus-dock [data-dock-kind=pomodoro] button').click();
          assert.equal(await dock.isVisible(), false); await layout('dock-' + timers);
        });
        if (sections.includes('matrix')) for (const [theme, reading] of [['light', 'normal'], ['dark', 'large']]) {
          await seed({ theme, reading });
          for (const width of [320, 375, 414, 768, 1024, 1280, 1440]) {
            await page.setViewportSize({ width, height: 900 });
            for (const [name, route] of [['home', 'home'], ['exam', 'exam'], ['reader', READER]]) await check(theme + '/' + reading + ' width ' + width + ' ' + name, async () => { await go(route); await layout(theme + '-' + width + '-' + name); });
            if (width < 1050) await check(theme + '/' + reading + ' width ' + width + ' menu', async () => {
              await go('home'); await open();
              try { await layout(theme + '-' + width + '-menu', true); }
              finally { await page.keyboard.press('Escape'); await closed(); }
            });
          }
          await check(theme + '/' + reading + ' landscape 812x375 home/menu/exam/reader', async () => {
            await page.setViewportSize({ width: 812, height: 375 });
            for (const route of ['home', 'exam', READER]) { await go(route); await layout(theme + '-landscape-' + route); }
            await go('home'); await open(); await layout(theme + '-landscape-menu', true);
            await page.locator('.mobile-menu-link[href="#settings"]').click(); await ready(); await closed();
          });
        }
        if (sections.includes('offline')) await check('offline navigation, escaped hostile content and no script errors', async () => {
          await seed(); await context.setOffline(true);
          if (mode === 'file') { await page.reload(); await ready(); }
          for (const route of ['home', READER, 'exam']) { await go(route); assert.equal(await page.evaluate(() => window.__mobileInjected || 0), 0); }
          await context.setOffline(false); assert.deepEqual([...new Set(foreignRequests)], [], 'App resources remain local apart from optional baseline font CSS/font files'); assert.deepEqual(errors, [], 'No uncaught JavaScript errors');
        });
        if (sections.includes('screenshots')) await check('clean mobile and desktop screenshots', async () => {
          await page.setViewportSize({ width: 375, height: 812 }); await seed({ clean: true });
          await page.evaluate(() => document.fonts.ready); await page.locator('#toast.visible').waitFor({ state: 'hidden' }); await shot('home-375-light');
          await open(); await shot('menu-375-light'); await page.keyboard.press('Escape'); await closed();
          await go('exam'); await shot('exam-375-light'); await go(READER); await shot('reader-375-light');
          await seed({ clean: true, theme: 'dark', reading: 'large', route: 'exam' }); await shot('exam-375-dark-large');
          await page.setViewportSize({ width: 1440, height: 1000 }); await seed({ clean: true }); await shot('desktop-home-1440-light');
          await go('exam'); await shot('desktop-exam-1440-light'); await go(READER); await shot('desktop-reader-1440-light');
        });
      } finally { await context.close(); }
    }
  } finally {
    if (browser) await browser.close(); await new Promise(resolve => server.close(resolve));
    const suffix = process.env.MOBILE_SECTIONS ? '-' + sections.join('-') : '';
    const report = path.join(OUTPUT, 'mobile-browser-report' + suffix + '.json'); await fs.writeFile(report, JSON.stringify(result, null, 2) + '\n');
    console.log('REPORT ' + report); console.log('SUMMARY ' + result.checks.filter(c => c.status === 'pass').length + ' passed / ' + result.failures.length + ' failed; ' + result.matrix.length + ' layout samples');
  }
  if (result.failures.length) process.exitCode = 1;
}
main().catch(error => { console.error(error); process.exitCode = 1; });
