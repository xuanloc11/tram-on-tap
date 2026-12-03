const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const L = require('../../dist/library');
const B = require('../../dist/question-batch');

const question = (id, subjectId, chapter, extra = {}) => ({ id, subjectId, chapter, question: 'Nội dung ' + id + '?', options: ['Đúng', 'Sai', 'Khác', 'Chưa rõ'], answer: 0, explanation: 'Giải thích ' + id, source: 'Nguồn ' + id, topic: 'Chủ đề A', level: 'Cơ bản', metadata: { tags: ['Giữ lại'], score: 2 }, ...extra });
const original = {
  version: 2,
  subjects: [
    { id: 'alpha', name: 'Môn A', code: 'A', examDate: '2026-12-10', chapters: [{ id: 1, title: 'Chương một', color: 'sage' }, { id: 2, title: 'Chương hai' }, { id: 3, title: 'Chương ba' }] },
    { id: 'beta', name: 'Môn B', chapters: [{ id: 1, title: 'Chương một B' }] }
  ],
  questions: [question('q-a1', 'alpha', 1), question('q-a2', 'alpha', 1), question('q-a3', 'alpha', 1, { level: 'Vận dụng' }), question('q-a4', 'alpha', 2), question('q-a5', 'alpha', 2), question('q-a6', 'alpha', 3, { topic: '' }), question('q-b1', 'beta', 1), question('q-b2', 'beta', 1)],
  exams: [
    { id: 'exam-a1', subjectId: 'alpha', name: 'Đề giữ chương một', durationMinutes: 10, seed: 1, chapterCounts: [{ chapterId: 1, count: 2 }] },
    { id: 'exam-a2', subjectId: 'alpha', name: 'Đề giữ hai chương', description: 'Không tự sửa', durationMinutes: 20, seed: 2, chapterCounts: [{ chapterId: 1, count: 2 }, { chapterId: 2, count: 2 }], presetNumber: 1 },
    { id: 'exam-b', subjectId: 'beta', name: 'Đề môn B', durationMinutes: 15, seed: 3, chapterCounts: [{ chapterId: 1, count: 2 }] }
  ],
  materials: [{ id: 'material-a', subjectId: 'alpha', chapter: 1, title: 'Tài liệu', content: '# Giữ nguyên', createdAt: 10, updatedAt: 20, tags: ['Lý thuyết'] }],
  progress: { 'q-a1': { seen: 3, correct: 2 }, 'q-a6': 'Giữ lịch sử sau khi xóa' }, history: ['Lượt làm đề'], notes: { pinned: ['q-a1'] }, extra: { nested: ['Dữ liệu mở rộng'] }
};
const snapshot = JSON.stringify(original);
const options = (operation, questionIds = ['q-a1'], extra = {}) => ({ subjectId: 'alpha', operation, questionIds, ...extra });
const freshIds = () => { let count = 0; return kind => kind + '-copy-' + (++count); };
const unchanged = () => assert.equal(JSON.stringify(original), snapshot, 'Source library stays unchanged');
const assertPreserved = next => {
  for (const key of ['version', 'subjects', 'exams', 'materials', 'progress', 'history', 'notes', 'extra']) assert.deepEqual(next[key], original[key], key + ' is preserved');
  assert.deepEqual(next.questions.filter(item => item.subjectId === 'beta'), original.questions.filter(item => item.subjectId === 'beta'));
  assert.equal(L.validate(next), true);
  unchanged();
};
assert.equal(L.validate(original), true);
assert.deepEqual(Object.keys(B).sort(), ['analyze', 'apply']);

// The browser UMD has no DOM or storage dependency and exposes the same contract.
const browser = { StudyLibrary: L };
const source = fs.readFileSync(require.resolve('../../dist/question-batch.js'), 'utf8');
vm.runInNewContext(source, browser);
assert.deepEqual(Object.keys(browser.StudyQuestionBatch).sort(), Object.keys(B).sort());
assert.equal(browser.StudyQuestionBatch.analyze(original, options('copy', ['q-a1'], { chapter: 1 })).canApply, true);
assert.throws(() => browser.StudyQuestionBatch.apply(original, options('copy', ['q-a1'], { chapter: 1 })), /mã an toàn/);
unchanged();

// Chapter previews report all affected totals in existing chapter order, including mixed origins.
assert.deepEqual(B.analyze(original, options('move', ['q-a6', 'q-a1'], { chapter: 2 })), {
  operation: 'move', selectedCount: 2, changedCount: 2,
  chapterChanges: [{ chapterId: 1, title: 'Chương một', before: 3, after: 2 }, { chapterId: 2, title: 'Chương hai', before: 2, after: 4 }, { chapterId: 3, title: 'Chương ba', before: 1, after: 0 }],
  blockedExams: [], canApply: true
});
const mixedOrigins = B.analyze(original, options('move', ['q-a4', 'q-a1'], { chapter: 2 }));
assert.equal(mixedOrigins.selectedCount, 2);
assert.equal(mixedOrigins.changedCount, 1, 'Already-targeted questions do not count as changed');
assert.deepEqual(mixedOrigins.chapterChanges.map(item => [item.chapterId, item.before, item.after]), [[1, 3, 2], [2, 2, 3]]);
assert.deepEqual(B.analyze(original, options('copy', ['q-a1', 'q-a4'], { chapter: 3 })).chapterChanges, [{ chapterId: 3, title: 'Chương ba', before: 1, after: 3 }]);
unchanged();

// Removing two individually safe questions is checked as one combined selection.
for (const operation of ['move', 'delete']) {
  const extra = operation === 'move' ? { chapter: 3 } : {};
  assert.equal(B.analyze(original, options(operation, ['q-a1'], extra)).canApply, true);
  assert.equal(B.analyze(original, options(operation, ['q-a2'], extra)).canApply, true);
  const report = B.analyze(original, options(operation, ['q-a1', 'q-a2'], extra));
  assert.equal(report.canApply, false);
  assert.equal(report.changedCount, 2);
  assert.deepEqual(report.blockedExams, [
    { id: 'exam-a1', name: 'Đề giữ chương một', chapterId: 1, required: 2, available: 1 },
    { id: 'exam-a2', name: 'Đề giữ hai chương', chapterId: 1, required: 2, available: 1 }
  ]);
  assert.throws(() => B.apply(original, options(operation, ['q-a1', 'q-a2'], extra)), error => {
    assert.match(error.message, /Đề giữ chương một/); assert.match(error.message, /Đề giữ hai chương/); assert.deepEqual(error.report, report); return true;
  });
}
const multiChapterBlock = B.analyze(original, options('delete', ['q-a1', 'q-a2', 'q-a4']));
assert.deepEqual(multiChapterBlock.blockedExams.map(item => [item.id, item.chapterId, item.available]), [['exam-a1', 1, 1], ['exam-a2', 1, 1], ['exam-a2', 2, 1]]);
unchanged();

// A move/delete at the exact exam minimum succeeds, preserving definitions and learning data.
const moved = B.apply(original, options('move', ['q-a1', 'q-a6'], { chapter: 2 }));
assert.deepEqual(moved.report, B.analyze(original, options('move', ['q-a1', 'q-a6'], { chapter: 2 })));
assert.deepEqual(moved.library.questions.map(item => [item.id, item.chapter]), [['q-a1', 2], ['q-a2', 1], ['q-a3', 1], ['q-a4', 2], ['q-a5', 2], ['q-a6', 2], ['q-b1', 1], ['q-b2', 1]]);
for (const item of moved.library.questions) assert.deepEqual({ ...item, chapter: original.questions.find(old => old.id === item.id).chapter }, original.questions.find(old => old.id === item.id));
assertPreserved(moved.library);
const deleted = B.apply(original, options('delete', ['q-a3', 'q-a6']));
assert.equal(deleted.report.changedCount, 2);
assert.deepEqual(deleted.library.questions, original.questions.filter(item => !['q-a3', 'q-a6'].includes(item.id)));
assert.deepEqual(deleted.library.progress, original.progress, 'Delete never prunes progress records');
assertPreserved(deleted.library);

// Updates retain IDs, content, answers, arbitrary metadata, and chapter totals.
const updateOptions = options('update', ['q-a1', 'q-a3'], { level: 'Vận dụng', topic: '  Chủ đề mới  ' });
const updated = B.apply(original, updateOptions);
assert.equal(updated.report.changedCount, 2);
assert.deepEqual(updated.report.chapterChanges, []);
assert.deepEqual(updated.report.blockedExams, []);
assert.deepEqual(updated.library.questions[0], { ...original.questions[0], level: 'Vận dụng', topic: 'Chủ đề mới' });
assert.deepEqual(updated.library.questions[2], { ...original.questions[2], topic: 'Chủ đề mới' });
assert.deepEqual(updated.library.questions[1], original.questions[1]);
assert.equal(updateOptions.topic, '  Chủ đề mới  ', 'Options are not normalized in place');
assertPreserved(updated.library);
const cleared = B.apply(original, options('update', ['q-a1'], { topic: ' \t\n ' }));
assert(!Object.hasOwn(cleared.library.questions[0], 'topic'), 'Empty topic clears the optional property');
const noTopic = L.clone(original); delete noTopic.questions[0].topic;
assert.equal(B.analyze(noTopic, options('update', ['q-a1'], { topic: '' })).changedCount, 0);
const noLevel = L.clone(original); delete noLevel.questions[0].level;
assert.equal(B.apply(noLevel, options('update', ['q-a1'], { level: 'Cơ bản' })).library.questions[0].level, 'Cơ bản');
delete noLevel.questions[1].level; delete noLevel.questions[1].topic;
const levelOnly = B.apply(noLevel, options('update', ['q-a1', 'q-a2'], { level: 'Cơ bản' })).library;
assert.equal(levelOnly.questions[0].topic, original.questions[0].topic);
assert(!Object.hasOwn(levelOnly.questions[1], 'topic'), 'Unspecified topic remains absent during a level-only update');
assert.equal(B.analyze(original, options('update', ['q-a1', 'q-a3'], { level: 'Cơ bản' })).changedCount, 1);
assert.equal(B.apply(original, options('update', ['q-a1'], { topic: 'x'.repeat(200) })).library.questions[0].topic.length, 200);
assertPreserved(cleared.library);

// No-op previews cannot be applied and carry a useful report on their errors.
for (const selection of [options('move', ['q-a1'], { chapter: 1 }), options('update', ['q-a1'], { level: 'Cơ bản' }), options('update', ['q-a1'], { topic: '  Chủ đề A  ' }), options('update', ['q-a6'], { topic: '' })]) {
  const report = B.analyze(original, selection);
  assert.equal(report.changedCount, 0); assert.equal(report.canApply, false); assert.deepEqual(report.chapterChanges, []);
  assert.throws(() => B.apply(original, selection), error => { assert.match(error.message, /Không có câu hỏi nào cần thay đổi/); assert.deepEqual(error.report, report); return true; });
}
unchanged();

// Copies keep all content/metadata, append in library order, and allocate globally fresh IDs.
const copied = B.apply(original, options('copy', ['q-a4', 'q-a1'], { chapter: 3 }), { idFactory: freshIds() });
assert.equal(copied.report.changedCount, 2);
assert.deepEqual(copied.library.questions.slice(0, original.questions.length), original.questions);
assert.deepEqual(copied.library.questions.slice(-2), [{ ...original.questions[0], id: 'question-copy-1', chapter: 3 }, { ...original.questions[3], id: 'question-copy-2', chapter: 3 }]);
assert.notEqual(copied.library.questions.at(-1).options, original.questions[3].options);
assert.notEqual(copied.library.questions.at(-1).metadata, original.questions[3].metadata);
copied.library.questions.at(-1).metadata.tags.push('Chỉ bản sao');
assert.deepEqual(original.questions[3].metadata.tags, ['Giữ lại']);
copied.library.questions.at(-1).metadata.tags.pop();
assertPreserved(copied.library);
assert.equal(B.apply(original, options('copy', ['q-a1'], { chapter: 1 }), { idFactory: freshIds() }).library.questions.at(-1).chapter, 1, 'Same-chapter copy remains a real addition');
assert.match(B.apply(original, options('copy', ['q-a1'], { chapter: 3 })).library.questions.at(-1).id, /^question-[a-f0-9-]+$/);
let attempts = 0;
const candidates = ['alpha', 'q-a1', 'exam-a1', 'material-a', '__proto__', 'constructor', 'prototype', '', 'not valid', 'fresh-1', 'fresh-1', 'fresh-2'];
const collisions = B.apply(original, options('copy', ['q-a1', 'q-a2'], { chapter: 3 }), { idFactory: kind => { assert.equal(kind, 'question'); attempts++; return candidates.shift(); } });
assert.equal(attempts, 12);
assert.deepEqual(collisions.library.questions.slice(-2).map(item => item.id), ['fresh-1', 'fresh-2']);
attempts = 0;
assert.throws(() => B.apply(original, options('copy', ['q-a1'], { chapter: 3 }), { idFactory: () => { attempts++; return 'alpha'; } }), /32/);
assert.equal(attempts, 32);
assert.throws(() => B.apply(original, options('copy', ['q-a1'], { chapter: 3 }), { idFactory: 'invalid' }), /Bộ tạo mã/);
let allocated = false;
assert.throws(() => B.apply(original, options('move', ['q-a1', 'q-a2'], { chapter: 3 }), { idFactory: () => { allocated = true; return 'not-used'; } }), /thiếu câu hỏi/);
assert.equal(allocated, false, 'Blocked actions do not call a factory');
const entropyBrowser = { StudyLibrary: L, crypto: { getRandomValues: bytes => { bytes.fill(7); return bytes; } } };
vm.runInNewContext(source, entropyBrowser);
assert.match(entropyBrowser.StudyQuestionBatch.apply(original, options('copy', ['q-a1'], { chapter: 3 })).library.questions.at(-1).id, /^question-[a-f0-9]{32}$/);
assert.throws(() => entropyBrowser.StudyQuestionBatch.apply(original, options('copy', ['q-a1', 'q-a2'], { chapter: 3 })), /32/, 'Repeated browser entropy never creates duplicate IDs');
const browserCollisions = L.clone(original), collisionUuid = '00000000-0000-4000-8000-000000000000';
browserCollisions.materials[0].id = 'question-' + collisionUuid;
const uuidCandidates = [collisionUuid, collisionUuid, '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000002'];
let uuidAttempts = 0;
const uuidBrowser = { StudyLibrary: L, crypto: { randomUUID: () => { uuidAttempts++; return uuidCandidates.shift(); } } };
vm.runInNewContext(source, uuidBrowser);
const uuidCopied = uuidBrowser.StudyQuestionBatch.apply(browserCollisions, options('copy', ['q-a1', 'q-a2'], { chapter: 3 })).library;
assert.equal(uuidAttempts, 5);
assert.deepEqual(Array.from(uuidCopied.questions.slice(-2), item => item.id), ['question-00000000-0000-4000-8000-000000000001', 'question-00000000-0000-4000-8000-000000000002']);
unchanged();

// Commit always checks the latest library/selection instead of trusting an earlier preview.
const oldSelection = options('delete', ['q-a1']);
assert.equal(B.analyze(original, oldSelection).canApply, true);
const latest = L.clone(original); latest.questions = latest.questions.filter(item => item.id !== 'q-a2');
assert.equal(L.validate(latest), true);
assert.throws(() => B.apply(latest, oldSelection), /thiếu câu hỏi/);
const removed = L.clone(original); removed.questions = removed.questions.filter(item => item.id !== 'q-a1');
assert.throws(() => B.apply(removed, options('copy', ['q-a1'], { chapter: 2 })), /không còn tồn tại/);

// Malformed, foreign, stale, duplicate, oversized, and operation-inapplicable inputs fail closed.
const invalidOptions = [
  undefined, null, [], 'move', {},
  options('other'), options('MOVE'), { ...options('delete'), subjectId: 'missing' }, { ...options('delete'), subjectId: '__proto__' },
  options('delete', []), options('delete', ['q-a1', 'q-a1']), options('delete', ['missing']), options('delete', ['q-b1']), options('delete', ['q-a1', 'q-b1']),
  options('delete', 'q-a1'), options('delete', [null]), options('delete', ['__proto__']), options('delete', ['a'.repeat(101)]), options('delete', Array(2)),
  options('delete', Array.from({ length: 2001 }, (_, i) => 'q-' + i)),
  options('move'), options('copy'), options('move', ['q-a1'], { chapter: 0 }), options('move', ['q-a1'], { chapter: 1.5 }), options('copy', ['q-a1'], { chapter: '2' }), options('copy', ['q-a1'], { chapter: 4 }),
  options('move', ['q-a1'], { chapter: 2, level: 'Cơ bản' }), options('copy', ['q-a1'], { chapter: 2, topic: '' }),
  options('update'), options('update', ['q-a1'], { level: undefined }), options('update', ['q-a1'], { level: 'Khó' }), options('update', ['q-a1'], { level: ' Cơ bản ' }),
  options('update', ['q-a1'], { topic: null }), options('update', ['q-a1'], { topic: 'x'.repeat(201) }), options('update', ['q-a1'], { topic: undefined }),
  options('update', ['q-a1'], { topic: 'Mới', chapter: 2 }), options('delete', ['q-a1'], { chapter: 2 }), options('delete', ['q-a1'], { level: 'Cơ bản' }), options('delete', ['q-a1'], { topic: '' }),
  options('delete', ['q-a1'], { allowPartial: true }), options('update', ['q-a1'], { topic: '', [Symbol('unknown')]: true })
];
for (const invalid of invalidOptions) {
  assert.throws(() => B.analyze(original, invalid));
  assert.throws(() => B.apply(original, invalid));
  unchanged();
}
const inherited = Object.create(options('delete'));
assert.throws(() => B.analyze(original, inherited), /Mã môn học/);
const inheritedSparseIds = ['q-a1']; inheritedSparseIds.length = 2;
Object.setPrototypeOf(inheritedSparseIds, Object.assign(Object.create(Array.prototype), { 1: 'q-a2' }));
assert.throws(() => B.analyze(original, options('delete', inheritedSparseIds)), /Mã câu hỏi/, 'Inherited array indexes cannot turn sparse selections into valid IDs');
for (const invalidLibrary of [null, {}, { ...original, version: 1 }, { ...original, questions: [...original.questions, original.questions[0]] }, { ...original, questions: original.questions.filter(item => item.chapter !== 1) }]) {
  assert.throws(() => B.analyze(invalidLibrary, options('delete')));
  assert.throws(() => B.apply(invalidLibrary, options('delete')));
}
const large = L.clone(original);
large.questions.push(...Array.from({ length: 2000 }, (_, i) => question('large-' + i, 'alpha', 3)));
assert.equal(B.analyze(large, options('copy', large.questions.slice(-2000).map(item => item.id), { chapter: 1 })).selectedCount, 2000);
const noMaterials = L.clone(original); delete noMaterials.materials;
assert(!Object.hasOwn(B.apply(noMaterials, options('copy', ['q-a1'], { chapter: 2 }), { idFactory: freshIds() }).library, 'materials'));
const freeze = value => { if (value && typeof value === 'object') { Object.freeze(value); Object.values(value).forEach(freeze); } return value; };
const frozen = freeze(L.clone(original));
assert.equal(B.apply(frozen, options('update', ['q-a1'], { topic: 'Mới' })).library.questions[0].topic, 'Mới');
unchanged();

console.log('PASS question batch: strict scoped selections, combined exam safeguards, immutable move/copy/update/delete, preserved content/progress/materials/exams, fresh global IDs, bounded allocation, and browser entropy safety.');
