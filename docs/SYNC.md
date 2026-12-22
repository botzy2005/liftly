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
| Different sets ticked | Both kept |
| Same set changed on both | A ticked set beats an unticked one. Both ticked: the later tick, whole |
| A set removed on one while sets changed on the other | The copy with more ticked sets is used for that exercise |
| Session finished or discarded on one, more logged on the other | The history entry is kept, and so is the open session |
| Same profile, target or setting field changed on both | The device that saves last wins that field. Targets are taken whole |
| Recipes | Their own version-aware merge (`liftly-food.js`) |
| First sign-in on a device that already has data | Lists, routines and food-day marks are combined; profile and targets come from the account. A safety copy is saved first |

Limits: "later" uses each device's clock. The losing edit is not kept. Records saved before ids existed are not rewritten;
one gets an id only when you edit it. A device still running an older Liftly can overwrite newer data until it is reloaded.

## Automated tests (never touch the real Supabase)

```
node verify/sync_unit_test.js
node verify/cloud_unit_test.js
```

Both also run in `verify-live.yml`. The browser test runs the real app on two simulated devices with a simulated account.
It is run by hand, takes about 30 seconds, and needs Node and Playwright:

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
5. **Edit during sync:** open a food for editing on the phone and delete a different food on the laptop. Save on the phone. Only the food you opened changes.
