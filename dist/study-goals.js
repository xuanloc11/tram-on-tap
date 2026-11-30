(function (root) {
  'use strict';
  const DEFAULT = { questions: 20, minutes: 15 };
  function validate(goal) {
    if (!goal || typeof goal !== 'object' || Array.isArray(goal) || Object.keys(goal).sort().join(',') !== 'minutes,questions' || !Number.isInteger(goal.questions) || goal.questions < 1 || goal.questions > 500 || !Number.isInteger(goal.minutes) || goal.minutes < 1 || goal.minutes > 240) throw new Error('Mục tiêu cần từ 1–500 câu và 1–240 phút mỗi ngày.');
  }
  function normalizeData(data) {
    if (!data || typeof data !== 'object' || Array.isArray(data) || ![Object.prototype, null].includes(Object.getPrototypeOf(data)) || Object.keys(data).length > 1000) throw new Error('Danh sách mục tiêu không hợp lệ hoặc vượt quá 1000 môn.');
    return Object.fromEntries(Object.entries(data).map(([id, goal]) => {
      if (!id.length || id.length > 200 || id.trim() !== id || /[\u0000-\u001f\u007f]/.test(id)) throw new Error('Mã môn học trong mục tiêu không hợp lệ.');
      validate(goal);
      return [id, { ...goal }];
    }));
  }
  function summarize(history, subject, now = Date.now()) {
    const date = new Date(now);
    if (!Number.isFinite(date.getTime())) throw new Error('Ngày thống kê không hợp lệ.');
    const start = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
    const end = new Date(date.getFullYear(), date.getMonth(), date.getDate()+1).getTime();
    const subjectId = typeof subject === 'string' ? subject : subject.id;
    let questions = 0, attempts = 0, milliseconds = 0;
    const ids = new Set();
    for (const a of history) {
      if (!a || a.status !== 'done' || a.subjectId !== subjectId || !Number.isFinite(a.finishedAt) || a.finishedAt < start || a.finishedAt >= end || a.finishedAt > date.getTime() || ids.has(a.id)) continue;
      ids.add(a.id); attempts++;
      questions += (a.questions || []).filter(q => Number.isInteger(a.answers?.[q.id]) && a.answers[q.id] >= 0 && a.answers[q.id] <= 3).length;
      if (Number.isFinite(a.startedAt)) milliseconds += Math.max(0, a.finishedAt - Math.max(start, a.startedAt));
    }
    return { date: `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`, questions, minutes: Math.floor(milliseconds/60000), attempts };
  }
  function createStore(storage) {
    const key = 'tram-on-tap-study-goals-v1';
    let goals = Object.create(null), error = null;
    try {
      const parsed = JSON.parse(storage?.getItem(key) || '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) for (const [id, goal] of Object.entries(parsed)) { validate(goal); goals[id] = { ...goal }; }
    } catch (e) { error = e; }
    function getGoal(subject) { return { ...(goals[typeof subject === 'string' ? subject : subject.id] || DEFAULT) }; }
    function setGoal(subject, goal) {
      validate(goal);
      const id = typeof subject === 'string' ? subject : subject?.id;
      if (typeof id !== 'string' || !id.length || id.length > 200) throw new Error('Môn học không hợp lệ.');
      goals[id] = { ...goal };
      try { if (!storage) throw new Error('Storage unavailable'); storage.setItem(key, JSON.stringify(goals)); error = null; } catch (e) { error = e; }
      return getGoal(id);
    }
    function exportData() { return Object.fromEntries(Object.entries(goals).map(([id, goal]) => [id, { ...goal }])); }
    return { getGoal, setGoal, exportData, summarize, get error() { return error; } };
  }
  function render({ history, subject, goal = DEFAULT, esc, now = Date.now() }) {
    validate(goal);
    const today = summarize(history, subject, now), complete = today.questions >= goal.questions && today.minutes >= goal.minutes;
    return `<section class="study-goal-card"><div class="study-goal-heading"><div><span class="eyebrow">MỖI NGÀY MỘT CHÚT</span><h2>Mục tiêu hôm nay</h2></div><span class="pill">${complete ? 'Đã đạt mục tiêu' : 'Tiếp tục từng bước'}</span></div><p>${esc(subject.name)} · ${today.attempts} lượt đã nộp hôm nay</p><div class="study-goal-meters">${[['questions','Câu đã trả lời'],['minutes','Phút theo thời gian bài làm']].map(([key,label]) => `<div><span>${label}</span><strong>${today[key]} / ${goal[key]}</strong><progress max="${goal[key]}" value="${Math.min(today[key],goal[key])}" aria-label="${label}: ${today[key]} trên ${goal[key]}"></progress></div>`).join('')}</div><p class="study-goal-note">Chỉ tính bài đã nộp hôm nay. Thời gian tính từ lúc bắt đầu bài, gồm cả lúc rời trang; bài qua đêm chỉ tính phần thời gian của hôm nay.</p><div class="study-goal-actions"><a href="#chapters" class="btn primary">Luyện tập hôm nay</a><button class="btn secondary" data-action="goal-edit">Đổi mục tiêu</button></div></section>`;
  }
  const api = { createStore, summarize, render, normalizeData };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StudyGoals = api;
})(globalThis);
