const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const PROJECT_ROOT = require('../helpers/project-root.cjs');
const E = require('../../dist/engine');
const Learning = require('../../dist/learning-state');
const Station = require('../../dist/study-station');

const DAY = 86400000;
const now = new Date(2026, 11, 3, 12).getTime();
const clone = value => JSON.parse(JSON.stringify(value));
const subject = (id, examDate) => ({ id, name: 'Môn ' + id, ...(examDate ? { examDate } : {}), chapters: [{ id: 1, title: 'Chương 1' }, { id: 2, title: 'Chương 2' }] });
const question = (id, sid, chapter = 1) => ({ id, subjectId: sid, chapter, question: 'Nội dung ' + id, options: ['A', 'B', 'C', 'D'], answer: 0 });
const material = (id, sid, chapter) => ({ id, subjectId: sid, chapter, title: 'Lý thuyết ' + id, content: '# Ý chính', createdAt: 1, updatedAt: 1 });
const library = {
  version: 2,
  subjects: [subject('a'), subject('b', '2026-12-04'), { id: 'c', name: 'Chỉ lý thuyết', chapters: [] }, { id: 'd', name: 'Trống', chapters: [] }],
  questions: [question('a1', 'a'), question('a2', 'a'), question('a3', 'a', 2), question('b1', 'b')],
  exams: [{ id: 'exam-a', subjectId: 'a', name: 'Đề A', durationMinutes: 15, seed: 1, chapterCounts: [{ chapterId: 1, count: 1 }] }],
  materials: [material('ma', 'a', 1), material('mg', 'a', null), material('mb', 'b', 1), material('mc', 'c', null)]
};
let attemptNumber = 0;
function completed(q, at, answer, course = library.subjects.find(s => s.id === q.subjectId)) {
  const attempt = E.makeAttempt([q], { seed: ++attemptNumber, mode: 'practice', chapter: q.chapter, now: at - 60000, subjectId: course.id, subjectName: course.name, chapters: course.chapters });
  attempt.id = 'station-attempt-' + attemptNumber;
  attempt.status = 'done'; attempt.finishedAt = at;
  if (answer !== undefined) attempt.answers[q.id] = answer;
  return attempt;
}
let learning = Learning.empty();
const apply = (q, at, answer, course) => { const attempt = completed(q, at, answer, course); learning = Learning.applyAttempt(learning, attempt, library.questions); return attempt; };
// A skipped-only question overlaps due + wrong + unanswered; another correct question is upcoming.
const skipped = apply(library.questions[0], now - 60000, undefined);
apply(library.questions[1], now - 30000, 0);
apply(library.questions[3], now - DAY * 3, 1);
const input = { library, learning, history: [], now };
const before = JSON.stringify(input);
const data = Station.summarize(input);
assert.deepEqual(data.totals, { subjects: 4, questions: 4, materials: 4, due: 2, wrong: 2, unseen: 2 });
const [a, b, c, d] = data.subjects;
assert.deepEqual([a.due, a.wrong, a.unseen, a.answered, a.correct, a.coverage, a.accuracy], [1, 1, 2, 1, 1, 33, 50]);
assert.equal(a.action, 'scheduled');
assert.equal(a.examCount, 1);
assert.equal(a.materialCount, 2);
assert.equal(a.generalMaterialCount, 1);
assert.deepEqual(a.generalMaterials, [{ id: 'mg', title: 'Lý thuyết mg' }]);
assert.deepEqual(a.chapters[0].materials, [{ id: 'ma', title: 'Lý thuyết ma' }]);
assert.equal(a.chapters[1].action, 'unseen');
assert.equal(a.nextDueAt, new Date(2026, 11, 4).getTime());
assert.equal(b.examDays, 1);
assert.equal(b.examState, 'upcoming');
assert.equal(c.action, 'materials');
assert.equal(c.generalMaterialCount, 1);
assert.deepEqual(c.chapters, []);
assert.equal(d.action, 'setup');
assert.deepEqual(data.priorities.map(row => row.id), ['a', 'b', 'c', 'd']);
assert.equal(JSON.stringify(input), before, 'projection must never write to input');
assert.deepEqual(Station.summarize(input), data, 'fixed time produces deterministic output');
data.subjects[0].chapters[0].materials[0].title = 'detached';
assert.equal(library.materials[0].title, 'Lý thuyết ma');

// A next step for one chapter must not borrow due counts from another chapter.
const journeyLearning = [
  completed(library.questions[0], now - 30000, 0),
  completed(library.questions[1], now - 20000, 0),
  completed(library.questions[2], now - 10000, 1)
].reduce((state, attempt) => Learning.applyAttempt(state, attempt, library.questions), Learning.empty());
const journey = Station.summarize({ ...input, learning: journeyLearning }).subjects[0];
assert.equal(journey.due, 1);
assert.equal(journey.chapters[0].action, 'practice');
assert.equal(journey.chapters[0].due, 0);
assert.equal(journey.chapters[0].reason, 'Đã trả lời toàn bộ câu hỏi hiện có. Có thể luyện củng cố hoặc đọc lại lý thuyết.');
assert.notEqual(journey.chapters[0].reason, journey.reason);
assert.equal(journey.chapters[1].reason, '1 câu đã đến hạn ôn lại.');

// Durability survives the 50-attempt history cap; history is never used in place of learning.
const longHistory = Array.from({ length: 60 }, (_, i) => completed(library.questions[2], now - (i + 1) * 60000, 0));
const withoutHistory = Station.summarize(input);
assert.deepEqual(Station.summarize({ ...input, history: longHistory.slice(0, 50) }), withoutHistory);
const changed = clone(library);
changed.questions[0].question += ' đã sửa';
const edited = Station.summarize({ ...input, library: changed, history: [skipped] });
assert.equal(edited.subjects[0].due, 0);
assert.equal(edited.subjects[0].wrong, 0);
assert.equal(edited.subjects[0].unseen, 2, 'edited content is new, and the old record must not bleed in');
const moved = clone(library);
moved.questions[0].chapter = 2;
const movedData = Station.summarize({ ...input, library: moved });
assert.equal(movedData.subjects[0].chapters[1].wrong, 1, 'chapter changes retain current-content progress');
assert.equal(movedData.subjects[0].chapters[0].wrong, 0);

// Future records, deleted subjects, and active answers do not create committed study evidence.
const future = Learning.applyAttempt(learning, completed(library.questions[2], now + DAY, 1), library.questions);
const removedCourse = subject('removed');
const removedQuestion = question('removed-question', 'removed');
const orphaned = Learning.applyAttempt(future, completed(removedQuestion, now - 1000, 1, removedCourse), [removedQuestion]);
assert.deepEqual(Station.summarize({ ...input, learning: orphaned }), withoutHistory);
const active = E.makeAttempt([library.questions[2]], { mode: 'practice', chapter: 2, seed: 5, now, subjectId: 'a', subjectName: 'A', chapters: library.subjects[0].chapters });
active.answers.a3 = 0;
assert.deepEqual(Station.summarize({ ...input, active }), withoutHistory);
const exactDue = clone(learning);
exactDue.records.find(row => row.id === 'a2').dueAt = now;
assert.equal(Station.summarize({ ...input, learning: exactDue }).subjects[0].due, 2, 'dueAt equal now is due');

// Unavailable progress must remain unknown; never show zeros or trust a history fallback.
const blocked = Station.summarize({ ...input, learning: { corrupt: true }, history: [skipped], progressAvailable: false });
assert.equal(blocked.progressAvailable, false);
for (const row of blocked.subjects.flatMap(s => [s, ...s.chapters])) {
  for (const name of ['due', 'wrong', 'unseen', 'answered', 'correct', 'coverage', 'accuracy', 'nextDueAt']) assert.equal(row[name], null, name);
  assert.match(row.reason, /Chưa đọc được tiến độ/, 'subject and chapter reasons must explicitly preserve unknown progress');
}
assert.deepEqual(blocked.totals, { subjects: 4, questions: 4, materials: 4, due: null, wrong: null, unseen: null });
assert.equal(blocked.subjects[0].action, 'practice');
assert.equal(blocked.subjects[2].action, 'materials');
assert.throws(() => Station.summarize({ ...input, learning: {} }), /Tiến độ/);
assert.throws(() => Station.summarize({ ...input, learning: undefined }), /Tiến độ/);
assert.throws(() => Station.summarize({ ...input, now: NaN }), /Ngày/);
assert.throws(() => Station.summarize({ ...input, now: 8640000000000001 }), /Ngày/);
assert.throws(() => Station.summarize({ ...input, progressAvailable: 'false' }), /Trạng thái/);
assert.throws(() => Station.summarize({ ...input, library: { ...library, questions: [question('invalid', 'absent')] } }), /môn học/);
assert.equal(JSON.stringify(input), before, 'failure and unknown-progress paths are atomic');
const noMaterials = clone(library); delete noMaterials.materials;
assert.equal(Station.summarize({ ...input, library: noMaterials }).totals.materials, 0, 'legacy libraries and absent material tags remain valid');

// Priority must not let an exam deadline hide due work or promote an expired exam.
const rankLibrary = {
  version: 2,
  subjects: [subject('expired', '2026-12-02'), subject('soon', '2026-12-04'), subject('today', '2026-12-03'), subject('due'), subject('tie')],
  questions: ['expired', 'soon', 'today', 'due', 'tie'].map(id => question('q-' + id, id)), exams: []
};
const rankLearning = Learning.applyAttempt(Learning.empty(), completed(rankLibrary.questions[3], now - 1000, 1, rankLibrary.subjects[3]), rankLibrary.questions);
const ranked = Station.summarize({ library: rankLibrary, learning: rankLearning, now });
assert.deepEqual(ranked.priorities.map(s => s.id), ['due', 'today', 'soon', 'expired', 'tie']);
assert.equal(ranked.subjects[0].examState, 'past');
assert.equal(ranked.subjects[0].examDays, -1);
assert.equal(ranked.subjects[2].examState, 'today');
assert.equal(ranked.subjects[2].examDays, 0);

// Run under a DST zone as well as the app's common timezone; a 23-hour day is one calendar day.
const dateScript = `const assert=require('node:assert/strict');const S=require('./dist/study-station');const L=require('./dist/learning-state');const mk=(date)=>({version:2,subjects:[{id:'s',name:'S',examDate:date,chapters:[]}],questions:[],exams:[]});for(const [now,date,want] of [[new Date(2026,2,7,23,30).getTime(),'2026-03-09',2],[new Date(2026,10,1,0,30).getTime(),'2026-11-02',1],[new Date(2026,11,3,23,59).getTime(),'2026-12-03',0]])assert.equal(S.summarize({library:mk(date),learning:L.empty(),now}).subjects[0].examDays,want);`;
for (const tz of ['America/New_York', 'Asia/Saigon']) {
  const child = spawnSync(process.execPath, ['-e', dateScript], { cwd: PROJECT_ROOT, env: { ...process.env, TZ: tz }, encoding: 'utf8' });
  assert.equal(child.status, 0, tz + ': ' + child.stderr);
}
console.log('PASS study station: cross-subject durable projections, chapter materials, overlapping review states, unknown progress, stable priorities and local calendar dates.');
