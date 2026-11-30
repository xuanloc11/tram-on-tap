(function (root) {
  'use strict';
  const commonJS = typeof module !== 'undefined' && module.exports;
  const E = commonJS ? require('./engine.js') : root.QuizEngine;
  const Learning = commonJS ? require('./learning-state.js') : root.StudyLearningState;
  const Schedule = commonJS ? require('./review-schedule.js') : root.StudyReviewSchedule;
  const DEFAULT_SETTINGS = Object.freeze({ durationMinutes: 15, newShare: 30 });
  const QUESTIONS_PER_MINUTE = 1;
  const copy = value => JSON.parse(JSON.stringify(value));
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const identity = question => JSON.stringify([question.subjectId, question.id, question.question, question.options, question.answer]);
  const compareText = (a, b) => a < b ? -1 : a > b ? 1 : 0;
  const validTime = value => Number.isSafeInteger(value) && Number.isFinite(new Date(value).getTime());

  function validateSettings(value) {
    if (!E.isValidTodaySettings(value)) throw new Error('Chọn 5, 15 hoặc 30 phút và tỷ lệ câu chưa gặp là số nguyên từ 0 đến 100%.');
    return { durationMinutes: value.durationMinutes, newShare: value.newShare };
  }

  function subjectQuestions(bank, subject) {
    if (!Array.isArray(bank) || !subject || typeof subject.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(subject.id) || ['__proto__', 'constructor', 'prototype'].includes(subject.id) || !Array.isArray(subject.chapters)) throw new Error('Môn học hoặc ngân hàng cho lượt Hôm nay không hợp lệ.');
    const questions = new Map();
    for (const q of bank) {
      if (!q || q.subjectId !== subject.id) continue;
      const previous = questions.get(q.id);
      if (previous && JSON.stringify([previous.chapter, previous.question, previous.options, previous.answer]) !== JSON.stringify([q.chapter, q.question, q.options, q.answer])) throw new Error('Mã câu hỏi bị trùng với nội dung hoặc chương khác.');
      if (!previous) questions.set(q.id, q);
    }
    const result = [...questions.values()];
    if (subject.chapters.length) E.validateBank(result, subject.chapters, 0);
    else if (result.length) throw new Error('Câu hỏi cần thuộc một chương của môn học.');
    return result;
  }

  function learningFor(context, bank, now) {
    // Presence is deliberate: a corrupt durable state must never fall back to history.
    return Object.hasOwn(context, 'learning') ? Learning.validate(context.learning) : Learning.migrate(context.history || [], bank, now);
  }

  function rank(key, seed) {
    let value = (2166136261 ^ seed) >>> 0;
    for (let i = 0; i < key.length; i++) value = Math.imul(value ^ key.charCodeAt(i), 16777619) >>> 0;
    return value;
  }

  function mixed(rows, seed) {
    const groups = new Map();
    const compare = (a, b) => (a.row.dueAt ?? 0) - (b.row.dueAt ?? 0) || (seed === undefined ? 0 : a.rank - b.rank) || compareText(a.key, b.key);
    for (const row of rows) {
      const key = identity(row.question), item = { row, key, rank: seed === undefined ? 0 : rank(key, seed) };
      if (!groups.has(row.question.chapter)) groups.set(row.question.chapter, []);
      groups.get(row.question.chapter).push(item);
    }
    const chapters = [...groups.values()].map(group => group.sort(compare)).sort((a, b) => compare(a[0], b[0]));
    const result = [];
    // Oldest due first within each chapter, one question per chapter per round.
    for (let index = 0; result.length < rows.length; index++) for (const group of chapters) if (index < group.length) result.push(group[index].row);
    return result;
  }

  /** Pure selection. `learning`, when present, is authoritative; otherwise history is migrated in memory.
   * Categories are ordered dueWrong, dueOther, unseen. New-question places are rounded to the nearest
   * whole question; a shortage in either eligible pool is filled from the other, even at 0% or 100%.
   * Upcoming questions are never selected. Duplicate IDs with conflicting content are rejected.
   */
  function select(context) {
    const { bank, subject, now = Date.now(), seed, durationMinutes = DEFAULT_SETTINGS.durationMinutes, newShare = DEFAULT_SETTINGS.newShare } = context;
    const settings = validateSettings({ durationMinutes, newShare });
    if (!validTime(now) || (seed !== undefined && (!Number.isInteger(seed) || seed < 0 || seed > 4294967295)) || (Object.hasOwn(context, 'history') && !Array.isArray(context.history))) throw new Error('Ngày, lịch sử hoặc mã trộn của lượt Hôm nay không hợp lệ.');
    const questions = subjectQuestions(bank, subject);
    const data = Schedule.summarize({ bank: questions, subject, now, learning: learningFor(context, bank, now) });
    const wrong = mixed(data.questions.filter(row => row.due && row.correct === false), seed);
    const other = mixed(data.questions.filter(row => row.due && row.correct !== false), seed);
    const unseen = mixed(data.questions.filter(row => row.lastReviewedAt === null), seed);
    const estimatedCount = Math.min(E.TODAY_LIMIT, settings.durationMinutes * QUESTIONS_PER_MINUTE);
    const requestedUnseen = Math.round(estimatedCount * settings.newShare / 100);
    const dueCount = Math.min(estimatedCount - Math.min(requestedUnseen, unseen.length), wrong.length + other.length);
    const unseenCount = Math.min(estimatedCount - dueCount, unseen.length);
    const dueWrong = wrong.slice(0, dueCount), dueOther = other.slice(0, dueCount - dueWrong.length), fresh = unseen.slice(0, unseenCount);
    const selected = [...dueWrong, ...dueOther, ...fresh].map(row => copy(row.question));
    return {
      settings, questions: selected, questionIds: selected.map(q => q.id),
      categories: { dueWrong: dueWrong.map(row => row.question.id), dueOther: dueOther.map(row => row.question.id), unseen: fresh.map(row => row.question.id) },
      counts: { total: selected.length, due: dueWrong.length + dueOther.length, dueWrong: dueWrong.length, dueOther: dueOther.length, unseen: fresh.length },
      available: { total: data.total, eligible: data.due + data.unseen, due: data.due, dueWrong: wrong.length, dueOther: other.length, unseen: data.unseen, upcoming: data.upcoming },
      estimate: { questionsPerMinute: QUESTIONS_PER_MINUTE, estimatedCount, maxQuestions: E.TODAY_LIMIT, requestedUnseen, selectedCount: selected.length, shortfall: estimatedCount - selected.length },
      nextDueAt: data.nextDueAt
    };
  }

  function checkedAttempt(attempt) {
    if (!attempt || attempt.mode !== 'today' || !E.isValidAttempt(attempt, [])) throw new Error('Lượt Hôm nay đang lưu không hợp lệ.');
  }

  function checkClock(attempt, now) {
    if (!validTime(now) || now < attempt.startedAt || now - attempt.startedAt < attempt.today.elapsedMs || (!attempt.today.paused && now < attempt.today.runningSince)) throw new Error('Thời điểm của lượt Hôm nay không hợp lệ hoặc sớm hơn thời gian đã lưu.');
  }

  function elapsed(attempt, now = Date.now()) {
    checkedAttempt(attempt);
    if (attempt.status === 'done') return attempt.today.elapsedMs;
    checkClock(attempt, now);
    const result = attempt.today.elapsedMs + (attempt.today.paused ? 0 : now - attempt.today.runningSince);
    if (!Number.isSafeInteger(result)) throw new Error('Thời gian đã học vượt quá giới hạn được hỗ trợ.');
    return result;
  }

  function pause(attempt, now = Date.now()) {
    checkedAttempt(attempt);
    if (attempt.status !== 'active') throw new Error('Lượt Hôm nay đã hoàn thành.');
    const elapsedMs = elapsed(attempt, now);
    return { ...copy(attempt), today: { ...attempt.today, paused: true, elapsedMs, runningSince: null } };
  }

  function resume(attempt, now = Date.now()) {
    checkedAttempt(attempt);
    if (attempt.status !== 'active') throw new Error('Lượt Hôm nay đã hoàn thành.');
    checkClock(attempt, now);
    // Repeated resume must not move the clock forward and lose running time.
    return { ...copy(attempt), today: { ...attempt.today, paused: false, runningSince: attempt.today.paused ? now : attempt.today.runningSince } };
  }

  /** Only an explicit finish calls this. It changes no history, learning, library, or storage. */
  function complete(attempt, now = Date.now()) {
    const result = { ...pause(attempt, now), status: 'done', finishedAt: now, reason: 'manual' };
    checkedAttempt(result);
    return result;
  }

  /** A pure result preview; applying the completion to a detached learning copy is idempotent.
   * Callers may pass learning from immediately before or after their explicit completion commit.
   */
  function completionSummary(context) {
    const { attempt, bank = [], now = attempt?.finishedAt } = context;
    checkedAttempt(attempt);
    if (attempt.status !== 'done' || !validTime(now) || now < attempt.finishedAt || (Object.hasOwn(context, 'history') && !Array.isArray(context.history))) throw new Error('Chỉ tổng kết lượt Hôm nay đã hoàn thành ở thời điểm hợp lệ.');
    const subject = context.subject || { id: attempt.subjectId, name: attempt.subjectName, chapters: attempt.chapterSnapshots };
    if (subject.id !== attempt.subjectId) throw new Error('Môn học của tổng kết không khớp lượt Hôm nay.');
    const questions = subjectQuestions(bank, subject);
    const learning = Object.hasOwn(context, 'learning') ? Learning.applyAttempt(context.learning, attempt, bank) : Learning.migrate([...(context.history || []), attempt], bank, now);
    const schedule = Schedule.summarize({ bank: questions, subject, now, learning });
    const grade = E.grade(attempt, []);
    return {
      total: grade.rows.length, answered: grade.rows.length - grade.unanswered, correct: grade.correct,
      wrong: grade.rows.length - grade.correct - grade.unanswered, unanswered: grade.unanswered, score: grade.score,
      elapsedMs: elapsed(attempt), durationMinutes: attempt.today.durationMinutes, newShare: attempt.today.newShare,
      remainingDue: schedule.due, remainingUnseen: schedule.unseen, upcoming: schedule.upcoming, nextDueAt: schedule.nextDueAt
    };
  }

  function dateLabel(value, esc) {
    if (value === null) return '';
    const date = new Date(value);
    return `<time datetime="${esc(date.toISOString())}">${esc(date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }))}</time>`;
  }

  function renderActive(active, now, esc) {
    const milliseconds = elapsed(active, now), minutes = Math.floor(milliseconds / 60000), seconds = String(Math.floor(milliseconds / 1000) % 60).padStart(2, '0');
    return `<section class="today-session-active" aria-labelledby="today-active-title">
      <div><span class="pill">${active.today.paused ? 'Đang tạm dừng' : 'Đang học'}</span><h2 id="today-active-title">Tiếp tục lượt Hôm nay</h2><p>${esc(active.subjectName)} · ${Object.keys(active.answers).length}/${active.questions.length} câu đã trả lời · Đã học ${minutes}:${seconds}</p><p>Câu trả lời và vị trí đang học đã được giữ lại. Tiếp tục đúng môn của lượt này.</p></div>
      <div class="today-session-actions"><button type="button" class="btn primary" data-action="today-resume" data-subject="${esc(active.subjectId)}">Tiếp tục học</button>${active.today.paused ? '' : '<button type="button" class="btn secondary" data-action="today-pause">Tạm dừng</button>'}</div>
    </section>`;
  }

  function render(context) {
    const { bank, subject, history = [], settings = DEFAULT_SETTINGS, active = null, now = Date.now(), esc = escape } = context;
    const checked = validateSettings(settings);
    const selection = select({ bank, history, subject, now, ...checked, ...(Object.hasOwn(context, 'learning') ? { learning: context.learning } : {}) });
    const hasActive = active?.status === 'active', todayActive = hasActive && active.mode === 'today';
    const disabled = selection.counts.total === 0;
    const next = dateLabel(selection.nextDueAt, esc);
    const empty = selection.available.eligible ? '' : `<section class="today-session-empty" aria-labelledby="today-empty-title"><h2 id="today-empty-title">${selection.available.total ? 'Bạn đã ôn hết câu đến hạn' : 'Môn học này chưa có câu hỏi'}</h2><p>${selection.available.total ? `Hiện không có câu đến hạn hoặc câu chưa gặp.${next ? ` Ngày ôn tiếp theo: ${next}.` : ''} Hãy quay lại theo lịch ôn.` : 'Thêm câu hỏi để bắt đầu một lượt học ngắn theo thời gian của bạn.'}</p><a href="${selection.available.total ? '#review' : '#manage-questions'}" class="btn secondary">${selection.available.total ? 'Xem lịch ôn tập' : 'Thêm câu hỏi'}</a></section>`;
    return `<section class="today-session-page" aria-labelledby="today-title">
      <div class="page-heading today-session-heading"><div><div class="eyebrow">MỖI NGÀY MỘT CHÚT</div><h1 id="today-title" tabindex="-1">Hôm nay</h1><p class="page-sub">${esc(subject.name || subject.id)} · Một lượt học vừa với thời gian của bạn</p></div></div>
      ${todayActive ? renderActive(active, now, esc) : hasActive ? '<section class="today-session-active"><div><h2>Bạn còn một bài đang làm</h2><p>Tiếp tục bài đang làm, hoặc xác nhận thay thế khi bắt đầu lượt Hôm nay mới.</p></div><button type="button" class="btn primary" data-action="resume">Tiếp tục bài đang làm</button></section>' : ''}
      ${empty}
      <div class="today-session-layout">
        <form id="today-form" class="today-session-settings" aria-labelledby="today-settings-title" data-subject="${esc(subject.id)}">
          <h2 id="today-settings-title">${hasActive ? 'Cài đặt cho lượt tiếp theo' : 'Chuẩn bị lượt học'}</h2>
          <div class="today-session-field"><label for="today-duration">Bạn có bao nhiêu phút?</label><select id="today-duration" name="durationMinutes" aria-describedby="today-estimate">${E.TODAY_DURATIONS.map(duration => `<option value="${duration}"${duration === checked.durationMinutes ? ' selected' : ''}>${duration} phút</option>`).join('')}</select></div>
          <div class="today-session-field"><label for="today-new-share">Tỷ lệ câu chưa gặp (%)</label><input id="today-new-share" name="newShare" type="number" min="0" max="100" step="1" required value="${checked.newShare}" aria-describedby="today-share-hint"><p id="today-share-hint">Dành một phần lượt học cho câu mới. Nếu một nhóm thiếu câu, lấy thêm từ nhóm còn lại, kể cả khi chọn 0% hoặc 100%.</p></div>
          <p id="today-estimate" class="today-session-estimate" role="status">Ước tính ${selection.estimate.estimatedCount} câu cho ${checked.durationMinutes} phút, khoảng 1 câu/phút. Đây là ước tính, không phải giới hạn thời gian; bài không tự nộp.</p>
          <button id="today-start" type="submit" class="btn primary"${disabled ? ' disabled' : ''}>Bắt đầu ${selection.counts.total} câu</button>
          ${hasActive ? '<p class="today-session-note">Cài đặt mới áp dụng cho lượt tiếp theo. Bắt đầu lượt mới cần xác nhận thay thế bài đang làm.</p>' : ''}
        </form>
        <section class="today-session-preview" aria-labelledby="today-preview-title"><h2 id="today-preview-title">Lượt học dự kiến</h2>
          <dl class="today-session-counts"><div><dt>Câu sẽ học</dt><dd>${selection.counts.total}</dd></div><div><dt>Câu đến hạn</dt><dd>${selection.counts.due}</dd></div><div><dt>Câu chưa gặp</dt><dd>${selection.counts.unseen}</dd></div></dl>
          <p>Trong ${selection.counts.due} câu đến hạn có ${selection.counts.dueWrong} câu sai hoặc bỏ trống cần ôn lại.</p>
          ${selection.estimate.shortfall ? `<p>Hiện có ${selection.counts.total}/${selection.estimate.estimatedCount} câu theo ước tính. Lượt học chỉ lấy câu đến hạn hoặc chưa gặp.</p>` : ''}
          <p>Ưu tiên câu sai hoặc bỏ trống đến hạn, rồi các câu đến hạn khác. Các chương được xen kẽ trong từng nhóm; câu chưa đến hạn sẽ chờ đúng lịch.</p>
          <p class="today-session-note">Ngân hàng hiện có ${selection.available.due} câu đến hạn, ${selection.available.unseen} câu chưa gặp và ${selection.available.upcoming} câu chưa đến hạn.</p>
        </section>
      </div>
      <aside class="today-session-guidance" aria-labelledby="today-guidance-title"><h2 id="today-guidance-title">Học theo nhịp của bạn</h2><p>Chọn Tạm dừng khi cần nghỉ, rồi tiếp tục từ câu đang học. Thời gian chỉ dừng khi bạn tạm dừng; tải lại trang vẫn giữ lượt học. Tiến độ và lịch ôn chỉ thay đổi khi bạn chọn Hoàn thành.</p></aside>
    </section>`;
  }

  const api = { DEFAULT_SETTINGS, QUESTIONS_PER_MINUTE, validateSettings, select, elapsed, pause, resume, complete, completionSummary, render };
  if (commonJS) module.exports = api; else root.StudyTodaySession = api;
})(globalThis);
