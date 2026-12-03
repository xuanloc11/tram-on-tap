(function (root) {
  'use strict';
  const commonJS = typeof module !== 'undefined' && module.exports;
  const Library = commonJS ? require('./library.js') : root.StudyLibrary;
  const Learning = commonJS ? require('./learning-state.js') : root.StudyLearningState;
  const Progress = commonJS ? require('./progress.js') : root.StudyProgress;
  const Schedule = commonJS ? require('./review-schedule.js') : root.StudyReviewSchedule;
  const DAY = 86400000;
  const metricNames = ['due', 'wrong', 'unseen', 'answered', 'correct', 'coverage', 'accuracy', 'nextDueAt'];
  const unavailable = () => Object.fromEntries(metricNames.map(name => [name, null]));

  // Compare local calendar dates, rather than elapsed 24-hour periods across DST.
  function ordinal(date) {
    const utc = new Date(0);
    utc.setUTCFullYear(date.getFullYear(), date.getMonth(), date.getDate());
    utc.setUTCHours(0, 0, 0, 0);
    return Math.floor(utc.getTime() / DAY);
  }

  function examInfo(subject, now) {
    if (typeof subject.examDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(subject.examDate)) return { examDate: null, examDays: null, examState: 'none' };
    const [year, month, day] = subject.examDate.split('-').map(Number);
    const date = new Date(0);
    date.setFullYear(year, month - 1, day); date.setHours(12, 0, 0, 0);
    const days = ordinal(date) - ordinal(new Date(now));
    return { examDate: subject.examDate, examDays: days, examState: days < 0 ? 'past' : days === 0 ? 'today' : 'upcoming' };
  }

  function metrics(progress, schedule) {
    return {
      due: schedule.due, wrong: progress.wrong, unseen: progress.unseen,
      answered: progress.answered, correct: progress.correct,
      coverage: progress.coverage, accuracy: progress.accuracy, nextDueAt: schedule.nextDueAt
    };
  }

  function actionFor(row, progressAvailable) {
    if (progressAvailable) {
      if (row.due > 0) return 'scheduled';
      if (row.wrong > 0) return 'mistakes';
      if (row.unseen > 0) return 'unseen';
    }
    return row.questionCount ? 'practice' : row.materialCount ? 'materials' : 'setup';
  }

  function reasonFor(row, progressAvailable) {
    if (!progressAvailable) return 'Chưa đọc được tiến độ. Số liệu câu hỏi và lý thuyết vẫn là nội dung hiện có.';
    if (row.due) return row.due + ' câu đã đến hạn ôn lại.';
    if (row.wrong) return row.wrong + ' câu sai hoặc bỏ trống ở lần ôn gần nhất.';
    if (row.examState === 'today') return 'Có lịch kiểm tra hôm nay. Chọn một bước ôn tập phù hợp.';
    if (row.examState === 'upcoming') return 'Còn ' + row.examDays + ' ngày đến lịch kiểm tra.';
    if (row.unseen) return row.unseen + ' câu chưa từng được chọn đáp án, kể cả câu chỉ từng bỏ trống.';
    if (row.questionCount) return 'Đã trả lời toàn bộ câu hỏi hiện có. Có thể luyện củng cố hoặc đọc lại lý thuyết.';
    if (row.materialCount) return 'Có lý thuyết để đọc. Thêm câu hỏi khi bạn sẵn sàng luyện tập.';
    return 'Thêm lý thuyết hoặc câu hỏi để bắt đầu hành trình của môn.';
  }

  function priority(row, progressAvailable) {
    if (progressAvailable && row.due) return 0;
    if (progressAvailable && row.wrong) return 1;
    if (row.examState === 'today' || row.examState === 'upcoming') return 2;
    if (progressAvailable && row.unseen) return 3;
    return row.questionCount ? 4 : row.materialCount ? 5 : 6;
  }

  /** Read-only station projection. Durable learning is required unless explicitly unavailable.
   * `unseen` means never answered (including skipped-only), not the Today session's never reviewed.
   * Counts overlap: a skipped question can be due, wrong, and unseen at the same time.
   * History and active attempts never contribute uncommitted answers or replace durable records.
   */
  function summarize({ library, learning, history = [], now = Date.now(), progressAvailable = true, active = null }) {
    Library.validate(library);
    if (!Number.isSafeInteger(now) || !Number.isFinite(new Date(now).getTime())) throw new Error('Ngày tính tổng quan ôn tập không hợp lệ.');
    if (typeof progressAvailable !== 'boolean' || !Array.isArray(history)) throw new Error('Trạng thái tổng quan ôn tập không hợp lệ.');
    const checked = progressAvailable ? Learning.validate(learning) : null;
    const materials = library.materials || [];
    const reference = item => ({ id: item.id, title: item.title });
    const subjects = library.subjects.map(subject => {
      const questions = library.questions.filter(question => question.subjectId === subject.id);
      const subjectMaterials = materials.filter(material => material.subjectId === subject.id);
      const context = { bank: questions, subject, learning: checked, now };
      // No history fallback: the same current-content projection powers progress and review.
      const progress = progressAvailable ? Progress.summarize(context) : null;
      const schedule = progressAvailable ? Schedule.summarize(context) : null;
      const chapters = subject.chapters.map(chapter => {
        const chapterMaterials = subjectMaterials.filter(material => material.chapter === chapter.id);
        const row = {
          id: chapter.id, title: chapter.title,
          questionCount: questions.filter(question => question.chapter === chapter.id).length,
          materialCount: chapterMaterials.length, materials: chapterMaterials.map(reference),
          ...(progressAvailable ? metrics(progress.chapters.find(item => item.id === chapter.id), schedule.chapters.find(item => item.id === chapter.id)) : unavailable())
        };
        row.action = actionFor(row, progressAvailable);
        row.reason = reasonFor(row, progressAvailable);
        return row;
      });
      const general = subjectMaterials.filter(material => material.chapter === null);
      const row = {
        id: subject.id, name: subject.name, description: subject.description || '',
        questionCount: questions.length, materialCount: subjectMaterials.length,
        examCount: library.exams.filter(exam => exam.subjectId === subject.id).length,
        chapters, generalMaterials: general.map(reference), generalMaterialCount: general.length,
        ...(progressAvailable ? metrics(progress, schedule) : unavailable()),
        ...examInfo(subject, now)
      };
      row.action = actionFor(row, progressAvailable);
      row.reason = reasonFor(row, progressAvailable);
      return row;
    });
    const indices = new Map(subjects.map((subject, index) => [subject.id, index]));
    const priorities = subjects.slice().sort((a, b) => {
      const rankA = priority(a, progressAvailable), rankB = priority(b, progressAvailable);
      if (rankA !== rankB) return rankA - rankB;
      const difference = rankA === 0 ? b.due - a.due : rankA === 1 ? b.wrong - a.wrong : rankA === 2 ? a.examDays - b.examDays : rankA === 3 ? b.unseen - a.unseen : 0;
      return difference || indices.get(a.id) - indices.get(b.id);
    });
    const total = name => progressAvailable ? subjects.reduce((sum, subject) => sum + subject[name], 0) : null;
    return {
      subjects, priorities,
      totals: { subjects: subjects.length, questions: library.questions.length, materials: materials.length, due: total('due'), wrong: total('wrong'), unseen: total('unseen') },
      progressAvailable
    };
  }

  const api = { summarize };
  if (commonJS) module.exports = api; else root.StudyStation = api;
})(globalThis);
