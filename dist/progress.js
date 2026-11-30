(function (root) {
  'use strict';
  const signature = q => JSON.stringify([q.id, q.question, q.options, q.answer]);
  const View = typeof module !== 'undefined' && module.exports ? require('./learning-view.js') : root.StudyLearningView;
  function summarize(context) {
    const { bank, history = [], subject } = context;
    if (Object.hasOwn(context, 'learning')) {
      const rows = View.project(context);
      const count = pool => {
        const answered = pool.filter(r => r.answered).length, correct = pool.filter(r => r.correct === true).length, wrong = pool.filter(r => r.correct === false).length;
        return { total: pool.length, answered, unseen: pool.length - answered, correct, wrong, accuracy: correct + wrong ? Math.round(correct / (correct + wrong) * 100) : null, coverage: pool.length ? Math.round(answered / pool.length * 100) : 0 };
      };
      return { ...count(rows), durable: true, attempts: history.filter(a => a.status === 'done' && a.subjectId === subject.id).length, chapters: subject.chapters.map(c => ({ ...c, ...count(rows.filter(r => r.question.chapter === c.id)) })) };
    }
    const questions = bank.filter(q => q.subjectId === subject.id);
    const current = new Map(questions.map(q => [signature(q), q]));
    const latest = new Map(), answered = new Set();
    const attempts = history.filter(a => a.status === 'done' && a.subjectId === subject.id).slice().sort((a,b) => b.finishedAt - a.finishedAt);
    for (const a of attempts) {
      const snapshots = new Map((a.questionSnapshots || questions).map(q => [q.id, q]));
      for (const item of a.questions) {
        const q = snapshots.get(item.id);
        if (!q) continue;
        const key = signature(q);
        if (!current.has(key)) continue;
        const selected = a.answers[q.id];
        if (selected !== undefined) answered.add(key);
        if (!latest.has(key)) latest.set(key, selected === q.answer);
      }
    }
    function count(pool) {
      const seen = pool.filter(q => answered.has(signature(q))).length;
      const correct = pool.filter(q => latest.get(signature(q)) === true).length;
      const wrong = pool.filter(q => latest.get(signature(q)) === false).length;
      const reviewed = correct + wrong;
      return { total: pool.length, answered: seen, unseen: pool.length-seen, correct, wrong, accuracy: reviewed ? Math.round(correct/reviewed*100) : null, coverage: pool.length ? Math.round(seen/pool.length*100) : 0 };
    }
    return { ...count(questions), attempts: attempts.length, chapters: subject.chapters.map(c => ({ ...c, ...count(questions.filter(q => q.chapter === c.id)) })) };
  }
  function render(context) {
    const { esc, subject } = context, data = summarize(context);
    const button = (action, chapter, text, enabled) => `<button class="btn secondary" data-action="${action}" data-chapter="${chapter}" ${enabled ? '' : 'disabled'}>${text}</button>`;
    return `<section class="progress-page"><div class="page-heading"><div><div class="eyebrow">BIẾT MÌNH ĐANG Ở ĐÂU</div><h1 tabindex="-1">Tiến độ ôn tập</h1><p class="page-sub">${esc(subject.name)} · ${data.durable ? 'Tiến độ từng câu được giữ độc lập với giới hạn lịch sử.' : 'Dựa trên các lượt đã nộp trong lịch sử còn lưu.'}</p></div></div><div class="progress-summary">${[[data.answered+'/'+data.total,'Câu đã trả lời'],[data.wrong,'Câu cần ôn lại'],[data.accuracy === null ? '—' : data.accuracy+'%','Đúng ở lần làm gần nhất'],[data.attempts,'Lượt trong lịch sử còn lưu']].map(([value,label]) => `<article><strong>${value}</strong><span>${label}</span></article>`).join('')}</div><p class="progress-note">Mỗi câu chỉ tính một lần theo nội dung hiện tại. Câu sai và bỏ trống ở lần gần nhất được tính vào phần cần ôn. Chưa trả lời gồm câu chưa từng chọn đáp án, kể cả câu chỉ từng bỏ trống; khác với chưa gặp trong Hôm nay. Số lượt chỉ tính trong tối đa 50 lượt lịch sử còn lưu trên tất cả môn. Sửa nội dung, lựa chọn hoặc đáp án sẽ bắt đầu lại tiến độ của câu đó.</p><div class="progress-chapters">${data.chapters.map(c => `<article class="progress-chapter"><div class="progress-chapter-heading"><h2>${esc(c.title)}</h2><span class="pill">${!c.total ? 'Chưa có câu hỏi' : c.wrong ? 'Cần củng cố' : !c.answered ? 'Chưa bắt đầu' : c.unseen ? 'Đang khám phá' : 'Đã phủ ngân hàng'}</span></div><p>${c.answered}/${c.total} câu đã trả lời · ${c.wrong} câu cần ôn · ${c.accuracy === null ? 'Chưa có kết quả' : c.accuracy+'% đúng ở lần gần nhất'}</p><progress max="100" value="${c.coverage}" aria-label="Độ phủ chương ${esc(c.title)}: ${c.coverage}%">${c.coverage}%</progress><div class="progress-actions">${button('unseen',c.id,'Luyện '+c.unseen+' câu chưa trả lời',c.unseen)}${button('mistakes',c.id,'Ôn '+c.wrong+' câu cần nhớ',c.wrong)}${button('practice',c.id,'Luyện cả chương',c.total)}</div></article>`).join('') || '<div class="empty-state"><h2>Bắt đầu từ chương đầu tiên</h2><p>Thêm chương và câu hỏi để theo dõi hành trình ôn tập.</p><a class="btn primary" href="#manage-subjects">Quản lý môn học</a></div>'}</div></section>`;
  }
  const api = { summarize, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyProgress = api;
})(globalThis);
