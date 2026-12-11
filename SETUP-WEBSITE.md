# Put Liftly online as your own web app

At the end you'll have a link like `https://liftly-varun.netlify.app` that you and your friends can open, sign up on with just an email, and install on the phone's home screen.

You need three free accounts: **Supabase** for logins and data, **Netlify** for the website, and optionally **Anthropic** for the Coach. Allow about 20 minutes.

> **Keep keys out of chats.** Never paste passwords or API keys into a chat, an email or a file you share, including a chat with Claude. You'll only paste them into the Supabase and Netlify dashboards.

---

## 1. Supabase: logins and data (free)

1. Go to **supabase.com** and select **Start your project**. Sign up, then create a **New project**:
   - Name: `liftly`
   - Database password: let it generate one, and save it in your password manager. Liftly doesn't need it.
   - Region: **Mumbai** (closest to India)
2. Wait until the project is ready. Open **SQL Editor**, select **New query**, paste everything from `supabase-setup.sql` (in `C:\projj`), and select **Run**. You should see "Success".
3. Open **Authentication**, then **Sign In / Providers**, then **Email**. Leave email sign-in on, and turn **Confirm email** off. Supabase's built-in email sender only sends a few emails an hour, so friends signing up at the same time could get stuck waiting for confirmation emails.
4. Open **Project Settings**, then **API** (on some dashboards it's **API Keys**). Keep this tab open, because you'll need:
   - the **Project URL** (looks like `https://abcdxyz.supabase.co`)
   - the **anon public** key (newer dashboards call it the **publishable** key)

## 2. Anthropic: the Coach and photo estimates (optional, pay per use)

Skip this step if you don't want the Coach yet. Everything else works without it.

1. Go to **console.anthropic.com**, sign up, open **Billing**, and add a small amount of credit.
2. Under **Limits**, set a **monthly spend limit** (for example $5). The bill can never exceed it.
3. Open **API Keys**, select **Create key**, and copy it. It is shown only once.

Liftly also caps each person at 40 AI requests a day (you can change this in step 3).

## 3. Netlify: the website (free)

1. Go to **netlify.com** and sign up (free plan).
2. On your PC, open `C:\projj` and double-click **`deploy-liftly.bat`**.
   - A browser tab opens. Select **Authorize** to connect the Netlify tool.
   - Back in the black window, choose **Create & configure a new project**, pick your team, and type a site name such as `liftly-varun`.
   - When it finishes, it prints your website address. Copy it.
3. In the Netlify dashboard, open your site, then **Site configuration**, then **Environment variables**, then **Add a variable**. Add these, and tick **Contains secret values** for the API key:

   | Key | Value |
   |---|---|
   | `SUPABASE_URL` | Project URL from step 1.4 |
   | `SUPABASE_ANON_KEY` | anon / publishable key from step 1.4 |
   | `ANTHROPIC_API_KEY` | the key from step 2.3 (optional) |
   | `AI_DAILY_LIMIT` | optional, default `40` requests per person per day |
   | `CLAUDE_MODEL` | optional, default `claude-haiku-5-5` (cheapest). `claude-sonnet-5-5` is smarter and costs more |

4. Double-click **`deploy-liftly.bat`** again so the site picks up the settings.

## 4. Connect the two

In Supabase, open **Authentication**, then **URL Configuration**. Set **Site URL** to your Netlify address, and add the same address under **Redirect URLs**. This makes password-reset emails send people back to Liftly.

## 5. Use it

1. Open your Netlify address, select **Create an account**, and sign up.
2. Install it on your phone:
   - **Android (Chrome):** tap **Install** on the banner, or use the menu and choose **Add to Home screen**.
   - **iPhone (Safari):** tap **Share**, then **Add to Home Screen**.
3. Send the link to your friends. Each person signs up with their own email and gets their own private data.

**To bring over your existing logs:** in the old version, go to **Progress** and choose **Export backup**. Then on the website, sign in, go to **Progress**, and choose **Import backup**.

---

## Updating Liftly later

After any change, double-click `deploy-liftly.bat`. Installed apps pick up the new version the next time they're opened.

## Good to know

- **Free-plan pause:** a free Supabase project pauses after a week with no use. If Liftly ever says accounts aren't available, open the Supabase dashboard and select **Restore project**.
- **Privacy:** row-level security means every person can only ever read or change their own rows. The API key stays on Netlify's server and is never sent to the browser.
- **Cost:** hosting and accounts are free. The Coach costs a fraction of a cent per question on the default model, and your Anthropic spend limit caps it.
- **The other versions keep working:** the local copy (`start-liftly.bat`) and the claude.ai page aren't affected by any of this.
