(function (root) {
  'use strict';
  const Learning = typeof module !== 'undefined' && module.exports ? require('./learning-state.js') : root.StudyLearningState;
  const signature = q => JSON.stringify([q.id, q.question, q.options, q.answer]);
  // A read-only current-content projection; chapter/source/explanation are intentionally not identity.
  function project({ bank, subject, learning, now = Date.now() }) {
    if (!Number.isFinite(now) || !Number.isFinite(new Date(now).getTime())) throw new Error('Ngày tính tiến độ không hợp lệ.');
    const records = new Map(Learning.validate(learning).records.filter(r => r.subjectId === subject.id && r.lastReviewedAt <= now).map(r => [signature(r), r]));
    const questions = new Map(bank.filter(q => q.subjectId === subject.id).map(q => [signature(q), q]));
    return [...questions.values()].map(question => {
      const record = records.get(signature(question)) || null;
      return { question, record, reviewed: Boolean(record), answered: Boolean(record && record.counters.correct + record.counters.wrong > 0), correct: record?.correct ?? null };
    });
  }
  function selectQuestions(context, kind, chapter = null) {
    if (!['unseen', 'mistakes'].includes(kind)) throw new Error('Nhóm câu luyện tập không hợp lệ.');
    return project(context).filter(row => (chapter === null || row.question.chapter === chapter) && (kind === 'unseen' ? !row.answered : row.correct === false)).map(row => row.question);
  }
  const api = { project, selectQuestions };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StudyLearningView = api;
})(globalThis);
