const assert = require('node:assert/strict');
const E = require('../../dist/engine');
const Learning = require('../../dist/learning-state');
const Schedule = require('../../dist/review-schedule');
const clone = value => JSON.parse(JSON.stringify(value));
const subject = { id: 's', name: 'Môn học', chapters: [{ id: 1, title: 'Chương 1' }, { id: 2, title: 'Chương 2' }] };
const bank = Array.from({ length: 3 }, (_, i) => ({ subjectId: subject.id, id: 'q' + i, chapter: 1, question: 'Câu hỏi ' + i, options: ['a', 'b', 'c', 'd'], answer: i }));
const at = (day, hour = 12) => new Date(2026, 8, 1 + day, hour).getTime();
const midnight = day => new Date(2026, 8, 1 + day).getTime();
const now = at(100);
let seed = 1;
function attempt(questions = [bank[0]], time = at(0), result = 'correct', course = subject) {
  const a = E.makeAttempt(questions, { seed: seed++, mode: 'practice', chapter: questions[0].chapter, subjectId: course.id, subjectName: course.name, chapters: course.chapters, now: time - 60000 });
  a.status = 'done'; a.finishedAt = time;
  for (const q of a.questionSnapshots) if (result !== 'unanswered') a.answers[q.id] = result === 'correct' ? q.answer : (q.answer + 1) % 4;
  return a;
}
const get = (learning, question = bank[0], subjectId = subject.id) => Learning.get(learning, subjectId, question);
function memory(initial = {}) {
  const values = new Map(Object.entries(initial)), calls = [];
  return { calls, getItem: key => values.get(key) ?? null, setItem(key, value) { calls.push([key, value]); values.set(key, value); } };
}

assert.deepEqual(Learning.empty(), { version: 1, algorithmVersion: 1, historyMigrated: true, records: [] });
assert.deepEqual(Learning.validate(Learning.empty()), Learning.empty());
assert.equal(get(Learning.empty()), null);
const initialAttempt = attempt(), initial = Learning.applyAttempt(Learning.empty(), initialAttempt);
assert.deepEqual(get(initial).counters, { correct: 1, wrong: 0, unanswered: 0, reviews: 1 });
assert.deepEqual([get(initial).stage, get(initial).dueAt, get(initial).lastReviewedAt], [1, midnight(1), at(0)]);
assert.deepEqual(Learning.applyAttempt(initial, clone(initialAttempt)), initial, 'An exact completion retry is a no-op');
const detached = get(initial); detached.options[0] = 'changed'; detached.counters.correct = 100;
assert.equal(get(initial).options[0], 'a'); assert.equal(get(initial).counters.correct, 1);
const validated = Learning.validate(initial); validated.records[0].counters.correct = 200;
assert.equal(get(initial).counters.correct, 1, 'Validation returns a detached copy');

const history = [];
let learning = Learning.empty();
for (const [day, hour, result] of [[0, 8, 'correct'], [0, 11, 'correct'], [1, 8, 'correct'], [2, 8, 'correct'], [3, 8, 'correct'], [4, 8, 'correct'], [5, 8, 'correct'], [5, 9, 'wrong'], [5, 10, 'correct'], [5, 11, 'correct'], [6, 8, 'unanswered'], [6, 9, 'correct']]) {
  const a = attempt([bank[0]], at(day, hour), result); history.push(a);
  learning = Learning.applyAttempt(learning, a);
  const legacy = Schedule.summarize({ bank, history, subject, now }).questions[0], record = get(learning);
  assert.deepEqual([record.stage, record.dueAt, record.lastReviewedAt, record.correct], [legacy.stage, legacy.dueAt, legacy.lastReviewedAt, legacy.correct], 'Durable scheduling matches the existing same-day advancement/reset rules');
}
assert.deepEqual(get(learning).counters, { correct: 10, wrong: 1, unanswered: 1, reviews: 12 });
assert.equal(get(learning).stage, 1);
assert.deepEqual(Learning.migrate([...history].reverse(), [], now), learning);
assert.deepEqual(Learning.migrate(history, [], now), Learning.migrate(history, [], now), 'Repeated migration is deterministic');
const snapshot = JSON.stringify(learning), historySnapshot = JSON.stringify(history);
Learning.applyAttempt(learning, history[0]); Learning.get(learning, subject.id, bank[0]); Learning.migrate(history, [], now);
assert.equal(JSON.stringify(learning), snapshot); assert.equal(JSON.stringify(history), historySnapshot, 'Pure APIs must preserve snapshots and live progress');

const sameTimeLow = { ...attempt([bank[0]], at(20), 'wrong'), id: 'a-tie' };
const sameTimeHigh = { ...attempt([bank[0]], at(20), 'correct'), id: 'z-tie' };
const ties = Learning.migrate([sameTimeHigh, sameTimeLow], [], now);
assert.deepEqual(ties, Learning.migrate([sameTimeLow, sameTimeHigh], [], now), 'Equal timestamps use a deterministic lexical ID tie-break');
assert.equal(get(ties).correct, true); assert.equal(get(ties).counters.reviews, 2);
assert.deepEqual(Learning.applyAttempt(ties, sameTimeLow), ties, 'Late equal-time delivery below the high-water mark cannot recount or rewind progress');
assert.deepEqual(Learning.applyAttempt(ties, sameTimeHigh), ties);
const previousTimezone = process.env.TZ;
try {
  process.env.TZ = 'America/New_York';
  const beforeDst = new Date(2026, 2, 5, 12).getTime(), crossingDst = new Date(2026, 2, 6, 12).getTime();
  const dstLearning = Learning.migrate([attempt([bank[0]], beforeDst), attempt([bank[0]], crossingDst)], [], now);
  const dstDue = new Date(2026, 2, 9).getTime();
  assert.equal(get(dstLearning).dueAt, dstDue, 'Due dates use calendar midnight across daylight-saving transitions');
  assert.equal(dstDue - crossingDst, 59 * 60 * 60 * 1000, 'The three-day interval crosses a 23-hour local day');
  const sameDstDay = Learning.migrate([attempt([bank[0]], new Date(2026, 2, 8, 1).getTime()), attempt([bank[0]], new Date(2026, 2, 8, 20).getTime())], [], now);
  assert.equal(get(sameDstDay).stage, 1, 'A clock change cannot allow two advancements on the same local date');
  process.env.TZ = 'Asia/Ho_Chi_Minh';
  assert.deepEqual(Learning.validate(clone(dstLearning)), dstLearning, 'Stored due timestamps remain valid after moving to another timezone');
} finally {
  if (previousTimezone === undefined) delete process.env.TZ; else process.env.TZ = previousTimezone;
}
const newest = attempt([bank[0]], at(30));
const latestLearning = Learning.applyAttempt(initial, newest);
assert.deepEqual(Learning.applyAttempt(latestLearning, initialAttempt), latestLearning, 'Old retries remain idempotent after newer reviews');
const partlyOld = attempt([bank[0], bank[1]], at(10), 'wrong');
const filled = Learning.applyAttempt(latestLearning, partlyOld);
assert.deepEqual(get(filled), get(latestLearning)); assert.equal(get(filled, bank[1]).counters.reviews, 1, 'An old completion can initialize an identity with no newer review');

for (const patch of [{ id: 'different-id' }, { question: 'Nội dung mới' }, { options: ['e', 'f', 'g', 'h'] }, { options: ['b', 'a', 'c', 'd'] }, { answer: 3 }]) {
  const edited = { ...bank[0], ...patch };
  assert.equal(get(initial, edited), null, 'Every grading-content field is part of the identity');
  const both = Learning.applyAttempt(initial, attempt([edited], at(1), 'wrong'));
  assert.equal(both.records.length, 2); assert.equal(get(both).correct, true); assert.equal(get(both, edited).correct, false, 'Old content records survive edits');
}
assert.deepEqual(get(initial, { ...bank[0], chapter: 2, explanation: 'Mới', source: 'Mới', topic: 'Mới', level: 'Vận dụng' }), get(initial), 'Metadata and chapter moves preserve progress');
const other = { ...subject, id: 'other', name: 'Môn khác' }, foreign = { ...bank[0], subjectId: other.id };
assert.equal(get(initial, foreign, other.id), null); assert.equal(get(initial, foreign), null);
const isolated = Learning.applyAttempt(initial, attempt([foreign], at(1), 'wrong', other));
assert.equal(get(isolated).correct, true); assert.equal(get(isolated, foreign, other.id).correct, false);
const beforeGrade = E.grade(initialAttempt, []);
const editedBank = bank.map(q => ({ ...q, answer: (q.answer + 1) % 4, question: 'Đã thay đổi' }));
assert.deepEqual(E.grade(initialAttempt, editedBank), beforeGrade, 'Historical grading always uses the immutable snapshot');

const storage = memory();
let state = { history: [], active: null, subjectId: subject.id, reviewId: null, settings: { sound: false } };
const attempts = [];
for (let i = 0; i < 80; i++) {
  const a = attempt([bank[i ? 1 : 0]], at(i), i % 3 === 0 ? 'wrong' : i % 3 === 1 ? 'unanswered' : 'correct');
  attempts.push(a);
  const oldState = clone(state);
  const next = Learning.commitAttempt({ storage, state, attempt: a, now });
  assert.deepEqual(state, oldState, 'Committing must not mutate the previous live state');
  assert.equal(storage.calls.length, i + 1, 'Each completion writes one combined state value');
  state = next;
}
assert.equal(state.history.length, 50); assert.equal(state.history.some(a => a.id === attempts[0].id), false);
assert.deepEqual(state.settings, { sound: false }); assert.equal(get(state.learning).counters.reviews, 1);
assert.equal(get(state.learning, bank[1]).counters.reviews, 79);
assert.deepEqual(state.learning, Learning.migrate(attempts, [], now), 'All available history is migrated even beyond 50 attempts');
const reloaded = JSON.parse(storage.getItem('tram-on-tap-v1'));
assert.deepEqual(Learning.validate(reloaded.learning), state.learning);
assert.deepEqual(Learning.applyAttempt(reloaded.learning, attempts[0]), state.learning, 'Evicted completion retries stay idempotent after serialization');
assert.deepEqual(Learning.applyAttempt(reloaded.learning, attempts[20]), state.learning);
const reloadedNext = Learning.prepareAttempt(reloaded, attempts.at(-1), [], now);
assert.deepEqual(reloadedNext.learning, state.learning, 'Reload must validate saved learning, without replaying retained history');
assert.equal(reloadedNext.history.length, 50);
const previousHistory = [attempts[4], attempts[70], attempts[3]];
const preservedOrder = Learning.prepareAttempt({ ...state, history: previousHistory }, initialAttempt, [], now);
assert.equal(preservedOrder.history[0].id, initialAttempt.id, 'The explicitly completed attempt opens first even if older stored history has a later timestamp');
assert.deepEqual(preservedOrder.history.slice(1), previousHistory, 'Completion must preserve earlier immutable snapshots and their existing order');
const durable = Schedule.summarize({ bank, subject, now, learning: reloaded.learning });
assert.equal(durable.reviewed, 2); assert.equal(durable.questions[0].correct, false);
assert.equal(Schedule.summarize({ bank, subject, now, history: state.history }).questions[0].lastReviewedAt, null, 'Only the legacy fallback loses evicted history');

const invalidAttempts = [null, { ...initialAttempt, status: 'active' }, { ...initialAttempt, finishedAt: initialAttempt.startedAt - 1 }, { ...initialAttempt, finishedAt: Infinity }, { ...initialAttempt, questionSnapshots: [null] }, { ...initialAttempt, answers: { q0: 4 } }];
for (const value of invalidAttempts) assert.throws(() => Learning.applyAttempt(initial, value));
const future = attempt([bank[2]], now + 1), corrupt = clone(initialAttempt); corrupt.questionSnapshots[0].options[1] = 'a';
const available = Learning.migrate([null, { ...initialAttempt, status: 'active' }, future, corrupt, initialAttempt, clone(initialAttempt)], [], now);
assert.deepEqual(available, initial, 'Migration uses only valid, completed, non-future, distinct attempts');
assert.throws(() => Learning.validateAttempt(future, [], now));
assert.throws(() => Learning.migrate(null)); assert.throws(() => Learning.migrate([], [], NaN));
const legacyBank = Array.from({ length: 12 }, (_, i) => ({ ...bank[0], id: 'legacy-' + i, subjectId: 'software-testing' }));
const legacy = attempt(legacyBank, at(0), 'correct', { id: 'software-testing', name: 'Cũ', chapters: E.CHAPTERS });
for (const key of ['questionSnapshots', 'chapterSnapshots', 'chapterCounts', 'subjectId', 'subjectName', 'durationMinutes']) delete legacy[key];
assert.equal(Learning.migrate([legacy], [], now).records.length, 0);
assert.equal(Learning.migrate([legacy], legacyBank, now).records.length, 12, 'Only an available original bank can upgrade genuine legacy attempts');

for (const value of [undefined, null, [], {}, { ...initial, version: 2 }, { ...initial, algorithmVersion: 2 }, { ...initial, historyMigrated: false }, { ...initial, records: {} }, { ...initial, records: [null] }, { ...initial, records: [...initial.records, ...initial.records] }, { ...initial, extra: true }]) assert.throws(() => Learning.validate(value));
function rejectRecord(change) { const bad = clone(initial); change(bad.records[0]); assert.throws(() => Learning.validate(bad)); }
for (const change of [r => { r.stage = 6; }, r => { r.stage = 0; }, r => { r.stage = 1.5; }, r => { r.dueAt = null; }, r => { r.dueAt = r.lastReviewedAt; }, r => { r.lastReviewedAt = Infinity; }, r => { r.lastAttemptId = ''; }, r => { r.correct = null; }, r => { r.lastAdvancedDay = '2026-2-30'; }, r => { r.lastAdvancedDay = null; }, r => { r.subjectId = '__proto__'; }, r => { r.options[1] = r.options[0]; }, r => { r.answer = 4; }, r => { r.counters.wrong = -1; }, r => { r.counters.reviews++; }, r => { r.counters.correct = 0.5; }, r => { r.counters.reviews = Number.MAX_SAFE_INTEGER + 1; }, r => { r.counters.extra = 0; }, r => { r.extra = true; }]) rejectRecord(change);
const wrong = Learning.applyAttempt(initial, attempt([bank[0]], at(2), 'wrong'));
for (const change of [r => { r.stage = 1; }, r => { r.lastAdvancedDay = '2026-9-3'; }, r => { r.dueAt++; }, r => { r.counters = { correct: 1, wrong: 0, unanswered: 0, reviews: 1 }; }]) {
  const bad = clone(wrong); change(bad.records[0]); assert.throws(() => Learning.validate(bad));
}
const maxed = clone(initial); maxed.records[0].counters.correct = maxed.records[0].counters.reviews = Number.MAX_SAFE_INTEGER;
assert.deepEqual(Learning.validate(maxed), maxed);
assert.throws(() => Learning.applyAttempt(maxed, newest), /giới hạn/);
assert.equal(maxed.records[0].counters.reviews, Number.MAX_SAFE_INTEGER);

const live = { ...state, active: { ...newest, status: 'active' } }, oldLive = clone(live), oldBytes = JSON.stringify(live);
let failedWrites = 0;
assert.throws(() => Learning.commitAttempt({ storage: { setItem() { failedWrites++; throw new Error('Quota'); } }, state: live, attempt: newest, now }), /Quota/);
assert.equal(failedWrites, 1); assert.deepEqual(live, oldLive, 'A failed write must preserve the live active attempt, history, progress, and settings');
assert.throws(() => Learning.commitAttempt({ storage: undefined, state: live, attempt: newest, now }));
const untouched = memory({ 'tram-on-tap-v1': oldBytes });
for (const value of [null, undefined, { ...initial, version: 99 }]) {
  const badState = { ...live, learning: value };
  assert.throws(() => Learning.commitAttempt({ storage: untouched, state: badState, attempt: newest, now }));
  assert.equal(untouched.getItem('tram-on-tap-v1'), oldBytes); assert.equal(untouched.calls.length, 0, 'Corrupt durable progress cannot be silently replaced');
}
assert.throws(() => Learning.commitAttempt({ storage: untouched, state: live, attempt: future, now }));
const cyclic = { ...live }; cyclic.settings = cyclic;
assert.throws(() => Learning.commitAttempt({ storage: untouched, state: cyclic, attempt: newest, now }), /circular/i);
assert.equal(untouched.calls.length, 0, 'Serialization must complete before storage is touched');
assert.deepEqual(live, oldLive);
console.log('PASS durable learning: calendar scheduling parity, exact content identity, metadata/subject isolation, immutable snapshots, complete counters beyond 50 attempts, deterministic migration, duplicate/out-of-order delivery, serialization/reload, strict corruption rejection, safe-integer overflow, and one-write atomic completion failures.');
