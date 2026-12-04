const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs');
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true, reducedMotion: 'no-preference' });
    const page = await context.newPage();
    await page.goto(pathToFileURL(path.resolve(PROJECT_ROOT, 'dist/index.html')).href);
    await page.locator('h1').waitFor();
    await page.keyboard.press('Tab');
    assert(await page.locator('.skip').evaluate(el => el === document.activeElement), 'Skip link is first keyboard stop');
    await page.keyboard.press('Enter');
    assert(await page.locator('#main').evaluate(el => el === document.activeElement), 'Skip link focuses main');
    for (const route of ['chapters','progress','history','sources','exams','home']) {
      await page.locator(`.sidebar nav a[href="#${route}"]`).click();
      await page.waitForURL('**#'+route);
      assert.equal(await page.locator('h1').count(), 1);
      assert(await page.locator('h1').evaluate(el => el === document.activeElement), route+' navigation focuses heading');
      assert.equal(await page.locator(`.sidebar nav a[href="#${route}"][aria-current="page"]`).count(), 1);
    }
    await page.locator('.sidebar nav a[href="#chapters"]').click();
    await page.waitForURL('**#chapters');
    await page.locator('.sidebar nav a[href="#history"]').click();
    await page.waitForURL('**#history');
    await page.goBack();
    await page.waitForURL('**#chapters');
    assert.equal(await page.locator('.sidebar nav a[aria-current="page"]').getAttribute('href'), '#chapters', 'Back restores the active route');
    assert(await page.locator('main h1').evaluate(el => el === document.activeElement), 'Back restores route heading focus');
    await page.goForward();
    await page.waitForURL('**#history');
    assert.equal(await page.locator('.sidebar nav a[aria-current="page"]').getAttribute('href'), '#history', 'Forward restores the active route');
    async function startRouteScroll() {
      await page.evaluate(() => {
        document.querySelector('#navigation-scroll-fixture')?.remove();
        const fixture = document.createElement('div');
        fixture.id = 'navigation-scroll-fixture';
        fixture.setAttribute('aria-hidden', 'true');
        fixture.style.cssText = 'height:3200px;pointer-events:none';
        document.body.append(fixture);
        const previousBehavior = document.documentElement.style.scrollBehavior;
        document.documentElement.style.scrollBehavior = 'auto';
        window.scrollTo(0, document.documentElement.scrollHeight);
        document.documentElement.style.scrollBehavior = previousBehavior;
      });
      await page.waitForFunction(() => window.scrollY > 1000, null, { timeout: 5000 });
      const start = await page.evaluate(() => window.scrollY);
      await page.evaluate(() => {
        window.__routeScrollSamples = [];
        window.__routeScrollRequests = [];
        window.__routeScrollRecorder = () => window.__routeScrollSamples.push(window.scrollY);
        const nativeScrollTo = window.scrollTo.bind(window);
        window.scrollTo = (...args) => {
          const options = args.length === 1 && args[0] && typeof args[0] === 'object' ? args[0] : { top: args[1] };
          window.__routeScrollRequests.push({ from: window.scrollY, top: options.top, behavior: options.behavior || 'auto' });
          return nativeScrollTo(...args);
        };
        window.addEventListener('scroll', window.__routeScrollRecorder, { passive: true });
      });
      return start;
    }
    async function finishRouteScroll(start) {
      await page.waitForFunction(() => window.scrollY <= 1, null, { timeout: 5000 });
      const result = await page.evaluate(() => {
        window.removeEventListener('scroll', window.__routeScrollRecorder);
        return { samples: window.__routeScrollSamples, requests: window.__routeScrollRequests, y: window.scrollY };
      });
      assert(result.y <= 1, 'New route settles at the top');
      assert(result.requests.some(request => request.behavior === 'smooth' && request.from > 0 && request.top === 0), 'Route asks the browser to scroll smoothly from the previous position: ' + JSON.stringify(result.requests));
      assert(result.samples.every(y => y >= 0), 'Observed scroll positions stay in the document');
      assert(start > 1000, 'The route transition starts from a lower page position');
    }
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto(pathToFileURL(path.resolve(PROJECT_ROOT, 'dist/index.html')).href + '#home');
    await page.locator('main h1').waitFor();
    const desktopStart = await startRouteScroll();
    await page.locator('.sidebar nav a[href="#manage-questions"]').click();
    await page.waitForURL('**#manage-questions');
    await page.locator('main h1').waitFor();
    await finishRouteScroll(desktopStart);

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(pathToFileURL(path.resolve(PROJECT_ROOT, 'dist/index.html')).href + '#home');
    await page.locator('main h1').waitFor();
    const mobileStart = await startRouteScroll();
    await page.locator('.mobile-tabs [data-mobile-action="open"]').click();
    await page.locator('#mobile-menu[open]').waitFor();
    await page.locator('.mobile-menu-body').evaluate(el => { el.scrollTop = 0; });
    await page.locator('#mobile-menu a[href="#home"]').tap();
    await page.waitForFunction(() => !document.querySelector('#mobile-menu')?.open);
    assert.equal(page.url().split('#')[1], 'home', 'Selecting the current route keeps the hash unchanged');
    assert(await page.locator('main h1').evaluate(el => el === document.activeElement), 'Selecting the current route closes the menu and returns focus to the page heading');
    assert(Math.abs(await page.evaluate(() => window.scrollY) - mobileStart) <= 1, 'Selecting the current route preserves the page scroll position');
    assert.equal(await page.evaluate(() => window.__routeScrollRequests.length), 0, 'Selecting the current route does not trigger route scrolling');
    await page.locator('.mobile-tabs [data-mobile-action="open"]').click();
    await page.locator('#mobile-menu[open]').waitFor();
    await page.locator('.mobile-menu-body').evaluate(el => { el.scrollTop = el.scrollHeight; });
    assert(await page.locator('.mobile-menu-body').evaluate(el => el.scrollTop > 0), 'Exercise a submenu near the bottom of the mobile menu');
    assert.equal(await page.evaluate(() => window.scrollY), mobileStart, 'Scrolling the submenu must not move the locked page underneath');
    await page.locator('#mobile-menu a[href="#manage-questions"]').tap();
    await page.waitForURL('**#manage-questions');
    await page.locator('main h1').waitFor();
    await finishRouteScroll(mobileStart);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(pathToFileURL(path.resolve(PROJECT_ROOT, 'dist/index.html')).href + '#home');
    await page.locator('main h1').waitFor();
    const reducedStart = await startRouteScroll();
    await page.locator('.mobile-tabs a[href="#materials"]').click();
    await page.waitForURL('**#materials');
    await page.locator('main h1').waitFor();
    await page.waitForFunction(() => window.scrollY <= 1);
    const reducedScroll = await page.evaluate(() => window.scrollY);
    const reducedTrace = await page.evaluate(() => ({ samples: window.__routeScrollSamples, requests: window.__routeScrollRequests }));
    assert(reducedStart > 1000 && reducedScroll <= 1, 'Reduced-motion route navigation still exposes the new heading at the top');
    assert(reducedTrace.requests.some(request => request.behavior === 'auto' && request.from > 0 && request.top === 0), 'Reduced-motion route navigation avoids smooth scrolling: ' + JSON.stringify(reducedTrace));
    console.log('PASS navigation: keyboard skip link, route focus/history, smooth desktop/mobile submenu scrolling and reduced-motion fallback.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
