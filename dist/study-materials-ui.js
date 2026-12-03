(function (root) {
  'use strict';
  const M = root.StudyMaterials;
  const DRAFT_PREFIX = 'tram-on-tap-material-draft-v1:';
  const PAGE_SIZE = 12;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const href = params => '#materials' + (Object.keys(params || {}).length ? '?' + new URLSearchParams(params) : '');
  const action = (key, label, attrs = '', kind = 'secondary') => '<button type="button" class="btn ' + kind + '" data-material-action="' + key + '" ' + attrs + '>' + label + '</button>';
  const link = (key, label, params, kind = 'secondary') => '<a class="btn ' + kind + '" data-material-action="' + key + '" href="' + esc(href(params)) + '">' + label + '</a>';
  const minuteText = text => M.readingMinutes(text) + ' phút đọc';
  const dateText = value => new Date(value).toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
  const excerpt = content => String(content || '').replace(/```[\s\S]*?```/g, ' ').replace(/!?(\[([^\]]*)\])\([^)]*\)/g, '$2').replace(/^[\s#>*+\-\d.)]+/gm, '').replace(/[`*_~]/g, '').replace(/\s+/g, ' ').trim().slice(0, 180);

  function create(ctx) {
    let app = null, mounted = false, editor = null, draftTimer = null, filterSubject = null, page = 1, lastListSearch = null, lastSignature = '';
    const retainedEditors = new Map();
    let filters = { query: '', chapter: '', tag: '', sort: 'updated' };
    let readerError = '', deleting = false;
    const getSubject = () => ctx.getSubject();
    const library = () => ctx.getLibrary();
    const getMaterial = (sid, id, source = library()) => (source.materials || []).find(item => item.subjectId === sid && item.id === id) || null;
    const route = () => {
      const [path, search = ''] = String(root.location?.hash || '').split('?');
      const params = new URLSearchParams(search);
      return { path, search, params, mode: params.has('new') ? 'new' : params.has('edit') ? 'edit' : params.has('material') ? 'read' : 'list', id: params.get('edit') || params.get('material') || '' };
    };
    function heading(kicker, title, sub, aside = '') {
      return ctx.heading ? ctx.heading(esc(kicker), esc(title), esc(sub), aside) : '<div class="page-heading"><div><div class="eyebrow">' + esc(kicker) + '</div><h1 tabindex="-1">' + esc(title) + '</h1><p class="page-sub">' + esc(sub) + '</p></div>' + aside + '</div>';
    }
    function storage() { return ctx.getStorage ? ctx.getStorage() : root.localStorage; }
    function draftKey(sid, id) { return DRAFT_PREFIX + sid + ':' + (id || 'new'); }
    function current(s) {
      const r = route();
      return editor === s && getSubject()?.id === s.subjectId && r.path === '#materials' && (r.mode === 'new' || r.mode === 'edit') && r.id === s.id;
    }
    function refresh(focusSelector) {
      ctx.refresh();
      if (focusSelector) app?.querySelector(focusSelector)?.focus({ preventScroll: true });
    }
    function notify(message) { ctx.toast?.(message); }
    function parseDraft(raw) {
      const d = JSON.parse(raw);
      if (!d || d.version !== 1 || typeof d.title !== 'string' || d.title.length > 200 || typeof d.content !== 'string' || d.content.length > 100000 || typeof d.tags !== 'string' || d.tags.length > 600 || !(d.chapter === null || Number.isSafeInteger(d.chapter) && d.chapter > 0) || !(d.baseUpdatedAt === null || Number.isSafeInteger(d.baseUpdatedAt) && d.baseUpdatedAt >= 0)) throw Error('Bản nháp có cấu trúc không hợp lệ.');
      return d;
    }
    function draftValue(s) {
      return { version: 1, title: s.fields.title, content: s.fields.content, chapter: s.fields.chapter, tags: s.fields.tags, baseUpdatedAt: s.baseUpdatedAt };
    }
    function loadEditor(subject, id, material) {
      const s = { subjectId: subject.id, id, key: draftKey(subject.id, id), baseUpdatedAt: material?.updatedAt ?? null, baseSnapshot: material ? JSON.stringify(material) : null, fields: { title: material?.title || '', content: material?.content || '', chapter: material?.chapter ?? null, tags: (material?.tags || []).join(', ') }, expectedRaw: null, draftBlocked: false, pendingDraft: null, draftProblem: '', draftStatus: 'Bản nháp được lưu riêng trên trình duyệt này khi bạn nhập.', dirty: false, preview: false, busy: false, error: '' };
      try {
        s.expectedRaw = storage().getItem(s.key);
        if (s.expectedRaw !== null) {
          try {
            const d = parseDraft(s.expectedRaw);
            if (d.baseUpdatedAt !== s.baseUpdatedAt) {
              s.pendingDraft = d; s.draftBlocked = true;
              s.draftProblem = 'Bản nháp này dựa trên một phiên bản khác của bài. Bạn có thể khôi phục thành bài mới để giữ cả hai phiên bản, hoặc bỏ bản nháp cũ.';
              s.draftStatus = 'Đang giữ nguyên bản nháp cũ; chưa tự lưu đè.';
            } else {
              s.fields = { title: d.title, content: d.content, chapter: d.chapter, tags: d.tags };
              s.dirty = true; s.draftStatus = 'Đã khôi phục bản nháp trên trình duyệt này. Bấm Lưu bài lý thuyết để lưu vào thư viện.';
            }
          } catch (_) {
            s.draftBlocked = true;
            s.draftProblem = 'Không đọc được bản nháp đã lưu. Dữ liệu gốc vẫn được giữ. Tải bản gốc trước khi bỏ bản nháp lỗi nếu bạn cần khôi phục thủ công.';
            s.draftStatus = 'Bản nháp lỗi chưa bị ghi đè.';
          }
        }
      } catch (_) {
        s.draftBlocked = true; s.draftProblem = 'Trình duyệt không cho đọc bộ nhớ bản nháp. Nội dung đang nhập vẫn ở biểu mẫu; hãy lưu bài hoặc sao chép nội dung trước khi rời trang.';
        s.draftStatus = 'Chưa thể lưu bản nháp trên trình duyệt.';
      }
      return s;
    }
    function draftAlert(s) {
      return '<div id="material-draft-alert" class="mt-draft-alert" role="alert"' + (s.draftProblem ? '' : ' hidden') + '><p data-draft-message>' + esc(s.draftProblem) + '</p><div class="mt-actions">' + (s.pendingDraft && s.id ? action('restore-draft', s.restoreCurrent ? 'Giữ bản đang soạn thành bài mới' : 'Khôi phục thành bài mới') : '') + (s.expectedRaw !== null ? action('download-draft', 'Tải bản nháp gốc') : '') + action('discard-draft', s.expectedRaw !== null ? 'Bỏ bản nháp cũ' : 'Thử lại bộ nhớ') + '</div></div>';
    }
    function updateDraftUI(s) {
      if (!current(s)) return;
      const status = app?.querySelector('#material-draft-status'); if (status) status.textContent = s.draftStatus;
      const old = app?.querySelector('#material-draft-alert'); if (old) old.outerHTML = draftAlert(s);
    }
    function persistDraft(s = editor) {
      if (!s?.dirty || s.busy || s.draftBlocked) return;
      try {
        const store = storage(), actual = store.getItem(s.key);
        if (actual !== s.expectedRaw) {
          s.draftBlocked = true;
          try { s.pendingDraft = actual === null ? null : parseDraft(actual); } catch (_) { s.pendingDraft = null; }
          s.expectedRaw = actual;
          s.draftProblem = 'Bản nháp đã thay đổi ở cửa sổ khác. Nội dung trong biểu mẫu này vẫn được giữ; chưa ghi đè bản nháp của cửa sổ đó. Bạn có thể tải bản gốc hoặc sao chép nội dung hiện tại trước khi tiếp tục.';
          s.draftStatus = 'Có xung đột bản nháp giữa các cửa sổ.'; updateDraftUI(s); return;
        }
        const raw = JSON.stringify(draftValue(s));
        store.setItem(s.key, raw); s.expectedRaw = raw; s.dirty = false;
        s.draftProblem = ''; s.draftStatus = 'Đã lưu bản nháp trên trình duyệt · ' + new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + '. Chưa lưu vào thư viện.';
      } catch (_) {
        s.draftProblem = 'Không lưu được bản nháp trên trình duyệt (bộ nhớ có thể đã đầy). Nội dung vẫn ở biểu mẫu; hãy lưu bài hoặc sao chép trước khi rời trang.';
        s.draftStatus = 'Bản nháp chưa được lưu. Nội dung đang nhập vẫn được giữ.';
      }
      updateDraftUI(s);
    }
    function flushDraft() { if (draftTimer) { root.clearTimeout(draftTimer); draftTimer = null; } persistDraft(); }
    function scheduleDraft(s) {
      if (draftTimer) root.clearTimeout(draftTimer);
      s.dirty = true;
      if (!s.draftBlocked) s.draftStatus = 'Đang giữ nội dung mới; sắp lưu bản nháp trên trình duyệt…';
      const status = app?.querySelector('#material-draft-status'); if (status) status.textContent = s.draftStatus;
      draftTimer = root.setTimeout(() => { draftTimer = null; persistDraft(s); }, 350);
    }
    function captureFields(form, s) {
      s.fields = { title: form.elements.title.value, content: form.elements.content.value, chapter: form.elements.chapter.value === '' ? null : Number(form.elements.chapter.value), tags: form.elements.tags.value };
    }
    function chapterLabel(subject, chapter) { return chapter === null ? 'Lý thuyết chung' : subject.chapters.find(c => c.id === chapter)?.title || 'Chương không còn tồn tại'; }
    function tagList(tags = []) { return '<div class="mt-tags">' + tags.map(tag => '<span class="mt-tag">' + esc(tag) + '</span>').join('') + '</div>'; }
    function chapterOptions(subject, selected, generalText) {
      return '<option value=""' + (selected === null ? ' selected' : '') + '>' + generalText + '</option>' + (selected !== null && !subject.chapters.some(c => c.id === selected) ? '<option value="' + esc(selected) + '" selected>Chương đã xóa — hãy chọn lại</option>' : '') + subject.chapters.map(ch => '<option value="' + ch.id + '"' + (selected === ch.id ? ' selected' : '') + '>' + esc(ch.title) + '</option>').join('');
    }
    function listView(subject) {
      const all = M.list(library(), { subjectId: subject.id });
      const matches = M.list(library(), { subjectId: subject.id, query: filters.query, chapter: filters.chapter === 'general' ? null : filters.chapter === '' ? undefined : Number(filters.chapter), tag: filters.tag || undefined, sort: filters.sort });
      const maxPage = Math.max(1, Math.ceil(matches.length / PAGE_SIZE)); page = Math.max(1, Math.min(page, maxPage));
      const visible = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE), tags = M.tags(library(), subject.id);
      const filtered = filters.query || filters.chapter !== '' || filters.tag;
      return heading('TỦ SÁCH CỦA BẠN', 'Lý thuyết', subject.name + ' · Viết, sắp xếp và đọc kiến thức của riêng bạn.', link('new', '＋ Soạn lý thuyết', { new: '1' }, 'primary')) +
        '<section class="mt-hero" aria-label="Tổng quan lý thuyết"><div><h2>Hiểu kiến thức, rồi thử sức.</h2><p>Ghi lại ý chính, ví dụ và cách giải. Gắn bài với chương để chuyển từ đọc sang luyện tập.</p></div><div class="mt-stat"><strong>' + all.length + '</strong><span>bài lý thuyết của môn</span></div></section>' +
        '<form id="material-filter" class="mt-filters"><label class="mt-field mt-search">Tìm lý thuyết<input type="search" name="query" maxlength="300" value="' + esc(filters.query) + '" placeholder="Tiêu đề, nội dung hoặc thẻ…" autocomplete="off"></label><label class="mt-field">Chương<select name="chapter"><option value="">Tất cả chương</option><option value="general"' + (filters.chapter === 'general' ? ' selected' : '') + '>Lý thuyết chung</option>' + subject.chapters.map(ch => '<option value="' + ch.id + '"' + (filters.chapter === String(ch.id) ? ' selected' : '') + '>' + esc(ch.title) + '</option>').join('') + '</select></label><label class="mt-field">Thẻ<select name="tag"><option value="">Tất cả thẻ</option>' + tags.map(tag => '<option value="' + esc(tag) + '"' + (filters.tag === tag ? ' selected' : '') + '>' + esc(tag) + '</option>').join('') + '</select></label><label class="mt-field">Sắp xếp<select name="sort"><option value="updated"' + (filters.sort === 'updated' ? ' selected' : '') + '>Mới cập nhật</option><option value="title"' + (filters.sort === 'title' ? ' selected' : '') + '>Tiêu đề A–Z</option></select></label><div class="mt-actions"><button class="btn primary" type="submit">Tìm & lọc</button>' + action('reset', 'Đặt lại') + '</div></form>' +
        '<p id="material-results" class="mt-results" role="status" tabindex="-1">' + matches.length + ' bài phù hợp' + (matches.length ? ' · Hiển thị ' + ((page - 1) * PAGE_SIZE + 1) + '–' + Math.min(page * PAGE_SIZE, matches.length) : '') + '</p>' +
        (visible.length ? '<div class="mt-list">' + visible.map(item => '<article class="mt-card" data-id="' + esc(item.id) + '"><div class="mt-card-top"><span class="mt-tag">' + esc(chapterLabel(subject, item.chapter)) + '</span><span class="mt-meta">' + minuteText(item.content) + '</span></div><h2 class="mt-card-title"><a data-material-action="read" href="' + esc(href({ material: item.id })) + '">' + esc(item.title) + '</a></h2><p class="mt-card-excerpt">' + esc(excerpt(item.content) || 'Chưa có nội dung xem trước.') + '</p>' + tagList(item.tags) + '<p class="mt-meta">Cập nhật ' + dateText(item.updatedAt) + '</p><div class="mt-actions">' + link('read', 'Đọc bài', { material: item.id }, 'primary') + link('edit', 'Chỉnh sửa', { edit: item.id }) + '</div></article>').join('') + '</div>' : '<section class="mt-empty empty-state"><h2>' + (all.length && filtered ? 'Chưa tìm thấy bài phù hợp.' : 'Trang đầu tiên đang chờ bạn.') + '</h2><p>' + (all.length && filtered ? 'Thử từ khóa ngắn hơn, chương hoặc thẻ khác.' : 'Thêm lý thuyết của môn, từ ý chính ngắn gọn đến một bài ôn tập đầy đủ.') + '</p>' + (all.length && filtered ? action('reset', 'Bỏ bộ lọc', '', 'primary') : link('new', 'Soạn bài đầu tiên', { new: '1' }, 'primary')) + '</section>') +
        (maxPage > 1 ? '<nav class="mt-pagination" aria-label="Phân trang lý thuyết">' + action('page', '← Trang trước', 'data-page="' + (page - 1) + '"' + (page === 1 ? ' disabled' : '')) + '<span>Trang ' + page + ' / ' + maxPage + '</span>' + action('page', 'Trang sau →', 'data-page="' + (page + 1) + '"' + (page === maxPage ? ' disabled' : '')) + '</nav>' : '');
    }
    function editorView(subject, s) {
      const parsed = s.preview ? M.renderContent(s.fields.content) : null;
      return heading('KIẾN THỨC THEO CÁCH CỦA BẠN', s.id ? 'Chỉnh sửa lý thuyết' : 'Soạn lý thuyết', subject.name + ' · Bản nháp tự lưu trên trình duyệt; lưu bài để đưa vào thư viện.', action('cancel', '← Về lý thuyết')) +
        '<div class="mt-editor-layout"><section class="mt-editor"><div id="material-error" class="mt-error" role="alert" tabindex="-1"' + (s.error ? '' : ' hidden') + '>' + esc(s.error) + '</div>' + draftAlert(s) +
        '<form id="material-editor" aria-busy="' + s.busy + '"><div class="mt-editor-fields"><label class="mt-field" for="material-title">Tiêu đề<input id="material-title" name="title" maxlength="200" required value="' + esc(s.fields.title) + '" placeholder="Ví dụ: Những nguyên lý cần nhớ"' + (s.busy ? ' disabled' : '') + '></label><label class="mt-field" for="material-chapter">Gắn với chương<select id="material-chapter" name="chapter"' + (s.busy ? ' disabled' : '') + '>' + chapterOptions(subject, s.fields.chapter, 'Lý thuyết chung cho môn') + '</select></label><label class="mt-field" for="material-tags">Thẻ<input id="material-tags" name="tags" maxlength="600" value="' + esc(s.fields.tags) + '" placeholder="khái niệm, cần nhớ, ví dụ" aria-describedby="material-tags-help"' + (s.busy ? ' disabled' : '') + '><small id="material-tags-help">Ngăn cách bằng dấu phẩy · tối đa 12 thẻ, mỗi thẻ 40 ký tự.</small></label></div>' +
        '<div class="mt-editor-toolbar" role="group" aria-label="Công cụ soạn Markdown">' + action('insert-heading', 'Tiêu đề', s.busy ? 'disabled' : '') + action('insert-bold', 'In đậm', s.busy ? 'disabled' : '') + action('insert-code', 'Mã', s.busy ? 'disabled' : '') + action('preview', s.preview ? 'Ẩn xem trước' : 'Xem trước', 'aria-pressed="' + s.preview + '"') + '</div><label class="mt-field" for="material-content">Nội dung<textarea id="material-content" name="content" rows="20" maxlength="100000" required aria-describedby="material-content-help material-counts" placeholder="# Ý chính\n\nViết nội dung lý thuyết tại đây…"' + (s.busy ? ' disabled' : '') + '>' + esc(s.fields.content) + '</textarea></label><p id="material-content-help" class="mt-meta">Hỗ trợ tiêu đề, **in đậm**, danh sách và khối mã bằng Markdown. HTML được hiển thị như văn bản.</p><p id="material-counts" class="mt-editor-counts">' + s.fields.content.length.toLocaleString('vi-VN') + ' / 100.000 ký tự · ' + minuteText(s.fields.content) + '</p><div class="mt-actions"><button id="material-save" type="submit" class="btn primary"' + (s.busy ? ' disabled' : '') + '>' + (s.busy ? 'Đang lưu…' : 'Lưu bài lý thuyết') + '</button>' + action('cancel', 'Để sau · giữ bản nháp') + '</div><p id="material-draft-status" class="mt-draft-status" role="status">' + esc(s.draftStatus) + '</p></form></section>' +
        '<aside class="mt-help"><h2>Viết để dễ ôn hơn</h2><p>Bắt đầu bằng điều cần hiểu, thêm một ví dụ và kết lại bằng câu hỏi tự kiểm tra.</p><details><summary>Cú pháp Markdown</summary><p><code># Tiêu đề</code> chia nội dung thành mục.</p><p><code>**ý quan trọng**</code> để in đậm.</p><p><code>- Ý thứ nhất</code> tạo danh sách.</p><p><code>&gt; Ghi nhớ</code> tạo trích dẫn.</p><p>Dùng ba dấu <code>`</code> để mở và đóng một khối mã.</p></details><p class="mt-meta">Bản nháp chỉ ở trình duyệt này. Bài đã lưu được đưa vào dữ liệu thư viện khi sao lưu.</p></aside></div>' +
        '<section id="material-preview" class="mt-editor-preview" aria-labelledby="material-preview-title"' + (s.preview ? '' : ' hidden') + '><h2 id="material-preview-title">Xem trước nội dung</h2><div class="mt-prose">' + (parsed?.html || '<p>Nội dung xem trước sẽ xuất hiện tại đây.</p>') + '</div></section>';
    }
    function readerView(subject, item) {
      const parsed = M.renderContent(item.content), questions = item.chapter === null ? [] : library().questions.filter(q => q.subjectId === subject.id && q.chapter === item.chapter);
      return heading('ĐỌC HIỂU & GHI NHỚ', item.title, subject.name + ' · ' + chapterLabel(subject, item.chapter), '<div class="mt-actions">' + link('edit', 'Chỉnh sửa', { edit: item.id }) + action('delete', 'Xóa bài', 'data-id="' + esc(item.id) + '"' + (deleting ? ' disabled' : '')) + '</div>') +
        '<div class="mt-actions">' + link('back', '← Tất cả lý thuyết', {}) + '<span class="mt-meta">' + minuteText(item.content) + ' · Cập nhật ' + dateText(item.updatedAt) + '</span></div>' + tagList(item.tags) +
        '<div id="material-reader-error" class="mt-error" role="alert" tabindex="-1"' + (readerError ? '' : ' hidden') + '>' + esc(readerError) + '</div><div class="mt-reader-layout"><article class="mt-reader"><div id="material-prose" class="mt-prose">' + parsed.html + '</div><footer class="mt-meta">Tạo ngày ' + dateText(item.createdAt) + ' · Cập nhật ngày ' + dateText(item.updatedAt) + '</footer></article><aside><nav class="mt-toc" aria-labelledby="material-toc-title"><h2 id="material-toc-title">Trong bài này</h2>' + (parsed.headings.length ? '<ol>' + parsed.headings.map(h => '<li data-level="' + h.level + '"><a href="#' + esc(h.id) + '" data-material-action="toc" data-target="' + esc(h.id) + '">' + esc(h.text) + '</a></li>').join('') + '</ol>' : '<p>Thêm tiêu đề trong nội dung để tạo mục lục.</p>') + '</nav><section class="mt-related"><h2>Thử sức sau khi đọc</h2><p>' + (item.chapter === null ? 'Chọn một chương và luyện câu hỏi để kiểm tra điều vừa học.' : questions.length + ' câu hỏi trong chương “' + esc(chapterLabel(subject, item.chapter)) + '”.') + '</p><div class="mt-actions">' + (questions.length ? '<button type="button" class="btn primary" data-action="material-practice" data-chapter="' + item.chapter + '">Luyện tập chương này</button><button type="button" class="btn secondary" data-action="material-explore" data-chapter="' + item.chapter + '">Tra cứu câu hỏi trong chương</button>' : '<a class="btn secondary" href="#chapters">Đến luyện theo chương</a>') + '</div></section></aside></div>';
    }
    function render() {
      const subject = getSubject(), r = route();
      if (filterSubject !== subject?.id) { flushDraft(); filterSubject = subject?.id; filters = { query: '', chapter: '', tag: '', sort: 'updated' }; page = 1; lastListSearch = null; readerError = ''; }
      if (!subject || !M) return '<div class="materials-page">' + heading('THƯ VIỆN', 'Lý thuyết', 'Chọn hoặc tạo môn học để bắt đầu.') + '<a class="btn primary" href="#manage-subjects">Quản lý môn học</a></div>';
      const item = r.id ? getMaterial(subject.id, r.id) : null;
      const signature = subject.id + ':' + r.mode + ':' + r.id;
      if (signature !== lastSignature) { readerError = ''; lastSignature = signature; }
      if (editor && editor.signature !== signature) { flushDraft(); retainedEditors.set(editor.key, editor); editor = null; }
      if ((r.mode === 'edit' || r.mode === 'read') && !item) return '<div class="materials-page">' + heading('LÝ THUYẾT', 'Không tìm thấy bài lý thuyết', 'Bài có thể đã bị xóa hoặc thuộc môn học khác. Chọn đúng môn rồi mở lại bài.') + link('back', 'Về lý thuyết của môn này', {}, 'primary') + '</div>';
      if (r.mode === 'new' || r.mode === 'edit') {
        if (!editor) {
          const id = r.mode === 'edit' ? r.id : '', key = draftKey(subject.id, id), retained = retainedEditors.get(key);
          editor = retained && (retained.dirty || retained.draftBlocked || retained.busy) ? retained : loadEditor(subject, id, item);
          editor.signature = signature;
        }
        return '<div class="materials-page" data-material-mode="editor">' + editorView(subject, editor) + '</div>';
      }
      if (r.mode === 'list' && lastListSearch !== r.search) {
        const chapter = r.params.get('chapter') || '';
        filters = { query: (r.params.get('query') || '').trim().slice(0, 300), chapter: chapter === 'general' || chapter === '~none' ? 'general' : subject.chapters.some(ch => String(ch.id) === chapter) ? chapter : '', tag: r.params.get('tag') || '', sort: r.params.get('sort') === 'title' ? 'title' : 'updated' };
        lastListSearch = r.search; page = 1;
      }
      return '<div class="materials-page" data-material-mode="' + (r.mode === 'read' ? 'reader' : 'list') + '">' + (r.mode === 'read' ? readerView(subject, item) : listView(subject)) + '</div>';
    }
    function setEditorError(s, message) {
      s.error = message;
      if (!current(s)) return;
      const el = app?.querySelector('#material-error');
      if (el) { el.textContent = message; el.hidden = !message; if (message) el.focus(); }
    }
    function setBusy(s, value) {
      s.busy = value;
      if (!current(s)) return;
      const form = app?.querySelector('#material-editor');
      if (!form) return;
      form.setAttribute('aria-busy', String(value));
      for (const el of form.querySelectorAll('input, select, textarea, button[type="submit"], [data-material-action^="insert-"]')) el.disabled = value;
      for (const el of app.querySelectorAll('#material-draft-alert [data-material-action="restore-draft"], #material-draft-alert [data-material-action="discard-draft"]')) el.disabled = value;
      const submit = form.querySelector('#material-save'); if (submit) submit.textContent = value ? 'Đang lưu…' : 'Lưu bài lý thuyết';
    }
    async function saveEditor(form) {
      const s = editor; if (!s || s.busy || !current(s)) return;
      captureFields(form, s); flushDraft(); setEditorError(s, '');
      try {
        const subject = getSubject(); if (subject?.id !== s.subjectId) throw Error('Môn học đã thay đổi. Hãy mở lại bản nháp ở đúng môn.');
        const source = library(), saved = s.id ? getMaterial(s.subjectId, s.id, source) : null;
        if (s.id && (!saved || JSON.stringify(saved) !== s.baseSnapshot)) {
          s.pendingDraft = draftValue(s); s.restoreCurrent = true; s.draftBlocked = true;
          s.draftProblem = 'Bài gốc đã thay đổi. Bạn có thể giữ nội dung đang soạn thành một bài mới để bảo toàn cả hai phiên bản.';
          s.draftStatus = 'Đã ngừng lưu đè bài gốc. Nội dung đang soạn vẫn được giữ.'; updateDraftUI(s);
          throw Error('Bài lý thuyết đã được sửa hoặc xóa từ khi bạn mở trình soạn. Nội dung đang nhập vẫn được giữ. Bạn có thể giữ bản đang soạn thành bài mới hoặc mở lại phiên bản mới nhất.');
        }
        const tags = s.fields.tags.split(',').map(t => t.trim()).filter(Boolean);
        const next = M.save(source, s.subjectId, { title: s.fields.title, content: s.fields.content, chapter: s.fields.chapter, tags }, s.id || undefined);
        const id = s.id || (next.materials || []).find(item => item.subjectId === s.subjectId && !(source.materials || []).some(old => old.id === item.id))?.id;
        if (!id) throw Error('Không xác định được bài vừa tạo. Nội dung vẫn được giữ.');
        setBusy(s, true);
        await ctx.saveLibrary(next);
        const mayNavigate = current(s);
        const finalMaterial = getMaterial(s.subjectId, id, next);
        s.id = id; s.baseUpdatedAt = finalMaterial.updatedAt; s.baseSnapshot = JSON.stringify(finalMaterial); s.dirty = false; retainedEditors.delete(s.key);
        try { const store = storage(); if (!s.draftBlocked && store.getItem(s.key) === s.expectedRaw) store.removeItem(s.key); } catch (_) { notify('Đã lưu bài; trình duyệt chưa xóa được bản nháp cũ.'); }
        notify('Đã lưu bài lý thuyết vào thư viện.');
        if (mayNavigate) {
          editor = null; ctx.navigate({ material: id });
        }
      } catch (error) {
        setBusy(s, false); s.dirty = true; persistDraft(s); setEditorError(s, error.message || 'Không lưu được bài. Nội dung đang nhập vẫn được giữ để bạn thử lại.');
      } finally { setBusy(s, false); }
    }
    function discardDraft(s) {
      try {
        const store = storage(); const actual = store.getItem(s.key);
        if (actual !== s.expectedRaw) {
          s.expectedRaw = actual; s.draftProblem = 'Bản nháp vừa thay đổi ở cửa sổ khác. Hãy tải bản gốc hoặc bấm bỏ bản nháp lần nữa sau khi kiểm tra.'; updateDraftUI(s); return;
        }
        store.removeItem(s.key); s.expectedRaw = null; s.draftBlocked = false; s.pendingDraft = null; s.restoreCurrent = false; s.draftProblem = ''; s.draftStatus = 'Đã bỏ bản nháp cũ. Nội dung trong biểu mẫu vẫn được giữ.'; s.dirty = true; persistDraft(s); updateDraftUI(s);
      } catch (_) { s.draftProblem = 'Vẫn chưa truy cập được bộ nhớ. Nội dung trong biểu mẫu vẫn được giữ; hãy sao chép trước khi rời trang.'; updateDraftUI(s); }
    }
    function restoreAsNew(s) {
      if (!s.pendingDraft || !s.id) return;
      try {
        const store = storage(), key = draftKey(s.subjectId, '');
        if (store.getItem(key) !== null) throw Error('Đang có một bản nháp bài mới. Mở “Soạn lý thuyết” để lưu bài đó trước; bản nháp cũ của bài này vẫn được giữ.');
        store.setItem(key, JSON.stringify({ ...(s.restoreCurrent ? draftValue(s) : s.pendingDraft), baseUpdatedAt: null }));
        notify('Đã khôi phục thành bản nháp bài mới. Bài đã lưu vẫn được giữ.'); ctx.navigate({ new: '1' });
      } catch (error) { setEditorError(s, error.message || 'Không khôi phục được bản nháp. Bản gốc vẫn được giữ.'); }
    }
    function downloadDraft(s) {
      if (s.expectedRaw === null) return;
      const url = URL.createObjectURL(new Blob([s.expectedRaw], { type: 'application/json;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = 'ban-nhap-ly-thuyet.json'; document.body.append(a); a.click(); a.remove(); root.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    function deleteMaterial(id) {
      const subject = getSubject(), item = getMaterial(subject.id, id); if (!item || deleting) return;
      const snapshot = JSON.stringify(item), sid = subject.id;
      ctx.confirm('Xóa bài lý thuyết?', 'Bài “' + item.title + '” sẽ bị xóa khỏi thư viện. Câu hỏi của chương vẫn được giữ.', async () => {
        if (deleting) return;
        try {
          if (getSubject()?.id !== sid) throw Error('Môn học đã thay đổi. Hãy mở lại bài ở đúng môn trước khi xóa.');
          const source = library(), latest = getMaterial(sid, id, source);
          if (!latest || JSON.stringify(latest) !== snapshot) throw Error('Bài đã thay đổi hoặc bị xóa. Hãy mở lại bài mới nhất trước khi xóa.');
          deleting = true;
          await ctx.saveLibrary(M.remove(source, sid, id));
          notify('Đã xóa bài lý thuyết.'); readerError = '';
          if (getSubject()?.id === sid && route().mode === 'read' && route().id === id) ctx.navigate({});
        } catch (error) {
          readerError = error.message || 'Không xóa được bài. Vui lòng thử lại.';
          if (getSubject()?.id === sid && route().mode === 'read' && route().id === id) {
            const el = app?.querySelector('#material-reader-error'); if (el) { el.textContent = readerError; el.hidden = false; el.focus(); }
          } else notify(readerError);
        } finally {
          deleting = false;
          if (getSubject()?.id === sid && route().mode === 'read' && route().id === id) { const button = app?.querySelector('[data-material-action="delete"]'); if (button) button.disabled = false; }
        }
      }, 'Xóa bài lý thuyết');
    }
    function insertMarkdown(kind) {
      const s = editor, area = app?.querySelector('#material-content'); if (!s || s.busy || !area) return;
      const start = area.selectionStart, end = area.selectionEnd, selected = area.value.slice(start, end);
      const before = kind === 'heading' ? (start && area.value[start - 1] !== '\n' ? '\n' : '') + '## ' : kind === 'bold' ? '**' : '\n```\n';
      const after = kind === 'heading' ? '\n' : kind === 'bold' ? '**' : '\n```\n';
      const middle = selected || (kind === 'heading' ? 'Tiêu đề mục' : kind === 'bold' ? 'ý quan trọng' : 'Nội dung mã');
      if (area.value.length - (end - start) + before.length + middle.length + after.length > 100000) { setEditorError(s, 'Nội dung tối đa 100.000 ký tự.'); return; }
      area.setRangeText(before + middle + after, start, end, 'end'); area.focus(); area.setSelectionRange(start + before.length, start + before.length + middle.length);
      captureFields(area.form, s); scheduleDraft(s); updateCounts(s);
    }
    function updateCounts(s) {
      const el = app?.querySelector('#material-counts'); if (el) el.textContent = s.fields.content.length.toLocaleString('vi-VN') + ' / 100.000 ký tự · ' + minuteText(s.fields.content);
      if (s.preview) { const el = app?.querySelector('#material-preview .mt-prose'); if (el) el.innerHTML = M.renderContent(s.fields.content).html; }
    }
    function onClick(event) {
      const target = event.target.closest('[data-material-action]'); if (!target || !target.closest('.materials-page')) return;
      const key = target.dataset.materialAction;
      if (['read', 'edit', 'new', 'back'].includes(key)) { flushDraft(); readerError = ''; return; }
      event.preventDefault();
      try {
        if (key === 'toc') {
          const el = document.getElementById(target.dataset.target); if (el && app?.querySelector('#material-prose')?.contains(el)) { el.setAttribute('tabindex', '-1'); el.scrollIntoView({ block: 'start' }); el.focus({ preventScroll: true }); } return;
        }
        if (key === 'reset') { filters = { query: '', chapter: '', tag: '', sort: 'updated' }; page = 1; refresh('#material-filter input'); return; }
        if (key === 'page') { const next = Number(target.dataset.page); if (Number.isInteger(next) && next > 0) { page = next; refresh('#material-results'); } return; }
        if (key === 'delete') { deleteMaterial(target.dataset.id); return; }
        const s = editor; if (!s || !current(s)) return;
        if (s.busy && ['restore-draft', 'discard-draft'].includes(key)) return;
        if (key === 'cancel') { flushDraft(); notify(s.draftProblem ? 'Nội dung chưa lưu được vào bản nháp. Hãy sao chép nội dung trước khi rời trình soạn.' : 'Bản nháp được giữ trên trình duyệt này.'); if (s.dirty && s.draftProblem) { setEditorError(s, 'Chưa thể lưu bản nháp. Hãy lưu bài hoặc sao chép nội dung trước khi rời trang.'); return; } ctx.navigate({}); }
        if (key === 'preview') { s.preview = !s.preview; const el = app?.querySelector('#material-preview'); if (el) { el.hidden = !s.preview; if (s.preview) el.querySelector('.mt-prose').innerHTML = M.renderContent(s.fields.content).html; } target.textContent = s.preview ? 'Ẩn xem trước' : 'Xem trước'; target.setAttribute('aria-pressed', String(s.preview)); }
        if (key.startsWith('insert-')) insertMarkdown(key.slice(7));
        if (key === 'discard-draft') discardDraft(s);
        if (key === 'restore-draft') restoreAsNew(s);
        if (key === 'download-draft') downloadDraft(s);
      } catch (error) { if (editor && current(editor)) setEditorError(editor, error.message || 'Thao tác chưa hoàn tất. Nội dung vẫn được giữ.'); else notify(error.message || 'Thao tác chưa hoàn tất.'); }
    }
    function onSubmit(event) {
      if (event.target.id === 'material-filter') {
        event.preventDefault(); const form = new FormData(event.target);
        filters = { query: String(form.get('query') || '').trim(), chapter: String(form.get('chapter') || ''), tag: String(form.get('tag') || ''), sort: form.get('sort') === 'title' ? 'title' : 'updated' }; page = 1; refresh('#material-filter input');
      }
      if (event.target.id === 'material-editor') { event.preventDefault(); void saveEditor(event.target); }
    }
    function onInput(event) {
      const s = editor; if (event.target.form?.id !== 'material-editor' || !s || !current(s) || s.busy) return;
      captureFields(event.target.form, s); scheduleDraft(s); updateCounts(s);
    }
    function mount(target) {
      if (mounted) return; mounted = true; app = target;
      app.addEventListener('click', onClick); app.addEventListener('submit', onSubmit); app.addEventListener('input', onInput); app.addEventListener('change', onInput);
      root.addEventListener('hashchange', flushDraft); root.addEventListener('pagehide', flushDraft);
      root.addEventListener('beforeunload', event => {
        flushDraft();
        if ([editor, ...retainedEditors.values()].some(s => s?.dirty && (s.draftBlocked || s.draftProblem))) { event.preventDefault(); event.returnValue = ''; }
      });
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushDraft(); });
      root.addEventListener('storage', event => {
        if (!editor || event.key !== editor.key || event.newValue === editor.expectedRaw) return;
        const s = editor; s.expectedRaw = event.newValue; s.draftBlocked = true;
        try { s.pendingDraft = event.newValue === null ? null : parseDraft(event.newValue); } catch (_) { s.pendingDraft = null; }
        s.draftProblem = 'Bản nháp đã thay đổi ở cửa sổ khác. Nội dung trong biểu mẫu này vẫn được giữ và chưa ghi đè bản nháp đó.';
        s.draftStatus = 'Tạm dừng tự lưu bản nháp để giữ dữ liệu của cả hai cửa sổ.'; updateDraftUI(s);
      });
    }
    return { render, mount, flushDraft };
  }
  root.StudyMaterialsUI = { create };
})(globalThis);
