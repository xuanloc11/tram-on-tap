(function (root) {
  'use strict';
  const Progress = typeof module !== 'undefined' && module.exports ? require('./progress.js') : root.StudyProgress;
  const Schedule = typeof module !== 'undefined' && module.exports ? require('./review-schedule.js') : root.StudyReviewSchedule;
  const DAY = 86400000;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function parseExamDate(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(year, month - 1, day, 12);
    return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
  }

  function ordinal(date) {
    return Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / DAY);
  }

  function summarize(context) {
    const { subject, history = [], now = Date.now() } = context;
    if (!Number.isFinite(now) || !Number.isFinite(new Date(now).getTime())) throw new Error('Ngày tính kế hoạch ôn tập không hợp lệ.');
    const progress = Progress.summarize({ ...context, history });
    const schedule = Schedule.summarize({ ...context, history, now });
    const examDate = parseExamDate(subject.examDate);
    const today = new Date(now);
    const daysUntilExam = examDate ? ordinal(examDate) - ordinal(today) : null;
    const examEnd = examDate ? new Date(examDate.getFullYear(), examDate.getMonth(), examDate.getDate() + 1).getTime() : null;
    const dueBeforeExam = examDate
      ? schedule.questions.filter(row => row.dueAt !== null && row.dueAt < examEnd)
      : schedule.questions.filter(row => row.due);
    const neverReviewed = schedule.questions.filter(row => row.lastReviewedAt === null);
    const planIds = new Set([...dueBeforeExam, ...neverReviewed].map(row => row.question.id));
    const planCount = planIds.size;
    const studyDays = daysUntilExam !== null && daysUntilExam >= 0 ? daysUntilExam + 1 : null;
    const chapters = subject.chapters.map(chapter => {
      const progressChapter = progress.chapters.find(row => row.id === chapter.id);
      const rows = schedule.questions.filter(row => row.question.chapter === chapter.id);
      const dueNow = rows.filter(row => row.due).length;
      const scheduled = rows.filter(row => row.dueAt !== null && (examDate ? row.dueAt < examEnd : row.due)).length;
      const fresh = rows.filter(row => row.lastReviewedAt === null).length;
      return {
        id: chapter.id,
        title: chapter.title,
        total: progressChapter?.total || 0,
        answered: progressChapter?.answered || 0,
        coverage: progressChapter?.coverage || 0,
        accuracy: progressChapter?.accuracy ?? null,
        needsReview: progressChapter?.wrong || 0,
        dueNow,
        scheduled,
        neverReviewed: fresh,
        planned: new Set([...rows.filter(row => row.dueAt !== null && (examDate ? row.dueAt < examEnd : row.due)), ...rows.filter(row => row.lastReviewedAt === null)].map(row => row.question.id)).size
      };
    });
    return {
      subject,
      total: progress.total,
      answered: progress.answered,
      coverage: progress.coverage,
      accuracy: progress.accuracy,
      needsReview: progress.wrong,
      dueNow: schedule.due,
      neverReviewed: neverReviewed.length,
      scheduledBeforeExam: dueBeforeExam.length,
      planCount,
      daysUntilExam,
      studyDays,
      dailyTarget: studyDays ? Math.ceil(planCount / studyDays) : null,
      examDate,
      examDateIso: examDate ? `${String(examDate.getFullYear()).padStart(4, '0')}-${String(examDate.getMonth() + 1).padStart(2, '0')}-${String(examDate.getDate()).padStart(2, '0')}` : null,
      chapters
    };
  }

  function dateLabel(date) {
    return date.toLocaleDateString('vi-VN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function renderHomeSummary(context) {
    const data = summarize(context), esc = context.esc || escape;
    if (!data.examDate) return '';
    const time = data.daysUntilExam < 0 ? 'Ngày kiểm tra đã qua' : data.daysUntilExam === 0 ? 'Kiểm tra hôm nay' : `Còn ${data.daysUntilExam} ngày`;
    const plan = data.dailyTarget === null
      ? `${data.dueNow} câu đến hạn · ${data.neverReviewed} câu chưa gặp cần chú ý.`
      : `${data.planCount} câu cần xem trước ngày thi · khoảng ${data.dailyTarget} câu/ngày.`;
    return `<section class="exam-readiness-home" aria-labelledby="exam-readiness-home-title"><div><span class="eyebrow">${esc(time)}</span><h2 id="exam-readiness-home-title">Kế hoạch trước ngày thi</h2><p>${esc(plan)}</p></div><a class="btn secondary" href="#readiness">Xem kế hoạch ${context.icon ? context.icon('arrow') : '→'}</a></section>`;
  }

  function render(context) {
    const data = summarize(context), esc = context.esc || escape;
    const heading = context.heading || ((kicker, title, sub, action = '') => `<div class="page-heading"><div><div class="eyebrow">${kicker}</div><h1 tabindex="-1">${title}</h1><p class="page-sub">${sub}</p></div>${action}</div>`);
    const dateAction = '<a class="btn secondary" href="#manage-subjects">Cập nhật ngày kiểm tra</a>';
    const subtitle = `${esc(data.subject.name)} · Kế hoạch được tính từ tiến độ và lịch ôn hiện tại.`;
    const title = heading('ÔN TẬP CÓ MỤC TIÊU', 'Kế hoạch trước ngày thi', subtitle, data.examDate ? dateAction : '');
    let dateCopy;
    if (!data.examDate) dateCopy = '<div class="exam-readiness-date-message"><strong>Chưa có ngày kiểm tra.</strong><p>Thêm ngày kiểm tra cho môn học để tính nhịp ôn trung bình đến ngày đó.</p><a class="btn secondary" href="#manage-subjects">Đặt ngày kiểm tra</a></div>';
    else if (data.daysUntilExam < 0) dateCopy = `<div class="exam-readiness-date-message"><strong>Ngày kiểm tra đã qua</strong><p>${esc(dateLabel(data.examDate))}. Bạn vẫn có thể tiếp tục ôn ${data.dueNow} câu đến hạn và ${data.neverReviewed} câu chưa từng gặp.</p></div>`;
    else if (data.daysUntilExam === 0) dateCopy = `<div class="exam-readiness-date-message"><strong>Kiểm tra hôm nay</strong><p>${esc(dateLabel(data.examDate))}. Còn ${data.planCount} câu trong nhóm đến hạn trước ngày thi hoặc chưa từng gặp.</p></div>`;
    else dateCopy = `<div class="exam-readiness-date-message"><strong>Còn ${data.daysUntilExam} ngày</strong><p>${esc(dateLabel(data.examDate))}. Có ${data.planCount} câu đến hạn trước ngày thi hoặc chưa từng gặp; trung bình khoảng <b>${data.dailyTarget} câu mỗi ngày</b>, tính cả hôm nay và ngày thi.</p></div>`;
    const metrics = [
      [data.answered + '/' + data.total, 'Câu đã trả lời', `${data.coverage}% độ phủ`],
      [data.needsReview, 'Câu cần ôn lại', 'Sai hoặc bỏ trống gần nhất'],
      [data.dueNow, 'Câu đến hạn hôm nay', 'Theo lịch ôn hiện tại'],
      [data.neverReviewed, 'Câu chưa từng gặp', 'Chưa có lượt ôn hoàn thành']
    ];
    const chapterCards = data.chapters.map(chapter => `<article class="exam-readiness-chapter"><div class="exam-readiness-chapter-heading"><h3>${esc(chapter.title)}</h3><span class="pill">${chapter.answered}/${chapter.total} đã trả lời</span></div><progress max="100" value="${chapter.coverage}" aria-label="Độ phủ chương ${esc(chapter.title)}: ${chapter.coverage}%">${chapter.coverage}%</progress><div class="exam-readiness-chapter-stats"><span><b>${chapter.needsReview}</b> cần ôn lại</span><span><b>${chapter.dueNow}</b> đến hạn hôm nay</span><span><b>${chapter.scheduled}</b> đến hạn trước ngày thi</span><span><b>${chapter.neverReviewed}</b> chưa từng gặp</span></div><p>${chapter.accuracy === null ? 'Chưa có kết quả trả lời.' : `${chapter.accuracy}% đúng ở lần làm gần nhất.`}</p></article>`).join('');
    const note = data.examDate
      ? '<p class="exam-readiness-note">Ước lượng đếm mỗi câu đến hạn trước ngày thi và mỗi câu chưa từng gặp một lần. Nó chưa tính các lần lặp có thể phát sinh sau khi bạn ôn.</p>'
      : '<p class="exam-readiness-note">Số liệu dùng tiến độ bền vững của từng câu; câu sai hoặc bỏ trống có thể vừa cần ôn lại vừa nằm trong nhóm đến hạn.</p>';
    return `<section class="exam-readiness-page">${title}<section class="exam-readiness-overview" aria-label="Thời gian và khối lượng ôn tập"><div class="exam-readiness-date"><span class="eyebrow">NGÀY KIỂM TRA</span>${data.examDate ? `<time datetime="${data.examDateIso}">${esc(dateLabel(data.examDate))}</time>` : '<span class="exam-readiness-no-date">Chưa đặt ngày</span>'}</div>${dateCopy}</section><div class="exam-readiness-metrics">${metrics.map(([value, label, detail]) => `<article><strong>${esc(value)}</strong><span>${esc(label)}</span><small>${esc(detail)}</small></article>`).join('')}</div><section class="exam-readiness-actions" aria-label="Bắt đầu ôn tập"><a class="btn primary" href="#today">Bắt đầu lượt Hôm nay</a><a class="btn secondary" href="#review">Xem lịch ôn tập</a><a class="btn secondary" href="#progress">Tiến độ chi tiết</a></section><section class="exam-readiness-chapters" aria-labelledby="exam-readiness-chapters-title"><div class="section-heading"><div><h2 id="exam-readiness-chapters-title">Theo từng chương</h2><p>Các nhóm câu giúp bạn chọn phần cần ưu tiên.</p></div><a class="text-link" href="#chapters">Luyện theo chương →</a></div>${chapterCards ? `<div class="exam-readiness-chapter-list">${chapterCards}</div>` : '<div class="empty-state compact"><h3>Chưa có chương để lập kế hoạch.</h3><p>Thêm chương và câu hỏi để xem khối lượng ôn.</p><a href="#manage-subjects" class="btn primary">Quản lý môn học</a></div>'}</section>${note}</section>`;
  }

  const api = { summarize, renderHomeSummary, render };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyExamReadiness = api;
})(globalThis);
