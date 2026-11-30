(function (root) {
  'use strict';

  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const count = value => Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;

  function localDate(value, esc) {
    if (typeof value !== 'number' || !Number.isFinite(value)) return '';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    const day = `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    const label = date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
    return `<time datetime="${esc(day)}">${esc(label)}</time>`;
  }

  function renderChapter(chapter, index, esc) {
    const due = count(chapter.due), upcoming = count(chapter.upcoming), unseen = count(chapter.unseen);
    const title = chapter.title || chapter.short || 'Chương chưa đặt tên';
    const date = localDate(chapter.nextDueAt, esc);
    const next = date ? `Ngày ôn tiếp theo: ${date}.` : due ? 'Có câu cần ôn ngay.' : unseen ? 'Luyện câu chưa gặp để bắt đầu lịch ôn.' : 'Chưa có lịch ôn tiếp theo.';
    const label = `Ôn ${due} câu đến hạn`;
    return `<article class="review-schedule-chapter" aria-labelledby="review-schedule-chapter-${index}">
      <h3 id="review-schedule-chapter-${index}">${esc(title)}</h3>
      <p class="review-schedule-chapter-counts"><span><strong>${esc(due)}</strong> đến hạn</span><span><strong>${esc(upcoming)}</strong> chưa đến hạn</span><span><strong>${esc(unseen)}</strong> chưa gặp</span></p>
      <p class="review-schedule-next">${count(chapter.total) ? next : 'Chương này chưa có câu hỏi.'}</p>
      <button type="button" class="btn ${due ? 'primary' : 'secondary'}" data-action="scheduled" data-chapter="${esc(chapter.id)}" aria-label="${esc(`${label} trong ${title}`)}"${due ? '' : ' disabled'}>${esc(label)}</button>
    </article>`;
  }

  function renderForecast(forecast, esc = escape) {
    if (!forecast) return '';
    return `<section class="review-forecast" aria-labelledby="review-forecast-title"><h2 id="review-forecast-title">Dự báo ôn tập 7 ngày</h2><p>Lịch hiện tại theo ngày trên thiết bị, gồm hôm nay. Mỗi câu chỉ xuất hiện một lần; câu quá hạn được gộp vào hôm nay. Đây không phải lịch sử đã học hay cam kết khối lượng: lịch sẽ đổi khi bạn hoàn thành bài.</p><ol class="review-forecast-days">${forecast.days.map((day, i) => `<li${i === 0 ? ' class="forecast-today"' : ''}><span>${i === 0 ? 'Hôm nay · ' : ''}${localDate(day.startAt, esc)}</span><strong>${esc(day.count)} <small>câu</small></strong></li>`).join('')}</ol><p class="review-forecast-note">${esc(forecast.dueNow)} câu đến hạn ngay · ${esc(forecast.laterToday)} câu hẹn muộn hơn hôm nay · ${esc(forecast.outside)} câu hẹn sau khoảng này. Câu chưa gặp chưa có lịch; dự báo không cộng các lần ôn lặp chưa phát sinh.${forecast.inWindow ? '' : ' Chưa có câu được hẹn trong 7 ngày này.'}</p></section>`;
  }
  function render({ data = {}, forecast = null, durable = false, subject = {}, esc = escape } = {}) {
    const total = count(data.total), due = count(data.due), unseen = count(data.unseen);
    const heading = `<div class="page-heading review-schedule-heading"><div><div class="eyebrow">NHẮC LẠI ĐỂ NHỚ LÂU HƠN</div><h1 id="review-schedule-title" tabindex="-1">Lịch ôn tập</h1><p class="page-sub">${esc(subject.name || 'Môn học đang chọn')}</p></div></div>`;
    if (!total) {
      return `<section class="review-schedule-page" aria-labelledby="review-schedule-title">${heading}
        <div class="empty-state review-schedule-empty"><h2>Môn học này chưa có câu hỏi</h2><p>Thêm câu hỏi rồi hoàn thành một lượt luyện tập để bắt đầu lịch ôn của bạn.</p><a href="#manage-questions" class="btn primary">Thêm câu hỏi</a></div>${renderForecast(forecast, esc)}
      </section>`;
    }

    const date = localDate(data.nextDueAt, esc);
    const unseenLink = '<a href="#chapters" class="btn secondary">Luyện câu chưa gặp</a>';
    const statusTitle = count(data.reviewed) ? 'Bạn đang theo kịp lịch ôn.' : 'Bắt đầu từ một lượt luyện tập';
    const statusText = date ? `Chưa có câu đến hạn. Ngày ôn tiếp theo: ${date}.${unseen ? ' Bạn có thể luyện thêm câu chưa gặp trong lúc chờ.' : ' Hãy quay lại vào ngày hẹn để tiếp tục giữ nhịp.'}` : unseen ? 'Luyện vài câu chưa gặp để tạo lịch ôn cho từng câu. Các câu này chưa được tính vào số câu đến hạn.' : 'Hiện chưa có câu cần ôn. Tiếp tục luyện theo chương để duy trì nhịp học của bạn.';
    const status = due ? '' : `<section class="review-schedule-status" aria-labelledby="review-schedule-status-title"><h2 id="review-schedule-status-title">${statusTitle}</h2><p>${statusText}</p>${unseen ? unseenLink : ''}</section>`;
    const metrics = [[due, 'Câu đến hạn'], [count(data.upcoming), 'Câu chưa đến hạn'], [unseen, 'Câu chưa gặp']];
    const chapters = Array.isArray(data.chapters) ? data.chapters : [];

    return `<section class="review-schedule-page" aria-labelledby="review-schedule-title">${heading}
      <dl class="review-schedule-metrics" aria-label="Tổng quan lịch ôn tập">${metrics.map(([value, label]) => `<div><dt>${label}</dt><dd>${esc(value)}</dd></div>`).join('')}</dl>
      ${status}
      ${renderForecast(forecast, esc)}
      <section aria-labelledby="review-schedule-chapters-title">
        <div class="section-heading review-schedule-section-heading"><div><h2 id="review-schedule-chapters-title">Lịch theo chương</h2><p>Mỗi lượt tối đa 12 câu; ưu tiên câu sai, bỏ trống và câu quá hạn.</p></div>${due && unseen ? unseenLink : ''}</div>
        <div class="review-schedule-chapters">${chapters.map((chapter, index) => renderChapter(chapter, index, esc)).join('')}</div>
      </section>
      <aside class="review-schedule-guidance" aria-labelledby="review-schedule-guidance-title">
        <h2 id="review-schedule-guidance-title">Nhịp ôn để nhớ lâu</h2>
        <p>Trả lời đúng liên tiếp sẽ hẹn ôn sau 1, 3, 7, 14 rồi 30 ngày. Mỗi câu chỉ tăng tối đa một mức trong cùng một ngày theo giờ trên thiết bị. Trả lời sai hoặc bỏ trống sẽ bắt đầu lại nhịp ôn và cần ôn ngay.</p>
        <p>${durable ? 'Lịch dùng tiến độ bền vững, độc lập với giới hạn 50 lượt lịch sử.' : 'Lịch dựa trên 50 lượt làm gần nhất còn lưu và nội dung câu hỏi hiện tại.'} Sửa nội dung, lựa chọn hoặc đáp án sẽ bắt đầu lại lịch của câu đó. Câu chưa gặp chỉ có lịch sau lần làm đầu tiên.</p>
      </aside>
    </section>`;
  }

  function renderSummary({ data = {}, subject = {}, esc = escape } = {}) {
    const due = count(data.due), date = localDate(data.nextDueAt, esc);
    let note;
    if (!count(data.total)) note = 'Thêm câu hỏi cho môn học để bắt đầu lịch ôn.';
    else if (date) note = `Ngày ôn tiếp theo: ${date}.`;
    else if (!count(data.reviewed)) note = 'Hoàn thành một lượt luyện tập để bắt đầu lịch ôn.';
    else if (due) note = 'Dành một lượt ngắn để ôn lại các câu đến hạn.';
    else note = 'Bạn đang theo kịp lịch ôn. Tiếp tục luyện tập để giữ nhịp học.';
    return `<section class="review-schedule-summary" aria-labelledby="review-schedule-summary-title">
      <div class="review-schedule-summary-content"><h2 id="review-schedule-summary-title">Lịch ôn tập</h2><p class="review-schedule-summary-count"><strong>${esc(due)}</strong> câu đến hạn · ${esc(subject.name || 'Môn học đang chọn')}</p><p class="review-schedule-summary-note">${note}</p></div>
      <a href="#review" class="btn secondary">Xem lịch ôn tập</a>
    </section>`;
  }

  const api = { render, renderSummary, renderForecast };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyReviewScheduleView = api;
})(globalThis);
