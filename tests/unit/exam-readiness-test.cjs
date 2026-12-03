const assert = require('node:assert/strict');
const E = require('../../dist/engine');
const Learning = require('../../dist/learning-state');
const Readiness = require('../../dist/exam-readiness');

const now = Date.now();
const today = new Date(now);
const dateAt = offset => new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset, 12);
const isoDate = date => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const subject = { id: 's', name: '<Môn học>', examDate: isoDate(dateAt(3)), chapters: [{ id: 1, title: '<Chương 1>' }, { id: 2, title: 'Chương 2' }] };
const bank = Array.from({ length: 5 }, (_, index) => ({
  id: 'q' + index, subjectId: 's', chapter: index < 2 ? 1 : 2,
  question: 'Câu ' + index, options: ['A', 'B', 'C', 'D'], answer: index % 4
}));
let seed = 0;
function attempt(question, offset, correct) {
  const stamp = new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset, 9).getTime();
  const finishedAt = Math.min(stamp, now - 60000);
  const result = E.makeAttempt([question], { mode: 'practice', chapter: question.chapter, seed: ++seed, subjectId: subject.id, subjectName: subject.name, chapters: subject.chapters, now: finishedAt - 60000 });
  result.status = 'done'; result.finishedAt = finishedAt;
  result.answers[question.id] = correct ? question.answer : (question.answer + 1) % 4;
  return result;
}

let learning = Learning.empty();
const history = [];
function apply(question, offset, correct) {
  const result = attempt(question, offset, correct);
  learning = Learning.applyAttempt(learning, result, bank);
  history.unshift(result);
}
apply(bank[0], -3, true);  // overdue by the test day
apply(bank[1], -2, false); // incorrect questions are due immediately
apply(bank[2], 0, true);   // scheduled before the exam, but not due yet
for (let offset = -4; offset <= 0; offset++) apply(bank[4], offset, true); // due after the exam

const context = { bank, history, learning, subject, now };
const result = Readiness.summarize(context);
assert.equal(result.daysUntilExam, 3);
assert.equal(result.studyDays, 4, 'the daily target includes today and exam day');
assert.equal(result.total, 5);
assert.equal(result.answered, 4);
assert.equal(result.accuracy, 75);
assert.equal(result.dueNow, 2);
assert.equal(result.neverReviewed, 1);
assert.equal(result.scheduledBeforeExam, 3, 'include upcoming reviews through exam day');
assert.equal(result.planCount, 4, 'count each scheduled or never-reviewed question once and omit later reviews');
assert.equal(result.dailyTarget, 1);
assert.equal(result.chapters[0].planned, 2);
assert.equal(result.chapters[1].planned, 2);

const noDate = Readiness.summarize({ ...context, subject: { ...subject, examDate: undefined } });
assert.equal(noDate.examDate, null);
assert.equal(noDate.dailyTarget, null);
assert.equal(noDate.planCount, noDate.dueNow + noDate.neverReviewed);
assert.equal(Readiness.renderHomeSummary({ ...context, subject: { ...subject, examDate: undefined } }), '');

const todayExam = Readiness.summarize({ ...context, subject: { ...subject, examDate: isoDate(dateAt(0)) } });
assert.equal(todayExam.daysUntilExam, 0);
assert.equal(todayExam.studyDays, 1);
assert.equal(todayExam.dailyTarget, todayExam.planCount);

const pastExam = Readiness.summarize({ ...context, subject: { ...subject, examDate: isoDate(dateAt(-1)) } });
assert.equal(pastExam.daysUntilExam, -1);
assert.equal(pastExam.studyDays, null);
assert.equal(pastExam.dailyTarget, null);

const esc = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const html = Readiness.render({ ...context, esc, heading: (_kicker, title) => `<h1>${title}</h1>` });
assert(html.includes('Kế hoạch trước ngày thi'));
assert(html.includes('1 câu mỗi ngày'));
assert(html.includes('&lt;Chương 1&gt;'));
assert(!html.includes('<Chương 1>'));
assert(html.includes('href="#today"'));
assert(Readiness.renderHomeSummary({ ...context, esc, icon: () => '' }).includes('href="#readiness"'));
console.log('PASS exam readiness: local exam-day boundaries, unique planned questions, chapter totals, durable progress and escaped responsive view.');
