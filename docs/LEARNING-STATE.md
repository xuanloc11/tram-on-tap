# Durable learning state

[README](../README.md) · [Contributing](../CONTRIBUTING.md)

Run commands from the repository root; file paths below are relative to that root.

[`dist/learning-state.js`](../dist/learning-state.js) exports `StudyLearningState` in the browser and the same API via CommonJS. Load `engine.js` and `library.js` first, then `learning-state.js`, then the schedule and progress backup modules. There are no external dependencies and no dependency from learning state back to the schedule.

Store the object in **`state.learning`**, inside the existing `tram-on-tap-v1` localStorage value. The learning schema is version 1, scheduling algorithm version 1. Its `historyMigrated: true` marker means initialization has completed, including when there was no valid history. Only an **absent** `state.learning` should trigger migration. An existing null, undefined, corrupt, or unsupported value must raise an error and preserve the saved bytes; do not replace it with an empty object or replay history over it.

## Integration APIs

```js
const Learning = globalThis.StudyLearningState;
const learning = Object.hasOwn(saved, 'learning')
  ? Learning.validate(saved.learning)
  : Learning.migrate(saved.history, seedBank, Date.now());
// Persist initialization once, then always use/validate the saved learning object.
```

- `empty()` returns an initialized, migrated state with no records.
- `validate(value)` throws for unsupported schemas, invalid content, duplicate identities, inconsistent scheduling fields, or invalid counters. It returns a detached copy on success.
- `migrate(history, legacyBank = [], now = Date.now())` deterministically rebuilds from all available valid completed history, without a 50-attempt limit. It skips invalid, active, future, and duplicate-ID attempts. Missing historical attempts cannot be reconstructed. Calling it again with the same input and cutoff returns the same result; it does not merge into existing progress. The migration marker prevents replay on reload.
- `applyAttempt(learning, attempt, legacyBank = [])` validates both inputs and returns a new learning object. It accepts only completed attempts with valid immutable snapshots, using `QuizEngine.upgradeAttempt`, `QuizEngine.isValidAttempt`, and library snapshot validation. It throws for invalid attempts. It does not read a clock; callers accepting arbitrary imported attempts can use `validateAttempt(attempt, legacyBank, now)` to enforce a cutoff first.
- `get(learning, subjectId, question)` returns a detached matching record or `null`. A question from another subject cannot match. Invalid learning or question content throws. Metadata such as chapter, explanation, source, topic, difficulty, or subject name is not part of the identity.
- `validateAttempt(attempt, legacyBank = [], now?)` returns a detached, upgraded completed attempt or throws. The optional cutoff rejects future finish times. Snapshot attempts never need a current bank; genuine old attempts without snapshots need their original legacy bank.
- `prepareAttempt(state, attempt, legacyBank = [], now = Date.now())` purely prepares new state: updates durable learning, prepends the completed attempt and retains 50 entries in the existing history order, sets `active` to the detached completed attempt, and sets `reviewId`. Other state fields are preserved. It initializes learning only if the property is absent.
- `commitAttempt({ storage, key = 'tram-on-tap-v1', state, attempt, legacyBank = [], now = Date.now() })` prepares the entire next state, performs **one** `storage.setItem(key, JSON.stringify(next))`, and returns `next` only after success. Validation, serialization, and storage errors throw without modifying the input state. Publish the returned state to the UI only after success.

```js
// Build a completed copy; do not mutate the live active attempt before saving.
const completed = { ...state.active, status: 'done', finishedAt: Date.now(), reason: 'manual' };
state = Learning.commitAttempt({ storage: localStorage, state, attempt: completed, legacyBank: seedBank });
const schedule = StudyReviewSchedule.summarize({ bank, history: state.history, subject, learning: state.learning });
const record = Learning.get(state.learning, subject.id, question);
const answered = record !== null && record.counters.correct + record.counters.wrong > 0;
const latestMistake = record !== null && !record.correct;
```

## Records and scheduling

Each record contains `subjectId`, question `id`, `question`, ordered `options`, `answer`, `stage`, `lastReviewedAt`, `dueAt`, `correct`, `lastAdvancedDay`, `lastAttemptId`, and `counters: { correct, wrong, unanswered, reviews }`. Counters are nonnegative safe integers; their sum equals `reviews`, which is positive for every stored record. Unseen content has no record. `correct` describes the latest accepted completion, including `false` for unanswered questions. Every accepted completion increments `reviews` and exactly one outcome counter.

Identity is the exact JSON tuple `[subjectId, id, question, options, answer]`, without hashing or text normalization. Editing any identity field makes the question unseen. Old identities are retained, so restoring the exact old content restores its old progress. This deliberately costs storage proportional to distinct reviewed content, never to the number of attempts. Deleting subjects/questions does not erase their learning records.

Correct answers advance through intervals of 1, 3, 7, 14, and 30 local calendar days, capped at stage 5. Repeated correct answers on the same calendar day do not advance again. Wrong or unanswered completions reset to stage 0 and become due immediately; a subsequent correct answer, even that same day, restarts at stage 1, matching the existing schedule. Due dates use local calendar midnight through daylight-saving changes. Stored due timestamps survive reload and backup without recalculation; later completions use the device's current timezone.

Each identity keeps a completion high-water mark `(lastReviewedAt, lastAttemptId)`, with lexical ID order breaking equal timestamps. Exact immutable retries are ignored, including after intervening newer reviews and after history eviction or reload. Older/out-of-order completions are ignored **for that identity**, including their counters; they can initialize other identities without progress. Deliver live completions chronologically. Migration sorts all available valid completions before applying them, so their counters are complete. Equal-time migration uses the ID tie-break rather than the legacy history-array tie order. Reusing an ID with changed content/time is outside the immutable-attempt contract; this is not a general event merger or a global deduplication log.

`StudyReviewSchedule.summarize({ bank, history, subject, now, learning })` and `selectDue(context, chapter)` use durable records whenever the context has its own `learning` property. History is then unnecessary. Invalid durable state, including an explicit undefined/null property, throws rather than falling back. Omitting `learning` retains the previous 50-attempt behavior. A summary requested before a record's latest review hides that record; durable state cannot reconstruct an earlier historical schedule.

## Backup and restore

`StudyProgressBackup.create({ history, goals, bookmarks, learning }, legacyBank?, now?)` emits strict **version 2**, adding top-level `learning`. Omitting that property rebuilds learning from the available history at the supplied export time; an explicitly invalid property throws. Export the current `state.learning` to preserve progress older than the retained history.

`validate(payload, legacyBank?)` accepts strict v1 and v2 envelopes and returns detached validated data at the original backup version. V1 cannot contain `learning`; v2 must contain valid `learning`. Both retain immutable history grading, the 50-attempt history limit, and the 20 MB file limit.

`restore(payload, { storage, state, legacyBank = [], now = Date.now() })` replaces history, goals, bookmarks, and durable learning. V2 restores its durable records. **V1 always rebuilds learning from its restored valid history**, replacing any existing durable progress; the confirmation UI must explain this limitation. It never mixes destination learning into the restored data. Active attempts, including Today mode, are preserved by their active status, along with other state settings. The library is not changed. Learning is embedded in the single state write; the existing three-key restore transaction rolls all successful writes back to their exact previous bytes if a later write fails, and reports rollback failure explicitly.

## Today session schema and completion

The active attempt remains in `state.active`, with native engine `mode: "today"`. It has ordered unique question IDs, shuffled option orders, immutable question/chapter snapshots, answers, flags and current position, like existing exam/practice attempts. Today supports mixed chapters, up to 60 questions. The current selector estimates one question per minute for 5/15/30-minute settings, so normal sessions contain up to 30 questions. Only due or unseen current content is eligible; future-due content is excluded. Wrong/unanswered due questions come before other due questions, and chapters alternate inside each priority category. Seeded ties are deterministic and independent of bank-array order.

Top-level `durationMinutes`, `deadline`, `chapter` and `examId` are `null`. The additional `today` object has exactly `{durationMinutes: 5|15|30, newShare: integer 0..100, paused: boolean, elapsedMs: nonnegative safe integer, runningSince: timestamp|null}`. While running, active time is `elapsedMs + now - runningSince`. Pausing freezes active time and clears `runningSince`; resume restarts it without changing answers or selection. A running reload continues the same clock. There is no time expiry or automatic completion. Settings for later sessions live in `state.todaySettings[subjectId]` and survive progress restore, but are excluded from progress backups.

`StudyTodaySession.complete(active, now)` produces a detached completed attempt, freezes its active time, and never writes history/learning/storage. The app passes that copy to `Learning.commitAttempt`. If validation or storage fails, it keeps the active attempt and prior durable state, reports the error, and offers completion again. Choosing answers, changing position/flags, pausing, resuming or replacing an unfinished session never applies learning. Explicit completion, including blank questions, updates learning once. The final summary uses snapshot grading, active elapsed time and the current subject bank's remaining due/unseen counts and next review date. Historical result views and daily-goal statistics retain their documented history-based scope. Current-content chapter progress and recommendations use the durable projection described below.

The focused checks are `node tests/unit/learning-state-test.cjs`, `node tests/unit/progress-backup-test.cjs`, `node tests/unit/review-schedule-test.cjs` and `node tests/unit/today-session-test.cjs`, all included in `npm test`. `node tests/browser/milestone-browser-check.cjs` checks real Chrome in file and isolated local server modes, including migration/reload, last-50 retention, write failures, v1/v2 transfer, immutable grading, keyboard controls and seven viewport widths from 320 through 1440 pixels.

## Current-content views and seven-day forecast

Load `learning-view.js` after `learning-state.js` and before progress/study-plan. `StudyLearningView.project({bank, subject, learning, now?})` validates durable state and returns detached matching records alongside current questions. The projection is read-only, excludes records reviewed after the requested clock, and matches subject plus exact ID/text/options/answer identity. Metadata edits or chapter moves keep progress; removed/changed content and foreign subjects do not contribute. No schema or backup version changes are needed.

`selectQuestions(context, 'unseen'|'mistakes', chapter?)` supplies the same pools used by progress counts, home recommendations, chapter practice and focused retry. Here the legacy internal name `unseen` means **never answered**: counters.correct + counters.wrong is zero. A blank-only record is reviewed but not answered; an answered-then-blank record remains answered coverage and is a latest mistake. Today/schedule's **never reviewed** definition is deliberately different and is explained in the UI. Progress and study-plan accept an own `learning` property as authoritative (even invalid/undefined must throw); omitting it retains their legacy history-only behavior. Historical attempt counts are not inferred from question counters; the UI labels retained-history counts explicitly.

`StudyReviewSchedule.forecast(context)` uses the schedule's current-content/cutoff rules and produces seven local calendar buckets, starting today, plus dueNow, laterToday, outside, scheduled, unseen and inWindow. Overdue records enter today once; later-today records are distinct from dueNow. All future boundaries are independent local day starts, including midnight DST transitions; no fixed 24-hour arithmetic. Each currently scheduled question belongs either to one bucket or outside the window, so inWindow + outside = scheduled. No future repeats or completion trends are fabricated. The forecast is read-only and recalculates on rendering, restore, completion and midnight refresh.

`tests/unit/durable-views-test.cjs` covers projection/selector semantics, history retention, identity/isolation, strict validation, calendar reconciliation and New York/Santiago DST. `tests/browser/durable-views-browser-check.cjs` uses isolated file/local browser stores and temporary server data, exercises public practice/retry/restore flows, and captures responsive screenshots at 320/1440 while checking seven viewport widths.

## Learning-aware question explorer

`StudyExplorer.search/filter/render(context)` accept optional own `learning`, `now`, `learningStatus` and `savedOnly`, alongside existing bank/subject/query/chapter/page/bookmarks. With learning present, the explorer uses `StudyLearningView.project` and rejects invalid durable state. Status values are `all`, `unseen` (never reviewed), `unanswered` (never answered), `mistakes` (latest wrong or blank), `correct` (latest correct), `due` (dueAt <= now), and `upcoming` (dueAt > now). Categories overlap. Displayed per-status counts apply query/chapter/bookmark constraints before the chosen status; pagination applies after all filters. Current content identities, future-review exclusion and metadata behavior match durable progress views.

Omitting learning keeps content-only callers compatible: learning filtering is unavailable, the renderer explains it and disables that select, with no inferred badges. The app uses this path while corrupt progress is blocked, keeping the original stored bytes. All reads and answer disclosure are side-effect free. Lookup filters are in-memory view state, reset on subject change/reload, and recomputed with the current clock on search/render. Filtered practice saves its own detached filter metadata as described below; lookup alone never changes learning or active attempts. Bookmark updates re-render counts and clamp pagination while preserving surviving open disclosures and pending form values.

`tests/unit/question-explorer-test.cjs` covers status identities/intersections/counts, strict validation, pagination and fallback. `tests/browser/explorer-learning-browser-check.cjs` verifies real Chrome in file and isolated server modes, bookmarks/page removal, pending filters/disclosures/focus, read-only progress, subject/content changes, clock refresh, corrupt-state preservation, injection escaping and seven viewport widths.

## Practice from filtered explorer results

`StudyExplorer.validatePracticeFilters(value)` accepts exactly `{query, chapter, learningStatus, savedOnly}`: a trimmed query up to 300 characters, an empty or canonical positive safe-integer chapter string, a supported learning status, and a boolean. It returns a detached copy. `practiceQuestions(context, chapterId)` requires valid own learning, validates the saved filter and a chapter that still exists, and returns all matching questions in that chapter across all pages. It never replaces the saved chapter restriction or widens an empty pool.

Attempts reuse native engine `mode: "practice"`, one chapter and at most 12 questions with immutable snapshots, answers, flags and option shuffle. They add `practiceKind: "explorer"` and `explorerFilters` containing the validated filter. Existing attempt/backup extensibility preserves this metadata through reload, immutable grading, history and v2 transfer without a schema bump. The metadata is validated again before use: malformed or missing filters, or a present explorerFilters property with a missing/inconsistent practiceKind marker, cannot trigger broad fallback practice, while historical grading remains available. `previousIds` prioritizes different current matches on retry.

The app captures applied filters (not unsent form edits), subject and chapter at click time and reselects the current pool after any replacement confirmation. An empty pool preserves the active attempt and returns to the saved lookup filter. New drafts use the same state persistence helper as Today: write first, then replace in-memory state and navigate. Failed starts leave the old draft/state bytes intact. Answering or bookmarking does not apply learning; completion uses the existing atomic durable commit. Returning to the explorer retains an active draft. Historical retry uses the original subject, chapter and filter with current library/learning/bookmarks/clock, never the current lookup form.

`tests/unit/question-explorer-test.cjs` covers strict filter metadata, all-page/chapter pools, caps, deterministic retry prioritization and backup/reload roundtrip. `tests/browser/explorer-practice-browser-check.cjs` exercises real Chrome file/local flows, draft replacement/cancel, quota failures on start/completion, reload/resume, confirmation-time pool changes, historical/empty retry, corrupt progress, escaping and responsive layouts.
