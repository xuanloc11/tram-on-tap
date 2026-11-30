(function (root) {
  'use strict';
  const E = typeof module !== 'undefined' && module.exports ? require('./engine.js') : root.QuizEngine;
  const L = typeof module !== 'undefined' && module.exports ? require('./library.js') : root.StudyLibrary;
  const VERSION = 1, ALGORITHM_VERSION = 1, INTERVALS = [1, 3, 7, 14, 30];
  const plain = value => value !== null && typeof value === 'object' && !Array.isArray(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
  const keys = (value, names) => plain(value) && Reflect.ownKeys(value).length === names.length && names.every(name => Object.hasOwn(value, name));
  const safeId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value) && !['__proto__', 'constructor', 'prototype'].includes(value);
  const text = (value, max) => typeof value === 'string' && value.length <= max && value.trim().length > 0;
  const validTime = value => Number.isFinite(value) && Number.isFinite(new Date(value).getTime());
  const counter = value => Number.isSafeInteger(value) && value >= 0;
  const dayOf = value => { const date = new Date(value); return [date.getFullYear(), date.getMonth() + 1, date.getDate()].join('-'); };
  const identity = (subjectId, question) => JSON.stringify([subjectId, question.id, question.question, question.options, question.answer]);
  const recordKeys = ['subjectId', 'id', 'question', 'options', 'answer', 'stage', 'lastReviewedAt', 'dueAt', 'correct', 'lastAdvancedDay', 'lastAttemptId', 'counters'];
  function validDay(value) {
    if (typeof value !== 'string') return false;
    const match = /^(-?\d{1,6})-(\d{1,2})-(\d{1,2})$/.exec(value);
    if (!match) return false;
    const [, year, month, day] = match.map(Number);
    const date = new Date(0); date.setUTCFullYear(year, month - 1, day);
    return Number.isFinite(date.getTime()) && [date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate()].join('-') === value;
  }
  function validContent(question) {
    return plain(question) && safeId(question.id) && text(question.question, 10000) && Array.isArray(question.options) && question.options.length === 4 && Array.from(question.options).every(option => text(option, 4000)) && new Set(question.options.map(option => option.trim())).size === 4 && Number.isInteger(question.answer) && question.answer >= 0 && question.answer < 4;
  }
  function empty() { return { version: VERSION, algorithmVersion: ALGORITHM_VERSION, historyMigrated: true, records: [] }; }
  function validate(value) {
    const message = 'Tiến độ học tập bền vững không hợp lệ hoặc dùng phiên bản chưa được hỗ trợ. Dữ liệu hiện có chưa được thay thế.';
    if (!keys(value, ['version', 'algorithmVersion', 'historyMigrated', 'records']) || value.version !== VERSION || value.algorithmVersion !== ALGORITHM_VERSION || value.historyMigrated !== true || !Array.isArray(value.records)) throw new Error(message);
    const result = empty(), seen = new Set();
    for (const record of value.records) {
      if (!keys(record, recordKeys) || !safeId(record.subjectId) || !validContent(record) || !Number.isInteger(record.stage) || record.stage < 0 || record.stage > INTERVALS.length || !validTime(record.lastReviewedAt) || !validTime(record.dueAt) || typeof record.correct !== 'boolean' || !text(record.lastAttemptId, 200) || !keys(record.counters, ['correct', 'wrong', 'unanswered', 'reviews'])) throw new Error(message);
      const c = record.counters, total = c.correct + c.wrong + c.unanswered;
      if (![c.correct, c.wrong, c.unanswered, c.reviews, total].every(counter) || c.reviews < 1 || c.reviews !== total) throw new Error(message);
      if (record.correct ? record.stage < 1 || record.stage > c.correct || !validDay(record.lastAdvancedDay) || record.dueAt <= record.lastReviewedAt : record.stage !== 0 || record.lastAdvancedDay !== null || record.dueAt !== record.lastReviewedAt || c.wrong + c.unanswered < 1) throw new Error(message);
      const key = identity(record.subjectId, record);
      if (seen.has(key)) throw new Error(message);
      seen.add(key);
      result.records.push({ ...record, options: [...record.options], counters: { ...c } });
    }
    return result;
  }
  function validateAttempt(value, legacyBank = [], now) {
    const message = 'Lịch sử cần bài đã nộp có câu hỏi, đáp án và thời điểm hợp lệ.';
    if (now !== undefined && !validTime(now)) throw new Error('Ngày chuyển tiến độ học tập không hợp lệ.');
    if (!plain(value) || value.status !== 'done' || !validTime(value.startedAt) || !validTime(value.finishedAt) || value.finishedAt < value.startedAt || (now !== undefined && value.finishedAt > now) || !text(value.id, 200) || !text(value.label, 1000) || !plain(value.answers) || !Array.isArray(value.flags) || value.flags.length > 200 || new Set(value.flags).size !== value.flags.length) throw new Error(message);
    for (const name of ['questionSnapshots', 'chapterSnapshots', 'chapterCounts']) {
      if (Object.hasOwn(value, name) && (!Array.isArray(value[name]) || value[name].length > 200)) throw new Error(message);
    }
    let attempt;
    try { attempt = E.upgradeAttempt(value, legacyBank); } catch { throw new Error(message); }
    if (!attempt || !E.isValidAttempt(attempt, legacyBank)) throw new Error(message);
    // Grade immutable snapshots, never the current edited/deleted question bank.
    L.validate({ version: 2, subjects: [{ id: attempt.subjectId, name: attempt.subjectName, chapters: attempt.chapterSnapshots }], questions: attempt.questionSnapshots, exams: [] });
    return attempt;
  }
  function nextDate(value, days) {
    const date = new Date(value);
    date.setDate(date.getDate() + days); date.setHours(0, 0, 0, 0);
    if (!validTime(date.getTime())) throw new Error('Ngày ôn tiếp theo nằm ngoài phạm vi được hỗ trợ.');
    return date.getTime();
  }
  function applyChecked(learning, attempt, lookup) {
    for (const question of attempt.questionSnapshots) {
      const key = identity(attempt.subjectId, question), previous = lookup.get(key);
      // Immutable completions form a per-content high-water mark; retries need no growing ID log.
      if (previous && (attempt.id === previous.lastAttemptId || attempt.finishedAt < previous.lastReviewedAt || (attempt.finishedAt === previous.lastReviewedAt && attempt.id <= previous.lastAttemptId))) continue;
      const correct = attempt.answers[question.id] === question.answer;
      const result = correct ? 'correct' : Object.hasOwn(attempt.answers, question.id) ? 'wrong' : 'unanswered';
      const counters = previous ? { ...previous.counters } : { correct: 0, wrong: 0, unanswered: 0, reviews: 0 };
      if (counters.reviews === Number.MAX_SAFE_INTEGER) throw new Error('Bộ đếm tiến độ học tập đã đạt giới hạn số nguyên an toàn.');
      counters[result]++; counters.reviews++;
      const day = dayOf(attempt.finishedAt);
      const stage = correct ? Math.min(INTERVALS.length, (previous?.stage || 0) + (previous?.lastAdvancedDay === day ? 0 : 1)) : 0;
      const record = {
        subjectId: attempt.subjectId, id: question.id, question: question.question, options: [...question.options], answer: question.answer,
        stage, lastReviewedAt: attempt.finishedAt, dueAt: correct ? nextDate(attempt.finishedAt, INTERVALS[stage - 1]) : attempt.finishedAt,
        correct, lastAdvancedDay: correct ? day : null, lastAttemptId: attempt.id, counters
      };
      if (previous) learning.records[previous.index] = record;
      else learning.records.push(record);
      // The transient index is never serialized or returned as part of a record.
      lookup.set(key, { ...record, index: previous ? previous.index : learning.records.length - 1 });
    }
  }
  const indexRecords = learning => new Map(learning.records.map((record, index) => [identity(record.subjectId, record), { ...record, index }]));
  function migrate(history, legacyBank = [], now = Date.now()) {
    if (!Array.isArray(history) || !validTime(now)) throw new Error('Lịch sử hoặc ngày chuyển tiến độ học tập không hợp lệ.');
    const attempts = [], seen = new Set();
    for (const value of history) {
      let attempt;
      try { attempt = validateAttempt(value, legacyBank, now); } catch { continue; }
      if (seen.has(attempt.id)) continue;
      seen.add(attempt.id); attempts.push(attempt);
    }
    // A stable ID tie-break makes replay deterministic even if history was reordered.
    attempts.sort((a, b) => a.finishedAt - b.finishedAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const learning = empty(), lookup = new Map();
    for (const attempt of attempts) applyChecked(learning, attempt, lookup);
    return validate(learning);
  }
  function applyAttempt(learning, attempt, legacyBank = []) {
    const next = validate(learning), checked = validateAttempt(attempt, legacyBank);
    applyChecked(next, checked, indexRecords(next));
    return next;
  }
  function get(learning, subjectId, question) {
    const checked = validate(learning);
    if (!safeId(subjectId) || !validContent(question)) throw new Error('Môn học hoặc nội dung câu hỏi không hợp lệ.');
    if (Object.hasOwn(question, 'subjectId') && question.subjectId !== subjectId) return null;
    const key = identity(subjectId, question);
    return checked.records.find(record => identity(record.subjectId, record) === key) || null;
  }
  function prepareAttempt(state, attempt, legacyBank = [], now = Date.now()) {
    if (!plain(state) || !Array.isArray(state.history)) throw new Error('Trạng thái làm bài không hợp lệ.');
    const checked = validateAttempt(attempt, legacyBank, now);
    const learning = Object.hasOwn(state, 'learning') ? validate(state.learning) : migrate(state.history, legacyBank, now);
    const history = [checked, ...state.history.filter(row => row.id !== checked.id)].slice(0, 50);
    return { ...state, active: checked, history, reviewId: checked.id, learning: applyAttempt(learning, checked, legacyBank) };
  }
  function commitAttempt({ storage, key = 'tram-on-tap-v1', state, attempt, legacyBank = [], now = Date.now() }) {
    const next = prepareAttempt(state, attempt, legacyBank, now);
    if (!storage || typeof storage.setItem !== 'function') throw new Error('Chưa truy cập được bộ nhớ trình duyệt.');
    storage.setItem(key, JSON.stringify(next));
    return next;
  }
  const api = { VERSION, ALGORITHM_VERSION, empty, validate, validateAttempt, migrate, applyAttempt, get, prepareAttempt, commitAttempt };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.StudyLearningState = api;
})(globalThis);
