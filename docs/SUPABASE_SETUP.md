# Supabase setup (free plan)

Everything below is done once. Nothing here was created for you: you need your own
Supabase account and project.

## 1. Create the project

1. Sign in at <https://supabase.com/dashboard> (GitHub login works).
2. **New project** → pick an organisation, name it e.g. `worktime`, set a strong
   database password (store it in a password manager), choose the region closest to
   you (e.g. *Central EU (Frankfurt)* for Poland), plan **Free**.
3. Wait until the project status is *Healthy* (1–2 minutes).

## 2. Create the database schema

Pick **one** of the two ways.

### A. SQL Editor (no tools needed)

1. Dashboard → **SQL Editor** → **New query**.
2. Run every file in `supabase/migrations/` **in name order**, one query each
   (copy the whole file, paste, **Run**; each should finish with *Success*):
   1. `20261203000001_initial_schema.sql`
   2. `20261204000001_countries_currencies_tax.sql` (countries, currencies, tax rules, calculation history, new settings and pay-period columns)
   3. `20261204000002_reference_data.sql` (the 50 countries, currencies and verified tax rules; safe to re-run)
   4. `20261204000003_reference_data_sweden.sql` (adds the Swedish 2026 rules; safe to re-run)
   5. `20261205000001_black_hours_holiday_pay.sql` (black hours, period report text, Swedish holiday pay 13 %)

   The tax migrations only add tables and columns; existing rows are kept.
   After changing `src/lib/geo` or `src/lib/tax/rules.ts`, regenerate the seed with
   `node scripts/gen-reference-seed.mjs supabase/migrations/<new timestamp>_reference_data.sql` (always a **new** migration file). A published
   rule version is never edited: add a new version instead.
3. Dashboard → **Table Editor**: you should see `profiles`, `user_settings`,
   `work_objects`, `work_entries`, `pay_periods`, `salary_payments`, each marked
   **RLS enabled**.

Do **not** run anything from `supabase/rls-tests/` on your real project: those files
are for the local test database only.

### B. Supabase CLI (repeatable, recommended for future migrations)

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>   # ref = the part before .supabase.co
npx supabase db push                                   # applies supabase/migrations/*
```

## 3. What the migration creates

| Table | Purpose | Key constraints |
|---|---|---|
| `profiles` | full name per user | PK = `auth.users.id` |
| `user_settings` | hourly rate, tax %, currency, payment day, period start day | one row per user; rate ≥ 0; tax 0–100; start day 1–28; payment day 1–31 |
| `work_objects` | work sites | status `active`/`archived`; cannot be deleted while it has entries (archive instead) |
| `work_entries` | hours per day per object | `hours` NUMERIC(5,2), 0 < hours ≤ 24; composite FK `(work_object_id, user_id)` so an entry can only point to **your own** object |
| `pay_periods` | salary snapshot per pay period | rate/tax snapshot; totals and status computed by trigger; no overlapping periods (exclusion constraint); finalized snapshots cannot be changed |
| `salary_payments` | advances, partial and final payments | amount > 0; composite FK to your own pay period |

Money and rates use `NUMERIC`, never floating point. Indexes exist on
`(user_id, work_date)`, `(user_id, work_object_id, work_date)`,
`(user_id, period_start)` and `(user_id, payment_date)`.

Triggers:

* `on_auth_user_created` creates the profile and default settings
  (PLN, payment day 25, period from the 10th) when someone registers.
* `compute_pay_period` recalculates hours, gross (`round(hours × rate, 2)`), tax
  (`round(gross × tax / 100, 2)`), net, amount paid and status
  (`pending` / `partially_paid` / `paid`) whenever entries or payments change.

### Row Level Security

RLS is enabled on every table. Each table has four policies (select / insert /
update / delete) that only allow rows where `user_id = auth.uid()` (`id = auth.uid()`
for `profiles`). The `anon` role has no table privileges at all. Composite foreign
keys stop a user from attaching their rows to another user's object or pay period,
even if they guess its id.

## 4. Authentication settings

Dashboard → **Authentication**:

1. **Sign In / Providers → Email**: enabled (default). Keep **Confirm email** on for
   production: new users must click the link in the email before they can sign in.
2. **URL Configuration**:
   * **Site URL**: your production address, e.g. `https://worktime-yourname.vercel.app`
     (use `http://localhost:5173` until you deploy).
   * **Redirect URLs**: add
     * `http://localhost:5173/**`
     * `https://<your-vercel-domain>/**` or, for GitHub Pages,
       `https://<login>.github.io/<repo>/**`
   The app sends users to `/` after email confirmation and to `/reset-password`
   for password recovery; both must match these entries.
3. **Emails**: the built-in email sender on the free plan is rate-limited and meant
   for testing. For real use, configure your own SMTP under
   **Authentication → Emails → SMTP Settings** (any provider; many have a free tier).
4. Optional: **Attack Protection** → enable leaked-password protection / CAPTCHA if
   available on your plan.

## 5. Get the URL and the public key

Dashboard → your project → **Settings → API Keys** (or the **Connect** button at the top):

* **Project URL** → `VITE_SUPABASE_URL`
* **Publishable key** (`sb_publishable_…`) → `VITE_SUPABASE_PUBLISHABLE_KEY`
  (the legacy `anon` key also works via `VITE_SUPABASE_ANON_KEY`; Supabase has
  announced it is deprecating legacy keys, so prefer the publishable key)

**Never** use the **secret** key (`sb_secret_…`) or the legacy `service_role` key in
this app. The app refuses to start if it detects one.

## 6. Local development

```bash
cp .env.example .env.local    # fill in the two values
npm install
npm run dev                   # http://localhost:5173
```

Register an account in the app; the trigger creates your settings automatically.
Then open **Налаштування** and set your hourly rate and tax percentage.

## 7. Optional: a local Supabase stack (Docker)

```bash
npx supabase start            # needs Docker; applies the migrations
# use the printed API URL and PUBLISHABLE_KEY in .env.local
npx supabase stop
```

Email confirmation is off in the local stack (`supabase/config.jsonc`), and emails are
caught by Mailpit at <http://127.0.0.1:54324>.
