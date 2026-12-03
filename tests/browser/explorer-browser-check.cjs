const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs');
(async () => {
 const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
 try {
  const page = await browser.newPage(); const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  const url=pathToFileURL(path.resolve(PROJECT_ROOT, 'dist/index.html')).href;
  await page.goto(url+'#explorer'); await page.locator('#explorer-form').waitFor();
  assert.equal(await page.locator('.review-card').count(),25);
  const first=await page.locator('.review-card h3').first().innerText();
  await page.locator('[data-action="explorer-page"][data-page="2"]').click();
  assert.notEqual(await page.locator('.review-card h3').first().innerText(),first);
  await page.locator('[name="query"]').fill(first); await page.locator('#explorer-form button[type="submit"]').click();
  assert.equal(await page.locator('.review-card').count(),1);
  await page.locator('details summary').click(); assert(await page.locator('details').evaluate(el=>el.open));
  const id=await page.locator('[data-action="bookmark-toggle"]').getAttribute('data-id');
  await page.locator('[data-action="bookmark-toggle"]').click();
  assert.equal(await page.locator('[data-action="bookmark-toggle"]').getAttribute('aria-pressed'),'true');
  await page.goto(url+'#bookmarks'); await page.locator('.bookmark-card').waitFor();
  await page.reload(); assert.equal(await page.locator('.bookmark-card').count(),1);
  for(const width of [320,390,768,1440]) {await page.setViewportSize({width,height:1000}); assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'bookmarks overflow '+width);}
  const download=page.waitForEvent('download'); await page.locator('[data-action="bookmarks-export"]').click();
  const file=await download; const exported=await file.path(); assert(exported);
  await page.locator('[data-action="bookmark-toggle"]').click(); assert.equal(await page.locator('.bookmark-card').count(),0);
  await page.locator('#bookmarks-import').setInputFiles(exported); await page.locator('.bookmark-card').waitFor();
  assert.equal(await page.locator('[data-action="bookmark-toggle"]').getAttribute('data-id'),id);
  await page.locator('#bookmarks-import').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from('{}')});
  assert.equal(await page.locator('.bookmark-card').count(),1,'Invalid import preserves bookmarks');
  await page.goto(url+'#explorer'); await page.locator('[name="query"]').fill('');
  await page.locator('[name="chapter"]').selectOption('1'); await page.locator('#explorer-form button[type="submit"]').click();
  for(const text of await page.locator('.review-meta>span').allTextContents()) assert.equal(text,'CHƯƠNG 1');
  for(const width of [320,390,768,1440]) {await page.setViewportSize({width,height:1000}); assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'explorer overflow '+width);}
  await page.goto(url+'#chapters'); await page.locator('[data-action="practice"]').first().click(); await page.locator('#question-title').waitFor();
  assert.equal(await page.locator('.question-top [data-action="bookmark-toggle"]').count(),1);
  await page.locator('.question-top [data-action="bookmark-toggle"]').click();
  await page.setViewportSize({width:320,height:1000}); assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'exam bookmark overflow');
  await page.goto(url+'#home'); await page.locator('[data-action="goal-edit"]').click();
  await page.locator('#goal-form [name="questions"]').fill('24'); await page.locator('#goal-form [name="minutes"]').fill('35'); await page.locator('#goal-form button[type="submit"]').click();
  await page.reload(); assert((await page.locator('.study-goal-card').innerText()).includes('/ 24')); assert((await page.locator('.study-goal-card').innerText()).includes('/ 35'));
  assert.deepEqual(errors,[]); console.log('PASS explorer/bookmarks: search, chapter filter, pagination, reveal, save/remove/reload, export/import validation, 320px layout, exam bookmark, daily goals persistence.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
