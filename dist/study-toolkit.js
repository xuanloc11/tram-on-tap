(function (root) {
  'use strict';
  const common = typeof module !== 'undefined' && module.exports;
  const E = common ? require('./engine.js') : root.QuizEngine;
  const View = common ? require('./learning-view.js') : root.StudyLearningView;
  const KEY = 'tram-on-tap-toolkit-v1', MAX_BYTES = 2 * 1024 * 1024;
  const PINNABLE_TOOLS = new Set(['random', 'flash', 'recall', 'custom', 'notes', 'collections', 'focus', 'pomodoro', 'streak', 'activity', 'goal', 'trend', 'topics', 'levels', 'compare', 'calendar', 'csv', 'print', 'preferences', 'backup']);
  const clone = value => JSON.parse(JSON.stringify(value));
  const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
  const id = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
  const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max;
  const time = value => Number.isSafeInteger(value) && value >= 0 && value <= 8640000000000000;
  const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
  const fold = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
  function dayKey(value) { const d = new Date(value); return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-'); }
  function dayShift(value, days) { const d = new Date(value); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + days); return d.getTime(); }
  function newTimer(minutes = 25) { return { minutes, phase: 'focus', running: false, endsAt: null, remainingMs: minutes * 60000, cycles: 0 }; }
  function empty(now = Date.now()) {
    return { format: 'tram-on-tap-toolkit', version: 1, notes: [], collections: [], weeklyGoals: [], preferences: { theme: 'light', reading: 'normal', compact: false, pinnedTools: [] }, timers: { focus: newTimer(), pomodoro: newTimer() }, updatedAt: now };
  }
  function normalize(value) {
    const fail = () => { throw new Error('Bản sao bộ công cụ không hợp lệ. Dữ liệu hiện tại được giữ nguyên.'); };
    if (!plain(value) || value.format !== 'tram-on-tap-toolkit' || value.version !== 1 || !time(value.updatedAt) || !Array.isArray(value.notes) || value.notes.length > 200 || !Array.isArray(value.collections) || value.collections.length > 50 || !Array.isArray(value.weeklyGoals) || value.weeklyGoals.length > 1000 || !plain(value.preferences) || !plain(value.timers)) fail();
    const p = value.preferences;
    if (!['light', 'dark'].includes(p.theme) || !['normal', 'large'].includes(p.reading) || typeof p.compact !== 'boolean') fail();
    const pinnedTools = Object.hasOwn(p, 'pinnedTools') ? p.pinnedTools : [];
    if (!Array.isArray(pinnedTools) || pinnedTools.length > PINNABLE_TOOLS.size || new Set(pinnedTools).size !== pinnedTools.length || !Array.from(pinnedTools).every(tool => PINNABLE_TOOLS.has(tool))) fail();
    const result = empty(value.updatedAt);
    result.preferences = { theme: p.theme, reading: p.reading, compact: p.compact, pinnedTools: [...pinnedTools] };
    const seen = new Set();
    result.notes = value.notes.map(n => {
      if (!plain(n) || !id(n.id) || seen.has(n.id) || !id(n.subjectId) || !text(n.text, 2000) || !(n.questionId === null || id(n.questionId)) || !time(n.updatedAt)) fail();
      seen.add(n.id); return { id: n.id, subjectId: n.subjectId, questionId: n.questionId, text: n.text, updatedAt: n.updatedAt };
    });
    result.collections = value.collections.map(c => {
      if (!plain(c) || !id(c.id) || seen.has(c.id) || !id(c.subjectId) || !text(c.name, 100) || !Array.isArray(c.questionIds) || c.questionIds.length > 10000 || !c.questionIds.every(id) || new Set(c.questionIds).size !== c.questionIds.length) fail();
      seen.add(c.id); return { id: c.id, subjectId: c.subjectId, name: c.name, questionIds: [...c.questionIds] };
    });
    result.weeklyGoals = value.weeklyGoals.map(g => {
      if (!plain(g) || !id(g.subjectId) || seen.has('goal-' + g.subjectId) || !integer(g.target, 1, 500)) fail();
      seen.add('goal-' + g.subjectId); return { subjectId: g.subjectId, target: g.target };
    });
    for (const kind of ['focus', 'pomodoro']) {
      const t = value.timers[kind];
      if (!plain(t) || !integer(t.minutes, 1, 120) || (kind === 'pomodoro' && t.minutes !== 25) || !['focus', 'break'].includes(t.phase) || (kind === 'focus' && t.phase !== 'focus') || typeof t.running !== 'boolean' || !integer(t.remainingMs, 0, (t.phase === 'break' ? 5 : t.minutes) * 60000) || !integer(t.cycles, 0, 1000000) || (t.running ? !time(t.endsAt) : t.endsAt !== null)) fail();
      result.timers[kind] = { minutes: t.minutes, phase: t.phase, running: t.running, endsAt: t.endsAt, remainingMs: t.remainingMs, cycles: t.cycles };
    }
    if (new TextEncoder().encode(JSON.stringify(result)).byteLength > MAX_BYTES) fail();
    return result;
  }
  function advanceTimer(timer, kind, now) {
    const t = clone(timer);
    if (t.running && now >= t.endsAt) {
      if (kind === 'pomodoro' && t.phase === 'focus') {
        t.phase = 'break'; t.endsAt += 5 * 60000; t.remainingMs = 5 * 60000;
      }
      if (now >= t.endsAt) {
        t.running = false; t.endsAt = null;
        if (kind === 'pomodoro') { t.phase = 'focus'; t.remainingMs = 25 * 60000; t.cycles = Math.min(1000000, t.cycles + 1); }
        else { t.remainingMs = 0; t.cycles = Math.min(1000000, t.cycles + 1); }
      }
    }
    return t;
  }
  function createStore({ storage, key = KEY, now = Date.now() } = {}) {
    let data = empty(now), raw = null, error = null, blocked = false;
    try { if (!storage) throw Error(); raw = storage.getItem(key); if (raw !== null) data = normalize(JSON.parse(raw)); }
    catch { blocked = true; error = new Error('Không đọc được bộ công cụ đã lưu. Có thể tải dữ liệu gốc và khôi phục bản sao hợp lệ; dữ liệu cũ chưa bị ghi đè.'); }
    function commit(next, restore = false) {
      if (blocked && !restore) throw error;
      const checked = normalize({ ...next, updatedAt: Date.now() }), serialized = JSON.stringify(checked);
      try {
        if (!storage || storage.getItem(key) !== raw) throw new Error('Bộ công cụ đã thay đổi ở cửa sổ khác. Hãy tải lại trang trước khi lưu.');
        storage.setItem(key, serialized);
      } catch (caught) { throw new Error(caught.message || 'Không lưu được bộ công cụ. Dữ liệu trước đó được giữ nguyên.'); }
      data = checked; raw = serialized; blocked = false; error = null;
      return clone(data);
    }
    function update(change) { const next = clone(data); change(next); return commit(next); }
    function uniqueId(prefix) { return prefix + '-' + Date.now() + '-' + Math.random().toString(36).slice(2, 10); }
    function saveNote(subjectId, value, questionId = null, noteId = null) {
      if (!id(subjectId) || !text(value, 2000) || !(questionId === null || id(questionId))) throw new Error('Ghi chú cần nội dung từ 1 đến 2000 ký tự.');
      return update(next => {
        const note = { id: noteId || uniqueId('note'), subjectId, questionId, text: value.trim(), updatedAt: Date.now() };
        if (noteId) {
          const index = next.notes.findIndex(n => n.id === noteId && n.subjectId === subjectId);
          if (index < 0) throw new Error('Không tìm thấy ghi chú để sửa.');
          next.notes[index] = note;
        } else {
          if (next.notes.length >= 200) throw new Error('Đã có 200 ghi chú. Hãy xuất sao lưu và xóa ghi chú cũ trước khi thêm.');
          next.notes.unshift(note);
        }
      });
    }
    function saveCollection(subjectId, name, questionIds) {
      if (!id(subjectId) || !text(name, 100) || !Array.isArray(questionIds) || !questionIds.length || !questionIds.every(id)) throw new Error('Chọn câu hỏi và đặt tên bộ sưu tập (tối đa 100 ký tự).');
      return update(next => { if (next.collections.length >= 50) throw new Error('Tối đa 50 bộ sưu tập.'); next.collections.unshift({ id: uniqueId('collection'), subjectId, name: name.trim(), questionIds: [...new Set(questionIds)] }); });
    }
    function remove(kind, subjectId, itemId) { return update(next => { if (!['notes', 'collections'].includes(kind)) throw Error('Không hỗ trợ danh sách này.'); next[kind] = next[kind].filter(item => item.subjectId !== subjectId || item.id !== itemId); }); }
    function setWeeklyGoal(subjectId, target) {
      if (!id(subjectId) || !integer(target, 1, 500)) throw new Error('Mục tiêu tuần cần từ 1 đến 500 lượt.');
      return update(next => { next.weeklyGoals = [...next.weeklyGoals.filter(g => g.subjectId !== subjectId), { subjectId, target }]; });
    }
    function setPreferences(value) { return update(next => { next.preferences = { ...next.preferences, ...value }; }); }
    function timerAction(kind, action, minutes, at = Date.now()) {
      if (!['focus', 'pomodoro'].includes(kind) || !['start', 'pause', 'reset'].includes(action) || !time(at)) throw Error('Thao tác hẹn giờ không hợp lệ.');
      return update(next => {
        let t = advanceTimer(next.timers[kind], kind, at);
        if (action === 'reset') { const duration = kind === 'pomodoro' ? 25 : minutes; if (!integer(duration, 1, 120)) throw Error('Chọn từ 1 đến 120 phút.'); t = { ...newTimer(duration), cycles: t.cycles }; }
        if (action === 'pause' && t.running) { t.remainingMs = Math.max(0, t.endsAt - at); t.running = false; t.endsAt = null; }
        if (action === 'start' && !t.running) { if (t.remainingMs === 0) t.remainingMs = t.minutes * 60000; t.running = true; t.endsAt = at + t.remainingMs; }
        next.timers[kind] = t;
      });
    }
    function syncTimers(at = Date.now()) {
      const timers = {};
      for (const kind of ['focus', 'pomodoro']) timers[kind] = advanceTimer(data.timers[kind], kind, at);
      if (JSON.stringify(timers) !== JSON.stringify(data.timers)) commit({ ...data, timers });
    }
    function getTimer(kind, at = Date.now()) { const t = advanceTimer(data.timers[kind], kind, at); return { ...t, remainingMs: t.running ? Math.max(0, t.endsAt - at) : t.remainingMs }; }
    return { get data() { return clone(data); }, get error() { return error; }, get raw() { return raw; }, saveNote, saveCollection, remove, setWeeklyGoal, setPreferences, timerAction, syncTimers, getTimer, exportData: () => { if (blocked) throw error; return clone(data); }, importData: payload => commit(normalize(payload), true) };
  }
  function selectQuestions({ bank, subject, filters = {}, collections = [], bookmarks = [] }) {
    const saved = new Set(bookmarks);
    const collection = filters.collection ? collections.find(c => c.id === filters.collection && c.subjectId === subject.id) : null;
    const ids = new Set(collection?.questionIds || []);
    return bank.filter(q => q.subjectId === subject.id && (!filters.chapter || q.chapter === Number(filters.chapter)) && (!filters.level || (filters.level === '~none' ? !q.level : q.level === filters.level)) && (!filters.topic || (filters.topic === '~none' ? !q.topic : q.topic === filters.topic)) && (!filters.savedOnly || saved.has(q.id)) && (!filters.collection || ids.has(q.id)) && (!filters.query || fold([q.question, q.topic, q.explanation, q.source, ...q.options].join(' ')).includes(fold(filters.query))));
  }
  function customAttempt({ bank, subject, count, durationMinutes, seed, now = Date.now(), previousIds = [] }) {
    if (!integer(count, 1, 200) || !integer(durationMinutes, 1, 180)) throw Error('Đề cần 1–200 câu và thời gian 1–180 phút.');
    const pool = bank.filter(q => q.subjectId === subject.id);
    if (pool.length < count) throw Error('Bộ lọc chỉ có ' + pool.length + ' câu. Hãy giảm số câu hoặc mở rộng bộ lọc.');
    const random = E.rng(seed);
    let shuffled = E.shuffle(pool, random);
    shuffled = [...shuffled.filter(q => !previousIds.includes(q.id)), ...shuffled.filter(q => previousIds.includes(q.id))].slice(0, count);
    const allocations = subject.chapters.map(c => ({ chapterId: c.id, count: shuffled.filter(q => q.chapter === c.id).length })).filter(c => c.count);
    const attempt = E.makeAttempt(shuffled, { seed, now, subjectId: subject.id, subjectName: subject.name, chapters: subject.chapters, chapterCounts: allocations, durationMinutes, label: 'Đề tùy chỉnh · ' + count + ' câu', mode: 'exam' });
    // The snapshots and allocations are sufficient to retry and back up this exam without a saved exam definition.
    return attempt;
  }
  function summarize({ bank, history = [], learning, subject, now = Date.now() }) {
    const questions = bank.filter(q => q.subjectId === subject.id);
    let rows = null;
    try { rows = View.project({ bank, subject, learning, now }); } catch {}
    const candidates = [...new Map(history.filter(a => a && a.subjectId === subject.id && a.status === 'done' && time(a.finishedAt) && a.finishedAt <= now).map(a => [a.id, a])).values()].sort((a,b) => b.finishedAt - a.finishedAt);
    const graded = candidates.map(a => { try { return { attempt: a, grade: E.grade(a, questions) }; } catch { return null; } }).filter(Boolean);
    const attempts = graded.map(row => row.attempt);
    const monday = new Date(dayShift(now, 0)); monday.setDate(monday.getDate() - (monday.getDay() + 6) % 7);
    const days = Array.from({ length: 28 }, (_, i) => { const at = dayShift(now, i - 27), key = dayKey(at); const done = attempts.filter(a => dayKey(a.finishedAt) === key); return { key, count: done.length, questions: done.reduce((sum, a) => sum + a.questions.length, 0) }; });
    const dates = new Set(attempts.map(a => dayKey(a.finishedAt)));
    let streak = 0, start = dates.has(dayKey(now)) ? 0 : -1;
    while (streak < 366 && dates.has(dayKey(dayShift(now, start - streak)))) streak++;
    function group(field, fallback) {
      return [...new Set(questions.map(q => q[field] || fallback))].map(label => {
        const groupRows = rows?.filter(r => (r.question[field] || fallback) === label);
        const total = questions.filter(q => (q[field] || fallback) === label).length;
        const reviewed = groupRows?.filter(r => r.reviewed).length ?? null, correct = groupRows?.filter(r => r.correct === true).length ?? null;
        return { label, total, reviewed, correct, accuracy: reviewed ? Math.round(correct / reviewed * 100) : null };
      }).sort((a,b) => (a.accuracy ?? 101) - (b.accuracy ?? 101) || b.total - a.total);
    }
    return { total: questions.length, rows, available: rows !== null, attempts: graded, days, streak, todayStudied: dates.has(dayKey(now)), weekCount: attempts.filter(a => a.finishedAt >= monday.getTime()).length, weekStart: dayKey(monday), correct: rows?.filter(r => r.correct === true).length ?? null, topics: group('topic', 'Chưa có chủ đề'), levels: group('level', 'Chưa phân loại') };
  }
  function csv(history, bank, subject) {
    const cell = value => { let s = String(value ?? ''); if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
    const rows = [['Môn học', 'Bài làm', 'Ngày nộp (ISO)', 'Chế độ', 'Số câu', 'Đúng', 'Bỏ trống', 'Điểm / 10']];
    for (const a of history.filter(a => a && a.status === 'done' && a.subjectId === subject.id && time(a.finishedAt)).sort((a,b) => b.finishedAt-a.finishedAt)) { let g; try { g = E.grade(a, bank); } catch { continue; } rows.push([a.subjectName, a.label, new Date(a.finishedAt).toISOString(), a.mode, a.questions.length, g.correct, g.unanswered, g.score.toFixed(2)]); }
    return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n');
  }
  function calendar({ subject, due = [], now = Date.now() }) {
    const escaped = value => String(value).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/;/g, '\\;').replace(/,/g, '\\,');
    const stamp = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//TramOnTap//LichOnTap//VI', 'CALSCALE:GREGORIAN'];
    function add(date, key, title, description) {
      const d = new Date(date + 'T12:00:00'); d.setDate(d.getDate() + 1);
      const end = dayKey(d).replace(/-/g, '');
      lines.push('BEGIN:VEVENT', 'UID:' + escaped(subject.id + '-' + key + '@tram-on-tap'), 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + date.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + end, 'SUMMARY:' + escaped(title), 'DESCRIPTION:' + escaped(description), 'END:VEVENT');
    }
    if (subject.examDate) add(subject.examDate, 'exam-' + subject.examDate, 'Kiểm tra · ' + subject.name, 'Ngày kiểm tra đã đặt trong Trạm ôn tập.');
    for (const day of due) if (day.count > 0) add(day.key, 'review-' + day.key, 'Ôn ' + day.count + ' câu · ' + subject.name, 'Lịch theo tiến độ hiện tại. Những lượt học tiếp theo có thể thay đổi số câu.');
    lines.push('END:VCALENDAR');
    // iCalendar content lines are folded at 75 UTF-8 bytes without splitting a Unicode code point.
    return lines.map(line => { let part = '', size = 0, result = ''; for (const char of line) { const bytes = new TextEncoder().encode(char).length; if (size + bytes > 75) { result += part + '\r\n'; part = ' '; size = 1; } part += char; size += bytes; } return result + part; }).join('\r\n') + '\r\n';
  }
  function countdown(examDate, now = Date.now()) {
    if (!examDate) return null;
    const exam = new Date(examDate + 'T12:00:00'), current = new Date(now);
    return Math.round((Date.UTC(exam.getFullYear(), exam.getMonth(), exam.getDate()) - Date.UTC(current.getFullYear(), current.getMonth(), current.getDate())) / 86400000);
  }
  const api = { KEY, MAX_BYTES, empty, normalize, createStore, fold, dayKey, dayShift, selectQuestions, customAttempt, summarize, csv, calendar, countdown, advanceTimer };
  if (common) module.exports = api; else root.StudyToolkit = api;
})(globalThis);
