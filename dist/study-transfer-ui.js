(function (root) {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAX_BYTES = 5 * 1024 * 1024;
  const button = (key, label, extra = '', primary = false) => '<button type="button" class="btn ' + (primary ? 'primary' : 'secondary') + '" data-transfer-action="' + key + '" ' + extra + '>' + escape(label) + '</button>';
  const message = error => error?.message || 'Chưa hoàn thành thao tác. Nội dung đang nhập vẫn được giữ để bạn thử lại.';
  const short = value => { const text = String(value ?? ''); return text.length > 260 ? text.slice(0, 260) + '…' : text; };
  const number = value => Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString('vi-VN') : '0';

  function create(ctx) {
    let app = null, mounted = false, lastSubject = null, saving = false;
    const drafts = new Map();
    const core = () => {
      if (!root.StudyTransfer) throw Error('Chưa tải được công cụ chuyển nội dung. Hãy tải lại trang sau khi sao chép nội dung đang nhập.');
      return root.StudyTransfer;
    };
    function currentSubject() { return ctx.getSubject?.(); }
    function stateFor(subject) {
      if (!drafts.has(subject.id)) drafts.set(subject.id, {
        subjectId: subject.id,
        questions: { subjectId: subject.id, text: '', textareaValue: null, delimiter: 'auto', defaultChapter: subject.chapters[0]?.id ?? null, skipDuplicates: true, allowPartial: false, exportChapter: null, open: false, preview: null, limit: 20, fileName: '', error: '', status: '', reading: false, request: 0 },
        course: { subjectId: subject.id, text: '', fileName: '', preview: null, error: '', status: '', reading: false, request: 0, success: null }
      });
      return drafts.get(subject.id);
    }
    function syncSubject() {
      const subject = currentSubject();
      if (!subject?.id) return null;
      if (lastSubject !== null && lastSubject !== subject.id) {
        for (const draft of drafts.values()) {
          for (const key of ['questions', 'course']) {
            const s = draft[key];
            s.preview = null; s.reading = false; s.request++;
            if (s.text) s.status = 'Đã giữ nội dung của môn này trong thẻ hiện tại. Hãy xem trước lại trước khi thêm.';
          }
        }
      }
      lastSubject = subject.id;
      return { subject, draft: stateFor(subject) };
    }
    function options(s, subjectId) {
      return { subjectId, text: s.text, delimiter: s.delimiter, defaultChapter: s.defaultChapter, skipDuplicates: s.skipDuplicates, allowPartial: s.allowPartial };
    }
    function capture(form, s) {
      const e = form.elements;
      const value = e.namedItem('transferText').value;
      // A native textarea normalizes CRLF. Keep the exact file bytes as text
      // while its displayed value is unchanged, including when options change.
      if (s.textareaValue === null || value !== s.textareaValue) s.text = value;
      s.textareaValue = value;
      s.delimiter = e.namedItem('transferDelimiter').value;
      const chapter = e.namedItem('transferChapter').value;
      s.defaultChapter = chapter === '' ? null : Number(chapter);
      s.skipDuplicates = e.namedItem('transferSkipDuplicates').checked;
      s.allowPartial = e.namedItem('transferAllowPartial').checked;
    }
    function sectionFor(kind) { return app?.querySelector(kind === 'questions' ? '#transfer-questions' : '#transfer-course'); }
    function stateFrom(node, kind) {
      const section = node?.closest?.('[data-transfer-subject]'), subject = currentSubject();
      if (!section || !subject || section.dataset.transferSubject !== subject.id || !app?.contains(section)) return null;
      const draft = stateFor(subject);
      return { section, subject, draft, s: draft[kind] };
    }
    function setNotice(kind, s) {
      const section = sectionFor(kind);
      if (!section || section.dataset.transferSubject !== s.subjectId || currentSubject()?.id !== s.subjectId) return;
      const error = section.querySelector('[data-transfer-error]'), status = section.querySelector('[data-transfer-status]');
      if (error) { error.hidden = !s.error; error.textContent = s.error; }
      if (status) status.textContent = s.status;
    }
    function showError(kind, s, error) {
      s.error = message(error); setNotice(kind, s);
      const section = sectionFor(kind);
      if (section?.dataset.transferSubject === s.subjectId) section.querySelector('[data-transfer-error]')?.focus({ preventScroll: true });
    }
    function invalidate(kind, s) {
      s.preview = null; s.error = '';
      s.status = 'Nội dung hoặc tùy chọn đã đổi. Hãy xem trước lại để kiểm tra trước khi thêm.';
      paintPreview(kind, s); setNotice(kind, s); updateBusy();
    }
    function counts(items) {
      return '<dl class="transfer-counts">' + items.map(([label, value]) => '<div><dt>' + escape(label) + '</dt><dd>' + number(value) + '</dd></div>').join('') + '</dl>';
    }
    function questionPreview(s, subject) {
      const preview = s.preview;
      if (!preview) return '<p class="transfer-meta">Chưa có bản xem trước. Phân tích nội dung để xem số câu sẽ được thêm; bước này chưa lưu dữ liệu.</p>';
      const report = preview.report, c = report.counts, visible = report.rows.slice(0, s.limit);
      const names = { ready: 'Hợp lệ', duplicate: 'Trùng nội dung', invalid: 'Cần sửa' };
      const canImport = report.canImport && !preview.stale;
      return '<h3>Bản xem trước cho ' + escape(subject.name) + '</h3>' +
        counts([['Tổng dòng', c.total], ['Sẽ thêm', c.ready], ['Trùng nội dung', c.duplicates], ['Dòng lỗi', c.invalid]]) +
        '<p class="transfer-meta">Dấu phân cách: ' + escape(report.delimiter === '\t' ? 'tab (TSV)' : report.delimiter === ';' ? 'chấm phẩy (;)' : 'phẩy (,)') + '. ' + (s.skipDuplicates ? 'Bỏ qua câu trùng.' : 'Câu trùng cũng sẽ được thêm theo lựa chọn của bạn.') + '</p>' +
        (preview.stale ? '<p class="transfer-warning" role="status">Thư viện đã đổi kể từ bản xem trước này. Hãy phân tích lại trước khi thêm.</p>' : '') +
        (!report.canImport ? '<p class="transfer-warning">' + (c.invalid && !s.allowPartial ? 'Còn dòng lỗi nên chưa thể thêm. Sửa nội dung hoặc bật “Chỉ thêm các dòng hợp lệ” rồi xem trước lại.' : 'Chưa có câu phù hợp để thêm. Kiểm tra nội dung, chương và tùy chọn bỏ qua câu trùng.') + '</p>' : '') +
        '<div class="transfer-actions">' + button('import-questions', 'Thêm ' + number(c.ready) + ' câu vào môn · không thay thế', 'data-transfer-save' + (!canImport || saving ? ' disabled' : ''), true) +
        button('download-errors', 'Tải báo cáo kiểm tra JSON') + '</div>' +
        '<p class="transfer-meta">Hiển thị ' + visible.length + ' / ' + number(c.total) + ' dòng. Mở từng dòng để xem đủ câu hỏi và lựa chọn. Số dòng theo tệp gốc, kể cả dòng tiêu đề.</p>' +
        '<ol class="transfer-rows">' + visible.map(row => {
          const q = row.question;
          const chapter = subject.chapters.find(item => item.id === q?.chapter);
          return '<li class="transfer-row transfer-row-' + (Object.hasOwn(names, row.status) ? row.status : 'invalid') + '"><details><summary><span class="transfer-row-heading"><strong>Dòng ' + escape(row.line) + '</strong><span class="transfer-badge">' + escape(names[row.status] || 'Cần sửa') + '</span></span><span class="transfer-row-prompt">' + escape(q ? short(q.question) : 'Chưa tạo được câu hỏi từ dòng này.') + '</span></summary>' +
            (q ? '<div class="transfer-row-content"><p>' + escape(q.question) + '</p><ol type="A" class="transfer-options">' + (Array.isArray(q.options) ? q.options : []).map(option => '<li>' + escape(option) + '</li>').join('') + '</ol><p><strong>Đáp án:</strong> ' + escape('ABCD'[q.answer] || '—') + ' · <strong>Chương:</strong> ' + escape(chapter?.title || q.chapter || 'Chưa xác định') + '</p>' + (q.explanation ? '<p><strong>Giải thích:</strong> ' + escape(q.explanation) + '</p>' : '') + ['source', 'topic', 'level'].filter(key => q[key]).map(key => '<p><strong>' + ({ source: 'Nguồn', topic: 'Chủ đề', level: 'Mức độ' })[key] + ':</strong> ' + escape(q[key]) + '</p>').join('') + '</div>' : '') +
            (row.errors?.length ? '<ul class="transfer-errors">' + row.errors.map(error => '<li>' + escape(error) + '</li>').join('') + '</ul>' : '') + '</details>' +
            (row.errors?.length ? '<p class="transfer-row-error">' + escape(row.errors.join(' · ')) + '</p>' : '') + '</li>';
        }).join('') + '</ol>' + (c.total > 20 ? button('preview-limit', s.limit === 20 ? 'Hiển thị tối đa 50 dòng' : 'Thu gọn còn 20 dòng') : '') +
        (c.total > s.limit ? '<p class="transfer-meta">Các dòng còn lại vẫn được kiểm tra đầy đủ. Báo cáo JSON chứa kết quả kiểm tra của mọi dòng.</p>' : '');
    }
    function coursePreview(s) {
      const preview = s.preview;
      if (!preview) return '<p class="transfer-meta">Chọn gói môn rồi xem trước. Thao tác này chỉ đọc tệp và chưa thay đổi thư viện.</p>';
      const report = preview.report;
      return '<h3>' + escape(report.subjectName) + '</h3>' + counts([['Chương', report.chapters], ['Câu hỏi', report.questions], ['Đề thi', report.exams], ['Bài lý thuyết', report.materials]]) +
        '<p class="transfer-meta">Môn trong tệp sẽ được thêm với mã mới cho môn, câu hỏi, đề thi và lý thuyết. Các môn hiện có được giữ nguyên.</p>' +
        (preview.stale ? '<p class="transfer-warning" role="status">Thư viện hoặc môn đang chọn đã đổi. Hãy xem trước gói môn lại trước khi thêm.</p>' : '') +
        '<div class="transfer-actions">' + button('import-course', 'Thêm thành môn mới · không thay thế', 'data-transfer-save' + (preview.stale || saving ? ' disabled' : ''), true) + '</div>';
    }
    function paintPreview(kind, s) {
      const section = sectionFor(kind);
      if (!section || section.dataset.transferSubject !== s.subjectId || currentSubject()?.id !== s.subjectId) return;
      const target = section.querySelector('[data-transfer-preview]');
      if (target) target.innerHTML = kind === 'questions' ? questionPreview(s, currentSubject()) : coursePreview(s);
    }
    function notices(s) {
      return '<div class="transfer-error" data-transfer-error role="alert" tabindex="-1"' + (s.error ? '' : ' hidden') + '>' + escape(s.error) + '</div><p class="transfer-status" data-transfer-status role="status">' + escape(s.status) + '</p>';
    }
    function questionExportView(subject, s) {
      if (s.exportChapter !== null && !subject.chapters.some(chapter => chapter.id === s.exportChapter)) s.exportChapter = null;
      return '<div class="transfer-preview"><h3>Xuất câu hỏi của môn hiện tại</h3><p class="transfer-meta">Tải CSV UTF-8 theo đúng mẫu để chỉnh sửa hoặc chia sẻ, gồm lời giải và dữ liệu câu hỏi đã lưu. Xuất tối đa 2.000 câu mỗi lần; chọn riêng một chương nếu môn có nhiều câu hơn.</p><form id="transfer-question-export-form" data-transfer-form="export-questions"><fieldset' + (saving ? ' disabled' : '') + '><label class="transfer-field" for="transfer-export-chapter">Phạm vi xuất CSV<select id="transfer-export-chapter" name="transferExportChapter"><option value="">Tất cả câu hỏi của môn</option>' + subject.chapters.map(chapter => '<option value="' + chapter.id + '"' + (s.exportChapter === chapter.id ? ' selected' : '') + '>' + escape(chapter.id + ' · ' + chapter.title) + '</option>').join('') + '</select></label><div class="transfer-actions"><button id="transfer-question-export" class="btn secondary" type="submit">Tải câu hỏi CSV của môn</button></div></fieldset></form></div>';
    }
    function questionView(subject, s) {
      const chapterExists = s.defaultChapter === null || subject.chapters.some(chapter => chapter.id === s.defaultChapter);
      // HTML textarea parsing also discards one initial LF after its start tag.
      s.textareaValue = s.text.replace(/\r\n?/g, '\n').replace(/^\n/, '');
      return '<section id="transfer-questions" class="transfer-section" data-transfer-subject="' + escape(subject.id) + '" aria-labelledby="transfer-questions-title" aria-busy="' + saving + '"><div class="transfer-section-heading"><div><p class="transfer-eyebrow">NHẬP NỘI DUNG HÀNG LOẠT</p><h2 id="transfer-questions-title">Thêm câu hỏi từ CSV / TSV</h2><p>Thêm vào môn <strong>' + escape(subject.name) + '</strong>. Xem trước rồi mới nối thêm vào ngân hàng câu hỏi.</p></div></div>' +
        '<details id="transfer-question-workflow" class="transfer-workflow" data-transfer-disclosure="questions"' + (s.open ? ' open' : '') + '><summary>Nhập hàng loạt · CSV / TSV</summary><div class="transfer-workflow-body"><details class="transfer-help"><summary>Mẫu tệp và cách chuẩn bị nội dung</summary><div><p>Tải mẫu, giữ hàng tiêu đề rồi điền câu hỏi. Cột bắt buộc: <code>question,A,B,C,D,answer</code>. Cột tùy chọn: <code>chapter,explanation,source,topic,level</code>. Đáp án dùng A–D hoặc 1–4. Cột <code>chapter</code> dùng số chương đang có trong môn; chương mặc định chỉ áp dụng khi ô chương để trống.</p><p>Với Excel hoặc Google Sheets, lưu thành CSV UTF-8 hoặc sao chép vùng ô để dán TSV. Công cụ này không đọc trực tiếp XLSX. Tối đa 5 MiB và 2.000 dòng dữ liệu mỗi lần. Tệp mẫu là hướng dẫn cấu trúc chính xác.</p><div class="transfer-actions">' + button('template-csv', 'Tải mẫu CSV') + button('template-tsv', 'Tải mẫu TSV') + '</div></div></details>' +
        (!subject.chapters.length ? '<p class="transfer-warning">Môn chưa có chương. <a href="#manage-subjects">Thêm chương trong Quản lý môn học</a> trước khi nhập câu hỏi.</p>' : '') +
        '<p class="transfer-meta">Bản nhập chỉ được giữ trong bộ nhớ của thẻ này, riêng cho từng môn. Sao chép nội dung trước khi tải lại hoặc đóng trang; đổi môn sẽ yêu cầu xem trước lại.</p>' + notices(s) +
        '<form id="transfer-question-form" data-transfer-form="questions"><fieldset' + (saving ? ' disabled' : '') + '><legend class="transfer-sr-only">Nội dung và tùy chọn nhập câu hỏi</legend><label class="transfer-field" for="transfer-question-file">Chọn tệp CSV hoặc TSV UTF-8<input id="transfer-question-file" name="transferQuestionFile" type="file" accept=".csv,.tsv,text/csv,text/tab-separated-values" aria-describedby="transfer-question-file-help"></label><p id="transfer-question-file-help" class="transfer-meta">Tối đa 5 MiB. ' + escape(s.fileName ? 'Nội dung đang giữ từ: ' + s.fileName + '.' : 'Hoặc dán nội dung ở ô bên dưới.') + '</p>' +
        '<label class="transfer-field" for="transfer-question-text">Nội dung CSV / TSV<textarea id="transfer-question-text" name="transferText" rows="9" spellcheck="false" autocapitalize="off" autocomplete="off" aria-describedby="transfer-question-text-help" placeholder="question,A,B,C,D,answer">' + escape(s.text) + '</textarea></label><p id="transfer-question-text-help" class="transfer-meta">Dán cả hàng tiêu đề. Văn bản được xử lý như dữ liệu, không chạy HTML hay công thức bảng tính. Chọn tệp thành công sẽ điền lại ô này.</p>' +
        '<div class="transfer-form-grid"><label class="transfer-field" for="transfer-delimiter">Dấu phân cách<select id="transfer-delimiter" name="transferDelimiter">' + [['auto', 'Tự nhận diện'], [',', 'Dấu phẩy (,)'], [';', 'Dấu chấm phẩy (;)'], ['\t', 'Tab (TSV)']].map(([value, label]) => '<option value="' + escape(value) + '"' + (s.delimiter === value ? ' selected' : '') + '>' + escape(label) + '</option>').join('') + '</select></label><label class="transfer-field" for="transfer-default-chapter">Chương mặc định cho ô chương trống<select id="transfer-default-chapter" name="transferChapter"><option value=""' + (s.defaultChapter === null ? ' selected' : '') + '>Không đặt · dùng cột chapter</option>' + (!chapterExists ? '<option value="' + escape(s.defaultChapter) + '" selected>Chương đã xóa · hãy chọn lại</option>' : '') + subject.chapters.map(chapter => '<option value="' + chapter.id + '"' + (s.defaultChapter === chapter.id ? ' selected' : '') + '>' + escape(chapter.id + ' · ' + chapter.title) + '</option>').join('') + '</select></label></div>' +
        '<label class="transfer-check"><input type="checkbox" name="transferSkipDuplicates"' + (s.skipDuplicates ? ' checked' : '') + '><span>Bỏ qua câu trùng nội dung với thư viện hoặc trong lần nhập này</span></label><label class="transfer-check"><input type="checkbox" name="transferAllowPartial"' + (s.allowPartial ? ' checked' : '') + '><span>Chỉ thêm các dòng hợp lệ, bỏ qua dòng lỗi <small>Mặc định có một dòng lỗi thì cả lần nhập chưa được lưu.</small></span></label><div class="transfer-actions"><button id="transfer-question-analyze" type="submit" class="btn primary" data-transfer-analyze' + (saving || s.reading ? ' disabled' : '') + '>' + (s.reading ? 'Đang đọc tệp…' : 'Phân tích & xem trước · chưa lưu') + '</button></div></fieldset></form><div id="transfer-question-preview" class="transfer-preview" data-transfer-preview tabindex="-1" aria-live="polite" aria-atomic="false">' + questionPreview(s, subject) + '</div></div></details>' + questionExportView(subject, s) + '</section>';
    }
    function courseView(subject, s) {
      const success = s.success ? '<p class="transfer-success">Đã thêm môn <strong>' + escape(s.success.name) + '</strong>. Thư viện hiện có ' + number(s.success.total) + ' môn. Môn đang chọn vẫn được giữ. <a href="#manage-subjects">Mở Quản lý môn học để chọn môn mới</a>.</p>' : '';
      return '<section id="transfer-course" class="transfer-section" data-transfer-subject="' + escape(subject.id) + '" aria-labelledby="transfer-course-title" aria-busy="' + saving + '"><div class="transfer-section-heading"><div><p class="transfer-eyebrow">CHIA SẺ NỘI DUNG HỌC TẬP</p><h2 id="transfer-course-title">Gói môn học & bản lý thuyết</h2><p>Môn đang chọn: <strong>' + escape(subject.name) + '</strong>. Xuất nội dung để chia sẻ hoặc tạo một môn mới từ gói có sẵn.</p></div></div><p class="transfer-meta">Gói môn gồm thông tin môn, chương, câu hỏi, đề thi và bài lý thuyết đã lưu. Không gồm tiến độ, lịch sử, ghi chú cá nhân, tệp đính kèm, bản nháp hoặc ngày kiểm tra. Đây là nội dung học tập; dùng phần sao lưu riêng khi cần chuyển dữ liệu cá nhân.</p>' +
        '<div class="transfer-actions transfer-export-actions">' + button('export-course', 'Xuất môn hiện tại · JSON') + button('export-markdown', 'Xuất lý thuyết đã lưu · Markdown') + button('duplicate-course', 'Nhân bản môn hiện tại · tạo môn mới', 'data-transfer-save' + (saving ? ' disabled' : '')) + '</div>' + notices(s) + success +
        '<form id="transfer-course-form" data-transfer-form="course"><fieldset' + (saving ? ' disabled' : '') + '><legend>Thêm môn từ gói JSON</legend><label class="transfer-field" for="transfer-course-file">Chọn gói môn học JSON UTF-8<input id="transfer-course-file" name="transferCourseFile" type="file" accept=".json,application/json" aria-describedby="transfer-course-file-help"></label><p id="transfer-course-file-help" class="transfer-meta">Tối đa 5 MiB. ' + escape(s.fileName ? 'Đang giữ tệp: ' + s.fileName + '.' : 'Chỉ nhận gói môn học được xuất từ Trạm ôn tập, không phải bản sao toàn thư viện hay tiến độ.') + '</p><div class="transfer-actions"><button id="transfer-course-analyze" type="submit" class="btn primary" data-transfer-analyze' + (saving || s.reading ? ' disabled' : '') + '>' + (s.reading ? 'Đang đọc tệp…' : 'Xem trước gói môn · chưa lưu') + '</button></div></fieldset></form><div id="transfer-course-preview" class="transfer-preview" data-transfer-preview tabindex="-1" aria-live="polite" aria-atomic="false">' + coursePreview(s) + '</div></section>';
    }
    function render(route) {
      const selected = syncSubject();
      if (!selected || !['manage-questions', 'manage-data'].includes(route)) return '';
      const { subject, draft } = selected;
      for (const s of [draft.questions, draft.course]) if (s.preview && (s.preview.basis !== JSON.stringify(ctx.getLibrary()) || s.preview.subjectId !== subject.id)) s.preview.stale = true;
      return route === 'manage-questions' ? questionView(subject, draft.questions) : courseView(subject, draft.course);
    }
    function updateBusy() {
      if (!app) return;
      app.querySelectorAll('.transfer-section').forEach(section => {
        section.setAttribute('aria-busy', String(saving));
        section.querySelectorAll('fieldset').forEach(fieldset => { fieldset.disabled = saving; });
        const draft = drafts.get(section.dataset.transferSubject);
        if (!draft) return;
        const kind = section.id === 'transfer-questions' ? 'questions' : 'course', s = draft[kind];
        section.querySelectorAll('[data-transfer-save]').forEach(control => {
          const key = control.dataset.transferAction;
          control.disabled = saving || key === 'import-questions' && (!s.preview?.report.canImport || s.preview.stale || s.reading) || key === 'import-course' && (!s.preview || s.preview.stale || s.reading);
        });
        const analyze = section.querySelector('[data-transfer-analyze]');
        if (analyze) { analyze.disabled = saving || s.reading; analyze.textContent = s.reading ? 'Đang đọc tệp…' : kind === 'questions' ? 'Phân tích & xem trước · chưa lưu' : 'Xem trước gói môn · chưa lưu'; }
      });
    }
    function download(text, type, filename) {
      const url = root.URL.createObjectURL(new root.Blob([text], { type }));
      const anchor = root.document.createElement('a');
      try { anchor.href = url; anchor.download = filename; anchor.hidden = true; root.document.body.appendChild(anchor); anchor.click(); }
      finally { anchor.remove(); root.setTimeout(() => root.URL.revokeObjectURL(url), 1000); }
    }
    function filename(subject, suffix) { return 'tram-on-tap-' + String(subject.id).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100) + '-' + suffix; }
    function refresh() { ctx.refresh?.(); updateBusy(); }
    function clearFileError(kind, s) { s.error = ''; s.status = 'Đang đọc tệp UTF-8…'; setNotice(kind, s); }
    async function readFile(input, kind) {
      const active = stateFrom(input, kind);
      if (!active || saving) return;
      const { s, subject } = active, file = input.files?.[0];
      if (!file) return;
      if (kind === 'questions') capture(input.form, s);
      const request = ++s.request, originalText = s.text;
      invalidate(kind, s); s.reading = true; clearFileError(kind, s); updateBusy();
      try {
        if (!file.size) throw Error('Tệp đang trống. Hãy chọn tệp có nội dung hoặc dán CSV / TSV vào ô nhập.');
        if (file.size > (core().MAX_BYTES || MAX_BYTES)) throw Error('Tệp vượt quá 5 MiB. Hãy chia thành các tệp nhỏ hơn.');
        if (!(kind === 'questions' ? /\.(csv|tsv)$/i : /\.json$/i).test(file.name)) throw Error(kind === 'questions' ? 'Hãy chọn tệp .csv hoặc .tsv được lưu bằng UTF-8.' : 'Hãy chọn gói môn có đuôi .json được lưu bằng UTF-8.');
        if (typeof root.TextDecoder !== 'function') throw Error('Trình duyệt này chưa hỗ trợ kiểm tra UTF-8. Hãy dùng trình duyệt mới hơn hoặc dán văn bản CSV / TSV.');
        const bytes = await file.arrayBuffer();
        if (bytes.byteLength > (core().MAX_BYTES || MAX_BYTES)) throw Error('Tệp vượt quá 5 MiB. Hãy chia thành các tệp nhỏ hơn.');
        let text;
        try { text = new root.TextDecoder('utf-8', { fatal: true }).decode(bytes); }
        catch (_) { throw Error('Không đọc được UTF-8 hợp lệ. Hãy lưu lại tệp bằng UTF-8. Nội dung đã nhập trước đó vẫn được giữ.'); }
        if (s.request !== request || currentSubject()?.id !== subject.id) return;
        if (s.text !== originalText) throw Error('Bạn đã sửa nội dung trong lúc đọc tệp. Nội dung đang gõ được giữ; hãy chọn tệp lại nếu muốn thay thế.');
        s.text = text; s.fileName = String(file.name); s.status = 'Đã đọc “' + s.fileName + '”. Hãy xem trước để kiểm tra; chưa lưu dữ liệu.';
        if (kind === 'questions') {
          const textarea = sectionFor(kind)?.querySelector('#transfer-question-text');
          s.textareaValue = text.replace(/\r\n?/g, '\n');
          if (textarea) { textarea.value = text; s.textareaValue = textarea.value; }
        }
        const help = sectionFor(kind)?.querySelector(kind === 'questions' ? '#transfer-question-file-help' : '#transfer-course-file-help');
        if (help) help.textContent = 'Tối đa 5 MiB. Đang giữ nội dung từ: ' + s.fileName + '.';
      } catch (error) {
        if (s.request !== request || currentSubject()?.id !== subject.id) return;
        input.value = ''; s.status = s.fileName ? 'Vẫn giữ nội dung trước từ “' + s.fileName + '”. Chọn lại tệp rồi xem trước.' : 'Nội dung trước trong ô nhập vẫn được giữ.';
        showError(kind, s, error);
      } finally {
        if (s.request === request) { s.reading = false; setNotice(kind, s); updateBusy(); }
      }
    }
    function analyze(form, kind) {
      const active = stateFrom(form, kind);
      if (!active || saving || active.s.reading) return;
      const { s, subject } = active;
      s.error = ''; s.status = ''; s.preview = null;
      try {
        if (kind === 'questions') capture(form, s);
        const source = ctx.getLibrary(), basis = JSON.stringify(source);
        if (kind === 'questions') {
          const chosen = options(s, subject.id), report = core().analyzeQuestions(source, chosen);
          s.preview = { subjectId: subject.id, basis, options: JSON.stringify(chosen), report, stale: false }; s.limit = 20;
        } else {
          if (!s.text) throw Error('Hãy chọn gói môn JSON trước khi xem trước.');
          let pack;
          try { pack = JSON.parse(s.text); } catch (_) { throw Error('Tệp không phải JSON hợp lệ. Hãy chọn gói môn đã xuất từ Trạm ôn tập. Thư viện hiện có được giữ nguyên.'); }
          const report = core().analyzeCourse(pack);
          s.preview = { subjectId: subject.id, basis, text: s.text, report, pack, stale: false };
        }
        s.status = 'Đã kiểm tra xong. Bản xem trước chưa thay đổi thư viện.';
      } catch (error) { s.error = message(error); }
      paintPreview(kind, s); setNotice(kind, s); updateBusy();
      sectionFor(kind)?.querySelector(s.error ? '[data-transfer-error]' : '[data-transfer-preview]')?.focus?.({ preventScroll: true });
    }
    async function commit(node, kind, duplicate = false) {
      const active = stateFrom(node, kind);
      if (!active || saving || active.s.reading) return;
      const { s, subject } = active;
      try {
        if (kind === 'questions') capture(active.section.querySelector('[data-transfer-form="questions"]'), s);
        const source = ctx.getLibrary(), basis = JSON.stringify(source), p = s.preview;
        if (!duplicate && (!p || p.stale || p.subjectId !== subject.id || p.basis !== basis || (kind === 'questions' ? p.options !== JSON.stringify(options(s, subject.id)) || !p.report.canImport : p.text !== s.text))) {
          if (p) p.stale = true;
          paintPreview(kind, s);
          throw Error('Bản xem trước không còn khớp nội dung, tùy chọn hoặc thư viện. Hãy xem trước lại; chưa có dữ liệu nào được thêm.');
        }
        saving = true; s.error = ''; s.status = 'Đang lưu nội dung vào thư viện…'; setNotice(kind, s); updateBusy();
        let result;
        if (kind === 'questions') result = core().importQuestions(source, options(s, subject.id));
        else {
          let pack = p?.pack;
          if (duplicate) { pack = JSON.parse(JSON.stringify(core().exportCourse(source, subject.id))); pack.subject.name = subject.name.slice(0, 139) + ' (bản sao)'; }
          result = core().importCourse(source, pack);
        }
        // Recheck immediately before the existing persistence callback; it owns disk/browser CAS.
        if (currentSubject()?.id !== subject.id || JSON.stringify(ctx.getLibrary()) !== basis) throw Error('Môn hoặc thư viện đã đổi trong lúc kiểm tra. Hãy xem trước lại trước khi thêm.');
        await ctx.saveLibrary(result.library);
        s.preview = null;
        if (kind === 'questions') s.status = 'Đã nối thêm ' + number(result.added) + ' câu vào “' + subject.name + '”' + (Number.isSafeInteger(result.skipped) ? ', bỏ qua ' + number(result.skipped) + ' dòng' : '') + '. Nội dung nguồn vẫn được giữ ở ô nhập.';
        else {
          const added = result.library.subjects.find(item => item.id === result.subjectId);
          s.success = { name: added?.name || s.preview?.report.subjectName || 'Môn mới', total: result.library.subjects.length };
          s.status = 'Đã thêm môn “' + s.success.name + '”. Môn đang chọn không thay đổi.';
        }
        ctx.toast?.(s.status); refresh();
      } catch (error) { showError(kind, s, error); }
      finally { saving = false; updateBusy(); }
    }
    function handleAction(event) {
      const node = event.target?.closest?.('[data-transfer-action]');
      if (!node || !app?.contains(node)) return;
      const kind = node.closest('#transfer-questions') ? 'questions' : 'course', active = stateFrom(node, kind);
      if (!active || node.disabled) return;
      event.preventDefault();
      const { s, subject } = active, key = node.dataset.transferAction;
      try {
        if (key === 'import-questions' || key === 'import-course' || key === 'duplicate-course') { void commit(node, kind, key === 'duplicate-course'); return; }
        if (key === 'preview-limit') { s.limit = s.limit === 20 ? 50 : 20; paintPreview(kind, s); return; }
        if (key === 'template-csv' || key === 'template-tsv') {
          const delimiter = key === 'template-tsv' ? '\t' : ',';
          download(core().questionTemplate({ delimiter, chapter: subject.chapters[0]?.id || 1 }), delimiter === '\t' ? 'text/tab-separated-values;charset=utf-8' : 'text/csv;charset=utf-8', filename(subject, 'mau-cau-hoi.' + (delimiter === '\t' ? 'tsv' : 'csv')));
        } else if (key === 'download-errors' && s.preview) {
          const p = s.preview;
          download(JSON.stringify({ format: 'tram-on-tap-question-report', version: 1, subjectId: p.subjectId, delimiter: p.report.delimiter, counts: p.report.counts, rows: p.report.rows.map(row => ({ line: row.line, status: row.status, errors: row.errors || [] })) }, null, 2), 'application/json;charset=utf-8', filename(subject, 'bao-cao-cau-hoi.json'));
        } else if (key === 'export-course') download(JSON.stringify(core().exportCourse(ctx.getLibrary(), subject.id), null, 2), 'application/json;charset=utf-8', filename(subject, 'goi-mon.json'));
        else if (key === 'export-markdown') download(core().courseMarkdown(ctx.getLibrary(), subject.id), 'text/markdown;charset=utf-8', filename(subject, 'ly-thuyet.md'));
      } catch (error) { showError(kind, s, error); }
    }
    function mount(target) {
      if (mounted) return;
      app = target;
      if (!app?.addEventListener) return;
      mounted = true;
      app.addEventListener('click', handleAction);
      app.addEventListener('toggle', event => {
        const disclosure = event.target;
        if (disclosure?.id !== 'transfer-question-workflow') return;
        const active = stateFrom(disclosure, 'questions');
        if (active) active.s.open = disclosure.open;
      }, true);
      app.addEventListener('submit', event => {
        const form = event.target?.closest?.('[data-transfer-form]');
        if (!form || !app.contains(form)) return;
        const kind = form.dataset.transferForm;
        if (kind === 'export-questions') {
          event.preventDefault();
          const active = stateFrom(form, 'questions');
          if (!active || saving) return;
          try {
            const value = form.elements.namedItem('transferExportChapter').value;
            active.s.exportChapter = value === '' ? null : Number(value);
            const csv = core().exportQuestions(ctx.getLibrary(), { subjectId: active.subject.id, chapter: active.s.exportChapter });
            download(csv, 'text/csv;charset=utf-8', filename(active.subject, 'cau-hoi' + (active.s.exportChapter === null ? '' : '-chuong-' + active.s.exportChapter) + '.csv'));
            active.s.error = ''; active.s.status = 'Đã chuẩn bị tệp câu hỏi CSV của môn hiện tại để tải xuống.'; setNotice('questions', active.s);
          } catch (error) { showError('questions', active.s, error); }
          return;
        }
        if (!['questions', 'course'].includes(kind)) return;
        event.preventDefault(); analyze(form, kind);
      });
      app.addEventListener('input', event => {
        const input = event.target, form = input?.closest?.('[data-transfer-form="questions"]');
        if (!form || input.type === 'file') return;
        const active = stateFrom(form, 'questions');
        if (!active || saving) return;
        capture(form, active.s); invalidate('questions', active.s);
      });
      app.addEventListener('change', event => {
        const input = event.target;
        if (input?.id === 'transfer-question-file') { void readFile(input, 'questions'); return; }
        if (input?.id === 'transfer-course-file') { void readFile(input, 'course'); return; }
        const form = input?.closest?.('[data-transfer-form="questions"]');
        if (!form || input.type === 'file') return;
        const active = stateFrom(form, 'questions');
        if (active && !saving) { capture(form, active.s); invalidate('questions', active.s); }
      });
    }
    return { render, mount };
  }
  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyTransferUI = api;
})(globalThis);
