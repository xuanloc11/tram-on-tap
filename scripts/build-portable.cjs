'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const ROOT_FOLDER = 'Tram-on-tap';
const defaultOutput = version => 'dist/downloads/tram-on-tap-' + version + '-portable.zip';
const DEFAULT_OUTPUT = defaultOutput(require('../package.json').version);
const LEGAL_FILES = ['LICENSE','THIRD_PARTY_NOTICES.md','licenses/BeVietnamPro-OFL.txt'];
const ASSET_EXTENSIONS = new Set(['.html','.css','.js','.mjs','.svg','.png','.jpg','.jpeg','.gif','.webp','.avif','.ico','.woff','.woff2','.ttf','.otf']);
const PRIVATE_SEGMENTS = new Set(['downloads','data','output','node_modules','credentials','secrets']);
const crcTable = Uint32Array.from({length:256}, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ value >>> 1 : value >>> 1;
  return value >>> 0;
});
function crc32(bytes) {
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 255] ^ crc >>> 8;
  return (crc ^ 0xffffffff) >>> 0;
}
const sha256 = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const compareNames = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b));
function safeRelative(value) {
  if (!value || value.includes('\\') || value.startsWith('/') || /[\x00-\x1f\x7f<>:"|?*]/.test(value)) throw new Error('Đường dẫn tài nguyên không an toàn: ' + value);
  for (const part of value.split('/')) {
    if (!part || part.startsWith('.') || /[. ]$/.test(part) || PRIVATE_SEGMENTS.has(part.toLowerCase()) || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)) throw new Error('Không đóng gói đường dẫn riêng tư hoặc không an toàn: ' + value);
  }
  return value;
}
function assertNoSymlinks(target) {
  const absolute = path.resolve(target), parsed = path.parse(absolute);
  let current = parsed.root;
  for (const part of absolute.slice(parsed.root.length).split(path.sep).filter(Boolean)) {
    current = path.join(current, part);
    let stat;
    try { stat = fs.lstatSync(current); } catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    if (stat.isSymbolicLink()) throw new Error('Không sử dụng liên kết tượng trưng: ' + current);
  }
}
function assetReferences(name, content) {
  const refs = [];
  if (/\.html$/i.test(name)) {
    for (const tag of content.matchAll(/<(?:script|link|img|source|video|audio|iframe)\b[^>]*>/gi)) {
      for (const match of tag[0].matchAll(/\b(?:src|href|poster)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi)) refs.push(match[1] ?? match[2] ?? match[3]);
      for (const match of tag[0].matchAll(/\bsrcset\s*=\s*["']([^"']+)["']/gi)) {
        if (!/^\s*data:/i.test(match[1])) refs.push(...match[1].split(',').map(value => value.trim().split(/\s+/)[0]));
      }
    }
  } else if (/\.css$/i.test(name)) {
    const css = content.replace(/\/\*[\s\S]*?\*\//g, '');
    for (const match of css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)/gi)) refs.push(match[1] ?? match[2] ?? match[3]);
    for (const match of css.matchAll(/@import\s+["']([^"']+)["']/gi)) refs.push(match[1]);
  } else if (/\.m?js$/i.test(name)) {
    for (const match of content.matchAll(/\b(?:import|export)\s+(?:[^;'"\n]+?\s+from\s*)?["']([^"']+)["']|\bimport\s*\(\s*["']([^"']+)["']\s*\)/g)) refs.push(match[1] ?? match[2]);
  }
  return refs;
}
function collectAssets(distDir) {
  assertNoSymlinks(distDir);
  if (!fs.statSync(distDir).isDirectory()) throw new Error('Không tìm thấy thư mục dist.');
  const assets = new Map(), pending = ['index.html'], external = new Set();
  let total = 0;
  while (pending.length) {
    const name = safeRelative(pending.pop());
    if (assets.has(name)) continue;
    if (!ASSET_EXTENSIONS.has(path.posix.extname(name).toLowerCase())) throw new Error('Tệp không thuộc tài nguyên ứng dụng tĩnh: ' + name);
    const absolute = path.join(distDir, ...name.split('/'));
    assertNoSymlinks(absolute);
    const stat = fs.lstatSync(absolute);
    if (!stat.isFile()) throw new Error('Tài nguyên cần là tệp thường: ' + name);
    total += stat.size;
    if (total > 128 * 1024 * 1024) throw new Error('Tài nguyên tĩnh vượt giới hạn 128 MB của bộ đóng gói.');
    const bytes = fs.readFileSync(absolute);
    assets.set(name, bytes);
    if (!/\.(?:html|css|m?js)$/i.test(name)) continue;
    for (let ref of assetReferences(name, bytes.toString('utf8'))) {
      ref = ref.trim().replace(/&amp;/gi, '&');
      if (!ref || ref.startsWith('#') || /^data:/i.test(ref)) continue;
      if (/^(?:https?:)?\/\//i.test(ref)) { external.add(ref); continue; }
      if (/^[a-z][a-z0-9+.-]*:/i.test(ref) || ref.startsWith('/') || ref.includes('\\')) throw new Error('Tài nguyên cần đường dẫn tương đối để mở ngoại tuyến: ' + ref);
      if (/%(?:2f|5c)/i.test(ref.split(/[?#]/)[0])) throw new Error('Đường dẫn tài nguyên không được mã hóa dấu phân cách: ' + ref);
      let decoded;
      try { decoded = decodeURIComponent(ref.split(/[?#]/)[0]); } catch { throw new Error('Đường dẫn tài nguyên mã hóa không hợp lệ: ' + ref); }
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(name), decoded));
      if (resolved === '..' || resolved.startsWith('../')) throw new Error('Tài nguyên nằm ngoài dist: ' + ref);
      pending.push(safeRelative(resolved));
    }
  }
  return {assets, externalResources:[...external].sort(compareNames)};
}
function zip(entries) {
  const local = [], central = [];
  let offset = 0;
  if (entries.length > 65535) throw new Error('Có quá nhiều tệp cho định dạng ZIP chuẩn.');
  const seen = new Set();
  for (const entry of entries) {
    if (seen.has(entry.name)) throw new Error('Trùng tên tệp trong ZIP: ' + entry.name);
    seen.add(entry.name);
    const name = Buffer.from(entry.name, 'utf8'), bytes = entry.bytes, compressed = zlib.deflateRawSync(bytes, {level:9}), crc = crc32(bytes);
    if (name.length > 65535 || bytes.length > 0xffffffff || compressed.length > 0xffffffff) throw new Error('Tệp quá lớn cho định dạng ZIP chuẩn.');
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50,0); header.writeUInt16LE(20,4); header.writeUInt16LE(0x800,6); header.writeUInt16LE(8,8);
    header.writeUInt16LE(0,10); header.writeUInt16LE(0x21,12); header.writeUInt32LE(crc,14);
    header.writeUInt32LE(compressed.length,18); header.writeUInt32LE(bytes.length,22); header.writeUInt16LE(name.length,26);
    const directory = Buffer.alloc(46);
    directory.writeUInt32LE(0x02014b50,0); directory.writeUInt16LE(0x314,4); directory.writeUInt16LE(20,6); directory.writeUInt16LE(0x800,8); directory.writeUInt16LE(8,10);
    directory.writeUInt16LE(0,12); directory.writeUInt16LE(0x21,14); directory.writeUInt32LE(crc,16);
    directory.writeUInt32LE(compressed.length,20); directory.writeUInt32LE(bytes.length,24); directory.writeUInt16LE(name.length,28);
    directory.writeUInt32LE((0o100644 << 16) >>> 0,38); directory.writeUInt32LE(offset,42);
    local.push(header,name,compressed); central.push(directory,name);
    offset += header.length + name.length + compressed.length;
    if (offset > 0xffffffff) throw new Error('Gói vượt giới hạn ZIP chuẩn.');
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22);
  if (directory.length > 0xffffffff) throw new Error('Mục lục vượt giới hạn ZIP chuẩn.');
  end.writeUInt32LE(0x06054b50,0); end.writeUInt16LE(entries.length,8); end.writeUInt16LE(entries.length,10);
  end.writeUInt32LE(directory.length,12); end.writeUInt32LE(offset,16);
  return Buffer.concat([...local,directory,end]);
}
function instructions(version) {
  return `TRẠM ÔN TẬP — BẢN MỞ TRỰC TIẾP ${version}

1. MỞ ỨNG DỤNG
Giải nén toàn bộ thư mục Tram-on-tap trước khi dùng; không mở từ bên trong ZIP.
Windows: mở Mo-Tram-On-Tap.cmd. Hoặc mở app/index.html bằng Chrome, Edge hay
trình duyệt hiện đại. macOS/Linux: mở app/index.html. Không cần cài Node.js.
Ứng dụng có nội dung mẫu để thử; bạn có thể thêm môn, chương, câu hỏi và lý thuyết.
Các chức năng học chính dùng được khi không có mạng. Phông Google Fonts là
tùy chọn; khi ngoại tuyến ứng dụng dùng phông sẵn có trên máy.

2. DỮ LIỆU NẰM Ở ĐÂU?
Đây là ứng dụng tĩnh. Dữ liệu học của bạn nằm trong bộ nhớ của trình duyệt,
không được ghi vào các tệp trong ZIP hoặc app/. Không có tài khoản, tự đồng bộ
hay bản sao trực tuyến tự động. ZIP này không chứa dữ liệu riêng của người học.
Dữ liệu file:// phụ thuộc trình duyệt, hồ sơ người dùng và đường dẫn giải nén.
Đổi thư mục, đổi trình duyệt, đổi máy, chế độ riêng tư hoặc xóa dữ liệu trình
duyệt có thể khiến dữ liệu cũ không còn truy cập được. Nếu trình duyệt chặn bộ
nhớ, hãy giữ trang mở và sao lưu; đừng giả định nội dung đã được lưu an toàn.

3. SAO LƯU TRƯỚC KHI CHUYỂN MÁY HAY NÂNG CẤP
Trong “Sao lưu & khôi phục”, tải riêng các phần sau:
- Thư viện JSON: môn, chương, câu hỏi, đề thi và bài lý thuyết đã bấm lưu.
- Tiến độ JSON: lịch sử bài đã nộp, tiến độ từng câu, mục tiêu và dấu nhớ.
- JSON bộ công cụ: ghi chú, bộ sưu tập, mục tiêu tuần, tùy chọn và hẹn giờ.
Đây là các bản sao RIÊNG; xuất thư viện không tự gộp tiến độ hoặc bộ công cụ.
Bản nháp lý thuyết chưa lưu không nằm trong bản xuất thư viện. Hãy lưu bài,
tải bản nháp khi có nút tải hoặc sao chép nội dung trước khi chuyển nơi dùng.
Bài đang làm dở và dữ liệu bản nháp không được bảo đảm mang sang bằng các bản
JSON này. Hãy hoàn thành bài và lưu nội dung cần giữ trước khi chuyển.
Tại nơi mới: nhập thư viện trước, sau đó khôi phục tiến độ và bộ công cụ.
Đọc xác nhận thay thế dữ liệu và giữ nguyên các tệp sao lưu cũ để đối chiếu.
Kiểm tra lại môn, câu hỏi, lý thuyết và kết quả trước khi xóa bản đang dùng.

4. GIỚI HẠN CỦA BẢN NÀY
Trang tải lên/quản lý tệp PDF, Word, ảnh… cần máy chủ local tùy chọn. Máy chủ,
Node.js, start-local.cmd và tệp đã tải lên KHÔNG kèm trong gói tĩnh này.
Soạn và lưu bài lý thuyết bằng văn bản vẫn dùng được ở bản mở trực tiếp.
Nếu dùng thêm một bản máy chủ riêng, thư mục tệp tải lên phải được sao lưu
riêng; tệp đó không tự nằm trong bản JSON thư viện hoặc ZIP này.
Liên kết tải gói mới trong Cài đặt có thể chỉ hoạt động trên website phát hành.
Khi đang dùng bản ngoại tuyến, hãy quay lại website phát hành để tải bản mới.

5. KIỂM TRA PHIÊN BẢN
VERSION.txt chứa đúng phiên bản ứng dụng. SHA256SUMS.txt ghi SHA-256 từng
tệp trong gói, trừ chính SHA256SUMS.txt, dùng để kiểm tra toàn vẹn, không phải
chữ ký xác thực nhà phát hành.
Giữ một bản sao lưu dữ liệu của bạn ở nơi an toàn trước mọi lần cập nhật.

6. GIẤY PHÉP VÀ NỘI DUNG CỦA BẠN
Mã nguồn ứng dụng được cấp phép MIT: bạn có thể dùng, sửa đổi và phân phối
lại, kể cả thương mại, khi giữ thông báo bản quyền và giấy phép theo LICENSE.
Đọc LICENSE và THIRD_PARTY_NOTICES.md ở thư mục chính của gói. Phông
Be Vietnam Pro có giấy phép OFL riêng tại licenses/BeVietnamPro-OFL.txt.
Bạn giữ quyền đối với nội dung tự thêm mà bạn sở hữu; giấy phép ứng dụng
không chuyển quyền sở hữu hay tự cấp phép lại nội dung đó.
`;
}
function buildPortable({rootDir = path.resolve(__dirname, '..'), outputPath} = {}) {
  rootDir = path.resolve(rootDir);
  const packageFile = path.join(rootDir,'package.json');
  assertNoSymlinks(packageFile);
  const version = JSON.parse(fs.readFileSync(packageFile,'utf8')).version;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) throw new Error('package.version không hợp lệ.');
  const {assets,externalResources} = collectAssets(path.join(rootDir,'dist'));
  const files = [...assets.keys()].sort(compareNames);
  const entries = files.map(name => ({name:ROOT_FOLDER+'/app/'+name,bytes:assets.get(name)}));
  const launcher = '@echo off\r\nsetlocal DisableDelayedExpansion\r\nif not exist "%~dp0app\\index.html" (\r\n  echo Khong tim thay app\\index.html. Hay giai nen toan bo goi truoc khi mo.\r\n  pause\r\n  exit /b 1\r\n)\r\nstart "" "%~dp0app\\index.html"\r\n';
  entries.push(
    {name:ROOT_FOLDER+'/Mo-Tram-On-Tap.cmd',bytes:Buffer.from(launcher,'ascii')},
    {name:ROOT_FOLDER+'/HUONG-DAN.txt',bytes:Buffer.from(instructions(version),'utf8')},
    {name:ROOT_FOLDER+'/VERSION.txt',bytes:Buffer.from(version+'\n','utf8')}
  );
  for (const name of LEGAL_FILES) {
    const filename = path.join(rootDir,...name.split('/'));
    assertNoSymlinks(filename);
    if (!fs.lstatSync(filename).isFile()) throw new Error('Tệp giấy phép cần là tệp thường: ' + name);
    const bytes = fs.readFileSync(filename);
    if (!bytes.length) throw new Error('Tệp giấy phép không được để trống: ' + name);
    entries.push({name:ROOT_FOLDER+'/'+name,bytes});
  }
  entries.sort((a,b)=>compareNames(a.name,b.name));
  const manifest = entries.map(entry=>sha256(entry.bytes)+'  '+entry.name.slice(ROOT_FOLDER.length+1)+'\n').join('');
  entries.push({name:ROOT_FOLDER+'/SHA256SUMS.txt',bytes:Buffer.from(manifest,'utf8')});
  entries.sort((a,b)=>compareNames(a.name,b.name));
  const bytes = zip(entries);
  outputPath = path.resolve(rootDir,outputPath || defaultOutput(version));
  if (path.extname(outputPath).toLowerCase() !== '.zip') throw new Error('Tệp đầu ra phải có phần mở rộng .zip.');
  assertNoSymlinks(outputPath);
  fs.mkdirSync(path.dirname(outputPath),{recursive:true});
  const temporary = outputPath+'.tmp-'+process.pid+'-'+crypto.randomBytes(6).toString('hex');
  try { fs.writeFileSync(temporary,bytes,{flag:'wx'}); fs.renameSync(temporary,outputPath); }
  finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  return {outputPath,version,appFiles:files.length,entries:entries.length,bytes:bytes.length,sha256:sha256(bytes),files,externalResources};
}
module.exports = {buildPortable,collectAssets,assetReferences,crc32,ROOT_FOLDER,DEFAULT_OUTPUT};
if (require.main === module) {
  try {
    if (process.argv.length > 3) throw new Error('Cách dùng: node scripts/build-portable.cjs [duong-dan.zip]');
    console.log(JSON.stringify(buildPortable({outputPath:process.argv[2]}),null,2));
  } catch (error) { console.error('Không tạo được gói portable: '+error.message); process.exitCode = 1; }
}
