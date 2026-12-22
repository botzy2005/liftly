# Liftly release log

Newest first. One entry per release: what changed, how it was tested, how it went live, and what is still open.
This file is public. Never put names, email addresses, keys or personal records in it.

---

## Release 2: clearer screens, past-day food, offline sign-in (not live yet)

Status: waiting for approval on pull request #2 (commit `8bd04f9`, plus this log). No Supabase table, policy or setting changes.

### Your data is safer

| Change | Before |
|---|---|
| Notes you write on an exercise are saved with the finished workout, shown next time and in history | They were deleted when you pressed Finish |
| If a workout is finished on two devices, both notes are kept | – |
| Signed in but offline for a while: Liftly stays open, saves on the device and syncs by itself when you are back | The sign-in screen covered the app |
| A form you are filling in is never wiped by a background redraw | A sync update, or the automatic backup about 4 seconds after opening, could clear what you were typing |
| Left open past midnight, Liftly moves to the new day by itself | New entries could go to the day before |

### Screens

- **Today** has one clear next step for each situation: planned, in progress, unfinished, done, rest day, vacation, no workouts. It is about 1,850 px tall on a 390 px phone, down from about 3,200.
- **Food** opens any earlier day to view, correct or add food. Changing a day you had marked complete asks you to confirm it again. "Log again" re-adds a regular food in one tap.
- **The same number everywhere.** 7-day average weight, weight trend, average calories and workouts this week now match on every screen. Averages leave out today and days marked incomplete.
- **Readiness** says when your choice is from an earlier day, on Today, in the page header, in Training and in the brief. It is never reset. Its value and its effect on targets are unchanged.
- **Steps** are the day's total so far: a new entry replaces the day's steps instead of adding to them. A lower number asks first. If two devices enter steps while apart, the later reading is kept. Cardio minutes are still added. Steps already logged are not changed.
- **Training** keeps the exercises at the top once a workout has started. History is one tidy column. Focus shows your last note, except on screens under 700 px tall.
- **Speed.** On a simulated slow phone with 970 weigh-ins and 2,400 foods, Food and Progress open in about 0.4 s, down from about 2.7 s.
- **Phones.** Small text raised to about 11 px or more outside Focus. No sideways scrolling at 360, 390, 820 and 1366 px.

### Not changed

`liftly-research.js` (targets, progression, PR, TOP SET and next-set maths) and `liftly-food.js` are untouched. The live and new versions were given the same data and the same workout: every stored record, target, verdict, suggestion and PR was identical.

### Tests

- 624 of 624 checks, 102 of them new (`verify/screens_browser_test.js`, and note merging in `verify/finish_unit_test.js`). They also pass on GitHub.
- 154 of 154 in the end-to-end test on a local copy of the server (run on `8bd04f9`, before the steps and readiness decisions were added).
- Updating from release 1, opening offline and going back to release 1 all kept every record and note.

`.github/workflows/tests.yml` now runs on every pull request, and publishing stops if a test fails.

### Undo

Close Liftly on every device, revert the pull request on GitHub and merge the revert. Wait 10 minutes, then reopen one device at a time.
Release 1 can still read everything release 2 saves. Notes saved by release 2 stay in the data but are not shown.

---

## Release 1: sync safety (live since 22 December 2026, 20:04 UTC)

- Pull request #1, merged as `6183fb5` (commits `fea0710`, `0ff8ae1`, `60b4536`, `f257463`).
- Two devices no longer overwrite, lose or double each other's entries. A workout finished on two devices becomes one history entry. Details: [docs/SYNC.md](docs/SYNC.md).
- **Tests before merging:** 522 of 522 checks; 154 of 154 in the end-to-end test on a local copy of the server; 14 of 14 upgrade and rollback checks; 24 of 24 with three devices.
- **Deployment:** "Publish Liftly" run 51156802434 succeeded. All 18 live files matched the release. The live site opened without errors, signed out, on desktop and an emulated phone.
- **Undo:** close Liftly everywhere, re-run all jobs of [the last good publish](https://github.com/botzy2005/liftly/actions/runs/50281173601) (possible until about 17 January 2027), then revert PR #1. Wait 10 minutes and reopen one device at a time.

---

## Open risks

1. A page left open since before release 1 can still overwrite newer entries until it is reloaded.
2. Not tested on a physical phone, or signed in against the real Supabase project. Tests use a local copy and made-up data.
3. A workout finished on two devices can still give two entries in the rare cases listed in docs/SYNC.md.
4. A device with a wrong clock can win or lose an edit it should not.
5. An entry deleted on one device comes back if it was edited on another before they synced.
6. A connection that hangs without failing pauses syncing until Liftly is reloaded.
7. After a failed attempt to renew an offline sign-in, the Supabase library waits up to a minute, so syncing can resume about a minute after the connection returns.

## Decisions made by the owner

- **Steps** (22 December 2026): a new steps entry replaces the day's total. Done in release 2.
- **Readiness** (22 December 2026): never reset it automatically; mark an old choice as outdated. Done in release 2. No change to workout calculations without showing the impact first.

## Next project

VXS routine migration: recover the real training split and exercises from VXS, move the routine into Liftly, and build personal exercise recommendations from training history. Old VXS workouts must not be added as newly completed sessions. Separate branch and pull request, after release 2.
