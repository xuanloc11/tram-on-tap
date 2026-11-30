(function (root) {
  'use strict';
  const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.QuizEngine;
  const View = typeof module !== 'undefined' && module.exports ? require('./learning-view.js') : root.StudyLearningView;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function recommend(context) {
    const { bank, history, subject } = context;
    const rows = Object.hasOwn(context, 'learning') ? View.project(context) : null;
    const mistakes = rows ? rows.filter(r => r.correct === false).map(r => r.question) : E.mistakeQuestions(bank, history, subject.id);
    const unseen = rows ? rows.filter(r => !r.answered).map(r => r.question) : E.unseenQuestions(bank, history, subject.id);
    return subject.chapters.map((chapter, index) => {
      const total = bank.filter(q => q.subjectId === subject.id && q.chapter === chapter.id).length;
      const wrong = mistakes.filter(q => q.chapter === chapter.id).length;
      const fresh = unseen.filter(q => q.chapter === chapter.id).length;
      return { chapter, index, total, wrong, unseen: fresh, action: wrong ? 'mistakes' : fresh ? 'unseen' : 'practice' };
    }).filter(item => item.total).sort((a, b) => b.wrong - a.wrong || b.unseen / b.total - a.unseen / a.total || a.index - b.index).slice(0, 3);
  }
  function render(context) {
    const esc = context.esc || escape;
    const items = recommend(context);
    return `<section class="study-plan" aria-labelledby="study-plan-title"><div class="section-heading"><div><h2 id="study-plan-title">Hôm nay ôn gì?</h2><p>Ôn lại câu sai trước, rồi mở rộng sang câu chưa trả lời.</p></div><a href="#chapters" class="btn secondary">Xem tất cả chương</a></div><div class="study-plan-grid">${items.map(item => `<article class="exam-card"><span class="pill">${item.wrong ? 'Ưu tiên ôn lại' : item.unseen ? 'Khám phá kiến thức' : 'Duy trì luyện tập'}</span><h3>${esc(item.chapter.title)}</h3><p>${item.wrong ? `${item.wrong} câu sai hoặc bỏ trống ở lần làm gần nhất.` : item.unseen ? `${item.unseen}/${item.total} câu chưa được trả lời.` : `Bạn đã trả lời toàn bộ ${item.total} câu trong chương này.`}</p><p>${item.total} câu trong ngân hàng · Tối đa 12 câu mỗi lượt</p><button class="btn secondary" data-action="${item.action}" data-chapter="${esc(item.chapter.id)}">${item.wrong ? 'Ôn câu sai' : item.unseen ? 'Luyện câu chưa trả lời' : 'Luyện củng cố'}</button></article>`).join('') || '<div class="empty-state compact"><h3>Lộ trình bắt đầu từ câu hỏi đầu tiên.</h3><p>Thêm chương và câu hỏi để nhận gợi ý ôn tập.</p><a href="#manage-questions" class="btn primary">Thêm câu hỏi</a></div>'}</div><p class="save-hint">${Object.hasOwn(context, 'learning') ? 'Gợi ý dùng tiến độ bền vững của nội dung hiện tại, không bị giới hạn bởi 50 lượt lịch sử.' : 'Gợi ý dựa trên 50 lượt lịch sử còn lưu trong trình duyệt và nội dung câu hỏi hiện tại.'} Chưa trả lời gồm cả câu chỉ từng bỏ trống; chưa gặp trong Hôm nay là chưa từng ôn.</p></section>`;
  }
  const api = { recommend, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyPlan = api;
})(globalThis);
