const PROJECT_ROOT = require('../helpers/project-root.cjs');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('../helpers/browser-runtime.cjs');
(async () => {
  const browser = await chromium.launch({ headless: true, executablePath: process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe' });
  try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const url = pathToFileURL(path.resolve(PROJECT_ROOT, 'dist/index.html')).href;
    for (const kind of ['mistakes', 'unseen']) {
      for (const exhausted of [false, true]) {
        await page.goto(url);
        await page.locator('h1').waitFor();
        const expected = await page.evaluate(({ kind, exhausted }) => {
          const E = QuizEngine;
          const library = StudyLibrary.createDefault([...QUESTION_PART_12,...QUESTION_PART_3,...QUESTION_PART_45], E.CHAPTERS);
          const subject = library.subjects[0];
          const bank = library.questions.filter(q => q.subjectId === subject.id && q.chapter === subject.chapters[0].id).slice(0, 3);
          library.questions = bank;
          library.exams = [];
          const a = E.makeAttempt(bank, { seed: 13, mode: 'practice', chapter: subject.chapters[0].id, subjectId: subject.id, chapters: subject.chapters });
          a.practiceKind = kind;
          a.status = 'done'; a.finishedAt = Date.now();
          for (const q of a.questionSnapshots) a.answers[q.id] = q.answer;
          if (!exhausted) delete a.answers[a.questions[0].id];
          localStorage.setItem('tram-on-tap-library-v2', JSON.stringify(library));
          localStorage.setItem('tram-on-tap-w07-applied', '1');
          localStorage.setItem('tram-on-tap-v1', JSON.stringify({ active: null, history: [a], reviewId: a.id, subjectId: subject.id }));
          return a.questions[0].id;
        }, { kind, exhausted });
        await page.goto(url+'#result');
        await page.reload();
        await page.locator('[data-action="retry"]').click();
        if (exhausted) {
          await page.waitForURL('**#chapters');
          assert.equal(await page.locator('#question-title').count(), 0);
        } else {
          await page.locator('#question-title').waitFor();
          const active = await page.evaluate(() => JSON.parse(localStorage.getItem('tram-on-tap-v1')).active);
          assert.equal(active.practiceKind, kind);
          assert.deepEqual(active.questions.map(q => q.id), [expected], kind+' retry stays within the remaining pool');
        }
        await page.evaluate(() => localStorage.clear());
      }
    }
    assert.deepEqual(errors, []);
    console.log('PASS focused browser: mistakes/unseen retry uses remaining pool; exhausted pools return to chapters; no JS errors.');
  } finally { await browser.close(); }
})().catch(e => { console.error(e); process.exitCode = 1; });
