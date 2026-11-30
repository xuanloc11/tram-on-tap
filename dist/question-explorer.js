(function (root) {
  'use strict';
  const View = typeof module !== 'undefined' && module.exports ? require('./learning-view.js') : root.StudyLearningView;
  const statuses = [['all', 'Tất cả trạng thái'], ['unseen', 'Chưa gặp'], ['unanswered', 'Chưa trả lời'], ['mistakes', 'Cần củng cố'], ['correct', 'Đúng lần gần nhất'], ['due', 'Đến hạn'], ['upcoming', 'Chưa đến hạn']];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const normalize = text => String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLocaleLowerCase('vi').trim();
  function matchesStatus(row, status, now) {
    if (status === 'unseen') return !row.reviewed;
    if (status === 'unanswered') return !row.answered;
    if (status === 'mistakes') return row.correct === false;
    if (status === 'correct') return row.correct === true;
    if (status === 'due') return row.record !== null && row.record.dueAt <= now;
    if (status === 'upcoming') return row.record !== null && row.record.dueAt > now;
    return true;
  }
  function select(context) {
    const { bank, subject, query = '', chapter = '', bookmarks = [], savedOnly = false, learningStatus = 'all', now = Date.now() } = context;
    if (!statuses.some(([value]) => value === learningStatus)) throw new Error('Trạng thái tra cứu không hợp lệ.');
    const available = Object.hasOwn(context, 'learning'), saved = new Set(bookmarks);
    const rows = available ? View.project({ ...context, now }) : bank.filter(q => q.subjectId === subject.id).map(question => ({ question }));
    const words = normalize(query).split(/\s+/).filter(Boolean);
    const base = rows.filter(({ question: q }) => (!chapter || String(q.chapter) === String(chapter)) && (!savedOnly || saved.has(q.id)) && words.every(word => normalize([q.question, ...q.options, q.explanation || '', q.source || ''].join(' ')).includes(word)));
    return { available, now, counts: Object.fromEntries(statuses.map(([value]) => [value, available ? base.filter(row => matchesStatus(row, value, now)).length : base.length])), rows: available ? base.filter(row => matchesStatus(row, learningStatus, now)) : base };
  }
  function search(context) {
    return select(context).rows.map(row => row.question);
  }
  function paginate(matches, requestedPage) {
    const pageSize = 25;
    const pages = Math.max(1, Math.ceil(matches.length / pageSize));
    const requested = Number(requestedPage ?? 1);
    const page = Math.min(pages, Math.max(1, Number.isFinite(requested) ? Math.floor(requested) : 1));
    const start = (page - 1) * pageSize;
    return { items: matches.slice(start, start + pageSize), total: matches.length, page, pages, pageSize, from: matches.length ? start + 1 : 0, to: Math.min(start + pageSize, matches.length) };
  }
  function filter(context) { return paginate(search(context), context.page); }
  function validatePracticeFilters(value) {
    const names = ['query', 'chapter', 'learningStatus', 'savedOnly'];
    if (!value || typeof value !== 'object' || Array.isArray(value) || ![Object.prototype, null].includes(Object.getPrototypeOf(value)) || Reflect.ownKeys(value).length !== names.length || !names.every(name => Object.hasOwn(value, name)) || typeof value.query !== 'string' || value.query.length > 300 || value.query !== value.query.trim() || typeof value.chapter !== 'string' || (value.chapter !== '' && (!/^[1-9]\d*$/.test(value.chapter) || !Number.isSafeInteger(Number(value.chapter)))) || !statuses.some(([status]) => status === value.learningStatus) || typeof value.savedOnly !== 'boolean') throw new Error('Bộ lọc của lượt luyện không hợp lệ. Hãy tra cứu và chọn lại nhóm câu.');
    return { query: value.query, chapter: value.chapter, learningStatus: value.learningStatus, savedOnly: value.savedOnly };
  }
  function practiceQuestions(context, chapter) {
    const { query = '', chapter: filterChapter = '', learningStatus = 'all', savedOnly = false } = context;
    const filters = validatePracticeFilters({ query, chapter: filterChapter, learningStatus, savedOnly });
    if (!Object.hasOwn(context, 'learning')) throw new Error('Cần tiến độ hợp lệ để bắt đầu lượt luyện.');
    if (!Number.isSafeInteger(chapter) || !context.subject.chapters.some(c => c.id === chapter)) throw new Error('Chương luyện tập không còn trong môn học. Hãy tra cứu và chọn lại.');
    return search({ ...context, ...filters }).filter(q => q.chapter === chapter);
  }
  function render(context) {
    const { subject, query = '', chapter = '', bookmarks = [], learningStatus = 'all', savedOnly = false } = context;
    const esc = context.esc || escape, selection = select(context), result = paginate(selection.rows, context.page);
    const saved = new Set(bookmarks);
    const statusNote = selection.available ? 'Trạng thái theo tiến độ bền vững của nội dung hiện tại. Chưa gặp: chưa có lượt ôn hoàn thành; chưa trả lời: chưa từng chọn đáp án. Cần củng cố gồm sai và bỏ trống ở lần gần nhất. Các nhóm có thể giao nhau; số trong bộ lọc theo từ khóa, chương và dấu lưu đang áp dụng.' : 'Chưa có tiến độ hợp lệ để phân loại. Bạn vẫn có thể tìm nội dung và lọc câu đã lưu.';
    const badge = row => !selection.available ? '' : `<p class="explorer-learning">${!row.reviewed ? 'Chưa gặp' : `${row.correct ? 'Đúng lần gần nhất' : 'Cần củng cố'} · ${row.record.dueAt <= selection.now ? 'Đến hạn' : 'Chưa đến hạn'}`}${!row.answered && row.reviewed ? ' · Chưa trả lời' : ''}</p>`;
    const practiceChapters = subject.chapters.map(c => ({ ...c, count: selection.rows.filter(row => row.question.chapter === c.id).length })).filter(c => c.count);
    const practice = `<section class="explorer-practice" aria-labelledby="explorer-practice-title"><h3 id="explorer-practice-title">Luyện từ kết quả đã lọc</h3><p id="explorer-practice-help">Chọn chương để luyện tối đa 12 câu từ toàn bộ kết quả đã áp dụng, gồm cả các trang khác. Không giới hạn thời gian, có giải thích sau khi trả lời. Nếu vừa đổi bộ lọc, nhấn Tìm câu hỏi trước khi luyện.</p><div class="result-actions">${selection.available && practiceChapters.length ? practiceChapters.map(c => `<button class="btn secondary" data-action="explorer-practice" data-chapter="${c.id}" aria-describedby="explorer-practice-help">${esc(c.title)} · Luyện ${Math.min(12, c.count)}/${c.count} câu</button>`).join('') : `<button class="btn secondary" disabled>${selection.available ? 'Chưa có câu phù hợp để luyện' : 'Khôi phục tiến độ trước khi luyện'}</button>`}</div></section>`;
    return `<section aria-labelledby="explorer-title"><div class="section-heading"><div><h2 id="explorer-title">Tra cứu kiến thức</h2><p>Tìm câu hỏi, tự suy nghĩ rồi mở lời giải để đối chiếu.</p></div></div>
      <form id="explorer-form" class="explorer-form explorer-filters"><label>Tìm nội dung<input name="query" type="search" value="${esc(query)}" placeholder="Nhập từ khóa, có hoặc không dấu" maxlength="300"></label><label>Chương<select name="chapter"><option value="">Tất cả chương</option>${subject.chapters.map(c => `<option value="${esc(c.id)}" ${String(chapter) === String(c.id) ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select></label>
      <label>Trạng thái học<select name="learningStatus" aria-describedby="explorer-status-help" ${selection.available ? '' : 'disabled'}>${statuses.map(([value, label]) => `<option value="${value}" ${(selection.available ? learningStatus : 'all') === value ? 'selected' : ''}>${label}${selection.available ? ` (${selection.counts[value]})` : ''}</option>`).join('')}</select></label><label>Dấu lưu<select name="savedOnly"><option value="all" ${savedOnly ? '' : 'selected'}>Tất cả câu hỏi</option><option value="saved" ${savedOnly ? 'selected' : ''}>Chỉ câu đã lưu</option></select></label><div class="explorer-filter-actions"><button class="btn primary" type="submit">Tìm câu hỏi</button><button class="btn secondary" type="button" data-action="explorer-reset">Xóa bộ lọc</button></div></form>
      <p id="explorer-status-help" class="explorer-help">${statusNote}</p><p role="status" tabindex="-1" class="explorer-result-status" data-current-page="${result.page}">${result.total} câu hỏi · Hiển thị ${result.from}–${result.to} · Trang ${result.page}/${result.pages}</p>${practice}<div class="review-list">${result.items.map(row => { const q = row.question; return `<article class="review-card" data-question-id="${esc(q.id)}"><div class="review-meta"><span>CHƯƠNG ${esc(q.chapter)}</span><button class="btn secondary" data-action="bookmark-toggle" data-id="${esc(q.id)}" aria-pressed="${saved.has(q.id)}">${saved.has(q.id) ? 'Bỏ lưu câu hỏi' : 'Lưu câu hỏi'}</button></div>${badge(row)}<h3>${esc(q.question)}</h3><ol type="A" class="explorer-options">${q.options.map(option => `<li>${esc(option)}</li>`).join('')}</ol><details class="explorer-answer"><summary>Xem đáp án & giải thích</summary><div class="review-explanation"><strong>Đáp án ${'ABCD'[q.answer]}: ${esc(q.options[q.answer])}</strong><p>${esc(q.explanation || 'Câu hỏi chưa có giải thích.')}</p>${q.source ? `<small>Nguồn: ${esc(q.source)}</small>` : ''}</div></details></article>`; }).join('') || '<div class="empty-state compact"><h3>Chưa tìm thấy câu phù hợp.</h3><p>Thử xóa bộ lọc hoặc đổi từ khóa, chương, trạng thái học và dấu lưu. Nếu môn chưa có câu hỏi, hãy thêm trong Ngân hàng câu hỏi.</p></div>'}</div>${result.pages > 1 ? `<nav class="result-actions explorer-pagination" aria-label="Phân trang câu hỏi"><button class="btn secondary" data-action="explorer-page" data-page="${result.page - 1}" aria-label="Trang câu hỏi trước" ${result.page === 1 ? 'disabled' : ''}>Trang trước</button><span>Trang ${result.page}/${result.pages}</span><button class="btn secondary" data-action="explorer-page" data-page="${result.page + 1}" aria-label="Trang câu hỏi tiếp theo" ${result.page === result.pages ? 'disabled' : ''}>Trang sau</button></nav>` : ''}</section>`;
  }
  const api = { search, filter, render, validatePracticeFilters, practiceQuestions };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyExplorer = api;
})(globalThis);
