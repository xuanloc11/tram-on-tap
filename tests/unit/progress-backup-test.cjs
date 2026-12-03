const assert = require('node:assert/strict');
const E = require('../../dist/engine');
const L = require('../../dist/library');
const G = require('../../dist/study-goals');
const B = require('../../dist/bookmarks');
const P = require('../../dist/progress-backup');
const Learning = require('../../dist/learning-state');
require('../../dist/questions-1-2');
require('../../dist/questions-3');
require('../../dist/questions-4-5');
const seedBank = [...globalThis.QUESTION_PART_12, ...globalThis.QUESTION_PART_3, ...globalThis.QUESTION_PART_45];
const clone = value => JSON.parse(JSON.stringify(value));
const library = L.createDefault(seedBank, E.CHAPTERS);
const now = Date.UTC(2026, 10, 30, 12);
function done(seed, subjectId = 'software-testing') {
  const a = E.makeAttempt(library.questions.map(q => ({ ...q, subjectId })), {
    seed, mode: 'practice', chapter: 1, now: now - 120000 + seed, subjectId,
    subjectName: 'Môn học ' + subjectId, chapters: E.CHAPTERS, label: 'Luyện tập ' + seed
  });
  a.status = 'done'; a.finishedAt = a.startedAt + 60000; a.reason = 'manual';
  a.answers[a.questions[0].id] = a.questionSnapshots.find(q => q.id === a.questions[0].id).answer;
  a.flags = [a.questions[1].id]; a.practiceKind = 'mistakes';
  return a;
}
const older = done(1), newer = done(2, 'another-subject');
const source = {
  history: [older, newer],
  goals: { 'software-testing': { questions: 21, minutes: 16 }, 'another-subject': { questions: 500, minutes: 240 } },
  bookmarks: { version: 1, subjects: { 'software-testing': [older.questions[0].id], 'another-subject': ['deleted-question'] } }
};
const beforeSource = clone(source);
const backup = P.create(source, seedBank, now);
assert.equal(backup.format, 'tram-on-tap-progress'); assert.equal(backup.version, 2);
assert.deepEqual(backup.learning, Learning.migrate(source.history, seedBank, now));
assert.equal(backup.exportedAt, new Date(now).toISOString());
assert.deepEqual(backup.history, [newer, older], 'History is newest first without losing snapshots, answers, or flags');
assert.deepEqual(P.validate(JSON.parse(JSON.stringify(backup)), []), backup, 'Snapshot backups do not need the current library');
assert.deepEqual(source, beforeSource, 'Export must not sort or mutate the live history');
const copied = P.validate(backup);
copied.history[0].questionSnapshots[0].question = 'Changed copy'; copied.goals['another-subject'].questions = 1;
copied.bookmarks.subjects['software-testing'].push('changed');
copied.learning.records[0].counters.reviews = 999;
assert.deepEqual(backup.history, [newer, older]); assert.equal(backup.goals['another-subject'].questions, 500);
assert.equal(backup.bookmarks.subjects['software-testing'].length, 1);
assert.notEqual(backup.learning.records[0].counters.reviews, 999);
const modifiedBank = library.questions.map(q => ({ ...q, answer: (q.answer + 1) % 4 }));
assert.deepEqual(E.grade(P.validate(backup).history[1], modifiedBank), E.grade(older, library.questions));

const empty = P.create({ history: [], goals: {}, bookmarks: { version: 1, subjects: {} } }, [], now);
assert.equal(P.validate(empty).history.length, 0);
assert.deepEqual(empty.learning, Learning.empty());
const fifty = P.create({ ...source, history: Array.from({ length: 50 }, (_, i) => ({ ...older, id: 'attempt-' + i })) }, [], now);
assert.equal(fifty.history.length, 50);
const legacy = clone(older);
for (const key of ['questionSnapshots', 'chapterSnapshots', 'chapterCounts', 'subjectId', 'subjectName', 'durationMinutes']) delete legacy[key];
const migrated = P.validate({ ...backup, history: [legacy] }, seedBank).history[0];
assert(E.isValidAttempt(migrated, [])); assert.equal(migrated.subjectId, 'software-testing');
assert.equal(E.grade(migrated, []).score, E.grade(older, []).score);
assert.throws(() => P.validate({ ...backup, history: [legacy] }, []));

function rejectHistory(change) { const bad = clone(backup); change(bad.history[0]); assert.throws(() => P.validate(bad)); }
rejectHistory(a => { a.status = 'active'; });
rejectHistory(a => { delete a.finishedAt; });
rejectHistory(a => { a.finishedAt = a.startedAt - 1; });
rejectHistory(a => { a.finishedAt = Infinity; });
rejectHistory(a => { a.startedAt = 9e15; });
rejectHistory(a => { a.answers[a.questions[0].id] = 4; });
rejectHistory(a => { a.answers.extra = 0; });
rejectHistory(a => { a.questions[0].order = [0, 0, 1, 2]; });
rejectHistory(a => { a.questions[0] = null; });
rejectHistory(a => { a.questionSnapshots[0].answer = -1; });
rejectHistory(a => { a.questionSnapshots[0].options[1] = a.questionSnapshots[0].options[0]; });
rejectHistory(a => { a.questionSnapshots[0].subjectId = 'other'; });
rejectHistory(a => { a.questionSnapshots[0].question = 'x'.repeat(10001); });
rejectHistory(a => { a.chapterSnapshots[0].title = ''; });
rejectHistory(a => { a.chapterCounts[0].count++; });
rejectHistory(a => { a.flags.push(a.flags[0]); });
rejectHistory(a => { a.id = ''; });
for (const invalid of [null, [], {}, library, { ...backup, version: 3 }, { ...backup, format: 'other' }, { ...backup, exportedAt: 'yesterday' }, { ...backup, exportedAt: now }, { ...backup, active: null }, { ...backup, history: null }, { ...backup, history: [older, older] }, { ...fifty, history: [...fifty.history, { ...older, id: '51' }] }, { ...backup, history: [null] }, { ...backup, goals: [] }, { ...backup, goals: { s: { questions: 0, minutes: 1 } } }, { ...backup, goals: { s: { questions: 1, minutes: 241 } } }, { ...backup, bookmarks: { version: 2, subjects: {} } }, { ...backup, bookmarks: { version: 1, subjects: { s: ['q', 'q'] } } }]) {
  assert.throws(() => P.validate(invalid));
}
assert.throws(() => P.validate({ ...backup, goals: Object.fromEntries(Array.from({ length: 1001 }, (_, i) => ['s' + i, { questions: 1, minutes: 1 }])) }));
assert.throws(() => P.create(source, seedBank, NaN));
assert.throws(() => P.validate({ ...backup, history: [{ ...older, extra: 'x'.repeat(P.MAX_BYTES) }] }), /20 MB/);
const special = P.validate({ ...empty, goals: JSON.parse('{"__proto__":{"questions":1,"minutes":1}}'), bookmarks: JSON.parse('{"version":1,"subjects":{"__proto__":["safe"]}}') });
assert.equal(Object.hasOwn(special.goals, '__proto__'), true); assert.equal({}.questions, undefined);

const keys = ['tram-on-tap-v1', 'tram-on-tap-study-goals-v1', 'tram-on-tap-bookmarks-v1'];
function memory(initial = {}, failAt = 0) {
  const values = new Map(Object.entries(initial)); let writes = 0;
  return {
    getItem: key => values.has(key) ? values.get(key) : null,
    setItem(key, value) { if (++writes === failAt) throw Error('Quota'); values.set(key, value); },
    removeItem: key => values.delete(key), snapshot: () => Object.fromEntries(values), get writes() { return writes; }
  };
}
const active = { ...done(3), status: 'active', finishedAt: undefined };
const state = { history: [done(4)], learning: Learning.migrate([done(4)], [], now), active, subjectId: 'current-subject', reviewId: 'old-review' };
const oldState = clone(state);
const initial = { [keys[0]]: JSON.stringify(state), [keys[1]]: '{"old":{"questions":1,"minutes":1}}', [keys[2]]: '{"old":["old-q"]}', unrelated: 'Keep me' };
const storage = memory(initial);
const next = P.restore(backup, { storage, state });
assert.deepEqual(next.history, backup.history); assert.equal(next.reviewId, null);
assert.deepEqual(next.learning, backup.learning);
assert.equal(next.active, active); assert.equal(next.subjectId, 'current-subject'); assert.deepEqual(clone(state), oldState, 'Restore must return new state after persistence');
assert.deepEqual(JSON.parse(storage.getItem(keys[0])), clone(next)); assert.equal(storage.getItem('unrelated'), 'Keep me');
assert.deepEqual(G.createStore(storage).exportData(), backup.goals);
assert.deepEqual(B.createStore({ storage }).exportData(), backup.bookmarks);
const writes = storage.writes;
P.restore(backup, { storage, state: next }); assert.equal(storage.writes, writes, 'An unchanged restore need not rewrite storage');
assert.equal(P.restore(empty, { storage, state: { ...state, active: older } }).active, null, 'A completed active pointer cannot resurrect replaced history');
assert.deepEqual(G.createStore(storage).getGoal('old'), { questions: 20, minutes: 15 }, 'Empty backup clears goals');
assert.deepEqual(B.createStore({ storage }).get('old'), []);
assert.deepEqual(JSON.parse(storage.getItem(keys[0])).learning, Learning.empty(), 'An empty v2 backup explicitly replaces durable learning');

// Version 1 remains strict and deliberately rebuilds only the restored retained history.
const v1 = clone(backup); v1.version = 1; delete v1.learning;
assert.equal(P.validate(v1).version, 1); assert.equal(Object.hasOwn(P.validate(v1), 'learning'), false);
assert.throws(() => P.validate({ ...v1, learning: backup.learning }));
const missingLearning = clone(backup); delete missingLearning.learning;
assert.throws(() => P.validate(missingLearning));
assert.throws(() => P.validate({ ...backup, history: Array(1) }), 'Sparse history cannot serialize into an unvalidated null attempt');
for (const learning of [undefined, null, {}, { ...backup.learning, version: 9 }, { ...backup.learning, records: [null] }]) {
  assert.throws(() => P.validate({ ...backup, learning }));
  assert.throws(() => P.create({ ...source, learning }, seedBank, now), 'An explicit corrupt learning property cannot trigger silent migration');
}
const legacyDestination = { ...state, learning: Learning.applyAttempt(Learning.empty(), done(10, 'destination-only')), settings: { sound: false }, libraryRevision: 42 };
const legacyRestore = P.restore(v1, { storage: memory(), state: legacyDestination, now });
assert.deepEqual(legacyRestore.learning, Learning.migrate(v1.history, [], now));
assert.equal(legacyRestore.learning.records.some(record => record.subjectId === 'destination-only'), false, 'V1 restore must not preserve incompatible destination progress');
assert.equal(legacyRestore.settings, legacyDestination.settings); assert.equal(legacyRestore.libraryRevision, 42);
const emptyV1 = clone(v1); emptyV1.history = [];
assert.deepEqual(P.restore(emptyV1, { storage: memory(), state: legacyDestination, now }).learning, Learning.empty(), 'Empty v1 history explicitly rebuilds empty learning');
assert.equal(P.restore(v1, { storage: memory(), state: { ...legacyDestination, active: { ...active, mode: 'today' } }, now }).active.mode, 'today', 'Restore preserves active Today attempts without restricting mode');
const longHistory = Array.from({ length: 80 }, (_, i) => ({ ...older, id: 'durable-' + i, finishedAt: older.finishedAt + i }));
const longLearning = Learning.migrate(longHistory, [], now);
const fullProgress = P.create({ ...source, history: longHistory.slice(-50), learning: longLearning }, [], now);
assert.equal(fullProgress.history.length, 50); assert.equal(fullProgress.learning.records[0].counters.reviews, 80);
assert.deepEqual(P.restore(P.validate(clone(fullProgress)), { storage: memory(), state, now }).learning, longLearning, 'V2 round-trip preserves progress older than retained history');
assert.deepEqual(P.create({ ...source, learning: longLearning }, [], now).learning, longLearning, 'An explicitly supplied durable state is authoritative');
const invalidCounters = clone(backup); invalidCounters.learning.records[0].counters.correct++;
const corruptionStorage = memory(initial);
assert.throws(() => P.restore(invalidCounters, { storage: corruptionStorage, state, now }));
assert.equal(corruptionStorage.writes, 0); assert.deepEqual(corruptionStorage.snapshot(), initial);
const legacyRollback = memory(initial, 2);
assert.throws(() => P.restore(v1, { storage: legacyRollback, state, now }), /dữ liệu cũ đã được giữ lại/);
assert.deepEqual(legacyRollback.snapshot(), initial, 'A failed v1 rebuild must roll back the previous durable state too');
for (const failAt of [1, 2, 3]) {
  for (const old of [initial, { unrelated: 'Preserve absent keys' }, { ...initial, [keys[1]]: '{corrupt old bytes' }]) {
    const broken = memory(old, failAt);
    assert.throws(() => P.restore(backup, { storage: broken, state }), /dữ liệu cũ đã được giữ lại/);
    assert.deepEqual(broken.snapshot(), old, 'Every successful partial write must roll back exactly');
    assert.deepEqual(clone(state), oldState);
  }
}
const untouched = memory(initial);
assert.throws(() => P.restore({ ...backup, version: 5 }, { storage: untouched, state }));
assert.deepEqual(untouched.snapshot(), initial); assert.equal(untouched.writes, 0);
assert.throws(() => P.restore(backup, { storage: undefined, state }), /bộ nhớ/);
assert.throws(() => P.restore(backup, { storage: { ...untouched, getItem() { throw Error('Blocked'); } }, state }), /bộ nhớ/);
assert.equal(untouched.writes, 0);
let count = 0;
assert.throws(() => P.restore(backup, { storage: { ...untouched, setItem(key, value) { if (++count > 1) throw Error('Blocked'); untouched.setItem(key, value); } }, state }), /hoàn tác/, 'Rollback failure must be reported instead of claiming data is unchanged');
const store = G.createStore(memory()); store.setGoal('s', { questions: 3, minutes: 4 });
const exportedGoals = store.exportData(); exportedGoals.s.questions = 99;
assert.equal(store.getGoal('s').questions, 3, 'Goal exports are immutable copies');
assert.deepEqual(G.normalizeData(store.exportData()), { s: { questions: 3, minutes: 4 } });
console.log('PASS progress backup: strict v1/v2, durable progress beyond 50 attempts, v1 explicit rebuild, immutable snapshots, multi-subject round-trip, legacy migration, corruption rejection before writes, size/timestamp limits, active Today/settings preservation, restore/reload, empty replacement, storage read failures and rollback at every write.');
