(function (root) {
  'use strict';
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const array = value => Array.isArray(value) ? value : [];
  const known = value => Number.isSafeInteger(value) && value >= 0;
  const count = value => known(value) ? value.toLocaleString('vi-VN') : '—';
  const percent = value => Number.isInteger(value) && value >= 0 && value <= 100 ? value : null;
  const hasProgress = model => model.progressAvailable === true;
  const readCount = (model, item, key) => hasProgress(model) ? item[key] : null;
  const readPercent = (model, item, key) => hasProgress(model) ? percent(item[key]) : null;
  const fragment = value => typeof value === 'string' ? value : '';
  const attributes = values => Object.entries(values).filter(([, value]) => value !== undefined && value !== null).map(([key, value]) => ' ' + key + '="' + esc(value) + '"').join('');
  const button = (label, data, kind = 'secondary', disabled = false) => '<button type="button" class="btn ' + kind + '"' + attributes(data) + (disabled ? ' disabled' : '') + '>' + esc(label) + '</button>';
  const open = (subject, destination, label, kind = 'secondary', chapter) => button(label, { 'data-action': 'station-open', 'data-subject': subject.id, 'data-destination': destination, 'data-chapter': chapter }, kind);
  const practice = (subject, chapter, kind, label, primary = false, disabled = false) => button(label, { 'data-action': 'station-practice', 'data-subject': subject.id, 'data-chapter': chapter.id, 'data-kind': kind }, primary ? 'primary' : 'secondary', disabled);
  function heading(ctx, kicker, title, copy, aside = '') {
    return typeof ctx.heading === 'function' ? ctx.heading(esc(kicker), esc(title), esc(copy), aside) : '<div class="page-heading"><div><p class="eyebrow">' + esc(kicker) + '</p><h1 tabindex="-1">' + esc(title) + '</h1><p class="page-sub">' + esc(copy) + '</p></div>' + aside + '</div>';
  }
  function context(ctx = {}) {
    const model = ctx.model && typeof ctx.model === 'object' ? ctx.model : { subjects: [], priorities: [], totals: {}, progressAvailable: false };
    const subjects = array(model.subjects), selected = subjects.find(subject => subject.id === ctx.subjectId) || null;
    return { ctx, model, subjects, selected, totals: model.totals || {} };
  }
  function chapterFor(subject, kind) {
    const metric = { scheduled: 'due', mistakes: 'wrong', unseen: 'unseen', practice: 'questionCount' }[kind];
    return metric ? array(subject.chapters).find(chapter => known(chapter[metric]) && chapter[metric] > 0) : null;
  }
  function nextAction(model, subject, primary = false) {
    if (!hasProgress(model)) return (subject.materialCount > 0 ? open(subject, 'materials', 'Đọc lý thuyết', primary ? 'primary' : 'secondary') : '') + open(subject, 'manage-data', 'Khôi phục tiến độ', primary && !(subject.materialCount > 0) ? 'primary' : 'secondary');
    const kind = subject.action, labels = { scheduled: 'Ôn câu đến hạn', mistakes: 'Ôn câu sai & bỏ trống', unseen: 'Luyện câu chưa trả lời', practice: 'Luyện một lượt' };
    const chapter = chapterFor(subject, kind);
    if (chapter && labels[kind]) return practice(subject, chapter, kind, labels[kind], primary);
    if (kind === 'materials') return open(subject, 'materials', 'Đọc lý thuyết', primary ? 'primary' : 'secondary');
    if (kind === 'setup') return open(subject, array(subject.chapters).length ? 'manage-questions' : 'manage-subjects', array(subject.chapters).length ? 'Thêm câu hỏi cho môn' : 'Thêm chương cho môn', primary ? 'primary' : 'secondary');
    return open(subject, kind === 'scheduled' ? 'review' : 'roadmap', kind === 'scheduled' ? 'Xem lịch ôn của môn' : 'Mở lộ trình môn', primary ? 'primary' : 'secondary');
  }
  function progressNotice(model) {
    return hasProgress(model) ? '' : '<div class="st-notice" role="status"><p>Chưa đọc được tiến độ học tập. Các số câu đến hạn, câu sai và câu chưa trả lời đang để trống. Bạn vẫn có thể đọc lý thuyết; hãy khôi phục tiến độ trước khi bắt đầu hoặc tiếp tục một lượt học.</p><a class="btn secondary" href="#manage-data">Mở sao lưu & khôi phục</a></div>';
  }
  function examBadge(subject) {
    const state = subject.examState;
    let label = 'Chưa đặt ngày kiểm tra';
    if (state === 'today') label = 'Kiểm tra hôm nay';
    else if (state === 'past') label = 'Đã qua ngày kiểm tra';
    else if (state === 'upcoming') label = known(subject.examDays) ? 'Còn ' + count(subject.examDays) + ' ngày đến kiểm tra' : 'Sắp đến ngày kiểm tra';
    const date = subject.examDate ? new Date(subject.examDate + 'T12:00:00') : null;
    const detail = date && Number.isFinite(date.getTime()) ? ' · ' + date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '';
    return '<span class="st-badge st-exam st-exam-' + (['today', 'past', 'upcoming'].includes(state) ? state : 'none') + '">' + esc(label + detail) + '</span>';
  }
  function coverage(model, item, label) {
    const total = item.questionCount, answered = readCount(model, item, 'answered'), value = readPercent(model, item, 'coverage');
    if (!known(total) || total === 0) return '<p class="st-meta">Chưa có câu hỏi để tính mức bao phủ.</p>';
    if (!hasProgress(model) || !known(answered) || value === null) return '<div class="st-progress st-progress-unknown"><p>Đã trả lời: chưa đọc được tiến độ.</p></div>';
    return '<div class="st-progress"><p><span>Đã trả lời ' + count(answered) + ' / ' + count(total) + ' câu</span><strong>' + value + '%</strong></p><progress max="100" value="' + value + '" aria-label="' + esc('Đã trả lời ' + answered + ' trên ' + total + ' câu của ' + label) + '">' + value + '%</progress></div>';
  }
  function needCounts(model, subject) {
    return '<dl class="st-needs"><div><dt>Đến hạn</dt><dd>' + count(readCount(model, subject, 'due')) + '</dd></div><div><dt>Sai / bỏ trống</dt><dd>' + count(readCount(model, subject, 'wrong')) + '</dd></div><div><dt>Chưa trả lời</dt><dd>' + count(readCount(model, subject, 'unseen')) + '</dd></div></dl>';
  }
  function materialLinks(subject, items, chapter, limit = 4) {
    const materials = array(items), visible = materials.slice(0, limit);
    if (!visible.length) return '';
    return '<ul class="rm-materials">' + visible.map(item => '<li>' + button(item.title, { 'data-action': 'station-material', 'data-subject': subject.id, 'data-id': item.id }, 'text') + '</li>').join('') + '</ul>' + (materials.length > limit ? open(subject, 'materials', 'Xem tất cả ' + count(materials.length) + ' bài lý thuyết', 'secondary', chapter) : '');
  }
  function homeHero(model, subjects, priorities, active) {
    const activeSubject = hasProgress(model) && active?.status === 'active' ? subjects.find(subject => subject.id === active.subjectId) : null;
    const next = priorities[0] || subjects[0];
    if (!activeSubject && !next) return '<section class="st-hero st-empty"><div><p class="eyebrow">BẮT ĐẦU TỪ ĐIỀU BẠN MUỐN HỌC</p><h2>Tạo môn đầu tiên của bạn.</h2><p>Thêm lý thuyết, câu hỏi và chương học. Trạm sẽ giúp bạn chọn điều cần ôn tiếp theo.</p><a class="btn primary" href="#manage-subjects">Tạo môn học</a></div></section>';
    const subject = activeSubject || next;
    const title = activeSubject ? 'Tiếp tục đúng chỗ đang dở.' : 'Một bước rõ ràng cho lượt học tới.';
    const copy = activeSubject ? (active.label || 'Bài đang làm') + ' · ' + activeSubject.name + '. Bài làm đang được giữ trên trình duyệt này.' : subject.name + ' · ' + (subject.reason || 'Mở lộ trình để chọn chương và cách học phù hợp.');
    const primary = activeSubject ? button('Tiếp tục bài đang làm', { 'data-action': 'resume' }, 'primary') : nextAction(model, subject, true);
    return '<section class="st-hero' + (activeSubject ? ' st-continue' : '') + '" aria-labelledby="station-hero-title"><div class="st-hero-copy"><p class="eyebrow">' + (activeSubject ? 'BẠN CÒN MỘT LƯỢT HỌC ĐANG DỞ' : 'CHỌN VIỆC CẦN LÀM TIẾP THEO') + '</p><h2 id="station-hero-title">' + title + '</h2><p>' + esc(copy) + '</p><div class="st-actions">' + primary + open(subject, 'roadmap', 'Xem lộ trình môn') + '</div></div><ol class="st-steps" aria-label="Nhịp tự học"><li><strong>Đọc để hiểu</strong><span>Lý thuyết và ví dụ do bạn xây dựng</span></li><li><strong>Luyện để kiểm tra</strong><span>Trả lời, xem lời giải và tìm chỗ chưa chắc</span></li><li><strong>Ôn đúng lúc</strong><span>Quay lại câu đến hạn và câu cần xem thêm</span></li></ol></section>';
  }
  function globalSummary(model, totals) {
    const metrics = [
      ['due', 'Câu đến hạn', hasProgress(model) ? totals.due : null, hasProgress(model) ? 'Đã đến lịch ôn lại' : 'Chưa đọc được tiến độ'],
      ['wrong', 'Câu cần xem lại', hasProgress(model) ? totals.wrong : null, hasProgress(model) ? 'Sai hoặc bỏ trống ở lần ôn gần nhất' : 'Chưa đọc được tiến độ'],
      ['questions', 'Câu hỏi trong thư viện', totals.questions, 'Của tất cả các môn'],
      ['materials', 'Bài lý thuyết', totals.materials, 'Nội dung bạn có thể đọc và chỉnh sửa']
    ];
    return '<section class="st-summary" aria-label="Tổng quan tất cả môn học">' + metrics.map(([key, label, value, copy]) => '<div class="st-metric" data-station-metric="' + key + '"><span>' + label + '</span><strong>' + count(value) + '</strong><small>' + copy + '</small></div>').join('') + '</section>';
  }
  function prioritiesView(model, subjects, priorities) {
    if (!subjects.length) return '';
    return '<section class="st-priority-section" aria-labelledby="station-priorities-title"><div class="section-heading"><div><h2 id="station-priorities-title">Ưu tiên cho lượt học tới</h2><p>Gợi ý từ nội dung và tiến độ hiện có. Bạn chủ động chọn môn muốn học.</p></div></div>' + (priorities.length ? '<ol class="st-priorities">' + priorities.slice(0, 3).map((subject, index) => '<li class="st-priority-card" data-subject="' + esc(subject.id) + '"><div class="st-meta"><span class="st-badge">Ưu tiên ' + (index + 1) + '</span>' + examBadge(subject) + '</div><h3 id="station-priority-' + index + '">' + esc(subject.name) + '</h3><p>' + esc(subject.reason || 'Chọn chương và bắt đầu từ một lượt học ngắn.') + '</p>' + needCounts(model, subject) + '<div class="st-actions">' + nextAction(model, subject, true) + open(subject, 'roadmap', 'Xem lộ trình') + '</div></li>').join('') + '</ol>' : '<p class="st-meta">Chưa có gợi ý ưu tiên. Mở một môn bên dưới để chọn nội dung bạn muốn học.</p>') + '</section>';
  }
  function subjectsView(model, subjects, selected) {
    return '<section aria-labelledby="station-subjects-title"><div class="section-heading"><div><h2 id="station-subjects-title">Tất cả môn của bạn</h2><p>' + count(subjects.length) + ' môn học · Mức bao phủ chỉ tính câu đã chọn đáp án cho nội dung hiện tại.</p></div><a class="btn secondary" href="#manage-subjects">Quản lý môn học</a></div>' + (subjects.length ? '<div class="st-subjects">' + subjects.map((subject, index) => '<article class="st-subject-card' + (selected?.id === subject.id ? ' is-current' : '') + '" data-subject="' + esc(subject.id) + '" aria-labelledby="station-subject-' + index + '"><div class="st-meta">' + (selected?.id === subject.id ? '<span class="st-badge">Đang chọn</span>' : '') + examBadge(subject) + '</div><h3 id="station-subject-' + index + '">' + esc(subject.name) + '</h3>' + (subject.description ? '<p class="st-subject-description">' + esc(subject.description) + '</p>' : '') + '<p class="st-meta">' + count(subject.questionCount) + ' câu hỏi · ' + count(subject.materialCount) + ' bài lý thuyết · ' + count(subject.examCount) + ' đề thi</p>' + coverage(model, subject, subject.name) + needCounts(model, subject) + '<div class="st-actions">' + open(subject, 'roadmap', 'Mở lộ trình môn', selected?.id === subject.id ? 'primary' : 'secondary') + (subject.materialCount > 0 ? open(subject, 'materials', 'Đọc lý thuyết') : '') + '</div></article>').join('') + '</div>' : '<div class="st-empty"><p>Thư viện chưa có môn học.</p><a class="btn primary" href="#manage-subjects">Thêm môn đầu tiên</a></div>') + '</section>';
  }
  function selectedView(ctx, model, selected) {
    if (!selected) return '';
    const hasQuestions = selected.questionCount > 0;
    let guidance = '';
    if (!hasQuestions) guidance = '<div class="st-empty"><h3>' + (selected.materialCount > 0 ? 'Bắt đầu bằng việc đọc và xây câu hỏi.' : 'Thêm nội dung đầu tiên cho môn.') + '</h3><p>' + (selected.materialCount > 0 ? 'Môn đã có lý thuyết. Bạn có thể đọc trước, rồi bổ sung câu hỏi để luyện tập và theo dõi tiến độ.' : 'Thêm lý thuyết hoặc câu hỏi của bạn. Lộ trình sẽ phản ánh nội dung sau khi lưu.') + '</p><div class="st-actions">' + open(selected, 'materials', selected.materialCount > 0 ? 'Đọc lý thuyết của môn' : 'Soạn lý thuyết', 'primary') + open(selected, array(selected.chapters).length ? 'manage-questions' : 'manage-subjects', array(selected.chapters).length ? 'Thêm câu hỏi' : 'Thêm chương') + '</div></div>';
    const exam = selected.examCount > 0 ? '<section class="st-exam-start"><div><h3>Kiểm tra bằng một đề thử</h3><p>' + count(selected.examCount) + ' cấu trúc đề trong ' + esc(selected.name) + '. Đề ngẫu nhiên dùng cấu trúc đầu tiên của môn đang chọn.</p></div><div class="st-actions">' + button('Bắt đầu đề ngẫu nhiên', { 'data-action': 'random' }, 'primary', !hasProgress(model)) + open(selected, 'exams', 'Chọn đề trong kho') + '</div></section>' : '';
    return '<section class="st-current" aria-labelledby="station-current-title" data-current-subject="' + esc(selected.id) + '"><div class="section-heading"><div><p class="eyebrow">MÔN ĐANG CHỌN</p><h2 id="station-current-title">' + esc(selected.name) + '</h2><p>Giữ mục tiêu, tài liệu và cách luyện tập trong cùng một nhịp học.</p></div>' + open(selected, 'roadmap', 'Theo lộ trình môn') + '</div>' + guidance + fragment(ctx.pinnedHtml) + fragment(ctx.dailyGoalHtml) + (hasQuestions && hasProgress(model) ? fragment(ctx.todayHtml) : '') + (hasQuestions && selected.examCount > 0 && hasProgress(model) && selected.answered > 0 ? fragment(ctx.readinessHtml) : '') + exam + '</section>';
  }
  function renderHome(input = {}) {
    const { ctx, model, subjects, selected, totals } = context(input);
    const ids = new Set(subjects.map(subject => subject.id)), priorities = array(model.priorities).filter(subject => subject && ids.has(subject.id));
    return '<div class="station-page" data-progress-available="' + hasProgress(model) + '">' +
      heading(ctx, 'MỘT NƠI CHO MỌI MÔN HỌC', 'Trạm ôn tập của bạn', 'Biết điều cần ôn, chọn bước tiếp theo và giữ nhịp học theo cách của bạn.') +
      progressNotice(model) + homeHero(model, subjects, priorities, ctx.active) + globalSummary(model, totals) +
      prioritiesView(model, subjects, priorities) + subjectsView(model, subjects, selected) + selectedView(ctx, model, selected) + fragment(ctx.startHtml) +
      '<p class="st-footnote">Số câu đến hạn, sai / bỏ trống và chưa trả lời có thể trùng nhau. Các thống kê chỉ mô tả nội dung hiện tại trong thư viện, không bảo đảm mức độ sẵn sàng cho một kỳ thi.</p></div>';
  }
  function chapterSteps(model, subject, chapter) {
    const available = hasProgress(model), countQuestions = known(chapter.questionCount) ? chapter.questionCount : 0;
    const definitions = [
      { kind: 'scheduled', title: 'Ôn câu đến hạn', metric: 'due', label: 'Ôn nhóm đến hạn', empty: 'Chưa có câu đến hạn trong chương.' },
      { kind: 'mistakes', title: 'Xem lại câu sai & bỏ trống', metric: 'wrong', label: 'Ôn câu sai & bỏ trống', empty: 'Chưa có câu sai hoặc bỏ trống cần xem lại.' },
      { kind: 'unseen', title: 'Khám phá câu chưa trả lời', metric: 'unseen', label: 'Luyện câu chưa trả lời', empty: countQuestions ? 'Đã chọn đáp án cho tất cả câu hiện có.' : 'Thêm câu hỏi để bắt đầu chương.' },
      { kind: 'practice', title: 'Luyện tập duy trì', metric: 'questionCount', label: 'Luyện một lượt của chương', empty: 'Chưa có câu hỏi trong chương.' }
    ];
    return '<ol class="rm-steps" aria-label="Thứ tự luyện tập gợi ý">' + definitions.map(step => {
      const value = step.kind === 'practice' ? chapter.questionCount : readCount(model, chapter, step.metric);
      const enabled = available && known(value) && value > 0, suggested = chapter.action === step.kind;
      const copy = !available ? 'Khôi phục tiến độ trước khi bắt đầu luyện tập.' : enabled ? (step.kind === 'practice' ? 'Câu hỏi hiện có; mỗi lượt lấy tối đa 12 câu.' : step.kind === 'unseen' ? 'Chưa từng chọn đáp án, bao gồm câu mới chỉ bỏ trống.' : step.kind === 'mistakes' ? 'Kết quả gần nhất là sai hoặc bỏ trống.' : 'Đã đến thời điểm ôn lại theo lịch hiện tại.') : step.empty;
      return '<li class="rm-step' + (suggested ? ' is-suggested' : '') + '" data-kind="' + step.kind + '"><div class="rm-step-heading"><h4>' + step.title + '</h4>' + (suggested && enabled ? '<span class="st-badge">Gợi ý bắt đầu</span>' : '') + '</div><p class="rm-step-count"><strong>' + count(value) + '</strong> câu</p><p>' + copy + '</p>' + practice(subject, chapter, step.kind, step.label, suggested && enabled, !enabled) + '</li>';
    }).join('') + '</ol>';
  }
  function chapterView(model, subject, chapter) {
    const accuracy = readPercent(model, chapter, 'accuracy');
    return '<article class="rm-chapter" tabindex="-1" id="roadmap-chapter-' + esc(chapter.id) + '" data-chapter="' + esc(chapter.id) + '" aria-labelledby="roadmap-chapter-title-' + esc(chapter.id) + '"><header class="rm-chapter-heading"><div><span class="st-badge">Chương ' + esc(chapter.id) + '</span><h3 id="roadmap-chapter-title-' + esc(chapter.id) + '">' + esc(chapter.title) + '</h3><p class="st-meta">' + count(chapter.questionCount) + ' câu hỏi · ' + count(chapter.materialCount) + ' bài lý thuyết</p></div>' + open(subject, 'progress', 'Xem tiến độ môn') + '</header>' + coverage(model, chapter, chapter.title) +
      '<dl class="rm-stats"><div><dt>Đã trả lời</dt><dd>' + count(readCount(model, chapter, 'answered')) + ' / ' + count(chapter.questionCount) + '</dd></div><div><dt>Đúng gần nhất</dt><dd>' + count(readCount(model, chapter, 'correct')) + '</dd></div><div><dt>Sai / bỏ trống gần nhất</dt><dd>' + count(readCount(model, chapter, 'wrong')) + '</dd></div><div><dt>Tỷ lệ đúng trên câu đã ôn</dt><dd>' + (accuracy === null ? 'Chưa có dữ liệu' : accuracy + '%') + '</dd></div></dl>' +
      '<section class="rm-theory" aria-labelledby="roadmap-theory-' + esc(chapter.id) + '"><h4 id="roadmap-theory-' + esc(chapter.id) + '">Đọc lý thuyết trước khi luyện</h4>' + (chapter.materialCount > 0 ? materialLinks(subject, chapter.materials, chapter.id) : '<p>Chưa có bài lý thuyết gắn với chương này.</p>') + '<div class="rm-actions">' + open(subject, 'materials', chapter.materialCount > 0 ? 'Thư viện lý thuyết của chương' : 'Thêm lý thuyết cho chương', 'secondary', chapter.id) + '</div></section>' + chapterSteps(model, subject, chapter) + '</article>';
  }
  function generalTheory(subject) {
    if (!(subject.generalMaterialCount > 0)) return '';
    return '<section class="rm-general" aria-labelledby="roadmap-general-title"><div><p class="eyebrow">NỀN TẢNG CHUNG</p><h2 id="roadmap-general-title">Lý thuyết chung của môn</h2><p>' + count(subject.generalMaterialCount) + ' bài chưa gắn với một chương cụ thể.</p></div>' + materialLinks(subject, subject.generalMaterials, 'general') + '<div class="rm-actions">' + open(subject, 'materials', 'Mở lý thuyết chung', 'secondary', 'general') + '</div></section>';
  }
  function renderRoadmap(input = {}) {
    const { ctx, model, selected: subject } = context(input);
    if (!subject) return '<div class="roadmap-page">' + heading(ctx, 'LỘ TRÌNH HỌC TẬP', 'Chọn môn để mở lộ trình', 'Môn học không còn tồn tại hoặc chưa được chọn.') + '<a class="btn primary" href="#home">Về trạm ôn tập</a></div>';
    const chapters = array(subject.chapters);
    return '<div class="roadmap-page" data-subject="' + esc(subject.id) + '" data-progress-available="' + hasProgress(model) + '">' + heading(ctx, 'ĐỌC HIỂU · LUYỆN TẬP · ÔN LẠI', 'Lộ trình môn học', subject.name + ' · Bắt đầu từ nhóm cần ưu tiên trong từng chương.', open(subject, 'materials', 'Mở thư viện lý thuyết')) + progressNotice(model) +
      '<section class="rm-summary" aria-labelledby="roadmap-summary-title"><div><p class="eyebrow">MÔN ĐANG CHỌN</p><h2 id="roadmap-summary-title">' + esc(subject.name) + '</h2>' + (subject.description ? '<p>' + esc(subject.description) + '</p>' : '') + '<div class="st-meta">' + examBadge(subject) + '<span>' + count(chapters.length) + ' chương · ' + count(subject.materialCount) + ' bài lý thuyết · ' + count(subject.examCount) + ' đề thi</span></div></div>' + coverage(model, subject, subject.name) + needCounts(model, subject) + '<div class="rm-actions">' + nextAction(model, subject, true) + open(subject, 'review', 'Xem lịch ôn') + open(subject, 'manage-questions', 'Quản lý câu hỏi') + '</div></section>' +
      '<p id="roadmap-metrics-note" class="st-footnote">Ưu tiên ôn đến hạn → xem lại câu sai / bỏ trống → luyện câu chưa trả lời → luyện tập duy trì. Các nhóm có thể trùng nhau nên không cộng các số để tính tổng. Mức bao phủ là số câu từng chọn đáp án trên ngân hàng hiện tại; câu chỉ bỏ trống vẫn chưa được tính là đã trả lời.</p>' + generalTheory(subject) +
      (chapters.length ? '<section aria-labelledby="roadmap-chapters-title"><div class="section-heading"><div><h2 id="roadmap-chapters-title">Từng chương, một bước rõ ràng</h2><p>Đọc ý chính rồi chọn nhóm câu phù hợp. Kết quả được cập nhật sau lượt học.</p></div></div><div class="rm-chapters">' + chapters.map(chapter => chapterView(model, subject, chapter)).join('') + '</div></section>' : '<section class="st-empty" aria-labelledby="roadmap-empty-title"><h2 id="roadmap-empty-title">Môn chưa có chương.</h2><p>' + (subject.generalMaterialCount > 0 ? 'Bạn vẫn có thể đọc lý thuyết chung ở trên. Thêm chương khi muốn sắp xếp câu hỏi và bắt đầu luyện tập.' : 'Bạn có thể soạn lý thuyết chung ngay, hoặc thêm chương để sắp xếp câu hỏi theo nội dung học.') + '</p><div class="rm-actions">' + open(subject, 'manage-subjects', 'Thêm chương cho môn', 'primary') + open(subject, 'materials', 'Soạn lý thuyết chung') + '</div></section>') +
      '<p class="st-footnote">Đây là thống kê để chọn việc học tiếp theo, không phải chứng nhận đã nắm vững kiến thức. Bạn có thể mở Tiến độ để xem chi tiết theo nội dung câu hỏi hiện tại.</p></div>';
  }
  function renderNext(input = {}) {
    const { ctx, model, selected: subject } = context(input); if (!subject) return '';
    const chapter = array(subject.chapters).find(item => item.id === ctx.chapter) || null;
    const due = readCount(model, chapter || subject, 'due');
    const materials = chapter ? chapter.materialCount : subject.materialCount;
    const reason = !hasProgress(model) ? 'Chưa đọc được tiến độ để chọn nhóm ưu tiên. Bạn có thể đọc lại lý thuyết hoặc mở lộ trình của môn.' : chapter?.reason || subject.reason || 'Đọc lại phần cần làm rõ và chọn một lượt học tiếp theo khi bạn sẵn sàng.';
    return '<section class="st-next" aria-labelledby="station-next-title" data-subject="' + esc(subject.id) + '"><div><p class="eyebrow">GIỮ NHỊP HỌC THEO CÁCH CỦA BẠN</p><h2 id="station-next-title">Bước tiếp theo</h2><p class="st-meta">' + esc(subject.name + (chapter ? ' · ' + chapter.title : '')) + '</p><p>' + esc(reason) + '</p></div><div class="st-actions">' + open(subject, 'roadmap', 'Về lộ trình môn', 'primary', chapter?.id) + (due > 0 ? open(subject, 'review', 'Xem ' + count(due) + ' câu đến hạn', 'secondary', chapter?.id) : '') + (materials > 0 ? open(subject, 'materials', 'Đọc lại lý thuyết', 'secondary', chapter?.id) : '') + '</div></section>';
  }
  const api = { renderHome, renderRoadmap, renderNext };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyStationUI = api;
})(globalThis);
