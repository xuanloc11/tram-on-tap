const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const L = require('../../dist/library');
const H = require('../../dist/library-health');
const T = require('../../dist/study-transfer');

const TYPES = ['missing_explanation', 'missing_source', 'missing_topic', 'duplicate_question', 'chapter_without_questions', 'chapter_without_materials'];
const question = (id, subjectId = 'alpha', chapter = 1, extra = {}) => ({
  id, subjectId, chapter, question: 'Câu hỏi ' + id + '?', options: ['Một', 'Hai', 'Ba', 'Bốn'], answer: 1,
  explanation: 'Giải thích đầy đủ.', source: 'Giáo trình', topic: 'Chủ đề', ...extra
});
const material = (id, subjectId = 'alpha', chapter = 1) => ({
  id, subjectId, chapter, title: 'Bài lý thuyết', content: 'Nội dung đã lưu.', createdAt: 0, updatedAt: 1
});
const library = {
  version: 2,
  subjects: [
    { id: 'alpha', name: 'Môn thứ nhất', chapters: [{ id: 3, title: 'Chương ba' }, { id: 1, title: 'Chương một' }, { id: 5, title: 'Chương trống' }] },
    { id: 'beta', name: 'Môn thứ hai', chapters: [{ id: 1, title: 'Chương một của beta' }] },
    { id: 'empty', name: 'Môn chưa có chương', chapters: [] }
  ],
  // Interleaved subjects and chapters expose accidental global ordering or scope.
  questions: [
    question('q-beta', 'beta'),
    question('q-first', 'alpha', 1, { question: ' \tCâu hỏi \n đầu? ', explanation: undefined, source: undefined, topic: undefined }),
    question('q-complete', 'alpha', 3),
    question('q-second', 'alpha', 1, { question: 'Câu hỏi đầu?', options: ['Ba', 'Hai', 'Bốn', 'Một'], explanation: ' \t ', source: '\n ', topic: '\u00a0\u2003 ' }),
    question('q-third', 'alpha', 1, { question: 'Câu hỏi đầu?' })
  ],
  materials: [material('m-chapter', 'alpha', 3), material('m-general', 'alpha', null), material('m-beta-general', 'beta', null)],
  exams: [], history: [{ private: 'private-history' }], progress: { secret: 'private-progress' }, notes: ['private-notes']
};
const deepFreeze = value => {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) { Object.values(value).forEach(deepFreeze); Object.freeze(value); }
  return value;
};
const original = structuredClone(library), options = deepFreeze({ subjectId: '' });
deepFreeze(library);
assert.equal(L.validate(library), true);
assert.deepEqual(Object.keys(H), ['inspect']);
const report = H.inspect(library, options);
assert.deepEqual(Object.keys(report), ['subjectId', 'totals', 'counts', 'subjects', 'issues']);
assert.equal(report.subjectId, '');
assert.deepEqual(report.totals, { subjects: 3, chapters: 4, questions: 5, materials: 3, issues: 11, affectedQuestions: 3, duplicateGroups: 1 });
assert.deepEqual(report.counts, { missing_explanation: 2, missing_source: 2, missing_topic: 2, duplicate_question: 1, chapter_without_questions: 1, chapter_without_materials: 3 });
assert.deepEqual(report.subjects, [
  { id: 'alpha', name: 'Môn thứ nhất', chapters: 3, questions: 4, materials: 2, issues: 10 },
  { id: 'beta', name: 'Môn thứ hai', chapters: 1, questions: 1, materials: 1, issues: 1 },
  { id: 'empty', name: 'Môn chưa có chương', chapters: 0, questions: 0, materials: 0, issues: 0 }
]);
assert.deepEqual(report.issues.map(issue => issue.id), [
  'missing_explanation:alpha:q-first', 'missing_source:alpha:q-first', 'missing_topic:alpha:q-first',
  'missing_explanation:alpha:q-second', 'missing_source:alpha:q-second', 'missing_topic:alpha:q-second',
  'duplicate_question:alpha:q-first', 'chapter_without_materials:alpha:1',
  'chapter_without_questions:alpha:5', 'chapter_without_materials:alpha:5', 'chapter_without_materials:beta:1'
]);
assert.deepEqual(report.issues[6].questionIds, ['q-first', 'q-second', 'q-third']);
assert.equal(report.issues[0].excerpt, 'Câu hỏi đầu?');
assert.equal(report.issues[0].chapterTitle, 'Chương một');
assert.equal(report.issues[0].subjectName, 'Môn thứ nhất');
assert.equal(report.totals.affectedQuestions, new Set(report.issues.flatMap(issue => issue.questionIds)).size, 'Affected questions count an overlapping union, not suggestions or duplicate members twice');
assert.equal(Object.values(report.counts).reduce((sum, value) => sum + value, 0), report.totals.issues);
assert.equal(new Set(report.issues.map(issue => issue.id)).size, report.issues.length);
for (const issue of report.issues) {
  assert.deepEqual(Object.keys(issue), ['id', 'type', 'subjectId', 'subjectName', 'chapter', 'chapterTitle', 'questionIds', 'title', 'description', 'excerpt']);
  assert(Number.isInteger(issue.chapter) && issue.chapter > 0);
  for (const field of ['title', 'description', 'excerpt']) assert.equal(typeof issue[field], 'string');
  if (issue.type.startsWith('chapter_')) assert.deepEqual(issue.questionIds, []);
}
for (const secret of ['private-history', 'private-progress', 'private-notes']) assert(!JSON.stringify(report).includes(secret));
assert.deepEqual(H.inspect(library), report, 'Repeated runs are deterministic');
assert.deepEqual(library, original, 'Inspection accepts frozen input without any mutation');
assert.deepEqual(options, { subjectId: '' });
const independent = H.inspect(library);
independent.issues[6].questionIds.push('not-in-library'); independent.subjects[0].name = 'changed';
assert.deepEqual(H.inspect(library), report, 'Reports hold no mutable input references or shared cached output');

// Subject totals and affected-question counts are restricted to the explicit scope.
const alpha = H.inspect(library, { subjectId: 'alpha' });
assert.equal(alpha.subjectId, 'alpha');
assert.deepEqual(alpha.totals, { subjects: 1, chapters: 3, questions: 4, materials: 2, issues: 10, affectedQuestions: 3, duplicateGroups: 1 });
assert.deepEqual(alpha.issues, report.issues.filter(issue => issue.subjectId === 'alpha'));
assert.equal(H.inspect(library, { subjectId: 'beta' }).totals.affectedQuestions, 0);
assert.equal(H.inspect(library, { subjectId: 'beta' }).counts.chapter_without_materials, 1, 'General materials contribute to totals without covering a chapter');
assert.deepEqual(H.inspect(library, { subjectId: 'empty' }).totals, { subjects: 1, chapters: 0, questions: 0, materials: 0, issues: 0, affectedQuestions: 0, duplicateGroups: 0 });

// Legacy libraries stay legacy: inspection does not add a materials array.
const legacy = { version: 2, subjects: [{ id: 'legacy', name: 'Môn cũ', chapters: [{ id: 4, title: 'Bốn' }, { id: 2, title: 'Hai' }] }], questions: [], exams: [] };
const legacyBefore = structuredClone(legacy), legacyReport = H.inspect(deepFreeze(legacy));
assert.deepEqual(legacy, legacyBefore);
assert.equal(Object.hasOwn(legacy, 'materials'), false);
assert.deepEqual(legacyReport.issues.map(issue => [issue.type, issue.chapter]), [
  ['chapter_without_questions', 4], ['chapter_without_materials', 4], ['chapter_without_questions', 2], ['chapter_without_materials', 2]
]);
assert.deepEqual(H.inspect({ ...legacy, materials: [] }), legacyReport);
assert.equal(legacyReport.totals.materials, 0);

// Missing, explicitly undefined, empty and Unicode whitespace metadata are suggestions.
for (const value of [undefined, '', '\t \n\r', '\u00a0\u2003\u2028\u2029\ufeff']) {
  const q = question('blank', 'alpha', 1, { explanation: value, source: value, topic: value });
  if (value === undefined) { delete q.explanation; delete q.source; delete q.topic; }
  const data = { version: 2, subjects: [library.subjects[0]], questions: [q], materials: [material('one'), material('three', 'alpha', 3), material('five', 'alpha', 5)], exams: [] };
  const result = H.inspect(data);
  assert.deepEqual(result.issues.filter(issue => issue.questionIds.length).map(issue => issue.type), TYPES.slice(0, 3));
  assert.equal(result.totals.affectedQuestions, 1);
}
const complete = { version: 2, subjects: [{ id: 'alpha', name: 'Môn đầy đủ', chapters: [{ id: 1, title: 'Chương một' }] }], questions: [question('complete')], materials: [material('complete-material')], exams: [] };
assert.deepEqual(H.inspect(complete).counts, Object.fromEntries(TYPES.map(type => [type, 0])));
assert.deepEqual(H.inspect(complete).issues, []);

// Duplicates use exactly StudyTransfer's case-sensitive NFC and whitespace rule.
const prompt = 'Đường đi?', choices = ['Màu đỏ', 'Màu xanh', 'Màu vàng', 'Màu đen'];
const baseQuestion = question('base', 'alpha', 1, { question: prompt, options: choices, answer: 0 });
const duplicates = {
  version: 2, subjects: [
    { id: 'alpha', name: 'Alpha', chapters: [{ id: 1, title: 'Một' }, { id: 2, title: 'Hai' }] },
    { id: 'beta', name: 'Beta', chapters: [{ id: 1, title: 'Một' }] }
  ], exams: [], questions: [
    baseQuestion,
    question('second-group-first', 'alpha', 1, { question: 'Nhóm khác?' }),
    question('reordered', 'alpha', 1, { question: (' \t' + prompt + '\n ').normalize('NFD'), options: ['Màu xanh', 'Màu đen', 'Màu đỏ', 'Màu vàng'].map(value => (' ' + value.replace(' ', '\t ') + ' ').normalize('NFD')), answer: 2, explanation: 'Khác metadata', source: '', topic: '' }),
    question('different-answer', 'alpha', 1, { question: prompt, options: choices, answer: 1 }),
    question('third', 'alpha', 1, { question: prompt, options: choices, answer: 0 }),
    question('different-case', 'alpha', 1, { question: 'đường đi?', options: choices, answer: 0 }),
    question('different-accents', 'alpha', 1, { question: 'Duong di?', options: choices, answer: 0 }),
    question('different-choice', 'alpha', 1, { question: prompt, options: ['Màu đỏ', 'Màu xanh', 'Màu vàng', 'Màu tím'], answer: 0 }),
    question('different-choice-case', 'alpha', 1, { question: prompt, options: ['Màu Đỏ', ...choices.slice(1)], answer: 0 }),
    question('different-chapter', 'alpha', 2, { question: prompt, options: choices, answer: 0 }),
    question('different-subject', 'beta', 1, { question: prompt, options: choices, answer: 0 }),
    question('second-group-last', 'alpha', 1, { question: 'Nhóm khác?' })
  ]
};
const duplicateReport = H.inspect(deepFreeze(duplicates));
const groups = duplicateReport.issues.filter(issue => issue.type === 'duplicate_question');
assert.deepEqual(groups.map(issue => issue.questionIds), [['base', 'reordered', 'third'], ['second-group-first', 'second-group-last']]);
assert.equal(duplicateReport.totals.duplicateGroups, 2);
assert.equal(duplicateReport.counts.duplicate_question, 2, 'A whole group contributes one suggestion');
assert.equal(duplicateReport.totals.affectedQuestions, 5);
assert.equal(H.inspect(duplicates, { subjectId: 'beta' }).counts.duplicate_question, 0);
const transferBase = { ...duplicates, questions: [baseQuestion] };
for (const q of duplicates.questions.filter(q => q.subjectId === 'alpha' && q.id !== 'base')) {
  const csv = T.exportQuestions(duplicates, { subjectId: 'alpha', questionIds: [q.id] });
  const transfer = T.analyzeQuestions(transferBase, { subjectId: 'alpha', text: csv });
  assert.equal(transfer.counts.duplicates, ['reordered', 'third'].includes(q.id) ? 1 : 0, 'StudyTransfer compatibility for ' + q.id);
}

// Excerpts collapse whitespace, stay plain text and never split a surrogate pair.
for (const [prompt, expected] of [
  [' \n Đường \t đi \r\n ', 'Đường đi'],
  ['x'.repeat(240), 'x'.repeat(240)],
  ['x'.repeat(238) + '😀rest', 'x'.repeat(238) + '…'],
  ['x'.repeat(239) + '😀rest', 'x'.repeat(239) + '…'],
  ['😀'.repeat(120), '😀'.repeat(120)],
  ['😀'.repeat(121), '😀'.repeat(119) + '…'],
  ['<script>alert("text")</script> https://example.invalid/', '<script>alert("text")</script> https://example.invalid/']
]) {
  const data = { ...complete, questions: [question('excerpt', 'alpha', 1, { question: prompt, source: '' })] };
  const value = H.inspect(data).issues[0].excerpt;
  assert.equal(value, expected); assert(value.length <= 240); assert(value.isWellFormed());
}

// Validate the complete library first and reject unknown/inherited options visibly.
assert.throws(() => H.inspect(null, { unexpected: true }), /Dữ liệu phải/);
for (const input of [null, [], true, 1, 'alpha', new Date(), new Map(), () => {}, Object.create({ subjectId: 'alpha' }), Object.create(Object.create(null)), new (class Options {})()]) assert.throws(() => H.inspect(library, input), /Bộ lọc/);
for (const input of [{ type: 'all' }, { page: 1 }, { unexpected: true }, { ['__proto__']: true }, { [Symbol('subjectId')]: 'alpha' }]) assert.throws(() => H.inspect(library, input), /không được hỗ trợ/);
const nonEnumerable = {}; Object.defineProperty(nonEnumerable, 'unexpected', { value: true });
assert.throws(() => H.inspect(library, nonEnumerable), /không được hỗ trợ/);
for (const subjectId of [undefined, null, 1, true, [], {}, 'a'.repeat(101)]) assert.throws(() => H.inspect(library, { subjectId }), /Mã môn học/);
for (const subjectId of ['missing', ' alpha', '__proto__', 'constructor']) assert.throws(() => H.inspect(library, { subjectId }), /Môn học/);
assert.deepEqual(H.inspect(library, Object.create(null)), report);
assert.deepEqual(H.inspect(library, vm.runInNewContext('({subjectId:"alpha"})')), alpha, 'Plain cross-realm options work');
for (const change of [
  data => { data.version = 1; },
  data => { data.questions[0].answer = 4; },
  data => { data.questions[0].chapter = 99; },
  data => { data.questions[0].source = null; },
  data => { data.subjects[1].id = data.subjects[0].id; },
  data => { data.materials[0].chapter = 99; },
  data => { data.exams = [{ id: 'bad-exam' }]; }
]) {
  const data = structuredClone(library); change(data); const before = structuredClone(data);
  assert.throws(() => H.inspect(data, { subjectId: 'alpha' }), 'The whole library is validated even when the bad entity is outside the selected subject');
  assert.deepEqual(data, before);
}

// The browser build exports the same API and needs no storage, clock or randomness.
let validations = 0;
const browser = {
  StudyLibrary: { validate(data) { validations++; return L.validate(data); } },
  Date: class { constructor() { throw Error('Clock must not be read'); } },
  Math: Object.assign(Object.create(Math), { random() { throw Error('Randomness must not be read'); } }),
  fetch() { throw Error('Network must not be accessed'); }
};
Object.defineProperty(browser, 'localStorage', { get() { throw Error('Storage must not be accessed'); } });
vm.createContext(browser);
vm.runInContext(fs.readFileSync(require.resolve('../../dist/library-health'), 'utf8'), browser);
assert.deepEqual(Object.keys(browser.StudyLibraryHealth), Object.keys(H));
assert.deepEqual(JSON.parse(JSON.stringify(browser.StudyLibraryHealth.inspect(library))), report);
assert.throws(() => browser.StudyLibraryHealth.inspect(library, { unsupported: true }), /không được hỗ trợ/);
assert.equal(validations, 2, 'Use StudyLibrary.validate on each call, including rejected options');
assert.deepEqual(library, original);
console.log('Library health core tests passed.');
