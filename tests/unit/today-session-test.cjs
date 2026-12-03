const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const E = require('../../dist/engine');
const Learning = require('../../dist/learning-state');
const Schedule = require('../../dist/review-schedule');
const T = require('../../dist/today-session');
const clone = value => JSON.parse(JSON.stringify(value));
const subject = { id: 's', name: 'Môn học <img src=x onerror="bad()">', chapters: [1, 2, 3].map(id => ({ id, title: 'Chương ' + id })) };
const other = { ...subject, id: 'other', name: 'Môn khác' };
const now = new Date(2026, 10, 30, 15).getTime();
const at = (day, hour = 12) => new Date(2026, 10, 30 + day, hour).getTime();
const midnight = day => new Date(2026, 10, 30 + day).getTime();
const bank = subject.chapters.flatMap(chapter => Array.from({ length: 12 }, (_, index) => ({
  id: `c${chapter.id}-q${String(index + 1).padStart(2, '0')}`, subjectId: subject.id, chapter: chapter.id,
  question: `Câu ${chapter.id}.${index + 1}`, options: ['Đáp án A', 'Đáp án B', 'Đáp án C', 'Đáp án D'], answer: index % 4,
  explanation: 'Lời giải', source: 'Nguồn'
})));
let seed = 100;
function completed(question, finishedAt, response = 'correct', course = subject) {
  const a = E.makeAttempt([question], { seed: seed++, mode: 'practice', chapter: question.chapter, now: finishedAt - 60000, subjectId: course.id, subjectName: course.name, chapters: course.chapters });
  a.status = 'done'; a.finishedAt = finishedAt;
  if (response !== 'blank') a.answers[question.id] = response === 'correct' ? question.answer : (question.answer + 1) % 4;
  return a;
}
const history = bank.flatMap((q, index) => {
  const number = index % 12;
  if (number < 3) return [completed(q, at(-1, 8 + number), number === 1 ? 'blank' : 'wrong')];
  if (number < 6) return [completed(q, at(-5, 8 + number))];
  if (number < 8) return [completed(q, at(0, 8 + number))];
  return [];
});
const learning = Learning.migrate(history, [], now);
const context = { bank, history, learning, subject, now, durationMinutes: 15, newShare: 30 };
const before = JSON.stringify(context);
const selected = T.select(context);
assert.deepEqual(T.DEFAULT_SETTINGS, { durationMinutes: 15, newShare: 30 });
assert.equal(T.QUESTIONS_PER_MINUTE, 1);
assert.deepEqual(T.select({ bank, history, learning, subject, now }), selected);
assert.deepEqual(selected.estimate, { questionsPerMinute: 1, estimatedCount: 15, maxQuestions: 60, requestedUnseen: 5, selectedCount: 15, shortfall: 0 });
assert.deepEqual(selected.available, { total: 36, eligible: 30, due: 18, dueWrong: 9, dueOther: 9, unseen: 12, upcoming: 6 });
assert.deepEqual(selected.counts, { total: 15, due: 10, dueWrong: 9, dueOther: 1, unseen: 5 });
assert.deepEqual(selected.questionIds, [...selected.categories.dueWrong, ...selected.categories.dueOther, ...selected.categories.unseen]);
assert.equal(selected.nextDueAt, midnight(1));
assert.equal(new Set(selected.questionIds).size, 15);
assert.equal(JSON.stringify(context), before, 'Selection cannot change bank, history, or durable learning');
assert.notEqual(selected.questions[0], bank.find(q => q.id === selected.questionIds[0]), 'Selection returns detached question content');
assert.deepEqual(T.select({ ...context, bank: [...bank].reverse(), history: [...history].reverse(), subject: { ...subject, chapters: [...subject.chapters].reverse() } }), selected, 'Input order does not break selection ties');
assert.deepEqual(T.select({ bank, history, subject, now, durationMinutes: 15, newShare: 30 }), selected, 'In-memory history migration matches durable selection');
assert.deepEqual(T.select({ ...context, history: [null] }), selected, 'Durable progress is authoritative over retained history');
assert.equal(T.select({ ...context, learning: Learning.empty() }).available.unseen, bank.length);
assert.deepEqual(T.select({ ...context, history: [] }), selected, 'Evicted history cannot erase durable progress');

const lookup = new Map(bank.map(q => [q.id, q]));
for (const category of ['dueWrong', 'unseen']) {
  const ids = selected.categories[category];
  assert.equal(new Set(ids.slice(0, 3).map(id => lookup.get(id).chapter)).size, 3, 'Each category mixes available chapters before repeating one');
}
assert(selected.categories.dueWrong.every(id => id.endsWith('01') || id.endsWith('02') || id.endsWith('03')));
assert.equal(selected.categories.dueOther.length, 1, 'All eligible wrong/blank questions come before other due questions');
const dueOnly = T.select({ ...context, durationMinutes: 5, newShare: 0 });
assert.deepEqual(dueOnly.counts, { total: 5, due: 5, dueWrong: 5, dueOther: 0, unseen: 0 });
assert.equal(new Set(dueOnly.questions.slice(0, 3).map(q => q.chapter)).size, 3);
for (const chapter of subject.chapters) {
  const times = dueOnly.categories.dueWrong.filter(id => lookup.get(id).chapter === chapter.id).map(id => Learning.get(learning, subject.id, lookup.get(id)).dueAt);
  assert.deepEqual(times, [...times].sort((a, b) => a - b), 'Older dates win within a chapter');
}
assert.deepEqual(T.select({ ...context, durationMinutes: 5, newShare: 100 }).counts, { total: 5, due: 0, dueWrong: 0, dueOther: 0, unseen: 5 });
assert.deepEqual(T.select({ ...context, durationMinutes: 30, newShare: 0 }).counts, { total: 30, due: 18, dueWrong: 9, dueOther: 9, unseen: 12 }, '0% fills a due shortage from unseen');
assert.deepEqual(T.select({ ...context, durationMinutes: 30, newShare: 100 }).counts, { total: 30, due: 18, dueWrong: 9, dueOther: 9, unseen: 12 }, '100% fills an unseen shortage from due');
for (const durationMinutes of [5, 15, 30]) for (const newShare of [0, 1, 25, 30, 50, 99, 100]) {
  const value = T.select({ ...context, durationMinutes, newShare });
  assert.equal(value.counts.total, durationMinutes);
  assert.equal(value.counts.total, value.counts.due + value.counts.unseen);
  assert.equal(value.estimate.requestedUnseen, Math.round(durationMinutes * newShare / 100));
  assert(value.questions.every(q => !['07', '08'].includes(q.id.slice(-2))), 'Upcoming content must never fill the estimate');
}
const tiny = T.select({ ...context, bank: bank.slice(0, 1), newShare: 100 });
assert.deepEqual(tiny.counts, { total: 1, due: 1, dueWrong: 1, dueOther: 0, unseen: 0 });
assert.equal(tiny.estimate.shortfall, 14);
const freshContext = { bank, history: [], subject, now, durationMinutes: 15, newShare: 100 };
const seeded = T.select({ ...freshContext, seed: 42 });
assert.deepEqual(T.select({ ...freshContext, seed: 42 }), seeded);
assert.deepEqual(T.select({ ...freshContext, bank: [...bank].reverse(), seed: 42 }), seeded);
assert.notDeepEqual(T.select({ ...freshContext, seed: 43 }).questionIds, seeded.questionIds, 'Seed resolves content ties deterministically');
assert.equal(T.select({ ...freshContext, seed: 0 }).counts.total, 15);
assert.equal(T.select({ ...freshContext, seed: 4294967295 }).counts.total, 15);

const tieA = completed(bank[0], at(-2)), tieZ = completed(bank[0], at(-2), 'wrong');
tieA.id = 'a-tie'; tieZ.id = 'z-tie';
const tied = { bank: [bank[0]], subject, now, durationMinutes: 5, newShare: 0 };
assert.deepEqual(T.select({ ...tied, history: [tieA, tieZ] }), T.select({ ...tied, history: [tieZ, tieA] }), 'History timestamp ties use stable attempt identity');
assert.equal(T.select({ ...tied, history: [tieA, tieZ] }).counts.dueWrong, 1);

const foreignQuestion = { ...bank[0], subjectId: other.id };
const foreign = completed(foreignQuestion, at(-1), 'wrong', other);
assert.deepEqual(T.select({ ...context, bank: [...bank, foreignQuestion], history: [...history, foreign] }), selected);
const foreignLearning = Learning.applyAttempt(learning, foreign);
const foreignSelected = T.select({ bank: [...bank, foreignQuestion], subject: other, learning: foreignLearning, now });
assert.deepEqual(foreignSelected.questionIds, [foreignQuestion.id]);
assert(foreignSelected.questions.every(q => q.subjectId === other.id));
assert.equal(T.select({ bank: [foreignQuestion], subject: other, learning, now }).available.unseen, 1, 'Matching IDs and content in another subject do not inherit progress');

for (const [field, value] of [['question', 'Nội dung mới'], ['options', ['A mới', 'B mới', 'C mới', 'D mới']], ['answer', (bank[0].answer + 1) % 4]]) {
  const edit = bank.map((q, index) => index ? q : { ...q, [field]: value });
  const result = T.select({ ...context, bank: edit });
  assert.equal(result.available.dueWrong, 8, 'Content edit resets the previous mistake: ' + field);
  assert.equal(result.available.unseen, 13);
}
assert.deepEqual(T.select({ ...context, bank: bank.map(q => ({ ...q, explanation: 'Mới', source: 'Mới' })) }).categories, selected.categories, 'Metadata edits preserve review identity');
assert.equal(T.select({ ...context, bank: bank.map((q, index) => index ? q : { ...q, chapter: 2 }) }).available.dueWrong, 9, 'Moving a question between chapters preserves content progress');
assert.deepEqual(T.select({ ...context, bank: [...bank, ...clone(bank)] }), selected, 'Exact duplicate question IDs are selected once');
assert.throws(() => T.select({ ...context, bank: [...bank, { ...bank[0], question: 'Conflicting duplicate' }] }), /trùng/);

const upcoming = { ...context, bank: bank.filter(q => ['07', '08'].includes(q.id.slice(-2))) };
assert.deepEqual(T.select(upcoming).questionIds, []);
assert.equal(T.select(upcoming).estimate.shortfall, 15);
assert.equal(T.select(upcoming).available.upcoming, 6);
assert.deepEqual(T.select({ ...context, bank: [], subject: { ...subject, chapters: [] } }).questionIds, []);
for (const settings of [null, [], {}, { durationMinutes: 10, newShare: 30 }, { durationMinutes: '15', newShare: 30 }, { durationMinutes: 15, newShare: -1 }, { durationMinutes: 15, newShare: 101 }, { durationMinutes: 15, newShare: 0.5 }, { durationMinutes: 15, newShare: '30' }, { durationMinutes: 15, newShare: NaN }, { durationMinutes: 15, newShare: 30, extra: true }]) {
  assert.throws(() => T.validateSettings(settings));
  assert.equal(E.isValidTodaySettings(settings), false);
}
assert.notEqual(T.validateSettings(T.DEFAULT_SETTINGS), T.DEFAULT_SETTINGS);
for (const overrides of [{ now: NaN }, { now: 9e15 }, { now: 0.5 }, { seed: -1 }, { seed: 1.5 }, { seed: 4294967296 }, { seed: '1' }, { history: null }, { learning: undefined }, { learning: null }, { learning: {} }, { learning: { ...learning, algorithmVersion: 99 } }, { durationMinutes: 10 }, { durationMinutes: null }, { newShare: 101 }, { newShare: null }, { bank: null }, { subject: { ...subject, chapters: [] } }]) assert.throws(() => T.select({ ...context, ...overrides }));

const options = { seed: 73, mode: 'today', subjectId: subject.id, subjectName: subject.name, chapters: subject.chapters, now, questionIds: selected.questionIds, today: selected.settings, label: 'Hôm nay · 15 phút' };
const active = E.makeAttempt(bank, options);
assert.deepEqual(active.questions.map(q => q.id), selected.questionIds, 'Engine retains the chosen mixed-chapter order');
assert.deepEqual(active.questionSnapshots.map(q => q.id), selected.questionIds);
assert.deepEqual(active.today, { durationMinutes: 15, newShare: 30, paused: false, elapsedMs: 0, runningSince: now });
assert.equal(active.mode, 'today'); assert.equal(active.chapter, null); assert.equal(active.deadline, null); assert.equal(active.durationMinutes, null); assert.equal(active.examId, null);
assert.equal(E.isValidAttempt(active, []), true);
assert.equal(E.remaining(active, now + 100000000), null, 'Today has no expiry or automatic submission');
assert.equal(T.elapsed(active, now + 90 * 60000), 90 * 60000, 'Estimate does not cap elapsed time');
assert.deepEqual(E.makeAttempt(bank, options), active);
assert.deepEqual(E.makeAttempt(bank, { ...options, questionIds: [...selected.questionIds].reverse() }).questions.map(q => q.id), [...selected.questionIds].reverse());
for (const questionIds of [null, undefined, [], [selected.questionIds[0], selected.questionIds[0]], ['missing'], [1], new Array(1)]) assert.throws(() => E.makeAttempt(bank, { ...options, questionIds }));
assert.throws(() => E.makeAttempt([...bank, { ...foreignQuestion, id: 'foreign-only' }], { ...options, questionIds: ['foreign-only'] }));
for (const override of [{ today: null }, { today: { durationMinutes: 15, newShare: 30, elapsedMs: 0 } }, { today: { durationMinutes: 15, newShare: 101 } }, { chapter: 1 }, { now: 0.5 }, { now: 9e15 }, { subjectName: '' }, { subjectId: '__proto__' }]) assert.throws(() => E.makeAttempt(bank, { ...options, ...override }));
const large = Array.from({ length: 201 }, (_, i) => ({ ...bank[i % bank.length], id: 'large-' + i, chapter: i % 3 + 1 }));
assert.equal(E.makeAttempt(large, { ...options, questionIds: large.slice(0, 60).map(q => q.id) }).questions.length, 60);
for (const count of [61, 200, 201]) assert.throws(() => E.makeAttempt(large, { ...options, questionIds: large.slice(0, count).map(q => q.id) }));
assert.equal(T.select({ bank: large, subject, history: [], now, durationMinutes: 30, newShare: 100 }).counts.total, 30);
assert.equal(E.makeAttempt(large, { ...options, mode: 'exam', chapterCounts: [{ chapterId: 1, count: 67 }, { chapterId: 2, count: 67 }, { chapterId: 3, count: 66 }], durationMinutes: 45 }).questions.length, 200, 'The general exam cap remains 200');

active.current = 4;
active.flags = [active.questions[2].id];
active.answers[active.questions[0].id] = active.questionSnapshots[0].answer;
active.answers[active.questions[1].id] = (active.questionSnapshots[1].answer + 1) % 4;
const activeBefore = JSON.stringify(active), learningBefore = JSON.stringify(learning), historyBefore = JSON.stringify(history), bankBefore = JSON.stringify(bank);
assert.equal(T.elapsed(active, now + 65000), 65000);
const paused = T.pause(active, now + 65000);
assert.deepEqual(paused.today, { durationMinutes: 15, newShare: 30, paused: true, elapsedMs: 65000, runningSince: null });
assert.equal(E.isValidAttempt(paused, []), true);
assert.equal(T.elapsed(paused, now + 900000), 65000);
assert.equal(T.elapsed(clone(paused), now + 900000), 65000, 'Paused timer survives JSON reload');
assert.equal(T.elapsed(clone(active), now + 900000), 900000, 'Running timer survives JSON reload');
assert.deepEqual(T.pause(paused, now + 900000), paused, 'Pause is idempotent');
const resumed = T.resume(clone(paused), now + 900000);
assert.deepEqual(resumed.today, { durationMinutes: 15, newShare: 30, paused: false, elapsedMs: 65000, runningSince: now + 900000 });
assert.equal(T.elapsed(resumed, now + 930000), 95000);
assert.deepEqual(T.resume(resumed, now + 910000), resumed, 'Repeated resume cannot lose running time');
const done = T.complete(resumed, now + 930000);
assert.equal(done.status, 'done'); assert.equal(done.reason, 'manual'); assert.equal(done.finishedAt, now + 930000);
assert.deepEqual(done.today, { durationMinutes: 15, newShare: 30, paused: true, elapsedMs: 95000, runningSince: null });
assert.equal(T.elapsed(done, now + 9e6), 95000);
assert.equal(E.isValidAttempt(done, []), true);
assert.deepEqual(Learning.validateAttempt(done, [], done.finishedAt), done, 'Today completions enter durable learning and backup through existing validation');
assert.equal(T.complete(paused, now + 900000).today.elapsedMs, 65000, 'Finishing a paused session does not add paused time');
for (const attempt of [paused, resumed, done, E.upgradeAttempt(done, [])]) {
  assert.deepEqual(attempt.answers, active.answers); assert.deepEqual(attempt.flags, active.flags); assert.equal(attempt.current, 4);
  assert.deepEqual(attempt.questionSnapshots, active.questionSnapshots); assert.deepEqual(attempt.questions, active.questions);
  assert.notEqual(attempt.answers, active.answers); assert.notEqual(attempt.questionSnapshots, active.questionSnapshots);
}
assert.equal(JSON.stringify(active), activeBefore);
assert.equal(JSON.stringify(learning), learningBefore, 'Timers and completion do not apply learning');
assert.equal(JSON.stringify(history), historyBefore); assert.equal(JSON.stringify(bank), bankBefore);
for (const fn of [T.pause, T.resume, T.complete]) assert.throws(() => fn(done, done.finishedAt + 1));
for (const time of [now - 1, NaN, Infinity, now + 0.5]) assert.throws(() => T.elapsed(active, time));
assert.throws(() => T.resume(paused, now + 1000), /thời gian/);
assert.throws(() => T.pause(resumed, now + 800000), /thời gian/);

const malformed = [
  a => { a.today = null; }, a => { delete a.today; }, a => { a.today.extra = true; },
  a => { a.today.durationMinutes = 10; }, a => { a.today.newShare = 101; }, a => { a.today.newShare = 1.5; },
  a => { a.today.paused = 'false'; }, a => { a.today.elapsedMs = -1; }, a => { a.today.elapsedMs = 0.5; }, a => { a.today.elapsedMs = Infinity; },
  a => { a.today.runningSince = null; }, a => { a.today.runningSince = now - 1; }, a => { a.today.runningSince = 9e15; },
  a => { a.today.elapsedMs = 1; }, a => { a.today.paused = true; }, a => { a.deadline = now + 900000; },
  a => { a.durationMinutes = 15; }, a => { a.chapter = 1; }, a => { a.examId = 'exam'; }, a => { a.seed = -1; },
  a => { a.startedAt = now + 0.5; }, a => { a.finishedAt = now + 1000; }, a => { a.flags = [a.flags[0], a.flags[0]]; },
  a => { a.answers.unknown = 0; }, a => { a.questions[0].order = [0, 0, 2, 3]; }, a => { a.questionSnapshots[0].subjectId = 'other'; },
  a => { a.questionSnapshots[0].answer = 4; }, a => { a.chapterCounts[0].count++; }, a => { a.questions.push(clone(a.questions[0])); }
];
for (const change of malformed) { const a = clone(active); change(a); assert.equal(E.isValidAttempt(a, []), false, String(change)); }
for (const field of ['questions', 'questionSnapshots', 'chapterSnapshots', 'chapterCounts', 'flags']) {
  const a = clone(active); delete a[field][0];
  assert.equal(E.isValidAttempt(a, []), false, 'Sparse saved arrays must be rejected: ' + field);
}
for (const field of ['subjectId', 'subjectName']) { const a = clone(active); a[field] = ''; assert.equal(E.isValidAttempt(a, []), false); }
for (const change of [a => { a.today.paused = false; a.today.runningSince = a.finishedAt; }, a => { delete a.finishedAt; }, a => { a.finishedAt = a.startedAt - 1; }, a => { a.today.elapsedMs = a.finishedAt - a.startedAt + 1; }]) { const a = clone(done); change(a); assert.equal(E.isValidAttempt(a, []), false); }
const noSnapshots = clone(active); delete noSnapshots.questionSnapshots;
assert.equal(E.isValidAttempt(noSnapshots, bank), false, 'Today always needs immutable snapshots');
const changedBank = bank.map(q => ({ ...q, question: 'Sửa ' + q.question, answer: (q.answer + 1) % 4, options: ['Mới A', 'Mới B', 'Mới C', 'Mới D'] }));
assert.deepEqual(E.grade(done, changedBank), E.grade(done, []));
assert.equal(E.grade(done, []).correct, 1); assert.equal(E.grade(done, []).unanswered, 13);
const gradeBefore = structuredClone(E.grade(done, []));
const copied = T.resume(paused, now + 900000); copied.questionSnapshots[0].options[0] = 'Sửa bản sao';
assert.deepEqual(E.grade(done, []), gradeBefore, 'Timer result copies cannot mutate another snapshot');

const summary = T.completionSummary({ attempt: done, bank, history, learning, subject });
assert.deepEqual({ total: summary.total, answered: summary.answered, correct: summary.correct, wrong: summary.wrong, unanswered: summary.unanswered, elapsedMs: summary.elapsedMs, durationMinutes: summary.durationMinutes, newShare: summary.newShare }, { total: 15, answered: 2, correct: 1, wrong: 1, unanswered: 13, elapsedMs: 95000, durationMinutes: 15, newShare: 30 });
const afterLearning = Learning.applyAttempt(learning, done);
const afterSchedule = Schedule.summarize({ bank, learning: afterLearning, subject, now: done.finishedAt });
assert.deepEqual([summary.remainingDue, summary.remainingUnseen, summary.upcoming, summary.nextDueAt], [afterSchedule.due, afterSchedule.unseen, afterSchedule.upcoming, afterSchedule.nextDueAt]);
assert.deepEqual(T.completionSummary({ attempt: done, bank, history: [], learning: afterLearning, subject }), summary, 'Summary accepts learning from before or after the explicit commit');
assert.deepEqual(T.completionSummary({ attempt: done, bank, history, subject }), summary, 'Summary can migrate history in memory');
assert.equal(JSON.stringify(learning), learningBefore, 'Summary preview does not commit learning');
assert.throws(() => T.completionSummary({ attempt: active, bank, learning, subject }));
assert.throws(() => T.completionSummary({ attempt: done, bank, learning, subject: other }));
assert.throws(() => T.completionSummary({ attempt: done, bank, learning: null, subject }));
assert.throws(() => T.completionSummary({ attempt: done, bank, learning, subject, now: now - 1 }));
assert.equal(T.completionSummary({ attempt: done, bank: [], learning, subject }).nextDueAt, null, 'Deleted content has no current next-due date; snapshot grades remain available');

const html = T.render(context);
assert(html.includes('id="today-form"')); assert(html.includes('id="today-title" tabindex="-1"'));
assert(html.includes('label for="today-duration"')); assert(html.includes('name="durationMinutes"'));
assert(html.includes('value="5"')); assert(html.includes('value="15" selected')); assert(html.includes('value="30"'));
assert(html.includes('label for="today-new-share"')); assert(html.includes('name="newShare"')); assert(html.includes('min="0" max="100" step="1"'));
assert(html.includes('Ước tính 15 câu')); assert(html.includes('1 câu/phút')); assert(html.includes('không tự nộp'));
assert(html.includes('Bắt đầu 15 câu')); assert(!html.includes(' disabled'));
assert(html.includes('&lt;img')); assert(!html.includes('<img')); assert(!html.includes('<script'));
assert(T.render({ ...context, subject: { ...subject, name: '<script>bad()</script>' } }).includes('&lt;script&gt;'));
const resumeHtml = T.render({ ...context, subject: other, bank: [foreignQuestion], active: resumed, now: now + 930000 });
assert(resumeHtml.includes('data-action="today-resume" data-subject="s"'));
assert(resumeHtml.includes('data-action="today-pause"')); assert(resumeHtml.includes('Tiếp tục lượt Hôm nay'));
assert(resumeHtml.includes('Môn học &lt;img')); assert(resumeHtml.includes('Cài đặt cho lượt tiếp theo')); assert(!resumeHtml.includes(' disabled')); assert(resumeHtml.includes('xác nhận thay thế'));
const pausedHtml = T.render({ ...context, active: paused, now: now + 930000 });
assert(pausedHtml.includes('Đang tạm dừng')); assert(!pausedHtml.includes('data-action="today-pause"'));
const emptyHtml = T.render(upcoming);
assert(emptyHtml.includes('Bạn đã ôn hết câu đến hạn')); assert(emptyHtml.includes('<time datetime=')); assert(emptyHtml.includes('href="#review"')); assert(emptyHtml.includes(' disabled'));
assert(T.render({ ...context, bank: [], subject: { ...subject, chapters: [] } }).includes('href="#manage-questions"'));
assert(T.render({ ...context, active: { mode: 'exam', status: 'active' } }).includes('data-action="resume"'));
assert.equal(JSON.stringify(context), before);

// The browser export works from ordinary script tags, including file://, without require or a runtime dependency.
const browser = vm.createContext({ serializedContext: JSON.stringify(context) });
for (const name of ['engine', 'library', 'learning-state', 'review-schedule', 'today-session']) vm.runInContext(fs.readFileSync(require.resolve(`../../dist/${name}.js`), 'utf8'), browser);
assert.equal(typeof browser.StudyTodaySession.select, 'function');
assert.equal(vm.runInContext('JSON.stringify(StudyTodaySession.select(JSON.parse(serializedContext)))', browser), JSON.stringify(selected));
assert.equal(vm.runInContext('StudyTodaySession.render(JSON.parse(serializedContext))', browser), html);
console.log('PASS Today: deterministic mixed-chapter selection and seed ties, due/wrong priority, 0–100% shares and shortage fallback, subject/content isolation, deduplication, empty state, strict engine/settings/timer validation, pause/resume/reload, immutable snapshot grading and learning, completion summaries, Vietnamese escaped accessible view and browser/CommonJS exports.');
