(function (root) {
  'use strict';
  let instances = 0;
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const number = value => Number.isSafeInteger(value) && value >= 0 ? value.toLocaleString('vi-VN') : '0';
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const labels = { move: 'Chuyển chương', copy: 'Sao chép', update: 'Sửa thông tin', delete: 'Xóa câu hỏi' };
  const button = (action, label, disabled = false, primary = false) => '<button type="button" class="batch-button' + (primary ? ' batch-primary' : '') + '" data-batch-action="' + action + '"' + (disabled ? ' disabled' : '') + '>' + escape(label) + '</button>';

  function create(ctx) {
    const prefix = 'question-batch-' + (++instances), states = new Map();
    let app = null, mounted = false, saving = false, pending = null, previousSubject = null;
    const subjectNow = () => ctx.getSubject?.();
    const routeNow = () => root.location?.hash || '';
    const core = () => {
      if (!root.StudyQuestionBatch) throw Error('Chưa tải được công cụ quản lý hàng loạt. Hãy tải lại trang rồi thử lại.');
      return root.StudyQuestionBatch;
    };
    function stateFor(subject) {
      if (!states.has(subject.id)) states.set(subject.id, {
        subjectId: subject.id, ids: new Set(), filteredIds: [], pageIds: [], operation: 'move',
        chapter: subject.chapters[0]?.id ?? '', setLevel: false, level: 'Cơ bản', setTopic: false,
        topic: '', open: false, preview: null, error: '', status: ''
      });
      return states.get(subject.id);
    }
    function sectionFor(s) {
      const section = app?.querySelector('#question-batch');
      return section && section.dataset.batchSubject === s.subjectId && subjectNow()?.id === s.subjectId ? section : null;
    }
    function capture(s) {
      const section = app?.querySelector('#question-batch');
      if (!section || section.dataset.batchSubject !== s.subjectId) return;
      const form = section.querySelector('[data-batch-form]'), disclosure = section.querySelector('[data-batch-workflow]');
      if (disclosure) s.open = disclosure.open;
      if (!form) return;
      const e = form.elements;
      s.operation = e.namedItem('batchOperation').value;
      s.chapter = e.namedItem('batchChapter').value;
      s.setLevel = e.namedItem('batchSetLevel').checked;
      s.level = e.namedItem('batchLevel').value;
      s.setTopic = e.namedItem('batchSetTopic').checked;
      s.topic = e.namedItem('batchTopic').value;
    }
    function orderedIds(s, library = ctx.getLibrary()) {
      return library.questions.filter(q => q.subjectId === s.subjectId && s.ids.has(q.id)).map(q => q.id);
    }
    function invalidate(s, message = 'Lựa chọn hoặc tùy chọn đã đổi. Hãy xem trước lại trước khi lưu.') {
      s.preview = null; s.error = ''; s.status = message;
    }
    function prune(s, library) {
      const valid = new Set(library.questions.filter(q => q.subjectId === s.subjectId).map(q => q.id));
      let changed = false;
      for (const id of s.ids) if (!valid.has(id)) { s.ids.delete(id); changed = true; }
      if (changed) invalidate(s, 'Đã bỏ các câu không còn trong môn khỏi lựa chọn. Hãy xem trước lại.');
      return valid;
    }
    function options(s) {
      const result = { subjectId: s.subjectId, questionIds: orderedIds(s), operation: s.operation };
      if (s.operation === 'move' || s.operation === 'copy') result.chapter = s.chapter === '' ? null : Number(s.chapter);
      if (s.operation === 'update') {
        if (s.setLevel) result.level = s.level;
        if (s.setTopic) result.topic = s.topic.trim();
      }
      return result;
    }
    function fingerprint(s) {
      return JSON.stringify({ operation: s.operation, chapter: s.chapter === '' ? '' : String(s.chapter), setLevel: s.setLevel, level: s.level, setTopic: s.setTopic, topic: s.topic });
    }
    function previewCurrent(s, preview = s.preview) {
      return Boolean(preview && !preview.stale && preview.subjectId === subjectNow()?.id &&
        preview.basis === JSON.stringify(ctx.getLibrary()) && same(preview.options, options(s)) && preview.form === fingerprint(s));
    }
    function notices(s) {
      return '<div class="batch-error" data-batch-error role="alert" tabindex="-1"' + (s.error ? '' : ' hidden') + '>' + escape(s.error) + '</div><p class="batch-status" data-batch-status role="status">' + escape(s.status) + '</p>';
    }
    function chapterName(subject, id) { return subject.chapters.find(c => c.id === id)?.title || 'Chương ' + id; }
    function previewView(s, subject) {
      const p = s.preview;
      if (!p) return '<p class="batch-meta">Xem trước để kiểm tra số câu thay đổi, số câu mỗi chương và các đề thi liên quan. Chưa lưu dữ liệu ở bước này.</p>';
      const report = p.report, chapters = report.chapterChanges || [], blocked = report.blockedExams || [];
      const ready = previewCurrent(s, p) && report.canApply && report.changedCount > 0 && !blocked.length;
      return '<h3>Bản xem trước · ' + escape(labels[report.operation] || labels[s.operation]) + '</h3>' +
        '<dl class="batch-counts"><div><dt>Câu đã chọn</dt><dd>' + number(report.selectedCount) + '</dd></div><div><dt>Câu sẽ ' + (s.operation === 'copy' ? 'được thêm' : s.operation === 'delete' ? 'bị xóa' : 'thay đổi') + '</dt><dd>' + number(report.changedCount) + '</dd></div></dl>' +
        (p.stale ? '<p class="batch-warning">Thư viện đã đổi kể từ bản xem trước này. Hãy xem trước lại trước khi lưu.</p>' : '') +
        (chapters.length ? '<div class="batch-chapter-preview"><h4>Số câu trong các chương bị ảnh hưởng</h4><ul class="batch-chapters">' + chapters.map(c => '<li><span>' + escape(c.title || chapterName(subject, c.chapterId)) + '</span><strong>' + number(c.before) + ' → ' + number(c.after) + ' câu</strong></li>').join('') + '</ul></div>' : '<p class="batch-meta">Tổng số câu trong từng chương không đổi.</p>') +
        (blocked.length ? '<div class="batch-warning"><h4>Chưa thể lưu vì các đề thi sau sẽ thiếu câu</h4><ul>' + blocked.map(exam => '<li><strong>' + escape(exam.name) + '</strong> · ' + escape(chapterName(subject, exam.chapterId)) + ': cần ' + number(exam.required) + ' câu, còn ' + number(exam.available) + ' câu.</li>').join('') + '</ul><p>Điều chỉnh lựa chọn hoặc cấu trúc các đề này rồi xem trước lại.</p></div>' : '') +
        (!report.changedCount ? '<p class="batch-warning">Không có câu nào cần thay đổi với các tùy chọn hiện tại. Hãy đổi tùy chọn rồi xem trước lại.</p>' : '') +
        (!report.canApply && !blocked.length && report.changedCount > 0 ? '<p class="batch-warning">Bản xem trước chưa cho phép lưu. Kiểm tra lựa chọn và tùy chọn rồi xem trước lại.</p>' : '') +
        (ready ? '<div class="batch-actions">' + button('apply', saving ? 'Đang lưu…' : s.operation === 'delete' ? 'Xác nhận xóa ' + number(report.changedCount) + ' câu…' : 'Lưu ' + number(report.changedCount) + ' câu ' + (s.operation === 'copy' ? 'sao chép' : 'thay đổi'), saving, true) + '</div>' : '');
    }
    function content(s, subject) {
      const selected = s.ids.size, visible = new Set(s.filteredIds), outside = [...s.ids].filter(id => !visible.has(id)).length;
      const disabled = saving || !selected;
      return '<div class="batch-toolbar"><div class="batch-selection-summary"><h2 id="' + prefix + '-title">Chọn & quản lý hàng loạt</h2><p data-batch-count aria-live="polite" aria-atomic="true"><strong>' + number(selected) + '</strong> câu đã chọn trong môn này</p><p class="batch-meta" data-batch-outside' + (outside ? '' : ' hidden') + '>' + number(outside) + ' câu đã chọn nằm ngoài bộ lọc hiện tại.</p></div>' +
        '<div class="batch-toolbar-actions">' + button('select-page', 'Chọn trang này · ' + number(s.pageIds.length), saving || !s.pageIds.length) + button('select-filtered', 'Chọn tất cả kết quả · ' + number(s.filteredIds.length), saving || !s.filteredIds.length) +
        (selected ? button('clear', 'Bỏ chọn tất cả', saving) + button('export', 'Xuất ' + number(selected) + ' câu · CSV', saving) : '') + '</div></div>' +
        notices(s) + '<details class="batch-workflow" data-batch-workflow' + (s.open ? ' open' : '') + '><summary>Thao tác với các câu đã chọn</summary><div class="batch-workflow-body"><p class="batch-meta">Lựa chọn được giữ khi đổi trang hoặc bộ lọc. Mỗi môn có lựa chọn riêng trong thẻ hiện tại.</p>' +
        '<form data-batch-form><fieldset' + (disabled ? ' disabled' : '') + '><legend class="batch-sr-only">Tùy chọn thao tác hàng loạt</legend><div class="batch-form-grid"><label class="batch-field" for="' + prefix + '-operation"><span>Thao tác</span><select id="' + prefix + '-operation" name="batchOperation" data-batch-input><option value="move"' + (s.operation === 'move' ? ' selected' : '') + '>Chuyển sang chương</option><option value="copy"' + (s.operation === 'copy' ? ' selected' : '') + '>Sao chép sang chương</option><option value="update"' + (s.operation === 'update' ? ' selected' : '') + '>Sửa mức độ / chủ đề</option><option value="delete"' + (s.operation === 'delete' ? ' selected' : '') + '>Xóa câu đã chọn</option></select></label>' +
        '<label class="batch-field" data-batch-chapter-field for="' + prefix + '-chapter"' + (!['move', 'copy'].includes(s.operation) ? ' hidden' : '') + '><span>Chương đích trong môn hiện tại</span><select id="' + prefix + '-chapter" name="batchChapter" data-batch-input><option value=""' + (s.chapter === '' ? ' selected' : '') + '>Chọn chương…</option>' + subject.chapters.map(c => '<option value="' + escape(c.id) + '"' + (String(s.chapter) === String(c.id) ? ' selected' : '') + '>' + escape(c.title) + '</option>').join('') + '</select></label></div>' +
        '<div class="batch-metadata" data-batch-metadata' + (s.operation === 'update' ? '' : ' hidden') + '><div class="batch-metadata-item"><label class="batch-check" for="' + prefix + '-set-level"><input id="' + prefix + '-set-level" type="checkbox" name="batchSetLevel" data-batch-input' + (s.setLevel ? ' checked' : '') + '><span>Đổi mức độ</span></label><label class="batch-field" for="' + prefix + '-level"><span>Mức độ mới</span><select id="' + prefix + '-level" name="batchLevel" data-batch-input' + (!s.setLevel || disabled ? ' disabled' : '') + '><option' + (s.level === 'Cơ bản' ? ' selected' : '') + '>Cơ bản</option><option' + (s.level === 'Vận dụng' ? ' selected' : '') + '>Vận dụng</option></select></label></div>' +
        '<div class="batch-metadata-item"><label class="batch-check" for="' + prefix + '-set-topic"><input id="' + prefix + '-set-topic" type="checkbox" name="batchSetTopic" data-batch-input' + (s.setTopic ? ' checked' : '') + '><span>Đổi chủ đề</span></label><label class="batch-field" for="' + prefix + '-topic"><span>Chủ đề mới</span><input id="' + prefix + '-topic" name="batchTopic" type="text" maxlength="200" value="' + escape(s.topic) + '" aria-describedby="' + prefix + '-topic-help" data-batch-input' + (!s.setTopic || disabled ? ' disabled' : '') + '></label><p id="' + prefix + '-topic-help" class="batch-meta">Tối đa 200 ký tự. Khi bật “Đổi chủ đề”, để trống ô này sẽ xóa chủ đề của các câu đã chọn.</p></div></div>' +
        '<p class="batch-meta" data-batch-operation-help>' + escape(operationHelp(s)) + '</p><div class="batch-actions"><button class="batch-button" type="submit" data-batch-analyze' + (disabled ? ' disabled' : '') + '>Xem trước · chưa lưu</button></div></fieldset></form>' +
        '<div class="batch-preview" data-batch-preview tabindex="-1" aria-live="polite" aria-atomic="false">' + previewView(s, subject) + '</div></div></details>';
    }
    function operationHelp(s) {
      return s.operation === 'copy' ? 'Tạo câu sao chép với mã mới. Các câu gốc được giữ lại; tiến độ học tập không được sao chép.' :
        s.operation === 'move' ? 'Giữ mã câu hỏi và chuyển các câu đã chọn sang chương đích. Đề thi phải còn đủ câu sau khi chuyển.' :
        s.operation === 'delete' ? 'Xóa các câu đã chọn khỏi ngân hàng. Bạn sẽ xác nhận thêm một lần sau bản xem trước; lịch sử đã làm được giữ lại.' :
        'Chỉ các mục có bật “Đổi” mới được sửa. Các mục chưa bật được giữ nguyên.';
    }
    function paintNotices(s) {
      const section = sectionFor(s);
      if (!section) return;
      const error = section.querySelector('[data-batch-error]'), status = section.querySelector('[data-batch-status]');
      if (error) { error.hidden = !s.error; error.textContent = s.error; }
      if (status) status.textContent = s.status;
    }
    function paintPreview(s) {
      const target = sectionFor(s)?.querySelector('[data-batch-preview]');
      if (target) target.innerHTML = previewView(s, subjectNow());
    }
    function updateControls(s) {
      const section = sectionFor(s);
      if (!section) return;
      section.setAttribute('aria-busy', String(saving));
      section.querySelectorAll('fieldset').forEach(fieldset => { fieldset.disabled = saving || !s.ids.size; });
      const form = section.querySelector('[data-batch-form]');
      if (form) {
        form.elements.namedItem('batchLevel').disabled = saving || !s.ids.size || !s.setLevel;
        form.elements.namedItem('batchTopic').disabled = saving || !s.ids.size || !s.setTopic;
      }
      section.querySelectorAll('[data-batch-action]').forEach(control => {
        const action = control.dataset.batchAction;
        control.disabled = saving || action === 'select-page' && !s.pageIds.length || action === 'select-filtered' && !s.filteredIds.length || ['clear', 'export', 'apply'].includes(action) && !s.ids.size;
      });
      const analyze = section.querySelector('[data-batch-analyze]');
      if (analyze) analyze.disabled = saving || !s.ids.size;
      app.querySelectorAll('[data-batch-id]').forEach(input => {
        if (input.dataset.batchSubject !== s.subjectId) return;
        input.checked = s.ids.has(input.dataset.batchId); input.disabled = saving;
      });
    }
    function paint(s, focusAction) {
      const section = sectionFor(s);
      if (!section) return;
      section.innerHTML = content(s, subjectNow());
      updateControls(s);
      if (focusAction) {
        const control = section.querySelector('[data-batch-action="' + focusAction + '"]');
        (control && !control.disabled ? control : section.querySelector('[data-batch-workflow] > summary'))?.focus({ preventScroll: true });
      }
    }
    function showError(s, error) {
      s.error = error?.message || 'Chưa lưu được thay đổi. Lựa chọn, tùy chọn và bản xem trước vẫn được giữ để thử lại.';
      paintNotices(s);
      sectionFor(s)?.querySelector('[data-batch-error]')?.focus({ preventScroll: true });
    }
    function render({ filteredIds = [], pageIds = [] } = {}) {
      const oldSection = app?.querySelector('#question-batch'), oldState = oldSection && states.get(oldSection.dataset.batchSubject);
      if (oldState) capture(oldState);
      const subject = subjectNow();
      if (!subject?.id) return '';
      if (previousSubject !== null && previousSubject !== subject.id) for (const state of states.values()) {
        if (state.preview) invalidate(state, 'Đã đổi môn học. Hãy xem trước lại để kiểm tra lựa chọn của môn này.');
      }
      previousSubject = subject.id;
      const s = stateFor(subject), library = ctx.getLibrary(), valid = prune(s, library);
      s.filteredIds = [...new Set(filteredIds)].filter(id => valid.has(id));
      s.pageIds = [...new Set(pageIds)].filter(id => valid.has(id));
      if (s.preview && !previewCurrent(s)) s.preview.stale = true;
      return '<section id="question-batch" class="batch-panel" data-batch-subject="' + escape(subject.id) + '" aria-labelledby="' + prefix + '-title" aria-busy="' + saving + '">' + content(s, subject) + '</section>';
    }
    function selection(question) {
      const subject = subjectNow();
      if (!subject?.id || question.subjectId !== subject.id) return '';
      const s = stateFor(subject), id = prefix + '-q-' + encodeURIComponent(question.id);
      const name = String(question.question || question.id);
      return '<label class="batch-selection" for="' + escape(id) + '" data-batch-subject="' + escape(subject.id) + '"><input id="' + escape(id) + '" type="checkbox" data-batch-id="' + escape(question.id) + '" data-batch-subject="' + escape(subject.id) + '" aria-label="' + escape('Chọn câu hỏi: ' + (name.length > 160 ? name.slice(0, 160) + '…' : name)) + '"' + (s.ids.has(question.id) ? ' checked' : '') + (saving ? ' disabled' : '') + '><span class="batch-sr-only">Chọn câu hỏi</span></label>';
    }
    function activeFrom(node) {
      if (!node || !app?.contains(node)) return null;
      const subject = subjectNow(), owner = node.closest('[data-batch-subject]');
      if (!subject?.id || !owner || owner.dataset.batchSubject !== subject.id) return null;
      const s = stateFor(subject), section = sectionFor(s);
      return section ? { subject, s, section } : null;
    }
    function select(s, ids, clear = false) {
      capture(s);
      const before = orderedIds(s), wasEmpty = !s.ids.size;
      if (clear) s.ids.clear();
      else for (const id of ids) s.ids.add(id);
      prune(s, ctx.getLibrary());
      if (!same(before, orderedIds(s))) {
        invalidate(s, 'Đã chọn ' + number(s.ids.size) + ' câu. Hãy xem trước thao tác trước khi lưu.');
        if (wasEmpty && s.ids.size) s.open = true;
      }
    }
    function analyze(form) {
      const active = activeFrom(form);
      if (!active || saving) return;
      const { s, subject } = active;
      capture(s); prune(s, ctx.getLibrary()); s.error = ''; s.status = ''; s.preview = null;
      try {
        if (!s.ids.size) throw Error('Hãy chọn ít nhất một câu hỏi trong môn hiện tại.');
        const basis = JSON.stringify(ctx.getLibrary()), chosen = options(s), formState = fingerprint(s);
        const report = core().analyze(JSON.parse(basis), chosen);
        if (subjectNow()?.id !== subject.id || JSON.stringify(ctx.getLibrary()) !== basis) throw Error('Môn hoặc thư viện đã đổi. Hãy xem trước lại.');
        s.preview = { subjectId: subject.id, basis, options: chosen, form: formState, report, stale: false };
        paintPreview(s); paintNotices(s); updateControls(s);
        sectionFor(s)?.querySelector('[data-batch-preview]')?.focus({ preventScroll: true });
      } catch (error) { paintPreview(s); showError(s, error); }
    }
    function assertPreview(s, p) {
      if (!previewCurrent(s, p) || s.preview !== p) {
        if (p) p.stale = true;
        paintPreview(s);
        throw Error('Lựa chọn, tùy chọn hoặc thư viện đã đổi. Hãy xem trước lại trước khi lưu.');
      }
      if (!p.report.canApply || !p.report.changedCount || p.report.blockedExams?.length) throw Error('Bản xem trước chưa cho phép lưu. Hãy kiểm tra các chương và đề thi liên quan.');
    }
    function scopeCurrent(scope) {
      return subjectNow()?.id === scope.subjectId && routeNow() === scope.route && sectionFor(scope.s) === scope.section && app.contains(scope.section);
    }
    async function save(s, p, scope) {
      try {
        if (!scopeCurrent(scope)) throw Error('Môn hoặc màn hình đã đổi. Hãy trở lại môn cần sửa rồi xem trước lại.');
        capture(s); assertPreview(s, p);
        s.status = 'Đang lưu thay đổi vào thư viện…'; paintNotices(s); updateControls(s);
        const result = core().apply(JSON.parse(p.basis), JSON.parse(JSON.stringify(p.options)));
        if (!scopeCurrent(scope)) throw Error('Môn hoặc màn hình đã đổi. Hãy xem trước lại.');
        assertPreview(s, p);
        await ctx.saveLibrary(result.library);
        s.preview = null; s.ids.clear(); s.error = '';
        const count = number(result.report?.changedCount ?? p.report.changedCount);
        s.status = 'Đã ' + ({ move: 'chuyển chương cho ', copy: 'sao chép ', update: 'cập nhật thông tin cho ', delete: 'xóa ' })[p.options.operation] + count + ' câu trong môn “' + scope.subjectName + '”.';
        if (subjectNow()?.id === s.subjectId && routeNow() === scope.route && sectionFor(s)) ctx.refresh?.();
        ctx.toast?.(s.status);
      } catch (error) {
        s.status = 'Chưa lưu thay đổi. Lựa chọn và tùy chọn vẫn được giữ để bạn thử lại.';
        showError(s, error);
        if (!sectionFor(s)) ctx.toast?.(s.error);
      } finally {
        saving = false;
        const current = subjectNow(), currentState = current && states.get(current.id);
        if (currentState) { paintPreview(currentState); paintNotices(currentState); updateControls(currentState); }
      }
    }
    function apply(node) {
      const active = activeFrom(node);
      if (!active || saving || pending) return;
      const { s, subject, section } = active;
      capture(s);
      const p = s.preview, scope = { s, subjectId: subject.id, subjectName: subject.name, section, route: routeNow() };
      try {
        assertPreview(s, p);
        saving = true; s.error = '';
        s.status = s.operation === 'delete' ? 'Đang chờ xác nhận xóa các câu đã chọn…' : 'Đang lưu thay đổi vào thư viện…';
        paintPreview(s); paintNotices(s); updateControls(s);
        if (s.operation !== 'delete') { void save(s, p, scope); return; }
        const token = { started: false }, dialog = root.document?.getElementById('confirm-dialog');
        pending = token;
        const cancelled = () => {
          if (pending !== token || token.started) return;
          pending = null; saving = false; s.status = 'Đã hủy xác nhận xóa. Lựa chọn và bản xem trước vẫn được giữ.';
          paintPreview(s); paintNotices(s); updateControls(s);
          const current = subjectNow(), currentState = current && states.get(current.id);
          if (currentState && currentState !== s) { paintPreview(currentState); paintNotices(currentState); updateControls(currentState); }
        };
        dialog?.addEventListener('close', () => root.queueMicrotask ? root.queueMicrotask(cancelled) : root.setTimeout(cancelled, 0), { once: true });
        ctx.confirm('Xóa ' + number(p.report.changedCount) + ' câu hỏi?', 'Các câu đã chọn trong môn “' + subject.name + '” sẽ bị xóa khỏi ngân hàng. Hãy chắc chắn bạn đã xuất bản sao nếu cần giữ nội dung. Lịch sử đã làm vẫn được giữ.', () => {
          if (pending !== token || token.started) return;
          token.started = true; pending = null;
          return save(s, p, scope);
        }, 'Xóa ' + number(p.report.changedCount) + ' câu');
      } catch (error) {
        saving = false; pending = null; updateControls(s); showError(s, error);
      }
    }
    function download(s, subject) {
      if (!root.StudyTransfer?.exportQuestions) throw Error('Chưa tải được công cụ xuất CSV. Hãy tải lại trang rồi thử lại.');
      const ids = orderedIds(s), csv = root.StudyTransfer.exportQuestions(ctx.getLibrary(), { subjectId: subject.id, questionIds: ids });
      const url = root.URL.createObjectURL(new root.Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const anchor = root.document.createElement('a');
      try {
        anchor.href = url; anchor.download = 'tram-on-tap-' + String(subject.id).replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 100) + '-cau-da-chon.csv';
        anchor.hidden = true; root.document.body.appendChild(anchor); anchor.click();
      } finally { anchor.remove(); root.setTimeout(() => root.URL.revokeObjectURL(url), 1000); }
      s.error = ''; s.status = 'Đã chuẩn bị CSV gồm ' + number(ids.length) + ' câu đã chọn để tải xuống.';
      paintNotices(s);
    }
    function inputChanged(input) {
      const active = activeFrom(input);
      if (!active || saving) return;
      const { s, section } = active, before = fingerprint(s);
      capture(s);
      if (before === fingerprint(s)) return;
      invalidate(s);
      section.querySelector('[data-batch-chapter-field]').hidden = !['move', 'copy'].includes(s.operation);
      section.querySelector('[data-batch-metadata]').hidden = s.operation !== 'update';
      section.querySelector('[data-batch-operation-help]').textContent = operationHelp(s);
      paintPreview(s); paintNotices(s); updateControls(s);
    }
    function mount(target) {
      if (mounted || !target?.addEventListener) return;
      app = target; mounted = true;
      app.addEventListener('click', event => {
        const node = event.target?.closest?.('[data-batch-action]'), active = activeFrom(node);
        if (!active || node.disabled || saving) return;
        event.preventDefault();
        const { s, subject } = active, action = node.dataset.batchAction;
        try {
          if (action === 'apply') { apply(node); return; }
          if (action === 'export') { download(s, subject); return; }
          if (action === 'select-page') select(s, s.pageIds);
          else if (action === 'select-filtered') select(s, s.filteredIds);
          else if (action === 'clear') select(s, [], true);
          else return;
          paint(s, action === 'clear' ? 'select-page' : action);
        } catch (error) { showError(s, error); }
      });
      app.addEventListener('submit', event => {
        if (!event.target?.matches?.('[data-batch-form]')) return;
        event.preventDefault(); analyze(event.target);
      });
      app.addEventListener('input', event => {
        if (event.target?.matches?.('[data-batch-input]')) inputChanged(event.target);
      });
      app.addEventListener('change', event => {
        const input = event.target;
        if (input?.matches?.('[data-batch-input]')) { inputChanged(input); return; }
        if (!input?.matches?.('[data-batch-id]')) return;
        const active = activeFrom(input);
        if (!active || saving) { if (active) updateControls(active.s); return; }
        const { s } = active, id = input.dataset.batchId;
        capture(s);
        if (!ctx.getLibrary().questions.some(q => q.subjectId === s.subjectId && q.id === id)) return;
        const wasEmpty = !s.ids.size;
        if (input.checked) s.ids.add(id); else s.ids.delete(id);
        invalidate(s, 'Đã chọn ' + number(s.ids.size) + ' câu. Hãy xem trước thao tác trước khi lưu.');
        if (wasEmpty && s.ids.size) s.open = true;
        paint(s);
      });
      app.addEventListener('toggle', event => {
        if (!event.target?.matches?.('[data-batch-workflow]')) return;
        const active = activeFrom(event.target);
        if (active) active.s.open = event.target.open;
      }, true);
      root.addEventListener?.('hashchange', () => {
        for (const s of states.values()) if (s.preview) invalidate(s, 'Màn hình đã đổi. Hãy xem trước lại trước khi lưu.');
        const subject = subjectNow(), s = subject && states.get(subject.id);
        if (s) { paintPreview(s); paintNotices(s); updateControls(s); }
      });
    }
    return { render, selection, mount };
  }
  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyQuestionBatchUI = api;
})(globalThis);
