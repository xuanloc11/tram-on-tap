const path = require('node:path');
const { createRequire } = require('node:module');
const PROJECT_ROOT = require('./project-root.cjs');
const requireFromRoot = createRequire(path.join(PROJECT_ROOT, 'package.json'));
function loadPlaywright() {
  const candidates = [process.env.PLAYWRIGHT_MODULE, 'playwright', path.join(process.env.USERPROFILE || '', '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright')].filter(Boolean);
  for (const candidate of candidates) {
    try { return requireFromRoot(candidate); } catch (error) { if (error.code !== 'MODULE_NOT_FOUND') throw error; }
  }
  throw new Error('Playwright not found. Install playwright or set PLAYWRIGHT_MODULE to its module path.');
}
module.exports = loadPlaywright();
