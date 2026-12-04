const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const L = require('../../dist/library');
const S = require('../../dist/library-search');

const question = (id, subjectId = 'alpha', chapter = 1, extra = {}) => ({
  id, subjectId, chapter, question: 'Câu hỏi thông thường?',
  options: ['Lựa chọn A', 'Lựa chọn B', 'Lựa chọn C', 'Lựa chọn D'], answer: 0,
  explanation: '', source: '', topic: '', ...extra
});
const material = (id, subjectId = 'alpha', chapter = 1, extra = {}) => ({
  id, subjectId, chapter, title: 'Tài liệu thông thường', content: 'Nội dung để đọc.', tags: [], createdAt: 0, updatedAt: 1, ...extra
});
const library = {
  version: 2,
  subjects: [
    { id: 'alpha', name: 'Kiểm thử phần mềm', code: 'SOTE', description: 'private-description', chapters: [
      { id: 1, title: 'Nền tảng', short: 'Sơ khởi', detail: 'private-chapter-detail' },
      { id: 3, title: 'Quản lý lỗi' }
    ] },
    { id: 'beta', name: 'Vật lý', chapters: [{ id: 2, title: 'Động học' }] },
    { id: 'empty', name: 'Môn trống', chapters: [] }
  ],
  // Deliberately interleave subjects; ties follow subject order first.
  questions: [
    question('q-beta', 'beta', 2, { question: 'Đường đi của vật?' }),
    question('q-prompt', 'alpha', 1, { question: 'Đường dẫn để kiểm thử?', explanation: 'Phép đo và độ chính xác', topic: 'Tự động' }),
    question('q-option', 'alpha', 3, { options: ['ĐƯỜNG đi', 'Phương án hai', 'Phương án ba', 'Phương án bốn'], source: 'Giáo trình' }),
    question('q-explanation', 'alpha', 1, { explanation: 'Có đường đi và tốc độ' }),
    question('q-source', 'alpha', 1, { source: 'Đường đến kiến thức' }),
    question('q-topic', 'alpha', 3, { topic: 'Đường đi', explanation: 'Tình huống cơ bản' })
  ],
  materials: [
    material('m-content', 'alpha', 1, { content: 'Tìm đường trong đồ thị.' }),
    material('m-tag', 'alpha', null, { tags: ['Đường đi', 'Ôn luyện'] }),
    material('m-title', 'alpha', 3, { title: 'Đường dẫn học tập', content: 'Tài liệu hướng dẫn đặc biệt và đồ thị.' }),
    material('m-beta', 'beta', null, { title: 'Lực và đường đi', content: 'Vận tốc.' })
  ],
  exams: [],
  history: [{ question: 'private-history' }], drafts: [{ title: 'private-draft' }], notes: ['private-note'],
  progress: { secret: 'private-progress' }, extra: { title: 'private-extra' }
};
const snapshot = JSON.stringify(library);
assert.equal(L.validate(library), true);
assert.deepEqual(Object.keys(S), ['search']);
const ids = result => result.items.map(item => item.id);
const result = S.search(library, { query: '  DUONG  ', subjectId: 'alpha' });
assert.equal(result.query, 'DUONG');
assert.deepEqual(ids(result), ['q-prompt', 'm-title', 'q-topic', 'm-tag', 'q-option', 'q-explanation', 'q-source', 'm-content']);
assert.deepEqual(result.counts, { question: 5, material: 3, total: 8 });
assert.equal(result.total, 8);
assert.equal(result.page, 1);
assert.equal(result.pages, 1);
assert.equal(result.pageSize, 12);
assert.deepEqual(result.items[0].matchedFields, ['Nội dung']);
assert.deepEqual(ids(S.search(library, {query:'ĐƯỜNG',subjectId:'alpha'})), ids(result), 'Vietnamese accents and Đ fold case-insensitively');
assert.deepEqual(ids(S.search(library, {query:'ĐƯỜNG'.normalize('NFD'),subjectId:'alpha'})), ids(result), 'Decomposed Vietnamese text matches');
assert.deepEqual(ids(S.search(library, {query:'duong DUONG đường',subjectId:'alpha'})), ids(result), 'Repeated folded words never change scoring');
assert.deepEqual(ids(S.search(library, {query:'duong chinh xac'})), ['q-prompt'], 'AND terms may match the prompt and explanation independently');
assert.deepEqual(ids(S.search(library, {query:'duong giao trinh'})), ['q-option'], 'Options and sources both participate');
assert.deepEqual(ids(S.search(library, {query:'duong tu dong'})), ['q-prompt'], 'Topics participate');
assert.deepEqual(ids(S.search(library, {query:'duong luyen'})), ['m-tag'], 'Tags participate');
assert.deepEqual(ids(S.search(library, {query:'duong dac biet'})), ['m-title'], 'Material titles and content may satisfy different words');
assert.deepEqual(ids(S.search(library, {query:'q-prompt'})), ['q-prompt'], 'Current entity IDs are searchable without being rewritten');
assert.deepEqual(S.search(library, {query:'q-prompt'}).items[0].matchedFields, ['Mã']);
assert.deepEqual(ids(S.search(library, {query:'kiem thu duong'})).sort(), ids(result).sort(), 'Subject names can satisfy part of the AND query');
assert.deepEqual(ids(S.search(library, {query:'SOTE',kind:'material'})), ['m-content','m-tag','m-title'], 'Public subject codes are searchable');
assert.deepEqual(ids(S.search(library, {query:'nen tang',subjectId:'alpha'})), ['q-prompt','q-explanation','q-source','m-content']);
assert.deepEqual(ids(S.search(library, {query:'so khoi',subjectId:'alpha'})).sort(), ['q-prompt','q-explanation','q-source','m-content'].sort(), 'Chapter short labels are searchable');
assert.deepEqual(ids(S.search(library, {query:'Chương 3',subjectId:'alpha'})), ['q-option','q-topic','m-title'], 'Displayed chapter number labels are searchable');
assert.deepEqual(S.search(library, {query:'nen tang',kind:'material'}).items[0].matchedFields, ['Chương']);
assert.equal(S.search(library, {query:'SOTE',kind:'material'}).items[0].excerpt, 'SOTE');
assert.deepEqual(ids(S.search(library, {query:'duong vat ly'})), ['q-beta','m-beta'], 'Other subjects remain available in global mode');
assert.deepEqual(S.search(library, {query:'duong',subjectId:'alpha',kind:'question'}).counts, result.counts, 'Counts precede kind filtering');
assert.equal(S.search(library, {query:'duong',subjectId:'alpha',kind:'question'}).total, 5);
assert.equal(S.search(library, {query:'duong',subjectId:'alpha',kind:'material'}).total, 3);
assert.deepEqual(ids(S.search(library, {query:'duong',subjectId:'alpha',chapter:'3'})), ['m-title','q-topic','q-option']);
assert.deepEqual(ids(S.search(library, {subjectId:'alpha',chapter:'general'})), ['m-tag']);
assert.deepEqual(S.search(library, {subjectId:'alpha',chapter:'general',kind:'question'}).counts, {question:0,material:1,total:1});
assert.equal(S.search(library, {subjectId:'alpha',chapter:'general',kind:'question'}).total, 0, 'General excludes every question');
assert.equal(S.search(library, {subjectId:'alpha',chapter:'general'}).items[0].chapter, null);
assert.equal(S.search(library, {subjectId:'alpha',chapter:'general'}).items[0].chapterTitle, 'Tài liệu chung');
assert.deepEqual(ids(S.search(library)), ['q-prompt','q-option','q-explanation','q-source','q-topic','m-content','m-tag','m-title','q-beta','m-beta'], 'Empty query browses in documented stable source order');
assert.deepEqual(ids(S.search(library, {query:' \n\t '})), ids(S.search(library)));
assert.deepEqual(ids(S.search(library, {query:'\u0301'})), ids(S.search(library)), 'A query that folds to no searchable word is a browse');
assert(S.search(library).items.every(item => item.matchedFields.length === 0), 'Browse has no fabricated matches');
const noContent = S.search(library, {subjectId:'empty',page:Number.MAX_SAFE_INTEGER});
assert.deepEqual(noContent, {query:'',subjectId:'empty',kind:'all',chapter:'',page:1,pages:1,pageSize:12,total:0,counts:{question:0,material:0,total:0},items:[]});
assert.equal(S.search(library, {query:'absent-token'}).total, 0);
assert.equal(S.search(library, {query:'absent-token',page:99}).page, 1);

// Ranking tiers remain stronger even when a lower-tier item matches more often.
const ranking = {
  version:2, subjects:[{id:'rank',name:'needle subject',chapters:[{id:1,title:'needle chapter'}]}], exams:[],
  questions:[
    question('rank-label','rank',1),
    question('rank-content','rank',1,{source:'needle',explanation:'needle'}),
    question('rank-topic','rank',1,{topic:'needle',source:'needle',explanation:'needle'}),
    question('rank-prompt','rank',1,{question:'needle'})
  ], materials:[]
};
assert.deepEqual(ids(S.search(ranking,{query:'needle'})),['rank-prompt','rank-topic','rank-content','rank-label']);
assert.deepEqual(S.search(ranking,{query:'needle'}).items[1].matchedFields,['Lời giải','Nguồn','Chủ đề','Môn học','Chương']);
const rankAll = structuredClone(ranking);
rankAll.questions = [question('rank-subject','rank',1,{question:'one'}),question('rank-more-title','rank',1,{question:'one two',topic:'three'}),question('rank-one-title','rank',1,{question:'one',topic:'two three'})];
assert.deepEqual(ids(S.search(rankAll,{query:'one two three'})),['rank-more-title','rank-one-title'], 'More strongest-tier term matches break relevance ties');

// Validate the library first, accept only narrow options, and reject stale/foreign scopes.
assert.throws(()=>S.search(null,{unexpected:true}),/Dữ liệu phải/);
for (const input of [null,[],true,1,'query',new Date(),new Map(),Object.create({query:'duong'})]) assert.throws(()=>S.search(library,input),/Bộ lọc/);
for (const input of [{unexpected:1},{pageSize:1},{sort:'date'},{notes:true},{['__proto__']:true},{[Symbol('query')]:'duong'}]) assert.throws(()=>S.search(library,input),/không được hỗ trợ/);
const nonEnumerable = {}; Object.defineProperty(nonEnumerable,'extra',{value:true});
assert.throws(()=>S.search(library,nonEnumerable),/không được hỗ trợ/);
for (const query of [null,1,true,[],{},undefined,'a'.repeat(301),' '.repeat(301)]) assert.throws(()=>S.search(library,{query}),/300/);
assert.equal(S.search(library,{query:'a'.repeat(300)}).query.length,300);
assert.equal(S.search(library,{query:Array.from({length:20},(_,i)=>'w'+i).join(' ')}).total,0);
assert.throws(()=>S.search(library,{query:Array.from({length:21},(_,i)=>'w'+i).join(' ')}),/20 từ/);
assert.throws(()=>S.search(library,{query:Array(21).fill('repeat').join(' ')}),/20 từ/, 'Raw word cap applies before deduplication');
assert.equal(S.search(library,{query:' '.repeat(300)}).query,'');
for (const subjectId of [null,1,[],{},undefined,'s'.repeat(101)]) assert.throws(()=>S.search(library,{subjectId}),/Mã môn/);
for (const subjectId of ['missing',' alpha','alpha ','__proto__']) assert.throws(()=>S.search(library,{subjectId}),/Môn học/);
for (const kind of [null,undefined,1,[],{},'questions','ALL','']) assert.throws(()=>S.search(library,{kind}),/Loại/);
for (const chapter of [null,undefined,1,{},[],'0','-1','1.5','01',' 1','1 ','1e0','Infinity','9007199254740992']) assert.throws(()=>S.search(library,{subjectId:'alpha',chapter}),/chương/);
for (const chapter of ['general','1']) assert.throws(()=>S.search(library,{chapter}),/chọn một môn/);
assert.throws(()=>S.search(library,{subjectId:'alpha',chapter:'2'}),/không còn tồn tại trong môn/);
assert.throws(()=>S.search(library,{subjectId:'empty',chapter:'1'}),/không còn tồn tại trong môn/);
for (const page of [null,undefined,0,-1,1.5,NaN,Infinity,'1',true,Number.MAX_SAFE_INTEGER+1]) assert.throws(()=>S.search(library,{page}),/Trang/);
assert.equal(S.search(library,{page:Number.MAX_SAFE_INTEGER}).page,1,'Valid pages clamp to available pages');
assert.deepEqual(S.search(library,Object.create(null)),S.search(library));
const legacy = structuredClone(library); delete legacy.materials;
assert.equal(S.search(legacy).counts.material,0,'Materials remain optional in old libraries');
assert.equal(Object.hasOwn(legacy,'materials'),false,'Search does not migrate old libraries');

// Search sees only whitelisted current fields, including when entity extras are present.
const privateLibrary = structuredClone(library);
privateLibrary.questions[0].notes='private-question-note';
privateLibrary.questions[0].snapshot={question:'private-question-snapshot'};
privateLibrary.materials[0].draft='private-material-draft';
privateLibrary.materials[0].previousVersions=[{content:'private-material-old'}];
for (const query of ['private-history','private-draft','private-note','private-progress','private-extra','private-description','private-chapter-detail','private-question-note','private-question-snapshot','private-material-draft','private-material-old']) {
  assert.equal(S.search(privateLibrary,{query}).total,0,query+' is never searched');
}
const expectedItemKeys=['kind','id','subjectId','subjectName','chapter','chapterTitle','title','excerpt','matchedFields'];
assert(S.search(privateLibrary).items.every(item=>JSON.stringify(Object.keys(item))===JSON.stringify(expectedItemKeys)),'Projection exposes only result fields');
const changedResult=S.search(library);
changedResult.items[0].title='changed'; changedResult.items[0].matchedFields.push('changed'); changedResult.counts.question=100;
assert.equal(JSON.stringify(library),snapshot,'Inputs stay immutable and output arrays are detached');

// Every page comes from the complete filtered set; subject scopes cannot leak across pages.
const many = {version:2,subjects:[{id:'alpha',name:'A',chapters:[{id:1,title:'A1'}]},{id:'beta',name:'B',chapters:[{id:1,title:'B1'}]}],exams:[],questions:[],materials:[]};
for(let i=0;i<31;i++) {
  many.questions.push(question('b'+i,'beta',1,{question:'common B '+i}));
  many.questions.push(question('a'+i,'alpha',1,{question:'common A '+i}));
}
for(let i=0;i<14;i++) many.materials.push(material('am'+i,'alpha',null,{content:'common theory '+i}));
const allIds=[];
for(let page=1;page<=7;page++) {
  const current=S.search(many,{query:'common',page});
  assert.equal(current.total,76); assert.equal(current.pages,7); assert.equal(current.page,page);
  assert(current.items.length<=12); allIds.push(...ids(current));
}
assert.equal(allIds.length,76); assert.equal(new Set(allIds).size,76);
assert.deepEqual(allIds.slice(0,31),Array.from({length:31},(_,i)=>'a'+i));
assert.deepEqual(allIds.slice(31,62),Array.from({length:31},(_,i)=>'b'+i),'Prompt relevance precedes subject-order tie breaking');
assert.deepEqual(allIds.slice(62),Array.from({length:14},(_,i)=>'am'+i));
for(let page=1;page<=4;page++) {
  const current=S.search(many,{query:'common',subjectId:'alpha',page});
  assert.equal(current.total,45); assert.equal(current.pages,4);
  assert(current.items.every(item=>item.subjectId==='alpha'));
}
const kindPage=S.search(many,{query:'common',subjectId:'alpha',kind:'material',page:2});
assert.deepEqual(ids(kindPage),['am12','am13']);
assert.deepEqual(kindPage.counts,{question:31,material:14,total:45});
assert.equal(S.search(many,{query:'common',page:Number.MAX_SAFE_INTEGER}).page,7);

// Excerpts map folded positions back to the original Unicode text and keep pairs intact.
const snippets=structuredClone(library);snippets.questions=[];
snippets.materials=[material('long','alpha',1,{title:'Read',content:'Đ'.repeat(600)+' 🧠 ĐƯỜNG '+ 'hậu cảnh '.repeat(80)})];
const longHit=S.search(snippets,{query:'duong'}).items[0];
assert(longHit.excerpt.length<=240);
assert(longHit.excerpt.startsWith('…'));
assert(longHit.excerpt.includes('ĐƯỜNG'));
assert(longHit.excerpt.includes('🧠'));
snippets.materials[0].content=('ấ'.normalize('NFD')).repeat(200)+' Đích '+ 'nền '.repeat(80);
assert(S.search(snippets,{query:'dich'}).items[0].excerpt.includes('Đích'),'NFD expansion before the match cannot shift the excerpt away');
function hasUnpairedSurrogate(value) {
  for(let i=0;i<value.length;i++) {
    const code=value.charCodeAt(i);
    if(code>=0xd800&&code<=0xdbff) {const next=value.charCodeAt(++i);if(!(next>=0xdc00&&next<=0xdfff))return true;}
    else if(code>=0xdc00&&code<=0xdfff)return true;
  }
  return false;
}
for(let offset=0;offset<5;offset++) {
  snippets.materials[0].content='x'.repeat(offset)+'😀'.repeat(140)+' needle '+'🧠'.repeat(150);
  for(const options of [{},{query:'needle'}]) {
    const current=S.search(snippets,options).items[0].excerpt;
    assert(current.length<=240); assert.equal(hasUnpairedSurrogate(current),false,'Clipping never splits UTF-16 pairs');
  }
}
snippets.materials[0].content=' \n   Nội dung\tngắn\r\n';
assert.equal(S.search(snippets).items[0].excerpt,'Nội dung ngắn');
const titleMax=structuredClone(snippets);titleMax.materials[0].title='t'.repeat(200);titleMax.questions=[question('long-question','alpha',1,{question:'q'.repeat(10000)})];
assert.equal(S.search(titleMax,{kind:'material'}).items[0].title.length,200);
assert.equal(S.search(titleMax,{kind:'question'}).items[0].title.length,10000,'Question titles preserve validated source wording');

// Hostile text is returned literally, with no DOM dependency or HTML execution.
const malicious=structuredClone(snippets);
malicious.materials[0].title='<img src=x onerror=alert(1)>';
malicious.materials[0].content='<script>globalThis.executed=true</script> javascript:alert(1) & " <svg onload=evil>';
const hostile=S.search(malicious,{query:'script'}).items[0];
assert.equal(hostile.title,malicious.materials[0].title);
assert.equal(hostile.excerpt,malicious.materials[0].content);
assert.deepEqual(hostile.matchedFields,['Nội dung lý thuyết']);
assert.equal(globalThis.executed,undefined);
assert.equal(S.search(malicious,{query:'.*'}).total,0,'Search uses literal terms, never user-supplied regular expressions');

// UMD/browser build and CommonJS produce identical results without DOM/storage globals.
const browser={};
vm.runInNewContext(fs.readFileSync(require.resolve('../../dist/library.js'),'utf8'),browser);
vm.runInNewContext(fs.readFileSync(require.resolve('../../dist/library-search.js'),'utf8'),browser);
assert.deepEqual(Object.keys(browser.StudyLibrarySearch),['search']);
for(const input of [{},{query:'duong'},{query:'ĐƯỜNG'.normalize('NFD'),subjectId:'alpha',kind:'material'},{subjectId:'alpha',chapter:'general'},{query:'common',page:6}]) {
  const fixture=input.query==='common'?many:library;
  assert.deepEqual(JSON.parse(JSON.stringify(browser.StudyLibrarySearch.search(fixture,input))),S.search(fixture,input));
}
assert.deepEqual(JSON.parse(JSON.stringify(browser.StudyLibrarySearch.search(malicious,{query:'script'}))),S.search(malicious,{query:'script'}));
assert.equal(browser.executed,undefined);
assert.throws(()=>browser.StudyLibrarySearch.search(library,{chapter:'1'}),/chọn một môn/);
assert.equal(JSON.stringify(library),snapshot,'All search operations leave their input library unchanged');
console.log('PASS library search: current-content scope, Vietnamese AND matching, deterministic relevance, strict filters, complete counts, immutable pagination, Unicode-safe excerpts and browser parity.');
