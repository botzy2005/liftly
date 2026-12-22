# Code inspection inventory

Written 2026-12-14 during Phase 0/1. It says what was actually read, what was only mapped, and what was left out, so nothing is described as "exhaustively inspected" that was not.

**Fully inspected** = read line by line in this audit, and (where it holds logic) exercised by automated tests.
**Partially inspected** = the logic that matters for the audit was read; the rest was skimmed.
**Mapped** = function list and behaviour known, covered by automated tests, but not re-read line by line in this pass.
**Excluded** = not code Liftly runs, or third-party.

| File / region | Lines | Status | Why / notes |
|---|---|---|---|
| `liftly-research.js` | ~510 | Fully inspected | All pure maths (targets, maintenance learning, weight trend, strength, treadmill, meal parsing, ingredient table). Changed in Phase 1 (new ingredient rows, `mealPrompt` moved here). |
| `liftly-food.js` | ~420 | Fully inspected (new) | Written this phase: dish library, quantity parser, recipe versions, merge. 154 unit checks. |
| `liftly-sync.js` | ~320 | New | Pure three-way merge rules for sync (records by id, workout sets by id). Tests: `verify/sync_unit_test.js`, `verify/sets_unit_test.js`, `verify/finish_unit_test.js`, `verify/cloud_unit_test.js`, `verify/sync_browser_test.js` (two simulated devices; needs Playwright). How it works and how to test it: `docs/SYNC.md`. |
| `liftly-cloud.js` | ~325 | Fully inspected | Supabase shim for `window.claude.use('db'|'user'|'sample')`. Added `get()` in Phase 0. |
| `supabase/functions/liftly-ai/index.ts` | ~150 | Fully inspected | Auth, daily cap, provider calls. Changed in Phase 1 (provider/model configuration, `meta`). Type-checked; not run against live providers. |
| `supabase/migrations/*.sql`, `supabase-setup.sql` | small | Fully inspected | Tables, RLS, kind check, new provider/model columns (additive only). |
| `.github/workflows/supabase.yml`, `pages.yml`, `benchmark-food-ai.yml` | small | Fully inspected | |
| `build.js`, `server.js`, `service-worker.js`, `liftly-config.js` | ~140 | Fully inspected | Whitelists updated for `liftly-food.js`; service-worker cache bumped to v5. |
| `liftly-app.js` · State, migration, save/load | 243–355 | Fully inspected | Phase 0 migration block added here. |
| `liftly-app.js` · Targets, food-day states, approvals | 356–481 | Fully inspected (new) | Rewritten in Phase 1. |
| `liftly-app.js` · Workouts (session, rep targets, split generator) | 482–620 | Fully inspected | Read in this pass. No defects affecting data safety. |
| `liftly-app.js` · Training view, picker, cue overlay, new-workout modal, finish | 857–1021, 2841–2867 | Fully inspected | Read in this pass. History is no longer capped (Phase 0). |
| `liftly-app.js` · Food & Fuel, smart logging, review UI | 1022–1185, 1825–2032 | Fully inspected | Rewritten/extended in Phase 1. |
| `liftly-app.js` · Hosted/sync, backup, safety copies | 2051–2421 | Fully inspected | Rewritten in Phase 0; 30 data-safety checks. |
| `liftly-app.js` · Coach (insights, context, chat) | 2422–2550 | Fully inspected | Context now reports food-day states; the coach never changes targets. |
| `liftly-app.js` · Claude food estimate (name/photo) | 2551–2607 | Fully inspected | Fills the manual form for review; nothing is saved until you add it. |
| `liftly-app.js` · Today, vacation, morning brief | 696–743, 1471–1530 | Fully inspected | Brief now says when yesterday was not marked complete. **Vacation mode sets calories to maintenance when you switch it on; that is your own explicit toggle and does not go through an approval card (see open decision).** |
| `liftly-app.js` · Event handlers, clocks, start-up | 2618–2908 | Partially inspected | Case list reviewed and all new/changed cases read; unchanged workout cases covered by tests only. |
| `liftly-app.js` · Build form and result | 744–856 | Mapped | Covered by onboarding/nav/migration suites. Saving a Build is treated as your approval of the targets it produces. |
| `liftly-app.js` · Progress, analytics, goal curve, sodium/potassium, food-history chart | 1186–1470 | Mapped | Covered by feature/progress suites. History chart now marks Complete/Incomplete days. |
| `liftly-app.js` · Onboarding wizard | 1531–1753 | Mapped | Covered by `onboard_test` (50 checks). |
| `liftly-app.js` · Weigh-in, yesterday dialog (read), treadmill calculator | 1754–1824 | Partially inspected | Yesterday dialog read; treadmill maths lives in `liftly-research.js` (read). |
| `liftly-app.js` · Reference data tables (food catalogue) | 31–242 | Mapped | Static data. |
| `index.html` | ~1590 | Mapped | Markup and CSS; only the rules added in Phase 0/1 were read. |
| `science.html` | ~204 | Mapped | Static method notes. Not updated for the approval model yet. |
| `vendor/supabase.js` | — | Excluded | Third-party library (licence kept alongside). |
| `icons/`, `manifest.webmanifest`, `README*.md`, `*.bat` | — | Excluded | Assets and helper scripts, no app logic. `.bat` files are Windows helpers for pushing/pulling the repo. |
| Test suites (`/home/claude/*.py`, `fooduni_test.js`) | — | Excluded from the app | They are the evidence, not product code. |

## What this does not claim
- Liftly has not been run against a live Supabase project or live AI providers from this environment (no external network, no API keys here). Every cloud test uses a faithful fake.
- "Mapped" regions are tested through the browser suites, which is good evidence of behaviour but not a line-by-line review.
