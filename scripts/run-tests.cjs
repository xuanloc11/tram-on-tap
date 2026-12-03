'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const directory = path.join(root, 'tests', 'unit');
const files = fs.readdirSync(directory, { withFileTypes: true })
  .filter(entry => entry.isFile() && entry.name.endsWith('.cjs'))
  .map(entry => entry.name)
  .sort((a, b) => a === 'test.cjs' ? -1 : b === 'test.cjs' ? 1 : a.localeCompare(b, 'en'));

if (!files.length) throw new Error('Không tìm thấy bộ kiểm thử trong tests/unit.');

for (const file of files) {
  const result = spawnSync(process.execPath, [path.join(directory, file)], {
    cwd: root,
    stdio: 'inherit',
    windowsHide: true
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    console.error('FAIL tests/unit/' + file + (result.signal ? ' (' + result.signal + ')' : ''));
    process.exit(result.status || 1);
  }
}

console.log('PASS ' + files.length + ' bộ kiểm thử Node/API trong tests/unit.');
