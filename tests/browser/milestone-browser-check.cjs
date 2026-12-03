const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { setTimeout: delay } = require('node:timers/promises');
const { createServer } = require('../../server.cjs');

// Run AFTER app integration: node tests/browser/milestone-browser-check.cjs
// No dependencies are installed. Chrome must be installed (or supplied with CHROME_PATH).
// Browser storage, server data, downloads and screenshots use an owned OS-temp directory.
// This suite never opens the repository's data/, credentials/ or .opencode/ directories.
const ROOT = PROJECT_ROOT;
const NOW = Date.UTC(2026, 10, 30, 18);
const CLOCK_KEY = 'milestone-browser-clock';
const WIDTHS = [320, 375, 414, 768, 1024, 1280, 1440];
const KEYS = {
  state: 'tram-on-tap-v1', library: 'tram-on-tap-library-v2',
  goals: 'tram-on-tap-study-goals-v1', bookmarks: 'tram-on-tap-bookmarks-v1'
};
const S = Object.freeze({
  home: 'main .today-home-cta[href="#today"]', today: '#today-form',
  duration: '#today-form [name="durationMinutes"]', share: '#today-form [name="newShare"]',
  estimate: '#today-estimate', preview: '.today-session-counts dd', start: '#today-start',
  subject: '#subject-select', question: '#question-title', answers: 'input[name="answer"]',
  pause: '[data-action="today-pause"]', resume: '[data-action="today-resume"]',
  paused: 'main .today-paused', flag: '[data-action="flag"]', next: '[data-action="next"]',
  submit: '[data-action="submit"]', dialog: '#confirm-dialog[open]',
  confirm: '#confirm-dialog button[value="submit"]', cancel: '#confirm-dialog button[value="cancel"]',
  summary: 'main .today-result-summary', score: '.score-circle strong',
  export: '[data-manage-action="export-progress"]', import: 'input[name="progress-backup"]',
  importSubmit: 'form[data-manage-form="import-progress"] button[type="submit"]'
});
const copy = value => JSON.parse(JSON.stringify(value));
const ids = questions => questions.map(q => q.id);
const jump = index => `[data-action="jump"][data-index="${index}"]`;
const practice = chapter => `[data-action="practice"][data-chapter="${chapter}"]`;

async function awaitIntegration() {
  const timeout = Number(process.env.MILESTONE_READY_TIMEOUT_MS || 120_000);
  assert(Number.isSafeInteger(timeout) && timeout >= 0, 'MILESTONE_READY_TIMEOUT_MS must be a nonnegative integer');
  const deadline = Date.now() + timeout;
  let missing = [];
  do {
    const [html, app] = await Promise.all([
      fs.readFile(path.join(ROOT, 'dist', 'index.html'), 'utf8'),
      fs.readFile(path.join(ROOT, 'dist', 'app.js'), 'utf8')
    ]);
    missing = [
      ['index.html: learning-state.js', html.includes('learning-state.js')],
      ['index.html: today-session.js', html.includes('today-session.js')],
      ['app.js: StudyLearningState', app.includes('StudyLearningState')],
      ['app.js: StudyTodaySession', app.includes('StudyTodaySession')],
      ['app.js: home CTA', app.includes('today-home-cta')],
      ['app.js: pause handler', app.includes('today-pause')],
      ['app.js: completion summary', app.includes('today-result-summary')]
    ].filter(([, ready]) => !ready).map(([label]) => label);
    if (!missing.length) return;
    if (Date.now() >= deadline) break;
    await delay(Math.min(250, Math.max(1, deadline - Date.now())));
  } while (Date.now() <= deadline);
  throw new Error('Today integration is not ready; run after the main agent finishes. Missing: ' + missing.join(', '));
}

function buildFixture(now) {
  const E = globalThis.QuizEngine, L = globalThis.StudyLibrary, Learning = globalThis.StudyLearningState;
  if (!E || !L || !Learning || !globalThis.StudyTodaySession) throw new Error('Today and learning modules must be loaded by index.html');
  const injection = '<img data-milestone-injection src=x onerror="globalThis.__milestoneInjected=1">';
  const primary = { id: 'milestone-primary', name: 'Hôm nay ' + injection, code: 'TODAY', chapters: [
    { id: 1, title: 'Chương một ' + injection, short: 'Một', color: 'sage' },
    { id: 2, title: 'Chương hai', short: 'Hai', color: 'blue' }
  ] };
  const secondary = { id: 'milestone-secondary', name: 'Môn thứ hai', code: 'TWO', chapters: [
    { id: 1, title: 'Chương một môn thứ hai', short: 'Phụ một' },
    { id: 2, title: 'Chương hai môn thứ hai', short: 'Phụ hai' }
  ] };
  const emptySubject = { id: 'milestone-empty', name: 'Môn chưa có câu hỏi', chapters: [] };
  const questions = [primary, secondary].flatMap(subject => subject.chapters.flatMap(chapter =>
    Array.from({ length: 40 }, (_, index) => ({
      id: `${subject.id}-c${chapter.id}-q${String(index + 1).padStart(2, '0')}`,
      subjectId: subject.id, chapter: chapter.id, question: `Câu ${chapter.id}.${index + 1} · ${injection}`,
      options: ['Đáp án A ' + injection, 'Đáp án B & <nội dung>', 'Đáp án C "trích dẫn"', "Đáp án D 'cuối'"],
      answer: index % 4, explanation: 'Giải thích ' + injection, source: 'Nguồn ' + injection
    }))));
  const exams = [primary, secondary].map(subject => ({
    id: subject.id + '-exam', subjectId: subject.id, name: 'Đề kiểm tra ' + subject.code,
    durationMinutes: 45, seed: 20261130, chapterCounts: [{ chapterId: 1, count: 6 }, { chapterId: 2, count: 6 }]
  }));
  const library = { version: 2, subjects: [primary, secondary, emptySubject], questions, exams };
  L.validate(library);
  const date = new Date(now);
  const at = (offset, hour = 10) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset, hour).getTime();
  const pool = questions.filter(q => q.subjectId === primary.id);
  const wrong = [], dueOther = [], upcoming = [], unseen = [], attempts = [];
  let seed = 10_000;
  function completed(q, finishedAt, response) {
    const a = E.makeAttempt([q], {
      seed: ++seed, mode: 'practice', chapter: q.chapter, now: finishedAt - 60_000,
      subjectId: primary.id, subjectName: primary.name, chapters: primary.chapters, label: 'Lịch sử ' + seed
    });
    a.status = 'done'; a.finishedAt = finishedAt;
    if (response !== 'blank') a.answers[q.id] = response === 'wrong' ? (q.answer + 1) % 4 : q.answer;
    if (!E.isValidAttempt(a, [])) throw new Error('Invalid fixture attempt');
    return a;
  }
  for (const chapter of primary.chapters) {
    const rows = pool.filter(q => q.chapter === chapter.id);
    for (const [index, q] of rows.entries()) {
      if (index < 6) { wrong.push(q.id); attempts.push(completed(q, at(-8 + index), index % 2 ? 'blank' : 'wrong')); }
      else if (index < 12) { dueOther.push(q.id); attempts.push(completed(q, at(-20 + index), 'correct')); }
      else if (index < 16) { upcoming.push(q.id); attempts.push(completed(q, at(0), 'correct')); }
      else unseen.push(q.id);
    }
  }
  const learning = Learning.migrate(attempts, [], now);
  // Retain only upcoming attempts. Due progress must come from learning, not replaying these rows.
  const history = attempts.filter(a => upcoming.includes(a.questions[0].id)).sort((a, b) => b.finishedAt - a.finishedAt);
  const goals = { [primary.id]: { questions: 17, minutes: 23 }, [secondary.id]: { questions: 29, minutes: 31 } };
  const bookmarks = { [primary.id]: [pool[0].id], [secondary.id]: [questions.find(q => q.subjectId === secondary.id).id] };
  return {
    now, tomorrow: at(1, 0), library, primary, secondary, emptySubject, wrong, dueOther, upcoming, unseen, goals, bookmarks,
    state: { active: null, history, reviewId: null, subjectId: primary.id, learning, todaySettings: {} }
  };
}

async function installClock(context) {
  await context.addInitScript(({ now, key }) => {
    const NativeDate = globalThis.Date;
    let saved;
    try { saved = Number(sessionStorage.getItem(key)); } catch {}
    const clock = { now: Number.isSafeInteger(saved) && saved > 0 ? saved : now };
    function FixedDate(...args) {
      if (!new.target) return new NativeDate(clock.now).toString();
      return Reflect.construct(NativeDate, args.length ? args : [clock.now], new.target);
    }
    Object.setPrototypeOf(FixedDate, NativeDate);
    FixedDate.prototype = NativeDate.prototype;
    FixedDate.now = () => clock.now;
    globalThis.Date = FixedDate;
    globalThis.__milestoneClock = clock;
  }, { now: NOW, key: CLOCK_KEY });
}

async function setNow(page, now) {
  await page.evaluate(({ now, key }) => {
    sessionStorage.setItem(key, String(now));
    globalThis.__milestoneClock.now = now;
  }, { now, key: CLOCK_KEY });
}

async function readState(page) { return page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEYS.state); }
async function readStores(page) {
  return page.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), Object.values(KEYS));
}
async function readLibrary(page, mode) {
  return page.evaluate(async ({ mode, key }) => {
    if (mode === 'file') return JSON.parse(localStorage.getItem(key));
    const response = await fetch('/api/library', { cache: 'no-store' });
    if (response.status !== 200) throw new Error('Isolated library read failed: ' + response.status);
    return (await response.json()).library;
  }, { mode, key: KEYS.library });
}
async function writeLibrary(page, mode, library) {
  const result = await page.evaluate(async ({ mode, library, key }) => {
    StudyLibrary.validate(library);
    if (mode === 'file') { localStorage.setItem(key, JSON.stringify(library)); return null; }
    const currentResponse = await fetch('/api/library', { cache: 'no-store' });
    if (currentResponse.status !== 200 || currentResponse.headers.get('X-Tram-Local') !== '1') throw new Error('Not the isolated local library server');
    const current = await currentResponse.json();
    const saved = await fetch('/api/library', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ library, expectedRevision: current.revision })
    });
    if (saved.status !== 200) throw new Error('Isolated fixture PUT failed: ' + saved.status + ' ' + await saved.text());
    return saved.json();
  }, { mode, library, key: KEYS.library });
  if (mode === 'server') { assert.equal(result.saved, true); assert.match(result.revision, /^[a-f0-9]{64}$/); }
  assert.deepEqual(await readLibrary(page, mode), library, 'fixture library must be read back from its actual storage');
}

async function reloadAt(page, route, selector = 'main h1') {
  await page.evaluate(route => history.replaceState(null, '', '#' + route), route);
  await page.reload();
  await page.locator(selector).first().waitFor();
}
async function navigate(page, route, selector = 'main h1') {
  // Wait for the app's existing hashchange handler, not merely the URL. Both
  // old and new routes can contain h1, so a generic locator alone can race.
  await page.evaluate(route => {
    if (location.hash === '#' + route) return;
    return new Promise(resolve => {
      window.addEventListener('hashchange', () => resolve(), { once: true });
      location.hash = route;
    });
  }, route);
  await page.waitForURL(url => url.hash === '#' + route);
  await page.locator(selector).first().waitFor();
}
async function resetFixture(page, mode, fixture, route = 'today', state = fixture.state, library = fixture.library) {
  await setNow(page, fixture.now);
  await writeLibrary(page, mode, library);
  await page.evaluate(({ state, fixture, keys }) => {
    localStorage.setItem('tram-on-tap-w07-applied', '1');
    localStorage.setItem(keys.state, JSON.stringify(state));
    localStorage.setItem(keys.goals, JSON.stringify(fixture.goals));
    localStorage.setItem(keys.bookmarks, JSON.stringify(fixture.bookmarks));
  }, { state, fixture, keys: KEYS });
  await reloadAt(page, route, route === 'today' ? S.today : 'main h1');
}

async function selectedPreview(page, fixture) {
  return page.evaluate(({ fixture, key }) => {
    const state = JSON.parse(localStorage.getItem(key));
    const subject = fixture.library.subjects.find(s => s.id === state.subjectId);
    const settings = {
      durationMinutes: Number(document.querySelector('#today-form [name="durationMinutes"]').value),
      newShare: Number(document.querySelector('#today-form [name="newShare"]').value)
    };
    return StudyTodaySession.select({ bank: fixture.library.questions, subject, history: state.history, learning: state.learning, now: Date.now(), ...settings });
  }, { fixture, key: KEYS.state });
}
async function setSettings(page, fixture, durationMinutes, newShare) {
  await page.locator(S.duration).selectOption(String(durationMinutes));
  // Changing duration re-renders the entire form; reacquire share rather than retaining an ElementHandle.
  await page.locator(S.share).fill(String(newShare));
  await page.locator(S.share).dispatchEvent('change');
  await page.waitForFunction(({ key, durationMinutes, newShare }) => {
    const state = JSON.parse(localStorage.getItem(key));
    const settings = state?.todaySettings?.[state.subjectId];
    return settings?.durationMinutes === durationMinutes && settings.newShare === newShare;
  }, { key: KEYS.state, durationMinutes, newShare });
  const preview = await selectedPreview(page, fixture);
  assert.equal(await page.locator(S.duration).inputValue(), String(durationMinutes));
  assert.equal(await page.locator(S.share).inputValue(), String(newShare));
  assert.match(await page.locator(S.estimate).innerText(), new RegExp(`\\b${durationMinutes}\\b`));
  assert.deepEqual((await page.locator(S.preview).allTextContents()).map(text => Number(text.trim())),
    [preview.counts.total, preview.counts.due, preview.counts.unseen], 'change must refresh all preview counts');
  assert.match(await page.locator(S.start).innerText(), new RegExp(`\\b${preview.counts.total}\\b`));
  return preview;
}

async function assertNoInjection(page) {
  assert.equal(await page.locator('[data-milestone-injection]').count(), 0, 'fixture HTML must be escaped in subject, chapter, question, option and explanation content');
  assert.equal(await page.evaluate(() => Boolean(globalThis.__milestoneInjected)), false, 'escaped content must never execute');
}
async function assertActive(page, fixture, expectedSettings) {
  await page.waitForURL(url => url.hash === '#exam');
  await page.locator(S.question).waitFor();
  const state = await readState(page), a = state.active;
  assert(a && a.status === 'active' && a.mode === 'today', 'Today must use the existing exam route with an active today attempt');
  assert.equal(a.deadline, null, 'Today must not be a countdown exam');
  assert.equal(a.durationMinutes, null);
  assert.equal(a.chapter, null);
  assert.equal(a.subjectId, fixture.primary.id);
  assert.equal(a.today.paused, false);
  assert.equal(a.today.runningSince, await page.evaluate(() => Date.now()));
  assert.equal(new Set(ids(a.questions)).size, a.questions.length);
  assert(a.questionSnapshots.every(q => q.subjectId === fixture.primary.id));
  if (expectedSettings) assert.deepEqual({ durationMinutes: a.today.durationMinutes, newShare: a.today.newShare }, expectedSettings);
  const validation = await page.evaluate(({ a, fixture, learning, history }) => {
    const selection = StudyTodaySession.select({ bank: fixture.library.questions, subject: fixture.primary,
      history, learning, now: a.startedAt, seed: a.seed, durationMinutes: a.today.durationMinutes, newShare: a.today.newShare });
    const schedule = StudyReviewSchedule.summarize({ bank: fixture.library.questions, subject: fixture.primary, history, learning, now: a.startedAt });
    return { valid: QuizEngine.isValidAttempt(a, []), selection, dates: Object.fromEntries(schedule.questions.map(row => [row.question.id, row.dueAt])) };
  }, { a, fixture, learning: state.learning, history: state.history });
  assert.equal(validation.valid, true, 'saved Today snapshots must satisfy the engine validator');
  assert.deepEqual(ids(a.questions), ids(a.questionSnapshots), 'option shuffling must retain the selected question order');
  const categories = ids(a.questions).map(id => fixture.wrong.includes(id) ? 'wrong' : fixture.dueOther.includes(id) ? 'other' : fixture.unseen.includes(id) ? 'unseen' : 'unexpected');
  assert(!categories.includes('unexpected'), 'upcoming or foreign questions must not enter Today');
  // The application may resolve content ties with its seed or the selector's
  // stable default. Browser assertions cover the category/priority contract;
  // exhaustive deterministic tie-breaking is covered by today-session-test.cjs.
  const order = { wrong: 0, other: 1, unseen: 2 };
  assert.deepEqual(categories, [...categories].sort((a, b) => order[a] - order[b]), 'due wrong/blank, other due and unseen groups must retain priority order');
  assert.deepEqual([a.questions.length, ...['wrong', 'other', 'unseen'].map(category => categories.filter(value => value === category).length)],
    [validation.selection.counts.total, validation.selection.counts.dueWrong, validation.selection.counts.dueOther, validation.selection.counts.unseen]);
  for (const category of ['wrong', 'other', 'unseen']) {
    const rows = a.questionSnapshots.filter(q => categories[ids(a.questions).indexOf(q.id)] === category);
    if (rows.length > 1) assert.equal(new Set(rows.slice(0, 2).map(q => q.chapter)).size, 2, category + ' should mix both available chapters');
    if (category !== 'unseen') for (const chapter of fixture.primary.chapters) {
      const dates = rows.filter(q => q.chapter === chapter.id).map(q => validation.dates[q.id]);
      assert.deepEqual(dates, [...dates].sort((a, b) => a - b), 'older due questions precede newer ones within each chapter');
    }
  }
  assert.equal(await page.locator('.explanation').count(), 0, 'Today must not reveal practice explanations');
  assert.equal(await page.locator('fieldset.answers[disabled]').count(), 0);
  await assertNoInjection(page);
  return a;
}
async function startToday(page, fixture, duration = 5, share = 40) {
  await setSettings(page, fixture, duration, share);
  assert.equal(await page.locator(S.start).isEnabled(), true);
  await page.locator(S.start).click();
  return assertActive(page, fixture, { durationMinutes: duration, newShare: share });
}
async function choose(page, index, response) {
  await page.locator(jump(index)).click();
  const a = (await readState(page)).active;
  const q = a.questionSnapshots.find(q => q.id === a.questions[index].id);
  const answer = response === 'correct' ? q.answer : (q.answer + 1) % 4;
  await page.locator(`label.answer:has(input[name="answer"][value="${answer}"])`).click();
  await page.waitForFunction(({ key, id, answer }) => JSON.parse(localStorage.getItem(key))?.active?.answers[id] === answer,
    { key: KEYS.state, id: q.id, answer });
  return q;
}
async function openCompletion(page) {
  await page.locator(S.submit).first().click();
  await page.locator(S.dialog).waitFor();
  assert.equal(await page.locator(S.dialog).evaluate(dialog => dialog instanceof HTMLDialogElement && dialog.contains(document.activeElement)), true,
    'completion must focus the native confirmation dialog');
}
async function confirmCompletion(page) {
  await page.locator(S.confirm).click();
  await page.waitForURL(url => url.hash === '#result');
  await page.locator(S.summary).waitFor();
}
async function assertLearningUnchanged(page, before, label) {
  const state = await readState(page);
  assert.deepEqual(state.learning, before.learning, label + ': learning changes only on explicit completion');
  assert.deepEqual(state.history, before.history, label + ': history changes only on explicit completion');
}
async function warning(page) {
  return page.waitForFunction(() => {
    const elements = [...document.querySelectorAll('#toast.visible, [role="alert"], .storage-warning')];
    return elements.filter(el => el.getClientRects().length).map(el => el.textContent).find(text => /không|chưa|lỗi|bị chặn|giữ nguyên/i.test(text || '')) || false;
  }).then(handle => handle.jsonValue());
}

async function settingsChecks(page, fixture) {
  const original = await readState(page);
  for (const duration of [5, 15, 30]) for (const share of [0, 30, 100]) {
    const preview = await setSettings(page, fixture, duration, share);
    assert.equal(preview.counts.total, duration);
    assert.equal(preview.counts.unseen, Math.min(48, Math.max(Math.round(duration * share / 100), duration - 24)));
    assert.deepEqual(preview.available, { total: 80, eligible: 72, due: 24, dueWrong: 12, dueOther: 12, unseen: 48, upcoming: 8 });
  }
  await setSettings(page, fixture, 5, 40);
  await page.locator(S.subject).selectOption(fixture.secondary.id);
  await page.locator(S.today).waitFor();
  assert.equal(await page.locator(S.duration).inputValue(), '15', 'a new subject has independent defaults');
  assert.equal(await page.locator(S.share).inputValue(), '30');
  await setSettings(page, fixture, 30, 67);
  await page.reload(); await page.locator(S.today).waitFor();
  assert.equal(await page.locator(S.duration).inputValue(), '30');
  assert.equal(await page.locator(S.share).inputValue(), '67');
  await page.locator(S.subject).selectOption(fixture.primary.id);
  assert.equal(await page.locator(S.duration).inputValue(), '5');
  assert.equal(await page.locator(S.share).inputValue(), '40');
  await page.reload(); await page.locator(S.today).waitFor();
  const savedSettings = (await readState(page)).todaySettings;
  assert.deepEqual(savedSettings[fixture.primary.id], { durationMinutes: 5, newShare: 40 });
  assert.deepEqual(savedSettings[fixture.secondary.id], { durationMinutes: 30, newShare: 67 });
  await assertLearningUnchanged(page, original, 'settings, subject switching and reload');
  await assertNoInjection(page);
}

async function instrumentWrites(page, failOnce = false) {
  await page.evaluate(({ key, failOnce }) => {
    if (globalThis.__milestoneWrites) throw new Error('Storage instrumentation was not restored');
    const fault = { original: Storage.prototype.setItem, writes: [], failOnce, thrown: false };
    Storage.prototype.setItem = function (name, value) {
      if (this === localStorage && name === key) {
        const failed = fault.failOnce && !fault.thrown;
        fault.writes.push({ value: String(value), failed });
        if (failed) { fault.thrown = true; throw new DOMException('Injected Today completion failure', 'QuotaExceededError'); }
      }
      return fault.original.call(this, name, value);
    };
    globalThis.__milestoneWrites = fault;
  }, { key: KEYS.state, failOnce });
}
async function finishInstrumentation(page) {
  return page.evaluate(() => {
    const fault = globalThis.__milestoneWrites;
    if (!fault) throw new Error('Missing storage instrumentation');
    Storage.prototype.setItem = fault.original;
    delete globalThis.__milestoneWrites;
    return { writes: fault.writes, thrown: fault.thrown };
  });
}
async function assertSummary(page, fixture, completed, expectedLearning) {
  const summary = await page.evaluate(({ fixture, completed, learning }) => StudyTodaySession.completionSummary({
    bank: fixture.library.questions, subject: fixture.primary, attempt: completed, learning, now: Date.now()
  }), { fixture, completed, learning: expectedLearning });
  const text = (await page.locator(S.summary).innerText()).replace(/\s+/g, ' ');
  for (const [count, label] of [[summary.correct, 'đúng'], [summary.wrong, 'sai'], [summary.unanswered, '(?:chưa trả lời|bỏ trống)']]) {
    assert(new RegExp(`(?:\\b${count}\\s*(?:câu\\s*)?${label}|${label}\\s*:?\\s*${count}\\b)`, 'i').test(text),
      'Today summary must show ' + count + ' ' + label + ': ' + text);
  }
  assert.match(text, /ôn.*tiếp|tiếp.*ôn|lịch ôn/i, 'summary needs next-review guidance');
  assert.equal(summary.nextDueAt, fixture.tomorrow);
  const date = await page.evaluate(value => {
    const date = new Date(value);
    return { iso: date.toISOString(), day: `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
      label: date.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' }), shortLabel: date.toLocaleDateString('vi-VN') };
  }, summary.nextDueAt);
  const dates = await page.locator(S.summary + ' time').evaluateAll(elements => elements.map(el => el.getAttribute('datetime')));
  assert(dates.includes(date.iso) || dates.includes(date.day) || text.includes(date.label) || text.includes(date.shortLabel), 'summary must display the actual next-review date');
  await assertNoInjection(page);
  return summary;
}

async function lifecycleChecks(page, fixture) {
  const initialState = await readState(page);
  const initial = await startToday(page, fixture);
  assert.equal(initial.questions.length, 5);
  assert.equal(ids(initial.questions).filter(id => fixture.wrong.includes(id)).length, 3);
  assert.equal(ids(initial.questions).filter(id => fixture.unseen.includes(id)).length, 2);
  await choose(page, 0, 'wrong');
  await choose(page, 0, 'correct');
  assert.equal(await page.locator('.explanation').count(), 0);
  assert.equal(await page.locator('fieldset.answers[disabled]').count(), 0, 'Today answers remain editable');
  await page.locator(S.flag).click();
  await choose(page, 1, 'wrong');
  await choose(page, 3, 'correct');
  await choose(page, 4, 'correct');
  await page.locator(jump(1)).click();
  const beforeReload = (await readState(page)).active;
  assert.equal(beforeReload.current, 1);
  assert.deepEqual(beforeReload.flags, [initial.questions[0].id]);
  await assertLearningUnchanged(page, initialState, 'answer edits, flagging and navigation');
  await page.reload(); await page.locator(S.question).waitFor();
  assert.deepEqual((await readState(page)).active, beforeReload, 'reload retains ID, selection, option order, current, answers, flags and timing');
  await assertLearningUnchanged(page, initialState, 'active reload');

  await setNow(page, fixture.now + 90_000);
  await page.locator(S.pause).click(); await page.locator(S.paused).waitFor();
  await assertPaused(page);
  const paused = (await readState(page)).active;
  assert.equal(paused.today.paused, true);
  assert.equal(paused.today.elapsedMs, 90_000);
  assert.equal(paused.today.runningSince, null);
  await setNow(page, fixture.now + 7_290_000);
  await page.reload(); await page.locator(S.paused).waitFor();
  assert.deepEqual((await readState(page)).active, paused, 'paused reload does not count the two-hour break');
  await assertPaused(page);
  await assertLearningUnchanged(page, initialState, 'pause and paused reload');
  await page.locator(S.resume).click(); await page.locator(S.question).waitFor();
  const resumed = (await readState(page)).active;
  assert.deepEqual({ ...resumed, today: paused.today }, paused, 'resume preserves answers, flags, current and question snapshots');
  assert.equal(resumed.today.runningSince, fixture.now + 7_290_000);
  assert.equal(resumed.today.elapsedMs, 90_000);
  assert.equal(resumed.today.paused, false);
  await setNow(page, fixture.now + 7_320_000);
  for (const cancel of ['button', 'Escape']) {
    const before = await readStores(page);
    await openCompletion(page);
    if (cancel === 'button') await page.locator(S.cancel).click(); else await page.keyboard.press('Escape');
    await page.locator('#confirm-dialog').waitFor({ state: 'hidden' });
    assert.equal(new URL(page.url()).hash, '#exam');
    assert.deepEqual(await readStores(page), before, cancel + ' cancellation must not finish or save a completion');
    assert.equal(await page.locator(S.summary).count(), 0);
  }
  await assertLearningUnchanged(page, initialState, 'resume and completion cancellation');
  const before = await readState(page);
  await openCompletion(page);
  await instrumentWrites(page);
  let observation;
  try { await confirmCompletion(page); }
  finally { observation = await finishInstrumentation(page); }
  assert.equal(observation.writes.length, 1, 'completion must atomically write history AND learning in exactly one state setItem');
  assert.equal(observation.thrown, false);
  const after = await readState(page), completed = after.history.find(a => a.id === initial.id);
  assert(completed && completed.status === 'done');
  assert.equal(completed.today.elapsedMs, 120_000, 'completion excludes paused time');
  assert.equal(completed.today.paused, true);
  assert.equal(completed.finishedAt, fixture.now + 7_320_000);
  assert.deepEqual(completed.questionSnapshots, initial.questionSnapshots);
  assert.deepEqual(after.history.filter(a => a.id !== initial.id), before.history, 'old history snapshots remain immutable');
  const expectedLearning = await page.evaluate(({ learning, attempt }) => StudyLearningState.applyAttempt(learning, attempt, []), { learning: before.learning, attempt: completed });
  assert.deepEqual(after.learning, expectedLearning, 'each completion updates the correct content counters once');
  const atomic = JSON.parse(observation.writes[0].value);
  assert.deepEqual(atomic.history, after.history);
  assert.deepEqual(atomic.learning, expectedLearning);
  const summary = await assertSummary(page, fixture, completed, expectedLearning);
  assert.deepEqual([summary.correct, summary.wrong, summary.unanswered], [3, 1, 1]);
  const saved = await readStores(page);
  await page.reload(); await page.locator(S.summary).waitFor();
  assert.deepEqual(await readStores(page), saved, 'result reload must not apply a completion a second time');
  assert.equal((await readState(page)).history.filter(a => a.id === initial.id).length, 1);
  await assertSummary(page, fixture, completed, expectedLearning);
  return { completed, beforeCompletion: before.active, learning: after.learning };
}

async function assertPaused(page) {
  assert.equal(new URL(page.url()).hash, '#exam');
  assert.equal(await page.locator(S.paused).isVisible(), true);
  assert.equal(await page.locator(S.answers + ':enabled').count(), 0, 'a paused session must expose no enabled answer controls');
  assert.equal(await page.locator('[data-action="flag"]:enabled, [data-action="next"]:enabled, [data-action="jump"]:enabled').count(), 0,
    'paused questions must not remain interactive');
  assert.equal(await page.locator(S.resume).isEnabled(), true);
}

async function completionFailureChecks(page, fixture) {
  const a = await startToday(page, fixture);
  await choose(page, 0, 'correct');
  await openCompletion(page);
  const before = await readStores(page), stateBefore = await readState(page);
  await instrumentWrites(page, true);
  let observation;
  try {
    await page.locator(S.confirm).click();
    await page.locator('#confirm-dialog').waitFor({ state: 'hidden' });
    await warning(page);
    assert.equal(new URL(page.url()).hash, '#exam', 'failed commit must keep the active question screen');
    assert.equal(await page.locator(S.summary).count(), 0, 'failed commit must not display a successful Today result');
    await page.locator(S.question).waitFor();
    assert.deepEqual(await readStores(page), before, 'failed completion must preserve every stored byte');
    assert.deepEqual((await readState(page)).active, stateBefore.active, 'failed completion must leave the persisted attempt active');
  } finally { observation = await finishInstrumentation(page); }
  assert.equal(observation.thrown, true);
  assert.equal(observation.writes.length, 1, 'failed completion must not fall through to a second non-atomic save');
  assert.equal(observation.writes[0].failed, true);
  // A UI answer after the failure proves the in-memory attempt was not marked done either.
  await choose(page, 0, 'wrong');
  await choose(page, 0, 'correct');
  await assertLearningUnchanged(page, stateBefore, 'failed commit and subsequent editing');
  await openCompletion(page);
  await instrumentWrites(page);
  try { await confirmCompletion(page); }
  finally { observation = await finishInstrumentation(page); }
  assert.equal(observation.writes.length, 1, 'retry completion must commit once');
  const after = await readState(page);
  assert.equal(after.history.filter(row => row.id === a.id).length, 1);
  assert.equal(after.history[0].id, a.id, 'retry must finish the original active attempt');
  const expected = await page.evaluate(({ learning, attempt }) => StudyLearningState.applyAttempt(learning, attempt, []),
    { learning: stateBefore.learning, attempt: after.history[0] });
  assert.deepEqual(after.learning, expected, 'retry increments learning once after the failed write');
  await page.reload(); await page.locator(S.summary).waitFor();
  assert.deepEqual((await readState(page)).learning, expected);
}

async function replacementChecks(page, fixture) {
  const initial = await startToday(page, fixture);
  await choose(page, 0, 'correct');
  await page.locator(S.flag).click();
  await navigate(page, 'today', S.today);
  await setSettings(page, fixture, 15, 0);
  assert.equal(await page.locator(S.start).isEnabled(), true, 'a new Today session may replace an active session through confirmation');
  const stores = await readStores(page);
  for (const cancel of ['button', 'Escape']) {
    await page.locator(S.start).click(); await page.locator(S.dialog).waitFor();
    assert.equal(await page.locator(S.dialog).evaluate(el => el instanceof HTMLDialogElement && el.contains(document.activeElement)), true);
    if (cancel === 'button') await page.locator(S.cancel).click(); else await page.keyboard.press('Escape');
    await page.locator('#confirm-dialog').waitFor({ state: 'hidden' });
    assert.deepEqual(await readStores(page), stores, cancel + ' replacement cancellation retains all active state');
  }
  await setNow(page, fixture.now + 1000);
  await page.locator(S.start).click(); await page.locator(S.dialog).waitFor();
  await page.locator(S.confirm).click();
  const next = await assertActive(page, fixture, { durationMinutes: 15, newShare: 0 });
  assert.notEqual(next.id, initial.id);
  assert.equal(next.questions.length, 15);
  assert.deepEqual(next.answers, {}); assert.deepEqual(next.flags, []); assert.equal(next.current, 0);
  assert.deepEqual(next.questions.slice(0, 12).map(q => fixture.wrong.includes(q.id)), Array(12).fill(true));
  assert(next.questions.slice(12).every(q => fixture.dueOther.includes(q.id)), 'remaining due places come after all due wrong/blank content');
  await assertLearningUnchanged(page, fixture.state, 'replacing an uncompleted session');
}

async function retentionChecks(page, fixture, mode) {
  const retained = await page.evaluate(fixture => {
    const E = QuizEngine, Learning = StudyLearningState;
    const pool = fixture.library.questions.filter(q => q.subjectId === fixture.primary.id).slice(0, 65);
    const attempts = pool.map((q, index) => {
      const finishedAt = fixture.now - (100 - index) * 86_400_000;
      const a = E.makeAttempt([q], { seed: 20_000 + index, mode: 'practice', chapter: q.chapter,
        now: finishedAt - 60_000, subjectId: fixture.primary.id, subjectName: fixture.primary.name,
        chapters: fixture.primary.chapters, label: 'Giữ bền vững ' + index });
      a.status = 'done'; a.finishedAt = finishedAt;
      a.answers[q.id] = index === 0 ? (q.answer + 1) % 4 : q.answer;
      return a;
    });
    return { oldest: pool[0], oldestAttempt: attempts[0].id, availableHistory: [...attempts].reverse(),
      state: { ...fixture.state, history: attempts.slice(-50).reverse(), learning: Learning.migrate(attempts, [], fixture.now) } };
  }, fixture);
  assert.equal(retained.state.history.length, 50);
  assert.equal(retained.state.learning.records.length, 65, 'fixture must have learning that cannot fit in last-50 history');
  assert(!retained.state.history.some(a => a.id === retained.oldestAttempt));
  const legacyState = { ...retained.state, history: retained.availableHistory };
  delete legacyState.learning;
  await resetFixture(page, mode, fixture, 'today', legacyState);
  assert.deepEqual((await readState(page)).learning, retained.state.learning, 'first migration uses every available valid attempt before trimming retained history');
  assert.equal((await readState(page)).history.length, 50);
  const migratedBytes = await readStores(page);
  await page.reload(); await page.locator(S.today).waitFor();
  assert.deepEqual(await readStores(page), migratedBytes, 'migration is persisted once and reload neither replays history nor writes again');
  await resetFixture(page, mode, fixture, 'today', retained.state);
  await page.reload(); await page.locator(S.today).waitFor();
  const observed = await page.evaluate(({ fixture, key, id }) => {
    const state = JSON.parse(localStorage.getItem(key));
    const data = StudyReviewSchedule.summarize({ bank: fixture.library.questions, history: state.history, learning: state.learning, subject: fixture.primary, now: Date.now() });
    const fallback = StudyReviewSchedule.summarize({ bank: fixture.library.questions, history: state.history, subject: fixture.primary, now: Date.now() });
    return { row: data.questions.find(row => row.question.id === id), due: data.due,
      historyRow: fallback.questions.find(row => row.question.id === id) };
  }, { fixture, key: KEYS.state, id: retained.oldest.id });
  assert.equal(observed.row.due, true);
  assert.equal(observed.row.correct, false);
  assert.equal(observed.row.lastReviewedAt, retained.state.learning.records[0].lastReviewedAt);
  assert.equal(observed.historyRow.lastReviewedAt, null, 'fixture must actually distinguish learning from retained history');
  assert.equal(observed.due, 65);
  const preview = await setSettings(page, fixture, 5, 0);
  assert.equal(preview.available.due, 65, 'the rendered Today preview uses retained durable learning');
  assert.equal(preview.questionIds[0], retained.oldest.id);
  await navigate(page, 'review', '.review-schedule-page');
  assert.equal(Number((await page.locator('.review-schedule-metrics dd').first().innerText()).trim()), 65, 'the review UI must also pass authoritative learning into its schedule');
  await navigate(page, 'today', S.today);
  await page.locator(S.start).click(); await page.locator(S.question).waitFor();
  assert.equal((await readState(page)).active.questions[0].id, retained.oldest.id, 'evicted history cannot erase the oldest due mistake');
  await page.reload(); await page.locator(S.question).waitFor();
  await assertLearningUnchanged(page, retained.state, 'retained-history start and reload');
}

async function editedHistoryChecks(page, fixture, mode) {
  const original = await readState(page), old = original.history[0];
  const library = copy(fixture.library), oldQ = old.questionSnapshots[0];
  const q = library.questions.find(q => q.id === oldQ.id);
  q.question += ' (nội dung mới)'; q.options[0] += ' (lựa chọn mới)'; q.answer = (q.answer + 1) % 4;
  await writeLibrary(page, mode, library);
  await reloadAt(page, 'history', '.history-row');
  assert.deepEqual((await readState(page)).history, original.history, 'bank edits never rewrite historical question snapshots');
  assert.deepEqual((await readState(page)).learning, original.learning, 'old learning content is preserved rather than rewritten to match bank edits');
  await page.locator(`[data-action="review"][data-id="${old.id}"]`).click();
  await page.locator(S.score).waitFor();
  assert.equal(await page.locator(S.score).innerText(), '10.0', 'old results grade original snapshots even after current answers change');
  assert.deepEqual((await readState(page)).history, original.history);
  await assertNoInjection(page);
  const row = await page.evaluate(({ library, subject, key, id }) => {
    const state = JSON.parse(localStorage.getItem(key));
    return StudyReviewSchedule.summarize({ bank: library.questions, subject, history: state.history, learning: state.learning, now: Date.now() }).questions.find(row => row.question.id === id);
  }, { library, subject: fixture.primary, key: KEYS.state, id: oldQ.id });
  assert.equal(row.lastReviewedAt, null, 'edited question identity becomes unseen without mutating old learning');
}

async function downloadBackup(page, outputRoot, name) {
  const event = page.waitForEvent('download');
  await page.locator(S.export).click();
  const download = await event;
  const destination = path.join(outputRoot, name + '.json');
  await download.saveAs(destination);
  assert.equal(await download.failure(), null);
  return JSON.parse(await fs.readFile(destination, 'utf8'));
}
async function backupChecks(page, fixture, mode, outputRoot) {
  await startToday(page, fixture);
  await choose(page, 0, 'correct');
  await page.locator(S.pause).click(); await page.locator(S.paused).waitFor();
  await navigate(page, 'manage-data', S.export);
  const before = await readState(page), stores = await readStores(page), library = await readLibrary(page, mode);
  const exported = await downloadBackup(page, outputRoot, mode + '-progress-v2');
  assert.equal(exported.format, 'tram-on-tap-progress'); assert.equal(exported.version, 2);
  assert.deepEqual(exported.learning, before.learning, 'v2 backup must include learning absent from retained history');
  assert.deepEqual(exported.history, before.history);
  assert.deepEqual(exported.goals, fixture.goals);
  assert.deepEqual(exported.bookmarks, { version: 1, subjects: fixture.bookmarks });
  assert.equal(Object.hasOwn(exported, 'active'), false);
  assert(!exported.history.some(a => a.id === before.active.id));
  assert.deepEqual(await readStores(page), stores, 'export must not save or complete an active Today session');
  const legacy = { format: exported.format, version: 1, exportedAt: exported.exportedAt,
    history: exported.history.slice(0, 3), goals: { [fixture.primary.id]: { questions: 37, minutes: 41 } },
    bookmarks: { version: 1, subjects: { [fixture.primary.id]: [] } } };
  const expectedLearning = await page.evaluate(legacy => StudyLearningState.migrate(legacy.history, [], Date.now()), legacy);
  assert.notDeepEqual(expectedLearning, before.learning, 'legacy restore must exercise reconstruction rather than reuse old durable learning');
  await page.locator(S.import).setInputFiles({ name: 'milestone-v1.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(legacy)) });
  await page.locator(S.importSubmit).click(); await page.locator(S.dialog).waitFor();
  await page.locator(S.confirm).click(); await page.locator('#confirm-dialog').waitFor({ state: 'hidden' });
  await page.waitForFunction(({ key, expected }) => JSON.stringify(JSON.parse(localStorage.getItem(key)).learning) === JSON.stringify(expected),
    { key: KEYS.state, expected: expectedLearning });
  let restored = await readState(page);
  assert.deepEqual(restored.history, legacy.history);
  assert.deepEqual(restored.learning, expectedLearning);
  assert.deepEqual(restored.active, before.active, 'v1 restore preserves the target active Today snapshot and paused timing');
  assert.deepEqual(restored.todaySettings, before.todaySettings);
  assert.equal(restored.subjectId, before.subjectId);
  assert.equal(restored.reviewId, null);
  assert.deepEqual(await readLibrary(page, mode), library, 'progress restore must retain the entire target library');
  const afterStores = await readStores(page);
  assert.deepEqual(JSON.parse(afterStores[KEYS.goals]), legacy.goals);
  assert.deepEqual(JSON.parse(afterStores[KEYS.bookmarks]), legacy.bookmarks.subjects);
  await page.reload(); await page.locator(S.export).waitFor();
  restored = await readState(page);
  assert.deepEqual(restored.active, before.active);
  assert.deepEqual(restored.learning, expectedLearning);
  assert.deepEqual(await readLibrary(page, mode), library);
  await navigate(page, 'exam', S.paused);
  await assertPaused(page);
  await page.locator(S.resume).click(); await page.locator(S.question).waitFor();
  assert.deepEqual((await readState(page)).active.answers, before.active.answers, 'restored Today remains resumable');
  // Multi-store rollback belongs to learning-state/progress-backup unit tests and
  // progress-backup-browser-check.cjs; do not duplicate that fault matrix here.
}

async function corruptLearningChecks(page, fixture, mode) {
  const brokenValues = [null, { ...fixture.state.learning, algorithmVersion: 999 }, { ...fixture.state.learning, records: [{}] }]
    .map(learning => JSON.stringify({ ...fixture.state, learning }, null, 3) + '\n');
  brokenValues.push('null', '{"history":');
  for (const broken of brokenValues) {
    await resetFixture(page, mode, fixture);
    await page.evaluate(({ key, broken }) => localStorage.setItem(key, broken), { key: KEYS.state, broken });
    await page.reload(); await page.locator('main h1').waitFor();
    await warning(page);
    const bytes = await readStores(page);
    assert.equal(bytes[KEYS.state], broken, 'present but invalid learning must not be replaced by history migration on load');
    const retained = async label => assert.deepEqual(await readStores(page), bytes, label + ': preserve corrupt learning and all stored bytes');
    await page.locator(S.subject).selectOption(fixture.secondary.id);
    await retained('subject save');
    await navigate(page, 'home', 'main h1'); await retained('home navigation');
    await navigate(page, 'today', 'main h1');
    if (await page.locator(S.today).count()) {
      if (await page.locator(S.duration).isEnabled()) await page.locator(S.duration).selectOption('30');
      if (await page.locator(S.share).isEnabled()) {
        await page.locator(S.share).fill('50'); await page.locator(S.share).dispatchEvent('change');
      }
      await retained('Today settings save');
      if (await page.locator(S.start).isEnabled()) {
        await page.locator(S.start).click();
        if (await page.locator(S.dialog).count()) await page.locator(S.confirm).click();
        await retained('Today start save');
      }
    }
    await navigate(page, 'chapters', practice(1));
    await page.locator(practice(1)).click();
    if (await page.locator(S.dialog).count()) await page.locator(S.confirm).click();
    if (await page.locator(S.answers).count()) {
      await page.locator('label.answer').first().click();
      await page.locator(S.flag).click();
    }
    await retained('ordinary active attempt save');
    await reloadAt(page, 'home', 'main h1'); await warning(page);
    await retained('reload after save attempts');
  }
}

async function emptyChecks(page, fixture, mode) {
  await page.locator(S.subject).selectOption(fixture.emptySubject.id);
  await page.locator('.today-session-empty').waitFor();
  assert.match(await page.locator('.today-session-empty').innerText(), /chưa có câu hỏi/i);
  assert.equal(await page.locator(S.start).isDisabled(), true);
  assert.equal((await readState(page)).active, null);
  await assertNoInjection(page);
  const allUpcoming = await page.evaluate(fixture => {
    const pool = fixture.library.questions.filter(q => q.subjectId === fixture.primary.id);
    const a = QuizEngine.makeAttempt(pool, { seed: 30_001, mode: 'exam', now: fixture.now - 60_000,
      subjectId: fixture.primary.id, subjectName: fixture.primary.name, chapters: fixture.primary.chapters,
      chapterCounts: fixture.primary.chapters.map(c => ({ chapterId: c.id, count: 40 })), durationMinutes: 45, label: 'Đã ôn tất cả' });
    a.status = 'done'; a.finishedAt = fixture.now;
    for (const q of a.questionSnapshots) a.answers[q.id] = q.answer;
    return { ...fixture.state, history: [], learning: StudyLearningState.applyAttempt(StudyLearningState.empty(), a, []) };
  }, fixture);
  await resetFixture(page, mode, fixture, 'today', allUpcoming);
  assert.equal(await page.locator(S.start).isDisabled(), true, 'upcoming questions must not fill an empty eligible pool');
  assert.deepEqual((await page.locator(S.preview).allTextContents()).map(text => Number(text.trim())), [0, 0, 0]);
  assert.match(await page.locator('.today-session-empty').innerText(), /ngày ôn tiếp theo/i);
  assert.equal(await page.locator('.today-session-empty time').count(), 1);
  const stores = await readStores(page);
  await page.reload(); await page.locator(S.today).waitFor();
  assert.deepEqual(await readStores(page), stores);
}

async function regressionChecks(page, fixture, mode) {
  await resetFixture(page, mode, fixture, 'chapters');
  await page.locator(practice(1)).click(); await page.locator(S.question).waitFor();
  assert.equal((await readState(page)).active.mode, 'practice');
  const q = await choose(page, 0, 'correct');
  await page.locator('.explanation').waitFor();
  assert.equal(await page.locator('fieldset.answers[disabled]').count(), 1, 'ordinary practice still explains and locks its first answer');
  assert.equal((await readState(page)).active.answers[q.id], q.answer);
  await assertNoInjection(page);
  await resetFixture(page, mode, fixture, 'home');
  await page.locator('[data-action="random"]').click(); await page.locator(S.question).waitFor();
  const exam = (await readState(page)).active;
  assert.equal(exam.mode, 'exam'); assert.equal(exam.questions.length, 12);
  assert.equal(exam.deadline, fixture.now + 45 * 60_000);
  assert.equal(await page.locator('[role="timer"]').count(), 1);
  await choose(page, 0, 'wrong'); await choose(page, 0, 'correct');
  assert.equal(await page.locator('.explanation').count(), 0);
  const before = (await readState(page)).active;
  await page.reload(); await page.locator(S.question).waitFor();
  assert.deepEqual((await readState(page)).active, before);
  await openCompletion(page); await page.keyboard.press('Escape');
  await page.locator('#confirm-dialog').waitFor({ state: 'hidden' });
  assert.equal((await readState(page)).active.status, 'active');
  await assertLearningUnchanged(page, fixture.state, 'ordinary practice/exam draft behavior');
}

async function noOverflow(page, label) {
  const dimensions = await page.evaluate(() => {
    const selector = 'main, main section, main form, main fieldset, main .answer, main .btn, main input, main select, main .navigator, main .review-card, main .review-option, main .filter-group, #confirm-dialog[open]';
    const outside = [...document.querySelectorAll(selector)].filter(el => el.getClientRects().length).map(el => {
      const rect = el.getBoundingClientRect();
      return { tag: el.tagName, id: el.id, className: el.className, left: rect.left, right: rect.right, width: rect.width };
    }).filter(rect => rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1));
    return { width: innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth, outside };
  });
  assert(dimensions.document <= dimensions.width && dimensions.body <= dimensions.width, label + ': horizontal overflow ' + JSON.stringify(dimensions));
  assert.deepEqual(dimensions.outside, [], label + ': visible content extends beyond viewport ' + JSON.stringify(dimensions));
}
async function tabTo(page, selector, label) {
  const target = page.locator(selector).first();
  await page.locator('main h1').focus();
  for (let count = 0; count < 140; count++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate(el => document.activeElement === el)) {
      await target.evaluate(el => (el.closest('label.answer') || el).scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }));
      const focus = await target.evaluate(el => {
        // The native radio is visually hidden; its visible label owns the ring.
        const candidates = [el, el.closest('label.answer')].filter(Boolean);
        const indicators = candidates.map(node => {
          const style = getComputedStyle(node), rect = node.getBoundingClientRect();
          return { opacity: Number(style.opacity), display: style.display, visibility: style.visibility,
            outline: parseFloat(style.outlineWidth), outlineStyle: style.outlineStyle, shadow: style.boxShadow,
            left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height };
        });
        return { visible: el.matches(':focus-visible'), indicators, width: innerWidth, height: innerHeight };
      });
      const ring = focus.indicators.find(item => item.opacity > 0 && item.visibility === 'visible' && item.display !== 'none' && item.width > 1 && item.height > 1 &&
        ((item.outline > 0 && item.outlineStyle !== 'none') || item.shadow !== 'none'));
      assert(focus.visible && ring, label + ': missing visible keyboard focus ' + JSON.stringify(focus));
      assert(ring.left >= -1 && ring.right <= focus.width + 1 && ring.top >= -1 && ring.bottom <= focus.height + 1,
        label + ': keyboard focus is clipped ' + JSON.stringify(focus));
      return;
    }
  }
  assert.fail(label + ': control is not reachable with Tab');
}
async function screenshot(page, outputRoot, mode, stage, width) {
  if (width !== 320 && width !== 1440) return;
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.screenshot({ path: path.join(outputRoot, `${mode}-${stage}-${width}.png`), fullPage: true, animations: 'disabled' });
}
async function responsiveChecks(page, fixture, mode, outputRoot) {
  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 1050 });
    await resetFixture(page, mode, fixture, 'home');
    assert.equal(await page.locator(S.home).count(), 1, 'home main must have one Today CTA');
    await noOverflow(page, 'home at ' + width);
    await tabTo(page, S.home, 'home Today link at ' + width);
    await screenshot(page, outputRoot, mode, 'home', width);
    await page.keyboard.press('Enter'); await page.waitForURL(url => url.hash === '#today');
    await page.locator(S.today).waitFor();
    await setSettings(page, fixture, 5, 40);
    await noOverflow(page, 'Today settings at ' + width);
    await tabTo(page, S.duration, 'Today duration at ' + width);
    await tabTo(page, S.share, 'Today share at ' + width);
    await tabTo(page, S.start, 'Today start at ' + width);
    await screenshot(page, outputRoot, mode, 'today', width);
    await page.keyboard.press('Enter'); await assertActive(page, fixture, { durationMinutes: 5, newShare: 40 });
    await noOverflow(page, 'Today question at ' + width);
    await tabTo(page, S.answers, 'Today answer at ' + width);
    await tabTo(page, S.pause, 'Today pause at ' + width);
    await screenshot(page, outputRoot, mode, 'exam', width);
    await page.keyboard.press('Enter'); await page.locator(S.paused).waitFor();
    await assertPaused(page); await noOverflow(page, 'Today paused at ' + width);
    await tabTo(page, S.resume, 'Today resume at ' + width);
    await screenshot(page, outputRoot, mode, 'paused', width);
    await page.keyboard.press('Enter'); await page.locator(S.question).waitFor();
    await openCompletion(page); await noOverflow(page, 'Today completion dialog at ' + width);
    await confirmCompletion(page);
    await noOverflow(page, 'Today result at ' + width);
    await tabTo(page, '.result-actions a[href="#history"]', 'result history link at ' + width);
    await assertNoInjection(page);
    await screenshot(page, outputRoot, mode, 'result', width);
  }
}

async function runMode({ browser, mode, url, outputRoot }) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, timezoneId: 'America/New_York',
    locale: 'vi-VN', reducedMotion: 'reduce', acceptDownloads: true, serviceWorkers: 'block' });
  const pageErrors = [], consoleErrors = [];
  let currentCase = 'bootstrap';
  try {
    await installClock(context);
    // Fulfilled offline so font-network errors are prevented, never filtered out of the error log.
    await context.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    page.on('pageerror', error => pageErrors.push({ case: currentCase, message: error.message }));
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push({ case: currentCase, message: message.text() }); });
    await page.goto(url + '#home'); await page.locator(S.home).waitFor();
    const fixture = await page.evaluate(buildFixture, NOW);
    async function check(name, action) {
      currentCase = name;
      try {
        await action();
        assert.deepEqual(pageErrors, [], mode + ': uncaught page errors');
        assert.deepEqual(consoleErrors, [], mode + ': browser console errors');
        console.log('PASS ' + mode + ': ' + name);
      } catch (error) { error.message = mode + ' / ' + name + ': ' + error.message; throw error; }
    }
    await resetFixture(page, mode, fixture);
    await check('5/15/30-minute and 0/30/100% live previews; per-subject settings persist after reload', () => settingsChecks(page, fixture));
    await resetFixture(page, mode, fixture);
    await check('mixed dueWrong/unseen selection; editable answers/flags/current reload; pause/resume; cancel; one-write completion and idempotent result', () => lifecycleChecks(page, fixture));
    await resetFixture(page, mode, fixture);
    await check('failed completion retains storage bytes and active UI; editing and retry commit learning once', () => completionFailureChecks(page, fixture));
    await resetFixture(page, mode, fixture);
    await check('native active replacement confirmation, cancel/Escape, dueWrong before dueOther', () => replacementChecks(page, fixture));
    await check('65 durable learning records survive last-50 history and reload in Today and review UI', () => retentionChecks(page, fixture, mode));
    await resetFixture(page, mode, fixture);
    await check('edited current content preserves original history grading and learning snapshots', () => editedHistoryChecks(page, fixture, mode));
    await resetFixture(page, mode, fixture);
    await check('v2 download includes durable learning; v1 restore reconstructs it and preserves active/settings/library', () => backupChecks(page, fixture, mode, outputRoot));
    await check('invalid learning preserves original storage bytes across subject, navigation and save attempts with visible warnings', () => corruptLearningChecks(page, fixture, mode));
    await resetFixture(page, mode, fixture);
    await check('no-question and all-upcoming empty states never offer an eligible start', () => emptyChecks(page, fixture, mode));
    await check('minimal ordinary practice lock/explanation and timed editable exam regressions', () => regressionChecks(page, fixture, mode));
    await check('home/Today/question/paused/result keyboard focus and zero overflow at 320–1440; screenshots at 320/1440', () => responsiveChecks(page, fixture, mode, outputRoot));
    assert.deepEqual(pageErrors, []); assert.deepEqual(consoleErrors, []);
  } finally { await context.close(); }
}

function within(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}
function chromeOptions() {
  const candidates = [process.env.CHROME_PATH,
    process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:/Program Files/Google/Chrome/Application/chrome.exe'].filter(Boolean);
  const executablePath = candidates.find(candidate => require('node:fs').existsSync(candidate));
  return executablePath ? { headless: true, executablePath } : { headless: true, channel: 'chrome' };
}
async function main() {
  await awaitIntegration();
  const { chromium } = require('../helpers/browser-runtime.cjs');
  const preferred = 'C:\\Users\\steve\\AppData\\Local\\Temp\\opencode';
  const parent = await fs.realpath(await fs.stat(preferred).then(stat => stat.isDirectory() ? preferred : os.tmpdir(), error => {
    if (error.code === 'ENOENT') return os.tmpdir(); throw error;
  }));
  const realRoot = await fs.realpath(ROOT);
  assert(!within(realRoot, parent), 'temporary parent must be outside this repository');
  const outputRoot = await fs.mkdtemp(path.join(parent, 'tram-milestone-browser-'));
  const resolvedOutput = await fs.realpath(outputRoot);
  assert.equal(path.dirname(resolvedOutput), parent);
  assert(!within(realRoot, resolvedOutput), 'test output must not resolve into the repository');
  const owner = crypto.randomUUID();
  await fs.writeFile(path.join(resolvedOutput, '.test-owner'), owner, { flag: 'wx' });
  const dataDir = path.join(resolvedOutput, 'server-data');
  await fs.mkdir(dataDir);
  const resolvedData = await fs.realpath(dataDir);
  assert.equal(path.dirname(resolvedData), resolvedOutput);
  await fs.writeFile(path.join(resolvedData, '.test-owner'), owner, { flag: 'wx' });
  let server, browser;
  console.log('Milestone artifacts: ' + resolvedOutput);
  try {
    // Always pass dataDir explicitly: never exercise createServer's repository-data default.
    server = createServer({ dataDir: resolvedData, staticDir: path.join(ROOT, 'dist') });
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    browser = await chromium.launch(chromeOptions());
    console.log('Installed Chrome: ' + browser.version());
    const failures = [];
    for (const [mode, url] of [['file', pathToFileURL(path.join(ROOT, 'dist', 'index.html')).href],
      ['server', 'http://127.0.0.1:' + server.address().port]]) {
      try { await runMode({ browser, mode, url, outputRoot: resolvedOutput }); }
      catch (error) { failures.push(error); console.error('FAIL ' + error.message); }
    }
    if (failures.length) throw new AggregateError(failures, 'Milestone browser checks failed in ' + failures.length + ' mode(s)');
    console.log('PASS milestone browser checks: real Chrome, file:// and isolated server. Screenshots/backups: ' + resolvedOutput);
  } finally {
    try { if (browser) await browser.close(); }
    finally {
      try { if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
      finally {
        const resolved = await fs.realpath(dataDir);
        assert.equal(resolved, resolvedData, 'refuse cleanup after a temporary directory changed');
        assert.equal(path.dirname(resolved), resolvedOutput);
        assert.equal(path.dirname(resolvedOutput), parent);
        assert(path.basename(resolvedOutput).startsWith('tram-milestone-browser-'));
        assert(!within(realRoot, resolved));
        assert.equal(await fs.readFile(path.join(resolvedOutput, '.test-owner'), 'utf8'), owner);
        assert.equal(await fs.readFile(path.join(resolved, '.test-owner'), 'utf8'), owner);
        await fs.rm(resolved, { recursive: true, force: true });
        assert.equal(await fs.stat(resolved).then(() => true, error => { if (error.code === 'ENOENT') return false; throw error; }), false);
        // Keep only temp screenshots and downloaded backups for review; no repository files are written.
      }
    }
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
