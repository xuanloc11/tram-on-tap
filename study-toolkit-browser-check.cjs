const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('./browser-runtime.cjs');

(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(pathToFileURL(path.resolve('dist/index.html')).href + '#toolkit');
    await page.locator('.toolkit-page').waitFor();
    assert.equal(await page.locator('.tk-number').count(), 20);
    for (const width of [320, 390, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 844 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Toolkit overflows at ${width}px`);
    }
    await page.locator('[data-tk="random"]').click();
    assert.equal(await page.locator('.tk-question').count(), 1);
    await page.locator('#tk-note textarea').fill('Ghi nhớ câu hỏi biên');
    await page.locator('#tk-note button[type="submit"]').click();
    assert.equal(await page.locator('.tk-notes li').count(), 1);
    await page.locator('#tk-preferences select[name="theme"]').selectOption('dark');
    await page.getByRole('button', { name: 'Lưu tùy chọn', exact: true }).click();
    assert.equal(await page.locator('html').getAttribute('data-toolkit-theme'), 'dark');
    await page.locator('[data-tk="timer-start"][data-kind="focus"]').click();
    assert.equal(await page.locator('#tk-focus-clock').innerText(), '25:00');
    assert.deepEqual(errors, []);
    console.log('PASS toolkit browser: 20 cards, mobile overflow matrix, random, notes, theme and focus timer.');
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
