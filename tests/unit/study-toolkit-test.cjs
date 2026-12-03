const assert = require('node:assert/strict');
const Toolkit = require('../../dist/study-toolkit.js');
const Engine = require('../../dist/engine.js');
const Learning = require('../../dist/learning-state.js');

const clone = value => JSON.parse(JSON.stringify(value));
const pinnableTools = ['random', 'flash', 'recall', 'custom', 'notes', 'collections', 'focus', 'pomodoro', 'streak', 'activity', 'goal', 'trend', 'topics', 'levels', 'compare', 'calendar', 'csv', 'print', 'preferences', 'backup'];
const minute = 60000;
const now = new Date(2026, 11, 3, 12).getTime();
const day = (offset, hour = 10) => new Date(2026, 11, 3 + offset, hour).getTime();
const subject = { id: 's1', name: 'Môn thử', chapters: [{ id: 1, title: 'Chương một' }, { id: 2, title: 'Chương hai' }] };
const first = { id: 'q1', subjectId: 's1', chapter: 1, topic: 'Phân vùng', level: 'Cơ bản', question: 'Điểm đúng tại biên?', options: ['Đúng', 'Sai', 'Khác', 'Khác nữa'], answer: 0, explanation: 'Ôn lại phân vùng tương đương', source: 'Tài liệu lớp' };
const second = { id: 'q2', subjectId: 's1', chapter: 2, topic: 'Luồng', level: 'Vận dụng', question: 'Câu hai?', options: ['A', 'B', 'C', 'D'], answer: 2 };
const third = { ...clone(first), id: 'q3', question: 'Câu ba?' };
delete third.topic; delete third.level; delete third.explanation; delete third.source;
const foreignSubject = { ...subject, id: 's2', name: 'Môn khác' };
const foreign = { ...clone(first), id: 'foreign', subjectId: foreignSubject.id };
const bank = [first, second, third, foreign];
let seed = 1;
function done(questions = [first], at = now, result = 'correct', course = subject) {
  const a = Engine.makeAttempt(questions, { seed: seed++, now: at - minute, subjectId: course.id, subjectName: course.name, chapters: course.chapters, chapterCounts: course.chapters.map(c => ({ chapterId: c.id, count: questions.filter(q => q.chapter === c.id).length })).filter(c => c.count), durationMinutes: 5 });
  a.status = 'done'; a.finishedAt = at;
  for (const q of a.questionSnapshots) if (result !== 'blank') a.answers[q.id] = result === 'correct' ? q.answer : (q.answer + 1) % 4;
  return a;
}
function memory(initial = {}) {
  const values = new Map(Object.entries(initial));
  return { values, writes: [], failRead: false, failWrite: false,
    getItem(key) { if (this.failRead) throw Error('Read unavailable'); return values.get(key) ?? null; },
    setItem(key, value) { if (this.failWrite) throw Error('Quota exceeded'); this.writes.push([key, value]); values.set(key, value); }
  };
}
function newStore(storage = memory()) { return Toolkit.createStore({ storage, now }); }

// Local edits survive reload and remain isolated by subject. Returned values are detached.
const storage = memory(), store = newStore(storage);
assert.equal(store.error, null); assert.equal(storage.writes.length, 0, 'Opening a clean store must not write');
assert.deepEqual(store.data.preferences.pinnedTools, [], 'A clean store starts without pinned tools');
store.saveNote('s1', '  Ôn lại phân vùng tương đương  ', 'q1');
const noteId = store.data.notes[0].id;
assert.equal(store.data.notes[0].text, 'Ôn lại phân vùng tương đương');
store.saveNote('s2', 'Ghi chú môn hai');
assert.throws(() => store.saveNote('s2', 'Sửa nhầm môn', null, noteId), /Không tìm/);
store.saveNote('s1', 'Ghi chú đã sửa', null, noteId);
store.remove('notes', 's2', noteId);
assert.equal(store.data.notes.length, 2, 'Another subject cannot remove this note');
assert.equal(store.data.notes.find(n => n.id === noteId).questionId, null);
store.setWeeklyGoal('s1', 8); store.setWeeklyGoal('s2', 3); store.setWeeklyGoal('s1', 12);
assert.deepEqual(store.data.weeklyGoals, [{ subjectId: 's2', target: 3 }, { subjectId: 's1', target: 12 }]);
store.saveCollection('s1', '  Bộ câu biên  ', ['q1', 'q3', 'q1']);
const collectionId = store.data.collections[0].id;
assert.deepEqual(store.data.collections[0].questionIds, ['q1', 'q3']);
assert.equal(store.data.collections[0].name, 'Bộ câu biên');
store.remove('collections', 's2', collectionId);
assert.equal(store.data.collections.length, 1);
const pins = ['notes', 'flash', 'focus'];
store.setPreferences({ pinnedTools: pins });
pins.push('backup');
assert.deepEqual(store.data.preferences.pinnedTools, ['notes', 'flash', 'focus'], 'Pin updates detach the caller array and preserve user order');
store.setPreferences({ theme: 'dark', reading: 'large', compact: true });
assert.deepEqual(store.data.preferences.pinnedTools, ['notes', 'flash', 'focus'], 'Changing other preferences keeps pinned tools');
const backup = store.exportData(), expectedStore = store.data, reloaded = newStore(storage);
assert.deepEqual(reloaded.data, expectedStore);
const detached = store.data; detached.notes[0].text = 'External mutation'; detached.collections[0].questionIds.push('foreign');
detached.preferences.pinnedTools.push('calendar');
backup.preferences.theme = 'light'; backup.preferences.pinnedTools.reverse();
assert.deepEqual(store.data, expectedStore, 'Readers and exports cannot mutate live state');
const restoredStorage = memory(), restored = newStore(restoredStorage);
restored.importData(JSON.parse(JSON.stringify(expectedStore)));
assert.deepEqual(restored.data.notes, expectedStore.notes);
assert.deepEqual(restored.data.collections, expectedStore.collections);
assert.deepEqual(restored.data.preferences, expectedStore.preferences);
assert.deepEqual(newStore(restoredStorage).data, restored.data);

// Existing v1 backups have no pin field; reading upgrades in memory without rewriting storage.
const legacyBackup = clone(expectedStore); delete legacyBackup.preferences.pinnedTools;
const legacyRaw = JSON.stringify(legacyBackup), legacyStorage = memory({ [Toolkit.KEY]: legacyRaw });
const legacyStore = newStore(legacyStorage);
assert.equal(legacyStore.error, null);
assert.deepEqual(legacyStore.data, { ...legacyBackup, preferences: { ...legacyBackup.preferences, pinnedTools: [] } });
assert.equal(legacyStore.raw, legacyRaw); assert.equal(legacyStorage.writes.length, 0);
assert.equal(Object.hasOwn(legacyBackup.preferences, 'pinnedTools'), false, 'Normalization never mutates the old backup');
legacyStore.setPreferences({ compact: false });
assert.deepEqual(newStore(legacyStorage).data.preferences, { ...legacyBackup.preferences, compact: false, pinnedTools: [] });
const legacyTarget = newStore(); legacyTarget.setPreferences({ pinnedTools: ['backup'] });
legacyTarget.importData(legacyBackup);
assert.deepEqual(legacyTarget.data.preferences, { ...legacyBackup.preferences, pinnedTools: [] }, 'Restoring an old backup replaces the pin list with the compatible empty default');
assert.equal(legacyTarget.data.version, 1); assert.equal(legacyTarget.data.format, 'tram-on-tap-toolkit');
assert.deepEqual(legacyTarget.data.notes, legacyBackup.notes);
const allPinsBackup = clone(expectedStore); allPinsBackup.preferences.pinnedTools = [...pinnableTools];
const normalizedPins = Toolkit.normalize(allPinsBackup);
assert.deepEqual(normalizedPins.preferences.pinnedTools, pinnableTools, 'All 20 recognized tool IDs are accepted');
normalizedPins.preferences.pinnedTools.pop();
assert.deepEqual(allPinsBackup.preferences.pinnedTools, pinnableTools, 'Normalization detaches pin arrays');

// Invalid imports and failed writes must preserve both in-memory and persistent data.
const invalidPins = [undefined, null, 'notes', {}, ['notes', 'notes'], ['unknown'], ['constructor'], ['Notes'], [1], [null], Array(1), [...pinnableTools, 'notes']];
const invalid = [null, [], {}, { ...expectedStore, version: 99 }, { ...expectedStore, updatedAt: -1 },
  { ...expectedStore, preferences: { ...expectedStore.preferences, theme: 'system' } },
  { ...expectedStore, preferences: { ...expectedStore.preferences, compact: 'true' } },
  ...invalidPins.map(pinnedTools => ({ ...expectedStore, preferences: { ...expectedStore.preferences, pinnedTools } })),
  { ...expectedStore, notes: [{ ...expectedStore.notes[0], text: ' ' }] },
  { ...expectedStore, notes: [{ ...expectedStore.notes[0], id: '__proto__' }] },
  { ...expectedStore, notes: [{ ...expectedStore.notes[0], subjectId: 'constructor' }] },
  { ...expectedStore, notes: [{ ...expectedStore.notes[0], questionId: '' }] },
  { ...expectedStore, notes: [expectedStore.notes[0], expectedStore.notes[0]] },
  { ...expectedStore, notes: Array(201).fill(expectedStore.notes[0]) },
  { ...expectedStore, collections: [{ ...expectedStore.collections[0], questionIds: ['q1', 'q1'] }] },
  { ...expectedStore, collections: Array(51).fill(expectedStore.collections[0]) },
  { ...expectedStore, weeklyGoals: [{ subjectId: 's1', target: 0 }] },
  { ...expectedStore, weeklyGoals: [{ subjectId: 's1', target: 501 }] },
  { ...expectedStore, weeklyGoals: [{ subjectId: 's1', target: 2 }, { subjectId: 's1', target: 3 }] },
  { ...expectedStore, timers: { ...expectedStore.timers, focus: { ...expectedStore.timers.focus, phase: 'break' } } },
  { ...expectedStore, timers: { ...expectedStore.timers, focus: { ...expectedStore.timers.focus, running: true, endsAt: null } } },
  { ...expectedStore, timers: { ...expectedStore.timers, focus: { ...expectedStore.timers.focus, remainingMs: 25 * minute + 1 } } },
  { ...expectedStore, timers: { ...expectedStore.timers, pomodoro: { ...expectedStore.timers.pomodoro, minutes: 10 } } }
];
const unchanged = store.raw, writeCount = storage.writes.length;
for (const payload of invalid) {
  assert.throws(() => store.importData(payload), /không hợp lệ/);
  assert.deepEqual(store.data, expectedStore); assert.equal(store.raw, unchanged);
  assert.equal(storage.getItem(Toolkit.KEY), unchanged); assert.equal(storage.writes.length, writeCount);
}
const oversized = Toolkit.empty(now);
oversized.collections = Array.from({ length: 3 }, (_, index) => ({ id: 'collection-' + index, subjectId: 's1', name: 'Large', questionIds: Array.from({ length: 10000 }, (_, n) => 'q' + String(n).padStart(5, '0') + 'x'.repeat(90)) }));
assert(new TextEncoder().encode(JSON.stringify(oversized)).length > Toolkit.MAX_BYTES);
assert.throws(() => store.importData(oversized), /không hợp lệ/);
storage.failWrite = true;
assert.throws(() => store.saveNote('s1', 'Must not disappear'), /Quota/);
assert.deepEqual(store.data, expectedStore); assert.equal(store.raw, unchanged);
storage.failWrite = false;
store.saveNote('s1', 'Can retry after freeing storage');
assert.equal(store.data.notes.length, 3);
for (const invoke of [() => store.saveNote('s1', ''), () => store.saveNote('s1', 'x'.repeat(2001)), () => store.saveCollection('s1', 'Empty', []), () => store.setWeeklyGoal('s1', 1.5), () => store.setPreferences({ reading: 'tiny' })]) assert.throws(invoke);

// Pin updates and restores use the same validate-before-write and atomic persistence contract.
const pinStorage = memory(), pinStore = newStore(pinStorage);
pinStore.setPreferences({ pinnedTools: pinnableTools, theme: 'dark' });
const pinBefore = pinStore.data, pinRaw = pinStore.raw, pinWrites = pinStorage.writes.length;
for (const pinnedTools of invalidPins) {
  assert.throws(() => pinStore.setPreferences({ pinnedTools }), /không hợp lệ/);
  assert.deepEqual(pinStore.data, pinBefore); assert.equal(pinStore.raw, pinRaw);
  assert.equal(pinStorage.getItem(Toolkit.KEY), pinRaw); assert.equal(pinStorage.writes.length, pinWrites);
}
pinStorage.failWrite = true;
const replacementPins = clone(pinBefore); replacementPins.preferences.pinnedTools = ['calendar', 'csv'];
for (const invoke of [() => pinStore.setPreferences({ pinnedTools: ['print'] }), () => pinStore.importData(replacementPins)]) {
  assert.throws(invoke, /Quota/);
  assert.deepEqual(pinStore.data, pinBefore); assert.equal(pinStore.raw, pinRaw);
  assert.equal(pinStorage.getItem(Toolkit.KEY), pinRaw); assert.equal(pinStorage.writes.length, pinWrites);
}
pinStorage.failWrite = false;
pinStore.setPreferences({ pinnedTools: [] });
assert.deepEqual(newStore(pinStorage).data.preferences, { ...pinBefore.preferences, pinnedTools: [] }, 'Clearing pins persists without resetting other preferences');

// Corrupt/unavailable storage is blocked until a valid restore, and never silently erased.
const corruptStorage = memory({ [Toolkit.KEY]: '{broken-json' }), corrupt = newStore(corruptStorage);
assert(corrupt.error); assert.equal(corrupt.raw, '{broken-json');
assert.throws(() => corrupt.saveNote('s1', 'Blocked'), /Không đọc/); assert.throws(() => corrupt.exportData());
assert.equal(corruptStorage.writes.length, 0);
corrupt.importData(expectedStore);
assert.equal(corrupt.error, null); assert.deepEqual(corrupt.data.notes, expectedStore.notes);
assert.equal(newStore(corruptStorage).error, null);
const unavailableStorage = memory(); unavailableStorage.failRead = true;
const unavailable = newStore(unavailableStorage);
assert(unavailable.error); assert.throws(() => unavailable.timerAction('focus', 'start', 25, now));
assert.equal(unavailableStorage.writes.length, 0);
assert(Toolkit.createStore({ now }).error, 'Missing browser storage reports an error');

// A stale tab cannot overwrite newer notes, preferences, or a restore from another tab.
const shared = memory(), tabA = newStore(shared), tabB = newStore(shared);
tabA.setPreferences({ pinnedTools: ['notes', 'focus'] });
tabA.saveNote('s1', 'Saved in another tab');
const latestRaw = shared.getItem(Toolkit.KEY), staleData = tabB.data;
for (const invoke of [() => tabB.saveNote('s1', 'Stale note'), () => tabB.setPreferences({ theme: 'dark' }), () => tabB.setPreferences({ pinnedTools: ['calendar', 'csv'] }), () => tabB.importData(expectedStore)]) assert.throws(invoke, /cửa sổ khác/);
assert.equal(shared.getItem(Toolkit.KEY), latestRaw); assert.deepEqual(tabB.data, staleData);
const freshTab = newStore(shared); freshTab.saveNote('s1', 'After reload');
assert.equal(freshTab.data.notes.length, 2);
assert.deepEqual(freshTab.data.preferences.pinnedTools, ['notes', 'focus'], 'Stale updates cannot erase pins saved in another tab');

// Focus timers resume the remaining duration, and transitions write only once.
const clockStorage = memory(), clock = newStore(clockStorage);
clock.timerAction('focus', 'reset', 1, now); clock.timerAction('focus', 'start', 1, now);
assert.equal(clock.getTimer('focus', now + 10_000).remainingMs, 50_000);
clock.timerAction('focus', 'pause', 1, now + 10_000);
const clockReloaded = newStore(clockStorage), later = now + 2 * 60 * minute;
assert.deepEqual([clockReloaded.getTimer('focus', later).running, clockReloaded.getTimer('focus', later).remainingMs], [false, 50_000]);
clockReloaded.timerAction('focus', 'start', 1, later);
assert.equal(clockReloaded.data.timers.focus.endsAt, later + 50_000);
const writesBeforeTick = clockStorage.writes.length;
clockReloaded.syncTimers(later + 49_999); assert.equal(clockStorage.writes.length, writesBeforeTick);
clockReloaded.syncTimers(later + 50_000);
assert.deepEqual([clockReloaded.data.timers.focus.running, clockReloaded.data.timers.focus.remainingMs, clockReloaded.data.timers.focus.cycles], [false, 0, 1]);
clockReloaded.syncTimers(later + 500_000); assert.equal(clockStorage.writes.length, writesBeforeTick + 1);
clockReloaded.timerAction('focus', 'start', 1, later + 500_000);
assert.equal(clockReloaded.getTimer('focus', later + 500_000).remainingMs, minute);
assert.deepEqual(clockReloaded.data.timers.pomodoro, Toolkit.empty(now).timers.pomodoro, 'Focus actions never affect Pomodoro');
for (const args of [['other', 'start', 25, now], ['focus', 'other', 25, now], ['focus', 'reset', 0, now], ['focus', 'reset', 121, now], ['focus', 'start', 25, NaN]]) assert.throws(() => clock.timerAction(...args));

const pomoStorage = memory(), pomo = newStore(pomoStorage);
pomo.timerAction('pomodoro', 'start', 25, now);
assert.equal(pomo.getTimer('pomodoro', now + 25 * minute - 1).remainingMs, 1);
assert.deepEqual([pomo.getTimer('pomodoro', now + 25 * minute).phase, pomo.getTimer('pomodoro', now + 25 * minute).remainingMs], ['break', 5 * minute]);
assert.equal(pomo.data.timers.pomodoro.phase, 'focus', 'Reading a clock is pure');
const pomoReloaded = newStore(pomoStorage); pomoReloaded.syncTimers(now + 26 * minute);
assert.deepEqual([pomoReloaded.data.timers.pomodoro.phase, pomoReloaded.getTimer('pomodoro', now + 26 * minute).remainingMs], ['break', 4 * minute]);
pomoReloaded.timerAction('pomodoro', 'pause', 25, now + 26 * minute);
pomoReloaded.timerAction('pomodoro', 'start', 25, now + 60 * minute);
assert.equal(pomoReloaded.data.timers.pomodoro.endsAt, now + 64 * minute);
pomoReloaded.syncTimers(now + 64 * minute);
assert.deepEqual([pomoReloaded.data.timers.pomodoro.phase, pomoReloaded.data.timers.pomodoro.running, pomoReloaded.data.timers.pomodoro.remainingMs, pomoReloaded.data.timers.pomodoro.cycles], ['focus', false, 25 * minute, 1]);
pomoReloaded.timerAction('pomodoro', 'start', 25, now + 65 * minute);
newStore(pomoStorage).syncTimers(now + 365 * minute);
assert.equal(newStore(pomoStorage).data.timers.pomodoro.cycles, 2, 'A closed tab completes one started cycle, without inventing unattended sessions');

// Shared selectors compose exact filters and never pull a collection from another subject.
const collections = expectedStore.collections;
const select = filters => Toolkit.selectQuestions({ bank, subject, filters, collections, bookmarks: ['q1', 'foreign'] }).map(q => q.id);
assert.deepEqual(select({}), ['q1', 'q2', 'q3']);
assert.deepEqual(select({ query: 'diem dung tai bien' }), ['q1']);
assert.deepEqual(select({ query: 'tuong duong' }), ['q1']);
assert.deepEqual(select({ query: 'tai lieu lop' }), ['q1']);
assert.deepEqual(select({ query: 'khac nua' }), ['q1', 'q3']);
assert.deepEqual(select({ chapter: '2', topic: 'Luồng', level: 'Vận dụng' }), ['q2']);
assert.deepEqual(select({ savedOnly: true }), ['q1']);
assert.deepEqual(select({ topic: '~none', level: '~none' }), ['q3']);
assert.deepEqual(select({ collection: collectionId }), ['q1', 'q3']);
assert.deepEqual(select({ collection: collectionId, savedOnly: true }), ['q1']);
assert.deepEqual(select({ collection: 'missing' }), []);
assert.deepEqual(Toolkit.selectQuestions({ bank, subject: foreignSubject, filters: { collection: collectionId }, collections }), []);

// Custom exams use only the selected subject pool, validate, and keep immutable grading snapshots.
const examBank = Array.from({ length: 8 }, (_, i) => ({ ...clone(i % 2 ? second : first), id: 'exam-' + i, question: 'Câu đề ' + i }));
const examOptions = { bank: [...examBank, foreign], subject, count: 5, durationMinutes: 7, seed: 71, now };
const exam = Toolkit.customAttempt(examOptions);
assert(Engine.isValidAttempt(exam, [])); assert.equal(exam.questions.length, 5);
assert.equal(new Set(exam.questions.map(q => q.id)).size, 5);
assert.equal(exam.subjectId, subject.id); assert.equal(exam.examId, null); assert.equal(exam.deadline, now + 7 * minute);
assert.deepEqual(Toolkit.customAttempt(examOptions), exam, 'A seed recreates the same selected exam and answer order');
assert(exam.questionSnapshots.every(q => q.subjectId === subject.id));
assert.equal(exam.chapterCounts.reduce((sum, c) => sum + c.count, 0), 5);
const oldIds = examBank.slice(0, 4).map(q => q.id);
assert(Toolkit.customAttempt({ ...examOptions, count: 4, previousIds: oldIds }).questions.every(q => !oldIds.includes(q.id)));
for (const options of [{ count: 0 }, { count: 9 }, { count: 201 }, { count: 1.5 }, { durationMinutes: 0 }, { durationMinutes: 181 }]) assert.throws(() => Toolkit.customAttempt({ ...examOptions, ...options }));
for (const q of exam.questionSnapshots) exam.answers[q.id] = q.answer;
const originalGrade = Engine.grade(exam, []);
assert.equal(originalGrade.score, 10);
examBank.forEach(q => { q.answer = (q.answer + 1) % 4; q.question = 'Đã thay đổi'; });
assert.deepEqual(Engine.grade(exam, examBank), originalGrade);

// History-based activity and durable, current-content analysis have separate scope.
const todayA = done([first, second], day(0, 8)), todayB = done([first], day(0, 9), 'wrong');
const yesterday = done([second], day(-1)), twoDaysAgo = done([first], day(-2));
const sunday = done([first], day(-4)), future = done([first], now + minute), foreignAttempt = done([foreign], day(0), 'correct', foreignSubject);
const history = [todayA, todayB, yesterday, twoDaysAgo, sunday, clone(todayA), future, foreignAttempt, { ...todayA, id: 'draft', status: 'active' }];
let learning = Learning.empty();
learning = Learning.applyAttempt(learning, done([first], day(-40)));
learning = Learning.applyAttempt(learning, done([second], day(-39), 'wrong'));
learning = Learning.applyAttempt(learning, done([third], day(-38), 'blank'));
learning = Learning.applyAttempt(learning, foreignAttempt);
const context = { bank, history, learning, subject, now }, contextBefore = JSON.stringify(context);
const stats = Toolkit.summarize(context);
assert.equal(stats.total, 3); assert.equal(stats.attempts.length, 5); assert.equal(stats.streak, 3);
assert.equal(stats.weekStart, '2026-11-30'); assert.equal(stats.weekCount, 4); assert.equal(stats.todayStudied, true);
assert.equal(stats.days.length, 28); assert.deepEqual(stats.days.at(-1), { key: '2026-12-03', count: 2, questions: 3 });
assert.equal(stats.available, true); assert.equal(stats.correct, 1);
assert.deepEqual(stats.topics.find(g => g.label === 'Phân vùng'), { label: 'Phân vùng', total: 1, reviewed: 1, correct: 1, accuracy: 100 });
assert.deepEqual(stats.levels.find(g => g.label === 'Chưa phân loại'), { label: 'Chưa phân loại', total: 1, reviewed: 1, correct: 0, accuracy: 0 });
const noHistory = Toolkit.summarize({ ...context, history: [] });
assert.deepEqual(noHistory.topics, stats.topics, 'Evicting history never erases durable topic accuracy');
assert.equal(noHistory.weekCount, 0); assert.equal(noHistory.streak, 0);
assert.equal(Toolkit.summarize({ ...context, history: [yesterday, twoDaysAgo] }).streak, 2, 'Yesterday keeps a streak open before studying today');
assert.equal(Toolkit.summarize({ ...context, history: [twoDaysAgo] }).streak, 0, 'A missing yesterday breaks the streak');
const changed = clone(bank); changed[0].question += ' Nội dung mới';
assert.equal(Toolkit.summarize({ ...context, bank: changed }).correct, 0, 'Edited grading content starts fresh progress');
const moved = clone(bank); Object.assign(moved[0], { chapter: 2, topic: 'Mới', source: 'Mới' });
assert.equal(Toolkit.summarize({ ...context, bank: moved }).topics.find(g => g.label === 'Mới').correct, 1, 'Metadata edits keep learned identity');
const blockedStats = Toolkit.summarize({ ...context, learning: { ...learning, algorithmVersion: 99 } });
assert.equal(blockedStats.available, false); assert.equal(blockedStats.correct, null); assert.equal(blockedStats.topics[0].reviewed, null);
assert.equal(JSON.stringify(context), contextBefore, 'Analysis is read-only');
const invalidHistory = [null, { ...todayA, id: 'missing-questions', questions: undefined }, { ...todayA, id: 'bad-time', finishedAt: Infinity }];
assert.deepEqual(Toolkit.summarize({ ...context, history: [...history, ...invalidHistory] }), stats, 'Unusable history never enters activity totals or crashes analysis');

// Exports preserve snapshot grades, quote cells, and cannot introduce CSV formulas or ICS lines.
const injection = done([first, second], now, 'wrong');
injection.subjectName = '=HYPERLINK("https://example.test")'; injection.label = '  +SUM(1,2)\n"bài làm"';
const exported = Toolkit.csv([foreignAttempt, injection], bank, subject);
assert(exported.startsWith('\uFEFF"Môn học"'));
assert(exported.includes('"\'=HYPERLINK(""https://example.test"")"'));
assert(exported.includes('"\'  +SUM(1,2)\n""bài làm"""'));
assert(exported.includes('"2","0","0","0.00"')); assert(!exported.includes('Môn khác'));
const beforeCsv = Toolkit.csv([todayA], bank, subject), editedHistoryBank = bank.map(q => ({ ...q, answer: (q.answer + 1) % 4 }));
assert.equal(Toolkit.csv([todayA], editedHistoryBank, subject), beforeCsv);
assert.equal(Toolkit.csv([], bank, subject).split('\r\n').length, 1);
assert.equal(Toolkit.csv([todayA, ...invalidHistory], bank, subject), beforeCsv, 'CSV skips unusable rows consistently with analysis');

const calendarSubject = { ...subject, name: 'Môn; kiểm, thử\\\nBEGIN:VEVENT' + ' Tiếng Việt'.repeat(20), examDate: '2026-12-31' };
const ics = Toolkit.calendar({ subject: calendarSubject, due: [{ key: '2026-12-03', count: 3 }, { key: '2026-12-04', count: 0 }], now });
const unfolded = ics.replace(/\r\n /g, '');
assert(ics.endsWith('\r\n')); assert.equal((unfolded.match(/BEGIN:VEVENT/g) || []).length, 4, 'Two real events plus two safely escaped title literals');
assert.equal(unfolded.split('\r\n').filter(line => line === 'BEGIN:VEVENT').length, 2);
assert(unfolded.includes('DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101'));
assert(unfolded.includes('Môn\\; kiểm\\, thử\\\\\\nBEGIN:VEVENT'));
assert(unfolded.includes('UID:s1-review-2026-12-03@tram-on-tap'));
for (const line of ics.split('\r\n')) assert(Buffer.byteLength(line, 'utf8') <= 75, 'ICS folding respects UTF-8 bytes');
assert(!ics.includes('\uFFFD')); assert.equal(Toolkit.calendar({ subject, now }).includes('BEGIN:VEVENT'), false);
assert.equal(Toolkit.countdown(null, now), null); assert.equal(Toolkit.countdown('2026-12-03', now), 0);
assert.equal(Toolkit.countdown('2026-12-04', now), 1); assert.equal(Toolkit.countdown('2026-12-02', now), -1);
const originalTZ = process.env.TZ;
try {
  process.env.TZ = 'America/New_York';
  const beforeDst = new Date(2026, 2, 7, 23).getTime();
  assert.equal(Toolkit.countdown('2026-03-09', beforeDst), 2, 'Countdown uses calendar days across DST');
  assert.equal(Toolkit.dayKey(Toolkit.dayShift(beforeDst, 2)), '2026-03-09');
} finally { if (originalTZ === undefined) delete process.env.TZ; else process.env.TZ = originalTZ; }

console.log('PASS study toolkit: subject-scoped CRUD, v1-compatible pinned tools and preference round-trips, invalid import and quota safety, stale-tab conflicts, focus/Pomodoro transitions, composed filters, snapshot exams, durable analysis, activity boundaries, CSV/ICS exports and DST.');
