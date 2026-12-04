(function (root) {
  'use strict';
  function normalizeData(payload) {
    const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
    const validString = value => typeof value === 'string' && value.length > 0 && value.length <= 200 && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);
    if (!plain(payload) || Object.keys(payload).length !== 2 || payload.version !== 1 || !Object.hasOwn(payload, 'subjects') || !plain(payload.subjects)) throw new Error('Dữ liệu sổ câu cần nhớ không hợp lệ.');
    const entries = Object.entries(payload.subjects), next = Object.create(null);
    let total = 0;
    if (entries.length > 1000) throw new Error('Sổ câu cần nhớ vượt quá giới hạn 1000 môn.');
    for (const [subject, ids] of entries) {
      if (!validString(subject) || !Array.isArray(ids) || ids.length > 10000 || !ids.every(validString) || new Set(ids).size !== ids.length) throw new Error('Mã môn hoặc danh sách câu cần nhớ không hợp lệ.');
      total += ids.length;
      if (total > 50000) throw new Error('Sổ câu cần nhớ vượt quá giới hạn 50000 câu.');
      next[subject] = [...ids];
    }
    return { version: 1, subjects: Object.fromEntries(Object.entries(next)) };
  }
  function createStore({ storage, key = 'tram-on-tap-bookmarks-v1' } = {}) {
    let data = Object.create(null), error = null, raw = null, readBlocked = false;
    try {
      raw = storage?.getItem(key) ?? null;
      const saved = JSON.parse(raw || '{}');
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        for (const [subject, ids] of Object.entries(saved)) {
          if (Array.isArray(ids)) data[subject] = [...new Set(ids.filter(id => typeof id === 'string'))];
        }
      } else readBlocked = true;
    } catch (e) { error = e; readBlocked = true; }
    const get = subject => [...(data[subject] || [])];
    function persist() {
      try {
        if (!storage) throw new Error('Storage unavailable');
        const nextRaw = JSON.stringify(data);
        storage.setItem(key, nextRaw); raw = nextRaw; error = null; readBlocked = false;
      } catch (e) { error = e; }
    }
    function exportData() {
      return { version: 1, subjects: Object.fromEntries(Object.entries(data).map(([subject, ids]) => [subject, [...ids]])) };
    }
    function importData(payload, { merge = true } = {}) {
      if (typeof merge !== 'boolean') throw new Error('Dữ liệu sổ câu cần nhớ không hợp lệ.');
      const checked = normalizeData(payload);
      const next = merge ? Object.assign(Object.create(null), exportData().subjects) : Object.create(null);
      for (const [subject, ids] of Object.entries(checked.subjects)) {
        next[subject] = [...new Set([...(merge ? next[subject] || [] : []), ...ids])];
      }
      if (Object.keys(next).length > 1000 || Object.values(next).some(ids => ids.length > 10000) || Object.values(next).reduce((sum,ids) => sum+ids.length,0) > 50000) throw new Error('Sổ câu cần nhớ sau khi gộp vượt quá giới hạn.');
      data = next;
      persist();
      return exportData();
    }
    function toggle(subject, id, { strict = false } = {}) {
      if (typeof subject !== 'string' || typeof id !== 'string') return false;
      if (typeof strict !== 'boolean') throw new Error('Tùy chọn lưu dấu nhớ không hợp lệ.');
      if (strict) {
        if (!readBlocked && raw !== null) {
          try { normalizeData({ version: 1, subjects: JSON.parse(raw) }); }
          catch { readBlocked = true; }
        }
        if (readBlocked) throw new Error('Chưa đọc được sổ câu cần nhớ. Hãy giữ dữ liệu cũ và khôi phục bản sao hợp lệ trước khi lưu.');
        try {
          if (!storage) throw new Error('Không truy cập được bộ nhớ dấu nhớ.');
          if (storage.getItem(key) !== raw) throw new Error('Sổ câu cần nhớ đã thay đổi ở cửa sổ khác. Hãy tải lại trang trước khi lưu.');
        } catch (caught) { error = caught; throw caught; }
      }
      const existed = Object.hasOwn(data, subject), previous = data[subject];
      const ids = new Set(get(subject));
      const added = !ids.has(id);
      if (added) ids.add(id); else ids.delete(id);
      const nextIds = [...ids];
      if (strict) normalizeData({ version: 1, subjects: { ...data, [subject]: nextIds } });
      data[subject] = nextIds;
      persist();
      if (strict && error) {
        if (existed) data[subject] = previous; else delete data[subject];
        throw new Error('Chưa lưu được dấu nhớ vào trình duyệt. Lựa chọn cũ được giữ nguyên; hãy giải phóng bộ nhớ hoặc cho phép lưu rồi thử lại.');
      }
      return added;
    }
    return { get, toggle, exportData, importData, get error() { return error; } };
  }
  function selectQuestions({ bank, subject, ids, chapter = null }) {
    const selected = new Set(ids);
    return bank.filter(q => q.subjectId === subject.id && selected.has(q.id) && (chapter === null || q.chapter === chapter));
  }
  function render({ bank, subject, esc, ids }) {
    const questions = selectQuestions({ bank, subject, ids });
    const practice = questions.length ? `<section class="bookmark-practice" aria-labelledby="bookmark-practice-title"><h2 id="bookmark-practice-title">Luyện những câu đã lưu</h2><p>Mỗi lượt tối đa 12 câu trong cùng một chương, không giới hạn giờ và có giải thích ngay khi trả lời.</p><div class="bookmark-practice-actions">${(subject.chapters || []).map(chapter => {
      const count = questions.filter(q => q.chapter === chapter.id).length;
      return `<button type="button" class="btn secondary" data-action="bookmarks-practice" data-chapter="${esc(chapter.id)}" ${count ? '' : 'disabled'}>Luyện ${esc(chapter.short || chapter.title)} · ${count} câu đã lưu</button>`;
    }).join('')}</div></section>` : '';
    const transfer = `<section class="bookmark-transfer" aria-labelledby="bookmark-transfer-title"><h2 id="bookmark-transfer-title">Mang sổ ôn tập theo bạn</h2><p>Xuất danh sách câu đã lưu của tất cả môn thành JSON để sao lưu hoặc chuyển sang trình duyệt khác.</p><div class="result-actions"><button class="btn secondary" data-action="bookmarks-export">Xuất sổ câu cần nhớ</button><label class="btn secondary bookmark-import-label" for="bookmarks-import">Nhập & gộp từ JSON</label><input class="bookmark-import-input" id="bookmarks-import" data-id="bookmarks-import" type="file" accept="application/json,.json" aria-describedby="bookmark-import-help"></div><p id="bookmark-import-help">Nhập sẽ gộp với sổ hiện có và bỏ qua mã trùng, không xóa câu bạn đã lưu. Tệp chỉ chứa mã môn và mã câu hỏi; hãy nhập cùng thư viện câu hỏi để xem được nội dung. Tệp sai định dạng sẽ được từ chối trước khi thay đổi sổ.</p></section>`;
    return `<section class="bookmark-page"><div class="page-heading"><div><div class="eyebrow">GIỮ LẠI ĐỂ NHỚ LÂU</div><h1 tabindex="-1">Sổ câu cần nhớ</h1><p class="page-sub">${esc(subject.name)} · ${questions.length} câu đã lưu.</p></div></div>${practice}${transfer}<p class="bookmark-note">Mở đáp án để tự kiểm tra kiến thức. Câu lưu hiển thị nội dung mới nhất trong ngân hàng; câu đã xóa sẽ không còn xuất hiện.</p><div class="bookmark-list">${questions.map(q => `<article class="review-card bookmark-card"><div class="review-meta"><span>CHƯƠNG ${esc(q.chapter)}</span><button class="btn secondary" data-action="bookmark-toggle" data-id="${esc(q.id)}" aria-label="Bỏ lưu câu: ${esc(q.question)}">Bỏ lưu</button></div><h2>${esc(q.question)}</h2><ol class="bookmark-options" type="A">${q.options.map(option => `<li>${esc(option)}</li>`).join('')}</ol><details><summary>Xem đáp án & giải thích</summary><div class="review-explanation"><strong>Đáp án ${'ABCD'[q.answer]} · ${esc(q.options[q.answer])}</strong><p>${esc(q.explanation || 'Chưa có giải thích cho câu này.')}</p>${q.source ? `<small>${esc(q.source)}</small>` : ''}</div></details></article>`).join('') || '<div class="empty-state"><h2>Chưa có câu nào được lưu</h2><p>Lưu những câu cần nhớ khi luyện tập hoặc xem kết quả để ôn lại tại đây.</p><a href="#chapters" class="btn primary">Bắt đầu luyện tập</a></div>'}</div></section>`;
  }
  const api = { createStore, render, normalizeData, selectQuestions };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.StudyBookmarks = api;
})(globalThis);
