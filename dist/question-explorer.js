(function (root) {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const normalize = text => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLocaleLowerCase('vi').trim();
  function search({ bank, subject, query = '', chapter = '' }) {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return bank.filter(q => q.subjectId === subject.id && (!chapter || String(q.chapter) === String(chapter)) && words.every(word => normalize([q.question, ...q.options, q.explanation || '', q.source || ''].join(' ')).includes(word)));
  }
  function filter(context) {
    const matches = search(context), pageSize = 25;
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    const requested = Number(context.page ?? 1);
    const page = Math.min(pages, Math.max(1, Number.isFinite(requested) ? Math.floor(requested) : 1));
    const start = (page - 1) * pageSize;
    return { items: matches.slice(start, start + pageSize), total: matches.length, page, pages, pageSize, from: matches.length ? start + 1 : 0, to: Math.min(start + pageSize, matches.length) };
  }
  function render(context) {
    const { subject, query = '', chapter = '', bookmarks = [] } = context;
    const esc = context.esc || escape, result = filter(context);
    const saved = new Set(bookmarks);
    return `<section aria-labelledby="explorer-title"><div class="section-heading"><div><h2 id="explorer-title">Tra cứu kiến thức</h2><p>Tìm câu hỏi, tự suy nghĩ rồi mở lời giải để đối chiếu.</p></div></div><form id="explorer-form" class="explorer-form"><label>Tìm nội dung<input name="query" type="search" value="${esc(query)}" placeholder="Nhập từ khóa, có hoặc không dấu" maxlength="300"></label><label>Chương<select name="chapter"><option value="">Tất cả chương</option>${subject.chapters.map(c => `<option value="${esc(c.id)}" ${String(chapter) === String(c.id) ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select></label><button class="btn primary" type="submit">Tìm câu hỏi</button></form><p role="status">${result.total} câu hỏi · Hiển thị ${result.from}–${result.to} · Trang ${result.page}/${result.pages}</p><div class="review-list">${result.items.map(q => `<article class="review-card"><div class="review-meta"><span>CHƯƠNG ${esc(q.chapter)}</span><button class="btn secondary" data-action="bookmark-toggle" data-id="${esc(q.id)}" aria-pressed="${saved.has(q.id)}">${saved.has(q.id) ? 'Bỏ lưu câu hỏi' : 'Lưu câu hỏi'}</button></div><h3>${esc(q.question)}</h3><ol type="A" class="explorer-options">${q.options.map(option => `<li>${esc(option)}</li>`).join('')}</ol><details class="explorer-answer"><summary>Xem đáp án & giải thích</summary><div class="review-explanation"><strong>Đáp án ${'ABCD'[q.answer]}: ${esc(q.options[q.answer])}</strong><p>${esc(q.explanation || 'Câu hỏi chưa có giải thích.')}</p>${q.source ? `<small>Nguồn: ${esc(q.source)}</small>` : ''}</div></details></article>`).join('') || '<div class="empty-state compact"><h3>Chưa tìm thấy câu phù hợp.</h3><p>Thử từ khóa ngắn hơn hoặc chọn tất cả chương. Nếu môn chưa có câu hỏi, hãy thêm trong Ngân hàng câu hỏi.</p></div>'}</div>${result.pages > 1 ? `<nav class="result-actions explorer-pagination" aria-label="Phân trang câu hỏi"><button class="btn secondary" data-action="explorer-page" data-page="${result.page - 1}" aria-label="Trang câu hỏi trước" ${result.page === 1 ? 'disabled' : ''}>Trang trước</button><span>Trang ${result.page}/${result.pages}</span><button class="btn secondary" data-action="explorer-page" data-page="${result.page + 1}" aria-label="Trang câu hỏi tiếp theo" ${result.page === result.pages ? 'disabled' : ''}>Trang sau</button></nav>` : ''}</section>`;
  }
  const api = { search, filter, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyExplorer = api;
})(globalThis);
