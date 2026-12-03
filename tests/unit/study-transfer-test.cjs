const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const L = require('../../dist/library');
const T = require('../../dist/study-transfer');

const original = {
  version: 2,
  subjects: [
    { id: 'alpha', name: 'Môn A', code: 'A', description: 'Nội dung môn A', examDate: '2026-12-10', chapters: [{ id: 1, title: 'Chương một', short: 'Một', color: 'sage' }, { id: 2, title: 'Chương hai' }] },
    { id: 'beta', name: 'Môn B', chapters: [{ id: 3, title: 'Chương ba' }] }
  ],
  questions: [
    { id: 'q-a', subjectId: 'alpha', chapter: 1, question: 'Câu hỏi có dấu?', options: ['Đúng', 'Sai', 'Khác', 'Chưa rõ'], answer: 0, explanation: 'Giải thích', source: 'Nguồn A', topic: 'Chủ đề A', level: 'Vận dụng' },
    { id: 'q-b', subjectId: 'beta', chapter: 3, question: 'Câu hỏi môn B?', options: ['B1', 'B2', 'B3', 'B4'], answer: 1 }
  ],
  exams: [{ id: 'exam-a', subjectId: 'alpha', name: 'Đề A', description: 'Đề nhỏ', durationMinutes: 5, chapterCounts: [{ chapterId: 1, count: 1 }], seed: 1, presetNumber: 1 }],
  materials: [
    { id: 'material-a', subjectId: 'alpha', chapter: 1, title: 'Lý thuyết A', content: '# Đã lưu\n\nĐịnh nghĩa **quan trọng**.', tags: ['Lý thuyết'], createdAt: 10, updatedAt: 20 },
    { id: 'material-general', subjectId: 'alpha', chapter: null, title: 'Tổng quan', content: 'Lý thuyết chung.', createdAt: 10, updatedAt: 30 },
    { id: 'material-b', subjectId: 'beta', chapter: 3, title: 'Bí mật B', content: 'Nội dung chỉ môn B.', createdAt: 20, updatedAt: 20 }
  ],
  progress: { 'q-a': 'private-progress' }, history: ['private-history'], notes: ['private-notes'], files: ['private-file'], drafts: ['private-draft']
};
const rawOriginal = JSON.stringify(original);
assert.equal(L.validate(original), true);
assert.equal(T.MAX_BYTES, 5 * 1024 * 1024);
assert.equal(T.MAX_ROWS, 2000);
const header = 'chapter,question,A,B,C,D,answer';
const csv = (rows, headings = header) => headings + '\r\n' + rows.join('\r\n');
const analyze = (text, options = {}, library = original) => T.analyzeQuestions(library, { subjectId: 'alpha', text, ...options });
const freshIds = () => { let i = 0; return kind => kind + '-new-' + (++i); };
const cell = value => '"' + String(value).replace(/"/g, '""') + '"';

// Native browser build and CommonJS expose the same API, without DOM or storage.
const browser = { StudyLibrary: L };
vm.runInNewContext(fs.readFileSync(require.resolve('../../dist/study-transfer.js'), 'utf8'), browser);
assert.deepEqual(Object.keys(browser.StudyTransfer).sort(), Object.keys(T).sort());
assert.equal(browser.StudyTransfer.analyzeCourse(T.exportCourse(original, 'alpha')).questions, 1);
assert.throws(() => browser.StudyTransfer.importQuestions(original, { subjectId: 'alpha', text: csv(['1,Nouveau,a,b,c,d,A']) }), /mã an toàn/);

// Dialects, BOM, physical row locations, escaped quotes, CRLF, and embedded newlines.
for (const delimiter of [',', ';', '\t']) {
  const template = T.questionTemplate({ delimiter, chapter: 2 });
  assert.equal(template[0], '\ufeff');
  const report = analyze(template);
  assert.equal(report.delimiter, delimiter);
  assert.deepEqual(report.counts, { total: 1, ready: 1, duplicates: 0, invalid: 0 });
  assert.equal(report.rows[0].question.chapter, 2);
  assert.equal(report.rows[0].question.answer, 0);
  assert.equal(report.rows[0].question.level, 'Cơ bản');
}
const multiline = analyze('\ufeff' + csv(['1,"Câu, hỏi ""đặc biệt""\r\ndòng hai",a,b,c,d,4', '', '2,Câu tiếp,a,b,c,d,B']));
assert.equal(multiline.rows[0].question.question, 'Câu, hỏi "đặc biệt"\r\ndòng hai');
assert.deepEqual(multiline.rows.map(row => row.line), [2, 5]);
assert.equal(multiline.rows[0].question.answer, 3);
assert.equal(multiline.rows[1].question.answer, 1);
const quotedHeaders = ['CHAPTER', ' Question ', 'a', 'B', 'c', 'd', ' ANSWER '].map(cell).join(';');
assert.equal(analyze(quotedHeaders + '\n1;Câu;a;b;c;d;C').delimiter, ';');
assert.equal(analyze(' Chương ; NỘI_DUNG ; A ; B ; C ; D ; Đáp án \n1;Câu;a;b;c;d;1').rows[0].question.answer, 0);
assert.equal(analyze('cau_hoi,A,B,C,D,dap_an\nCâu,a,b,c,d,A', { defaultChapter: 2 }).rows[0].question.chapter, 2);
assert.equal(analyze('question,A,B,C,D,answer\nCâu,a,b,c,d,A').counts.invalid, 1);
assert.equal(analyze(csv([',Câu,a,b,c,d,A']), { defaultChapter: 1 }).counts.ready, 1);
assert.equal(analyze(csv(['2,Câu,a,b,c,d,A']), { defaultChapter: 1 }).rows[0].question.chapter, 2);
assert.throws(() => analyze(T.questionTemplate(), { defaultChapter: 3 }), /mặc định/);
assert.throws(() => analyze(T.questionTemplate(), { subjectId: 'missing' }), /Môn học/);
assert.throws(() => T.exportQuestions(original, { subjectId: 'alpha', chapter: 3 }), /Chương/);
assert.throws(() => T.questionTemplate({ delimiter: '|' }), /phân cách/);
assert.throws(() => T.questionTemplate({ chapter: 0 }), /số nguyên dương/);
assert.equal(analyze(T.questionTemplate({ delimiter: 'tab' })).delimiter, '\t');

// Structural errors abort; content errors identify only their rows.
for (const bad of [
  csv(['1,"Chưa đóng,a,b,c,d,A']),
  csv(['1,"Đã đóng"x,a,b,c,d,A']),
  csv(['1,Câu "nháy",a,b,c,d,A']),
  'chapter,question,A,B,C,D\n1,Câu,a,b,c,d',
  'question,question,A,B,C,D,answer\nCâu,Câu,a,b,c,d,A',
  'chapter,question,A,B,C,D,answer,mystery\n1,Câu,a,b,c,d,A,x',
  ''
]) assert.throws(() => analyze(bad));
assert.throws(() => analyze(csv(['1,Câu,a,b,c,d,A\0'])), /NUL/);
assert.throws(() => analyze('a'.repeat(T.MAX_BYTES + 1)), /5 MiB/);
assert.throws(() => analyze('ế'.repeat(Math.floor(T.MAX_BYTES / 3) + 1)), /5 MiB/, 'Byte limit counts UTF-8 rather than JS characters');
assert.throws(() => analyze(csv(['1,' + 'a,'.repeat(64) + 'A'])), /quá nhiều cột/, 'Delimiter-heavy records cannot allocate unbounded cell arrays');
assert.throws(() => analyze(csv(Array.from({ length: T.MAX_ROWS + 1 }, (_, i) => `1,Câu ${i},a,b,c,d,A`))), /2000/);
assert.equal(analyze(csv(Array.from({ length: T.MAX_ROWS }, (_, i) => `1,Câu ${i},a,b,c,d,A`))).counts.ready, T.MAX_ROWS);
assert.equal(analyze(csv(['1,Câu,a,b,c,d,A,extra'])).rows[0].question, null);
assert.equal(analyze(csv(['1,Câu,a,b,c,d,A,extra'])).rows[0].line, 2);
const invalidRows = [
  '3,Câu,a,b,c,d,A', '0,Câu,a,b,c,d,A', '1.0,Câu,a,b,c,d,A',
  '1,,a,b,c,d,A', '1,Câu,,b,c,d,A', '1,Câu,a, a ,c,d,A',
  '1,Câu,a,b,c,d,0', '1,Câu,a,b,c,d,5', '1,Câu,a,b,c,d,AB', '1,Câu,a,b,c,d,1.0'
];
for (const row of invalidRows) {
  const report = analyze(csv([row]));
  assert.equal(report.counts.invalid, 1, row);
  assert.equal(report.canImport, false, row);
  assert(report.rows[0].errors.length > 0);
}
for (const [field, max] of [['question', 10000], ['A', 4000], ['explanation', 10000], ['source', 2000], ['topic', 200]]) {
  const cols = ['chapter', 'question', 'A', 'B', 'C', 'D', 'answer', 'explanation', 'source', 'topic', 'level'];
  const row = { chapter: 1, question: 'Câu', A: 'a', B: 'b', C: 'c', D: 'd', answer: 'A', explanation: '', source: '', topic: '', level: '' };
  row[field] = 'x'.repeat(max);
  assert.equal(analyze(cols.join(',') + '\n' + cols.map(name => cell(row[name])).join(',')).counts.ready, 1, field + ' at limit');
  row[field] += 'x';
  assert.equal(analyze(cols.join(',') + '\n' + cols.map(name => cell(row[name])).join(',')).counts.invalid, 1, field + ' past limit');
}
assert.equal(analyze(csv(['1,Câu,a,b,c,d,A,Khó'], header + ',level')).counts.invalid, 1);
for (const answer of ['A', 'b', 'C', 'd', '1', '2', '3', '4']) assert.equal(analyze(csv([`1,Câu,a,b,c,d, ${answer} `])).counts.ready, 1);

// Preview never mutates, invalid rows gate atomic import, and commit reparses latest data.
const mixed = csv(['1,Mới,a,b,c,d,A', '1,Lỗi,a,b,c,d,0']);
assert.equal(analyze(mixed).canImport, false);
assert.equal(analyze(mixed, { allowPartial: true }).canImport, true);
assert.throws(() => T.importQuestions(original, { subjectId: 'alpha', text: mixed }, { idFactory: freshIds() }), /không hợp lệ/);
const partial = T.importQuestions(original, { subjectId: 'alpha', text: mixed, allowPartial: true }, { idFactory: freshIds() });
assert.equal(partial.added, 1); assert.equal(partial.skipped, 1);
assert.equal(partial.library.questions.length, 3);
assert.equal(JSON.stringify(original), rawOriginal);
assert.notEqual(partial.library.subjects[0], original.subjects[0]);
assert.deepEqual(partial.library.progress, original.progress);
const firstImport = T.importQuestions(original, { subjectId: 'alpha', text: csv(['1,Mới,a,b,c,d,A']) });
assert.equal(analyze(csv(['1,Mới,a,b,c,d,A']), {}, firstImport.library).counts.duplicates, 1);
assert.throws(() => T.importQuestions(firstImport.library, { subjectId: 'alpha', text: csv(['1,Mới,a,b,c,d,A']) }), /Không có/);
assert.throws(() => T.importQuestions(original, { subjectId: 'alpha', text: header }), /Không có/);

// Conservative semantic duplicates: NFC/whitespace fold, scoped chapter/course, choice permutation.
const duplicateText = csv([
  '1,Câu hỏi có dấu?,Đúng,Sai,Khác,Chưa rõ,A',
  '1, Câu  hỏi có dấu? ,Chưa rõ,Khác,Sai,Đúng,D',
  '1,Câu mới,a,b,c,d,A',
  '1,Câu mới,d,c,b,a,4',
  '1,Cau hoi co dau?,Đúng,Sai,Khác,Chưa rõ,A',
  '2,Câu hỏi có dấu?,Đúng,Sai,Khác,Chưa rõ,A',
  '1,Câu hỏi có dấu?,Đúng,Sai,Khác,Chưa rõ,B'
]);
const duplicates = analyze(duplicateText);
assert.deepEqual(duplicates.counts, { total: 7, ready: 4, duplicates: 3, invalid: 0 });
assert.deepEqual(duplicates.rows.map(row => row.status), ['duplicate', 'duplicate', 'ready', 'duplicate', 'ready', 'ready', 'ready']);
assert.equal(analyze(duplicateText, { skipDuplicates: false }).counts.ready, 7, 'ready counts all import-eligible rows when duplicates are allowed');
const duplicatesImported = T.importQuestions(original, { subjectId: 'alpha', text: duplicateText, skipDuplicates: false }, { idFactory: freshIds() });
assert.equal(duplicatesImported.added, 7);
assert.equal(duplicatesImported.report.rows[0].status, 'duplicate');
const decomposed = csv(['1,' + 'Câu hỏi có dấu?'.normalize('NFD') + ',Đúng,Sai,Khác,Chưa rõ,A']);
assert.equal(analyze(decomposed).counts.duplicates, 1);
assert.equal(analyze(csv(['1,Câu hỏi môn B?,B1,B2,B3,B4,B'])).counts.ready, 1);
assert.equal(analyze(csv(['1,Câu mới,a,a,c,d,A', '1,Câu mới,a,b,c,d,A'])).counts.ready, 1, 'Invalid records do not poison batch deduplication');

// Formula escaping is lossless for whitespace, apostrophes, quotes, and newlines.
const roundtrip = L.clone(original);
const dangerousValues = ['=1+1', '+SUM(A1)', '-1', '@call', "'literal", "''two", "  '=x", '  =formula', "\t+tab", "\n@newline", 'normal, "quoted"\nnext'];
roundtrip.questions = dangerousValues.map((value, i) => ({ id: 'safe-' + i, subjectId: 'alpha', chapter: 1, question: value, options: [value + ' a', "'b", '  -c', '@d'], answer: i % 4, explanation: value, source: value, topic: value, level: 'Cơ bản' }));
const exported = T.exportQuestions(roundtrip, { subjectId: 'alpha' });
assert.equal(exported[0], '\ufeff');
assert(exported.includes('__tram_format'));
assert(exported.includes("'=1+1"));
assert(exported.includes("''literal"));
assert.equal(exported, T.exportQuestions(roundtrip, { subjectId: 'alpha' }), 'CSV output is deterministic');
const safeRows = analyze(exported, { skipDuplicates: false }, roundtrip).rows;
for (let i = 0; i < safeRows.length; i++) {
  const { id, ...expected } = roundtrip.questions[i];
  assert.deepEqual(safeRows[i].question, expected);
}
assert.equal(analyze(csv(["1,'=literal,a,b,c,d,A"])).rows[0].question.question, "'=literal", 'Unmarked external CSV keeps its apostrophe');
assert.equal(analyze(csv(["1,'=literal,a,b,c,d,A,safe-v2"], header + ',__tram_format')).rows[0].question.question, "'=literal");
assert.equal(analyze(csv(["1,'ordinary,a,b,c,d,A,safe-v1"], header + ',__tram_format')).rows[0].question.question, "'ordinary", 'Marker decodes only the documented escape pattern');
assert.equal(analyze(T.exportQuestions(original, { subjectId: 'alpha', chapter: 2 })).counts.total, 0);
assert(!T.exportQuestions(original, { subjectId: 'alpha' }).includes('q-a'));

// Global ID collision retries, bounded failure, safe browser entropy fallback.
let attempts = 0;
const collisionIds = ['alpha', 'q-a', 'exam-a', 'material-a', '__proto__', 'fresh-question'];
const collision = T.importQuestions(original, { subjectId: 'alpha', text: csv(['1,Fresh,a,b,c,d,A']) }, { idFactory: () => { attempts++; return collisionIds.shift(); } });
assert.equal(collision.library.questions.at(-1).id, 'fresh-question'); assert.equal(attempts, 6);
attempts = 0;
assert.throws(() => T.importQuestions(original, { subjectId: 'alpha', text: csv(['1,Fresh,a,b,c,d,A']) }, { idFactory: () => { attempts++; return 'alpha'; } }), /32/);
assert.equal(attempts, 32);
const entropyFallback = { StudyLibrary: L, crypto: { getRandomValues: bytes => { bytes.fill(7); return bytes; } } };
vm.runInNewContext(fs.readFileSync(require.resolve('../../dist/study-transfer.js'), 'utf8'), entropyFallback);
assert.match(entropyFallback.StudyTransfer.importQuestions(original, { subjectId: 'alpha', text: csv(['1,Fresh,a,b,c,d,A']) }).library.questions.at(-1).id, /^question-[a-f0-9]{32}$/);

// Course packs whitelist content, validate in isolation, remap all global IDs, and append atomically.
const pack = T.exportCourse(original, 'alpha'), rawPack = JSON.stringify(pack);
assert.deepEqual(T.analyzeCourse(pack), { subjectName: 'Môn A', chapters: 2, questions: 1, exams: 1, materials: 2 });
assert.deepEqual(Object.keys(pack).sort(), ['format', 'version', 'subject', 'questions', 'exams', 'materials'].sort());
for (const secret of ['examDate', 'private-progress', 'private-history', 'private-notes', 'private-file', 'private-draft', 'Bí mật B']) assert(!rawPack.includes(secret), secret);
const imported = T.importCourse(original, pack, { idFactory: freshIds() });
assert.equal(imported.library.subjects.length, 3);
assert.equal(imported.library.subjects.at(-1).id, imported.subjectId);
assert.equal(imported.library.subjects.at(-1).name, 'Môn A');
assert(!Object.hasOwn(imported.library.subjects.at(-1), 'examDate'));
assert.deepEqual(imported.counts, { chapters: 2, questions: 1, exams: 1, materials: 2 });
assert.deepEqual(imported.library.subjects.at(-1).chapters, pack.subject.chapters);
for (const [key, count] of [['questions', 1], ['exams', 1], ['materials', 2]]) {
  assert.deepEqual(imported.library[key].slice(0, original[key].length), original[key]);
  for (const item of imported.library[key].slice(-count)) {
    assert.equal(item.subjectId, imported.subjectId);
    assert(![...original.subjects, ...original.questions, ...original.exams, ...original.materials].some(old => old.id === item.id));
  }
}
assert.deepEqual(imported.library.progress, original.progress);
assert.deepEqual(imported.library.history, original.history);
assert.equal(L.validate(imported.library), true);
assert.equal(JSON.stringify(original), rawOriginal);
assert.equal(JSON.stringify(pack), rawPack);
imported.library.subjects.at(-1).chapters[0].title = 'Changed copy';
assert.equal(pack.subject.chapters[0].title, 'Chương một');
assert.equal(original.subjects[0].chapters[0].title, 'Chương một');
const badPacks = [
  { ...pack, format: 'other' }, { ...pack, version: 2 }, { ...pack, history: [] },
  { ...pack, questions: [{ ...pack.questions[0], subjectId: 'beta' }] },
  { ...pack, questions: [{ ...pack.questions[0], chapter: 3 }] },
  { ...pack, questions: [] },
  { ...pack, exams: [{ ...pack.exams[0], subjectId: 'beta' }] },
  { ...pack, exams: [{ ...pack.exams[0], chapterCounts: [{ chapterId: 3, count: 1 }] }] },
  { ...pack, materials: [{ ...pack.materials[0], chapter: 3 }] },
  { ...pack, materials: [{ ...pack.materials[0], subjectId: 'beta' }] },
  { ...pack, materials: [{ ...pack.materials[0], id: pack.questions[0].id }] },
  { ...pack, materials: [{ ...pack.materials[0], content: 'bad\0' }] },
  { ...pack, questions: Array(T.MAX_ROWS + 1).fill(pack.questions[0]) },
  { ...pack, materials: Array(1001).fill(pack.materials[0]) },
  { ...pack, subject: { ...pack.subject, description: 'x'.repeat(T.MAX_BYTES) } },
  null
];
for (const bad of badPacks) assert.throws(() => T.analyzeCourse(bad));
const dirtyPack = L.clone(pack);
dirtyPack.subject.examDate = '2026-12-20'; dirtyPack.subject.progress = 'private';
dirtyPack.subject.chapters[0].notes = 'private';
dirtyPack.questions[0].notes = 'private'; dirtyPack.exams[0].history = 'private'; dirtyPack.materials[0].files = 'private';
const cleaned = T.importCourse(original, dirtyPack, { idFactory: freshIds() }).library;
assert(!Object.hasOwn(cleaned.subjects.at(-1), 'examDate'));
assert(!Object.hasOwn(cleaned.subjects.at(-1), 'progress'));
assert(!Object.hasOwn(cleaned.questions.at(-1), 'notes'));
assert(!Object.hasOwn(cleaned.exams.at(-1), 'history'));
assert(!Object.hasOwn(cleaned.materials.at(-2), 'files'));
const optionalUndefined = L.clone(original); optionalUndefined.subjects[0].code = undefined; optionalUndefined.questions[0].topic = undefined;
assert.equal(T.analyzeCourse(T.exportCourse(optionalUndefined, 'alpha')).questions, 1, 'Library-valid optional undefined properties are omitted in a portable JSON pack');
const literalEscape = L.clone(pack); literalEscape.materials[0].content = String.raw`Literal \u0000 text`;
assert.equal(T.analyzeCourse(literalEscape).materials, 2);
const full = L.clone(original);
full.materials = Array.from({ length: 1000 }, (_, i) => ({ ...original.materials[0], id: 'full-' + i }));
const fullSnapshot = JSON.stringify(full);
assert.throws(() => T.importCourse(full, pack, { idFactory: freshIds() }), /1000/);
assert.equal(JSON.stringify(full), fullSnapshot);
const noMaterials = L.clone(original); delete noMaterials.materials;
const emptyPack = T.exportCourse(noMaterials, 'beta');
emptyPack.questions = []; emptyPack.exams = [];
assert.equal(T.importCourse(noMaterials, emptyPack, { idFactory: freshIds() }).library.materials, undefined, 'Empty course does not introduce needless persistent fields');
let packAttempts = 0;
assert.throws(() => T.importCourse(noMaterials, emptyPack, { idFactory: () => { packAttempts++; return 'beta'; } }), /32/);
assert.equal(packAttempts, 32, 'Fresh IDs cannot reuse even an incoming source ID');

const markdown = T.courseMarkdown(original, 'alpha');
for (const included of ['# Lý thuyết: Môn A', '## Chương 1: Chương một', '## Chương 2: Chương hai', '### Lý thuyết A', '# Đã lưu', 'Định nghĩa **quan trọng**.', '## Tài liệu chung', '### Tổng quan']) assert(markdown.includes(included), included);
for (const excluded of ['private-progress', 'private-notes', '2026-12-10', 'Bí mật B']) assert(!markdown.includes(excluded), excluded);
assert.match(T.courseMarkdown(noMaterials, 'alpha'), /Chưa có tài liệu lý thuyết đã lưu/);
assert.throws(() => T.courseMarkdown(original, 'absent'), /Môn học/);
assert.equal(JSON.stringify(original), rawOriginal, 'All transfer helpers keep the source library unchanged');

// Selection export never widens to the whole subject or leaks another subject.
const selectedLibrary = L.clone(original);
selectedLibrary.questions.push({ ...L.clone(original.questions[0]), id: 'q-a-two', chapter: 2, question: '=SUM(1,2)', topic: '+Nhóm mới' });
const selectedRaw = JSON.stringify(selectedLibrary);
const selectedCSV = T.exportQuestions(selectedLibrary, { subjectId: 'alpha', questionIds: ['q-a-two'] });
const selectedReport = T.analyzeQuestions(selectedLibrary, { subjectId: 'alpha', text: selectedCSV, skipDuplicates: false });
assert.equal(selectedReport.rows.length, 1);
assert.equal(selectedReport.rows[0].question.question, '=SUM(1,2)');
assert.equal(selectedReport.rows[0].question.topic, '+Nhóm mới');
assert(!selectedCSV.includes('Câu hỏi có dấu?'));
assert(!selectedCSV.includes('Câu hỏi môn B?'));
assert.equal(T.analyzeQuestions(selectedLibrary, { subjectId: 'alpha', text: T.exportQuestions(selectedLibrary, { subjectId: 'alpha', questionIds: ['q-a-two', 'q-a'] }), skipDuplicates: false }).rows[0].question.question, original.questions[0].question, 'Export follows stable library order rather than selection order');
for (const questionIds of [[], null, 'q-a', ['q-a', 'q-a'], ['q-b'], ['gone'], [123], Array(1), Array(T.MAX_ROWS + 1).fill('q-a')]) assert.throws(() => T.exportQuestions(selectedLibrary, { subjectId: 'alpha', questionIds }));
assert.throws(() => T.exportQuestions(selectedLibrary, { subjectId: 'alpha', chapter: 1, questionIds: ['q-a-two'] }), /môn hoặc chương/);
assert.equal(JSON.stringify(selectedLibrary), selectedRaw, 'Selection export leaves the entire library unchanged');
const largeSelectionLibrary = L.clone(original);
largeSelectionLibrary.questions.push(...Array.from({ length: 2000 }, (_, i) => ({ ...L.clone(original.questions[0]), id: 'export-large-' + i, question: 'Câu xuất ' + i })));
assert(T.exportQuestions(largeSelectionLibrary, { subjectId: 'alpha', questionIds: ['q-a'] }).includes('Câu hỏi có dấu?'), 'One selected question exports even if the subject exceeds 2000 questions');
const largeIds = largeSelectionLibrary.questions.filter(q => q.subjectId === 'alpha').map(q => q.id);
assert(T.exportQuestions(largeSelectionLibrary, { subjectId: 'alpha', questionIds: largeIds.slice(0,2000) }).length > 0);
assert.throws(() => T.exportQuestions(largeSelectionLibrary, { subjectId: 'alpha', questionIds: largeIds }));
for (const q of largeSelectionLibrary.questions) if (q.subjectId === 'alpha') q.question = 'ế'.repeat(9000);
assert(T.exportQuestions(largeSelectionLibrary, { subjectId: 'alpha', questionIds: largeIds.slice(0,180) }).length > 0);
assert.throws(() => T.exportQuestions(largeSelectionLibrary, { subjectId: 'alpha', questionIds: largeIds.slice(0,200) }), /5 MiB/, 'UTF-8 byte limit applies to the completed selected CSV');

console.log('PASS transfer: bounded CSV/TSV parsing, row validation, safe lossless CSV including selected IDs, semantic duplicate gates, immutable imports, global ID allocation, content-only course packs and theory Markdown.');
