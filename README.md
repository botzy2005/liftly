# Liftly

A strength-training logger, food and macro tracker, bodyweight trend and coach, built as an installable web app.

**Live app:** https://botzy2005.github.io/liftly/ (after the setup below)

- Workouts: Hevy-style set logging, rest timer, exercise library, generated weekly split
- Food: portion-scaled macros from an offline catalog, plus photo and name estimates from the coach
- Progress: bodyweight and calorie chart, strength trends, weekly sets per muscle, consistency grid
- Accounts: email sign-up, private sync between phone and PC, installable on Android and iPhone, works offline

## How it's hosted

| Part | Service | Cost |
|---|---|---|
| Website | GitHub Pages, published by `.github/workflows/pages.yml` on every push to `main` | Free |
| Sign-in and data | Supabase (Auth + Postgres with row-level security) | Free plan |
| Coach and photo estimates | Supabase Edge Function `liftly-ai`, which calls the Claude API with a per-person daily limit | Pay per use, capped |

The Anthropic API key lives only in Supabase's secret store. Nothing secret is in this repository.

## Setup (one time, about 15 minutes)

> Paste keys only into the Supabase and GitHub dashboards, never into chats or files.

### 1. Supabase
1. On **supabase.com**, create a **New project**: name `liftly`, region **Mumbai**, and keep the generated database password in your password manager.
2. Open **SQL Editor**, select **New query**, paste all of `supabase-setup.sql`, and select **Run**.
3. Choose how sign-up works under **Authentication**, then **Sign In / Providers**, then **Email**: leave **Confirm email** on and new people must click a link before they can sign in (Liftly shows a "check your email" screen with a resend button, and asks for their profile after they confirm); turn it off for instant sign-up. The built-in sender only sends a few emails an hour, so for more than a handful of friends either turn it off or add your own SMTP under **Authentication → Emails**.
4. Open **Authentication**, then **URL Configuration**:
   - Site URL: `https://botzy2005.github.io/liftly/`
   - Redirect URLs: add the same address.
5. Open **Project Settings**, then **API**, and copy the **Project URL** and the **anon / publishable key**.

### 2. Coach (optional)
1. Get a key on **console.anthropic.com**: add some credit, set a **monthly spend limit**, then create an **API key**.
2. In Supabase, open **Edge Functions**, select **Deploy a new function**, then **Via Editor**.
   - Name: `liftly-ai`
   - Replace the sample code with the contents of `supabase/functions/liftly-ai/index.ts`, then select **Deploy**.
3. Open **Edge Functions**, then **Secrets**, and add `ANTHROPIC_API_KEY`. These are optional:
   - `AI_DAILY_LIMIT` (default 40 requests per person per day)
   - `CLAUDE_MODEL` (default `claude-haiku-5-5`)
   - `ALLOWED_ORIGIN` = `https://botzy2005.github.io`

### 3. GitHub Pages
1. In this repository, open **Settings**, then **Pages**, and set **Source** to **GitHub Actions**.
2. Open **Settings**, then **Secrets and variables**, then **Actions**, then the **Variables** tab, then **New repository variable**, and add:
   - `SUPABASE_URL`: the Project URL
   - `SUPABASE_ANON_KEY`: the anon / publishable key (public by design; row-level security protects the data)
   - Optional: `AI_DAILY_LIMIT` (same number as in Supabase, so the app shows the right limit), or `LIFTLY_AI` = `off` to hide the coach.
3. Open **Actions**, then **Publish Liftly**, and select **Run workflow**. After about a minute the app is live.

### 4. Use it
Open https://botzy2005.github.io/liftly/ and create your account.
- **Install on Android (Chrome):** tap **Install**.
- **Install on iPhone (Safari):** tap **Share**, then **Add to Home Screen**.

Then share the link with friends. Everyone signs up with their own email, and their data is private to them.

**To bring over your existing logs:** in the old version, open **Progress** and choose **Export backup**. Then sign in on the website, open **Progress**, and choose **Import backup**.

## Updating

Any change pushed to `main` republishes automatically, and installed apps update the next time they open.

## Running locally (no accounts)

Double-click `start-liftly.bat` (needs Node.js) and open http://127.0.0.1:4173. Data stays in that browser.

## Notes

- **Free-plan pause:** a free Supabase project pauses after a week with no use. If sign-in stops working, select **Restore project** in the Supabase dashboard.
- **Other files:** `netlify/`, `netlify.toml` and `deploy-liftly.bat` are an alternative way to host on Netlify. They aren't needed for GitHub Pages.
- **License notice:** `vendor/supabase.js` is supabase-js (MIT license, see `vendor/supabase-LICENSE`).

## First-run profile setup

After someone signs up (or signs in without a finished profile), Liftly asks five short questions: name, age, sex, height, weight, goal, experience, training days and where they train. It waits until their saved data has loaded, so returning users are never asked twice. The answers fill the same fields as **Build**, sync to their account and can be edited later in Build. People who already filled in Build with their name skip it.

## If the site says "Sync problem · saved on this device"

Open **Sync problem** (or Progress → Your data) to see the reason. "Permission denied" means the database tables are missing their API permissions: open Supabase → **SQL Editor**, paste the whole of `supabase-setup.sql` and click **Run** (it is safe to run again). Liftly keeps everything on the device meanwhile and uploads it on the next sync. Signing out or switching accounts never deletes a device's logs: they are set aside for that account and come back when it signs in again.

## Everything runs from GitHub

- **Website:** every push to `main` runs **Publish Liftly**, which builds the site with your `SUPABASE_URL` / `SUPABASE_ANON_KEY` variables and publishes it to GitHub Pages.
- **Supabase:** any change under `supabase/` (or **Actions → Set up Supabase → Run workflow**) applies the database setup in `supabase/migrations/` and deploys the `liftly-ai` function with its settings. One-time: create a token at supabase.com/dashboard/account/tokens and add it as the repository **secret** `SUPABASE_ACCESS_TOKEN`. To switch on the AI coach, also add the secret `ANTHROPIC_API_KEY` (it only ever goes to Supabase, never into the website). Optional variables: `AI_DAILY_LIMIT`, `CLAUDE_MODEL`, `ALLOWED_ORIGIN`.
- **Database changes:** add a new file to `supabase/migrations/` (named `YYYYMMDDHHMMSS_what.sql`); never edit one that has already run. `supabase-setup.sql` stays as the copy-paste version of the same setup.
- **Your PC:** run `link-to-github.bat` once (needs Git for Windows). After that, `push-to-github.bat` sends your edits and `get-from-github.bat` brings in new ones.

## Food & Fuel: how food is worked out

Type a meal the way you'd say it ("2 chapati, 1 bowl pappu, 1 tsp ghee" or "yennekatrikai with less oil").

1. **Your own recipes first, then Liftly's starter dishes** (27 common home dishes with Telugu, Tamil, Kannada and Hindi names). Calories and macros are calculated from ingredient-level reference data (grams of dal, vegetables, oil or ghee), not from a number typed in for the whole dish. This works offline and needs no AI.
2. **Anything Liftly does not recognise goes to the AI** (if it is switched on), which names the ingredients and grams; Liftly still recalculates from its ingredient table. If AI is off or unavailable you get the offline list, clearly labelled.
3. **You review every item**: portion, each ingredient's grams, and the cooking oil or ghee are editable, with a likely calorie range. When oil or portion is the main unknown, Liftly asks. Rough AI estimates must be accepted or edited before they can be saved.
4. **Save as my version** keeps your corrected recipe as a new version. Earlier versions and your food history are never overwritten (My recipes shows every version and can restore one).

**Food-day states.** A day is *Complete* or *Incomplete* only when you say so; otherwise it is *Unknown*. Unknown never counts as complete. If you add or change entries after confirming a day, it goes back to Unknown. Only Complete days feed the maintenance estimate.

**Targets need your approval.** Your targets stay what you approved. When your Complete days and weigh-ins suggest a change, Liftly proposes it with the reason and you can Accept, Edit or Decline. Every change is kept in the target history. Saving a new Build setup is your own action, so it recalculates targets directly.

### Switching AI on, and choosing the provider

Add **one or both** repository **secrets** (Settings → Secrets and variables → Actions), then run **Actions → Set up Supabase → Run workflow**:

- `ANTHROPIC_API_KEY`: Claude (pay as you go, from console.anthropic.com).
- `GEMINI_API_KEY`: Google Gemini (from aistudio.google.com; there is a free tier with daily limits, so check Google's terms).

The provider is configuration, not code. Repository **variables**: `AI_PROVIDER` (`anthropic` or `gemini`, the default), `AI_PROVIDER_MEAL` / `AI_PROVIDER_COACH` (a different provider for one kind of request), `CLAUDE_MODEL`, `GEMINI_MODEL`, `AI_DAILY_LIMIT` (default 40 per person per day). Change a variable and re-run the workflow to switch; nothing in the app changes. `AI_ALLOW_OVERRIDE=1` with `AI_MODEL_ALLOWLIST` lets a signed-in request name a model, for comparison only (off by default). Keys only ever go to Supabase, never into the website, the repository or the browser.

**No default has been chosen by measurement yet.** Run **Actions → Benchmark food AI** (needs the keys above; see `benchmark/README.md`) and pick from the table. Do not assume Gemini is cheaper: as of 2026-12-14 Claude Haiku 5.5 lists at $0.10 / $0.50 per million input / output tokens, Gemini 3.5 Flash-Lite at $0.30 / $2.50, Gemini 3.1 Flash-Lite at $0.25 / $1.50 and Gemini 2.5 Flash-Lite at $0.10 / $0.40 (Gemini output prices include thinking tokens). Check the providers' pricing pages before relying on these.
