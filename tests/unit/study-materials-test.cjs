const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const L = require('../../dist/library');
const M = require('../../dist/study-materials');

const original = {
  version: 2,
  subjects: [
    {id:'alpha', name:'Môn A', chapters:[{id:1, title:'Chương một'}]},
    {id:'beta', name:'Môn B', chapters:[{id:2, title:'Chương hai'}]}
  ],
  questions:[{id:'question-a', subjectId:'alpha', chapter:1, question:'Câu hỏi?', options:['A','B','C','D'], answer:0}],
  exams:[{id:'exam-a', subjectId:'alpha', name:'Đề A', durationMinutes:5, chapterCounts:[{chapterId:1,count:1}], seed:1}]
};
const text = {title:'  Động lực học  ', content:'# Động lực\n\nNội dung **quan trọng**.', chapter:1, tags:[' Ôn tập ', 'Định luật', 'Ôn tập']};
const rawOriginal = JSON.stringify(original), rawInput = JSON.stringify(text);
assert.equal(L.validate(original), true);
assert.equal(Object.hasOwn(original, 'materials'), false, 'Old v2 library remains unchanged after validation');
assert.deepEqual(M.list(original, {subjectId:'alpha'}), []);
assert.equal(M.count(original, 'alpha'), 0);
assert.equal(M.get(original, 'alpha', 'absent'), null);
assert.equal(JSON.stringify(original), rawOriginal, 'Read helpers do not migrate old libraries');

const created = M.save(original, 'alpha', text, undefined, 1000);
const first = created.materials[0];
assert.match(first.id, /^material-[a-zA-Z0-9_-]+$/);
assert.equal(first.title, 'Động lực học');
assert.deepEqual(first.tags, ['Ôn tập','Định luật']);
assert.equal(first.createdAt, 1000);
assert.equal(first.updatedAt, 1000);
assert.equal(JSON.stringify(original), rawOriginal);
assert.equal(JSON.stringify(text), rawInput);
assert.notEqual(created.subjects[0], original.subjects[0], 'Returned library is detached throughout');
assert.equal(L.validate(created), true);
assert.equal(L.validate(JSON.parse(JSON.stringify(created))), true, 'Materials survive library backup round-trip');

const edited = M.save(created, 'alpha', {...text,title:'Đổi tên',content:'Nội dung mới',tags:[]}, first.id, 2000);
assert.equal(edited.materials[0].id, first.id);
assert.equal(edited.materials[0].createdAt, 1000);
assert.equal(edited.materials[0].updatedAt, 2000);
assert.equal(created.materials[0].title, 'Động lực học');
const backwardClock = M.save(edited, 'alpha', {...text,content:'Đồng hồ lùi'}, first.id, 500);
assert.equal(backwardClock.materials[0].updatedAt, 2001, 'Clock rollback strictly advances the edit version');
const equalClock = M.save(edited, 'alpha', {...text,content:'Cùng mili giây'}, first.id, 2000);
assert.equal(equalClock.materials[0].updatedAt,2001,'Two edits in one millisecond still have distinct versions');
const repeatedRollback = M.save(backwardClock,'alpha',text,first.id,1000);
assert.equal(repeatedRollback.materials[0].updatedAt,2002);
assert.equal(edited.materials[0].updatedAt,2000,'Version advancement never mutates its base library');
assert.equal(backwardClock.materials[0].createdAt,1000);
const atDateLimit=L.clone(created);atDateLimit.materials[0].updatedAt=M.MAX_TIMESTAMP;
const atDateLimitSnapshot=JSON.stringify(atDateLimit);
assert.throws(()=>M.save(atDateLimit,'alpha',text,first.id,1000),/giới hạn ngày/);
assert.equal(JSON.stringify(atDateLimit),atDateLimitSnapshot,'Exhausted timestamp rejects without any mutation');
const nearDateLimit=L.clone(created);nearDateLimit.materials[0].updatedAt=M.MAX_TIMESTAMP-1;
assert.equal(M.save(nearDateLimit,'alpha',text,first.id,1000).materials[0].updatedAt,M.MAX_TIMESTAMP);
const unsafeDate=L.clone(created);unsafeDate.materials[0].updatedAt=Number.MAX_SAFE_INTEGER;
const unsafeDateSnapshot=JSON.stringify(unsafeDate);
assert.throws(()=>M.save(unsafeDate,'alpha',text,first.id,1000),/Thời điểm/);
assert.equal(JSON.stringify(unsafeDate),unsafeDateSnapshot,'Safe-integer timestamps outside Date range are rejected atomically');
assert.throws(()=>M.save(created,'beta',text,first.id,2000), /không còn tồn tại/);
assert.throws(()=>M.remove(created,'beta',first.id), /không còn tồn tại/);
assert.equal(M.get(created,'beta',first.id), null);
assert.throws(()=>M.save(created,'missing',text), /Môn học/);
assert.throws(()=>M.save(created,'alpha',{...text,chapter:2}), /chương/);
assert.throws(()=>M.save(created,'alpha',text,'missing'), /không còn tồn tại/);
for(const now of [-1,1.5,Infinity,M.MAX_TIMESTAMP+1,Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER+1,'1000']) assert.throws(()=>M.save(created,'alpha',text,first.id,now), /Thời điểm/);
const scoped = M.save(created,'beta',{title:'Môn khác',content:'Nội dung của B'},undefined,3000);
const removed = M.remove(scoped,'alpha',first.id);
assert.equal(removed.materials.length,1);
assert.equal(removed.materials[0].subjectId,'beta');
assert.equal(scoped.materials.length,2);
assert.throws(()=>M.remove(removed,'alpha',first.id), /không còn tồn tại/, 'Repeated stale deletion fails explicitly');
assert.throws(()=>M.save(removed,'alpha',text,first.id), /không còn tồn tại/, 'Stale edit never silently recreates deleted material');
const got = M.get(created,'alpha',first.id);got.tags.push('Sửa bản đọc');got.title='Mutation';
assert.equal(created.materials[0].title,'Động lực học');
assert.equal(created.materials[0].tags.length,2);
const selected = M.list(created,{subjectId:'alpha'});selected[0].tags.length=0;
assert.equal(created.materials[0].tags.length,2);

const searchLibrary = L.clone(original);
searchLibrary.materials = [
  {...first,id:'material-z',title:'Đường đi',content:'Gia tốc và Định luật',tags:['Cơ học'],updatedAt:2000},
  {...first,id:'material-a',title:'Áp suất',content:'Chất lỏng',tags:['Ôn tập'],updatedAt:3000},
  {...first,id:'material-a2',title:'Ap suat',content:'Nội dung thứ hai',tags:[],chapter:null,updatedAt:3000},
  {...first,id:'material-b',subjectId:'beta',chapter:2,title:'Áp suất môn B',updatedAt:4000}
];
assert.deepEqual(M.list(searchLibrary,{subjectId:'alpha',query:'DUONG dinh'}).map(x=>x.id),['material-z'], 'Search folds Đ and accents across title and content');
assert.deepEqual(M.list(searchLibrary,{subjectId:'alpha',query:'co hoc'}).map(x=>x.id),['material-z'], 'Tags are included in search');
assert.deepEqual(M.list(searchLibrary,{subjectId:'alpha',tag:'on tap'}).map(x=>x.id),['material-a']);
assert.deepEqual(M.list(searchLibrary,{subjectId:'alpha',sort:'title'}).map(x=>x.id),['material-a','material-a2','material-z'], 'Title ties preserve source order');
assert.deepEqual(M.list(searchLibrary,{subjectId:'alpha'}).map(x=>x.id),['material-a','material-a2','material-z'], 'Updated ties preserve source order');
assert.equal(M.list(searchLibrary,{subjectId:'alpha',chapter:1}).length,2);
assert.deepEqual(M.list(searchLibrary,{subjectId:'alpha',chapter:'~none'}).map(x=>x.id),['material-a2']);
assert.equal(M.list(searchLibrary,{subjectId:'alpha',chapter:null}).length,1);
assert.equal(M.count(searchLibrary,'alpha'),3);
assert.deepEqual(M.tags(searchLibrary,'alpha'),['Cơ học','Ôn tập']);
assert.throws(()=>M.list(searchLibrary,{subjectId:'alpha',sort:'invalid'}), /sắp xếp/);
assert.equal(M.fold('ĐƯỜNG ĐI'),'duong di');
assert.equal(M.wordCount('  một\n hai   ba '),3);
assert.equal(M.wordCount(''),0);
assert.equal(M.readingMinutes('từ '.repeat(201)),2);
assert.equal(M.readingMinutes(''),1);
assert.equal(M.excerpt('  a\n b c  ',4),'a b…');
assert.equal(M.excerpt('ngắn'), 'ngắn');

const markdown = M.renderContent('# Động lực\n## Động lực\n# Động lực-2\n#### Chi tiết\n\nĐoạn **đậm** và `x < y`.\nDòng tiếp.\n\n- Mục một\n- Mục hai\n\n3. Ba\n4. Bốn\n\n> Trích dẫn\n> Dòng hai\n\n```js\n<script>alert(1)</script>\n# không là heading\n```');
assert.deepEqual(markdown.headings.map(h=>h.level),[2,3,2,4]);
assert.equal(new Set(markdown.headings.map(h=>h.id)).size,4,'Heading suffixes cannot collide with later literal suffixes');
assert.equal(markdown.headings[0].id,'material-heading-dong-luc');
assert(markdown.html.includes('<strong>đậm</strong>'));
assert(markdown.html.includes('<code>x &lt; y</code>'));
assert(markdown.html.includes('<br>Dòng tiếp.'));
assert(markdown.html.includes('<ul><li>Mục một</li><li>Mục hai</li></ul>'));
assert(markdown.html.includes('<ol start="3"><li>Ba</li><li>Bốn</li></ol>'));
assert(markdown.html.includes('<blockquote><p>Trích dẫn<br>Dòng hai</p></blockquote>'));
assert(markdown.html.includes('<pre><code>&lt;script&gt;alert(1)&lt;/script&gt;\n# không là heading</code></pre>'));
assert(!markdown.html.includes('<h1'));
const hostile = M.renderContent('# <img src=x onerror=alert(1)>\n\n<script>alert(1)</script>\n[click](javascript:alert(1))\n[web](https://example.com/" onmouseover="bad)\n**<svg onload=alert(1)>**\n\n~~~\n</code><img src=x onerror=alert(1)>\n~~~');
assert(!/<(?:script|img|svg|a)\b/i.test(hostile.html));
assert(!/\bhref\s*=/i.test(hostile.html));
assert(hostile.html.includes('&lt;img'));
assert(hostile.html.includes('javascript:alert(1)'));
assert.equal(M.renderContent('# C#').headings[0].text,'C#');
assert.deepEqual(M.renderContent(''),{html:'',headings:[]});
assert.equal(M.renderContent('```\ntext').html,'<pre><code>text</code></pre>');
assert.equal(M.renderContent('`'.repeat(100000)).headings.length,0,'Long unmatched delimiter input remains bounded');
assert.throws(()=>M.renderContent('a'.repeat(100001)), /100000/);

// The browser build has the same pure API and retries an actual ID collision.
let counter = 0;
const sandbox = {StudyLibrary:L,crypto:{randomUUID:()=>counter++===0?'collision':'fresh'}};
vm.runInNewContext(fs.readFileSync(require.resolve('../../dist/study-materials.js'),'utf8'),sandbox);
const collisionLibrary=L.clone(original);collisionLibrary.materials=[{...first,id:'material-collision'}];
const collisionResult=sandbox.StudyMaterials.save(collisionLibrary,'alpha',text,undefined,4000);
assert.equal(collisionResult.materials[1].id,'material-fresh');
assert.equal(collisionLibrary.materials.length,1);
const noCrypto={StudyLibrary:L};vm.runInNewContext(fs.readFileSync(require.resolve('../../dist/study-materials.js'),'utf8'),noCrypto);
assert.throws(()=>noCrypto.StudyMaterials.save(original,'alpha',text), /mã tài liệu an toàn/);

console.log('PASS materials: legacy compatibility, immutable scoped CRUD, monotonic clocks, strict stale edits/deletes, folded search, stable sorting, tags, safe Markdown and collision-resistant IDs.');
