const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs');
const { createServer } = require('../../server.cjs');

// Run with: node tests/browser/review-schedule-browser-check.cjs
// Uses installed Chrome; all server writes belong to a verified temporary directory in output/.
const ROOT = PROJECT_ROOT;
const KEYS = {
  library: 'tram-on-tap-library-v2',
  state: 'tram-on-tap-v1',
  goals: 'tram-on-tap-study-goals-v1',
  bookmarks: 'tram-on-tap-bookmarks-v1'
};
const CLOCK_KEY = 'review-schedule-browser-now';
const NOW = Date.UTC(2026, 10, 20, 18); // 13:00 in America/New_York, also used to exercise a DST boundary.
const VIEWPORTS = [320, 375, 414, 768, 1024, 1280, 1440];
const scheduled = chapter => `[data-action="scheduled"][data-chapter="${chapter}"]`;
const bookmarkPractice = chapter => `[data-action="bookmarks-practice"][data-chapter="${chapter}"]`;
const sortedIds = questions => questions.map(question => question.id).sort();

function buildFixture(now) {
  const E = globalThis.QuizEngine, L = globalThis.StudyLibrary;
  const seed = [...QUESTION_PART_12, ...QUESTION_PART_3, ...QUESTION_PART_45];
  if (!E || !L || !seed.length) throw new Error('Load the existing engine, library and question seed before seeding this check.');
  const clone = value => JSON.parse(JSON.stringify(value));
  const primary = {
    id: 'review-browser-primary', name: 'Lịch ôn <img data-review-injection src=x onerror="window.__reviewInjected=1">', code: 'RS',
    chapters: [
      { id: 1, title: 'Chương một <img data-review-injection src=x onerror="window.__reviewInjected=1">', short: 'Chương một', color: 'sage' },
      { id: 2, title: 'Chương hai · câu mới và câu cần ôn', short: 'Chương hai', color: 'blue' }
    ]
  };
  const secondary = {
    id: 'review-browser-secondary', name: 'Môn phụ có cùng nội dung', code: 'RS2',
    chapters: [{ id: 1, title: 'Chương một môn phụ', short: 'Phụ một' }, { id: 2, title: 'Chương hai môn phụ', short: 'Phụ hai' }]
  };
  const questions = [];
  for (const subject of [primary, secondary]) {
    for (const chapter of subject.chapters) {
      for (let index = 1; index <= 24; index++) {
        const source = seed[(index - 1) % seed.length];
        questions.push({
          ...clone(source), id: `${subject.id}-c${chapter.id}-q${String(index).padStart(2, '0')}`,
          subjectId: subject.id, chapter: chapter.id,
          // Both subjects deliberately have identical content, while library IDs remain globally unique.
          question: `RS C${chapter.id} Q${String(index).padStart(2, '0')} · ${source.question}` +
            (index === 1 ? ' <img data-review-injection src=x onerror="window.__reviewInjected=1">' : '')
        });
      }
    }
  }
  const library = { version: 2, subjects: [primary, secondary], questions, exams: [] };
  L.validate(library);
  const chapter = (subject, id) => questions.filter(q => q.subjectId === subject.id && q.chapter === id);
  const first = chapter(primary, 1), second = chapter(primary, 2), other = chapter(secondary, 1);
  const date = new Date(now);
  const at = (offset, hour = 10, minute = 0) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset, hour, minute).getTime();
  let seedNumber = 600;
  function completed(pool, subject, finishedAt, answers = 'correct') {
    const a = E.makeAttempt(pool, {
      seed: ++seedNumber, mode: 'practice', chapter: pool[0].chapter, now: finishedAt - 60_000,
      subjectId: subject.id, subjectName: subject.name, chapters: subject.chapters, label: 'Fixture lịch ôn ' + seedNumber
    });
    a.status = 'done'; a.finishedAt = finishedAt;
    for (const [index, q] of a.questionSnapshots.entries()) {
      const answer = Array.isArray(answers) ? answers[index] : answers;
      if (answer !== 'blank') a.answers[q.id] = answer === 'wrong' ? (q.answer + 1) % 4 : q.answer;
    }
    if (!E.isValidAttempt(a, seed)) throw new Error('The fixture must contain engine-valid attempt snapshots.');
    return a;
  }
  const history = [];
  // Twelve distinct due dates make the priority cutoff unambiguous, independently of engine shuffling.
  for (let index = 0; index < 12; index++) history.push(completed([first[index]], primary, at(index - 13)));
  const oldResultId = history[0].id;
  history.push(completed(first.slice(12, 15), primary, at(0), ['wrong', 'wrong', 'blank']));
  history.push(completed([first[15]], primary, at(0, 12)));
  const changedText = { ...clone(first[17]), question: first[17].question + ' (nội dung cũ)' };
  const changedOptions = clone(first[18]); changedOptions.options[0] += ' (lựa chọn cũ)';
  const changedAnswer = { ...clone(first[19]), answer: (first[19].answer + 1) % 4 };
  const changedId = { ...clone(first[20]), id: 'review-browser-removed-id' };
  for (const q of [changedText, changedOptions, changedAnswer, changedId]) history.push(completed([q], primary, at(-2), 'wrong'));
  history.push(completed([first[21]], primary, at(365), 'wrong'));
  const activeHistory = completed([first[22]], primary, at(-2), 'wrong');
  activeHistory.status = 'active'; delete activeHistory.finishedAt;
  history.push(activeHistory);
  const invalidFinish = completed([first[23]], primary, at(-2), 'wrong');
  invalidFinish.finishedAt = null;
  history.push(invalidFinish);
  history.push(completed(second.slice(1, 3), primary, at(0), ['wrong', 'blank']));
  history.push(completed([second[0]], primary, at(0, 12)));
  history.push(completed([second[3]], primary, at(0, 8)));
  history.push(completed([second[3]], primary, at(0, 11)));
  // A historical ID can have belonged to a different subject, even though current library IDs are unique.
  // Its later correct answer must not clear the primary subject's wrong answer for that same ID.
  const historicalCollision = { ...clone(first[12]), subjectId: secondary.id };
  history.push(completed([historicalCollision], secondary, at(0, 12)));
  const bookmarks = {
    [primary.id]: [...first.slice(0, 16).map(q => q.id), ...second.slice(0, 2).map(q => q.id), 'review-browser-deleted-bookmark', other[0].id],
    [secondary.id]: [other[0].id, first[19].id]
  };
  const goals = { [primary.id]: { questions: 37, minutes: 29 }, [secondary.id]: { questions: 41, minutes: 31 } };
  return {
    now, tomorrow: at(1, 0), library, primary, secondary, first, second, other, goals, bookmarks, oldResultId,
    state: { active: null, history, reviewId: null, subjectId: primary.id },
    expectedFirstPool: [...first.slice(12, 15), ...first.slice(0, 9)].map(q => q.id).sort(),
    expectedRemainingPool: first.slice(9, 12).map(q => q.id).sort()
  };
}

async function installClock(context) {
  // This changes browser Date only. Real timers, Playwright polling and the OS clock keep working.
  // sessionStorage carries an explicitly advanced clock across reloads, including older Playwright versions.
  await context.addInitScript(({ now, key }) => {
    const NativeDate = globalThis.Date;
    let saved;
    try { saved = Number(sessionStorage.getItem(key)); } catch {} // about:blank has no storage origin.
    const clock = { now: Number.isFinite(saved) && saved > 0 ? saved : now };
    function FixedDate(...args) {
      if (!new.target) return new NativeDate(clock.now).toString();
      return Reflect.construct(NativeDate, args.length ? args : [clock.now], new.target);
    }
    Object.setPrototypeOf(FixedDate, NativeDate);
    FixedDate.prototype = NativeDate.prototype;
    FixedDate.now = () => clock.now;
    globalThis.Date = FixedDate;
    globalThis.__reviewScheduleBrowserClock = clock;
  }, { now: NOW, key: CLOCK_KEY });
}

async function setNow(page, now) {
  await page.evaluate(({ now, key }) => {
    sessionStorage.setItem(key, String(now));
    globalThis.__reviewScheduleBrowserClock.now = now;
  }, { now, key: CLOCK_KEY });
}

async function writeLibrary(page, mode, library) {
  const result = await page.evaluate(async ({ mode, library, key }) => {
    StudyLibrary.validate(library);
    if (mode === 'file') { localStorage.setItem(key, JSON.stringify(library)); return null; }
    const response = await fetch('/api/library', { cache: 'no-store' });
    if (response.status !== 200 || response.headers.get('X-Tram-Local') !== '1' || !response.headers.get('Content-Type')?.includes('application/json')) {
      throw new Error('The isolated library GET must return HTTP 200, X-Tram-Local: 1 and JSON.');
    }
    const current = await response.json();
    const saved = await fetch('/api/library', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ library, expectedRevision: current.revision })
    });
    if (saved.status !== 200) throw new Error('Isolated fixture PUT failed: HTTP ' + saved.status + ' ' + await saved.text());
    const payload = await saved.json();
    const readBack = await fetch('/api/library', { cache: 'no-store' });
    if (readBack.status !== 200) throw new Error('Isolated fixture readback failed: HTTP ' + readBack.status);
    return { saved: payload, readBack: await readBack.json() };
  }, { mode, library, key: KEYS.library });
  if (mode === 'server') {
    assert.equal(result.saved.saved, true);
    assert.match(result.saved.revision, /^[a-f0-9]{64}$/);
    assert.equal(result.readBack.revision, result.saved.revision);
    assert.deepEqual(result.readBack.library, library, 'server fixture must be read from the isolated disk library');
  }
}

async function reloadAt(page, route, selector) {
  await page.evaluate(route => history.replaceState(null, '', '#' + route), route);
  await page.reload();
  await page.locator(selector).first().waitFor();
}

async function resetFixture(page, mode, fixture, route = 'review', state = fixture.state) {
  await setNow(page, fixture.now);
  await writeLibrary(page, mode, fixture.library);
  await page.evaluate(({ fixture, state, keys }) => {
    localStorage.setItem('tram-on-tap-w07-applied', '1');
    localStorage.setItem(keys.state, JSON.stringify(state));
    localStorage.setItem(keys.goals, JSON.stringify(fixture.goals));
    localStorage.setItem(keys.bookmarks, JSON.stringify(fixture.bookmarks));
  }, { fixture, state, keys: KEYS });
  await reloadAt(page, route, route === 'review' ? '.review-schedule-page' : route === 'bookmarks' ? '.bookmark-page' : '.review-schedule-summary');
}

async function readState(page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEYS.state);
}

async function readStores(page) {
  return page.evaluate(keys => Object.fromEntries(keys.map(key => [key, localStorage.getItem(key)])), [KEYS.state, KEYS.goals, KEYS.bookmarks]);
}

async function readSummary(page, fixture, library = fixture.library, subject = fixture.primary) {
  return page.evaluate(({ library, subject, key }) => StudyReviewSchedule.summarize({
    bank: library.questions, history: JSON.parse(localStorage.getItem(key)).history, learning: JSON.parse(localStorage.getItem(key)).learning, subject, now: Date.now()
  }), { library, subject, key: KEYS.state });
}

async function navigate(page, route, selector) {
  if (await page.locator('.sidebar').isVisible()) await page.locator(`.sidebar a.nav-item[href="#${route}"]`).click();
  else {
    await page.locator('.mobile-header [data-mobile-action="open"]').click();
    await page.locator(`#mobile-menu a[href="#${route}"]`).click();
  }
  await page.waitForURL(url => url.hash === '#' + route);
  await page.locator(selector).first().waitFor();
  assert.equal(await page.locator(`a.nav-item[href="#${route}"][aria-current="page"]`).count(), 1, route + ' must indicate the current page');
  await page.waitForFunction(() => document.querySelector('h1') === document.activeElement);
  assert.equal(await page.locator('h1').count(), 1, route + ' must have one page heading');
}

async function tabTo(page, target, label) {
  await page.locator('h1').focus();
  for (let index = 0; index < 90; index++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate(element => element === document.activeElement)) {
      const focus = await target.evaluate(element => {
        const style = getComputedStyle(element), rect = element.getBoundingClientRect();
        return {
          visible: element.matches(':focus-visible'), outline: parseFloat(style.outlineWidth), style: style.outlineStyle,
          left: rect.left, right: rect.right, width: innerWidth
        };
      });
      assert(focus.visible && focus.outline > 0 && focus.style !== 'none', label + ' needs a visible keyboard focus indicator: ' + JSON.stringify(focus));
      assert(focus.left >= -1 && focus.right <= focus.width + 1, label + ' is clipped when focused: ' + JSON.stringify(focus));
      return;
    }
  }
  assert.fail(label + ' was not reachable with Tab from the page heading');
}

async function noOverflow(page, label, selector) {
  const dimensions = await page.evaluate(selector => {
    const outside = [...document.querySelectorAll(selector)].map(element => {
      const rect = element.getBoundingClientRect();
      return { element: element.tagName + '.' + element.className, left: rect.left, right: rect.right, width: rect.width };
    }).filter(rect => rect.width > 0 && (rect.left < -1 || rect.right > innerWidth + 1));
    return { innerWidth, document: document.documentElement.scrollWidth, body: document.body.scrollWidth, outside };
  }, selector);
  assert(dimensions.document <= dimensions.innerWidth && dimensions.body <= dimensions.innerWidth,
    label + ' has horizontal overflow: ' + JSON.stringify(dimensions));
  assert.deepEqual(dimensions.outside, [], label + ' has content outside the viewport: ' + JSON.stringify(dimensions));
}

async function activePractice(page, fixture, kind, chapter, expectedIds, subject = fixture.primary) {
  await page.waitForURL(url => url.hash === '#exam');
  await page.locator('#question-title').waitFor();
  const a = (await readState(page)).active;
  assert(a && a.status === 'active', kind + ' must persist an active attempt');
  assert.equal(a.mode, 'practice');
  assert.equal(a.practiceKind, kind);
  assert.equal(a.chapter, chapter);
  assert.equal(a.subjectId, subject.id);
  assert.equal(a.deadline, null, 'focused practice must have no exam countdown');
  assert(a.questions.length > 0 && a.questions.length <= 12, kind + ' must select 1–12 questions');
  assert.equal(new Set(a.questions.map(q => q.id)).size, a.questions.length, 'practice must not duplicate a question');
  assert(a.questionSnapshots.every(q => q.chapter === chapter && q.subjectId === subject.id), 'practice must stay in the selected chapter and subject');
  if (expectedIds) assert.deepEqual(sortedIds(a.questions), [...expectedIds].sort(), kind + ' must use the currently eligible pool before engine shuffling');
  if (kind === 'scheduled') assert.match(a.label, /^Ôn đến hạn · .+/);
  assert.equal(await page.locator('[role="timer"]').count(), 0);
  const valid = await page.evaluate(a => QuizEngine.isValidAttempt(a, []), a);
  assert.equal(valid, true, 'focused practice must survive the engine persistence validator');
  return a;
}

async function answerAllCorrect(page) {
  const a = (await readState(page)).active;
  for (const [index, item] of a.questions.entries()) {
    const q = a.questionSnapshots.find(q => q.id === item.id);
    if (a.answers[q.id] === q.answer) continue;
    assert.equal(a.answers[q.id], undefined, 'this scenario must not try to change a revealed practice answer');
    await page.locator(`[data-action="jump"][data-index="${index}"]`).click();
    await page.locator(`label.answer:has(input[value="${q.answer}"])`).click();
    await page.waitForFunction(({ key, id, answer }) => JSON.parse(localStorage.getItem(key))?.active?.answers?.[id] === answer,
      { key: KEYS.state, id: q.id, answer: q.answer });
  }
}

async function submit(page) {
  await page.locator('[data-action="submit"]').first().click();
  await page.locator('#confirm-dialog[open]').waitFor();
  assert.equal(await page.locator('#confirm-dialog').evaluate(dialog => dialog.contains(document.activeElement)), true, 'submit must focus its modal');
  await page.locator('#confirm-dialog button[value="submit"]').click();
  await page.waitForURL(url => url.hash === '#result');
  await page.locator('.score-circle strong').waitFor();
  assert.equal(await page.locator('#confirm-dialog[open]').count(), 0);
  const state = await readState(page);
  return state.history.find(attempt => attempt.id === state.reviewId);
}

async function contractChecks(page, fixture) {
  assert.equal(await page.evaluate(() => typeof globalThis.StudyReviewSchedule?.summarize), 'function', 'StudyReviewSchedule.summarize must be loaded by index.html');
  const observed = await page.evaluate(fixture => {
    const E = QuizEngine, S = StudyReviewSchedule, { library, primary, secondary, first, now } = fixture;
    const before = JSON.stringify(fixture);
    const date = new Date(now);
    const at = (offset, hour = 10) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset, hour).getTime();
    let seed = 900;
    function attempt(finishedAt, answer = 'correct', subject = primary, question = first[16]) {
      const a = E.makeAttempt([{ ...question, subjectId: subject.id }], {
        seed: ++seed, now: finishedAt - 60_000, mode: 'practice', chapter: 1,
        subjectId: subject.id, subjectName: subject.name, chapters: subject.chapters, label: 'Contract ' + seed
      });
      a.status = 'done'; a.finishedAt = finishedAt;
      if (answer !== 'blank') a.answers[question.id] = answer === 'wrong' ? (question.answer + 1) % 4 : question.answer;
      return a;
    }
    const summarize = (history, time = now) => S.summarize({ bank: library.questions, history, subject: primary, now: time });
    const row = summary => summary.questions.find(item => item.question.id === first[16].id);
    const mixed = summarize(fixture.state.history);
    const invalid = [];
    for (const [name, mutate] of [
      ['active attempt', a => { a.status = 'active'; }],
      ['future finish', a => { a.finishedAt = now + 1; }],
      ['missing finish', a => { delete a.finishedAt; }],
      ['null finish', a => { a.finishedAt = null; }],
      ['NaN finish', a => { a.finishedAt = NaN; }],
      ['infinite finish', a => { a.finishedAt = Infinity; }],
      ['string finish', a => { a.finishedAt = String(now); }],
      ['invalid attempt answers', a => { a.answers[first[16].id] = 9; }],
      ['old question text', a => { a.questionSnapshots[0].question += ' old'; }],
      ['old options', a => { a.questionSnapshots[0].options[0] += ' old'; }],
      ['old answer', a => { a.questionSnapshots[0].answer = (first[16].answer + 1) % 4; }],
      ['old ID', a => {
        const oldId = 'review-browser-contract-old-id';
        a.questions[0].id = oldId; a.questionSnapshots[0].id = oldId;
        a.answers = { [oldId]: (first[16].answer + 1) % 4 };
      }]
    ]) {
      const a = attempt(at(-2), 'wrong'); mutate(a);
      const data = summarize([a]);
      invalid.push({ name, due: data.due, reviewed: data.reviewed, unseen: data.unseen });
    }
    const intervalRuns = [1, 3, 7, 14, 30, 30].map((interval, index) => {
      const history = Array.from({ length: index + 1 }, (_, day) => attempt(at(day - 16)));
      const expectedDueAt = new Date(date.getFullYear(), date.getMonth(), date.getDate() + index - 16 + interval).getTime();
      const item = row(summarize(history, at(40)));
      return {
        stage: item.stage, dueAt: item.dueAt, expectedDueAt, correct: item.correct,
        lastReviewedAt: item.lastReviewedAt, expectedLast: at(index - 16),
        before: row(summarize(history, expectedDueAt - 1)).due,
        exact: row(summarize(history, expectedDueAt)).due
      };
    });
    const sameDay = [attempt(at(0, 8)), attempt(at(0, 10)), attempt(at(0, 12))];
    const repeated = row(summarize(sameDay));
    const nextDay = row(summarize([...sameDay, attempt(at(1, 8)), attempt(at(1, 10))], at(1, 11)));
    const resets = ['wrong', 'blank'].map(answer => {
      const data = [attempt(at(-5)), attempt(at(-4)), attempt(at(-3), answer)];
      return { answer, reset: row(summarize(data)), restarted: row(summarize([...data, attempt(at(-1))])) };
    });
    const dstHistory = [attempt(new Date(2026, 2, 6, 12).getTime()), attempt(new Date(2026, 2, 7, 12).getTime())];
    const dst = row(summarize(dstHistory, new Date(2026, 2, 11, 12).getTime()));
    const collision = summarize([attempt(at(0, 12), 'wrong', secondary)]);
    const exactFinish = summarize([attempt(now, 'wrong')]);
    return {
      mixed, invalid, intervalRuns, repeated, nextDay, resets, collision,
      exactFinish: { due: exactFinish.due, reviewed: exactFinish.reviewed },
      dst: { dueAt: dst.dueAt, expected: new Date(2026, 2, 10).getTime(), hours: (dst.dueAt - new Date(2026, 2, 7).getTime()) / 3_600_000 },
      unchanged: before === JSON.stringify(fixture)
    };
  }, fixture);
  const { mixed } = observed;
  assert.deepEqual({ due: mixed.due, upcoming: mixed.upcoming, unseen: mixed.unseen, total: mixed.total, reviewed: mixed.reviewed },
    { due: 17, upcoming: 3, unseen: 28, total: 48, reviewed: 20 }, 'mixed history must distinguish old correct, today correct, wrong, blank, edited, unseen and invalid history');
  assert(Object.hasOwn(mixed, 'nextDueAt') && (mixed.nextDueAt === null || Number.isFinite(mixed.nextDueAt)), 'nextDueAt must be a finite timestamp or null');
  assert.equal(mixed.questions.length, 48, 'schedule question rows must belong to the selected current bank');
  assert.deepEqual(mixed.chapters.map(c => [c.id, c.total, c.due, c.upcoming, c.unseen, c.reviewed]),
    [[1, 24, 15, 1, 8, 16], [2, 24, 2, 2, 20, 4]], 'chapter counts must agree with the subject totals');
  for (const item of observed.invalid) assert.deepEqual(item, { name: item.name, due: 0, reviewed: 0, unseen: 48 }, item.name + ' must not create a review schedule');
  assert.deepEqual(observed.exactFinish, { due: 1, reviewed: 1 }, 'finishedAt equal to now is eligible');
  for (const [index, item] of observed.intervalRuns.entries()) {
    assert.equal(item.stage, Math.min(index + 1, 5), 'correct streak stage ' + (index + 1));
    assert.equal(item.dueAt, item.expectedDueAt, 'interval 1/3/7/14/30 must land at local calendar midnight');
    assert.equal(item.lastReviewedAt, item.expectedLast);
    assert.equal(item.correct, true);
    assert.equal(item.before, false, 'a correct question is not due one millisecond early');
    assert.equal(item.exact, true, 'a correct question becomes due at midnight exactly');
  }
  assert.equal(observed.repeated.stage, 1, 'three correct answers on the same day advance only one stage');
  assert.equal(observed.repeated.dueAt, fixture.tomorrow);
  assert.equal(observed.nextDay.stage, 2, 'the following day can advance exactly one more stage');
  for (const item of observed.resets) {
    assert.equal(item.reset.stage, 0, item.answer + ' resets the correct streak');
    assert.equal(item.reset.correct, false);
    assert.equal(item.reset.due, true);
    assert.equal(item.reset.dueAt, item.reset.lastReviewedAt, item.answer + ' is due immediately');
    assert.equal(item.restarted.stage, 1, 'a correct answer after ' + item.answer + ' restarts the one-day interval');
  }
  assert.equal(observed.dst.dueAt, observed.dst.expected, 'calendar intervals must survive a daylight-saving transition');
  assert.equal(observed.dst.hours, 71, 'three local calendar days across spring DST are 71 elapsed hours');
  assert.equal(observed.collision.due, 0, 'the same historical ID under another subject must not affect this subject');
  assert.equal(observed.collision.reviewed, 0);
  assert.equal(observed.unchanged, true, 'summarizing must not mutate the library or history snapshots');
}

async function responsiveChecks(page, fixture, mode, outputRoot) {
  assert.equal((await page.locator('a.nav-item[href="#review"]').innerText()).trim(), 'Lịch ôn tập');
  for (const width of VIEWPORTS) {
    await page.setViewportSize({ width, height: 1050 });
    await navigate(page, 'home', '.review-schedule-summary');
    assert.equal(await page.locator('.review-schedule-summary-count strong').innerText(), '17');
    await noOverflow(page, 'home summary at ' + width, '.review-schedule-summary, .review-schedule-summary .btn');
    await tabTo(page, page.locator('.review-schedule-summary a[href="#review"]'), 'home review link at ' + width);
    await page.keyboard.press('Enter');
    await page.waitForURL(url => url.hash === '#review');
    await page.locator('.review-schedule-page').waitFor();
    await page.waitForFunction(() => document.querySelector('h1') === document.activeElement);
    await noOverflow(page, 'review page at ' + width, '.review-schedule-page, .review-schedule-chapter, .review-schedule-page .btn');
    await tabTo(page, page.locator(scheduled(1)), 'scheduled chapter action at ' + width);
    assert.equal(await page.locator('[data-review-injection]').count(), 0, 'subject and chapter names must be escaped');
    assert.equal(await page.evaluate(() => Boolean(globalThis.__reviewInjected)), false);
    if (width === 320 || width === 1440) {
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
      await page.screenshot({ path: path.join(outputRoot, `review-schedule-${mode}-${width}.png`), fullPage: true, animations: 'disabled' });
    }
    await navigate(page, 'bookmarks', '.bookmark-page');
    assert.equal(await page.locator('.bookmark-card').count(), 18, 'only saved, existing questions from this subject are displayed');
    assert.equal(await page.locator('[data-review-injection]').count(), 0, 'saved question content must be escaped');
    await noOverflow(page, 'bookmark page at ' + width, '.bookmark-page, .bookmark-card, [data-action="bookmarks-practice"]');
    await tabTo(page, page.locator(bookmarkPractice(1)), 'bookmark practice action at ' + width);
  }
  await page.keyboard.press('Enter');
  const a = await activePractice(page, fixture, 'bookmarks', 1);
  assert.equal(a.questions.length, 12);
  assert(a.questions.every(q => fixture.first.slice(0, 16).some(saved => saved.id === q.id)));
  for (const width of VIEWPORTS) {
    await page.setViewportSize({ width, height: 1050 });
    await noOverflow(page, 'bookmark practice at ' + width, '.question-card, .question-top, .exam-heading, .navigator');
    await tabTo(page, page.locator('.question-top [data-action="bookmark-toggle"]'), 'practice bookmark control at ' + width);
  }
  assert.equal(await page.locator('[data-review-injection]').count(), 0, 'question snapshots must be escaped during practice');
}

async function scheduledChecks(page, fixture) {
  await page.locator(scheduled(1)).click();
  const initial = await activePractice(page, fixture, 'scheduled', 1, fixture.expectedFirstPool);
  const q = initial.questionSnapshots.find(q => q.id === initial.questions[0].id);
  await page.locator(`input[name="answer"][value="${q.answer}"]`).focus();
  await page.keyboard.press('Space');
  await page.waitForFunction(({ key, id, answer }) => JSON.parse(localStorage.getItem(key)).active.answers[id] === answer,
    { key: KEYS.state, id: q.id, answer: q.answer });
  await page.locator('.explanation').waitFor();
  assert.equal(await page.locator('fieldset.answers[disabled]').count(), 1, 'practice explains and locks the first answer');
  await page.locator('[data-action="flag"]').click();
  await page.locator('[data-action="next"]').click();
  const beforeReload = (await readState(page)).active;
  await page.reload();
  await page.locator('#question-title').waitFor();
  assert.deepEqual((await readState(page)).active, beforeReload, 'reload must resume the scheduled ID, order, current index, answers, flags and snapshots');

  await navigate(page, 'review', '.review-schedule-page');
  await page.setViewportSize({ width: 320, height: 1050 });
  const beforeCancel = await readStores(page);
  for (const cancel of ['button', 'Escape']) {
    const target = page.locator(scheduled(2));
    await target.click();
    await page.locator('#confirm-dialog[open]').waitFor();
    assert.equal(await page.locator('#confirm-dialog').evaluate(dialog => dialog.contains(document.activeElement)), true);
    await noOverflow(page, 'active replacement dialog at 320', '#confirm-dialog[open], #confirm-dialog[open] button');
    for (let index = 0; index < 4; index++) {
      await page.keyboard.press('Tab');
      // Native Chrome may focus browser chrome (reported as BODY) between its last and first controls.
      assert.equal(await page.locator('#confirm-dialog').evaluate(dialog =>
        dialog.contains(document.activeElement) || document.activeElement === document.body), true,
      'Tab must not reach a background application control while the modal is open');
    }
    if (cancel === 'button') await page.locator('#confirm-dialog button[value="cancel"]').click();
    else await page.keyboard.press('Escape');
    await page.locator('#confirm-dialog').waitFor({ state: 'hidden' });
    assert.deepEqual(await readStores(page), beforeCancel, cancel + ' must retain the entire active attempt, history, goals and bookmarks');
    assert.equal(await target.evaluate(element => element === document.activeElement), true, cancel + ' must restore focus to the triggering action');
  }
  await navigate(page, 'home', '.review-schedule-summary');
  await page.locator('[data-action="resume"]').click();
  await activePractice(page, fixture, 'scheduled', 1, fixture.expectedFirstPool);
  assert.deepEqual((await readState(page)).active, beforeReload, 'resume must not replace the saved scheduled attempt');
  await page.setViewportSize({ width: 1440, height: 1050 });
  const historyBeforeSubmit = (await readState(page)).history;
  await answerAllCorrect(page);
  const completed = await submit(page);
  assert.equal(await page.locator('.score-circle strong').innerText(), '10.0');
  assert.equal(completed.id, initial.id);
  assert.equal(completed.practiceKind, 'scheduled');
  assert.equal(completed.finishedAt, fixture.now);
  assert.deepEqual(completed.questionSnapshots, initial.questionSnapshots, 'completed history must retain immutable practice snapshots');
  assert.deepEqual((await readState(page)).history.filter(row => row.id !== completed.id), historyBeforeSubmit, 'submitting must preserve earlier history snapshots and their order');
  let data = await readSummary(page, fixture);
  assert.equal(data.due, 5);
  assert(data.questions.filter(row => fixture.expectedFirstPool.includes(row.question.id)).every(row => !row.due), 'correct submission removes every selected question from the due pool');

  await page.locator('[data-action="retry"]').click();
  await activePractice(page, fixture, 'scheduled', 1, fixture.expectedRemainingPool);
  await answerAllCorrect(page);
  const secondCompleted = await submit(page);
  await page.locator('[data-action="retry"]').click();
  await page.waitForURL(url => url.hash === '#review');
  await page.locator('.review-schedule-page').waitFor();
  assert.equal(await page.locator('#question-title').count(), 0, 'exhausted scheduled retry must return to review');
  assert.equal(await page.locator(scheduled(1)).isDisabled(), true, 'a chapter with no due questions must disable its action');
  assert.equal(await page.locator(scheduled(2)).isDisabled(), false, 'retry must not borrow due questions from another chapter');
  assert.equal((await readState(page)).active.id, secondCompleted.id, 'exhausted retry must not create a replacement attempt');

  await setNow(page, fixture.tomorrow - 1);
  await page.reload(); await page.locator('.review-schedule-page').waitFor();
  assert.equal((await readSummary(page, fixture)).due, 2, 'the new one-day intervals must not expire just before local midnight');
  await setNow(page, fixture.tomorrow);
  await page.reload(); await page.locator('.review-schedule-page').waitFor();
  data = await readSummary(page, fixture);
  assert.equal(data.due, 8, 'reload at local midnight must include newly due questions');
  const newlyDue = [...fixture.first.slice(12, 16), fixture.second[0], fixture.second[3]].map(q => q.id);
  assert(data.questions.filter(row => newlyDue.includes(row.question.id)).every(row => row.due));
  const primaryHistory = (await readState(page)).history;
  await page.locator('#subject-select').selectOption(fixture.secondary.id);
  await page.locator('.review-schedule-page').waitFor();
  assert.equal((await readSummary(page, fixture, fixture.library, fixture.secondary)).due, 0);
  assert.equal(await page.locator(scheduled(1)).isDisabled(), true);
  assert.equal(await page.locator(scheduled(2)).isDisabled(), true);
  await page.locator('#subject-select').selectOption(fixture.primary.id);
  assert.equal((await readSummary(page, fixture)).due, 8, 'switching subjects must restore this subject schedule');
  assert.deepEqual((await readState(page)).history, primaryHistory, 'switching subjects must not rewrite history');
}

async function editedLibraryChecks(page, fixture, mode) {
  const stores = await readStores(page);
  const edited = JSON.parse(JSON.stringify(fixture.library));
  const find = id => edited.questions.find(q => q.id === id);
  find(fixture.first[12].id).question += ' (nội dung hiện tại đã sửa)';
  find(fixture.first[13].id).options[0] += ' (lựa chọn đã sửa)';
  find(fixture.first[14].id).answer = (find(fixture.first[14].id).answer + 1) % 4;
  const renamedId = 'review-browser-renamed-question';
  find(fixture.first[0].id).id = renamedId;
  await writeLibrary(page, mode, edited);
  await page.reload(); await page.locator('.review-schedule-page').waitFor();
  const data = await readSummary(page, fixture, edited);
  assert.equal(data.due, 13, 'editing text, options, answer or ID must invalidate only the four affected schedules');
  assert.equal(data.unseen, 32);
  const changedIds = [fixture.first[12].id, fixture.first[13].id, fixture.first[14].id, renamedId];
  const changedRows = data.questions.filter(row => changedIds.includes(row.question.id));
  assert.equal(changedRows.length, 4);
  assert(changedRows.every(row => !row.due && row.lastReviewedAt == null && row.dueAt == null), 'edited questions must begin without old review dates');
  assert.deepEqual(await readStores(page), stores, 'bank edits and reload must retain all original progress and snapshots');
  await navigate(page, 'history', '.history-row');
  await page.locator(`[data-action="review"][data-id="${fixture.oldResultId}"]`).click();
  await page.locator('.score-circle strong').waitFor();
  assert.equal(await page.locator('.score-circle strong').innerText(), '10.0', 'a changed current question must not change its old result grade');
}

async function bookmarkChecks(page, fixture, url) {
  const goalBytes = (await readStores(page))[KEYS.goals];
  assert.equal(await page.locator('.bookmark-card').count(), 18);
  assert.match(await page.locator('.bookmark-page .page-sub').innerText(), /18 câu/);
  const removedId = fixture.first[0].id;
  await page.locator(`.bookmark-card [data-action="bookmark-toggle"][data-id="${removedId}"]`).click();
  assert.equal(await page.locator('.bookmark-card').count(), 17, 'removing a bookmark must immediately update the displayed count');
  assert.match(await page.locator('.bookmark-page .page-sub').innerText(), /17 câu/);
  const readBookmarks = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), KEYS.bookmarks);
  assert.equal((await readBookmarks())[fixture.primary.id].includes(removedId), false);
  assert.deepEqual((await readBookmarks())[fixture.secondary.id], fixture.bookmarks[fixture.secondary.id]);

  // A short chapter uses all its saved questions, even when both have just been answered correctly.
  await page.locator(bookmarkPractice(2)).click();
  const secondIds = fixture.second.slice(0, 2).map(q => q.id);
  await activePractice(page, fixture, 'bookmarks', 2, secondIds);
  await answerAllCorrect(page); await submit(page);
  await page.locator('[data-action="retry"]').click();
  await activePractice(page, fixture, 'bookmarks', 2, secondIds);
  await answerAllCorrect(page); await submit(page);

  await navigate(page, 'bookmarks', '.bookmark-page');
  await page.locator(bookmarkPractice(1)).click();
  const initial = await activePractice(page, fixture, 'bookmarks', 1);
  assert.equal(initial.questions.length, 12, 'bookmark practice caps a larger saved pool at twelve');
  const savedFirst = fixture.first.slice(1, 16).map(q => q.id);
  assert(initial.questions.every(q => savedFirst.includes(q.id)), 'bookmark practice must exclude deleted, foreign, unsaved and other-chapter IDs');
  const currentId = initial.questions[initial.current].id;
  let toggle = page.locator('.question-top [data-action="bookmark-toggle"]');
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  assert.equal((await readBookmarks())[fixture.primary.id].includes(currentId), false, 'the existing global handler must remove a mark during focused practice');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true');
  assert.equal((await readBookmarks())[fixture.primary.id].includes(currentId), true, 'the same global handler must add it back');

  const kept = fixture.first.slice(14, 16).map(q => q.id);
  await navigate(page, 'bookmarks', '.bookmark-page');
  for (const id of savedFirst.filter(id => !kept.includes(id))) {
    await page.locator(`.bookmark-card [data-action="bookmark-toggle"][data-id="${id}"]`).click();
  }
  assert.equal(await page.locator('.bookmark-card').count(), 4, 'only two saved questions in each chapter remain');
  assert.equal(await page.locator(bookmarkPractice(1)).isDisabled(), false);
  await navigate(page, 'home', '.review-schedule-summary');
  await page.locator('[data-action="resume"]').click();
  assert.deepEqual((await readState(page)).active, initial, 'changing saved IDs must not rewrite an active practice snapshot');
  await answerAllCorrect(page); await submit(page);
  const addedId = initial.questions.find(q => !kept.includes(q.id)).id;
  await navigate(page, 'explorer', '#explorer-form');
  toggle = page.locator(`.review-card [data-action="bookmark-toggle"][data-id="${addedId}"]`);
  assert.equal(await toggle.getAttribute('aria-pressed'), 'false');
  await toggle.click();
  assert.equal(await toggle.getAttribute('aria-pressed'), 'true', 'the existing explorer handler must update saved IDs used by retry');
  await page.goto(url + '#result'); await page.locator('.score-circle strong').waitFor();
  const latestPool = [...kept, addedId];
  await page.locator('[data-action="retry"]').click();
  await activePractice(page, fixture, 'bookmarks', 1, latestPool);
  await answerAllCorrect(page); await submit(page);
  await navigate(page, 'bookmarks', '.bookmark-page');
  for (const id of latestPool) await page.locator(`.bookmark-card [data-action="bookmark-toggle"][data-id="${id}"]`).click();
  assert.equal(await page.locator('.bookmark-card').count(), 2);
  const emptyAction = page.locator(bookmarkPractice(1));
  if (await emptyAction.count()) assert.equal(await emptyAction.isDisabled(), true, 'an empty saved chapter must not offer an enabled start action');
  await page.goto(url + '#result'); await page.locator('.score-circle strong').waitFor();
  await page.locator('[data-action="retry"]').click();
  await page.waitForURL(url => url.hash === '#bookmarks');
  await page.locator('.bookmark-page').waitFor();
  assert.equal(await page.locator('#question-title').count(), 0, 'retry with no current saved IDs must return to bookmarks');
  assert.equal(await page.locator('.bookmark-card').count(), 2, 'an empty chapter must not borrow saved questions from another chapter');

  await page.locator('#subject-select').selectOption(fixture.secondary.id);
  assert.equal(await page.locator('.bookmark-card').count(), 1, 'a foreign ID in the secondary saved store must not leak across subjects');
  await page.locator(bookmarkPractice(1)).click();
  await activePractice(page, fixture, 'bookmarks', 1, [fixture.other[0].id], fixture.secondary);
  assert.equal((await readStores(page))[KEYS.goals], goalBytes, 'bookmark flows must retain every subject goal');
}

async function regressionAndStorageChecks(page, fixture, mode) {
  const history = fixture.state.history.filter(a => a.status === 'done' && Number.isFinite(a.finishedAt));
  await resetFixture(page, mode, fixture, 'home', { ...fixture.state, history });
  assert.match(await page.locator('.study-goal-card').innerText(), /\/ 37/);
  assert.match(await page.locator('.study-goal-card').innerText(), /\/ 29/);
  await navigate(page, 'manage-data', '[data-manage-action="export-progress"]');
  const stores = await readStores(page);
  const downloading = page.waitForEvent('download');
  await page.locator('[data-manage-action="export-progress"]').click();
  const download = await downloading;
  const exported = JSON.parse(await fs.readFile(await download.path(), 'utf8'));
  assert.equal(exported.format, 'tram-on-tap-progress');
  assert.equal(exported.version, 2);
  assert.deepEqual(exported.learning, JSON.parse(stores[KEYS.state]).learning, 'v2 backup retains durable learning');
  assert.deepEqual(exported.history, [...history].sort((a, b) => b.finishedAt - a.finishedAt), 'the existing backup must retain all valid subject snapshots');
  assert.deepEqual(exported.goals, fixture.goals);
  assert.deepEqual(exported.bookmarks, { version: 1, subjects: fixture.bookmarks });
  assert.deepEqual(await readStores(page), stores, 'exporting must not modify progress');

  await resetFixture(page, mode, fixture);
  const beforeCorruption = await readStores(page);
  const broken = '{"history":';
  await page.evaluate(({ key, broken }) => localStorage.setItem(key, broken), { key: KEYS.state, broken });
  await page.reload(); await page.locator('.review-schedule-page').waitFor();
  assert.equal(await page.locator(scheduled(1)).isDisabled(), true, 'corrupt progress must fall back to an empty schedule');
  assert.equal(await page.locator(scheduled(2)).isDisabled(), true);
  await page.locator('#toast.visible').waitFor();
  assert.match(await page.locator('#toast').innerText(), /không đọc được|chưa.*đọc|lỗi/i);
  const afterCorruption = await readStores(page);
  assert.equal(afterCorruption[KEYS.state], broken, 'reading corrupt JSON must not silently overwrite it');
  assert.equal(afterCorruption[KEYS.goals], beforeCorruption[KEYS.goals]);
  assert.equal(afterCorruption[KEYS.bookmarks], beforeCorruption[KEYS.bookmarks]);

  await resetFixture(page, mode, fixture, 'bookmarks');
  await page.evaluate(key => localStorage.setItem(key, '{"saved":'), KEYS.bookmarks);
  await page.reload(); await page.locator('.bookmark-page').waitFor();
  assert.equal(await page.locator('.bookmark-card').count(), 0, 'corrupt bookmarks must produce an empty page without crashing');
  assert.equal(await page.locator('[data-action="bookmarks-practice"]:enabled').count(), 0);
  await navigate(page, 'review', '.review-schedule-page');
  assert.equal((await readSummary(page, fixture)).due, 17, 'corrupt bookmarks must not damage the review schedule');

  await resetFixture(page, mode, fixture);
  const beforeFailure = await readStores(page);
  await page.evaluate(key => {
    const original = Storage.prototype.setItem;
    const fault = { original, thrown: false };
    Storage.prototype.setItem = function (name, value) {
      if (name === key && !fault.thrown) {
        fault.thrown = true;
        throw new DOMException('Injected scheduled-practice quota failure', 'QuotaExceededError');
      }
      return original.call(this, name, value);
    };
    globalThis.__reviewScheduleStorageFault = fault;
  }, KEYS.state);
  try {
    await page.locator(scheduled(1)).click();
    await page.locator('#question-title').waitFor();
    await page.locator('#toast.visible').waitFor();
    assert.match(await page.locator('#toast').innerText(), /không lưu được|chưa lưu|phiên này/i, 'a failed progress write needs a visible warning');
    assert.equal(await page.evaluate(() => __reviewScheduleStorageFault.thrown), true);
    assert.deepEqual(await readStores(page), beforeFailure, 'a failed start write must retain all previously persisted data');
  } finally {
    await page.evaluate(() => { Storage.prototype.setItem = __reviewScheduleStorageFault.original; delete globalThis.__reviewScheduleStorageFault; });
  }
  await reloadAt(page, 'review', '.review-schedule-page');
  assert.equal((await readSummary(page, fixture)).due, 17, 'reload after a failed write must recover the earlier history');
}

async function midnightAndForeignRetryChecks(page, fixture, mode) {
  await resetFixture(page, mode, fixture, 'home');
  await page.locator('[data-action="goal-edit"]').click();
  await page.locator('#goal-form input[name="questions"]').fill('123');
  await navigate(page, 'review', '.review-schedule-page');
  assert.equal((await readSummary(page, fixture)).due, 17);
  await setNow(page, fixture.tomorrow);
  // The visibility handler shares the real timer's day-change path, without waiting for an arbitrary delay.
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await page.waitForFunction(() => document.querySelector('.review-schedule-metrics dd')?.textContent === '20');
  assert.equal((await readSummary(page, fixture)).due, 20, 'an inactive goal editor must not block review day changes');
  assert.equal(await page.locator('.review-schedule-metrics dd').first().innerText(), '20');

  for (const kind of ['scheduled', 'bookmarks']) {
    await resetFixture(page, mode, fixture, 'review');
    const foreign = await page.evaluate(({ fixture, kind, key }) => {
      const q = fixture.other[0], course = fixture.secondary;
      const a = QuizEngine.makeAttempt([q], { seed: kind === 'scheduled' ? 1201 : 1202, now: Date.now() - 60000,
        mode: 'practice', chapter: 1, subjectId: course.id, subjectName: course.name, chapters: course.chapters, label: 'Bài cũ môn khác' });
      a.answers[q.id] = q.answer; a.status = 'done'; a.finishedAt = Date.now(); a.practiceKind = kind;
      const state = JSON.parse(localStorage.getItem(key));
      state.history = [a, ...state.history]; state.reviewId = a.id; state.active = null;
      state.learning = StudyLearningState.applyAttempt(state.learning, a);
      localStorage.setItem(key, JSON.stringify(state));
      return a;
    }, { fixture, kind, key: KEYS.state });
    // Remove the other subject's saved questions so its bookmark retry is exhausted as well.
    await page.evaluate(({ key, id }) => {
      const bookmarks = JSON.parse(localStorage.getItem(key)); bookmarks[id] = [];
      localStorage.setItem(key, JSON.stringify(bookmarks));
    }, { key: KEYS.bookmarks, id: fixture.secondary.id });
    await reloadAt(page, 'history', '.history-row');
    await page.locator('[data-action="history-all"]').click();
    await page.locator(`[data-action="review"][data-id="${foreign.id}"]`).click();
    await page.locator('.score-circle strong').waitFor();
    assert.equal(await page.locator('#subject-select').inputValue(), fixture.primary.id, 'browsing a foreign result starts from the original selected subject');
    await page.locator('[data-action="retry"]').click();
    const route = kind === 'scheduled' ? 'review' : 'bookmarks';
    await page.waitForURL(url => url.hash === '#' + route);
    await page.locator(kind === 'scheduled' ? '.review-schedule-page' : '.bookmark-page').waitFor();
    assert.equal(await page.locator('#subject-select').inputValue(), fixture.secondary.id, 'exhausted ' + kind + ' retry must select the historical subject');
    assert.equal((await readState(page)).subjectId, fixture.secondary.id);
    assert.equal(await page.locator('#question-title').count(), 0);
  }
}

async function runMode({ browser, mode, url, outputRoot }) {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1050 }, timezoneId: 'America/New_York', locale: 'vi-VN',
    reducedMotion: 'reduce', acceptDownloads: true
  });
  const pageErrors = [], consoleErrors = [];
  let currentCase = 'bootstrap';
  try {
    await installClock(context);
    // Fonts are external optional resources; use local fallbacks so checks and screenshots work offline.
    await context.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, route => route.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    const page = await context.newPage();
    page.setDefaultTimeout(10_000);
    page.on('pageerror', error => pageErrors.push({ case: currentCase, message: error.message }));
    page.on('console', message => { if (message.type() === 'error') consoleErrors.push({ case: currentCase, message: message.text() }); });
    await page.goto(url + '#home'); await page.locator('h1').waitFor();
    const fixture = await page.evaluate(buildFixture, NOW);
    async function check(name, action) {
      currentCase = name;
      try {
        await action();
        assert.deepEqual(pageErrors, [], mode + ': no uncaught page errors');
        assert.deepEqual(consoleErrors, [], mode + ': no browser console errors');
        console.log('PASS ' + mode + ': ' + name);
      } catch (error) {
        error.message = mode + ' / ' + name + ': ' + error.message;
        throw error;
      }
    }
    await resetFixture(page, mode, fixture);
    await check('schedule contract: snapshots, invalid/foreign/future history, 1/3/7/14/30 days, daily cap and DST midnight', () => contractChecks(page, fixture));
    await check('home/review/bookmarks and bookmark practice: keyboard, escaping, no overflow 320–1440; review screenshots', () => responsiveChecks(page, fixture, mode, outputRoot));
    await resetFixture(page, mode, fixture);
    const settingsBeforeScheduled = await readStores(page);
    await check('scheduled priority before shuffle, reload/resume, replacement cancel/Escape, correct submit, current-pool retry, midnight reload and subject isolation', () => scheduledChecks(page, fixture));
    const settingsAfterScheduled = await readStores(page);
    assert.equal(settingsAfterScheduled[KEYS.goals], settingsBeforeScheduled[KEYS.goals]);
    assert.equal(settingsAfterScheduled[KEYS.bookmarks], settingsBeforeScheduled[KEYS.bookmarks]);
    await resetFixture(page, mode, fixture);
    await check('current library edits invalidate schedule identities while historical grading and progress survive', () => editedLibraryChecks(page, fixture, mode));
    await resetFixture(page, mode, fixture, 'bookmarks');
    await check('bookmark practice cap/chapter/subject, global mark handlers, live removal counts, latest saved retry and empty retry', () => bookmarkChecks(page, fixture, url));
    await check('daily goals and backup regression; corrupt progress/bookmarks and failed progress-write recovery', () => regressionAndStorageChecks(page, fixture, mode));
    await check('day rollover with an inactive goal editor and exhausted retry from a different subject history', () => midnightAndForeignRetryChecks(page, fixture, mode));
    assert.deepEqual(pageErrors, [], mode + ': all scenarios must finish without uncaught JavaScript errors');
    assert.deepEqual(consoleErrors, [], mode + ': all scenarios must finish without console errors');
  } finally {
    await context.close();
  }
}

async function snapshotDirectory(root) {
  let info;
  try { info = await fs.lstat(root); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  if (info.isSymbolicLink()) return [{ path: '.', type: 'symlink', target: await fs.readlink(root) }];
  if (!info.isDirectory()) return [{ path: '.', type: 'file', hash: crypto.createHash('sha256').update(await fs.readFile(root)).digest('hex') }];
  const result = [];
  async function walk(directory, relative) {
    const entries = await fs.readdir(directory, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const filename = path.join(directory, entry.name), rel = path.join(relative, entry.name);
      if (entry.isSymbolicLink()) result.push({ path: rel, type: 'symlink', target: await fs.readlink(filename) });
      else if (entry.isDirectory()) { result.push({ path: rel, type: 'directory' }); await walk(filename, rel); }
      else if (entry.isFile()) result.push({ path: rel, type: 'file', hash: crypto.createHash('sha256').update(await fs.readFile(filename)).digest('hex') });
      else result.push({ path: rel, type: 'other' });
    }
  }
  await walk(root, '');
  return result;
}

function within(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep));
}

function chromeOptions() {
  const candidates = [
    process.env.CHROME_PATH,
    process.env.PROGRAMFILES && path.join(process.env.PROGRAMFILES, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    process.env['PROGRAMFILES(X86)'] && path.join(process.env['PROGRAMFILES(X86)'], 'Google', 'Chrome', 'Application', 'chrome.exe'),
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:/Program Files/Google/Chrome/Application/chrome.exe'
  ].filter(Boolean);
  const executablePath = candidates.find(candidate => require('node:fs').existsSync(candidate));
  return executablePath ? { headless: true, executablePath } : { headless: true, channel: 'chrome' };
}

(async () => {
  const realDataPath = path.join(ROOT, 'data');
  const before = await snapshotDirectory(realDataPath);
  const resolvedRealDataPath = await fs.realpath(realDataPath).catch(error => { if (error.code === 'ENOENT') return realDataPath; throw error; });
  const outputPath = path.join(ROOT, 'output');
  await fs.mkdir(outputPath, { recursive: true });
  const outputRoot = await fs.realpath(outputPath);
  assert(!within(realDataPath, outputRoot) && !within(resolvedRealDataPath, outputRoot), 'output/ must not resolve into real data/');
  const dataDir = await fs.mkdtemp(path.join(outputRoot, 'review-schedule-browser-data-'));
  const owner = crypto.randomUUID();
  await fs.writeFile(path.join(dataDir, '.test-owner'), owner, { flag: 'wx' });
  const resolvedDataDir = await fs.realpath(dataDir);
  assert.equal(path.dirname(resolvedDataDir), outputRoot);
  assert(!within(realDataPath, resolvedDataDir) && !within(resolvedRealDataPath, resolvedDataDir), 'server dataDir must never use real data/');
  let server, browser;
  try {
    server = createServer({ dataDir: resolvedDataDir, staticDir: path.join(ROOT, 'dist') });
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', resolve);
    });
    browser = await chromium.launch(chromeOptions());
    const failures = [];
    for (const [mode, url] of [
      ['file', pathToFileURL(path.join(ROOT, 'dist', 'index.html')).href],
      ['server', 'http://127.0.0.1:' + server.address().port]
    ]) {
      try { await runMode({ browser, mode, url, outputRoot }); }
      catch (error) { failures.push(error); console.error('FAIL ' + mode + ': ' + error.message); }
    }
    if (failures.length) throw new AggregateError(failures, 'Review schedule browser checks failed in ' + failures.length + ' mode(s).');
    console.log('PASS review schedule browser check: file:// and isolated local server; installed Chrome; deterministic browser dates; screenshots in output/.');
  } finally {
    try {
      if (browser) await browser.close();
    } finally {
      try {
        if (server?.listening) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
      } finally {
        const resolved = await fs.realpath(dataDir);
        assert.equal(resolved, resolvedDataDir, 'temporary dataDir must not change during the check');
        assert.equal(path.dirname(resolved), outputRoot, 'refuse cleanup outside output/');
        assert(path.basename(resolved).startsWith('review-schedule-browser-data-'), 'refuse cleanup of a foreign directory');
        assert.equal(await fs.readFile(path.join(resolved, '.test-owner'), 'utf8'), owner, 'refuse cleanup without the unique ownership marker');
        await fs.rm(resolved, { recursive: true, force: true });
        assert.equal(await fs.stat(resolved).then(() => true, error => error.code === 'ENOENT' ? false : Promise.reject(error)), false, 'the isolated server directory must be removed');
        assert.deepEqual(await snapshotDirectory(realDataPath), before, 'real data/ must remain byte-for-byte unchanged');
      }
    }
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
