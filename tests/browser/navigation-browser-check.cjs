const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs');
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    const page = await browser.newPage();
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
    console.log('PASS navigation: keyboard skip link, main focus, unique heading and current-page indicators across study routes.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
