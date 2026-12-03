const assert = require('node:assert/strict');
const E = require('../../dist/engine');
const Learning = require('../../dist/learning-state');
const S = require('../../dist/review-schedule');
const V = require('../../dist/review-schedule-view');
const subject = { id: 's', name: '<img src=x onerror="bad()">', chapters: [{ id: 1, title: 'Chương <script>bad</script>' }, { id: 2, title: 'Chương 2' }, { id: 3, title: 'Chương rỗng' }] };
const bank = Array.from({ length: 25 }, (_, i) => ({ id: 'q' + i, subjectId: 's', chapter: i < 23 ? 1 : 2, question: 'Câu hỏi ' + i, options: ['a', 'b', 'c', 'd'], answer: i % 4 }));
const now = new Date(2026, 10, 30, 15).getTime();
const at = (offset, hour = 12) => new Date(2026, 10, 30 + offset, hour).getTime();
const midnight = offset => new Date(2026, 10, 30 + offset).getTime();
let seed = 1;
function attempt(q, finishedAt, response = 'correct', course = subject) {
  const a = E.makeAttempt([q], { mode: 'practice', chapter: q.chapter, seed: seed++, subjectId: course.id, subjectName: course.name, chapters: course.chapters, now: finishedAt - 60000 });
  a.status = 'done'; a.finishedAt = finishedAt;
  if (response !== 'blank') a.answers[q.id] = response === 'correct' ? q.answer : (q.answer + 1) % 4;
  return a;
}
const summarize = (history = [], time = now, questions = bank, course = subject) => S.summarize({ bank: questions, history, subject: course, now: time });
const first = data => data.questions.find(row => row.question.id === bank[0].id);
assert.deepEqual(Object.fromEntries(Object.entries(summarize()).filter(([key]) => !['questions', 'chapters'].includes(key))), { total: 25, reviewed: 0, unseen: 25, due: 0, upcoming: 0, nextDueAt: null });
assert.deepEqual(first(summarize()), { question: bank[0], stage: 0, lastReviewedAt: null, dueAt: null, correct: null, due: false });
const intervals = [1, 3, 7, 14, 30, 30];
for (const [index, interval] of intervals.entries()) {
  const history = Array.from({ length: index + 1 }, (_, day) => attempt(bank[0], at(day - 20)));
  const expected = midnight(index - 20 + interval);
  const row = first(summarize(history, at(60)));
  assert.equal(row.stage, Math.min(index + 1, 5));
  assert.equal(row.dueAt, expected); assert.equal(row.correct, true);
  assert.equal(row.lastReviewedAt, at(index - 20));
  assert.equal(first(summarize(history, expected - 1)).due, false);
  assert.equal(first(summarize(history, expected)).due, true);
}
const sameDay = [attempt(bank[0], at(0, 8)), attempt(bank[0], at(0, 10)), attempt(bank[0], at(0, 13))];
assert.equal(first(summarize(sameDay)).stage, 1); assert.equal(first(summarize(sameDay)).dueAt, midnight(1));
assert.equal(first(summarize([...sameDay, attempt(bank[0], at(1, 8)), attempt(bank[0], at(1, 12))], at(1, 13))).stage, 2);
for (const kind of ['wrong', 'blank']) {
  const history = [attempt(bank[0], at(-4)), attempt(bank[0], at(-3)), attempt(bank[0], at(0, 8), kind)];
  const reset = first(summarize(history));
  assert.deepEqual([reset.stage, reset.correct, reset.due, reset.dueAt], [0, false, true, at(0, 8)]);
  const restarted = first(summarize([...history, attempt(bank[0], at(0, 11))]));
  assert.equal(restarted.stage, 1); assert.equal(restarted.dueAt, midnight(1));
  assert.equal(first(summarize([...history, attempt(bank[0], at(0, 11)), attempt(bank[0], at(0, 14))])).stage, 1);
}
const exact = attempt(bank[0], now, 'wrong');
assert.equal(first(summarize([exact])).due, true);
assert.equal(first(summarize([{ ...exact, finishedAt: now + 1 }])).due, false);
for (const mutate of [a => { a.status = 'active'; }, a => { delete a.finishedAt; }, a => { a.finishedAt = null; }, a => { a.finishedAt = '1'; }, a => { a.finishedAt = Infinity; }, a => { a.finishedAt = NaN; }, a => { a.finishedAt = a.startedAt - 1; }, a => { a.answers[a.questions[0].id] = 4; }, a => { a.questions[0] = null; }, a => { a.questionSnapshots = [null]; }]) {
  const a = attempt(bank[0], at(-2), 'wrong'); mutate(a);
  assert.equal(summarize([a]).reviewed, 0);
}
for (const field of ['question', 'options', 'answer', 'id']) {
  const old = { ...bank[0], [field]: field === 'options' ? ['e', 'f', 'g', 'h'] : field === 'answer' ? (bank[0].answer + 1) % 4 : 'old-' + field };
  assert.equal(summarize([attempt(old, at(-2), 'wrong')]).reviewed, 0, 'A changed ' + field + ' cannot inherit an old schedule');
}
const other = { ...subject, id: 'other', name: 'Other' };
const foreign = attempt({ ...bank[0], subjectId: other.id }, at(0), 'wrong', other);
assert.equal(summarize([foreign]).due, 0);
const old = attempt(bank[0], at(-2));
const latest = attempt(bank[0], at(0), 'wrong');
assert.equal(first(summarize([latest, old])).correct, false);
assert.equal(first(summarize([old, latest])).correct, false, 'History order must not replace chronological order');
assert.equal(first(summarize([old, old])).stage, 1, 'Duplicate attempt IDs count once');
const tied = { ...old, id: 'tied-time', answers: { [bank[0].id]: (bank[0].answer + 1) % 4 } };
assert.equal(first(summarize([tied, old])).correct, false, 'The first saved row is the newest when finish times tie');
const limited = [...Array.from({ length: 50 }, (_, i) => attempt(bank[1], at(-1, 8) + i)), old];
assert.equal(first(summarize(limited)).lastReviewedAt, null, 'Only the 50 newest valid completed attempts count');

const history = Array.from({ length: 13 }, (_, i) => attempt(bank[i], at(i - 15)));
history.push(attempt(bank[13], at(0), 'wrong'), attempt(bank[14], at(0), 'blank'), attempt(bank[15], at(0)));
history.push(attempt(bank[23], at(0), 'wrong'));
const context = { bank, history, subject, now };
const data = S.summarize(context);
assert.deepEqual([data.total, data.reviewed, data.unseen, data.due, data.upcoming], [25, 17, 8, 16, 1]);
assert.equal(data.nextDueAt, midnight(1));
assert.deepEqual(data.chapters.map(c => [c.id, c.due, c.upcoming, c.unseen]), [[1, 15, 1, 7], [2, 1, 0, 1], [3, 0, 0, 0]]);
assert.deepEqual(S.selectDue(context, 1).map(q => q.id), [bank[13], bank[14], ...bank.slice(0, 10)].map(q => q.id), 'Pick wrong/blank first, then the earliest due dates before engine shuffling');
assert.deepEqual(S.selectDue(context, 2).map(q => q.id), [bank[23].id]);
assert.deepEqual(S.selectDue(context, 3), []);
assert.equal(data.total, data.due + data.upcoming + data.unseen);
const before = JSON.stringify(context);
S.selectDue(context, 1); S.summarize(context);
assert.equal(JSON.stringify(context), before, 'Summary and practice selection must not mutate live content or snapshots');
assert.throws(() => summarize([], NaN));
assert.throws(() => summarize([], 9e15));
const changedMetadata = bank.map(q => ({ ...q, explanation: 'Lời giải mới', source: 'Nguồn mới' }));
assert.equal(summarize(history, now, changedMetadata).due, data.due, 'Explanatory metadata does not change question identity');

const learning = Learning.migrate(history, [], now), durableContext = { ...context, history: [], learning };
assert.deepEqual(S.summarize(durableContext), data, 'Durable scheduling preserves the previous intervals, totals, and question priority');
assert.deepEqual(S.selectDue(durableContext, 1), S.selectDue(context, 1));
assert.deepEqual(S.summarize({ bank, subject, now, learning }), data, 'Durable callers do not need retained history');
assert.deepEqual(S.summarize({ ...durableContext, history: [null, exact] }), data, 'Retained history must not be replayed over durable progress');
assert.equal(S.summarize({ ...durableContext, bank: changedMetadata }).due, data.due);
const allAttempts = [...Array.from({ length: 60 }, (_, i) => attempt(bank[1], at(-1, 8) + i)), old];
const persistent = Learning.migrate(allAttempts, [], now);
assert.equal(first(S.summarize({ bank, subject, history: allAttempts.slice(0, 50), now, learning: persistent })).lastReviewedAt, old.finishedAt, 'History eviction cannot erase a durable review');
assert.equal(S.summarize({ ...context, learning: Learning.empty() }).reviewed, 0, 'An initialized empty durable state is authoritative');
assert.equal(S.summarize({ ...durableContext, bank: bank.map(q => q.id === bank[0].id ? { ...q, answer: (q.answer + 1) % 4 } : q) }).reviewed, data.reviewed - 1);
assert.equal(S.summarize({ ...durableContext, subject: other, bank: bank.map(q => ({ ...q, subjectId: other.id })) }).reviewed, 0);
assert.equal(first(S.summarize({ bank, subject, now: old.finishedAt - 1, learning: Learning.migrate([old], [], now) })).lastReviewedAt, null, 'Durable state cannot fabricate an earlier schedule');
for (const invalid of [undefined, null, {}, { ...learning, algorithmVersion: 99 }, { ...learning, records: [null] }]) assert.throws(() => S.summarize({ ...context, learning: invalid }));
const durableBefore = JSON.stringify(durableContext);
S.summarize(durableContext); S.selectDue(durableContext, 1);
assert.equal(JSON.stringify(durableContext), durableBefore);

const html = V.render({ data, subject });
assert(html.includes('Lịch ôn tập')); assert(html.includes('data-action="scheduled"')); assert(html.includes('data-chapter="1"'));
assert(html.includes('&lt;img')); assert(!html.includes('<img')); assert(!html.includes('<script>'));
assert(html.includes('30 ngày')); assert(html.includes('50 lượt')); assert(html.includes(' disabled'));
assert(V.renderSummary({ data, subject }).includes('href="#review"'));
assert(V.render({ data: summarize([]), subject }).includes('Bắt đầu từ một lượt luyện tập'));
assert(V.render({ data: summarize([], now, []), subject }).includes('href="#manage-questions"'));
assert(V.render({ data: summarize([attempt(bank[0], at(0))]), subject }).includes('<time datetime='));
console.log('PASS review schedule: durable/history parity, history eviction independence, strict durable validation, interval stages, calendar-midnight boundaries, same-day cap and reset, content identity, subject isolation, legacy fallback, due priority, chapter totals, immutable inputs and escaped accessible views.');
