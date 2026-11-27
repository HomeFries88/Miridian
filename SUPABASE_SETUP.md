# Supabase setup — accounts + per-user isolation

The app code is already wired for this. Until you do the steps below, the app
just runs locally (no sign-in button appears). None of this costs money on the
free tier.

Your job is 5 short steps. Mine is already done (client, auth UI, sync, schema).

---

## 1. Create a Supabase project
1. Go to <https://supabase.com> → sign in → **New project**.
2. Pick a name + a database password (save it somewhere).
3. Wait ~2 min for it to provision.

## 2. Get your keys → put them in `.env`
1. In the project: **Project Settings → API**.
2. Copy **Project URL** and the **anon / public** key.
3. In the project folder: `cp .env.example .env`, then paste both values:
   ```
   VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJhbGci...
   ```
   Both are safe to ship in the browser — isolation is enforced by the database
   (step 3), not by hiding these.
4. **Restart the dev server** (Vite reads `.env` only at startup):
   ```
   npm run dev
   ```
   A **Sign in** button now appears top-right.

## 3. Create the table + isolation rules
1. In Supabase: **SQL Editor → New query**.
2. Paste the entire contents of [`supabase/schema.sql`](supabase/schema.sql) and **Run**.
3. This creates the `user_state` table and the Row-Level Security policies that
   guarantee each signed-in user can only read/write **their own** row.

> Want to prove it works before wiring Google? Use the **"Email a sign-in link"**
> option in the Sign in popover — it works immediately with no extra setup.
> Sign in as two different emails (use an incognito window for the second) and
> you'll see two completely separate sets of assignments.

## 4. Turn on Google sign-in
This is the part that needs a Google OAuth client.

1. **Google Cloud Console** (<https://console.cloud.google.com>):
   - Create a project (or reuse one).
   - **APIs & Services → OAuth consent screen**: set it up (External), add your
     email as a test user for now.
   - **APIs & Services → Credentials → Create credentials → OAuth client ID →
     Web application**.
   - Under **Authorized redirect URIs**, add the callback Supabase shows you in
     the next step (looks like `https://xxxxxxxx.supabase.co/auth/v1/callback`).
   - Copy the **Client ID** and **Client secret**.
2. **Supabase → Authentication → Providers → Google**: paste the Client ID +
   secret, enable it, save. (The page shows you the exact callback URL to put in
   Google.)
3. **Supabase → Authentication → URL Configuration**: set **Site URL** to your
   app URL and add it to **Redirect URLs** (e.g. `http://localhost:5173` now, and
   your deployed URL later).

## 5. Test
- Click **Sign in → Continue with Google**, approve, and you're in.
- Add an assignment. Open the app in a different browser/account → you get a
  clean, separate workspace. Neither can see or edit the other's data.

---

## Going public later (Gmail + Calendar + real users)
- **Deploy** to a stable URL (Vercel/Netlify) and add that URL to both Google's
  authorized origins/redirects and Supabase's URL configuration.
- **Google verification**: to let strangers (not just test users) sign in, and
  especially to read **Gmail** (a restricted scope), Google requires app
  verification / a security assessment. Plan for that before a public launch.
- Calendar/Gmail **import** builds on this foundation — it reuses the same Google
  sign-in; we add the calendar/gmail scopes and the fetch + map step next.

## Google Calendar import
The app can pull your upcoming Google Calendar events and turn them into
assignments (you pick which). It reuses your Google sign-in, so two one-time
things are needed:

1. **Enable the Calendar API** in your Google Cloud project:
   Google Cloud Console → **APIs & Services → Library** → search **"Google Calendar
   API"** → **Enable**. (Without this, import returns a 403.)
2. **Re-grant access**: the app now asks Google for calendar read permission, which
   your earlier sign-in didn't include. Either **sign out and sign in with Google
   again** (you'll see a calendar permission prompt — Allow it), or just click
   **📅 Import from Google Calendar** and it will send you through that prompt.

Then: click **📅 Import from Google Calendar** (top of the INPUT panel) → review the
next ~45 days of events → tick the ones you want, set each one's type → **Import**.
Re-running it skips anything already imported.

- Only works when signed in **with Google** (email-link accounts have no calendar
  token — the button will route them through Google to connect).
- The Google token is short-lived and not stored; after a page refresh the button
  will re-connect you to Google when needed.
- If you see *"scope not allowed"*: Google Cloud → OAuth consent screen → **Data
  Access / Scopes** → add `.../auth/calendar.readonly`.

## Gmail import (one or more inboxes)
Turn **recent inbox** emails into tasks. You can connect **several Gmail inboxes**
(e.g. personal + school) — each is connected with a popup, separate from your
Miridian login, so you stay signed in as one account but pull mail from many. It
only reads an inbox **when you open the importer**, shows a review list (tagged by
which inbox), and adds **only the ones you tick**. It reads subject / sender /
snippet only, never full message bodies.

Setup:

1. **Enable the Gmail API**: Google Cloud Console → **APIs & Services → Library**
   → search **"Gmail API"** → **Enable**.
2. **Add the scope**: OAuth consent screen → **Data Access / Scopes** → add
   `.../auth/gmail.readonly` if it isn't listed.
3. **Authorized JavaScript origins**: open your **OAuth Web client** (APIs &
   Services → Credentials) and add your app origin under **Authorized JavaScript
   origins** — `http://localhost:5173` now, your deployed URL later. (This is
   what lets the in-app "Connect inbox" popup work; it's separate from the
   redirect URI you added for Supabase.)
4. **Put the client id in `.env`**: copy that same OAuth client's **Client ID**
   into `VITE_GOOGLE_CLIENT_ID=…`, then restart `npm run dev`.
5. **Test users**: every Google account you connect must be on your
   **OAuth consent screen → Test users** list (max 100) while the app is in
   Testing mode.

Then: **📧 Import from Gmail** → **Connect a Gmail inbox** (pick the account, Allow)
→ repeat for any others → tick the emails to turn into tasks, set a batch due date
and a type per email → **Add tasks**. Disconnect an inbox with the × on its chip.
Tokens aren't stored, so you reconnect inboxes once per session; re-running skips
anything already added.

> ⚠️ **Public launch needs Google verification.** `gmail.readonly` is a Google
> **restricted** scope. For **you and your test users** it works now in Testing
> mode. To open Gmail import to the **public**, Google requires full app
> verification **plus an annual third-party security assessment (CASA)** — a
> bigger lift than Calendar. Plan for that before a public release (Calendar-only
> can go public much more easily).

## How it behaves (so there are no surprises)
- **Signed out:** data lives in this browser only (localStorage), exactly as before.
- **Signed in:** your data lives in your private Supabase row; writes go to the
  cloud only (never mirrored to localStorage), so nothing leaks between accounts
  on a shared computer. Works across devices.
- **First sign-in** with existing local data: that local data is pushed up to seed
  your new account.
