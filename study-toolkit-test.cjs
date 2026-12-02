const assert = require('node:assert/strict');
const Toolkit = require('./dist/study-toolkit.js');

function storage() {
  const values = new Map();
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
}

const first = { id: 'q1', subjectId: 's1', chapter: 1, topic: 'A', level: 'Cơ bản', question: 'Một?', options: ['Đúng', 'Sai', 'Khác', 'Khác nữa'], answer: 0 };
const second = { id: 'q2', subjectId: 's1', chapter: 1, topic: 'B', level: 'Vận dụng', question: 'Hai?', options: ['A', 'B', 'C', 'D'], answer: 2 };
const now = Date.now();
const history = [{ id: 'attempt-1', subjectId: 's1', status: 'done', finishedAt: now, startedAt: now - 1000, answers: { q1: 0, q2: 1 }, questionSnapshots: [first, second], questions: [{ id: 'q1', order: [0,1,2,3] }, { id: 'q2', order: [0,1,2,3] }] }];

const store = Toolkit.createStore({ storage: storage() });
assert.equal(store.data.weeklyGoals.length, 0);
store.saveNote('s1', 'Ôn lại phân vùng tương đương', 'q1');
assert.equal(store.data.notes.length, 1);
store.setWeeklyGoal('s1', 8);
store.timerAction('focus', 'start', 25, now);
assert.equal(store.data.timers.focus.running, true);
store.timerAction('focus', 'pause', 25, now + 3000);
assert.equal(store.data.timers.focus.running, false);
const backup = store.exportData(), restored = Toolkit.createStore({ storage: storage() });
restored.importData(backup);
assert.equal(restored.data.weeklyGoals[0].target, 8);
assert.equal(restored.data.notes[0].text, 'Ôn lại phân vùng tương đương');
const stats = Toolkit.summarize({ bank: [first, second], history, learning: { version: 1, algorithmVersion: 1, historyMigrated: true, records: [] }, subject: { id: 's1', name: 'Môn thử', chapters: [{ id: 1, title: 'Một' }] }, now });
assert.equal(stats.total, 2);
assert.equal(stats.attempts.length, 1);
assert.equal(stats.available, true);
assert.equal(Toolkit.selectQuestions({ bank: [first, second], subject: { id: 's1' }, filters: { topic: 'A' } }).length, 1);
assert.equal(Toolkit.countdown('2026-12-02', new Date('2026-12-01T12:00:00').getTime()), 1);
assert.match(Toolkit.csv(history, [first, second], { id: 's1' }), /Bài làm/);
console.log('PASS study toolkit: storage, timers, filtering, summary, countdown, CSV');
