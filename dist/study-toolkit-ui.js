(function (root) {
  'use strict';
  const T = root.StudyToolkit;
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const button = (action, label, attrs = '', cls = 'secondary') => '<button type="button" class="btn '+cls+'" data-tk="'+action+'" '+attrs+'>'+label+'</button>';
  const durationText = ms => { const seconds = Math.max(0, Math.ceil(ms / 1000)); return String(Math.floor(seconds / 60)).padStart(2,'0') + ':' + String(seconds % 60).padStart(2,'0'); };
  const features = [
    ['random','Tự kiểm tra ngẫu nhiên'],['flash','Thẻ ghi nhớ'],['recall','Tự viết đáp án'],['custom','Đề thi tùy chỉnh'],
    ['notes','Sổ ghi chú cá nhân'],['collections','Bộ sưu tập câu hỏi'],['focus','Hẹn giờ tập trung'],['pomodoro','Pomodoro 25/5'],
    ['streak','Chuỗi ngày học'],['activity','Lịch hoạt động 28 ngày'],['goal','Mục tiêu tuần'],['trend','Xu hướng điểm'],
    ['topics','Phân tích chủ đề'],['levels','Phân tích độ khó'],['compare','So sánh hai lượt học'],
    ['calendar','Xuất lịch ôn & ngày thi'],['csv','Báo cáo kết quả CSV'],['print','Phiếu ôn tập để in'],
    ['preferences','Không gian học & phím tắt'],['backup','Sao lưu bộ công cụ']
  ];
  const groups = [['all','Tất cả'],['pinned','Đã ghim'],['learn','Luyện & ghi nhớ'],['organize','Tổ chức & tập trung'],['insights','Hiểu tiến độ'],['export','Xuất & tùy chọn']];
  const descriptions = [
    'Một câu hỏi, phản hồi ngay và lời giải để tự kiểm tra.', 'Lật thẻ, đánh dấu đã nhớ và học lại phần còn khó.',
    'Viết ý chính trước khi đối chiếu đáp án và lời giải.', 'Tạo bài thi từ nhóm câu đã lọc, chọn số câu và thời gian.',
    'Lưu ý tưởng, tìm ghi chú và gắn với câu hỏi của môn.', 'Gom những câu muốn học thành bộ riêng, giữ qua tải lại.',
    'Đặt một khoảng tập trung, tạm dừng hoặc tiếp tục.', 'Luân phiên 25 phút tập trung và 5 phút nghỉ.',
    'Theo dõi những ngày có lượt học đã hoàn thành.', 'Xem ngày đã học và mở lại kết quả từng lượt.',
    'Đặt số lượt muốn hoàn thành trong tuần của môn này.', 'Đối chiếu tối đa 7 điểm gần nhất theo thời gian.',
    'Tìm chủ đề đã vững và nhóm câu cần ôn tiếp.', 'Xem độ chính xác theo mức độ của ngân hàng hiện tại.',
    'Đặt hai bài đã nộp cạnh nhau để tự đánh giá.', 'Tải lịch ôn và ngày thi để nhập vào ứng dụng lịch.',
    'Tải điểm và kết quả từng lượt ra bảng tính.', 'Chuẩn bị phiếu câu hỏi và đáp án riêng để in.',
    'Chọn giao diện tối, cỡ chữ và điều hướng bằng bàn phím.', 'Mang ghi chú, bộ sưu tập, tùy chọn và hẹn giờ sang nơi khác.'
  ];
  const featureGroup = index => index < 4 ? 'learn' : index < 8 ? 'organize' : index < 15 ? 'insights' : 'export';
  const filterTools = ['random','flash','recall','custom','collections','print'];
  const toolDestinations = {
    random:'chapters', flash:'chapters', recall:'chapters', custom:'exams', print:'exams',
    notes:'notebook', collections:'notebook', focus:'focus', pomodoro:'focus',
    streak:'progress', activity:'progress', goal:'progress', trend:'progress', topics:'progress', levels:'progress',
    compare:'history', csv:'history', calendar:'review', preferences:'settings', backup:'manage-data'
  };
  const destination = key => Object.hasOwn(toolDestinations, key) ? toolDestinations[key] : null;
  const pinIcon = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true" focusable="false"><path d="m12 3 2.8 5.7 6.3.9-4.6 4.4 1.1 6.3L12 17.3l-5.6 3 1.1-6.3L3 9.6l6.2-.9Z"/></svg>';
  function create(ctx) {
    const { store, toast, confirm, getContext } = ctx;
    let subjectId = null, filters = {}, quick = null, quickAnswer = null, flash = null, recall = null, recallRevealed = false, recallDraft = '';
    let noteEdit = null, noteQuery = '', selectedDay = null, comparisons = [], printQuestions = [], printAnswers = false;
    let lastTimerPhase = '';
    let workspaceGroup = 'all', toolQuery = '', activeTools = new Set(features.map(([key]) => key));
    let permittedTools = new Set(activeTools), embeddedMode = false;
    const context = () => ({ ...getContext(), store });
    function appearance() {
      const p = store.data.preferences;
      document.documentElement.dataset.toolkitTheme = p.theme;
      document.documentElement.dataset.toolkitReading = p.reading;
      document.documentElement.dataset.toolkitCompact = String(p.compact);
    }
    function renderPinned() {
      const pins = (store.data.preferences.pinnedTools || []).map(key => features.find(([id]) => id === key)).filter(Boolean);
      if (!pins.length) return '';
      return '<section class="study-context-intro"><div><h2>Lối tắt đã ghim</h2><p>Quay lại những cách học bạn thường dùng.</p><div class="tk-actions">'+pins.map(([key,label])=>'<a class="btn secondary" href="#'+destination(key)+'?tool='+key+'">'+esc(label)+'</a>').join('')+'</div></div></section>';
    }
    function refresh(focusSelector) {
      const active = document.activeElement, inToolkit = active?.closest('.toolkit-page');
      const headingId = active?.closest('.toolkit-card')?.querySelector('h2')?.id;
      if (!focusSelector && inToolkit) {
        if (active.id) focusSelector = '#' + CSS.escape(active.id);
        else if (active.dataset.tk) {
          focusSelector = '[data-tk="' + CSS.escape(active.dataset.tk) + '"]';
          for (const key of ['id', 'kind', 'date', 'answer']) if (active.dataset[key]) focusSelector += '[data-' + key + '="' + CSS.escape(active.dataset[key]) + '"]';
        } else if (active.form?.id) {
          focusSelector = '#' + CSS.escape(active.form.id) + ' ' + (active.name ? '[name="' + CSS.escape(active.name) + '"]' : 'button:not([type="button"])');
        }
      }
      ctx.refresh();
      let next = focusSelector ? document.querySelector(focusSelector) : null;
      if (!next || next.disabled) next = headingId ? document.getElementById(headingId) : null;
      if (next?.matches('h2')) next.setAttribute('tabindex', '-1');
      next?.focus({ preventScroll: true });
    }
    function pool(c = context()) { return T.selectQuestions({ ...c, filters, collections: store.data.collections }); }
    function visibleTools(pins) {
      const terms = T.fold(toolQuery).trim().split(/\s+/).filter(Boolean);
      return new Set(features.filter(([key,label], index) => {
        if (!permittedTools.has(key)) return false;
        if (embeddedMode) return true;
        const group = featureGroup(index), groupLabel = groups.find(([id]) => id === group)[1];
        return (workspaceGroup === 'all' || (workspaceGroup === 'pinned' ? pins.includes(key) : group === workspaceGroup)) && terms.every(term => T.fold(label+' '+descriptions[index]+' '+groupLabel).includes(term));
      }).map(([key]) => key));
    }
    function workspaceView(c, data, stats, notes, goal) {
      const pins = data.preferences.pinnedTools || [];
      return '<section class="tk-workspace-hero" aria-labelledby="tk-workspace-title"><div class="tk-hero-copy"><p class="tk-eyebrow">KHÔNG GIAN TỰ HỌC</p><h2 id="tk-workspace-title">Một nhịp học, nhiều cách tiến bộ.</h2><p>Chọn công cụ cho bước tiếp theo của bạn. Ghim những mục thường dùng để quay lại nhanh hơn.</p></div><div class="tk-hero-actions"><a class="btn primary" href="#today">Bắt đầu học hôm nay</a><a class="btn secondary" href="#review">Xem lịch ôn tập</a></div></section>'+
        '<div class="tk-summary-grid" aria-label="Tổng quan môn đang chọn"><div class="tk-summary-item"><span>Ngân hàng của môn</span><strong>'+stats.total+'</strong><small>câu hỏi hiện có</small></div><div class="tk-summary-item"><span>Nhịp học hiện tại</span><strong>'+stats.streak+' ngày</strong><small>từ các lượt còn lưu</small></div><div class="tk-summary-item"><span>Mục tiêu tuần này</span><strong>'+stats.weekCount+' / '+goal+'</strong><small>lượt hoàn thành còn lưu</small></div><div class="tk-summary-item"><span>Ghi chú của bạn</span><strong>'+notes.length+'</strong><small>ghi chú riêng của môn</small></div></div>'+
        '<section class="tk-launchpad" aria-labelledby="tk-launchpad-title"><div class="tk-launchpad-heading"><h2 id="tk-launchpad-title">Tìm đúng công cụ</h2><p>Lọc không gian làm việc theo việc bạn muốn làm. Nội dung đang nhập vẫn được giữ khi đổi nhóm.</p></div><label class="tk-tool-search" for="tk-tool-search">Tìm trong 20 công cụ<input type="search" id="tk-tool-search" maxlength="100" autocomplete="off" placeholder="Thử: ghi chú, Pomodoro, in phiếu…" value="'+esc(toolQuery)+'"></label><div class="tk-workspace-groups" role="group" aria-label="Nhóm công cụ">'+groups.map(([id,label]) => button('workspace-group',label,'data-group="'+id+'" aria-pressed="'+(workspaceGroup === id)+'"')).join('')+'</div><p class="tk-results-line" id="tk-workspace-status" role="status">'+activeTools.size+' / 20 công cụ · '+pins.length+' đã ghim</p><ul class="tk-tool-directory">'+features.map(([key,label],index) => '<li class="tk-tool-entry" data-tool-entry="'+key+'"'+(activeTools.has(key)?'':' hidden')+'><a class="tk-tool-link" href="#tk-'+key+'" data-tk="scroll" data-id="'+key+'"><span class="tk-tool-code">'+String(index+1).padStart(2,'0')+'</span><span><strong>'+label+'</strong><small>'+descriptions[index]+'</small></span></a><button type="button" class="btn tk-pin" data-tk="pin-tool" data-id="'+key+'" aria-pressed="'+pins.includes(key)+'" aria-label="'+(pins.includes(key)?'Bỏ ghim ':'Ghim ')+esc(label)+'">'+pinIcon+'</button></li>').join('')+'</ul><p id="tk-tool-empty"'+(activeTools.size?' hidden':'')+'>Chưa có công cụ phù hợp. Thử từ khóa khác, chọn Tất cả hoặc ghim một công cụ bằng nút ngôi sao.</p></section>';
    }
    function updateWorkspace() {
      const page = document.querySelector('.toolkit-page'); if (!page) return;
      const active = document.activeElement;
      const pins = store.data.preferences.pinnedTools || [];
      activeTools = visibleTools(pins);
      for (const entry of page.querySelectorAll('[data-tool-entry]')) entry.hidden = !activeTools.has(entry.dataset.toolEntry);
      for (const card of page.querySelectorAll('[data-feature]')) card.hidden = !activeTools.has(card.dataset.feature);
      for (const item of page.querySelectorAll('[data-tk="workspace-group"]')) item.setAttribute('aria-pressed',String(item.dataset.group === workspaceGroup));
      for (const item of page.querySelectorAll('[data-tk="pin-tool"]')) {
        const pinned = pins.includes(item.dataset.id), label = features.find(([key]) => key === item.dataset.id)[1];
        item.setAttribute('aria-pressed',String(pinned)); item.setAttribute('aria-label',(pinned?'Bỏ ghim ':'Ghim ')+label);
      }
      const status = document.getElementById('tk-workspace-status'); if (status) status.textContent = activeTools.size+' / 20 công cụ · '+pins.length+' đã ghim';
      const empty = document.getElementById('tk-tool-empty'); if (empty) empty.hidden = activeTools.size > 0;
      const filter = page.querySelector('.tk-filter-panel'); if (filter) filter.hidden = !filterTools.some(key => activeTools.has(key));
      if (active?.closest('[hidden]')) document.getElementById('tk-tool-search')?.focus({preventScroll:true});
    }
    function updatePrintStatus() {
      const form = document.getElementById('tk-print-form'), print = document.querySelector('[data-tk="print-now"]'), status = document.getElementById('tk-print-ready');
      if (!form || !print || !printQuestions.length) return false;
      const changed = Number(form.elements.namedItem('count').value) !== printQuestions.length || form.elements.namedItem('answers').checked !== printAnswers;
      print.disabled = changed;
      if (status) status.textContent = changed ? 'Cài đặt phiếu đã thay đổi. Chọn Chuẩn bị phiếu in để cập nhật trước khi in.' : printQuestions.length+' câu đã chuẩn bị.';
      return !changed;
    }
    function section(key, body, subtitle = '') {
      if (!permittedTools.has(key)) return '';
      const index = features.findIndex(([id]) => id === key);
      return '<section class="toolkit-card" id="tk-'+key+'" data-feature="'+key+'" aria-labelledby="tk-title-'+key+'"'+(activeTools.has(key)?'':' hidden')+'><div class="tk-card-head"><span class="tk-number">'+String(index+1).padStart(2,'0')+'</span><h2 id="tk-title-'+key+'">'+features[index][1]+'</h2></div>'+(subtitle ? '<p class="tk-muted">'+subtitle+'</p>' : '')+body+'</section>';
    }
    function options(items, selected, placeholder) { return '<option value="">'+placeholder+'</option>'+items.map(([value,label]) => '<option value="'+esc(value)+'" '+(String(selected) === String(value) ? 'selected' : '')+'>'+esc(label)+'</option>').join(''); }
    function questionAnswer(q) { return '<div class="tk-feedback"><strong>Đáp án '+ 'ABCD'[q.answer]+': '+esc(q.options[q.answer])+'</strong><p>'+esc(q.explanation || 'Chưa có lời giải.')+'</p><small>'+esc(q.source || '')+'</small></div>'; }
    function filtersView(c, count) {
      if (embeddedMode && !filterTools.some(key => permittedTools.has(key))) return '';
      const own = c.bank.filter(q => q.subjectId === c.subject.id);
      const filterCopy = embeddedMode ? 'Bộ lọc dùng cho '+features.filter(([key]) => activeTools.has(key) && filterTools.includes(key)).map(([,label]) => label.toLocaleLowerCase('vi-VN')).join(', ')+'.' : 'Bộ lọc dùng cho tự kiểm tra, thẻ ghi nhớ, tự viết, đề tùy chỉnh, bộ sưu tập và phiếu in.';
      return '<section class="tk-filter-panel"'+(filterTools.some(key=>activeTools.has(key))?'':' hidden')+'><h2>Chọn nhóm câu muốn học</h2><p>'+filterCopy+'</p><form id="tk-filter" class="tk-form tk-filter">'+
        '<label>Từ khóa<input name="query" maxlength="300" value="'+esc(filters.query || '')+'" placeholder="Có thể tìm không dấu"></label>'+
        '<label>Chương<select name="chapter">'+options(c.subject.chapters.map(ch => [ch.id,ch.title]),filters.chapter,'Tất cả chương')+'</select></label>'+
        '<label>Chủ đề<select name="topic">'+options([...new Set(own.map(q=>q.topic).filter(Boolean))].sort().map(v=>[v,v]).concat(own.some(q=>!q.topic)?[['~none','Chưa có chủ đề']]:[]),filters.topic,'Tất cả chủ đề')+'</select></label>'+
        '<label>Mức độ<select name="level">'+options([...new Set(own.map(q=>q.level).filter(Boolean))].map(v=>[v,v]).concat(own.some(q=>!q.level)?[['~none','Chưa phân loại']]:[]),filters.level,'Tất cả mức độ')+'</select></label>'+
        '<label>Bộ sưu tập<select name="collection">'+options(store.data.collections.filter(x=>x.subjectId===c.subject.id).map(x=>[x.id,x.name]),filters.collection,'Tất cả câu hỏi')+'</select></label>'+
        '<label class="tk-check"><input type="checkbox" name="savedOnly" '+(filters.savedOnly?'checked':'')+'> Chỉ câu đã lưu</label>'+
        '<div class="tk-actions"><button class="btn primary" type="submit">Áp dụng bộ lọc</button>'+button('filter-reset','Xóa bộ lọc')+'</div></form><p class="tk-filter-count" role="status">'+count+' câu phù hợp · các bộ thẻ đã bắt đầu giữ nguyên danh sách cho đến khi bắt đầu lại.</p></section>';
    }
    function render(config = {}) {
      embeddedMode = config.embedded === true;
      permittedTools = new Set(Array.isArray(config.keys) ? config.keys.filter(key => destination(key)) : features.map(([key]) => key));
      const c = context(), data = store.data;
      if (subjectId !== c.subject.id) { subjectId = c.subject.id; filters = {}; quick = null; flash = null; recall = null; quickAnswer = null; noteEdit = null; noteQuery = ''; selectedDay = null; comparisons = []; printQuestions = []; printAnswers = false; workspaceGroup = 'all'; toolQuery = ''; }
      activeTools = visibleTools(data.preferences.pinnedTools || []);
      const selected = pool(c), stats = T.summarize(c), notes = data.notes.filter(n=>n.subjectId===c.subject.id);
      const note = notes.find(n=>n.id===noteEdit), matchingNotes = notes.filter(n=>T.fold(n.text).includes(T.fold(noteQuery)));
      const goal = data.weeklyGoals.find(g=>g.subjectId===c.subject.id)?.target || 5, goalPercent = Math.min(100, Math.round(stats.weekCount/goal*100));
      const dateText = value => new Date(value).toLocaleString('vi-VN');
      const chart = stats.attempts.slice(0,7).reverse();
      const f = flash?.cards[flash.index];
      const focus = store.getTimer('focus'), pomo = store.getTimer('pomodoro');
      const own = c.bank.filter(q=>q.subjectId===c.subject.id);
      const disabled = selected.length ? '' : 'disabled';
      const limits = '<p class="tk-caption">Dựa trên tối đa 50 lượt lịch sử còn lưu của tất cả môn; đây là dữ liệu của môn đang chọn.</p>';
      const quickView = quick ? '<div class="tk-question"><h3>'+esc(quick.question)+'</h3><div class="tk-answers">'+quick.options.map((o,i)=>button('quick-answer','<b>'+ 'ABCD'[i]+'.</b> '+esc(o),'data-answer="'+i+'" '+(quickAnswer!==null?'disabled':''),'secondary')).join('')+'</div>'+
        (quickAnswer===null?'': '<p class="tk-outcome" role="status">'+(quickAnswer===quick.answer?'Chính xác.':'Hãy xem lại lời giải.')+'</p>'+questionAnswer(quick))+'</div>' : '<p>Chọn một câu để tự kiểm tra trong nhóm đã lọc.</p>';
      const flashView = f ? '<div class="tk-flash" aria-live="polite"><p class="tk-caption">Thẻ '+(flash.index+1)+'/'+flash.cards.length+' · '+flash.remembered.length+' thẻ đã nhớ trong lượt này</p><h3>'+esc(f.question)+'</h3>'+
        (flash.revealed?questionAnswer(f):'<p>Thử nhớ đáp án trước khi lật thẻ.</p>')+
        '<div class="tk-actions">'+button('flash-flip',flash.revealed?'Ẩn đáp án':'Lật thẻ')+
        (flash.revealed?button('flash-remember','Đã nhớ','', 'primary')+button('flash-again','Cần xem lại'):'')+button('flash-prev','← Trước')+button('flash-next','Sau →')+'</div></div>' : '<p>Học theo thẻ hỏi / đáp, đánh giá đã nhớ và xem lại các thẻ khó.</p>';
      const recallView = recall ? '<h3>'+esc(recall.question)+'</h3><label class="tk-field">Cách trả lời của bạn<textarea id="tk-recall-draft" maxlength="4000" rows="3">'+esc(recallDraft)+'</textarea></label>'+button('recall-reveal','Đối chiếu đáp án')+(recallRevealed?questionAnswer(recall)+'<p class="tk-caption">Bạn tự đối chiếu ý chính; ứng dụng không tự chấm câu trả lời tự do.</p>':'') : '<p>Viết lại ý chính để nhớ chủ động trước khi đối chiếu đáp án.</p>';
      const noteEditor = '<form id="tk-note" class="tk-form"><label>Ghi chú<textarea name="text" maxlength="2000" rows="3" required>'+esc(note?.text||'')+'</textarea></label><label>Gắn với câu hỏi (tùy chọn)<select name="questionId">'+options(own.map(q=>[q.id,q.id+' · '+q.question.slice(0,70)]),note?.questionId,'Ghi chú chung cho môn')+'</select></label><div class="tk-actions"><button class="btn primary" type="submit">'+(note?'Lưu thay đổi':'Thêm ghi chú')+'</button>'+(note?button('note-cancel','Hủy sửa'):'')+'</div></form>';
      const noteList = '<form id="tk-note-search" class="tk-form tk-row"><label>Tìm trong ghi chú<input name="query" value="'+esc(noteQuery)+'" maxlength="300"></label><button class="btn secondary">Tìm</button></form><ul class="tk-notes">'+matchingNotes.map(n=>'<li><p>'+esc(n.text)+'</p><small>'+esc(n.questionId || 'Ghi chú chung')+' · '+dateText(n.updatedAt)+'</small><div class="tk-actions">'+button('note-edit','Sửa','data-id="'+esc(n.id)+'"')+button('note-delete','Xóa','data-id="'+esc(n.id)+'"')+'</div></li>').join('')+'</ul>'+(matchingNotes.length?'':'<p class="tk-caption">Chưa có ghi chú phù hợp.</p>');
      function analysisTable(rows, type) {
        return '<div class="tk-table-wrap"><table class="tk-table"><caption>Kết quả theo nội dung câu hỏi hiện tại</caption><thead><tr><th scope="col">'+(type==='topic'?'Chủ đề':'Mức độ')+'</th><th scope="col">Đã ôn / tổng</th><th scope="col">Đúng gần nhất</th><th scope="col">Ôn tiếp</th></tr></thead><tbody>'+rows.map(r=>'<tr><th scope="row">'+esc(r.label)+'</th><td>'+(r.reviewed??'—')+'/'+r.total+'</td><td>'+(r.accuracy===null?'Chưa có kết quả':r.accuracy+'%')+'</td><td>'+button('analysis-filter','Chọn nhóm','data-kind="'+type+'" data-value="'+esc(r.label)+'"')+'</td></tr>').join('')+'</tbody></table></div>'+(stats.available?'':'<p role="status">Chưa có tiến độ hợp lệ; chỉ hiển thị số câu trong ngân hàng.</p>');
      }
      const attemptChoices = stats.attempts.map(({attempt:a,grade:g})=>[a.id,dateText(a.finishedAt)+' · '+a.label+' · '+g.score.toFixed(1)]);
      const a = stats.attempts.find(x=>x.attempt.id===(comparisons[0]||attemptChoices[0]?.[0])), b = stats.attempts.find(x=>x.attempt.id===(comparisons[1]||attemptChoices[1]?.[0]));
      const compareView = stats.attempts.length<2?'<p>Cần ít nhất hai lượt đã nộp trong môn để so sánh.</p>':'<form id="tk-compare-form" class="tk-form"><label>Lượt mới<select name="first">'+options(attemptChoices,a?.attempt.id,'Chọn lượt')+'</select></label><label>Lượt đối chiếu<select name="second">'+options(attemptChoices,b?.attempt.id,'Chọn lượt')+'</select></label><button class="btn secondary">So sánh</button></form>'+(a&&b?'<div class="tk-comparison"><strong>'+((a.grade.score-b.grade.score)>=0?'+':'')+(a.grade.score-b.grade.score).toFixed(1)+' điểm</strong><p>'+a.grade.correct+'/'+a.grade.rows.length+' đúng so với '+b.grade.correct+'/'+b.grade.rows.length+' đúng.</p><p>'+a.grade.unanswered+' so với '+b.grade.unanswered+' câu bỏ trống.</p></div><p class="tk-caption">Các đề có thể khác câu hỏi, số câu và độ khó; chênh lệch này chỉ mô tả hai lượt đã chọn.</p>':'');
      const countdown = T.countdown(c.subject.examDate);
      const prefs = data.preferences;
      const intro = embeddedMode ? (config.title || config.subtitle ? '<div class="tk-context-heading">'+(config.title?'<h2>'+esc(config.title)+'</h2>':'')+(config.subtitle?'<p class="tk-muted">'+esc(config.subtitle)+'</p>':'')+'</div>' : '') : ctx.heading('HỌC THEO NHỊP CỦA BẠN','Không gian học tập',esc(c.subject.name)+' · Chọn cách học phù hợp với bước tiếp theo.');
      return '<div class="toolkit-page'+(embeddedMode?' toolkit-embedded tk-embedded':'')+'"'+(config.context?' data-toolkit-context="'+esc(config.context)+'" data-tool-context="'+esc(config.context)+'"':'')+'>'+intro+
        (store.error?'<div class="tk-alert" role="alert">'+esc(store.error.message)+button('raw-backup','Tải dữ liệu gốc')+'</div>':'')+
        (embeddedMode?'':workspaceView(c,data,stats,notes,goal))+
        filtersView(c,selected.length)+'<div class="toolkit-grid">'+
        section('random',quickView+button('random','Câu ngẫu nhiên mới',disabled,'primary')+'<p class="tk-caption">Tự kiểm tra tại đây không ghi kết quả vào tiến độ.</p>')+
        section('flash',flashView+'<div class="tk-actions">'+button('flash-start','Bắt đầu bộ thẻ',disabled,'primary')+(flash?button('flash-shuffle','Trộn bộ thẻ')+button('flash-retry','Chỉ thẻ cần xem lại'):'')+'</div>','Bộ thẻ giữ bản chụp câu hỏi trong lượt; tự đánh giá không thay đổi lịch ôn.')+
        section('recall',recallView+button('recall-new','Câu tự viết mới',disabled))+
        section('custom','<form id="tk-custom-form" class="tk-form"><label>Số câu<input name="count" type="number" min="1" max="200" value="'+Math.max(1,Math.min(20,selected.length))+'" required></label><label>Thời gian (phút)<input name="minutes" type="number" min="1" max="180" value="20" required></label><button class="btn primary" '+disabled+'>Bắt đầu đề tùy chỉnh</button></form>','Chọn từ nhóm đã lọc, giữ đúng số câu, trộn lựa chọn và chấm vào lịch sử sau khi nộp.')+
        section('notes',noteEditor+noteList,'Ghi chú riêng theo môn, có thể sửa, tìm kiếm và gắn với câu hỏi.')+
        section('collections','<form id="tk-collection" class="tk-form"><label>Tên bộ sưu tập<input name="name" maxlength="100" required placeholder="Ví dụ: Các khái niệm dễ nhầm"></label><p>Lưu '+selected.length+' mã câu trong nhóm đã lọc.</p><button class="btn primary" '+disabled+'>Tạo bộ sưu tập</button></form><ul class="tk-notes">'+data.collections.filter(x=>x.subjectId===c.subject.id).map(x=>{const n=own.filter(q=>x.questionIds.includes(q.id)).length;return '<li><h3>'+esc(x.name)+'</h3><p>'+n+'/'+x.questionIds.length+' câu còn trong ngân hàng.</p><div class="tk-actions">'+button('collection-use','Chọn bộ này','data-id="'+esc(x.id)+'"')+button('collection-delete','Xóa bộ','data-id="'+esc(x.id)+'"')+'</div></li>';}).join('')+'</ul>','Danh sách câu được giữ sau tải lại; câu đã xóa không được đưa vào đề mới.')+
        section('focus','<p class="tk-timer" id="tk-focus-clock" role="timer" aria-label="Thời gian tập trung còn lại">'+durationText(focus.remainingMs)+'</p><form id="tk-focus-config" class="tk-form tk-row"><label>Số phút<input name="minutes" type="number" min="1" max="120" value="'+focus.minutes+'" required></label><button class="btn secondary">Đặt lại</button></form><div class="tk-actions">'+button('timer-start','Bắt đầu / tiếp tục','data-kind="focus"')+button('timer-pause','Tạm dừng','data-kind="focus"')+'</div><p id="tk-focus-status" class="tk-caption">'+(focus.running?'Đang tập trung':focus.remainingMs===0?'Đã hoàn thành':'Đang dừng')+' · '+focus.cycles+' phiên xong.</p>','Hẹn giờ độc lập với bài thi, tiếp tục chạy khi rời trang và giữ qua tải lại.')+
        section('pomodoro','<p class="tk-timer" id="tk-pomodoro-clock" role="timer" aria-label="Thời gian Pomodoro còn lại">'+durationText(pomo.remainingMs)+'</p><p id="tk-pomodoro-status">'+(pomo.phase==='break'?'Nghỉ 5 phút':'Tập trung 25 phút')+' · '+pomo.cycles+' chu kỳ hoàn thành.</p><div class="tk-actions">'+button('timer-start','Bắt đầu / tiếp tục','data-kind="pomodoro"')+button('timer-pause','Tạm dừng','data-kind="pomodoro"')+button('timer-reset','Đặt lại','data-kind="pomodoro"')+'</div>','Hết 25 phút tự chuyển sang nghỉ 5 phút, sau đó dừng chờ bạn bắt đầu chu kỳ tiếp.')+
        section('streak','<strong class="tk-big">'+stats.streak+' <small>ngày liên tiếp</small></strong><p>'+(stats.todayStudied?'Bạn đã hoàn thành một lượt hôm nay.':'Hoàn thành một lượt hôm nay để nối tiếp chuỗi học.')+'</p>'+limits)+
        section('activity','<div class="tk-heatmap">'+stats.days.map(d=>button('activity-day','<span>'+d.key.slice(-2)+'</span><small>'+d.count+' lượt</small>','data-date="'+d.key+'" aria-label="'+d.key+': '+d.count+' lượt, '+d.questions+' câu" data-studied="'+Boolean(d.count)+'"')).join('')+'</div><div class="tk-day-detail" aria-live="polite">'+(selectedDay?'<h3>'+selectedDay+'</h3>'+stats.attempts.filter(x=>T.dayKey(x.attempt.finishedAt)===selectedDay).map(({attempt:a,grade:g})=>'<p>'+esc(a.label)+' · '+g.score.toFixed(1)+'/10 '+ '<button class="btn text" data-action="review" data-id="'+esc(a.id)+'">Xem kết quả</button></p>').join(''):'<p>Chọn một ngày để xem các lượt học.</p>')+'</div>'+limits)+
        section('goal','<strong class="tk-big">'+stats.weekCount+'<small> / '+goal+' lượt</small></strong><progress value="'+goalPercent+'" max="100" aria-label="Mục tiêu tuần: '+goalPercent+'%">'+goalPercent+'%</progress><form id="tk-goal-form" class="tk-form tk-row"><label>Mục tiêu / tuần<input name="target" type="number" min="1" max="500" required value="'+goal+'"></label><button class="btn secondary">Lưu</button></form><p>Tuần bắt đầu thứ Hai, '+stats.weekStart+'.</p>'+limits)+
        section('trend',chart.length?'<ol class="tk-chart">'+chart.map(({attempt:a,grade:g})=>'<li><span>'+dateText(a.finishedAt)+'</span><div class="tk-track"><i style="width:'+(g.score*10)+'%"></i></div><strong>'+g.score.toFixed(1)+'/10</strong></li>').join('')+'</ol>'+limits:'<p>Hoàn thành bài để xem tối đa 7 điểm gần nhất từ cũ đến mới.</p>')+
        section('topics',analysisTable(stats.topics,'topic'),'Tiến độ bền vững; không mất khi lượt cũ rời lịch sử. Chủ đề chưa ôn hiển thị riêng.')+
        section('levels',analysisTable(stats.levels,'level'),'Độ chính xác = số câu đúng gần nhất / số câu đã ôn, gồm cả câu bỏ trống.')+
        section('compare',compareView)+
        section('calendar','<p>'+ (countdown===null?'Chưa đặt ngày kiểm tra.':countdown<0?'Ngày kiểm tra đã qua '+(-countdown)+' ngày.':countdown===0?'Hôm nay là ngày kiểm tra.':'Còn '+countdown+' ngày đến kỳ kiểm tra.')+'</p><div class="tk-actions">'+button('calendar-export','Tải lịch .ics')+'<a class="btn text" href="#manage-subjects">Đặt ngày thi</a></div><p class="tk-caption">Lịch gồm ngày kiểm tra và câu đến hạn trong 7 ngày tới. Sự kiện cả ngày, theo lịch hiện tại; ứng dụng lịch sẽ mở tệp để bạn nhập.</p>')+
        section('csv','<p>Xuất '+stats.attempts.length+' lượt còn lưu của môn này, gồm điểm, số câu đúng, bỏ trống và ngày nộp.</p>'+button('csv-export','Tải báo cáo CSV')+'<p class="tk-caption">Chấm theo bản chụp lúc làm bài; mở được bằng phần mềm bảng tính.</p>')+
        section('print','<form id="tk-print-form" class="tk-form"><label>Số câu đầu trong nhóm đã lọc<input name="count" type="number" min="1" max="100" value="'+Math.max(1,Math.min(selected.length,printQuestions.length||20))+'" required></label><label class="tk-check"><input type="checkbox" name="answers" '+(printAnswers?'checked':'')+'> Kèm đáp án ở trang riêng</label><button class="btn secondary" '+disabled+'>Chuẩn bị phiếu in</button></form>'+(printQuestions.length?'<p id="tk-print-ready" role="status">'+printQuestions.length+' câu đã chuẩn bị.</p>'+button('print-now','In / lưu PDF'):'')+'<p class="tk-caption">Bản in có câu hỏi, 4 lựa chọn và chỗ ghi đáp án; không tính vào tiến độ.</p>')+
        section('preferences','<form id="tk-preferences-form" class="tk-form"><label>Giao diện<select name="theme"><option value="light" '+(prefs.theme==='light'?'selected':'')+'>Sáng</option><option value="dark" '+(prefs.theme==='dark'?'selected':'')+'>Tối</option></select></label><label>Chữ khi học<select name="reading"><option value="normal" '+(prefs.reading==='normal'?'selected':'')+'>Bình thường</option><option value="large" '+(prefs.reading==='large'?'selected':'')+'>Lớn, dễ đọc</option></select></label><label class="tk-check"><input type="checkbox" name="compact" '+(prefs.compact?'checked':'')+'> Thu gọn bảng công cụ</label><button class="btn secondary">Lưu tùy chọn</button></form>'+button('palette','Mở điều hướng nhanh')+'<p class="tk-caption"><kbd>Ctrl K</kbd> mở tìm trang. Khi làm bài: <kbd>1–4</kbd> chọn theo thứ tự hiển thị, <kbd>← →</kbd> chuyển câu, <kbd>F</kbd> đánh dấu. Bỏ qua khi đang nhập văn bản hoặc có hộp thoại mở.</p>')+
        section('backup','<p>Xuất / khôi phục ghi chú của mọi môn, bộ sưu tập, mục tiêu tuần, tùy chọn và hai bộ hẹn giờ.</p><div class="tk-actions">'+button('backup','Tải JSON bộ công cụ')+'<label class="btn secondary tk-file-label">Khôi phục JSON<input type="file" id="tk-import" accept=".json,application/json"></label></div><p class="tk-caption">Nhập cần xác nhận thay thế. Ngân hàng câu hỏi, lịch sử và tiến độ được sao lưu riêng trong Sao lưu & khôi phục.</p>')+
        '</div>'+(permittedTools.has('print')?renderPrint(c):'')+'</div>';
    }
    function renderPrint(c) {
      return '<section class="toolkit-print" aria-label="Bản in phiếu ôn tập"><h2>'+esc(c.subject.name)+' · Phiếu ôn tập</h2><p>Họ tên: __________________________ · Ngày: ______________</p>'+printQuestions.map((q,i)=>'<article><h2>Câu '+(i+1)+'. '+esc(q.question)+'</h2><ol type="A">'+q.options.map(o=>'<li>'+esc(o)+'</li>').join('')+'</ol><p>Trả lời: ____________</p></article>').join('')+(printAnswers?'<div class="tk-print-key"><h2>Đáp án & giải thích</h2>'+printQuestions.map((q,i)=>'<article><h3>Câu '+(i+1)+' · '+ 'ABCD'[q.answer]+'</h3><p>'+esc(q.explanation||'Chưa có lời giải.')+'</p></article>').join('')+'</div>':'')+'</section>';
    }
    function download(content, name, mime) {
      const url = URL.createObjectURL(new Blob([content], {type:mime})), link = document.createElement('a');
      link.href=url; link.download=name; document.body.append(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1000);
    }
    function choice(questions) { if (!questions.length) throw Error('Không có câu trong bộ lọc này.'); return clone(questions[Math.floor(Math.random()*questions.length)]); }
    const clone = value=>JSON.parse(JSON.stringify(value));
    function focusTool(id) {
      if (!destination(id) || !permittedTools.has(id)) return false;
      const card = document.getElementById('tk-'+id), heading = document.getElementById('tk-title-'+id);
      if (!card?.matches('.toolkit-card') || !heading) return false;
      if (!activeTools.has(id)) {
        workspaceGroup = 'all'; toolQuery = '';
        const search = document.getElementById('tk-tool-search'); if (search) search.value = '';
        updateWorkspace();
      }
      card.scrollIntoView({block:'start'}); heading.setAttribute('tabindex','-1'); heading.focus({preventScroll:true});
      return true;
    }
    function scroll(id) {
      if (!focusTool(id) && embeddedMode && destination(id)) ctx.navigateTool?.(id);
    }
    function applyFilters(form) { return {query:String(form.get('query')||'').trim(),chapter:String(form.get('chapter')||''),topic:String(form.get('topic')||''),level:String(form.get('level')||''),collection:String(form.get('collection')||''),savedOnly:form.has('savedOnly')}; }
    function moveFlash(delta) { flash.index=(flash.index+delta+flash.cards.length)%flash.cards.length; flash.revealed=false; }
    function onClick(event) {
      const target = event.target.closest('[data-tk]'); if(!target) return;
      const action = target.dataset.tk;
      event.preventDefault();
      try {
        const c=context(), selected=pool(c);
        if(action==='workspace-group') {if(!groups.some(([key])=>key===target.dataset.group))return;workspaceGroup=target.dataset.group;updateWorkspace();return;}
        if(action==='pin-tool') {
          const key=target.dataset.id;if(!features.some(([id])=>id===key))return;
          const pins=store.data.preferences.pinnedTools||[],pinned=pins.includes(key);
          store.setPreferences({pinnedTools:pinned?pins.filter(id=>id!==key):[...pins,key]});
          updateWorkspace();toast(pinned?'Đã bỏ ghim công cụ.':'Đã ghim công cụ.');return;
        }
        if(action==='scroll') { scroll(target.dataset.id); return; }
        if(action==='filter-reset') { filters={}; refresh('#tk-filter input'); return; }
        if(action==='random') { quick=choice(selected); quickAnswer=null; }
        if(action==='quick-answer'&&quick&&quickAnswer===null) quickAnswer=Number(target.dataset.answer);
        if(action==='flash-start') { if(!selected.length) throw Error('Chưa có câu phù hợp.'); flash={cards:clone(selected),index:0,revealed:false,remembered:[]}; }
        if(action==='flash-flip'&&flash) flash.revealed=!flash.revealed;
        if(action==='flash-next'&&flash) moveFlash(1);
        if(action==='flash-prev'&&flash) moveFlash(-1);
        if(action==='flash-remember'&&flash) { const id=flash.cards[flash.index].id; flash.remembered=[...new Set([...flash.remembered,id])]; moveFlash(1); }
        if(action==='flash-again'&&flash) { flash.remembered=flash.remembered.filter(id=>id!==flash.cards[flash.index].id); moveFlash(1); }
        if(action==='flash-shuffle'&&flash) { flash.cards=root.QuizEngine.shuffle(flash.cards,Math.random); flash.index=0; flash.revealed=false; }
        if(action==='flash-retry'&&flash) { const difficult=flash.cards.filter(q=>!flash.remembered.includes(q.id)); if(!difficult.length) {toast('Bạn đã nhớ toàn bộ bộ thẻ trong lượt này.');return;} flash={cards:difficult,index:0,revealed:false,remembered:[]}; }
        if(action==='recall-new') {recall=choice(selected);recallRevealed=false;recallDraft='';}
        if(action==='recall-reveal') {recallDraft=document.getElementById('tk-recall-draft')?.value||'';recallRevealed=true;}
        if(action==='note-edit') noteEdit=target.dataset.id;
        if(action==='note-cancel') noteEdit=null;
        if(action==='note-delete') { confirm('Xóa ghi chú?','Ghi chú này sẽ bị xóa khỏi bộ công cụ. Hãy xuất sao lưu nếu cần giữ lại.',()=>{try{store.remove('notes',c.subject.id,target.dataset.id);noteEdit=null;refresh('#tk-note textarea');toast('Đã xóa ghi chú.');}catch(error){toast(error.message);}},'Xóa ghi chú');return; }
        if(action==='collection-delete') {confirm('Xóa bộ sưu tập?','Chỉ xóa danh sách đã gom, các câu hỏi vẫn nằm trong ngân hàng.',()=>{try{store.remove('collections',c.subject.id,target.dataset.id);if(filters.collection===target.dataset.id)filters.collection='';refresh('#tk-collection input');}catch(error){toast(error.message);}},'Xóa bộ sưu tập');return;}
        if(action==='collection-use') {filters={collection:target.dataset.id};refresh();scroll('flash');return;}
        if(action.startsWith('timer-')) {store.timerAction(target.dataset.kind,action.slice(6),target.dataset.kind==='pomodoro'?25:store.data.timers.focus.minutes);tick();return;}
        if(action==='activity-day') selectedDay=target.dataset.date;
        if(action==='analysis-filter') {filters={ [target.dataset.kind]: ['Chưa có chủ đề','Chưa phân loại'].includes(target.dataset.value)?'~none':target.dataset.value };refresh();scroll('flash');return;}
        if(action==='csv-export') {download(T.csv(c.history,c.bank,c.subject),'ket-qua-'+c.subject.id+'.csv','text/csv;charset=utf-8');return;}
        if(action==='calendar-export') {
          const stats=T.summarize(c), due=Array.from({length:7},(_,i)=>{const at=T.dayShift(Date.now(),i), key=T.dayKey(at);return {key,count:stats.rows?.filter(r=>r.record&&(i===0?r.record.dueAt<T.dayShift(at,1):T.dayKey(r.record.dueAt)===key)).length||0};});
          if(!c.subject.examDate&&!due.some(d=>d.count)) throw Error('Chưa có ngày thi hoặc câu đến hạn trong 7 ngày tới.');
          download(T.calendar({subject:c.subject,due}),'lich-on-'+c.subject.id+'.ics','text/calendar;charset=utf-8');return;
        }
        if(action==='backup') {download(JSON.stringify(store.exportData(),null,2),'tram-on-tap-toolkit.json','application/json');return;}
        if(action==='raw-backup') {download(store.raw||'','tram-on-tap-toolkit-du-lieu-goc.txt','text/plain');return;}
        if(action==='print-now') {if(!updatePrintStatus())throw Error('Chuẩn bị lại phiếu in để áp dụng cài đặt mới.');document.body.dataset.toolkitPrint='true';try{window.print();}finally{delete document.body.dataset.toolkitPrint;}return;}
        if(action==='palette') {openPalette();return;}
        refresh(action==='note-edit'?'#tk-note textarea':undefined);
      } catch(error) {toast(error.message||'Không thực hiện được thao tác.');}
    }
    function onSubmit(event) {
      if(!event.target.id.startsWith('tk-'))return;event.preventDefault();
      const form=new FormData(event.target), c=context(), formId=event.target.id.replace(/-form$/, '');
      try {
        if(formId==='tk-filter') {filters=applyFilters(form);printQuestions=[];refresh('#tk-filter input');return;}
        if(formId==='tk-custom') {ctx.startCustom({bank:pool(c),subject:c.subject,count:Number(form.get('count')),durationMinutes:Number(form.get('minutes'))});return;}
        if(formId==='tk-note') {store.saveNote(c.subject.id,String(form.get('text')||''),String(form.get('questionId')||'')||null,noteEdit);noteEdit=null;toast('Đã lưu ghi chú.');}
        if(formId==='tk-note-search') noteQuery=String(form.get('query')||'');
        if(formId==='tk-collection') {store.saveCollection(c.subject.id,String(form.get('name')||''),pool(c).map(q=>q.id));toast('Đã lưu bộ sưu tập.');}
        if(formId==='tk-focus-config') store.timerAction('focus','reset',Number(form.get('minutes')));
        if(formId==='tk-goal') {store.setWeeklyGoal(c.subject.id,Number(form.get('target')));toast('Đã lưu mục tiêu tuần của môn này.');}
        if(formId==='tk-compare') {if(!form.get('first')||!form.get('second')||form.get('first')===form.get('second')) throw Error('Chọn hai lượt khác nhau để so sánh.');comparisons=[form.get('first'),form.get('second')];}
        if(formId==='tk-print') {const count=Number(form.get('count')),questions=pool(c);if(!Number.isInteger(count)||count<1||count>100||count>questions.length)throw Error('Chọn 1–100 câu và không quá số câu phù hợp.');printQuestions=clone(questions.slice(0,count));printAnswers=form.has('answers');}
        if(formId==='tk-preferences') {store.setPreferences({theme:String(form.get('theme')),reading:String(form.get('reading')),compact:form.has('compact')});appearance();toast('Đã lưu tùy chọn.');}
        refresh();
      }catch(error){toast(error.message||'Không lưu được dữ liệu.');}
    }
    async function onChange(event) {
      if(event.target.form?.id==='tk-print-form') {updatePrintStatus();return;}
      if(event.target.id!=='tk-import')return; const file=event.target.files?.[0];if(!file)return;
      try {
        if(file.size>T.MAX_BYTES)throw Error('Bản sao bộ công cụ tối đa 2 MB.');
        const payload=T.normalize(JSON.parse(await file.text()));
        confirm('Khôi phục bộ công cụ?',payload.notes.length+' ghi chú và '+payload.collections.length+' bộ sưu tập sẽ thay thế bộ công cụ hiện tại của mọi môn. Hãy tải bản sao hiện tại nếu cần giữ cả hai.',()=>{try{store.importData(payload);appearance();noteEdit=null;filters={};printQuestions=[];printAnswers=false;workspaceGroup='all';toolQuery='';refresh('#tk-import');toast('Đã khôi phục bộ công cụ.');}catch(error){toast(error.message);}},'Thay thế bộ công cụ');
      }catch(error){toast(error.message||'Tệp JSON không hợp lệ.');}finally{event.target.value='';}
    }
    function tick() {
      const before=JSON.stringify(store.data.timers);
      if(!store.error)try{store.syncTimers();}catch(error){if(lastTimerPhase!==error.message){toast(error.message);lastTimerPhase=error.message;}}
      const dock=document.querySelector('.study-focus-dock'),dockActive=dock?.contains(document.activeElement)?document.activeElement:null;
      let running=false;
      for(const kind of ['focus','pomodoro']){
        const t=store.getTimer(kind),clock=document.getElementById('tk-'+kind+'-clock'),status=document.getElementById('tk-'+kind+'-status');
        if(clock)clock.textContent=durationText(t.remainingMs);
        if(status)status.textContent=(kind==='pomodoro'?(t.phase==='break'?'Nghỉ 5 phút':'Tập trung 25 phút'):(t.running?'Đang tập trung':t.remainingMs===0?'Đã hoàn thành':'Đang dừng'))+' · '+t.cycles+' '+(kind==='pomodoro'?'chu kỳ':'phiên')+' xong'+(t.running?' · đang chạy':'');
        running=running||t.running;
        const dockTimer=dock?.querySelector('[data-dock-kind="'+kind+'"]'),dockClock=dock?.querySelector('[data-focus-dock-clock="'+kind+'"]'),dockLabel=dock?.querySelector('[data-focus-dock-label="'+kind+'"]');
        if(dockTimer)dockTimer.hidden=!t.running;
        if(dockClock)dockClock.textContent=durationText(t.remainingMs);
        if(dockLabel)dockLabel.textContent=kind==='focus'?'Tập trung':t.phase==='break'?'Nghỉ Pomodoro':'Pomodoro';
      }
      if(dock)dock.hidden=!running||String(root.location?.hash||'').split('?')[0]==='#focus';
      if(dockActive?.closest('[hidden]')){
        const next=dock.querySelector('[data-dock-kind]:not([hidden]) a')||document.querySelector('main h1');
        next?.focus({preventScroll:Boolean(next.closest('.study-focus-dock'))});
      }
      if(before!==JSON.stringify(store.data.timers))toast('Hẹn giờ đã chuyển giai đoạn. Mở Tập trung để xem.');
    }
    function commandItems() {
      const routes = [...ctx.navigation, ...features.map(([key,label]) => [destination(key)+'?tool='+key,label])];
      const query = T.fold(document.getElementById('tk-command-query')?.value || '');
      return routes.filter(([id,label]) => T.fold(label).includes(query) || (id === 'chapters' && T.fold('Luyện theo chương').includes(query)));
    }
    function updatePalette() {
      const results = document.getElementById('tk-command-results');
      const current = root.location.hash || '#home';
      results.innerHTML = commandItems().map(([route, label]) =>
        '<a class="btn secondary" href="#'+esc(route)+'" data-command-link'+(current === '#'+route ? ' aria-current="page"' : '')+'>'+esc(label)+'</a>'
      ).join('') || '<p role="status">Chưa có trang phù hợp.</p>';
      results.scrollTop = 0;
    }
    function openPalette() {
      if(document.querySelector('dialog[open]'))return;
      document.getElementById('tk-command-dialog')?.remove();
      const dialog=document.createElement('dialog');dialog.id='tk-command-dialog';dialog.setAttribute('aria-labelledby','tk-command-title');
      dialog.innerHTML = '<form method="dialog"><h2 id="tk-command-title">Điều hướng nhanh</h2><button class="btn secondary">Đóng</button></form>' +
        '<label class="tk-field">Tìm trang hoặc công cụ<input id="tk-command-query" type="search" autocomplete="off" aria-controls="tk-command-results" autofocus></label>' +
        '<div id="tk-command-results"></div>';
      document.body.append(dialog);
      const input = dialog.querySelector('input');
      updatePalette();
      input.addEventListener('input', updatePalette);
      dialog.addEventListener('keydown', event => {
        if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if (event.key === 'Escape') { event.preventDefault(); dialog.close(); return; }
        const link = event.target.closest('[data-command-link]');
        if (event.target !== input && !link) return;
        const first = dialog.querySelector('[data-command-link]');
        if (event.key === 'Enter' && !link && !event.repeat && input.value.trim() && first) {
          event.preventDefault(); first.click(); return;
        }
        if (event.key === 'ArrowDown' && first) {
          event.preventDefault(); (link ? link.nextElementSibling : first)?.focus();
        } else if (event.key === 'ArrowUp' && link) {
          event.preventDefault(); (link.previousElementSibling || input).focus();
        }
      });
      dialog.addEventListener('click',e=>{if(e.target.closest('[data-command-link]'))dialog.close();});
      dialog.addEventListener('close', () => dialog.remove());
      dialog.showModal();
    }
    function keydown(event) {
      if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==='k'){event.preventDefault();openPalette();}
    }
    function mount(app) {
      app.addEventListener('click',onClick);app.addEventListener('submit',onSubmit);app.addEventListener('change',onChange);
      app.addEventListener('input',event=>{if(event.target.id==='tk-recall-draft')recallDraft=event.target.value;if(event.target.id==='tk-tool-search'){toolQuery=event.target.value.slice(0,100);updateWorkspace();}if(event.target.form?.id==='tk-print-form')updatePrintStatus();});
      document.addEventListener('keydown',keydown);appearance();
    }
    return {render,renderPinned,mount,tick,appearance,focusTool,destination};
  }
  root.StudyToolkitUI={create,destination};
})(globalThis);
