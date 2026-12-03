(function (root) {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const defaults = () => ({ query: '', subjectId: '', kind: 'all', chapter: '', page: 1 });
  const number = value => Number(value || 0).toLocaleString('vi-VN');
  const button = (action, label, attrs = '', primary = false) => '<button type="button" class="ls-button' + (primary ? ' ls-primary' : '') + '" data-library-search-action="' + action + '"' + (attrs ? ' ' + attrs : '') + '>' + escape(label) + '</button>';

  function create(ctx) {
    let app = null, mounted = false, lastHash = null, draft = defaults(), applied = defaults(), transientError = '', reader = null;
    const hash = () => String(root.location?.hash || '#library-search');
    const library = () => ctx.getLibrary();
    const subjects = lib => Array.isArray(lib?.subjects) ? lib.subjects : [];
    const findSubject = (lib, id) => subjects(lib).find(s => s.id === id);
    const core = () => {
      if (typeof root.StudyLibrarySearch?.search !== 'function') throw Error('Chưa tải được công cụ tìm kiếm. Hãy tải lại trang rồi thử lại.');
      return root.StudyLibrarySearch;
    };
    function readRoute() {
      const currentHash = hash(), mark = currentHash.indexOf('?'), params = new URLSearchParams(mark < 0 ? '' : currentHash.slice(mark + 1));
      const scope = defaults(); let error = '';
      for (const key of ['query', 'subjectId', 'kind', 'chapter', 'page']) {
        if (params.getAll(key).length > 1) error = 'Liên kết có bộ lọc bị lặp. Hãy chọn lại bộ lọc và bấm Tìm trong thư viện.';
        if (params.has(key)) scope[key] = params.get(key);
      }
      if (typeof scope.page === 'string') {
        if (!/^[1-9]\d*$/.test(scope.page) || !Number.isSafeInteger(Number(scope.page))) error = 'Số trang trong liên kết không hợp lệ. Hãy tìm lại để bắt đầu từ trang đầu.';
        else scope.page = Number(scope.page);
      }
      return { hash: currentHash, scope, error };
    }
    function formNow() { return app?.querySelector('[data-library-search-form]'); }
    function capture(form = formNow()) {
      if (!form) return;
      draft = { query: form.elements.query.value, subjectId: form.elements.subjectId.value, kind: form.elements.kind.value, chapter: form.elements.chapter.value, page: 1 };
    }
    function validate(scope) {
      if (typeof scope.query !== 'string' || scope.query.length > 300) throw Error('Từ khóa được nhập tối đa 300 ký tự. Hãy rút gọn rồi tìm lại.');
      if (/[\u0000-\u001f\u007f]/.test(scope.query)) throw Error('Từ khóa có ký tự điều khiển không hợp lệ. Hãy nhập lại từ khóa.');
      return core().search(library(), scope);
    }
    function heading() {
      const kicker = 'TÌM LẠI KIẾN THỨC', title = 'Tìm trong thư viện', sub = 'Tra cứu câu hỏi và bài lý thuyết trên mọi môn học. Gõ không dấu hoặc kết hợp nhiều từ khóa để thu hẹp kết quả.';
      return ctx.heading ? ctx.heading(escape(kicker), escape(title), escape(sub)) : '<div class="page-heading"><div><div class="eyebrow">' + kicker + '</div><h1 tabindex="-1">' + title + '</h1><p class="page-sub">' + sub + '</p></div></div>';
    }
    function option(value, label, selected) { return '<option value="' + escape(value) + '"' + (String(selected) === String(value) ? ' selected' : '') + '>' + escape(label) + '</option>'; }
    function chapterOptions(lib, scope) {
      const subject = findSubject(lib, scope.subjectId), chapters = Array.isArray(subject?.chapters) ? subject.chapters : [];
      const missing = scope.chapter !== '' && scope.chapter !== 'general' && !chapters.some(c => String(c.id) === String(scope.chapter));
      return option('', 'Tất cả chương', scope.chapter) + option('general', 'Lý thuyết chung', scope.chapter) + (missing ? option(scope.chapter, 'Chương không còn tồn tại — chọn lại', scope.chapter) : '') + chapters.map(c => option(c.id, c.title, scope.chapter)).join('');
    }
    function formView(lib, currentHash, error) {
      const missingSubject = draft.subjectId && !findSubject(lib, draft.subjectId), missingKind = !['all', 'question', 'material'].includes(draft.kind);
      return '<form id="library-search-form" class="ls-form" data-library-search-form data-library-search-route="' + escape(currentHash) + '" aria-describedby="library-search-help library-search-error">' +
        '<label class="ls-field ls-query" for="library-search-query">Từ khóa<input id="library-search-query" type="search" name="query" maxlength="300" value="' + escape(draft.query) + '" placeholder="Nội dung, chủ đề, nguồn hoặc thẻ…" autocomplete="off" aria-describedby="library-search-help library-search-error"' + (String(draft.query).length > 300 ? ' aria-invalid="true"' : '') + '></label>' +
        '<label class="ls-field" for="library-search-subject">Môn học<select id="library-search-subject" name="subjectId">' + option('', 'Tất cả môn học', draft.subjectId) + (missingSubject ? option(draft.subjectId, 'Môn không còn tồn tại — chọn lại', draft.subjectId) : '') + subjects(lib).map(s => option(s.id, s.name, draft.subjectId)).join('') + '</select></label>' +
        '<label class="ls-field" for="library-search-kind">Loại nội dung<select id="library-search-kind" name="kind">' + (missingKind ? option(draft.kind, 'Loại không hợp lệ — chọn lại', draft.kind) : '') + option('all', 'Tất cả nội dung', draft.kind) + option('question', 'Câu hỏi', draft.kind) + option('material', 'Bài lý thuyết', draft.kind) + '</select></label>' +
        '<label class="ls-field" for="library-search-chapter">Chương<select id="library-search-chapter" name="chapter" aria-describedby="library-search-chapter-help"' + (!draft.subjectId || missingSubject ? ' disabled' : '') + '>' + chapterOptions(lib, draft) + '</select></label>' +
        '<p id="library-search-chapter-help" class="ls-help ls-form-wide">' + (!draft.subjectId ? 'Chọn một môn học để lọc theo chương.' : missingSubject ? 'Môn trong liên kết không còn tồn tại. Hãy chọn lại môn học.' : 'Lý thuyết chung gồm các bài chưa gắn với chương nào.') + '</p>' +
        '<div class="ls-actions ls-form-wide"><button type="submit" class="ls-button ls-primary">Tìm trong thư viện</button>' + button('reset', 'Đặt lại bộ lọc') + '</div>' +
        '<p id="library-search-help" class="ls-help ls-form-wide">Bộ lọc được áp dụng khi bấm Tìm trong thư viện. Mỗi trang hiển thị tối đa 12 kết quả.</p>' +
        '<p id="library-search-draft" class="ls-help ls-form-wide" role="status"' + (isDirty() ? '' : ' hidden') + '>Bạn đang sửa bộ lọc. Bấm Tìm trong thư viện để cập nhật kết quả.</p>' +
        '<p id="library-search-error" class="ls-error ls-form-wide" role="alert" tabindex="-1"' + (error ? '' : ' hidden') + '>' + escape(error) + '</p></form>';
    }
    function isDirty() { return ['query', 'subjectId', 'kind', 'chapter'].some(key => String(draft[key]) !== String(applied[key])); }
    function chapterLabel(item) { return item.chapter === null ? 'Lý thuyết chung' : 'Chương ' + item.chapter + (item.chapterTitle ? ' · ' + item.chapterTitle : ''); }
    function resultView(item) {
      const attrs = 'data-library-search-id="' + escape(item.id) + '" data-library-search-subject-id="' + escape(item.subjectId) + '"';
      return '<article class="ls-result" data-library-search-result data-library-search-kind="' + escape(item.kind) + '" ' + attrs + '><div class="ls-labels"><span class="ls-kind">' + (item.kind === 'question' ? 'Câu hỏi' : 'Bài lý thuyết') + '</span><span>' + escape(item.subjectName) + '</span><span>' + escape(chapterLabel(item)) + '</span></div><h2>' + escape(item.title) + '</h2><p class="ls-excerpt">' + escape(item.excerpt || 'Mở nội dung để đọc đầy đủ.') + '</p><div class="ls-actions">' + button(item.kind === 'question' ? 'question' : 'material', item.kind === 'question' ? 'Xem câu hỏi' : 'Đọc bài lý thuyết', attrs) + '</div></article>';
    }
    function resultsView(result) {
      const first = result.total ? (result.page - 1) * result.pageSize + 1 : 0, last = Math.min(result.page * result.pageSize, result.total);
      return '<div class="ls-results-heading"><p id="library-search-status" class="ls-status" role="status" aria-live="polite" aria-atomic="true" tabindex="-1" data-total="' + result.total + '" data-question-count="' + result.counts.question + '" data-material-count="' + result.counts.material + '" data-page="' + result.page + '"><strong>' + number(result.total) + ' kết quả</strong>' + (result.total ? ' · Hiển thị ' + number(first) + '–' + number(last) : '') + '</p><p class="ls-help">Trong phạm vi tìm kiếm: ' + number(result.counts.question) + ' câu hỏi · ' + number(result.counts.material) + ' bài lý thuyết.</p></div>' +
        (result.items.length ? '<div class="ls-results">' + result.items.map(resultView).join('') + '</div>' : '<section class="ls-empty"><h2>Chưa có kết quả phù hợp</h2><p>Thử từ khóa ngắn hơn, kiểm tra lại cách viết hoặc chọn môn, chương và loại nội dung khác. Bạn có thể để trống từ khóa để xem toàn bộ nội dung trong phạm vi đã chọn.</p>' + button('reset', 'Đặt lại bộ lọc') + '</section>') +
        (result.pages > 1 ? '<nav class="ls-pagination" aria-label="Phân trang kết quả tìm kiếm">' + button('page', '← Trang trước', 'data-library-search-page="' + (result.page - 1) + '"' + (result.page <= 1 ? ' disabled' : '')) + '<span>Trang ' + number(result.page) + ' / ' + number(result.pages) + '</span>' + button('page', 'Trang sau →', 'data-library-search-page="' + (result.page + 1) + '"' + (result.page >= result.pages ? ' disabled' : '')) + '</nav>' : '');
    }
    function render() {
      let current, result = null, error = '', lib = { subjects: [] };
      try {
        current = readRoute();
        if (lastHash !== current.hash) { draft = { ...current.scope }; transientError = ''; lastHash = current.hash; }
        else if (formNow()?.dataset.librarySearchRoute === current.hash) capture();
        applied = { ...current.scope }; lib = library();
        if (current.error) throw Error(current.error);
        result = validate(applied);
      } catch (problem) { error = problem?.message || 'Chưa thể tìm kiếm. Hãy kiểm tra bộ lọc rồi thử lại.'; }
      error = transientError || error;
      return '<section id="library-search" class="library-search-page" data-library-search-root>' + heading() + formView(lib, current?.hash || hash(), error) + (result ? resultsView(result) : '<p class="ls-help">Kết quả chưa được hiển thị. Sửa bộ lọc bên trên rồi bấm Tìm trong thư viện; phạm vi trong liên kết vẫn được giữ để bạn kiểm tra.</p>') + '</section>';
    }
    function showError(problem) {
      transientError = problem?.message || String(problem || 'Chưa thể hoàn thành thao tác. Hãy thử lại.');
      const node = app?.querySelector('#library-search-error');
      if (node) { node.textContent = transientError; node.hidden = false; node.focus({ preventScroll: true }); }
      else ctx.toast?.(transientError);
    }
    function navigate(scope) {
      const params = {};
      if (scope.query) params.query = scope.query;
      if (scope.subjectId) params.subjectId = scope.subjectId;
      if (scope.kind !== 'all') params.kind = scope.kind;
      if (scope.chapter) params.chapter = scope.chapter;
      if (scope.page > 1) params.page = String(scope.page);
      transientError = ''; lastHash = null;
      ctx.navigate(params);
    }
    function liveQuestion(subjectId, id) {
      const lib = library(), subject = findSubject(lib, subjectId), question = (lib.questions || []).find(q => q.subjectId === subjectId && q.id === id);
      if (!subject || !question) throw Error('Câu hỏi hoặc môn học này đã được xóa. Hãy tìm lại để xem kết quả mới nhất.');
      const chapter = (subject.chapters || []).find(c => c.id === question.chapter);
      if (!chapter || !Array.isArray(question.options) || question.options.length !== 4 || !question.options.every(o => typeof o === 'string') || typeof question.question !== 'string' || !Number.isInteger(question.answer) || question.answer < 0 || question.answer > 3) throw Error('Câu hỏi đã thay đổi hoặc không còn hợp lệ. Hãy tìm lại để kiểm tra nội dung mới nhất.');
      return { question, subject, chapter };
    }
    function bookmarked(s) {
      const ids = ctx.getBookmarks(s.subjectId);
      if (!Array.isArray(ids)) throw Error('Chưa đọc được sổ câu cần nhớ. Hãy thử lại.');
      return ids.includes(s.id);
    }
    function readerError(s, problem) {
      if (reader !== s || !s.node.isConnected) return;
      const node = s.node.querySelector('[data-library-search-reader-error]');
      node.textContent = problem?.message || 'Chưa hoàn thành thao tác. Hãy thử lại.'; node.hidden = false;
      s.node.querySelector('[data-library-search-reader-status]').textContent = '';
    }
    function paintBookmark(s) {
      if (reader !== s || !s.node.isConnected) return;
      const node = s.node.querySelector('[data-library-search-action="bookmark"]');
      try {
        const saved = bookmarked(s);
        node.setAttribute('aria-pressed', String(saved));
        node.textContent = s.busy ? 'Đang lưu…' : saved ? 'Bỏ lưu câu hỏi' : 'Lưu câu hỏi';
      } catch (problem) { node.setAttribute('aria-pressed', 'false'); node.textContent = 'Lưu câu hỏi'; readerError(s, problem); }
      node.disabled = s.busy; node.setAttribute('aria-busy', String(s.busy));
    }
    function closeReader(restoreFocus = true) {
      if (!reader) return;
      const s = reader; s.restoreFocus = restoreFocus;
      if (s.node.open) s.node.close(); else cleanupReader(s);
    }
    function cleanupReader(s) {
      if (reader === s) reader = null;
      s.node.remove();
      if (!s.restoreFocus || s.route !== hash()) return;
      const target = s.returnFocus?.isConnected ? s.returnFocus : Array.from(app?.querySelectorAll('[data-library-search-action="question"]') || []).find(node => node.dataset.librarySearchId === s.id && node.dataset.librarySearchSubjectId === s.subjectId) || app?.querySelector('#library-search-query, #library-search-status, main h1');
      target?.focus({ preventScroll: true });
    }
    async function toggleBookmark(s) {
      if (s.busy) return;
      let before;
      try { liveQuestion(s.subjectId, s.id); before = bookmarked(s); }
      catch (problem) { readerError(s, problem); return; }
      s.busy = true; paintBookmark(s);
      s.node.querySelector('[data-library-search-reader-error]').hidden = true;
      try {
        await ctx.toggleBookmark(s.subjectId, s.id);
        const after = bookmarked(s);
        if (after === before) throw Error('Chưa xác nhận được thay đổi trong sổ câu cần nhớ. Hãy thử lại.');
        liveQuestion(s.subjectId, s.id);
        if (reader === s) s.node.querySelector('[data-library-search-reader-status]').textContent = after ? 'Đã lưu câu hỏi vào sổ câu cần nhớ.' : 'Đã bỏ lưu câu hỏi.';
      } catch (problem) { readerError(s, problem); }
      finally { s.busy = false; paintBookmark(s); }
    }
    function openQuestion(subjectId, id, returnFocus) {
      if (Array.from(root.document.querySelectorAll('dialog[open]')).some(node => node !== reader?.node)) throw Error('Hãy đóng cửa sổ đang mở trước khi xem câu hỏi.');
      const { question: q, subject, chapter } = liveQuestion(subjectId, id);
      const practiceReady = typeof ctx.canPractice !== 'function' || ctx.canPractice();
      const practiceHelp = practiceReady ? '' : (ctx.practiceUnavailable?.() || 'Tiến độ học tập chưa sẵn sàng.') + ' Khôi phục tiến độ trong Sao lưu & khôi phục rồi thử lại.';
      closeReader(false);
      const node = root.document.createElement('dialog');
      node.id = 'library-search-dialog'; node.className = 'library-search-dialog';
      node.setAttribute('data-library-search-reader', ''); node.setAttribute('aria-labelledby', 'library-search-dialog-title'); node.setAttribute('aria-describedby', 'library-search-dialog-scope');
      const s = { node, subjectId, id, returnFocus, route: hash(), restoreFocus: true, busy: false };
      node.innerHTML = '<div class="ls-reader-heading"><div><p class="ls-reader-kicker">ĐỌC & TỰ KIỂM TRA</p><h2 id="library-search-dialog-title">Câu hỏi</h2></div>' + button('close', 'Đóng', 'autofocus') + '</div><div class="ls-reader-body"><p id="library-search-dialog-scope" class="ls-reader-scope">' + escape(subject.name) + ' · ' + escape(chapterLabel({ chapter: q.chapter, chapterTitle: chapter.title })) + '</p><h3 class="ls-reader-prompt">' + escape(q.question) + '</h3><ol class="ls-reader-options" type="A">' + q.options.map(o => '<li>' + escape(o) + '</li>').join('') + '</ol><details class="ls-answer" data-library-search-answer><summary data-library-search-reveal>Xem đáp án, giải thích & nguồn</summary><div><p><strong>Đáp án ' + 'ABCD'[q.answer] + ' · ' + escape(q.options[q.answer]) + '</strong></p><h4>Giải thích</h4><p>' + escape(q.explanation || 'Chưa có giải thích cho câu hỏi này.') + '</p><h4>Nguồn tham chiếu</h4><p>' + escape(q.source || 'Chưa có nguồn tham chiếu.') + '</p></div></details><div class="ls-reader-actions">' + button('bookmark', 'Lưu câu hỏi', 'aria-pressed="false"') + button('explore', 'Tra cứu chương') + button('practice', 'Luyện chương này', practiceReady ? '' : 'disabled aria-describedby="library-search-practice-help"', true) + '</div>' + (practiceHelp ? '<p id="library-search-practice-help" class="ls-reader-scope">' + escape(practiceHelp) + '</p>' : '') + '<p class="ls-error" role="alert" data-library-search-reader-error hidden></p><p class="ls-reader-status" role="status" aria-live="polite" data-library-search-reader-status></p></div>';
      reader = s; root.document.body.appendChild(node);
      node.addEventListener('close', () => cleanupReader(s), { once: true });
      let backdropStart = false;
      const outside = event => { const r = node.getBoundingClientRect(); return event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom; };
      node.addEventListener('pointerdown', event => { backdropStart = event.target === node && outside(event); });
      node.addEventListener('click', event => {
        if (event.target === node && backdropStart && outside(event)) { closeReader(); return; }
        backdropStart = false;
        const target = event.target.closest?.('[data-library-search-action]');
        if (!target || target.disabled || reader !== s) return;
        const action = target.dataset.librarySearchAction;
        if (action === 'close') { closeReader(); return; }
        if (action === 'bookmark') { void toggleBookmark(s); return; }
        if (action === 'explore' || action === 'practice') {
          try {
            const current = liveQuestion(s.subjectId, s.id);
            if (action === 'practice' && typeof ctx.canPractice === 'function' && !ctx.canPractice()) throw Error(ctx.practiceUnavailable?.() || 'Chưa thể luyện tập. Khôi phục tiến độ trong Sao lưu & khôi phục rồi thử lại.');
            closeReader(false);
            const result = action === 'explore' ? ctx.exploreChapter(s.subjectId, current.question.chapter) : ctx.practiceChapter(s.subjectId, current.question.chapter);
            if (result?.catch) result.catch(showError);
          } catch (problem) { if (reader === s) readerError(s, problem); else showError(problem); }
        }
      });
      try {
        if (typeof node.showModal !== 'function') throw Error('Trình duyệt chưa hỗ trợ cửa sổ đọc câu hỏi. Hãy mở bằng trình duyệt mới hơn.');
        node.showModal(); paintBookmark(s);
      } catch (problem) { s.restoreFocus = false; cleanupReader(s); throw problem; }
    }
    function markDirty() { const node = app?.querySelector('#library-search-draft'); if (node) node.hidden = !isDirty(); }
    function mount(target) {
      if (mounted || !target?.addEventListener) return;
      mounted = true; app = target;
      app.addEventListener('input', event => { if (event.target.name !== 'subjectId' && event.target.closest?.('[data-library-search-form]')) { capture(); markDirty(); } });
      app.addEventListener('change', event => {
        const form = event.target.closest?.('[data-library-search-form]'); if (!form) return;
        const oldSubject = draft.subjectId; capture(form);
        if (event.target.name === 'subjectId' && oldSubject !== draft.subjectId) {
          draft.chapter = '';
          try {
            const lib = library(); form.elements.chapter.innerHTML = chapterOptions(lib, draft); form.elements.chapter.disabled = !draft.subjectId || !findSubject(lib, draft.subjectId);
            app.querySelector('#library-search-chapter-help').textContent = draft.subjectId ? 'Lý thuyết chung gồm các bài chưa gắn với chương nào.' : 'Chọn một môn học để lọc theo chương.';
          } catch (problem) { showError(problem); }
        }
        markDirty();
      });
      app.addEventListener('submit', event => {
        if (!event.target.matches?.('[data-library-search-form]')) return;
        event.preventDefault(); capture(event.target);
        try { const result = validate({ ...draft, page: 1 }); navigate({ ...draft, query: result.query, page: 1 }); }
        catch (problem) { showError(problem); }
      });
      app.addEventListener('click', event => {
        const target = event.target.closest?.('[data-library-search-action]');
        if (!target || !app.contains(target) || !target.closest('[data-library-search-root]') || target.disabled) return;
        event.preventDefault();
        try {
          const action = target.dataset.librarySearchAction;
          if (action === 'reset') { draft = defaults(); navigate(draft); }
          else if (action === 'page') navigate({ ...applied, page: Number(target.dataset.librarySearchPage) });
          else if (action === 'question') openQuestion(target.dataset.librarySearchSubjectId, target.dataset.librarySearchId, target);
          else if (action === 'material') {
            const subjectId = target.dataset.librarySearchSubjectId, id = target.dataset.librarySearchId, lib = library();
            if (!findSubject(lib, subjectId) || !(lib.materials || []).some(m => m.subjectId === subjectId && m.id === id)) throw Error('Bài lý thuyết hoặc môn học này đã được xóa. Hãy tìm lại để xem kết quả mới nhất.');
            const result = ctx.openMaterial(subjectId, id); if (result?.catch) result.catch(showError);
          }
        } catch (problem) { showError(problem); }
      });
      root.addEventListener?.('hashchange', () => { closeReader(false); if (lastHash !== hash()) lastHash = null; });
    }
    return { render, mount, openQuestion, close: () => closeReader(false) };
  }
  const api = { create };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyLibrarySearchUI = api;
})(globalThis);
