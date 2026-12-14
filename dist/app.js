(async () => {
  'use strict';
  // A slow or offline font host must not delay the first usable screen.
  window.addEventListener('load', () => { document.getElementById('study-font').rel = 'stylesheet'; }, { once: true });
  const E = globalThis.QuizEngine;
  const Learning = globalThis.StudyLearningState, Today = globalThis.StudyTodaySession;
  const seedBank = [...(globalThis.QUESTION_PART_12 || []), ...(globalThis.QUESTION_PART_3 || []), ...(globalThis.QUESTION_PART_45 || [])];
  const week7Bank = globalThis.QUESTION_PART_7 || [];
  const L = globalThis.StudyLibrary;
  const LIBRARY_KEY = 'tram-on-tap-library-v2';
  const W07_APPLIED_KEY = 'tram-on-tap-w07-applied';
  let library = L.createDefault(seedBank, E.CHAPTERS), localMode = false, localRevision = null, browserLibraryRaw = null;
  L.mergeBugReportWeek7(library, week7Bank);
  let bank = [], lookup = new Map(), bankSubjectId = null;
  const app = document.getElementById('app');
  const mobileUI = globalThis.StudyMobile.create({ root: app });
  mobileUI.mount();
  const dialog = document.getElementById('confirm-dialog');
  const KEY = 'tram-on-tap-v1';
  let bookmarkStorage; try { bookmarkStorage = localStorage; } catch {} 
  let bookmarks = globalThis.StudyBookmarks.createStore({ storage: bookmarkStorage });
  let goals = globalThis.StudyGoals.createStore(bookmarkStorage);
  let toolkitStore = globalThis.StudyToolkit.createStore({ storage: bookmarkStorage });
  let toolkitUI, materialsUI, transferUI, questionBatchUI, librarySearchUI, libraryHealthUI;
  let routeTool = '';
  const studyAreas = {
    chapters: { keys: ['random','flash','recall'], title: 'Chọn cách ghi nhớ', copy: 'Luyện theo chương ở trên, hoặc tự kiểm tra, lật thẻ và viết lại ý chính ngay tại đây.' },
    exams: { keys: ['custom','print'], title: 'Tạo bài theo nhu cầu', copy: 'Chọn nhóm câu hỏi để tạo đề riêng hoặc chuẩn bị một phiếu ôn tập mang theo.' },
    notebook: { keys: ['notes','collections'], title: '', copy: '' },
    focus: { keys: ['focus','pomodoro'], title: '', copy: '' },
    progress: { keys: ['streak','activity','goal','trend','topics','levels'], title: 'Hiểu nhịp học của bạn', copy: 'Xem mục tiêu tuần, hoạt động và những nhóm kiến thức cần ôn tiếp.' },
    history: { keys: ['compare','csv'], title: 'Nhìn lại kết quả', copy: 'Đối chiếu hai lượt đã hoàn thành hoặc tải kết quả của môn đang chọn.' },
    review: { keys: ['calendar'], title: 'Mang lịch ôn theo bạn', copy: 'Xuất lịch đến hạn và ngày kiểm tra sang ứng dụng lịch của bạn.' },
    settings: { keys: ['preferences'], title: '', copy: '' },
    'manage-data': { keys: ['backup'], title: 'Ghi chú, bộ sưu tập & tùy chọn', copy: 'Sao lưu thêm dữ liệu cá nhân này cùng thư viện và tiến độ ở trên để chuyển đầy đủ sang nơi khác.' }
  };
  const navs = [['home', 'grid', 'Trạm của bạn'], ['today', 'bolt', 'Hôm nay'], ['roadmap', 'leaf', 'Lộ trình ôn tập'], ['chapters', 'book', 'Luyện tập & ghi nhớ'], ['exams', 'file', 'Kho đề thi thử'], ['review', 'clock', 'Lịch ôn tập'], ['focus', 'clock', 'Tập trung']];
  const personal = [['library-search','search','Tìm trong thư viện'],['materials','book','Lý thuyết'],['notebook','leaf','Sổ tay & bộ sưu tập'],['explorer','book','Tra cứu câu hỏi'],['bookmarks','flag','Sổ câu cần nhớ'],['progress','grid','Tiến độ ôn tập'],['history','history','Lịch sử làm bài'],['readiness','clock','Kế hoạch trước ngày thi'],['sources','leaf','Phạm vi ôn tập']];
  const management = [['manage-subjects','book','Môn học & chương'],['manage-questions','grid','Ngân hàng câu hỏi'],['library-health','check','Kiểm tra thư viện'],['manage-exams','file','Quản lý đề thi'],['manage-files','file','Tệp tài liệu'],['manage-data','history','Sao lưu & khôi phục'],['settings','grid','Cài đặt']];
  const navigation = [...navs, ...personal, ...management].map(([id, , label]) => [id, label]);
  const appRoutePaths = new Set([...navigation.map(([id]) => id), 'toolkit', 'exam', 'result']);
  let lastRoutedHash = location.hash;
  const toolRoute = key => Object.keys(studyAreas).find(id => studyAreas[id].keys.includes(key)) || 'home';
  const toolHref = key => '#'+toolRoute(key)+'?tool='+encodeURIComponent(key);
  function readRoute() {
    const [path, query = ''] = location.hash.slice(1).split('?');
    route = path || 'home';
    const params = new URLSearchParams(query), key = params.get('tool') || '';
    routeTool = /^[a-z]+$/.test(key) ? key : '';
    if (route === 'materials' && params.has('material') && !params.has('new') && !params.has('edit')) {
      const item = (library.materials || []).find(material => material.id === params.get('material'));
      if (item && item.subjectId !== state.subjectId) selectSubject(item.subjectId);
    }
  }
  function routeScrollBehavior() {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  }
  function focusRoute() {
    if (route === 'library-search') { document.querySelector('main input[name="query"]')?.focus({ preventScroll: true }); window.scrollTo({ top: 0, behavior: routeScrollBehavior() }); return; }
    if (routeTool && toolkitUI.focusTool(routeTool)) return;
    if (route === 'roadmap') {
      const chapter = new URLSearchParams(location.hash.split('?')[1] || '').get('chapter');
      const item = /^[1-9]\d*$/.test(chapter || '') ? document.getElementById('roadmap-chapter-' + chapter) : null;
      if (item) { item.tabIndex = -1; item.focus({ preventScroll: true }); item.scrollIntoView({ block: 'start', behavior: routeScrollBehavior() }); return; }
    }
    document.querySelector('main h1')?.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: routeScrollBehavior() });
  }
  function navigateTool(key) {
    const hash = toolHref(key);
    if (location.hash === hash) { render(); toolkitUI.focusTool(key); }
    else location.hash = hash;
  }
  function contextTools(id) {
    const area = studyAreas[id];
    if (!area) return '';
    return (area.title ? `<section class="study-context-intro"><div><p class="eyebrow">PHỐI HỢP CÁCH HỌC</p><h2>${area.title}</h2><p>${area.copy}</p></div></section>` : '') + toolkitUI.render({keys:area.keys, embedded:true, context:id});
  }
  function focusDock() {
    const timers = ['focus','pomodoro'].map(kind => [kind,toolkitStore.getTimer(kind)]);
    return `<aside class="study-focus-dock" aria-label="Phiên tập trung" ${timers.some(([,timer]) => timer.running) && route !== 'focus' ? '' : 'hidden'}>${timers.map(([kind,timer]) => `<div data-dock-kind="${kind}" ${timer.running ? '' : 'hidden'}><a href="${toolHref(kind)}"><span data-focus-dock-label="${kind}">${kind === 'focus' ? 'Tập trung' : timer.phase === 'break' ? 'Nghỉ Pomodoro' : 'Pomodoro'}</span><strong data-focus-dock-clock="${kind}">${timeText(Math.ceil(timer.remainingMs/1000))}</strong></a><button type="button" class="btn secondary" data-tk="timer-pause" data-kind="${kind}" aria-label="Tạm dừng ${kind === 'focus' ? 'hẹn giờ tập trung' : 'Pomodoro'}">Tạm dừng</button></div>`).join('')}</aside>`;
  }
  function studyStart() {
    return `<section class="study-start-panel" aria-labelledby="study-start-title"><div class="section-heading"><div><h2 id="study-start-title">Không gian học theo cách của bạn</h2><p>Tạo thư viện riêng cho bất kỳ môn nào. Nội dung mẫu chỉ để bạn thử cách học.</p></div><a class="btn secondary" href="#library-search">${icon('search')} Tìm trong thư viện</a></div><div class="study-start-grid"><a class="study-start-card" href="#manage-subjects">${icon('book')}<strong>Thêm môn của bạn</strong><span>Tạo môn, chia chương rồi thêm câu hỏi và lời giải.</span></a><a class="study-start-card" href="#manage-data">${icon('file')}<strong>Nhập thư viện có sẵn</strong><span>Khôi phục môn và câu hỏi từ tệp JSON của Trạm ôn tập.</span></a><a class="study-start-card" href="#materials">${icon('leaf')}<strong>Viết lý thuyết của bạn</strong><span>Soạn bài, chia theo chương và đọc lại trước khi luyện câu hỏi.</span></a></div></section>`;
  }
  let editingGoal = false;
  let explorerQuery = '', explorerChapter = '', explorerPage = 1, explorerStatus = 'all', explorerSavedOnly = false;
  let reviewScheduleDay = new Date().toDateString();
  let progressBlocked = false, progressFailure = '', migrationPending = false, completionFailure = false;
  const icons = { search: 'M21 21l-5-5 M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0', grid: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z', book: 'M3 4h6a4 4 0 0 1 3 1 4 4 0 0 1 3-1h6v16h-6a4 4 0 0 0-3 1 4 4 0 0 0-3-1H3z M12 5v16', file: 'M14 2H5v20h14V7z M14 2v6h5 M8 12h8 M8 16h6', clock: 'M12 8v5l3 2 M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0', arrow: 'M4 12h16 M14 6l6 6-6 6', check: 'M5 12l4 4L19 6', flag: 'M5 22V3 M5 3c5-4 9 4 14 0v10c-5 4-9-4-14 0', history: 'M3 3v6h6 M3 9a9 9 0 1 1 0 6 M12 7v6l4 2', leaf: 'M20 3c-13-2-18 7-13 12 5 5 14 0 13-12z M4 21L15 9', close: 'M6 6l12 12 M6 18L18 6', bolt: 'M13 2L4 14h7l-1 8 10-13h-7z' };
  const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name] || icons.book}"/></svg>`;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const btn = (action, text, cls = 'primary', attrs = '') => `<button class="btn ${cls}" data-action="${action}" ${attrs}>${text}</button>`;
  let state = { active: null, history: [], reviewId: null, subjectId: 'software-testing' }, route = 'home', review = null, reviewFilter = 'all', historyAll = false, confirmAction = null, storageWarning = false;
  try {
    const savedLibrary = localStorage.getItem(LIBRARY_KEY);
    browserLibraryRaw = savedLibrary;
    if (savedLibrary) {
      const parsed = JSON.parse(savedLibrary);
      L.validate(parsed);
      library = parsed;
      if (!localStorage.getItem(W07_APPLIED_KEY) && L.mergeBugReportWeek7(library, week7Bank)) {
        const migratedRaw = JSON.stringify(library);
        localStorage.setItem(LIBRARY_KEY, migratedRaw);
        browserLibraryRaw = migratedRaw;
      }
      localStorage.setItem(W07_APPLIED_KEY, '1');
    }
  } catch { storageWarning = true; }
  if (location.protocol !== 'file:') {
    try {
      const response = await fetch('/api/library', { cache: 'no-store', signal: AbortSignal.timeout(3000) });
      if (response.headers.get('X-Tram-Local') === '1') {
        localMode = true;
        if (!response.ok) throw new Error('Không đọc được dữ liệu trên máy. Hãy kiểm tra tệp data/library.json hoặc khôi phục bản sao lưu.');
        const payload = await response.json();
        localRevision = payload.revision;
        if (payload.library) {
          L.validate(payload.library);
          library = payload.library;
          if (!localStorage.getItem(W07_APPLIED_KEY) && L.mergeBugReportWeek7(library, week7Bank)) {
            const updated = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library, expectedRevision: localRevision }) });
            if (updated.ok) localRevision = (await updated.json()).revision;
          }
          try { localStorage.setItem(W07_APPLIED_KEY, '1'); } catch {}
        }
        else { const initialized = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library, expectedRevision: localRevision }) }); if (!initialized.ok) throw new Error('Không khởi tạo được thư viện trên máy.'); localRevision = (await initialized.json()).revision; }
      }
    } catch (error) {
      if (localMode) { app.innerHTML = `<main class="fatal"><h1>Chưa mở được thư viện</h1><p>${esc(error.message)}</p><p>Dữ liệu hiện có được giữ nguyên. Hãy kiểm tra cửa sổ máy chủ rồi tải lại trang.</p></main>`; return; }
    }
  }
  try {
    const raw = localStorage.getItem(KEY), saved = raw === null ? null : JSON.parse(raw);
    let migrationHistory = [];
    if (raw !== null) {
      if (!saved || typeof saved !== 'object' || Array.isArray(saved) || !Array.isArray(saved.history)) throw new Error('Dữ liệu tiến độ không đọc được.');
      migrationHistory = saved.history.map(a => E.upgradeAttempt(a, seedBank)).filter(a => a && a.status === 'done');
      state = { ...state, ...saved, active: E.upgradeAttempt(saved.active, seedBank), history: migrationHistory.slice(0, 50), reviewId: typeof saved.reviewId === 'string' ? saved.reviewId : null, subjectId: library.subjects.some(s => s.id === saved.subjectId) ? saved.subjectId : library.subjects[0].id };
      if (saved.active && !state.active) throw new Error('Bài đang làm không đọc được.');
    }
    if (Object.hasOwn(state, 'learning')) state.learning = Learning.validate(state.learning);
    else { state.learning = Learning.migrate(migrationHistory, seedBank); migrationPending = raw !== null; }
  } catch (error) {
    storageWarning = true; progressBlocked = true;
    progressFailure = 'Không đọc được tiến độ đã lưu. Dữ liệu cũ được giữ nguyên; hãy khôi phục bản sao tiến độ hợp lệ trước khi lưu tiếp.';
    state.learning = Learning.empty();
  }
  if (!state.learning) state.learning = Learning.empty();
  const savedSettings = state.todaySettings;
  state.todaySettings = {};
  if (savedSettings && typeof savedSettings === 'object' && !Array.isArray(savedSettings)) for (const [id, settings] of Object.entries(savedSettings)) {
    if (['__proto__', 'prototype', 'constructor'].includes(id)) continue;
    try { state.todaySettings[id] = Today.validateSettings(settings); } catch { storageWarning = true; }
  }
  function subject() { return library.subjects.find(s => s.id === state.subjectId) || library.subjects[0]; }
  function subjectExams() { return library.exams.filter(e => e.subjectId === subject().id); }
  function subjectHistory() { return state.history.filter(a => a.subjectId === subject().id); }
  function resetExplorerFilters() { explorerQuery = ''; explorerChapter = ''; explorerPage = 1; explorerStatus = 'all'; explorerSavedOnly = false; }
  function syncBank() {
    const nextId = subject().id;
    if (bankSubjectId !== null && bankSubjectId !== nextId) resetExplorerFilters();
    bankSubjectId = nextId; state.subjectId = nextId;
    bank = library.questions.filter(q => q.subjectId === nextId); lookup = new Map(bank.map(q => [q.id, q]));
  }
  syncBank();
  function toast(message) { const el = document.getElementById('toast'); el.textContent = message; el.classList.add('visible'); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('visible'), 4500); }
  function save() {
    if (progressBlocked) { toast(progressFailure); return false; }
    try { localStorage.setItem(KEY, JSON.stringify(state)); migrationPending = false; return true; }
    catch { toast('Trình duyệt không lưu được tiến độ. Dữ liệu cũ được giữ nguyên. Hãy giữ trang mở và thử lưu lại.'); storageWarning = true; return false; }
  }
  if (migrationPending) save();
  async function saveLibrary(next) {
    L.validate(next);
    if (localMode) { const response = await fetch('/api/library', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ library: next, expectedRevision: localRevision }) }); if (!response.ok) { let message = 'Không lưu được dữ liệu. Máy chủ có thể đã dừng.'; try { message = (await response.json()).error || message; } catch {} throw new Error(message); } localRevision = (await response.json()).revision; }
    else {
      let currentRaw;
      try { currentRaw = localStorage.getItem(LIBRARY_KEY); }
      catch { throw new Error('Không truy cập được bộ nhớ thư viện. Nội dung đang soạn vẫn được giữ trên màn hình.'); }
      if (currentRaw !== browserLibraryRaw) throw new Error('Thư viện đã thay đổi ở cửa sổ khác. Hãy giữ bản nháp rồi tải lại trang trước khi lưu.');
      const nextRaw = JSON.stringify(next);
      try { localStorage.setItem(LIBRARY_KEY, nextRaw); } catch { throw new Error('Bộ nhớ trình duyệt đã đầy hoặc bị chặn. Hãy xuất bản sao lưu trước khi tiếp tục.'); }
      browserLibraryRaw = nextRaw;
    }
    library = L.clone(next); syncBank(); save();
  }
  function selectSubject(id) { if (!library.subjects.some(s => s.id === id)) return; state.subjectId = id; syncBank(); save(); }
  function exportProgress() { if (progressBlocked) throw new Error(progressFailure); return globalThis.StudyProgressBackup.create({ history: state.history, learning: state.learning, goals: goals.exportData(), bookmarks: bookmarks.exportData() }, seedBank); }
  function validateProgress(payload) { return globalThis.StudyProgressBackup.validate(payload, seedBank); }
  function restoreProgress(payload) {
    const next = globalThis.StudyProgressBackup.restore(payload, { storage: bookmarkStorage, state, legacyBank: seedBank });
    state = next;
    progressBlocked = false; progressFailure = ''; completionFailure = false;
    bookmarks = globalThis.StudyBookmarks.createStore({ storage: bookmarkStorage });
    goals = globalThis.StudyGoals.createStore(bookmarkStorage);
    review = null; reviewFilter = 'all'; editingGoal = false;
  }
  function confirm(title, copy, action, label) { document.getElementById('dialog-title').textContent = title; document.getElementById('dialog-copy').textContent = copy; dialog.querySelector('[value="submit"]').textContent = label; confirmAction = action; dialog.returnValue = ''; dialog.showModal(); }
  dialog.addEventListener('close', () => { const action = confirmAction; confirmAction = null; if (dialog.returnValue === 'submit' && action) action(); });
  function summary() {
    const grades = subjectHistory().map(a => E.grade(a, bank));
    return { count: grades.length, best: grades.length ? Math.max(...grades.map(g => g.score)).toFixed(1) : '—', average: grades.length ? (grades.reduce((s, g) => s + g.score, 0) / grades.length).toFixed(1) : '—' };
  }
  function learningContext(course = subject()) { return { bank: library.questions, history: state.history, learning: state.learning, subject: course }; }
  function practicePool(kind, course = subject()) { return globalThis.StudyLearningView.selectQuestions(learningContext(course), kind); }
  function shell(content, selected = route) {
    if (selected !== 'library-search') librarySearchUI?.close();
    const nav = (items, className = 'nav-item') => items.map(([id,i,label]) => `<a href="#${id}" class="${className} ${selected === id ? 'active' : ''}" ${selected === id ? 'aria-current="page"' : ''}>${icon(i)}<span>${label}</span>${id === 'exams' ? `<span class="nav-count">${subjectExams().length}</span>` : ''}</a>`).join('');
    const storageLabel = localMode ? 'Dữ liệu lưu trên máy chủ local' : 'Dữ liệu lưu trong trình duyệt';
    const mobileHeader = `<header class="mobile-header"><a href="#home" class="mobile-brand" aria-label="Trạm ôn tập · Trang chủ"><span class="brand-mark">${icon('check')}</span><span>trạm ôn tập<span class="brand-sub">HỌC CHẮC, THI TỰ TIN.</span></span></a><button type="button" class="mobile-menu-toggle" data-mobile-action="open" data-mobile-entry="header" aria-controls="mobile-menu" aria-expanded="false">${icon('grid')}<span>Menu</span></button></header>`;
    const quickRoutes = [['home','grid','Trạm'],['today','bolt','Hôm nay'],['roadmap','leaf','Lộ trình'],['materials','book','Lý thuyết']];
    const mobileTabs = `<nav class="mobile-tabs" aria-label="Điều hướng nhanh" ${route === 'exam' ? 'hidden' : ''}>${quickRoutes.map(([id,i,label]) => `<a class="mobile-tab ${selected === id ? 'active' : ''}" href="#${id}" ${selected === id ? 'aria-current="page"' : ''}>${icon(i)}<span>${label}</span></a>`).join('')}<button type="button" class="mobile-tab" data-mobile-action="open" data-mobile-entry="tabs" aria-controls="mobile-menu" aria-expanded="false">${icon('grid')}<span>Menu</span></button></nav>`;
    const mobileMenu = `<dialog id="mobile-menu" class="mobile-menu" aria-labelledby="mobile-menu-title"><div class="mobile-menu-panel"><header class="mobile-menu-heading"><div><p class="eyebrow">KHÔNG GIAN CỦA BẠN</p><h2 id="mobile-menu-title">Menu Trạm ôn tập</h2></div><button type="button" class="mobile-menu-close" data-mobile-action="close">Đóng</button></header><div class="mobile-menu-body">${[['Học tập',navs],['Thư viện & hành trình',personal],['Quản lý của bạn',management]].map(([label,items]) => `<section class="mobile-menu-group"><h3>${label}</h3><nav aria-label="${label}">${nav(items,'mobile-menu-link')}</nav></section>`).join('')}<p class="mobile-menu-status"><span class="status-dot"></span>${storageLabel}</p></div></div></dialog>`;
    if (route === selected) content += contextTools(selected);
    mobileUI.beforeRender();
    app.dataset.mobileExam = String(route === 'exam');
    app.innerHTML = `${mobileHeader}<aside class="sidebar"><a href="#home" class="brand"><span class="brand-mark">${icon('check')}</span><span>trạm ôn tập<span class="brand-sub">HỌC CHẮC, THI TỰ TIN.</span></span></a><div class="course-label">KHÔNG GIAN HỌC TẬP</div><nav aria-label="Điều hướng học tập">${nav(navs)}</nav><div class="course-label">THƯ VIỆN & HÀNH TRÌNH</div><nav aria-label="Điều hướng cá nhân">${nav(personal)}</nav><div class="course-label management-label">QUẢN LÝ CỦA BẠN</div><nav aria-label="Điều hướng quản lý">${nav(management)}</nav><div class="sidebar-bottom"><span class="status-dot"></span>${storageLabel}</div></aside><div class="workspace"><header class="topbar"><label class="subject-picker">${icon('book')}<span class="sr-only">Môn học đang chọn</span><select id="subject-select" aria-label="Chọn môn học">${library.subjects.map(s => `<option value="${esc(s.id)}" ${s.id === subject().id ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></label><a class="library-search-shortcut" href="#library-search" aria-keyshortcuts="Control+Shift+F Meta+Shift+F">${icon('search')}<span>Tìm thư viện</span></a><span class="language">${localMode ? 'LOCAL' : 'VI'} <span>${localMode ? 'Trên máy bạn' : 'Tiếng Việt'}</span></span></header><main id="main" tabindex="-1">${content}</main><footer><span>trạm ôn tập v0.10.2 <span class="footer-dot">·</span> Một lần luyện, một bước chắc hơn.</span><span>${library.subjects.length} môn học · ${library.questions.length} câu hỏi</span></footer>${focusDock()}</div>${mobileTabs}${mobileMenu}`;
    mobileUI.afterRender({ route, selected });
  }
  function heading(kicker, title, sub, aside = '') { return `<div class="page-heading"><div><div class="eyebrow">${kicker}</div><h1 tabindex="-1">${title}</h1><p class="page-sub">${sub}</p></div>${aside}</div>`; }
  function todaySettings() { return Today.validateSettings(state.todaySettings[subject().id] || Today.DEFAULT_SETTINGS); }
  function todayHome() {
    const settings = todaySettings(), active = state.active?.status === 'active' && state.active.mode === 'today';
    return `<section class="today-home"><div><span class="eyebrow">MỖI NGÀY MỘT CHÚT</span><h2>Một lượt học cho hôm nay.</h2><p>${active ? 'Tiếp tục lượt học đã lưu, hoặc chuẩn bị lượt tiếp theo.' : `Dành ${settings.durationMinutes} phút ôn câu đến hạn và khám phá câu mới. Số câu là ước tính; bạn chủ động hoàn thành.`}</p></div><a class="btn primary today-home-cta" href="#today">${active ? 'Tiếp tục học Hôm nay' : 'Bắt đầu học Hôm nay'} ${icon('arrow')}</a></section>`;
  }
  function today() { shell(Today.render({ bank, history: state.history, learning: state.learning, subject: subject(), settings: todaySettings(), active: state.active, esc }) + `<section class="study-context-intro"><div><h2>Chuẩn bị một khoảng học trọn vẹn</h2><p>Mở hẹn giờ tập trung hoặc ghi lại ý chính trong sổ tay của môn.</p></div><div class="tk-actions"><a class="btn secondary" href="#focus">Tập trung</a><a class="btn secondary" href="#notebook">Sổ tay của môn</a></div></section>`, 'today'); }
  function examReadinessHome() { return globalThis.StudyExamReadiness.renderHomeSummary({ ...learningContext(), esc, icon }); }
  function examReadiness() { return globalThis.StudyExamReadiness.render({ ...learningContext(), esc, heading }); }
  function studyPlan() { return globalThis.StudyPlan.render({ ...learningContext(), esc }); }
  function reviewSchedule(summary = false) {
    const context = learningContext(), data = globalThis.StudyReviewSchedule.summarize(context);
    return globalThis.StudyReviewScheduleView[summary ? 'renderSummary' : 'render']({ data, forecast: summary ? null : globalThis.StudyReviewSchedule.forecast(context), durable: true, subject: subject(), esc });
  }
  function dailyGoal() {
    const goal = goals.getGoal(subject().id);
    return globalThis.StudyGoals.render({ history: state.history, subject: subject(), goal, esc }) + (editingGoal ? `<form id="goal-form" class="explorer-form"><label>Số câu mỗi ngày<input name="questions" type="number" min="1" max="500" required value="${goal.questions}"></label><label>Số phút mỗi ngày<input name="minutes" type="number" min="1" max="240" required value="${goal.minutes}"></label><button class="btn primary" type="submit">Lưu mục tiêu</button></form>` : '');
  }
  function toolkitPage() {
    return shell(toolkitUI.render(), 'settings');
  }
  function settingsPage() {
    const fromFile = location.protocol === 'file:';
    const transfer = '<a class="btn secondary" href="#manage-data">Sao lưu & chuyển dữ liệu</a>';
    const download = fromFile ? '<p class="download-status">Bạn đang mở app trực tiếp từ tệp trên máy.</p>' : '<a class="btn primary" href="downloads/tram-on-tap-0.10.2-portable.zip" download="tram-on-tap-0.10.2-portable.zip">Tải app cho máy tính · ZIP</a>';
    return heading('KHÔNG GIAN HỌC CỦA BẠN', 'Cài đặt', 'Chọn cách hiển thị và các phím tắt phù hợp với bạn.') +
      '<section class="study-download" aria-labelledby="download-title"><div><p class="eyebrow">MANG KHÔNG GIAN HỌC THEO BẠN</p><h2 id="download-title">Dùng Trạm ôn tập trên máy tính</h2><p>Giải nén gói tải về rồi mở <strong>Mo-Tram-On-Tap.cmd</strong> trên Windows, hoặc mở <strong>app/index.html</strong> bằng Chrome, Edge hay Firefox. Không cần tài khoản hoặc Node.js.</p><p class="download-note">Bản ZIP chạy bằng trình duyệt, dùng được khi mất mạng với phông chữ dự phòng. Dữ liệu bản web và bản tải về lưu riêng: xuất thư viện, tiến độ và bộ công cụ trong Sao lưu & khôi phục để chuyển sang nơi mới. Tệp đính kèm trên ổ đĩa cần bản máy chủ local.</p></div><div class="download-actions">' + download + transfer + '</div></section>' +
      '<p><a class="btn secondary" href="#toolkit">Tìm tất cả tính năng & ghim lối tắt</a></p>';
  }
  function stationContext(subjectId = subject().id, extra = {}) {
    const now = Date.now();
    const model = globalThis.StudyStation.summarize({ library, learning: state.learning, history: state.history, active: state.active, now, progressAvailable: !progressBlocked });
    return { model, subjectId, active: state.active, now, heading, esc, icon, ...extra };
  }
  function home() {
    const context = stationContext(subject().id, { pinnedHtml: toolkitUI.renderPinned(), startHtml: studyStart(), dailyGoalHtml: progressBlocked ? '' : dailyGoal(), todayHtml: progressBlocked ? '' : todayHome(), readinessHtml: progressBlocked ? '' : examReadinessHome() });
    shell(globalThis.StudyStationUI.renderHome(context), 'home');
  }
  function roadmap() { shell(globalThis.StudyStationUI.renderRoadmap(stationContext()), 'roadmap'); }
  function stationNavigate(target) {
    const id = target.dataset.subject, course = library.subjects.find(item => item.id === id);
    if (!course) { toast('Môn học này không còn tồn tại. Hãy mở lại Trạm ôn tập.'); return; }
    const destinations = new Set(['roadmap', 'review', 'today', 'materials', 'chapters', 'manage-questions', 'manage-subjects', 'manage-data', 'exams', 'progress', 'explorer']);
    const destination = target.dataset.destination;
    if (!destinations.has(destination)) return;
    const general = destination === 'materials' && target.dataset.chapter === 'general';
    const chapter = target.dataset.chapter === undefined || general ? null : Number(target.dataset.chapter);
    if (chapter !== null && !course.chapters.some(item => item.id === chapter)) { toast('Chương này không còn tồn tại. Hãy mở lại lộ trình.'); return; }
    selectSubject(id);
    let next = '#' + destination;
    if (general) next += '?chapter=general';
    if (chapter !== null && ['materials', 'roadmap'].includes(destination)) next += '?chapter=' + chapter;
    if (destination === 'explorer') { explorerQuery = ''; explorerChapter = chapter === null ? '' : String(chapter); explorerStatus = 'all'; explorerSavedOnly = false; explorerPage = 1; }
    if (location.hash === next) { render(); focusRoute(); } else location.hash = next;
  }
  function stationMaterial(target) {
    const course = library.subjects.find(item => item.id === target.dataset.subject);
    const material = (library.materials || []).find(item => item.id === target.dataset.id && item.subjectId === course?.id);
    if (!material) { toast('Bài lý thuyết không còn tồn tại trong môn này. Hãy mở lại lộ trình.'); return; }
    selectSubject(course.id);
    const next = '#materials?' + new URLSearchParams({ material: material.id });
    if (location.hash === next) { render(); focusRoute(); } else location.hash = next;
  }
  function stationPractice(target) {
    if (progressBlocked) { toast(progressFailure); return; }
    const course = library.subjects.find(item => item.id === target.dataset.subject), chapter = Number(target.dataset.chapter), kind = target.dataset.kind;
    if (!course || !course.chapters.some(item => item.id === chapter) || !['scheduled', 'mistakes', 'unseen', 'practice'].includes(kind)) { toast('Nhóm ôn tập đã thay đổi. Hãy mở lại lộ trình để chọn tiếp.'); return; }
    if (!library.questions.some(item => item.subjectId === course.id && item.chapter === chapter)) { toast('Chương này chưa có câu hỏi. Hãy thêm câu hỏi trước khi luyện.'); return; }
    const label = { scheduled: 'Ôn đến hạn', mistakes: 'Ôn câu sai & bỏ trống', unseen: 'Luyện câu chưa trả lời', practice: 'Luyện củng cố' }[kind];
    start({ subjectId: course.id, seed: crypto.getRandomValues(new Uint32Array(1))[0], mode: 'practice', practiceKind: kind === 'practice' ? null : kind, chapter, label: label + ' · ' + course.chapters.find(item => item.id === chapter).title });
  }
  function unseenPractice() {
    const unseen = practicePool('unseen');
    return `<section class="study-plan"><h2>Luyện câu chưa trả lời</h2><p>Dựa trên tiến độ bền vững: chưa từng chọn đáp án, kể cả câu chỉ từng bỏ trống. Mỗi lượt tối đa 12 câu.</p><div class="result-actions">${subject().chapters.map(c => {
      const count = unseen.filter(q => q.chapter === c.id).length;
      return btn('unseen', esc(c.short || c.title)+' · '+count+' câu', 'secondary', `data-chapter="${c.id}" ${count ? '' : 'disabled'}`);
    }).join('')}</div></section>`;
  }
  function chapterList() {
    if (!subject().chapters.length) return `<div class="empty-state compact"><h2>Môn học chưa có chương.</h2><p>Thêm chương để sắp xếp câu hỏi trước khi luyện tập.</p><a href="#manage-subjects" class="btn primary">Thêm chương</a></div>`;
    const data = globalThis.StudyProgress.summarize(learningContext());
    return `<div class="chapter-list">${subject().chapters.map(c => { const stats = data.chapters.find(row => row.id === c.id), progress = { count: stats.correct + stats.wrong, percent: stats.accuracy || 0 }, count = stats.total, materialCount = (library.materials || []).filter(m => m.subjectId === subject().id && m.chapter === c.id).length; return `<div class="chapter-row"><span class="chapter-number ${c.color || 'sage'}">${String(c.id).padStart(2,'0')}</span><div class="chapter-info"><h3>${esc(c.title)}</h3><p>${esc(c.detail || 'Luyện câu hỏi thuộc chương này')}</p>${materialCount ? `<a class="chapter-material-link" href="#materials?chapter=${c.id}">${materialCount} bài lý thuyết</a>` : ''}</div><span class="question-count">${count} câu hỏi</span><div class="chapter-progress"><span>${progress.count ? progress.percent+'% đúng ở lần gần nhất' : 'Chưa luyện tập'}</span><div class="track"><i style="width:${progress.percent}%"></i></div></div><button class="round-button" data-action="practice" data-chapter="${c.id}" aria-label="Luyện Bài ${c.id}: ${esc(c.title)}" ${count ? '' : 'disabled'}>${icon('arrow')}</button></div>`; }).join('')}</div>`;
  }
  function exams() {
    const configs = subjectExams();
    let coverage = 'Mỗi đề lấy câu hỏi theo số lượng từng chương bạn đã thiết lập.';
    if (configs.length >= 6 && configs.slice(0,6).every(e => e.presetNumber)) {
      const covered = new Set(configs.slice(0,6).flatMap(config => E.makeAttempt(bank, { seed: config.seed, presetNumber: config.presetNumber, chapters: subject().chapters, chapterCounts: config.chapterCounts, durationMinutes: config.durationMinutes, subjectId: subject().id, subjectName: subject().name }).questions.map(q => q.id)));
      coverage = `6 đề đầu dùng ${covered.size}/${bank.length} câu trong ngân hàng hiện tại.`;
    }
    shell(`${heading('THI THỬ THEO CÁCH CỦA BẠN','Kho đề thi thử',esc(subject().name)+' · '+coverage,'<a href="#manage-exams" class="btn secondary">'+icon('file')+' Quản lý đề thi</a>')}${configs.length ? `<div class="random-strip"><span class="strip-icon">${icon('bolt')}</span><div><h2>Đổi câu hỏi, giữ đúng cấu trúc.</h2><p>Đề ngẫu nhiên dùng cấu trúc của ${esc(configs[0].name)}, ưu tiên câu khác lần trước.</p></div>${btn('random','Tạo đề ngẫu nhiên '+icon('arrow'))}</div><div class="section-heading"><h2>${configs.length} đề trong môn học</h2><span class="muted">Cấu trúc và thời gian có thể chỉnh trong Quản lý đề thi</span></div><div class="exam-grid">${configs.map((config,i) => { const count = config.chapterCounts.reduce((sum,c) => sum+c.count,0), done = subjectHistory().filter(a => a.examId === config.id || !a.examId && a.seed === config.seed), best = done.length ? Math.max(...done.map(a => E.grade(a,bank).score)).toFixed(1) : null; return `<article class="exam-card"><div class="card-top"><span class="exam-symbol">${icon('file')}</span><span class="pill">${best === null ? 'Chưa làm' : 'Cao nhất '+best+'/10'}</span></div><span class="eyebrow">${config.chapterCounts.length} CHƯƠNG</span><h2>${esc(config.name)}</h2><p>${esc(config.description || 'Luyện theo cấu trúc đã thiết lập cho môn học.')}</p><div class="card-facts"><span>${icon('book')}${count} câu</span><span>${icon('clock')}${config.durationMinutes} phút</span></div>${btn('preset','Làm đề này '+icon('arrow'),'secondary',`data-id="${esc(config.id)}" data-number="${i+1}"`)}</article>`; }).join('')}</div>` : '<div class="empty-state"><div class="empty-icon">'+icon('file')+'</div><h2>Đề đầu tiên bắt đầu từ câu hỏi đầu tiên.</h2><p>Thêm câu hỏi, rồi chọn thời gian và số câu cho từng chương.</p><a href="#manage-exams" class="btn primary">Tạo đề thi</a></div>'}`, 'exams');
  }
  function chapters() { shell(`${heading('LẤP ĐẦY TỪNG KHOẢNG TRỐNG','Luyện theo chương',esc(subject().name)+' · Mỗi lượt tối đa 12 câu, không giới hạn thời gian.')}<div class="info-banner">${icon('book')}<span>Chọn chương để luyện tập. Giải thích xuất hiện sau lần trả lời đầu tiên; chương ít câu sẽ lấy toàn bộ câu đang có.</span></div>${chapterList()}${unseenPractice()}<section><h2>Ôn câu sai & bỏ trống</h2><p>Dựa trên tiến độ bền vững và lần làm gần nhất của nội dung hiện tại, độc lập với giới hạn 50 lượt lịch sử.</p><div class="result-actions">${subject().chapters.map(c => { const count = practicePool('mistakes').filter(q => q.chapter === c.id).length; return btn('mistakes', esc(c.short || c.title)+' · '+count+' câu', 'secondary', `data-chapter="${c.id}" ${count ? '' : 'disabled'}`); }).join('')}</div></section>`, 'chapters'); }
  function history() {
    const attempts = historyAll ? state.history : subjectHistory();
    shell(`${heading('NHÌN LẠI ĐỂ TIẾN BỘ','Lịch sử làm bài',esc(historyAll ? 'Tất cả các môn' : subject().name)+' · Giữ 50 lượt gần nhất trên trình duyệt này.',btn('history-all',historyAll ? 'Chỉ môn đang chọn' : 'Xem tất cả các môn','secondary'))} ${attempts.length ? `<div class="history-table"><div class="history-head"><span>BÀI LÀM</span><span>THỜI ĐIỂM</span><span>KẾT QUẢ</span><span></span></div>${attempts.map(a => { const g = E.grade(a,bank); return `<div class="history-row"><div class="history-name">${icon(a.mode === 'exam' ? 'file' : 'book')}<div><strong>${esc(a.label)}</strong><small>${a.mode === 'exam' ? 'Thi thử' : 'Luyện tập'} · ${a.questions.length} câu</small></div></div><span class="history-date">${new Date(a.finishedAt || a.startedAt).toLocaleString('vi-VN')}</span><div><strong class="history-score">${g.score.toFixed(1)}<small>/10</small></strong><span class="history-correct">${g.correct}/${g.rows.length} câu đúng</span></div>${btn('review','Xem lại '+icon('arrow'),'text',`data-id="${esc(a.id)}"`)}</div>`; }).join('')}</div>` : `<div class="empty-state"><div class="empty-icon">${icon('history')}</div><h2>Hành trình bắt đầu từ đề đầu tiên.</h2><p>Kết quả và các câu cần ôn lại của môn học sẽ xuất hiện ở đây.</p><a href="#exams" class="btn primary">Chọn một đề thi ${icon('arrow')}</a></div>`}`, 'history');
  }
  function sources() {
    const chapters = subject().chapters;
    shell(`${heading('BIẾT MÌNH ĐANG ÔN GÌ','Phạm vi ôn tập',esc(subject().name)+' · Chủ đề và tài liệu tham chiếu của ngân hàng hiện tại.')}<div class="source-intro"><h2>${bank.length} câu hỏi · ${chapters.length} chương · ${subjectExams().length} đề thi</h2><p>${esc(subject().description || 'Bạn có thể bổ sung nội dung cho môn học trong phần quản lý.')}</p><p>Câu hỏi phục vụ ôn tập. Đọc lời giải và đối chiếu nguồn; bộ câu hỏi không bảo đảm mọi chi tiết có thể xuất hiện trong đề thi chính thức.</p></div><div class="sources-list">${chapters.map(c => { const questions = bank.filter(q => q.chapter === c.id); const topics = [...new Set(questions.map(q => q.topic).filter(Boolean))]; return `<article><span class="chapter-number ${c.color || 'sage'}">${String(c.id).padStart(2,'0')}</span><div><h2>${esc(c.title)}</h2><p>${questions.length} câu hỏi · ${esc(c.detail || '')}</p><details class="scope-details"><summary>Xem chủ đề & nguồn tham chiếu</summary><p>${esc(topics.join(' · ') || 'Chưa có chủ đề.')}</p>${[...new Set(questions.map(q => q.source).filter(Boolean))].map(source => `<p class="filename">${esc(source)}</p>`).join('')}</details></div></article>`; }).join('')}</div><div class="source-intro"><h2>Dữ liệu và tệp tài liệu</h2><p>${localMode ? 'Môn, chương, câu hỏi và đề được lưu trên máy chủ local; tệp tải lên nằm trong thư mục data/uploads. Bài đang làm và lịch sử vẫn lưu tại trình duyệt này.' : 'Môn, câu hỏi và đề đang được lưu trong trình duyệt này. Để tải tệp lên ổ đĩa và dùng máy chủ local, chạy start-local.cmd trong bản mã nguồn.'}</p><p>Xuất dữ liệu trong Sao lưu & khôi phục để chuyển ngân hàng học tập sang máy khác. Tệp tài liệu không nằm trong bản sao lưu JSON; sao lưu cả thư mục data nếu dùng bản local.</p><a href="#manage-files" class="btn secondary">${icon('file')} Quản lý tệp tài liệu</a></div>`, 'sources');
  }
  function appliedExplorerFilters() { return { query: explorerQuery, chapter: explorerChapter, learningStatus: explorerStatus, savedOnly: explorerSavedOnly }; }
  function returnToExplorer(attempt) {
    try {
      const filters = globalThis.StudyExplorer.validatePracticeFilters(attempt.explorerFilters);
      const course = library.subjects.find(s => s.id === attempt.subjectId);
      if (!course) throw new Error('Môn học này đã được xóa. Hãy chọn môn đang có để tra cứu.');
      selectSubject(course.id);
      explorerQuery = filters.query; explorerChapter = filters.chapter; explorerStatus = filters.learningStatus; explorerSavedOnly = filters.savedOnly; explorerPage = 1;
      if (location.hash === '#explorer') render(); else location.hash = 'explorer';
    } catch (error) { toast(error.message); }
  }
  function startExplorerPractice({ subjectId, chapter, filters, previousIds = [] }) {
    try { filters = globalThis.StudyExplorer.validatePracticeFilters(filters); }
    catch (error) { toast(error.message); return; }
    if (progressBlocked) { toast(progressFailure); return; }
    const go = () => {
      try {
        if (progressBlocked) throw new Error(progressFailure);
        const course = library.subjects.find(s => s.id === subjectId);
        if (!course) throw new Error('Môn học này đã được xóa. Hãy chọn môn đang có để luyện tiếp.');
        const now = Date.now();
        const pool = globalThis.StudyExplorer.practiceQuestions({ ...learningContext(course), ...filters, bookmarks: bookmarks.get(course.id), now }, chapter);
        if (!pool.length) { returnToExplorer({ subjectId, explorerFilters: filters }); toast('Chương này không còn câu khớp bộ lọc. Hãy chọn nhóm khác để luyện tiếp.'); return; }
        const attempt = E.makeAttempt(pool, { seed: crypto.getRandomValues(new Uint32Array(1))[0], now, mode: 'practice', chapter, subjectId, subjectName: course.name, chapters: course.chapters, previousIds, label: 'Luyện kết quả tra cứu · '+course.chapters.find(c => c.id === chapter).title });
        attempt.practiceKind = 'explorer'; attempt.explorerFilters = filters;
        try { persistState({ ...state, subjectId, active: attempt }); }
        catch { throw new Error('Chưa lưu được lượt luyện. Bài cũ và tiến độ được giữ nguyên; hãy cho phép lưu hoặc giải phóng bộ nhớ rồi thử lại.'); }
        completionFailure = false; syncBank(); route = 'exam';
        if (location.hash === '#exam') render(); else location.hash = 'exam';
      } catch (error) { toast(progressBlocked ? progressFailure : error.message); }
    };
    if (state.active?.status === 'active') confirm('Bắt đầu bài mới?', 'Bài đang làm chưa được nộp. Lượt luyện từ bộ lọc sẽ thay thế phần làm dở hiện tại.', go, 'Bắt đầu bài mới'); else go();
  }
  function start(options) {
    if (progressBlocked) { toast(progressFailure); return; }
    const go = () => {
      try {
        if (progressBlocked) throw new Error(progressFailure);
        const course = library.subjects.find(s => s.id === (options.subjectId || subject().id));
        if (!course) throw new Error('Môn học này đã được xóa. Hãy chọn môn đang có để luyện tiếp.');
        const config = options.config || library.exams.find(e => e.id === options.examId) || library.exams.find(e => e.subjectId === course.id);
        if (options.mode !== 'practice' && !config) throw new Error('Môn học chưa có đề thi. Hãy tạo đề trong Quản lý đề thi.');
        const focused = focusedQuestions(options.practiceKind, course, options.chapter);
        if (focused && !focused.length) {
          returnToPractice(course, options.practiceKind);
          return;
        }
        const questionIds = focused ? focused.map(q => q.id) : options.questionIds;
        const attempt = E.makeAttempt(library.questions.filter(q => q.subjectId === course.id && (!questionIds || questionIds.includes(q.id))), { ...options, subjectId: course.id, subjectName: course.name, chapters: course.chapters, chapterCounts: config?.chapterCounts, durationMinutes: config?.durationMinutes, examId: options.mode === 'practice' ? null : config.id, previousIds: options.previousIds || [] });
        attempt.practiceKind = options.practiceKind || null;
        try { persistState({ ...state, subjectId: course.id, active: attempt }); } catch { throw new Error('Chưa lưu được lượt luyện. Bài đang làm và tiến độ cũ vẫn được giữ. Hãy cho phép lưu hoặc giải phóng bộ nhớ rồi thử lại.'); }
        syncBank(); completionFailure = false; route = 'exam'; if (location.hash !== '#exam') location.hash = 'exam'; else render();
      } catch (error) { toast(error.message); }
    };
    if (state.active?.status === 'active') confirm('Bắt đầu bài mới?', 'Bài đang làm chưa được nộp. Bắt đầu bài mới sẽ thay thế phần làm dở hiện tại.', go, 'Bắt đầu bài mới'); else go();
  }
  function focusedQuestions(kind, course, chapter) {
    const subjectBank = library.questions.filter(q => q.subjectId === course.id);
    let pool;
    if (kind === 'scheduled') return globalThis.StudyReviewSchedule.selectDue({ bank: subjectBank, history: state.history, learning: state.learning, subject: course }, chapter);
    if (kind === 'bookmarks') pool = globalThis.StudyBookmarks.selectQuestions({ bank: subjectBank, subject: course, ids: bookmarks.get(course.id) });
    else if (kind === 'mistakes') pool = practicePool('mistakes', course);
    else if (kind === 'unseen') pool = practicePool('unseen', course);
    return pool ? pool.filter(q => q.chapter === chapter) : null;
  }
  function returnToPractice(course, kind) {
    selectSubject(course.id);
    toast(kind === 'bookmarks' ? 'Chương này chưa có câu đã lưu để luyện.' : 'Bạn đã hoàn thành nhóm câu này. Hãy chọn chương khác để tiếp tục.');
    const next = kind === 'scheduled' ? 'review' : kind === 'bookmarks' ? 'bookmarks' : 'chapters';
    if (location.hash === '#'+next) render(); else location.hash = next;
  }
  function persistState(next) {
    if (progressBlocked) throw new Error(progressFailure);
    localStorage.setItem(KEY, JSON.stringify(next)); state = next; migrationPending = false;
  }
  function startToday(settings) {
    const courseId = subject().id;
    const go = () => {
      try {
        const course = library.subjects.find(s => s.id === courseId);
        if (!course) throw new Error('Môn học này đã được xóa.');
        const seed = crypto.getRandomValues(new Uint32Array(1))[0], now = Date.now();
        const pool = library.questions.filter(q => q.subjectId === course.id);
        const selection = Today.select({ bank: pool, history: state.history, learning: state.learning, subject: course, now, seed, ...settings });
        if (!selection.counts.total) { toast('Hiện không có câu đến hạn hoặc chưa gặp.'); render(); return; }
        const attempt = E.makeAttempt(pool, { seed, now, mode: 'today', questionIds: selection.questionIds, today: settings, subjectId: course.id, subjectName: course.name, chapters: course.chapters, label: 'Hôm nay · '+settings.durationMinutes+' phút' });
        persistState({ ...state, subjectId: course.id, active: attempt, todaySettings: { ...state.todaySettings, [course.id]: settings } });
        completionFailure = false; syncBank(); route = 'exam';
        if (location.hash !== '#exam') location.hash = 'exam'; else render();
      } catch (error) { toast(progressBlocked ? progressFailure : 'Chưa bắt đầu được lượt học: '+error.message); }
    };
    if (state.active?.status === 'active') confirm('Bắt đầu bài mới?', 'Bài đang làm chưa được nộp. Bắt đầu lượt Hôm nay sẽ thay thế phần làm dở hiện tại.', go, 'Bắt đầu bài mới'); else go();
  }
  function changeTodayTimer(paused) {
    try {
      const a = state.active; if (a?.mode !== 'today' || a.status !== 'active') return;
      persistState({ ...state, subjectId: paused ? state.subjectId : a.subjectId, active: Today[paused ? 'pause' : 'resume'](a) });
      if (!paused) { state.subjectId = a.subjectId; syncBank(); route = 'exam'; if (location.hash !== '#exam') { location.hash = 'exam'; return; } }
      render(); document.querySelector(`[data-action="${paused ? 'today-resume' : 'today-pause'}"]`)?.focus({ preventScroll: true });
    } catch (error) { toast(progressBlocked ? progressFailure : 'Chưa lưu được trạng thái tạm dừng / tiếp tục. Hãy thử lại.'); }
  }
  function finish(reason = 'manual') {
    const a = state.active; if (!a || a.status !== 'active') return;
    if (dialog.open) { confirmAction = null; dialog.close('cancel'); }
    try {
      if (progressBlocked) throw new Error(progressFailure);
      const now = Date.now();
      const done = a.mode === 'today' ? Today.complete(a, now) : { ...a, status: 'done', finishedAt: reason === 'timeout' ? a.deadline : now, reason };
      const next = Learning.commitAttempt({ storage: bookmarkStorage, key: KEY, state, attempt: done, legacyBank: seedBank, now });
      state = next; migrationPending = false; completionFailure = false;
      review = state.active; reviewFilter = 'all'; route = 'result';
    } catch (error) {
      completionFailure = true;
      toast(progressBlocked ? progressFailure : 'Chưa lưu được kết quả. Bài đang làm và tiến độ cũ được giữ nguyên. Hãy thử Hoàn thành / Nộp bài lại.');
      exam(); return;
    }
    if (location.hash !== '#result') location.hash = 'result'; else render();
  }
  function timeText(seconds) { return `${String(Math.floor(seconds / 60)).padStart(2,'0')}:${String(seconds % 60).padStart(2,'0')}`; }
  function tick() {
    const day = new Date().toDateString();
    if (day !== reviewScheduleDay && !dialog.open && !(route === 'home' && editingGoal)) {
      reviewScheduleDay = day;
      if (route === 'home' || route === 'roadmap' || route === 'review' || route === 'today') render();
    }
    if (state.active?.status === 'active' && state.active.mode === 'today') {
      const timer = document.getElementById('today-timer');
      if (timer) timer.textContent = timeText(Math.floor(Today.elapsed(state.active) / 1000));
    }
    toolkitUI?.tick();
    const a = state.active; if (!a || a.status !== 'active' || a.mode !== 'exam') return;
    const left = E.remaining(a); const el = document.getElementById('timer');
    if (el) { el.textContent = timeText(left); el.parentElement.classList.toggle('urgent', left <= 300); }
    if (left === 300 && !a.warned) { a.warned = true; save(); toast('Còn 5 phút. Bạn hãy kiểm tra các câu chưa trả lời.'); }
    if (left === 0 && !completionFailure) { finish('timeout'); if (!completionFailure) toast('Đã hết thời gian. Bài làm đã được tự động nộp.'); }
  }
  function legacyExam() {
    const a = state.active; if (!a || a.status !== 'active') { route = 'exams'; exams(); return; }
    if (a.mode === 'exam' && E.remaining(a) === 0 && !completionFailure) { finish('timeout'); return; }
    const item = a.questions[a.current], q = (a.questionSnapshots || seedBank).find(q => q.id === item.id), answered = Object.keys(a.answers).length;
    const selected = a.answers[q.id], revealed = a.mode === 'practice' && selected !== undefined;
    shell(`<div class="exam-heading ${a.practiceKind === "explorer" ? "explorer-practice-heading" : ""}"><div>${a.practiceKind === 'explorer' ? '<a href="#explorer" class="back-link" data-action="explorer-return">← Kết quả tra cứu</a>' : '<a href="#home" class="back-link">← Góc học tập</a>'}<h1 tabindex="-1">${esc(a.label)}</h1><p>${a.mode === 'exam' ? a.questions.length+' câu · '+(esc(a.subjectName || 'Kiểm thử phần mềm'))+' · Mỗi câu một đáp án đúng' : 'Luyện '+a.questions.length+' câu · Không giới hạn thời gian · Giải thích ngay'}</p></div><div class="timer-box ${a.mode === 'practice' ? 'practice-timer' : ''}">${icon(a.mode === 'exam' ? 'clock' : 'book')}<div><small>${a.mode === 'exam' ? 'THỜI GIAN CÒN LẠI' : 'CHẾ ĐỘ LUYỆN TẬP'}</small><strong id="timer" ${a.mode === 'exam' ? 'role="timer" aria-label="Thời gian còn lại"' : ''}>${a.mode === 'exam' ? timeText(E.remaining(a)) : 'Cứ bình tĩnh'}</strong></div></div></div><div class="exam-layout ${a.practiceKind === "explorer" ? "explorer-practice-exam" : ""}"><section class="question-card"><div class="question-top"><button class="btn secondary" data-action="bookmark-toggle" data-id="${esc(q.id)}" aria-pressed="${bookmarks.get(subject().id).includes(q.id)}">${bookmarks.get(subject().id).includes(q.id) ? 'Bỏ lưu câu hỏi' : 'Lưu câu hỏi'}</button><span class="pill">Bài ${q.chapter} · ${esc((a.chapterSnapshots || E.CHAPTERS).find(c => c.id === q.chapter)?.short || (a.chapterSnapshots || E.CHAPTERS).find(c => c.id === q.chapter)?.title || 'Chương '+q.chapter)}</span><button class="flag-button ${a.flags.includes(q.id) ? 'flagged' : ''}" data-action="flag" aria-pressed="${a.flags.includes(q.id)}">${icon('flag')} ${a.flags.includes(q.id) ? 'Đã đánh dấu' : 'Đánh dấu xem lại'}</button></div><p class="question-counter">CÂU ${String(a.current+1).padStart(2,'0')} <span>/ ${a.questions.length}</span></p><fieldset class="answers" ${revealed ? 'disabled' : ''}><legend><h2 id="question-title" tabindex="-1">${esc(q.question)}</h2></legend>${item.order.map((original,i) => `<label class="answer ${selected === original ? 'selected' : ''} ${revealed && original === q.answer ? 'correct' : ''} ${revealed && selected === original && original !== q.answer ? 'incorrect' : ''}"><input type="radio" name="answer" value="${original}" ${selected === original ? 'checked' : ''}><span class="answer-letter">${'ABCD'[i]}</span><span class="answer-text">${esc(q.options[original])}</span>${revealed && original === q.answer ? '<span class="answer-status">✓ Đúng</span>' : revealed && original === selected ? '<span class="answer-status">✕ Sai</span>' : '<span class="radio-mark"></span>'}</label>`).join('')}</fieldset>${revealed ? `<div class="explanation"><strong>${selected === q.answer ? '✓ Chính xác!' : 'Cùng xem lại nhé.'}</strong><p>${esc(q.explanation)}</p><small>${esc(q.source)}</small></div>` : ''}<div class="question-controls">${btn('prev', '← Câu trước', 'secondary', a.current === 0 ? 'disabled' : '')}<span>${a.current+1} / ${a.questions.length}</span>${a.current === a.questions.length-1 ? btn('submit', 'Nộp bài '+icon('check')) : btn('next', 'Câu tiếp '+icon('arrow'))}</div></section><aside class="question-sidebar"><button type="button" class="mobile-answer-toggle" data-mobile-action="sheet" aria-controls="answer-sheet-panel" aria-expanded="false">${icon('grid')}<span>Phiếu trả lời</span><span class="mobile-answer-count">${answered} / ${a.questions.length}</span></button><div class="navigator" id="answer-sheet-panel"><h2>Phiếu trả lời</h2><div class="answer-progress"><strong>${answered}<span>/${a.questions.length} câu đã làm</span></strong><span>${Math.round(answered/a.questions.length*100)}%</span></div><div class="track"><i style="width:${answered/a.questions.length*100}%"></i></div><div class="question-grid">${a.questions.map((item,i) => `<button class="q-dot ${a.answers[item.id] !== undefined ? 'answered' : ''} ${i === a.current ? 'current' : ''} ${a.flags.includes(item.id) ? 'has-flag' : ''}" data-action="jump" data-index="${i}" aria-label="Câu ${i+1}${a.answers[item.id] !== undefined ? ', đã trả lời' : ', chưa trả lời'}${a.flags.includes(item.id) ? ', đã đánh dấu' : ''}" ${i === a.current ? 'aria-current="step"' : ''}>${i+1}</button>`).join('')}</div><div class="nav-legend"><span><i class="legend-dot done"></i>Đã trả lời</span><span><i class="legend-dot"></i>Chưa trả lời</span><span><i class="legend-dot marked"></i>Đánh dấu</span></div>${btn('submit', 'Nộp bài & xem kết quả', 'primary wide')}</div><p class="save-hint">${icon('check')} ${storageWarning ? 'Chưa lưu được tiến độ. Hãy giữ trang mở.' : 'Tự động lưu sau mỗi câu trả lời.'}${a.mode === 'exam' ? '<br>Đồng hồ vẫn chạy khi bạn rời trang.' : ''}</p></aside></div>`, a.mode === 'exam' ? 'exams' : a.practiceKind === 'explorer' ? 'explorer' : 'chapters');
  }
  function exam() {
    const a = state.active;
    if (a?.status !== 'active' || a.mode !== 'today') {
      legacyExam();
      if (completionFailure) {
        const main = document.getElementById('main');
        main?.insertAdjacentHTML('afterbegin', `<div class="progress-save-warning" role="alert"><p>Chưa lưu được kết quả. Dữ liệu cũ được giữ nguyên; hãy thử nộp lại.</p>${btn('submit', 'Thử nộp lại')}</div>`);
      }
      return;
    }
    const item = a.questions[a.current], q = a.questionSnapshots.find(q => q.id === item.id), selected = a.answers[q.id];
    const elapsed = timeText(Math.floor(Today.elapsed(a) / 1000));
    const header = `<div class="exam-heading"><div><a href="#today" class="back-link">← Hôm nay</a><h1 tabindex="-1">${esc(a.label)}</h1><p>${esc(a.subjectName)} · ${a.questions.length} câu · Ước tính ${a.today.durationMinutes} phút · Chỉ cập nhật lịch ôn khi hoàn thành</p></div><div class="timer-box practice-timer">${icon('clock')}<div><small>THỜI GIAN ĐÃ HỌC</small><strong id="today-timer" role="timer" aria-label="Thời gian đã học">${elapsed}</strong></div></div></div>`;
    if (a.today.paused) {
      shell(`${header}<section class="today-paused question-card" aria-labelledby="today-paused-title"><h2 id="today-paused-title">Lượt học đang tạm dừng</h2><p>Đã trả lời ${Object.keys(a.answers).length}/${a.questions.length} câu. Câu trả lời, vị trí và dấu đánh dấu được giữ nguyên khi tải lại trang.</p>${btn('today-resume', 'Tiếp tục học '+icon('arrow'))}<a href="#today" class="btn secondary">Về Hôm nay</a></section>`, 'today'); return;
    }
    const options = item.order.map((original, i) => `<label class="answer ${selected === original ? 'selected' : ''}"><input type="radio" name="answer" value="${original}" ${selected === original ? 'checked' : ''}><span class="answer-letter">${'ABCD'[i]}</span><span class="answer-text">${esc(q.options[original])}</span><span class="radio-mark"></span></label>`).join('');
    const navigation = a.questions.map((item,i) => `<button class="question-dot ${i === a.current ? 'current' : ''} ${a.answers[item.id] !== undefined ? 'answered' : ''} ${a.flags.includes(item.id) ? 'flagged' : ''}" data-action="jump" data-index="${i}" aria-label="Câu ${i+1}${a.answers[item.id] !== undefined ? ', đã trả lời' : ', chưa trả lời'}${a.flags.includes(item.id) ? ', đã đánh dấu' : ''}" ${i === a.current ? 'aria-current="step"' : ''}>${i+1}</button>`).join('');
    shell(`${header}
      ${completionFailure ? '<p class="progress-save-warning" role="alert">Chưa lưu được kết quả. Bài đang làm và tiến độ cũ được giữ nguyên. Hãy thử Hoàn thành lại.</p>' : ''}
      <div class="exam-layout today-exam">
        <section class="question-card">
          <div class="question-top">
            <button class="btn secondary" data-action="bookmark-toggle" data-id="${esc(q.id)}" aria-pressed="${bookmarks.get(a.subjectId).includes(q.id)}">${bookmarks.get(a.subjectId).includes(q.id) ? 'Bỏ lưu câu hỏi' : 'Lưu câu hỏi'}</button>
            <span class="pill">${esc(a.chapterSnapshots.find(c => c.id === q.chapter)?.title || 'Chương '+q.chapter)}</span>
            <button class="flag-button ${a.flags.includes(q.id) ? 'flagged' : ''}" data-action="flag" aria-pressed="${a.flags.includes(q.id)}">${icon('flag')} ${a.flags.includes(q.id) ? 'Đã đánh dấu' : 'Đánh dấu xem lại'}</button>
          </div>
          <p class="question-counter">CÂU ${String(a.current+1).padStart(2,'0')} <span>/ ${a.questions.length}</span></p>
          <fieldset class="answers"><legend><h2 id="question-title" tabindex="-1">${esc(q.question)}</h2></legend>${options}</fieldset>
          <div class="question-nav question-controls">${btn('prev','← Câu trước','secondary',a.current === 0 ? 'disabled' : '')}<span>${a.current+1} / ${a.questions.length}</span>${a.current < a.questions.length-1 ? btn('next','Câu tiếp '+icon('arrow')) : btn('submit','Hoàn thành '+icon('check'))}</div>
        </section>
        <aside class="question-sidebar">
          <button type="button" class="mobile-answer-toggle" data-mobile-action="sheet" aria-controls="answer-sheet-panel" aria-expanded="false">${icon('grid')}<span>Phiếu trả lời</span><span class="mobile-answer-count">${Object.keys(a.answers).length} / ${a.questions.length}</span></button>
          <div class="navigator" id="answer-sheet-panel">
          <div class="navigator-heading"><h2>Tiến độ lượt học</h2><span>${Object.keys(a.answers).length}/${a.questions.length}</span></div>
          <div class="question-grid">${navigation}</div>
          <p class="navigator-note">Bạn có thể đổi đáp án đến khi chọn Hoàn thành. Đáp án và giải thích xuất hiện sau khi hoàn thành.</p>
          <div class="today-session-actions">${btn('today-pause','Tạm dừng','secondary')}${btn('submit','Hoàn thành '+icon('check'))}</div>
          </div>
        </aside>
      </div>`, 'today');
  }
  function results() {
    legacyResults();
    const a = review;
    if (a && library.subjects.some(course => course.id === a.subjectId)) document.querySelector('.result-overview')?.insertAdjacentHTML('afterend', '<div class="station-page station-result-next">' + globalThis.StudyStationUI.renderNext(stationContext(a.subjectId, { chapter: a.chapter ?? null, lastScore: E.grade(a, bank).score })) + '</div>');
    if (a?.practiceKind === 'explorer') {
      const retry = document.querySelector('[data-action="retry"]');
      if (retry) retry.textContent = 'Luyện tiếp nhóm đã lọc';
      document.querySelector('.result-overview')?.insertAdjacentHTML('afterend', '<section class="explorer-practice-result"><h2>Tiếp tục đúng nhóm cần học</h2><p>Lượt tiếp theo tính lại bộ lọc đã lưu theo tiến độ, dấu lưu và nội dung hiện tại, trong cùng chương; ưu tiên câu khác lượt vừa làm. Nếu hết câu phù hợp, bạn sẽ trở về tra cứu.</p><button class="btn secondary" data-action="explorer-return">Về nhóm câu đã lọc</button></section>');
    }
    if (a?.mode !== 'today') return;
    document.getElementById('main')?.classList.add('today-result');
    const course = library.subjects.find(s => s.id === a.subjectId) || { id: a.subjectId, name: a.subjectName, chapters: a.chapterSnapshots };
    const data = Today.completionSummary({ attempt: a, bank: library.questions, subject: course, learning: state.learning, now: Math.max(Date.now(), a.finishedAt) });
    const next = data.nextDueAt === null ? 'Chưa có ngày ôn tiếp theo.' : 'Ngày ôn tiếp theo: '+new Date(data.nextDueAt).toLocaleDateString('vi-VN')+'.';
    const section = `<section class="today-result-summary" aria-labelledby="today-result-title"><h2 id="today-result-title">Tổng kết lượt Hôm nay</h2><p>${data.answered}/${data.total} câu đã trả lời · ${data.correct} đúng · ${data.wrong} sai · ${data.unanswered} bỏ trống.</p><p>Còn ${data.remainingDue} câu đến hạn · ${data.remainingUnseen} câu chưa gặp. ${esc(next)}</p><a href="#review" class="btn secondary">Xem lịch ôn tập</a></section>`;
    document.querySelector('.result-overview')?.insertAdjacentHTML('afterend', section);
    const retry = document.querySelector('[data-action="retry"]');
    if (retry) { retry.dataset.action = 'today-again'; retry.textContent = 'Chuẩn bị lượt Hôm nay tiếp theo'; }
  }
  function legacyResults() {
    const a = review || state.history.find(x => x.id === state.reviewId) || (state.active?.status === 'done' ? state.active : state.history[0]); if (!a) { history(); return; } review = a;
    const g = E.grade(a, bank); const filtered = g.rows.filter(q => reviewFilter === 'all' || reviewFilter === 'wrong' && !q.correct || reviewFilter === 'flags' && a.flags.includes(q.id));
    const elapsed = Math.max(0, Math.floor(a.mode === 'today' ? a.today.elapsedMs / 1000 : ((a.finishedAt || Date.now())-a.startedAt)/1000));
    shell(`${heading('MỖI LẦN LÀM LÀ MỘT LẦN HỌC', 'Bạn đã hoàn thành bài làm.', esc(a.label)+(a.reason === 'timeout' ? ' · Tự động nộp khi hết giờ' : ' · Cảm ơn bạn đã dành thời gian luyện tập.'))}<section class="result-overview"><div class="score-circle"><strong>${g.score.toFixed(1)}</strong><span>ĐIỂM / 10</span></div><div class="result-message"><span class="eyebrow">${g.score >= 8 ? 'GIỮ VỮNG PHONG ĐỘ' : g.score >= 5 ? 'BẠN ĐANG TIẾN BỘ' : 'CỨ TỪNG BƯỚC MỘT'}</span><h2>${g.score >= 8 ? 'Một lượt luyện rất chắc tay.' : g.score >= 5 ? 'Thêm một chút ôn, thêm nhiều tự tin.' : 'Đã biết chỗ cần ôn. Mình tiếp tục nhé.'}</h2><p><b>${g.correct}</b> câu đúng <span>·</span> <b>${g.rows.length-g.correct-g.unanswered}</b> câu sai <span>·</span> <b>${g.unanswered}</b> chưa trả lời <span>·</span> ${Math.floor(elapsed/60)} phút ${elapsed%60} giây</p><div class="result-actions">${btn('retry', 'Luyện một lượt khác '+icon('arrow'))}<a href="#history" class="btn secondary">Xem lịch sử</a></div></div></section><section class="chapter-results">${g.chapters.map(c => `<div><span>Bài ${c.id} · ${esc(c.short || c.title)}</span><strong>${c.correct}<small>/${c.total} đúng</small></strong><div class="track"><i style="width:${c.correct/c.total*100}%"></i></div></div>`).join('')}</section><div class="section-heading review-heading"><div><h2>Xem lại để nhớ lâu hơn</h2><p>Mỗi câu đúng tính 10/${g.rows.length} điểm; câu sai hoặc bỏ trống không có điểm.</p></div><div class="filter-group" aria-label="Lọc câu xem lại">${[['all','Tất cả ('+g.rows.length+')'],['wrong','Sai & bỏ trống ('+(g.rows.length-g.correct)+')'],['flags','Đánh dấu ('+a.flags.length+')']].map(([value,label]) => `<button data-action="filter" data-filter="${value}" class="${reviewFilter===value ? 'active' : ''}" aria-pressed="${reviewFilter===value}">${label}</button>`).join('')}</div></div><div class="review-list">${filtered.length ? filtered.map(q => `<article class="review-card"><div class="review-meta"><span>BÀI ${q.chapter} <span>·</span> CÂU ${g.rows.findIndex(x => x.id === q.id)+1}</span><span class="result-badge ${q.correct ? 'right' : 'wrong'}">${q.correct ? '✓ Đúng' : q.selected === undefined ? '— Chưa trả lời' : '✕ Sai'}</span></div><h3>${esc(q.question)}</h3><div class="review-options">${q.order.map((original,i) => `<div class="review-option ${original === q.answer ? 'right' : q.selected === original ? 'wrong' : ''}"><b>${'ABCD'[i]}.</b><span>${esc(q.options[original])}</span><small>${original === q.answer ? '✓ Đáp án đúng' : original === q.selected ? '✕ Bạn đã chọn' : ''}</small></div>`).join('')}</div><div class="review-explanation"><strong>Vì sao?</strong><p>${esc(q.explanation)}</p><small>${esc(q.source)}</small></div></article>`).join('') : '<div class="empty-state compact"><h3>Không có câu nào trong nhóm này.</h3><p>Bạn có thể chuyển sang Tất cả để xem lại bài làm.</p></div>'}</div>`, 'history');
  }
  function refreshExplorerBookmarks(questionId) {
    const draft = new FormData(document.getElementById('explorer-form'));
    const open = [...document.querySelectorAll('[data-question-id]')].filter(el => el.querySelector('details')?.open).map(el => el.dataset.questionId);
    render();
    explorerPage = Number(document.querySelector('.explorer-result-status').dataset.currentPage);
    for (const [name, value] of draft) { const input = document.getElementById('explorer-form').elements.namedItem(name); if (input) input.value = value; }
    for (const card of document.querySelectorAll('[data-question-id]')) if (open.includes(card.dataset.questionId)) card.querySelector('details').open = true;
    const button = [...document.querySelectorAll('[data-action="bookmark-toggle"]')].find(el => el.dataset.id === questionId);
    (button || document.querySelector('.explorer-result-status'))?.focus({ preventScroll: true });
  }
  function render() {
    if (route === 'today') { today(); showProgressWarning(); tick(); return; }
    if (route.startsWith('manage-')) shell(globalThis.StudyManagement.render(route, managementContext), route); else if (route === 'exam') exam(); else if (route === 'exams') exams(); else if (route === 'chapters') chapters(); else if (route === 'readiness') shell(examReadiness(), 'readiness'); else if (route === 'review') shell(reviewSchedule(), 'review'); else if (route === 'library-search') shell(librarySearchUI.render(), 'library-search'); else if (route === 'library-health') shell(libraryHealthUI.render(), 'library-health'); else if (route === 'explorer') shell(heading('TỰ HỌC THEO CÁCH CỦA BẠN', 'Tra cứu câu hỏi', esc(subject().name)) + globalThis.StudyExplorer.render({ bank, subject: subject(), ...(progressBlocked ? {} : { learning: state.learning }), esc, query: explorerQuery, chapter: explorerChapter, page: explorerPage, learningStatus: explorerStatus, savedOnly: explorerSavedOnly, bookmarks: bookmarks.get(subject().id) }), 'explorer'); else if (route === 'bookmarks') shell(globalThis.StudyBookmarks.render({ bank, subject: subject(), esc, ids: bookmarks.get(subject().id) }), 'bookmarks'); else if (route === 'progress') shell(globalThis.StudyProgress.render({ ...learningContext(), esc }), 'progress'); else if (route === 'history') history(); else if (route === 'roadmap') roadmap(); else if (route === 'materials') shell(materialsUI.render(), 'materials'); else if (route === 'notebook') shell(heading('KIẾN THỨC DO BẠN XÂY DỰNG','Sổ tay & bộ sưu tập',esc(subject().name)+' · Lưu ý chính và gom câu hỏi theo cách của bạn.'), 'notebook'); else if (route === 'focus') shell(heading('MỖI KHOẢNG HỌC ĐỀU CÓ GIÁ TRỊ','Tập trung', 'Hẹn giờ tiếp tục chạy khi chuyển trang. Dùng cùng Hôm nay, luyện tập hoặc sổ tay.'), 'focus'); else if (route === 'settings') shell(settingsPage(), 'settings'); else if (route === 'toolkit') toolkitPage(); else if (route === 'sources') sources(); else if (route === 'result') results(); else home();
    showProgressWarning(); tick();
  }
  function showProgressWarning() {
    if (progressBlocked) document.getElementById('main')?.insertAdjacentHTML('afterbegin', `<div class="progress-save-warning" role="alert">${esc(progressFailure)} <a href="#manage-data">Sao lưu & khôi phục</a></div>`);
  }
  function goQuestion(index) {
    const a = state.active;
    a.current = Math.max(0, Math.min(a.questions.length - 1, index));
    save(); exam();
    const title = document.getElementById('question-title');
    if (!title) return;
    title.focus({ preventScroll: true });
    const bounds = title.getBoundingClientRect();
    const controls = app.querySelector('.question-controls');
    const visibleBottom = Math.min(innerHeight, controls.getBoundingClientRect().top);
    if (bounds.top < 0 || bounds.bottom > visibleBottom) {
      app.querySelector('.question-counter').scrollIntoView({ block: 'start', behavior: routeScrollBehavior() });
    }
  }
  const managementContext = { getLibrary: () => library, getSubjectId: () => subject().id, isLocalServer: () => localMode, onSave: saveLibrary, renderTransfer: current => transferUI?.render(current) || '', renderQuestionBatch: options => questionBatchUI?.render(options) || '', renderQuestionSelection: question => questionBatchUI?.selection(question) || '', onSelectSubject: selectSubject, exportProgress, validateProgress, restoreProgress, navigate: next => { location.hash = next; }, refresh: render, toast, confirm, esc, icon, heading };
  globalThis.StudyManagement.mount(managementContext);
  function startToolkitExam(options) {
    const go = () => {
      try {
        if (!library.subjects.some(s => s.id === options.subject.id)) throw new Error('Môn học đã bị xóa. Hãy chọn môn đang có.');
        const attempt = globalThis.StudyToolkit.customAttempt({ ...options, seed: crypto.getRandomValues(new Uint32Array(1))[0], now: Date.now() });
        persistState({ ...state, active: attempt, subjectId: options.subject.id });
        completionFailure = false; syncBank(); route = 'exam';
        if (location.hash === '#exam') render(); else location.hash = 'exam';
      } catch (error) { toast(error.message); }
    };
    if (state.active?.status === 'active') confirm('Bắt đầu đề tùy chỉnh?', 'Đề mới sẽ thay thế bài đang làm dở. Chỉ khi nộp bài mới cập nhật tiến độ.', go, 'Bắt đầu đề mới'); else go();
  }
  toolkitUI = globalThis.StudyToolkitUI.create({ store: toolkitStore, navigation, getContext: () => ({ bank: library.questions, history: state.history, learning: progressBlocked ? undefined : state.learning, subject: subject(), bookmarks: bookmarks.get(subject().id) }), refresh: render, toast, confirm, heading, startCustom: startToolkitExam, navigateTool });
  toolkitUI.mount(app);
  materialsUI = globalThis.StudyMaterialsUI.create({
    getLibrary: () => library, getSubject: subject, storage: bookmarkStorage, getStorage: () => bookmarkStorage,
    saveLibrary, refresh: render, toast, confirm, heading, esc, icon,
    navigate: params => {
      const query = new URLSearchParams(params || {}).toString(), next = '#materials' + (query ? '?' + query : '');
      if (location.hash === next) { render(); document.querySelector('main h1')?.focus(); }
      else location.hash = next;
    }
  });
  materialsUI.mount(app);
  transferUI = globalThis.StudyTransferUI.create({ getLibrary: () => library, getSubject: subject, saveLibrary, refresh: render, toast, esc, icon });
  transferUI.mount(app);
  questionBatchUI = globalThis.StudyQuestionBatchUI.create({ getLibrary: () => library, getSubject: subject, saveLibrary, refresh: render, toast, confirm, esc });
  questionBatchUI.mount(app);
  librarySearchUI = globalThis.StudyLibrarySearchUI.create({
    getLibrary: () => library, getSubjectId: () => subject().id, heading, esc, toast,
    canPractice: () => !progressBlocked, practiceUnavailable: () => progressFailure,
    navigate: params => {
      const query = new URLSearchParams(params || {}).toString(), next = '#library-search' + (query ? '?' + query : '');
      if (location.hash === next) { render(); focusRoute(); } else location.hash = next;
    },
    openMaterial: (subjectId, id) => stationMaterial({ dataset: { subject: subjectId, id } }),
    exploreChapter: (subjectId, chapter) => stationNavigate({ dataset: { subject: subjectId, chapter: String(chapter), destination: 'explorer' } }),
    practiceChapter: (subjectId, chapter) => stationPractice({ dataset: { subject: subjectId, chapter: String(chapter), kind: 'practice' } }),
    getBookmarks: subjectId => bookmarks.get(subjectId),
    toggleBookmark: (subjectId, id) => {
      if (!library.questions.some(q => q.id === id && q.subjectId === subjectId)) throw new Error('Câu hỏi không còn trong môn này. Hãy tìm lại nội dung hiện có.');
      return bookmarks.toggle(subjectId, id, { strict: true });
    }
  });
  librarySearchUI.mount(app);
  libraryHealthUI = globalThis.StudyLibraryHealthUI.create({
    getLibrary: () => library, heading, esc, toast,
    navigate: params => {
      const query = new URLSearchParams(params || {}).toString(), next = '#library-health' + (query ? '?' + query : '');
      if (location.hash === next) { render(); focusRoute(); } else location.hash = next;
    },
    openQuestion: (subjectId, id) => {
      if (!library.questions.some(q => q.subjectId === subjectId && q.id === id)) throw Error('Câu hỏi không còn trong môn này. Hãy quét lại thư viện.');
      librarySearchUI.openQuestion(subjectId, id, document.activeElement);
    },
    openChapter: (subjectId, chapter, destination) => {
      const course = library.subjects.find(s => s.id === subjectId);
      if (!['explorer', 'materials'].includes(destination) || !course?.chapters.some(c => c.id === chapter)) throw Error('Chương không còn trong môn này. Hãy quét lại thư viện.');
      const next = '#library-search?' + new URLSearchParams({ subjectId, chapter: String(chapter), kind: destination === 'explorer' ? 'question' : 'material' });
      if (location.hash === next) { render(); focusRoute(); } else location.hash = next;
    }
  });
  libraryHealthUI.mount(app);
  app.addEventListener('click', event => {
    const target = event.target.closest('[data-action]'); if (!target) return;
    const action = target.dataset.action, a = state.active;
    if (action === 'station-open') { event.preventDefault(); stationNavigate(target); }
    else if (action === 'station-material') { event.preventDefault(); stationMaterial(target); }
    else if (action === 'station-practice') { event.preventDefault(); stationPractice(target); }
    else if (action === 'today-pause') changeTodayTimer(true);
    else if (action === 'today-resume') changeTodayTimer(false);
    else if (action === 'today-again') { if (review?.subjectId) selectSubject(review.subjectId); location.hash = 'today'; }
    else if (action === 'goal-edit') { editingGoal = !editingGoal; home(); document.querySelector('#goal-form input')?.focus(); }
    else if (action === 'bookmarks-export') { const blob = new Blob([JSON.stringify(bookmarks.exportData(), null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob); const link = document.createElement('a'); link.href = url; link.download = 'tram-on-tap-bookmarks.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
    else if (action === 'explorer-practice') startExplorerPractice({ subjectId: subject().id, chapter: Number(target.dataset.chapter), filters: appliedExplorerFilters() });
    else if (action === 'explorer-return') { event.preventDefault(); const attempt = route === 'result' ? review : state.active; if (attempt?.practiceKind === 'explorer') returnToExplorer(attempt); }
    else if (action === 'explorer-reset') { resetExplorerFilters(); render(); document.querySelector('#explorer-form input')?.focus(); }
    else if (action === 'explorer-page') { explorerPage = Number(target.dataset.page) || 1; render(); document.querySelector('h1')?.focus(); }
    else if (action === 'bookmark-toggle') { const q = bank.find(q => q.id === target.dataset.id); if (!q) return; const added = bookmarks.toggle(subject().id, q.id); if (route === 'bookmarks') render(); else if (route === 'explorer') refreshExplorerBookmarks(q.id); else { target.setAttribute('aria-pressed', String(added)); target.textContent = added ? 'Bỏ lưu câu hỏi' : 'Lưu câu hỏi'; } toast(bookmarks.error ? 'Chưa lưu được vào trình duyệt. Dấu nhớ chỉ giữ trong phiên này.' : added ? 'Đã thêm vào sổ câu cần nhớ.' : 'Đã bỏ khỏi sổ câu cần nhớ.'); }
    else if (action === 'random') start({ seed: crypto.getRandomValues(new Uint32Array(1))[0], label: 'Đề ngẫu nhiên', previousIds: subjectHistory().find(x => x.mode === 'exam')?.questions.map(q => q.id) || [] });
    else if (action === 'preset') { const config = library.exams.find(e => e.id === target.dataset.id); if (config) start({ config, examId: config.id, seed: config.presetNumber ? config.seed : crypto.getRandomValues(new Uint32Array(1))[0], presetNumber: config.presetNumber, label: config.name }); }
    else if (action === 'scheduled' || action === 'bookmarks-practice') {
      const kind = action === 'scheduled' ? 'scheduled' : 'bookmarks', chapter = Number(target.dataset.chapter);
      start({ practiceKind: kind, seed: crypto.getRandomValues(new Uint32Array(1))[0], mode: 'practice', chapter, label: (kind === 'scheduled' ? 'Ôn đến hạn · ' : 'Luyện câu đã lưu · ')+(subject().chapters.find(c => c.id === chapter)?.title || 'Chương '+chapter) });
    }
    else if (action === 'unseen') start({ practiceKind: 'unseen', seed: crypto.getRandomValues(new Uint32Array(1))[0], mode: 'practice', chapter: Number(target.dataset.chapter), questionIds: practicePool('unseen').map(q => q.id), label: target.textContent.trim() });
    else if (action === 'mistakes') start({ practiceKind: 'mistakes', seed: crypto.getRandomValues(new Uint32Array(1))[0], mode: 'practice', chapter: Number(target.dataset.chapter), questionIds: practicePool('mistakes').map(q => q.id), label: 'Ôn câu sai · '+(subject().chapters.find(c => c.id === Number(target.dataset.chapter))?.title || '') });
    else if (action === 'material-explore') {
      explorerQuery = ''; explorerChapter = target.dataset.chapter || ''; explorerPage = 1; explorerStatus = 'all'; explorerSavedOnly = false;
      location.hash = 'explorer';
    }
    else if (action === 'material-practice') {
      const chapter = Number(target.dataset.chapter), course = subject();
      if (!course.chapters.some(c => c.id === chapter) || !bank.some(q => q.chapter === chapter)) { toast('Chương này chưa có câu hỏi. Hãy thêm câu hỏi vào ngân hàng để luyện tập.'); return; }
      start({ seed: crypto.getRandomValues(new Uint32Array(1))[0], mode: 'practice', chapter, label: 'Ôn sau lý thuyết · '+course.chapters.find(c => c.id === chapter).title });
    }
    else if (action === 'practice') start({ seed: crypto.getRandomValues(new Uint32Array(1))[0], mode: 'practice', chapter: Number(target.dataset.chapter), label: 'Luyện Bài '+target.dataset.chapter+' · '+(subject().chapters.find(c => c.id === Number(target.dataset.chapter))?.short || 'Luyện tập') });
    else if (action === 'resume') { if (a?.mode === 'today') { changeTodayTimer(false); return; } if (a?.subjectId) selectSubject(a.subjectId); location.hash = 'exam'; }
    else if (action === 'review') { review = state.history.find(x => x.id === target.dataset.id); state.reviewId = review?.id || null; save(); reviewFilter = 'all'; location.hash = 'result'; if (route === 'result') results(); }
    else if (action === 'history-all') { historyAll = !historyAll; history(); }
    else if (action === 'filter') { reviewFilter = target.dataset.filter; results(); }
    else if (action === 'retry' && review && Object.hasOwn(review, 'explorerFilters') && review.practiceKind !== 'explorer') toast('Bộ lọc và loại lượt luyện không khớp. Hãy tra cứu và chọn lại nhóm câu.');
    else if (action === 'retry' && review?.practiceKind === 'explorer') startExplorerPractice({ subjectId: review.subjectId, chapter: review.chapter, filters: review.explorerFilters, previousIds: review.questions.map(q => q.id) });
    else if (action === 'retry' && review?.mode === 'exam' && review.examId === null) {
      const course = library.subjects.find(s => s.id === review.subjectId);
      if (!course) { toast('Môn học đã bị xóa. Hãy chọn môn đang có.'); return; }
      const ids = new Set(review.questions.map(q => q.id));
      startToolkitExam({ subject: course, bank: library.questions.filter(q => q.subjectId === course.id && ids.has(q.id)), count: review.questions.length, durationMinutes: review.durationMinutes });
    }
    else if (action === 'retry' && review) {
      const course = library.subjects.find(s => s.id === review.subjectId), focused = course && focusedQuestions(review.practiceKind, course, review.chapter);
      if (focused && !focused.length) { returnToPractice(course, review.practiceKind); return; }
      start({ practiceKind: review.practiceKind, seed: crypto.getRandomValues(new Uint32Array(1))[0], mode: review.mode, chapter: review.chapter, subjectId: review.subjectId, examId: review.examId, label: review.mode === 'exam' ? 'Đề ngẫu nhiên' : review.label, previousIds: review.questions.map(q => q.id) });
    }
    else if (a?.status === 'active') {
      if (a.mode === 'today' && a.today.paused) return;
      if (a.mode === 'exam' && E.remaining(a) === 0) { if (action === 'submit' && completionFailure) finish('timeout'); else tick(); return; }
      if (action === 'next') goQuestion(a.current+1);
      if (action === 'prev') goQuestion(a.current-1);
      if (action === 'jump') goQuestion(Number(target.dataset.index));
      if (action === 'flag') { const id = a.questions[a.current].id; a.flags = a.flags.includes(id) ? a.flags.filter(x => x !== id) : [...a.flags,id]; save(); exam(); app.querySelector('[data-action="flag"]')?.focus(); }
      if (action === 'submit') { const left = a.questions.length-Object.keys(a.answers).length; confirm(a.mode === 'today' ? 'Hoàn thành lượt Hôm nay?' : 'Nộp bài làm?', left ? `Bạn còn ${left} câu chưa trả lời. Câu bỏ trống không được tính điểm. Bạn vẫn có thể quay lại làm tiếp.` : 'Bạn đã trả lời tất cả câu hỏi. Hoàn thành để xem điểm, đáp án và giải thích.', () => finish(), a.mode === 'today' ? 'Hoàn thành & xem kết quả' : 'Nộp bài & xem kết quả'); }
    }
  });
  app.addEventListener('submit', event => { if (event.target.id === 'goal-form') { event.preventDefault(); const form = new FormData(event.target); try { goals.setGoal(subject().id, { questions: Number(form.get('questions')), minutes: Number(form.get('minutes')) }); editingGoal = false; home(); toast(goals.error ? 'Mục tiêu chỉ được giữ trong phiên này.' : 'Đã lưu mục tiêu học tập.'); } catch (error) { toast(error.message); } return; } if (event.target.id !== 'explorer-form') return; event.preventDefault(); const form = new FormData(event.target); explorerPage = 1; explorerQuery = String(form.get('query') || '').trim(); explorerChapter = String(form.get('chapter') || ''); explorerStatus = String(form.get('learningStatus') || 'all'); explorerSavedOnly = form.get('savedOnly') === 'saved'; render(); document.querySelector('h1')?.focus({ preventScroll: true }); });
  app.addEventListener('submit', event => {
    if (event.target.id !== 'today-form') return;
    event.preventDefault();
    try { const form = new FormData(event.target); startToday(Today.validateSettings({ durationMinutes: Number(form.get('durationMinutes')), newShare: Number(form.get('newShare')) })); }
    catch (error) { toast(error.message); }
  });
  app.addEventListener('change', async event => {
    if (event.target.closest('#today-form')) {
      const inputId = event.target.id, form = event.target.closest('form');
      if (!form.reportValidity()) return;
      try {
        const data = new FormData(form), settings = Today.validateSettings({ durationMinutes: Number(data.get('durationMinutes')), newShare: Number(data.get('newShare')) });
        state.todaySettings[subject().id] = settings; save(); today(); showProgressWarning(); document.getElementById(inputId)?.focus({ preventScroll: true });
      } catch (error) { toast(error.message); }
      return;
    }
    if (event.target.id === 'bookmarks-import') { const file = event.target.files?.[0]; if (!file) return; try { if (file.size > 2 * 1024 * 1024) throw new Error('Tệp tối đa 2 MB.'); const payload = JSON.parse(await file.text()); bookmarks.importData(payload); render(); toast(bookmarks.error ? 'Đã nhập trong phiên này nhưng chưa lưu được vào trình duyệt.' : 'Đã gộp sổ câu cần nhớ.'); } catch (error) { toast(error.message || 'Tệp không hợp lệ.'); } finally { event.target.value = ''; } return; }
    if (event.target.id === 'subject-select') { selectSubject(event.target.value); review = null; if (route === 'exam' || route === 'result') { location.hash = 'home'; } else render(); return; }
    if (!event.target.matches('input[name="answer"]')) return;
    const a = state.active; if (!a || a.status !== 'active') return;
    if (a.mode === 'today' && a.today.paused) return;
    if (a.mode === 'exam' && E.remaining(a) === 0) { tick(); return; }
    const id = a.questions[a.current].id;
    if (a.mode === 'practice' && a.answers[id] !== undefined) return;
    const value = Number(event.target.value); if (!Number.isInteger(value) || value < 0 || value > 3) return;
    a.answers[id] = value; save(); exam();
    if (a.mode !== 'practice') app.querySelector(`input[value="${value}"]`)?.focus(); else app.querySelector('[data-action="next"], [data-action="submit"]')?.focus({ preventScroll: true });
  });
  function routeChanged() {
    if (location.hash === lastRoutedHash) return;
    lastRoutedHash = location.hash;
    readRoute(); render(); focusRoute();
  }
  function pushRoute(nextHash) {
    if (nextHash === (location.hash || '#home')) return;
    const oldURL = location.href;
    window.history.pushState(null, '', nextHash);
    // pushState avoids native fragment scrolling but does not notify the
    // draft, preview and search listeners. Use the same path as a hash edit.
    window.dispatchEvent(new HashChangeEvent('hashchange', { oldURL, newURL: location.href }));
  }
  // Let the active dialog close and feature-specific actions run before
  // replacing the shell. A modal makes the new heading inert until it closes.
  document.addEventListener('click', event => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const link = event.target.closest?.('a[href^="#"]');
    if (!link || link.target && link.target !== '_self' || link.hasAttribute('download')) return;
    const nextHash = link.getAttribute('href');
    const path = nextHash.slice(1).split('?')[0];
    if (!appRoutePaths.has(path)) return;
    event.preventDefault();
    pushRoute(nextHash);
  });
  window.addEventListener('hashchange', routeChanged);
  window.addEventListener('popstate', routeChanged);
  document.querySelector('.skip').addEventListener('click', event => { event.preventDefault(); document.getElementById('main')?.focus(); document.getElementById('main')?.scrollIntoView(); });
  document.addEventListener('keydown', event => {
    if ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && !event.repeat && !event.isComposing && event.key.toLowerCase() === 'f' && !document.querySelector('dialog[open]') && !event.target.closest('input,textarea,select,[contenteditable="true"]')) {
      event.preventDefault();
      if (location.hash === '#library-search') focusRoute(); else pushRoute('#library-search');
      return;
    }
    const active = state.active;
    if (route !== 'exam' || !active || active.status !== 'active' || document.querySelector('dialog[open]') || event.ctrlKey || event.metaKey || event.altKey || event.isComposing || event.target.closest('textarea,select,[contenteditable="true"],input:not([type="radio"])')) return;
    if (active.mode === 'today' && active.today.paused || active.mode === 'exam' && E.remaining(active) === 0) return;
    const action = event.key === 'ArrowRight' ? 'next' : event.key === 'ArrowLeft' ? 'prev' : event.key.toLowerCase() === 'f' ? 'flag' : null;
    if (action) { const control = app.querySelector(`[data-action="${action}"]`); if (control && !control.disabled) { event.preventDefault(); control.click(); } }
    else if (/^[1-4]$/.test(event.key)) { const input = app.querySelectorAll('input[name="answer"]')[Number(event.key) - 1]; if (input && !input.closest('fieldset[disabled]')) { event.preventDefault(); input.click(); } }
  });
  document.addEventListener('visibilitychange', tick);
  window.addEventListener('pageshow', tick);
  readRoute(); render(); if (routeTool) focusRoute(); setInterval(tick, 1000);
  if (storageWarning) toast(progressBlocked ? progressFailure : 'Một phần dữ liệu trình duyệt không đọc được hoặc chưa lưu được. Hãy giữ bản sao lưu; các dữ liệu đã lưu chưa bị thay thế.');
})();
