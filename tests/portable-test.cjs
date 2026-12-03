'use strict';
const PROJECT_ROOT = require('./helpers/project-root.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {spawnSync} = require('node:child_process');
const {pathToFileURL} = require('node:url');
const {buildPortable,crc32} = require('../scripts/build-portable.cjs');

const temporary = fs.mkdtempSync(path.join(os.tmpdir(),'tram-portable-test-'));
function python() {
  for (const [command,prefix] of [['python',[]],['py',['-3']],['python3',[]]]) {
    const check = spawnSync(command,[...prefix,'-c','import zipfile, hashlib, json; print("ready")'],{encoding:'utf8',timeout:10000,windowsHide:true});
    if (!check.error && check.status === 0 && check.stdout.trim() === 'ready') return {command,prefix};
  }
  throw new Error('portable-test cần Python 3 stdlib để kiểm tra ZIP độc lập.');
}
const PYTHON_ZIP_CHECK = String.raw`
import hashlib, json, pathlib, stat, sys, zipfile
args = json.load(sys.stdin)
prefix = 'Tram-on-tap/'
with zipfile.ZipFile(args['archive']) as archive:
    names = archive.namelist()
    assert len(names) == len(set(names)), 'Duplicate entries'
    assert names == sorted(names, key=lambda name: name.encode('utf-8')), 'Unstable entry order'
    expected = {prefix + 'app/' + name for name in args['files']}
    legal_files = ['LICENSE','THIRD_PARTY_NOTICES.md','licenses/BeVietnamPro-OFL.txt']
    expected.update(prefix + name for name in ['Mo-Tram-On-Tap.cmd','HUONG-DAN.txt','VERSION.txt','SHA256SUMS.txt',*legal_files])
    assert set(names) == expected, 'Archive contains unexpected or missing files'
    for info in archive.infolist():
        p = pathlib.PurePosixPath(info.filename)
        assert not p.is_absolute() and '..' not in p.parts and '\\' not in info.filename, 'Unsafe ZIP path'
        assert info.filename.startswith(prefix), 'Wrong archive root'
        assert all(not part.startswith('.') for part in p.parts), 'Hidden/private path'
        assert not any(part.lower() in ['downloads','data','output','node_modules','credentials','secrets'] for part in p.parts), 'Private or recursive path'
        assert not info.filename.lower().endswith(('.zip','.map','.env','.json','.cjs')), 'Non-public asset in archive'
        assert info.compress_type == zipfile.ZIP_DEFLATED and info.flag_bits & 0x800, 'Expected UTF-8 deflated ZIP'
        assert info.date_time == (1980,1,1,0,0,0) and not info.extra, 'Non-deterministic metadata'
        assert stat.S_IFMT(info.external_attr >> 16) == stat.S_IFREG, 'Non-regular file in ZIP'
    assert archive.testzip() is None, 'CRC failure'
    assert archive.read(prefix+'VERSION.txt') == (args['version']+'\n').encode(), 'Wrong exact package version'
    manifest = archive.read(prefix+'SHA256SUMS.txt').decode('utf-8').splitlines()
    payload_names = {name.removeprefix(prefix) for name in names if name != prefix+'SHA256SUMS.txt'}
    assert len(manifest) == len(payload_names)
    declared = {}
    for line in manifest:
        digest, name = line.split('  ',1)
        assert name in payload_names and name not in declared
        actual = archive.read(prefix+name)
        assert hashlib.sha256(actual).hexdigest() == digest, 'Manifest mismatch: '+name
        if name.startswith('app/'):
            source = pathlib.Path(args['source']) / 'dist' / name.removeprefix('app/')
            assert actual == source.read_bytes(), 'App file changed: '+name
        declared[name] = digest
    assert list(declared) == sorted(declared, key=lambda name: name.encode('utf-8')), 'Unstable manifest order'
    assert set(declared) == payload_names
    for name in legal_files:
        actual = archive.read(prefix+name)
        assert actual and actual == (pathlib.Path(args['source']) / name).read_bytes(), 'Legal file changed: '+name
    guide = archive.read(prefix+'HUONG-DAN.txt').decode('utf-8')
    for phrase in ['Không cần cài Node.js','Thư viện JSON','Tiến độ JSON','JSON bộ công cụ','Bản nháp','file://','KHÔNG kèm']:
        assert phrase in guide, 'Missing honest usage guidance: '+phrase
    for phrase in ['trừ chính SHA256SUMS.txt','MIT','LICENSE','THIRD_PARTY_NOTICES.md','licenses/BeVietnamPro-OFL.txt','Bạn giữ quyền']:
        assert phrase in guide, 'Missing license or integrity guidance: '+phrase
    launcher = archive.read(prefix+'Mo-Tram-On-Tap.cmd').decode('ascii')
    assert 'setlocal DisableDelayedExpansion\r\n' in launcher
    assert 'start "" "%~dp0app\\index.html"\r\n' in launcher, 'Unsafe Windows launcher target'
    archive.extractall(args['extract'])
    for name in names:
        assert (pathlib.Path(args['extract']) / name).read_bytes() == archive.read(name), 'Extraction changed bytes'
print(json.dumps({'entries':len(names),'appFiles':len(args['files']),'independentZipCheck':'PASS'}))
`;
function independentCheck(result,rootDir,extract) {
  const {command,prefix} = python();
  const checked = spawnSync(command,[...prefix,'-c',PYTHON_ZIP_CHECK],{
    input:JSON.stringify({archive:result.outputPath,source:rootDir,files:result.files,version:result.version,extract}),
    encoding:'utf8',timeout:30000,maxBuffer:1024*1024,windowsHide:true,
    env:{...process.env,PYTHONIOENCODING:'utf-8'}
  });
  assert.equal(checked.status,0,checked.stderr || checked.stdout || String(checked.error));
  return JSON.parse(checked.stdout);
}
function fixture() {
  const rootDir = path.join(temporary,'fixture');
  const files = {
    'package.json':JSON.stringify({version:'1.2.3-test+portable'}),
    'LICENSE':'Fixture MIT license\n',
    'THIRD_PARTY_NOTICES.md':'# Fixture third-party notices\n',
    'licenses/BeVietnamPro-OFL.txt':'Fixture font OFL license\n',
    'dist/index.html':'<!doctype html><link rel="stylesheet" href="assets/base.css"><script defer src="app.js"></script><a download href="downloads/old.zip">Download</a>',
    'dist/app.js':'globalThis.fixture = "public application";\n',
    'dist/assets/base.css':'@import "second.css"; body{background-image:url("mark.svg")}\n',
    'dist/assets/second.css':'body{font-family: sans-serif}\n',
    'dist/assets/mark.svg':'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>',
    'dist/downloads/old.zip':'never recursively ship archives',
    'dist/learner-export.json':'private learner fixture',
    'dist/credentials.js':'unreferenced private fixture',
    'data/learner.json':'private learner fixture',
    'output/debug.txt':'debug fixture',
    '.git/config':'fixture only',
    'server.cjs':'server source must not ship',
    'README.md':'project source must not ship'
  };
  for (const [name,body] of Object.entries(files)) { const target=path.join(rootDir,name);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,body); }
  return rootDir;
}
function builderChecks() {
  assert.equal(crc32(Buffer.from('123456789')),0xcbf43926,'CRC-32 matches the independent standard test vector');
  const rootDir=fixture(), result=buildPortable({rootDir});
  assert.equal(result.outputPath,path.join(rootDir,'dist/downloads/tram-on-tap-1.2.3-test+portable-portable.zip'),'Default filename includes the exact fixture package version, including prerelease/build metadata');
  assert.deepEqual(result.files,['app.js','assets/base.css','assets/mark.svg','assets/second.css','index.html']);
  const first=fs.readFileSync(result.outputPath);
  fs.utimesSync(path.join(rootDir,'dist/app.js'),new Date(1000),new Date(2000));
  fs.utimesSync(path.join(rootDir,'LICENSE'),new Date(3000),new Date(4000));
  const again=buildPortable({rootDir,outputPath:path.join(temporary,'fixture-again.zip')});
  assert.deepEqual(fs.readFileSync(again.outputPath),first,'Identical source bytes produce identical ZIP independent of file timestamps and output path');
  assert.equal(again.sha256,result.sha256);
  independentCheck(result,rootDir,path.join(temporary,'fixture-extracted'));
  for (const name of ['LICENSE','THIRD_PARTY_NOTICES.md','licenses/BeVietnamPro-OFL.txt']) {
    const filename=path.join(rootDir,...name.split('/')), original=fs.readFileSync(filename);
    fs.unlinkSync(filename);
    assert.throws(()=>buildPortable({rootDir}),/ENOENT/,'Missing legal files must fail: '+name);
    assert.deepEqual(fs.readFileSync(result.outputPath),first,'Missing legal files preserve the previous download');
    fs.mkdirSync(filename);
    assert.throws(()=>buildPortable({rootDir}),/tệp thường/,'Directories cannot stand in for legal files: '+name);
    assert.deepEqual(fs.readFileSync(result.outputPath),first,'Non-regular legal files preserve the previous download');
    fs.rmdirSync(filename);
    fs.writeFileSync(filename,'');
    assert.throws(()=>buildPortable({rootDir}),/để trống/,'Empty legal files must fail: '+name);
    assert.deepEqual(fs.readFileSync(result.outputPath),first,'Empty legal files preserve the previous download');
    fs.writeFileSync(filename,original);
  }
  const legalDirectory=path.join(rootDir,'licenses'), savedLegalDirectory=path.join(rootDir,'licenses-original');
  fs.renameSync(legalDirectory,savedLegalDirectory);
  fs.symlinkSync(savedLegalDirectory,legalDirectory,process.platform==='win32'?'junction':'dir');
  assert.throws(()=>buildPortable({rootDir}),/liên kết tượng trưng/,'Legal files cannot be read through symlinks/junctions');
  assert.deepEqual(fs.readFileSync(result.outputPath),first,'Linked legal files preserve the previous download');
  fs.unlinkSync(legalDirectory);fs.renameSync(savedLegalDirectory,legalDirectory);
  const index=path.join(rootDir,'dist/index.html'), original=fs.readFileSync(index,'utf8');
  for (const ref of ['missing.js','../data/learner.json','%2e%2e/outside.js','%2fapp.js','assets%5cbase.css','/app.js','downloads/old.zip','data/learner.js','.env']) {
    fs.writeFileSync(index,'<script src="'+ref+'"></script>');
    assert.throws(()=>buildPortable({rootDir}),'Unsafe, missing or private references must fail: '+ref);
    assert.deepEqual(fs.readFileSync(result.outputPath),first,'A failed build preserves the previous download');
  }
  fs.writeFileSync(index,original);
  assert.throws(()=>buildPortable({rootDir,outputPath:'not-a-zip.txt'}),/\.zip/);
  const outside=path.join(temporary,'outside');fs.mkdirSync(outside);fs.writeFileSync(path.join(outside,'app.js'),'must not follow this link');
  const link=path.join(rootDir,'dist/linked');
  fs.symlinkSync(outside,link,process.platform==='win32'?'junction':'dir');
  fs.writeFileSync(index,'<script src="linked/app.js"></script>');
  assert.throws(()=>buildPortable({rootDir}),/liên kết tượng trưng/,'Directory symlinks/junctions are never followed');
  assert.deepEqual(fs.readFileSync(result.outputPath),first);
  fs.writeFileSync(index,original);
  fs.writeFileSync(path.join(rootDir,'package.json'),JSON.stringify({version:'2.0.0'}));
  const upgraded=buildPortable({rootDir});
  assert.equal(path.basename(upgraded.outputPath),'tram-on-tap-2.0.0-portable.zip','A later version automatically gets a different filename');
  assert.deepEqual(fs.readFileSync(result.outputPath),first,'Building a new version preserves the previously named archive');
  const cli=spawnSync(process.execPath,[path.join(PROJECT_ROOT,'scripts','build-portable.cjs'),path.join(temporary,'cli.zip')],{encoding:'utf8',timeout:30000,windowsHide:true});
  assert.equal(cli.status,0,cli.stderr);
  const cliResult=JSON.parse(cli.stdout);assert.equal(cliResult.outputPath,path.join(temporary,'cli.zip'));
  assert.equal(cliResult.version,JSON.parse(fs.readFileSync(path.join(PROJECT_ROOT,'package.json'),'utf8')).version);
  const actual=buildPortable();
  const check=independentCheck(actual,PROJECT_ROOT,path.join(temporary,'app-extracted'));
  console.log('PASS portable ZIP:',JSON.stringify(check));
  return {actual,entry:path.join(temporary,'app-extracted','Tram-on-tap','app','index.html')};
}
async function offlineSmoke(entry) {
  const {chromium} = require('./helpers/browser-runtime.cjs');
  const candidates=[process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE,process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe','C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',chromium.executablePath()].filter(Boolean);
  const executablePath=candidates.find(candidate=>fs.existsSync(candidate));
  if (!executablePath) throw new Error('Không tìm thấy Chromium/Chrome/Edge cho portable offline smoke.');
  const browser=await chromium.launch({headless:true,executablePath});
  try {
    const context=await browser.newContext({offline:true,viewport:{width:1280,height:900}});
    const page=await context.newPage(), errors=[], failedFiles=[];
    page.setDefaultTimeout(10000);
    page.on('pageerror',error=>errors.push(error.message));
    page.on('requestfailed',request=>{if(request.url().startsWith('file:'))failedFiles.push(request.url());});
    await page.goto(pathToFileURL(entry).href+'#materials?new=1');
    await page.locator('#material-title').fill('Bài lý thuyết portable');
    await page.locator('#material-content').fill('# Đọc ngoại tuyến\n\nNội dung **được giữ** sau khi tải lại.');
    await page.locator('#material-save').click();
    await page.locator('#material-prose h2').waitFor();
    assert.equal(await page.locator('#material-prose h2').textContent(),'Đọc ngoại tuyến');
    await page.reload();await page.locator('#material-prose').waitFor();
    assert.match(await page.locator('#material-prose').textContent(),/được giữ/);
    await page.goto(pathToFileURL(entry).href+'#chapters?tool=flash');
    await page.locator('[data-tk="flash-start"]').click();await page.locator('[data-tk="flash-flip"]').click();
    assert(await page.locator('#tk-flash .tk-feedback').isVisible(),'Offline flash card uses the packaged question bank and engine');
    assert.deepEqual(errors,[],'Extracted application has no runtime error offline');
    assert.deepEqual(failedFiles,[],'Every requested local static asset exists after extraction');
    await context.close();
    console.log('PASS portable offline browser: extracted file://, theory save/reload, local question bank and flash answer.');
  } finally { await browser.close(); }
}
(async()=>{
  try {
    const {actual,entry}=builderChecks();await offlineSmoke(entry);
    console.log('PORTABLE_ARTIFACT '+JSON.stringify({outputPath:actual.outputPath,version:actual.version,bytes:actual.bytes,sha256:actual.sha256,appFiles:actual.appFiles}));
  } finally {
    const resolved=path.resolve(temporary),parent=path.resolve(os.tmpdir());
    assert.equal(path.dirname(resolved),parent,'Cleanup stays in the test-created temporary directory');
    assert(path.basename(resolved).startsWith('tram-portable-test-'));
    fs.rmSync(resolved,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
