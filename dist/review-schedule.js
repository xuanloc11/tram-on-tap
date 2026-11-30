(function (root) {
  'use strict';
  const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.QuizEngine;
  const Learning = typeof module !== 'undefined' && module.exports ? require('./learning-state.js') : root.StudyLearningState;
  const INTERVALS = [1, 3, 7, 14, 30];
  const signature = q => JSON.stringify([q.id, q.question, q.options, q.answer]);
  const validTime = value => Number.isFinite(value) && Number.isFinite(new Date(value).getTime());
  const dayOf = value => { const date = new Date(value); return [date.getFullYear(), date.getMonth(), date.getDate()].join('-'); };
  function nextDate(value, days) {
    const date = new Date(value);
    // Calendar midnights preserve the local day through daylight-saving transitions.
    date.setDate(date.getDate() + days); date.setHours(0, 0, 0, 0);
    return date.getTime();
  }
  function summarize(context) {
    const { bank, history, subject, now = Date.now(), learning } = context;
    if (!validTime(now)) throw new Error('Ngày tính lịch ôn tập không hợp lệ.');
    const questions = bank.filter(q => q.subjectId === subject.id);
    const rows = questions.map(question => ({ question, stage: 0, lastReviewedAt: null, dueAt: null, correct: null, due: false }));
    if (Object.hasOwn(context, 'learning')) {
      const records = new Map(Learning.validate(learning).records.filter(record => record.subjectId === subject.id).map(record => [signature(record), record]));
      for (const row of rows) {
        const record = records.get(signature(row.question));
        if (record && record.lastReviewedAt <= now) Object.assign(row, { stage: record.stage, lastReviewedAt: record.lastReviewedAt, dueAt: record.dueAt, correct: record.correct });
      }
    } else {
      const current = new Map(rows.map(row => [signature(row.question), row]));
      const seen = new Set();
      const attempts = history.filter(a => {
        if (!a || a.status !== 'done' || !validTime(a.startedAt) || !validTime(a.finishedAt) || a.finishedAt < a.startedAt || a.finishedAt > now || seen.has(a.id)) return false;
        try { if (!E.isValidAttempt(a, bank)) return false; } catch { return false; }
        seen.add(a.id); return true;
      }).map((attempt, index) => ({ attempt, index }))
        .sort((a, b) => b.attempt.finishedAt - a.attempt.finishedAt || a.index - b.index).slice(0, 50).reverse();
      const advancedOn = new Map();
      for (const { attempt } of attempts) {
        if (attempt.subjectId !== subject.id) continue;
        const snapshots = new Map((attempt.questionSnapshots || questions).map(q => [q.id, q]));
        for (const item of attempt.questions) {
          const snapshot = snapshots.get(item.id), row = snapshot && current.get(signature(snapshot));
          if (!row) continue;
          const correct = attempt.answers[item.id] === snapshot.answer;
          if (correct) {
            const day = dayOf(attempt.finishedAt);
            if (advancedOn.get(row) !== day) row.stage = Math.min(INTERVALS.length, row.stage + 1);
            advancedOn.set(row, day);
            row.dueAt = nextDate(attempt.finishedAt, INTERVALS[row.stage - 1]);
          } else {
            row.stage = 0; advancedOn.delete(row);
            row.dueAt = attempt.finishedAt;
          }
          row.correct = correct; row.lastReviewedAt = attempt.finishedAt;
        }
      }
    }
    for (const row of rows) row.due = row.dueAt !== null && row.dueAt <= now;
    function count(pool) {
      const reviewed = pool.filter(row => row.lastReviewedAt !== null).length;
      const due = pool.filter(row => row.due).length;
      const upcoming = pool.filter(row => row.dueAt !== null && !row.due);
      return { total: pool.length, reviewed, unseen: pool.length - reviewed, due, upcoming: upcoming.length, nextDueAt: upcoming.length ? Math.min(...upcoming.map(row => row.dueAt)) : null };
    }
    return { ...count(rows), questions: rows, chapters: subject.chapters.map(chapter => ({ ...chapter, ...count(rows.filter(row => row.question.chapter === chapter.id)) })) };
  }
  function selectDue(context, chapter) {
    return summarize(context).questions.filter(row => row.due && row.question.chapter === chapter)
      .sort((a, b) => Number(a.correct) - Number(b.correct) || a.dueAt - b.dueAt)
      .slice(0, 12).map(row => row.question);
  }
  const api = { summarize, selectDue };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StudyReviewSchedule = api;
})(globalThis);
