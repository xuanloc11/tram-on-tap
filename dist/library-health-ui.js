(function (root) {
  'use strict';
  const PAGE_SIZE = 12, MAX_EXPORT_BYTES = 5 * 1024 * 1024;
  const TYPES = [
    ['missing_explanation', 'Chưa có giải thích'],
    ['missing_source', 'Chưa có nguồn tham chiếu'],
    ['missing_topic', 'Chưa có chủ đề'],
    ['duplicate_question', 'Nhóm câu hỏi trùng nội dung'],
    ['chapter_without_questions', 'Chương chưa có câu hỏi'],
    ['chapter_without_materials', 'Chương chưa có lý thuyết']
  ];
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const number = value => Number(value || 0).toLocaleString('vi-VN');
  const defaults = () => ({ subjectId: '', type: 'all', page: 1 });
  const knownType = type => type === 'all' || TYPES.some(item => item[0] === type);
  const label = type => TYPES.find(item => item[0] === type)?.[1] || 'Tất cả gợi ý';
  const button = (action, text, attrs = '', primary = false) => '<button type="button" class="lh-button' + (primary ? ' lh-primary' : '') + '" data-library-health-action="' + action + '"' + (attrs ? ' ' + attrs : '') + '>' + escape(text) + '</button>';

  function create(ctx) {
    let app = null, mounted = false, lastHash = null, draft = defaults(), applied = defaults(), cache = null, transientError = '';
    const hash = () => String(root.location?.hash || '#library-health');
    const subjects = lib => Array.isArray(lib?.subjects) ? lib.subjects : [];
    const findSubject = (lib, id) => subjects(lib).find(subject => subject.id === id);
    const pageRoot = () => app?.querySelector('[data-library-health-root]');
    const formNow = () => pageRoot()?.querySelector('[data-library-health-form]');
    const core = () => {
      if (typeof root.StudyLibraryHealth?.inspect !== 'function') throw Error('Chưa tải được công cụ kiểm tra thư viện. Hãy tải lại trang rồi thử lại.');
      return root.StudyLibraryHealth;
    };
    function readRoute() {
      const currentHash = hash(), mark = currentHash.indexOf('?'), path = mark < 0 ? currentHash : currentHash.slice(0, mark), search = mark < 0 ? '' : currentHash.slice(mark + 1);
      const scope = defaults();
      let error = '';
      if (path !== '#library-health') error = 'Liên kết kiểm tra thư viện không hợp lệ. Hãy đặt lại bộ lọc.';
      try {
        // URLSearchParams alone replaces malformed UTF-8 instead of rejecting it.
        search.split('&').forEach(part => part.split('=').forEach(value => decodeURIComponent(value.replace(/\+/g, ' '))));
      } catch (_) { error = 'Liên kết có ký tự mã hóa không hợp lệ. Hãy đặt lại bộ lọc.'; }
      const params = new URLSearchParams(search);
      for (const key of params.keys()) {
        if (!['subjectId', 'type', 'page'].includes(key)) error = 'Liên kết có bộ lọc không được hỗ trợ. Hãy chọn lại bộ lọc hoặc đặt lại.';
        else if (params.getAll(key).length > 1) error = 'Liên kết có bộ lọc bị lặp. Hãy chọn lại bộ lọc và bấm Áp dụng bộ lọc.';
      }
      for (const key of ['subjectId', 'type', 'page']) if (params.has(key)) scope[key] = params.get(key);
      if (typeof scope.page === 'string') {
        if (!/^[1-9]\d*$/.test(scope.page) || !Number.isSafeInteger(Number(scope.page))) error = 'Số trang trong liên kết không hợp lệ. Hãy áp dụng lại bộ lọc để bắt đầu từ trang đầu.';
        else scope.page = Number(scope.page);
      }
      return { hash: currentHash, scope, error };
    }
    function validateScope(scope, lib) {
      if (typeof scope.subjectId !== 'string' || (scope.subjectId !== '' && !findSubject(lib, scope.subjectId))) throw Error('Môn học trong bộ lọc không còn tồn tại hoặc không hợp lệ. Hãy chọn lại môn học.');
      if (!knownType(scope.type)) throw Error('Loại gợi ý trong bộ lọc không hợp lệ. Hãy chọn lại loại gợi ý.');
      if (!Number.isSafeInteger(scope.page) || scope.page < 1) throw Error('Số trang không hợp lệ. Hãy áp dụng lại bộ lọc để bắt đầu từ trang đầu.');
    }
    function scan(lib, subjectId) {
      const snapshot = JSON.stringify(lib), report = core().inspect(lib, { subjectId });
      if (typeof snapshot !== 'string' || JSON.stringify(lib) !== snapshot) throw Error('Thư viện thay đổi trong lúc kiểm tra. Hãy bấm Quét lại.');
      cache = { subjectId, snapshot, report, stale: false };
      return report;
    }
    function isStale(lib) {
      if (!cache) return false;
      if (JSON.stringify(lib) !== cache.snapshot) cache.stale = true;
      return cache.stale;
    }
    function capture(form = formNow()) {
      if (!form?.elements?.subjectId || !form.elements.type) return;
      draft = { subjectId: form.elements.subjectId.value, type: form.elements.type.value, page: 1 };
    }
    const dirty = () => draft.subjectId !== applied.subjectId || draft.type !== applied.type;
    const filteredIssues = report => applied.type === 'all' ? report.issues : report.issues.filter(issue => issue.type === applied.type);
    function heading() {
      const kicker = 'CHĂM CHÚT NỘI DUNG', title = 'Kiểm tra thư viện', sub = 'Xem các gợi ý biên tập để bổ sung thông tin và rà soát nội dung trong thư viện.';
      return ctx.heading ? ctx.heading(escape(kicker), escape(title), escape(sub)) : '<div class="page-heading"><div><div class="eyebrow">' + kicker + '</div><h1 tabindex="-1">' + title + '</h1><p class="page-sub">' + sub + '</p></div></div>';
    }
    function option(value, text, selected) { return '<option value="' + escape(value) + '"' + (value === selected ? ' selected' : '') + '>' + escape(text) + '</option>'; }
    function formView(lib, currentHash, error) {
      const invalidSubject = draft.subjectId !== '' && !findSubject(lib, draft.subjectId), invalidType = !knownType(draft.type);
      return '<form id="library-health-form" class="lh-form" data-library-health-form data-library-health-route="' + escape(currentHash) + '" aria-describedby="library-health-filter-help">' +
        '<p id="library-health-error" class="lh-error lh-wide" role="alert" tabindex="-1"' + (error ? '' : ' hidden') + '>' + escape(error) + '</p>' +
        '<label class="lh-field" for="library-health-subject">Môn học<select id="library-health-subject" name="subjectId"' + (invalidSubject ? ' aria-invalid="true" aria-describedby="library-health-subject-error"' : '') + '>' + option('', 'Tất cả môn học', draft.subjectId) + (invalidSubject ? option(draft.subjectId, 'Môn không còn tồn tại — chọn lại', draft.subjectId) : '') + subjects(lib).map(subject => option(subject.id, subject.name, draft.subjectId)).join('') + '</select>' + (invalidSubject ? '<span id="library-health-subject-error" class="lh-field-error">Môn học không hợp lệ. Hãy chọn lại.</span>' : '') + '</label>' +
        '<label class="lh-field" for="library-health-type">Loại gợi ý<select id="library-health-type" name="type"' + (invalidType ? ' aria-invalid="true" aria-describedby="library-health-type-error"' : '') + '>' + (invalidType ? option(draft.type, 'Loại không hợp lệ — chọn lại', draft.type) : '') + option('all', 'Tất cả gợi ý', draft.type) + TYPES.map(item => option(item[0], item[1], draft.type)).join('') + '</select>' + (invalidType ? '<span id="library-health-type-error" class="lh-field-error">Loại gợi ý không hợp lệ. Hãy chọn lại.</span>' : '') + '</label>' +
        '<div class="lh-actions lh-form-actions"><button type="submit" class="lh-button lh-primary">Áp dụng bộ lọc</button>' + button('reset', 'Đặt lại bộ lọc') + '</div>' +
        '<p id="library-health-filter-help" class="lh-help lh-wide">Bộ lọc được áp dụng khi bấm Áp dụng bộ lọc. Mỗi trang hiển thị tối đa 12 gợi ý.</p>' +
        '<p id="library-health-draft" class="lh-help lh-wide" role="status"' + (dirty() ? '' : ' hidden') + '>Bạn đang sửa bộ lọc. Bấm Áp dụng bộ lọc để cập nhật kết quả.</p></form>';
    }
    function overview(report) {
      const totals = report.totals, metrics = [['Môn học', totals.subjects], ['Chương', totals.chapters], ['Câu hỏi', totals.questions], ['Bài lý thuyết', totals.materials], ['Gợi ý biên tập', totals.issues], ['Câu hỏi có gợi ý', totals.affectedQuestions], ['Nhóm trùng nội dung', totals.duplicateGroups]];
      return '<section class="lh-section" aria-labelledby="library-health-overview"><h2 id="library-health-overview">Tổng quan phạm vi</h2><p class="lh-help">Các số tổng quan và số lượng theo loại bao gồm mọi gợi ý trong môn đã chọn, trước khi lọc theo loại. Một câu hỏi có thể xuất hiện trong nhiều gợi ý.</p><dl class="lh-metrics">' + metrics.map(item => '<div><dt>' + item[0] + '</dt><dd>' + number(item[1]) + '</dd></div>').join('') + '</dl></section>' +
        '<section class="lh-section" aria-labelledby="library-health-categories"><h2 id="library-health-categories">Gợi ý theo loại</h2><dl class="lh-categories">' + TYPES.map(item => '<div data-library-health-category="' + item[0] + '"><dt>' + item[1] + '</dt><dd data-library-health-count="' + item[0] + '">' + number(report.counts[item[0]]) + '</dd></div>').join('') + '</dl></section>' +
        '<section class="lh-section" aria-labelledby="library-health-subjects"><h2 id="library-health-subjects">Tổng quan môn học</h2><div class="lh-subjects">' + report.subjects.map(subject => '<article class="lh-subject" data-library-health-subject="' + escape(subject.id) + '"><h3>' + escape(subject.name) + '</h3><p class="lh-id">Mã môn: <code>' + escape(subject.id) + '</code></p><dl>' + [['Chương', subject.chapters], ['Câu hỏi', subject.questions], ['Bài lý thuyết', subject.materials], ['Gợi ý', subject.issues]].map(item => '<div><dt>' + item[0] + '</dt><dd>' + number(item[1]) + '</dd></div>').join('') + '</dl></article>').join('') + '</div></section>';
    }
    function issueView(issue, stale) {
      const attrs = 'data-library-health-subject-id="' + escape(issue.subjectId) + '"', disabled = stale ? ' disabled aria-describedby="library-health-stale"' : '';
      const questions = issue.questionIds.slice(0, issue.type === 'duplicate_question' ? 6 : 1);
      let actions = questions.map(id => '<div class="lh-question-link">' + button('question', 'Xem câu hỏi', attrs + ' data-library-health-question-id="' + escape(id) + '" aria-label="' + escape('Xem câu hỏi ' + id) + '"' + disabled) + '<span class="lh-id">Mã câu hỏi: <code>' + escape(id) + '</code></span></div>').join('');
      if (issue.type === 'duplicate_question' && issue.questionIds.length > questions.length) actions += '<p class="lh-help">Còn ' + number(issue.questionIds.length - questions.length) + ' câu hỏi trong nhóm. Báo cáo JSON có đầy đủ mã câu hỏi.</p>';
      if (issue.type === 'chapter_without_questions' || issue.type === 'chapter_without_materials') {
        const destination = issue.type === 'chapter_without_questions' ? 'explorer' : 'materials';
        actions = button('chapter', destination === 'explorer' ? 'Tra cứu câu hỏi chương' : 'Tra cứu lý thuyết chương', attrs + ' data-library-health-chapter="' + escape(issue.chapter) + '" data-library-health-destination="' + destination + '"' + disabled);
      }
      return '<article class="lh-issue" data-library-health-issue data-library-health-type="' + escape(issue.type) + '" data-library-health-id="' + escape(issue.id) + '"><div class="lh-labels"><span class="lh-kind">' + escape(label(issue.type)) + '</span><span>' + escape(issue.subjectName) + '</span><span>' + escape('Chương ' + issue.chapter + (issue.chapterTitle ? ' · ' + issue.chapterTitle : '')) + '</span></div><h3>' + escape(issue.title) + '</h3><p>' + escape(issue.description) + '</p>' + (issue.excerpt ? '<p class="lh-excerpt">' + escape(issue.excerpt) + '</p>' : '') + '<p class="lh-id">Mã môn: <code>' + escape(issue.subjectId) + '</code> · Mã gợi ý: <code>' + escape(issue.id) + '</code></p><div class="lh-issue-actions">' + actions + '</div></article>';
    }
    function resultsView(report, stale) {
      const issues = filteredIssues(report), total = issues.length, pages = Math.max(1, Math.ceil(total / PAGE_SIZE)), page = applied.page;
      const first = total ? (page - 1) * PAGE_SIZE + 1 : 0, last = Math.min(page * PAGE_SIZE, total);
      return '<section class="lh-section" aria-labelledby="library-health-results"><div class="lh-results-heading"><h2 id="library-health-results">Gợi ý cần xem xét</h2><p id="library-health-status" class="lh-status" role="status" aria-live="polite" aria-atomic="true" tabindex="-1" data-total="' + total + '" data-page="' + page + '"><strong>' + number(total) + ' gợi ý</strong>' + (total ? ' · Hiển thị ' + number(first) + '–' + number(last) : '') + ' · ' + escape(label(applied.type)) + (stale ? ' · Báo cáo cũ, cần quét lại.' : '') + '</p></div>' +
        (total ? '<div class="lh-issues">' + issues.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map(issue => issueView(issue, stale)).join('') + '</div>' : '<div class="lh-empty"><h3>' + (report.totals.issues ? 'Chưa có gợi ý thuộc loại đã chọn' : 'Chưa có gợi ý trong phạm vi này') + '</h3><p>' + (report.totals.issues ? 'Chọn loại khác hoặc tất cả gợi ý rồi áp dụng bộ lọc.' : 'Các kiểm tra hiện tại chưa tìm thấy nội dung cần bổ sung. Kết quả này không xác nhận độ đúng hoặc mức độ sẵn sàng của tài liệu.') + '</p></div>') +
        (pages > 1 ? '<nav class="lh-pagination" aria-label="Phân trang gợi ý">' + button('page', '← Trang trước', 'data-library-health-page="' + (page - 1) + '"' + (page <= 1 ? ' disabled' : '')) + '<span>Trang ' + number(page) + ' / ' + number(pages) + '</span>' + button('page', 'Trang sau →', 'data-library-health-page="' + (page + 1) + '"' + (page >= pages ? ' disabled' : '')) + '</nav>' : '') + '</section>';
    }
    function toolbar(stale, invalid) {
      return '<div class="lh-toolbar"><div class="lh-actions">' + button('refresh', 'Quét lại', invalid ? 'disabled' : '') + button('export', 'Tải báo cáo JSON', stale || invalid ? 'disabled' + (stale ? ' aria-describedby="library-health-stale"' : '') : '') + '</div><p class="lh-help">Báo cáo JSON gồm tất cả các trang của loại gợi ý đã áp dụng, tối đa 5 MiB. Đây là báo cáo chẩn đoán, không phải bản sao lưu thư viện để nhập lại; không chứa tiến độ học tập hay trạng thái cá nhân.</p></div>';
    }
    function render() {
      let current, lib = { subjects: [] }, report = null, error = '', stale = false;
      try {
        current = readRoute();
        if (lastHash !== current.hash) { draft = { ...current.scope }; transientError = ''; lastHash = current.hash; }
        else if (formNow()?.dataset.libraryHealthRoute === current.hash) capture();
        applied = { ...current.scope };
        lib = ctx.getLibrary();
        if (current.error) throw Error(current.error);
        validateScope(applied, lib);
        report = !cache || cache.subjectId !== applied.subjectId ? scan(lib, applied.subjectId) : cache.report;
        stale = isStale(lib);
        if (applied.page > Math.max(1, Math.ceil(filteredIssues(report).length / PAGE_SIZE))) { report = null; throw Error('Trang yêu cầu vượt quá số trang của bộ lọc này. Hãy áp dụng lại bộ lọc để bắt đầu từ trang đầu.'); }
      } catch (problem) { report = null; error = problem?.message || 'Chưa thể kiểm tra thư viện. Hãy kiểm tra bộ lọc rồi thử lại.'; }
      error = transientError || error;
      return '<section id="library-health" class="library-health-page" data-library-health-root data-library-health-route="' + escape(current?.hash || hash()) + '">' + heading() +
        '<div class="lh-disclaimer"><p><strong>Gợi ý biên tập để bạn tự xem xét.</strong> Các mục giải thích, nguồn và chủ đề là thông tin tùy chọn. Thiếu thông tin không có nghĩa là dữ liệu không hợp lệ. Công cụ không đánh giá độ đúng, không chấm điểm mức độ sẵn sàng và không tự sửa hay xóa nội dung.</p></div>' +
        formView(lib, current?.hash || hash(), error) + (stale ? '<div id="library-health-stale" class="lh-stale" role="status"><h2>Thư viện đã thay đổi</h2><p>Báo cáo bên dưới thuộc lần quét trước. Các thao tác mở nội dung và tải báo cáo đã tạm khóa. Bấm Quét lại để xem dữ liệu hiện tại; bộ lọc đang soạn vẫn được giữ.</p></div>' : '') + toolbar(stale, !report) +
        (report ? overview(report) + resultsView(report, stale) : '<p id="library-health-status" class="lh-empty lh-status" role="status" tabindex="-1" data-total="0" data-page="1">Chưa hiển thị báo cáo. Sửa bộ lọc bên trên rồi bấm Áp dụng bộ lọc. Phạm vi trong liên kết được giữ để bạn kiểm tra.</p>') + '</section>';
    }
    function paint(focusSelector) {
      const node = pageRoot();
      if (!node || node.dataset.libraryHealthRoute !== hash()) return;
      node.outerHTML = render();
      if (focusSelector) pageRoot()?.querySelector(focusSelector)?.focus({ preventScroll: true });
    }
    function showError(problem) {
      transientError = problem?.message || String(problem || 'Chưa thể hoàn thành thao tác. Hãy thử lại.');
      const node = pageRoot()?.querySelector('#library-health-error');
      if (node) { node.textContent = transientError; node.hidden = false; node.focus({ preventScroll: true }); }
      else ctx.toast?.(transientError);
    }
    function navigate(scope) {
      const params = {};
      if (scope.subjectId) params.subjectId = scope.subjectId;
      if (scope.type !== 'all') params.type = scope.type;
      if (scope.page > 1) params.page = String(scope.page);
      transientError = ''; lastHash = null;
      const before = hash(), result = ctx.navigate(params);
      if (result?.catch) result.catch(showError);
      if (hash() === before) paint('#library-health-status');
    }
    function currentReport() {
      const current = readRoute(), node = pageRoot(), lib = ctx.getLibrary();
      if (!node || node.dataset.libraryHealthRoute !== current.hash || current.error || ['subjectId', 'type', 'page'].some(key => current.scope[key] !== applied[key])) throw Error('Liên kết đã thay đổi hoặc không hợp lệ. Hãy áp dụng lại bộ lọc trước khi tiếp tục.');
      validateScope(current.scope, lib);
      if (!cache || cache.subjectId !== current.scope.subjectId) throw Error('Chưa có báo cáo cho phạm vi này. Hãy bấm Quét lại.');
      if (isStale(lib)) { paint(); throw Error('Thư viện đã thay đổi. Hãy bấm Quét lại trước khi mở nội dung hoặc tải báo cáo.'); }
      // Re-check the current issue and entity IDs immediately before delegation.
      const report = core().inspect(lib, { subjectId: current.scope.subjectId });
      if (isStale(lib)) { paint(); throw Error('Thư viện đã thay đổi. Hãy bấm Quét lại.'); }
      return { lib, report };
    }
    function openIssue(target, action) {
      const { lib, report } = currentReport(), card = target.closest('[data-library-health-issue]');
      const issue = report.issues.find(item => item.id === card?.dataset.libraryHealthId);
      if (!issue || issue.type !== card.dataset.libraryHealthType || (applied.type !== 'all' && issue.type !== applied.type) || issue.subjectId !== target.dataset.libraryHealthSubjectId || !findSubject(lib, issue.subjectId)) throw Error('Gợi ý này không còn hợp lệ trong phạm vi hiện tại. Hãy bấm Quét lại.');
      let result;
      if (action === 'question') {
        const id = target.dataset.libraryHealthQuestionId;
        if (!issue.questionIds.includes(id) || !lib.questions.some(question => question.id === id && question.subjectId === issue.subjectId && question.chapter === issue.chapter)) throw Error('Câu hỏi không còn thuộc gợi ý này. Hãy bấm Quét lại.');
        result = ctx.openQuestion(issue.subjectId, id);
      } else {
        const destination = issue.type === 'chapter_without_questions' ? 'explorer' : issue.type === 'chapter_without_materials' ? 'materials' : '';
        if (!destination || String(issue.chapter) !== target.dataset.libraryHealthChapter || destination !== target.dataset.libraryHealthDestination || !findSubject(lib, issue.subjectId).chapters.some(chapter => chapter.id === issue.chapter)) throw Error('Chương hoặc điểm đến của gợi ý không còn hợp lệ. Hãy bấm Quét lại.');
        result = ctx.openChapter(issue.subjectId, issue.chapter, destination);
      }
      if (result?.catch) result.catch(showError);
    }
    function exportReport() {
      const { report } = currentReport();
      if (typeof root.Blob !== 'function' || typeof root.URL?.createObjectURL !== 'function' || !root.document?.createElement || !root.document.body) throw Error('Trình duyệt chưa hỗ trợ tải báo cáo JSON. Hãy mở bằng trình duyệt mới hơn.');
      const generatedAt = new Date().toISOString();
      const payload = { format: 'tram-on-tap-library-health', version: 1, generatedAt, scope: { subjectId: applied.subjectId, type: applied.type }, totals: report.totals, counts: report.counts, issues: filteredIssues(report) };
      const blob = new root.Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
      if (!Number.isFinite(blob.size) || blob.size > MAX_EXPORT_BYTES) throw Error('Báo cáo vượt giới hạn 5 MiB. Hãy chọn một môn học hoặc loại gợi ý hẹp hơn rồi tải lại.');
      let url = '', link = null;
      try {
        url = root.URL.createObjectURL(blob);
        if (typeof url !== 'string' || !url) throw Error('Không tạo được tệp báo cáo.');
        link = root.document.createElement('a'); link.href = url; link.download = 'tram-on-tap-library-health-' + generatedAt.slice(0, 10) + '.json'; link.hidden = true;
        root.document.body.appendChild(link); link.click();
      } catch (_) { throw Error('Trình duyệt đã chặn hoặc không tạo được lượt tải báo cáo JSON. Hãy kiểm tra quyền tải tệp rồi thử lại.'); }
      finally {
        link?.remove();
        if (url && typeof root.URL.revokeObjectURL === 'function') root.setTimeout(() => root.URL.revokeObjectURL(url), 1000);
      }
    }
    function markDirty() { const node = pageRoot()?.querySelector('#library-health-draft'); if (node) node.hidden = !dirty(); }
    function mount(target) {
      if (mounted || !target?.addEventListener) return;
      app = target; mounted = true;
      const filterInput = event => {
        const form = event.target.closest?.('[data-library-health-form]');
        if (form && form === formNow()) { capture(form); markDirty(); }
      };
      app.addEventListener('input', filterInput); app.addEventListener('change', filterInput);
      app.addEventListener('submit', event => {
        if (event.target !== formNow()) return;
        event.preventDefault(); capture(event.target);
        try { validateScope(draft, ctx.getLibrary()); navigate({ ...draft, page: 1 }); }
        catch (problem) { showError(problem); }
      });
      app.addEventListener('click', event => {
        const target = event.target.closest?.('[data-library-health-action]'), node = pageRoot();
        if (!target || !node || target.closest('[data-library-health-root]') !== node || !app.contains(target) || target.disabled) return;
        event.preventDefault();
        try {
          const action = target.dataset.libraryHealthAction;
          if (action === 'reset') { draft = defaults(); navigate(draft); }
          else if (action === 'page') {
            const current = readRoute(), page = Number(target.dataset.libraryHealthPage);
            if (current.error || node.dataset.libraryHealthRoute !== current.hash) throw Error('Liên kết không hợp lệ. Hãy áp dụng lại bộ lọc.');
            validateScope(current.scope, ctx.getLibrary());
            const pages = cache ? Math.max(1, Math.ceil(filteredIssues(cache.report).length / PAGE_SIZE)) : 0;
            if (!Number.isSafeInteger(page) || page < 1 || page > pages) throw Error('Trang yêu cầu không hợp lệ. Hãy áp dụng lại bộ lọc.');
            navigate({ ...applied, page });
          } else if (action === 'refresh') {
            const current = readRoute(), lib = ctx.getLibrary();
            if (current.error || node.dataset.libraryHealthRoute !== current.hash) throw Error(current.error || 'Liên kết đã thay đổi. Hãy áp dụng lại bộ lọc.');
            validateScope(current.scope, lib); scan(lib, current.scope.subjectId); transientError = ''; paint('#library-health-status');
          } else if (action === 'export') exportReport();
          else if (action === 'question' || action === 'chapter') openIssue(target, action);
        } catch (problem) { showError(problem); }
      });
      root.addEventListener?.('hashchange', () => {
        if (hash().split('?')[0] !== '#library-health') { cache = null; lastHash = null; }
      });
    }
    return { render, mount };
  }
  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyLibraryHealthUI = api;
})(globalThis);
