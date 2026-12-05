# WorkTime & Salary Tracker

Personal web app for recording working hours per work site ("об'єкт"), calculating
salary (gross, tax, net) per pay period, and tracking what was actually paid
(advances, partial payments, final payment). Ukrainian interface, Polish złoty by
default, dark theme with an optional light theme, works on phone, tablet and desktop.

All data lives in **Supabase Postgres** with **Row Level Security**; LocalStorage is
used only for the theme preference.

## Features

| Section | What it does |
|---|---|
| **Панель** (Dashboard) | Current pay period: hours, gross, tax, net, working days, active objects; next payment date, status, expected / paid / remaining; charts of hours and earnings for 12 months; distribution by object; latest entries; big "+ Додати години" button |
| **Робочий час** | Add / edit / delete entries (date, object, hours with decimals, comment), several entries per day, grouped by day with daily totals, search, month filter, date range, object filter, CSV export |
| **Об'єкти** | Create, edit, archive, restore; per-object total and monthly hours, all entries, CSV. Archived objects keep all history |
| **Зарплата** | Current period breakdown, calculator, history of every period with its own rate & tax snapshot; correct a past period's rate; close / reopen a period |
| **Статистика** | This month / last month / all-time hours, all-time earnings, hours and gross/net by month, hours by object, earnings by pay period, monthly table; filters: month, year, custom range, object |
| **Історія виплат** | Every period with gross, tax, net, paid, remaining, status (Очікується / Частково виплачено / Виплачено); record advances, partial payments, "mark as paid", edit / delete payments |
| **Налаштування** | Profile, hourly rate or monthly salary, payment day, period start day, **Податки і країна** (work country, tax residence, currency, contract type, tax year, personal parameters), theme, CSV export of everything, password change, logout |
| **Auth** | Register, email confirmation, login, logout, password recovery, persistent session, protected routes |

### Countries, currencies and taxes

* **50 European countries** (incl. Türkiye, Georgia, Armenia, Azerbaijan, Kazakhstan, Cyprus, Kosovo) in a searchable selector with flags and ISO codes; work country, tax residence and currency are stored separately.
* **All currencies used in those countries** (ISO 4217), formatted with `Intl` and the right number of minor units. Bulgaria uses EUR from 1 January 2026; BGN stays only for historical periods.
* **Tax engine** (`src/lib/tax`): versioned rules with official sources and a verification date, stored in `tax_rules`. Each calculation shows income tax, social, health, other contributions, total and net; employer contributions are shown separately and never deducted.
* Support status per country / contract / year: **Повністю підтримується**, **Частково** (with listed limitations) or **Не підтримується** (then only a manual % estimate, clearly labelled).
  * Full: Poland 2026 (umowa o pracę, umowa zlecenie, umowa o dzieło), Ukraine 2026 (трудовий договір, ЦПХ), Sweden 2026 (anställning: Skatteverket tax tables 29–42, column 1; matches the official tables up to 80 000 kr/month).
  * Partial: United Kingdom PAYE 2026/27 (monthly, non-cumulative, standard code).
  * Everything else, and any case where tax residence differs from the work country: not supported, manual estimate only. No rule is invented.
* Closed periods keep their calculation, rule version and currency; every saved calculation is appended to `tax_calculations` (no updates or deletes).
* Per-object hourly rates override the default rate.

### Black hours, period report, holiday pay (Sweden)

* **Чорні години**: entered once per pay period (Зарплата → Підсумок періоду), editable any time, also on a closed period.
  Paid at the period's hourly rate with no tax, counted in the app's hours and payout, never in the official report.
* **Звіт за період**: generated from the entries, one line per location (`Tim <object> — <hours>`), no combined total,
  no black hours. It can be edited, copied and reset; every period keeps its own report.
* **Відпускні 13%** apply only when the period's work country is Sweden: 13 % of the official gross accumulates as a separate
  balance per country (one value per period, so it can never be counted twice), and black hours are paid × 1.13 straight away.
* The payout of a period = official net + black hours incl. their holiday pay. The accumulated holiday pay is shown apart.
* The database computes all of it in the pay-period trigger (`20261205000001_black_hours_holiday_pay.sql`), so every edit recalculates.

### Salary rules

* `gross = round(total_hours × hourly_rate, 2)`, `tax = round(gross × tax% / 100, 2)`, `net = gross − tax`.
  Example: 200 h × 30 zł, 12 % → 6000.00 / 720.00 / 5280.00 zł.
* The browser does all money math in integer grosze (no floating point); the database
  uses `NUMERIC` and computes the same values in a trigger. Both are tested.
* Pay periods default to **10th → 9th of next month**, payment on the **25th**
  (period 10 Jan – 9 Feb is paid 25 Feb). The 10th belongs to the new period. Start day
  can be 1–28; payment day 1–31 (clamped to month length).
* Each pay period stores a **snapshot of rate and tax**. The current period follows
  your settings; once a period has ended it is **finalized** and never changes when you
  change settings. Entries edited later in a finalized period are recalculated with
  that period's own snapshot. You can deliberately correct a past period's rate in
  **Зарплата**.
* Estimated salary and money actually received are stored separately
  (`pay_periods` vs `salary_payments`).

## Tech stack

React 19, TypeScript, Vite, Tailwind CSS 4, Recharts, Lucide icons, React Router;
Supabase (Postgres, Auth, RLS); Vitest + Testing Library; oxlint. Deploys as a static
SPA (GitHub Pages workflow and Vercel config included).

## Project structure

```
src/
  lib/            pure logic: money.ts, dates.ts, periods.ts, payPeriodSync.ts,
                  payments.ts, stats.ts, validation.ts, csv.ts, exports.ts, format.ts
  services/       api.ts (all Supabase queries), errors.ts (Ukrainian error messages)
  context/        Auth, Data (loads + mutates DB data), Theme, Toast
  components/     ui/ (Button, Field, Card, Modal, ConfirmDialog, …), layout/, forms/, charts/
  pages/          Dashboard, WorkTime, Objects, ObjectDetails, Salary, Statistics,
                  Payments, Settings, auth/*
  test/           UI tests
supabase/
  migrations/     SQL schema, triggers, RLS policies
  rls-tests/      SQL tests for a throwaway local Postgres (never run on production)
  config.jsonc    local Supabase stack config
tests/
  integration/    tests against a real Supabase stack
  e2e/            browser run (optional, Playwright)
docs/             SUPABASE_SETUP.md, DEPLOYMENT.md, BACKUP.md
```

## Quick start

```bash
npm install
cp .env.example .env.local     # put your Supabase URL and publishable key in it
npm run dev                    # http://localhost:5173
```

You need a Supabase project with the migration applied first: **[docs/SUPABASE_SETUP.md](docs/SUPABASE_SETUP.md)**.
Deployment (GitHub Pages workflow included, or Vercel): **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)**. Backups: **[docs/BACKUP.md](docs/BACKUP.md)**.

## Scripts

| Command | What it runs |
|---|---|
| `npm run dev` | dev server |
| `npm run build` | type check + production build to `dist/` |
| `npm run preview` | serve the production build |
| `npm run typecheck` | TypeScript only |
| `npm run lint` | oxlint |
| `npm test` | unit + UI tests (integration tests skip without a database) |
| `npm run test:db` | migration + RLS/trigger SQL tests on a temporary local PostgreSQL (needs PostgreSQL server binaries) |
| `npm run test:integration` | tests against a real Supabase API; set `SUPABASE_TEST_URL` and `SUPABASE_TEST_KEY` (local stack: `npx supabase start`) |
| `npm run check` | typecheck + lint + tests + build |

## Tests

| Suite | What it covers |
|---|---|
| `src/lib/*.test.ts` | salary formula (rates, tax %, decimal hours, zero hours, float traps, gross = tax + net), pay periods (10th boundary, February, leap years, year transition, month lengths, start day 1 and 28, no gaps/overlaps over 3 years, payment-date clamping, time zones), period sync (finalizing, historical rate changes), payments (full, partial, multiple advances, remaining, overpayment), statistics, validation, CSV |
| `src/test/*.test.tsx` | anonymous visitors are redirected from every protected route; signed-in dashboard loads from DB rows; entry form: create with decimal/comma hours, edit, multiple objects per day, validation, archived objects hidden, duplicate-submit prevention, DB failure shown and not reported as saved |
| `supabase/rls-tests` | CRUD, constraints, triggers, finalized snapshot immutability, overlapping periods, payments/status, **user B cannot read, change, delete or link to user A's rows**, anon has no access |
| `tests/integration` | the same flows through the real Supabase API with the publishable key: signup bootstrap, CRUD, salary trigger, payments, snapshots, cross-user isolation, anonymous access, persistence after logout and re-login |
| `src/lib/tax/*.test.ts`, `tests/unit` | tax engine against official examples (PL, UK, UA), thresholds and annual caps, net → gross, unsupported cases, currency formatting, the DB seed matches the app config |
| `tests/e2e/e2e.mjs` | real browser: redirect, registration, settings, adding hours, dashboard totals, reload, daily totals, advance + mark paid, logout/login, country/currency/contract selection, tax status, calculator, saved calculations, horizontal-overflow check at 375/390/768/1024/1440 px in dark and light themes |

## Upload to GitHub

Create an **empty** repository on GitHub (no README, no .gitignore), then:

```bash
cd worktime-tracker
git init
git add .
git status            # make sure no .env.local or other secret file is listed
git commit -m "WorkTime & Salary Tracker: initial version"
git branch -M main
git remote add origin https://github.com/<your-login>/<repo-name>.git
git push -u origin main
```

`.gitignore` excludes `.env*` (except `.env.example`), `node_modules`, `dist` and test artefacts.
Never commit the Supabase secret / service_role key, database passwords or backup dumps.

## Security notes

* Data access is enforced by Postgres RLS (`user_id = auth.uid()` on every table) and
  composite foreign keys; the route guard in the UI is only for convenience.
* The frontend only ever uses the public publishable/anon key and refuses to start
  with a secret key.
* CSV export neutralises spreadsheet formulas in user text.
