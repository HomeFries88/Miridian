# Deploying Miridian

The app is a static site: `npm run build` produces a self-contained `dist/`
folder with everything baked in (the Supabase URL, the anon key and the Google
client id are all **public** and safe in the browser — data is protected by
Row-Level Security, not by hiding them). So "deploying" is just hosting `dist/`.

## 1. Get it live now — Netlify Drop (no account, CLI or git needed)

1. Build (already done; re-run after any change):
   ```
   npm run build
   ```
2. Go to **<https://app.netlify.com/drop>**.
3. Drag the **`dist`** folder (`/Users/evankim/Desktop/Coding/eisen-matrix/dist`)
   onto the page.
4. You get a live URL instantly, like `https://silly-name-123.netlify.app`.
   Sign up (free) to keep it, and rename it under **Site settings → Change site
   name** (e.g. `miridian.netlify.app`).

> **Classroom paste works immediately.** Google/email sign-in and Gmail/Calendar
> import need the two config steps below, because they only trust known domains.

## 2. Make sign-in work on the new domain

Replace `YOUR_URL` with your deployed URL (no trailing slash), e.g.
`https://miridian.netlify.app`.

1. **Supabase** → your project → **Authentication → URL Configuration**:
   - **Site URL** = `YOUR_URL`
   - Add `YOUR_URL` (and `YOUR_URL/**`) to **Redirect URLs**.
   (Keep `http://localhost:5173` there too so local dev still works.)
2. **Google Cloud** → **APIs & Services → Credentials** → your **OAuth Web
   client** → **Authorized JavaScript origins** → **Add** `YOUR_URL`.
   (This is what lets the "Connect a Gmail inbox" popup work. The Supabase
   `/auth/v1/callback` redirect URI you already added stays as-is.)

Then open your URL and test: paste a Classroom list (works right away), then try
Google sign-in.

> **Live at:** https://miridian-matrix.netlify.app — Supabase + Google configured.

## Updating the live site (after a change)

The Netlify Drop deploy is a manual upload, so to publish a change:

1. Rebuild: `npm run build`
2. In the **Netlify dashboard** → your site → **Deploys** tab → drag the new
   `dist` folder onto the **"Drag and drop your site output folder here"** zone.
3. Same URL, live in a few seconds. User data (Supabase + localStorage) is never
   touched by a redeploy, so nothing is lost.

Tired of dragging? Connect a git repo for automatic deploys — see step 3 below.

## 3. Later: auto-redeploys (GitHub + Vercel/Netlify)

Netlify Drop is a one-off upload. For changes to publish automatically on every
edit, connect a git repo:

1. `git init && git add -A && git commit -m "Miridian"` (`.env` is gitignored, so
   keys aren't committed).
2. Create a GitHub repo and push.
3. Import the repo in **Vercel** (or Netlify) — framework **Vite**, build
   `npm run build`, output `dist`.
4. Because `.env` isn't in the repo, add the three vars in the host's
   **Environment Variables** (all public):
   `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_GOOGLE_CLIENT_ID`.
5. Add the new host domain to Supabase + Google exactly as in step 2.

## Going fully public (beyond you + test users)

- Google sign-in / Gmail still run in **Testing** mode, so only accounts on your
  OAuth **Test users** list can use them. To open Google sign-in to anyone — and
  especially Gmail (a restricted scope) — you need Google **app verification**
  (plus an annual security assessment for Gmail). Calendar + Classroom-paste are
  the easy public path until then.
