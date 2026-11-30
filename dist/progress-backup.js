(function (root) {
  'use strict';
  const Learning = typeof module !== 'undefined' && module.exports ? require('./learning-state.js') : root.StudyLearningState;
  const G = typeof module !== 'undefined' && module.exports ? require('./study-goals.js') : root.StudyGoals;
  const B = typeof module !== 'undefined' && module.exports ? require('./bookmarks.js') : root.StudyBookmarks;
  const MAX_BYTES = 20 * 1024 * 1024;
  const KEYS = { state: 'tram-on-tap-v1', goals: 'tram-on-tap-study-goals-v1', bookmarks: 'tram-on-tap-bookmarks-v1' };
  const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
  const timestamp = value => Number.isFinite(value) && Math.abs(value) <= 8640000000000000;
  function historyEntry(value, legacyBank) {
    return Learning.validateAttempt(value, legacyBank);
  }
  function validate(payload, legacyBank = []) {
    if (!plain(payload) || ![1, 2].includes(payload.version) || Object.keys(payload).sort().join(',') !== (payload.version === 1 ? 'bookmarks,exportedAt,format,goals,history,version' : 'bookmarks,exportedAt,format,goals,history,learning,version') || payload.format !== 'tram-on-tap-progress') throw new Error('Hãy chọn bản sao tiến độ Trạm ôn tập phiên bản 1 hoặc 2.');
    if (typeof payload.exportedAt !== 'string' || !Number.isFinite(Date.parse(payload.exportedAt)) || new Date(payload.exportedAt).toISOString() !== payload.exportedAt) throw new Error('Thời điểm xuất bản sao tiến độ không hợp lệ.');
    if (!Array.isArray(payload.history) || payload.history.length > 50) throw new Error('Bản sao tiến độ chỉ nhận tối đa 50 lượt làm bài đã nộp.');
    const ids = new Set();
    const history = Array.from(payload.history, value => {
      const attempt = historyEntry(value, legacyBank);
      if (ids.has(attempt.id)) throw new Error('Lịch sử có mã lượt làm bài bị trùng.');
      ids.add(attempt.id);
      return attempt;
    }).sort((a, b) => b.finishedAt - a.finishedAt);
    const result = { format: payload.format, version: payload.version, exportedAt: payload.exportedAt, history, goals: G.normalizeData(payload.goals), bookmarks: B.normalizeData(payload.bookmarks) };
    if (payload.version === 2) result.learning = Learning.validate(payload.learning);
    if (new TextEncoder().encode(JSON.stringify(result, null, 2)).byteLength > MAX_BYTES) throw new Error('Bản sao tiến độ vượt quá 20 MB.');
    return result;
  }
  function create(progress, legacyBank = [], now = Date.now()) {
    if (!timestamp(now)) throw new Error('Thời điểm sao lưu không hợp lệ.');
    const { history, goals, bookmarks } = progress;
    const learning = Object.hasOwn(progress, 'learning') ? Learning.validate(progress.learning) : Learning.migrate(history, legacyBank, now);
    return validate({ format: 'tram-on-tap-progress', version: 2, exportedAt: new Date(now).toISOString(), history, goals, bookmarks, learning }, legacyBank);
  }
  function restore(payload, { storage, state, legacyBank = [], now = Date.now() }) {
    const checked = validate(payload, legacyBank);
    const learning = checked.version === 2 ? checked.learning : Learning.migrate(checked.history, legacyBank, now);
    const next = { ...state, history: checked.history, learning, reviewId: null, active: state.active?.status === 'active' ? state.active : null };
    const updates = [
      [KEYS.state, JSON.stringify(next)],
      [KEYS.goals, JSON.stringify(checked.goals)],
      [KEYS.bookmarks, JSON.stringify(checked.bookmarks.subjects)]
    ];
    let previous;
    try {
      if (!storage || typeof storage.setItem !== 'function' || typeof storage.removeItem !== 'function') throw new Error('Storage unavailable');
      previous = new Map(updates.map(([key]) => [key, storage.getItem(key)]));
    } catch { throw new Error('Chưa truy cập được bộ nhớ trình duyệt. Hãy cho phép lưu dữ liệu rồi thử lại.'); }
    const written = [];
    try {
      for (const [key, value] of updates) {
        if (value === previous.get(key)) continue;
        storage.setItem(key, value);
        written.push(key);
      }
    } catch {
      let rolledBack = true;
      // Undo only writes that succeeded, including removing keys absent before restore.
      for (const key of written.reverse()) {
        try { if (previous.get(key) === null) storage.removeItem(key); else storage.setItem(key, previous.get(key)); }
        catch { rolledBack = false; }
      }
      if (!rolledBack) throw new Error('Bộ nhớ bị chặn khi hoàn tác khôi phục. Hãy giữ trang và bản sao tiến độ, cho phép lưu dữ liệu rồi thử lại.');
      throw new Error('Chưa lưu được tiến độ; dữ liệu cũ đã được giữ lại. Hãy giải phóng bộ nhớ trình duyệt hoặc cho phép lưu dữ liệu rồi thử lại.');
    }
    return next;
  }
  const api = { MAX_BYTES, create, validate, restore };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StudyProgressBackup = api;
})(globalThis);
