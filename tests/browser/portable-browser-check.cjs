const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs');
const { createServer } = require('../../server.cjs');
const { version } = require('../../package.json');
const archiveName = 'tram-on-tap-' + version + '-portable.zip';
const archiveHref = '/downloads/' + archiveName;

async function main() {
  const output = path.resolve(PROJECT_ROOT, 'output');
  await fs.mkdir(output, { recursive: true });
  const temporary = await fs.mkdtemp(path.join(output, 'portable-browser-'));
  const archive = path.resolve(PROJECT_ROOT, 'dist/downloads', archiveName);
  const extracted = path.join(temporary, 'extracted');
  const zipBytes = await fs.readFile(archive);
  execFileSync('python', ['-c', 'import sys,zipfile; zipfile.ZipFile(sys.argv[1]).extractall(sys.argv[2])', archive, extracted]);
  const server = createServer({ dataDir: path.join(temporary, 'server-data'), staticDir: path.resolve(PROJECT_ROOT, 'dist') });
  let browser, listening = false;
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    listening = true;
    browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
    const errors = [], context = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
    const page = await context.newPage(); page.on('pageerror', error => errors.push(error.message));
    await page.goto('http://127.0.0.1:' + server.address().port + '/#settings');
    const download = page.locator('.study-download a[download]'); await download.waitFor();
    assert.equal(await page.locator('main h1').innerText(), 'Cài đặt');
    assert.equal(await page.locator('main #tk-preferences').count(), 1, 'Existing settings remain integrated');
    assert.equal(new URL(await download.getAttribute('href'), page.url()).pathname, archiveHref, 'Settings links to the versioned archive on disk');
    assert.equal(await download.getAttribute('download'), archiveName, 'Settings uses the versioned download filename');
    if (!process.env.PORTABLE_SKIP_DOWNLOAD) {
      const address = 'http://127.0.0.1:' + server.address().port;
      const head = await page.request.head(address + archiveHref);
      assert.equal(head.status(), 200); assert.equal(head.headers()['content-type'], 'application/zip');
      assert.equal(Number(head.headers()['content-length']), zipBytes.length);
      assert.equal((await head.body()).length, 0);
      assert.equal((await page.request.get(address + '/downloads/not-a-release.zip')).status(), 404);
      const [receipt] = await Promise.all([page.waitForEvent('download'), download.click()]);
      assert.equal(receipt.suggestedFilename(), archiveName);
      assert.deepEqual(await fs.readFile(await receipt.path()), zipBytes, 'HTTP download is the verified package');
      console.log('PASS portable HTTP download: exact ZIP bytes, filename, MIME and HEAD.');
    }
    for (const width of [320, 375, 414, 768, 1024, 1280, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'Download settings overflow at ' + width);
      const box = await download.boundingBox();
      const minHeight = await download.evaluate(node => Number.parseFloat(getComputedStyle(node).minHeight));
      assert(box && minHeight >= 44 && box.height >= 43.5 && box.width <= width, JSON.stringify({ width, box, minHeight }));
    }
    await context.close();

    const offline = await browser.newContext({ offline: true, viewport: { width: 1280, height: 1000 } });
    const local = await offline.newPage(); local.on('pageerror', error => errors.push(error.message));
    const index = pathToFileURL(path.join(extracted, 'Tram-on-tap', 'app', 'index.html')).href;
    await local.goto(index + '#settings'); await local.locator('main h1').waitFor();
    assert.equal(await local.locator('.study-download a[download]').count(), 0);
    assert.match(await local.locator('.download-status').innerText(), /trực tiếp từ tệp/);
    await local.goto(index + '#materials?new=1'); await local.locator('#material-editor').waitFor();
    await local.locator('#material-title').fill('Bài lý thuyết trong bản tải về');
    await local.locator('#material-content').fill('# Ôn tập ngoại tuyến\n\nNội dung tự thêm sau khi giải nén.\n\n- Kiến thức\n- Thực hành');
    await local.locator('#material-tags').fill('ngoại tuyến');
    await local.locator('#material-save').click();
    await local.locator('#material-prose').waitFor();
    assert.match(await local.locator('#material-prose').innerText(), /Ôn tập ngoại tuyến/);
    const savedHash = new URL(local.url()).hash;
    await local.reload(); await local.locator('#material-prose').waitFor();
    assert.equal(new URL(local.url()).hash, savedHash);
    assert.equal(await local.locator('main h1').innerText(), 'Bài lý thuyết trong bản tải về');
    assert.equal(await local.locator('#material-prose li').count(), 2);
    await fs.mkdir(path.join(output, 'playwright'), { recursive: true });
    await local.screenshot({ path: path.join(output, 'playwright', 'portable-offline-reader-1280.png') });
    await local.goto(index + '#settings'); await local.locator('.download-status').waitFor();
    await local.setViewportSize({ width: 320, height: 1000 });
    assert(await local.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await local.screenshot({ path: path.join(output, 'playwright', 'portable-offline-settings-320.png') });
    assert.deepEqual(errors, []);
    await offline.close();
    console.log('PASS portable browser: settings 320–1440; extracted file app offline; create/read/reload theory; no JS errors.');
  } finally {
    if (browser) await browser.close();
    if (listening) await new Promise(resolve => server.close(resolve));
    const resolved = await fs.realpath(temporary);
    if (path.dirname(resolved).toLowerCase() !== (await fs.realpath(output)).toLowerCase() || !path.basename(resolved).startsWith('portable-browser-')) throw Error('Unexpected test folder');
    await fs.rm(resolved, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
