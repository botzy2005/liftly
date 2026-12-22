# Sync: how it combines devices, and how to test it

Code: `liftly-sync.js` (merge rules), `liftly-cloud.js` (account reads and writes), `liftly-app.js` (when to push and pull).

## How a save works

1. Each account row's `updated_at` is its version. A save only lands if the row still has the version this device last saw.
2. If another device saved first, nothing is overwritten. Liftly reads the account, merges, and tries again.
3. Merging is three-way: this device, the account, and the last version both agreed on.

## When both devices change the same thing

| Same record or field | Result |
|---|---|
| Food entry edited on both | One entry: the later edit, whole. Fields are never mixed |
| Entry edited on one, deleted on the other | Kept, with the edit |
| Entry deleted on both, or deleted on one and untouched on the other | Deleted |
| Sets and exercises in an open workout | See [Workout sets](#workout-sets) |
| Session finished or discarded on one, more logged on the other | The history entry is kept. The newly completed sets stay in the open session; the finished ones do not come back |
| Same profile, target or setting field changed on both | The device that saves last wins that field. Targets are taken whole |
| Recipes | Their own version-aware merge (`liftly-food.js`) |
| First sign-in on a device that already has data | Lists, routines and food-day marks are combined; profile and targets come from the account. A safety copy is saved first |
| Notes on an exercise, when a workout is finished on two devices | Both are kept, one per line; the same note is not repeated |
| Signed in, but the sign-in expired while offline | Liftly stays open and saves on the device. It renews the sign-in and syncs when the connection is back (up to about a minute). The sign-in screen appears only if the server refuses the renewal |

Limits: "later" uses each device's clock. The losing edit is not kept. Records saved before ids existed are not rewritten;
one gets an id only when you edit it. A device still running an older Liftly can overwrite newer data until it is reloaded.

## Workout sets

Every set in an open workout has an id. The sets a workout starts with are named by slot (`p1`, `p2`, …), so two devices
that open the same workout agree on them. A set you add gets an id of its own. Sets are matched by id, never by position.
Sets already open when Liftly is updated are named by their position at that moment.

Each set is handled as follows, comparing this device, the account and the last version both agreed on:

| Situation | Result |
|---|---|
| Added on one device, or different sets added on both | All kept |
| Changed on one device only | That change |
| Removed on one, untouched on the other (completed or not) | Removed |
| Removed on one, completed or corrected-while-completed on the other since they last synced | Kept |
| Removed on one, only retyped (not completed) on the other | Removed |
| Every set removed between the two devices | The first one is kept: an exercise always has a set |
| Same set changed on both, completed on only one | The completed one |
| Same set changed on both otherwise | The later change (`editedAt`). At the same instant, a fixed comparison of the contents |

- **Values stay together.** Weight, reps, RIR, RPE, type, target and tick are always taken from one device as a whole.
- **Same answer everywhere.** Whichever device merges, the result is the same. A retried save adds nothing.
- **Set order.** Existing order is kept. Sets added on both devices at the same place are put in the order they were added.
- **Exercise order.** If one device moved exercises, its order is used, and exercises added on the other go after the one they followed. If both moved them, the device that saves last wins.
- **Removed exercises and routines.** Kept if the other device completed or added a set there since they last synced.
- **Suggestions.** An open next-set suggestion follows the set it was based on. It is dropped if that set is gone, no longer completed, or ended up with other values. How suggestions are calculated is unchanged.
- **On screen.** Buttons and inputs name their set (`data-sid`), so a sync while you train cannot redirect a tap or typing to another set.
- **History.** Finished workouts keep their exercise and set ids (see [below](#one-workout-finished-on-two-devices)). Existing history is not touched.

Trade-offs: if both devices complete the *same* planned set with different numbers, that is one set edited twice, so only the
later numbers are kept.

## One workout finished on two devices

A finished workout is saved with three extra details: when it was started (`run`), and the ids of its exercises and sets.
If the same workout is finished on two devices, sync combines the two entries into one.

**When two entries count as the same workout.** Same routine, and either started at the same instant (the start time syncs
while a workout is open) or sharing a set that was ticked at the same instant. Names, dates and similar numbers are never
used as proof.

**What the combined entry holds.** Every completed set from both. A set both have is kept once, with its later correction, or
with its RIR if only one has it. Unticked sets follow the entry with more completed sets. Set count and volume are counted
again with the app's own function. The end time and duration come from the first Finish pressed after the last completed set.

**When both entries are kept on purpose:**

- The same set was completed separately on each device with different numbers.
- A set was completed more than 12 hours after the other entry was finished, so it is probably another day's training.
- The routine was started separately on each device before they had synced.
- Either entry was saved before this change, or by a device still running an older Liftly.

Finishing on one device and then ticking more sets in the same workout on another adds those sets to the finished entry once
you press Finish there. Deleting a combined entry deletes it everywhere. If one device deletes an entry while another adds
sets to it, it is kept.

## Automated tests (never touch the real Supabase)

```
node verify/sync_unit_test.js
node verify/finish_unit_test.js          # includes 4,000 random three-device workouts
node verify/sets_unit_test.js            # includes 3,000 random three-device histories; SEED=123 replays one
node verify/cloud_unit_test.js
```

All tests run on every pull request and before every publish (`.github/workflows/tests.yml`).
The browser test runs the real app on two simulated devices with a simulated account. To run it by hand you need Node and Playwright:

```
npm install --no-save playwright
npx playwright install chromium
node verify/sync_browser_test.js                          # everything
node verify/sync_browser_test.js stale-device,slow-read   # chosen scenarios
LIFTLY_ROOT=/path/to/other/copy node verify/sync_browser_test.js   # another version, for comparison
```

It should end with `0 failed`. Scenario names are the keys of `S` in the file.

## Check on two real devices (after a deployment)

Use a separate test account, not your own. Reload Liftly on both devices first, and check each says Synced.

1. **Live update:** log a food on the phone. It appears on the laptop within about a minute.
2. **Offline:** put the phone in airplane mode, log one food there and another on the laptop. Turn airplane mode off. Both devices show both foods, once each.
3. **Same entry:** with the phone offline, edit one food on the phone, then edit the same food on the laptop. Reconnect. One entry remains, with the laptop's (later) values.
4. **Workout:** tick two sets on the phone, then switch workout on the laptop. The ticks are still there on both.
5. **Extra sets:** with the phone offline, add and tick a set on the phone, then add and tick one in the same exercise on the laptop. Reconnect. Both sets are there, each with its own numbers.
6. **Finish twice:** start a workout and let both devices show it. Turn on airplane mode on the phone, tick a set there and finish. Tick a different set on the laptop and finish. Reconnect. History shows one workout with both sets.
7. **Edit during sync:** open a food for editing on the phone and delete a different food on the laptop. Save on the phone. Only the food you opened changes.
