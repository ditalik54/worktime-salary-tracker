# Deploying (free domain)

Two free options are prepared. Both serve the same static build; data always lives in Supabase.

## Option A: GitHub Pages (already configured in this repository)

Address: `https://<github-login>.github.io/<repo>/`, e.g.
`https://ditalik54.github.io/worktime-salary-tracker/`.

1. The workflow pushes the built site to the `gh-pages` branch. Repository → **Settings → Pages** → Source: **Deploy from a branch** → `gh-pages` / `(root)` (often set automatically). On a phone, open the settings page with the browser's *Desktop site* mode.
2. Repository → **Settings → Secrets and variables → Actions → Variables** → add
   `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (public values only).
3. **Actions → Deploy to GitHub Pages → Run workflow** (it also runs on every push to `main`).
   The workflow type-checks, lints and tests before publishing.
4. Supabase → **Authentication → URL Configuration**: Site URL
   `https://<login>.github.io/<repo>/` and add Redirect URL `https://<login>.github.io/<repo>/**`.

Until the two variables are set, the site shows the "Supabase не налаштовано" screen.
GitHub Pages on a public repository is free; for a private repository it needs a paid GitHub plan.

## Option B: Vercel

### Licence of the free plan

Vercel's **Hobby** (free) plan is for **personal, non-commercial use only**. Using it
for yourself is fine. If you deploy this app for a paying client, for a company, or
for any commercial purpose, you need a **Pro** (or Enterprise) plan, or a different
host (any static host works, e.g. Netlify, Cloudflare Pages, or your own server,
because the app is a static SPA). See <https://vercel.com/legal/terms>.

## 1. Push the code to GitHub

See the README section *Upload to GitHub*.

## 2. Import the project

1. <https://vercel.com/new> → **Import Git Repository** → choose your repository
   (grant Vercel access to it if asked).
2. Framework preset: **Vite** (detected automatically; `vercel.json` also sets it).
   Build command `npm run build`, output directory `dist`.
3. **Environment Variables** (add for *Production* and *Preview*):

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | `https://<ref>.supabase.co` |
   | `VITE_SUPABASE_PUBLISHABLE_KEY` | `sb_publishable_…` |

   Only these public values. Never add the secret / service_role key.
4. **Deploy**.

`vercel.json` already contains the SPA rewrite (every path serves `index.html`, so
refreshing `/payments` works), long-lived caching for hashed assets and basic security
headers.

## 3. Connect Supabase to the production URL

Supabase → **Authentication → URL Configuration**:

* **Site URL** = `https://<your-project>.vercel.app` (or your custom domain)
* **Redirect URLs** += `https://<your-project>.vercel.app/**`

Without this, confirmation and password-reset emails link to the wrong address.

## 4. Updates

Every push to the default branch deploys to production; pushes to other branches get
preview URLs. Database data is not touched by deployments. Schema changes are made
only through new files in `supabase/migrations/` (apply with `npx supabase db push`
or the SQL editor).

**Order for a release that has new migrations** (for example the countries and tax
release, `20261204000001_*` and `20261204000002_*`): apply the migrations first, then
deploy the site. The new site reads the new columns and tables; the old site keeps
working on the migrated database because the migrations only add things.

If you change environment variables, trigger a **Redeploy**: `VITE_` variables are
baked in at build time.

## 5. Production verification checklist

- [ ] Opening `https://<domain>/` without being signed in redirects to `/login`.
- [ ] Refreshing `https://<domain>/statistics` loads the app (no Vercel 404).
- [ ] Registration sends a confirmation email whose link opens your domain.
- [ ] After confirming, you can sign in; **Налаштування** shows PLN, day 25, period from the 10th.
- [ ] Set rate and tax, add an object and an entry: the dashboard numbers update.
- [ ] Refresh the page, close the browser, sign in from a phone: the entry is still there.
- [ ] "Забули пароль?" sends an email that opens `/reset-password` on your domain.
- [ ] Register a second account in a private window: it sees none of the first account's data.
- [ ] Browser devtools → Sources/Network: only the publishable key appears, never `sb_secret_` / `service_role`.
- [ ] CSV export downloads and opens in Excel / Google Sheets with Ukrainian text intact.
- [ ] Check on a phone: bottom navigation works, the "+" button opens the hours form.
