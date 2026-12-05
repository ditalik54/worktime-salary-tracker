# Test results

## Black hours, period report, holiday pay (executed 5 December 2026)

| Check | Result |
|---|---|
| `npx vitest run` (unit + UI) | **133 passed**, 15 files |
| `npm run test:db` | **102 checks passed** (13 new: holiday pay only in Sweden, black hours ×1.13 untaxed, payout and status, edits on closed periods, limits, RLS) |
| `npm run test:integration` | **19 passed** |
| `tests/e2e/e2e.mjs` | **31 steps passed**, no overflow at 375–1440 px |

## Sweden (executed 4 December 2026)

| Check | Result |
|---|---|
| `npx vitest run` (unit + UI) | **128 passed**, 14 files |
| `npm run test:db` | **89 checks passed** |
| `npm run test:integration` | **16 passed** |
| `tests/e2e/e2e.mjs` | **27 steps passed**, incl. Sweden settings and calculator |

`src/lib/tax/sweden.test.ts` compares the engine with 30 rows of Skatteverket's 2026 monthly
tables 29, 32 and 36 (column 1), the first percentage row above 80 000 kr of each, and the three
worked examples in SKV 433 bilaga 3 (every intermediate value). All match exactly.

## Countries, currencies and taxes (executed 4 December 2026, Linux, Node 22)

| Check | Result |
|---|---|
| `npm run typecheck` | pass, 0 errors |
| `npm run lint` | pass, 0 warnings |
| `npx vitest run` (unit + UI) | **112 passed**, 13 files |
| `npm run test:db` | **88 checks passed**, incl. tax tables, RLS, append-only history, immutable finalized periods |
| `npm run test:integration` (local Supabase stack) | **16 passed** |
| `tests/e2e/e2e.mjs` (Chrome) | **24 steps passed**, no console errors, no horizontal overflow at 375 / 390 / 768 / 1024 / 1440 px, dark and light |

Official examples checked in tests: PL umowa o pracę 4 806 zł brutto with PIT-2 → 3 605,85 zł netto;
UK £3 000/month, tax code 1257L → income tax £390.50, NI £156.16; UA 30 000 ₴ → 23 100 ₴ netto, ЄСВ 6 600 ₴.

Fixed during this round: an e2e step chose residence before the contract; the salary page
overflowed by 20 px at 1024 px (calculator moved below the period card under 1280 px).

# Earlier results (executed 3 December 2026, build environment: Linux, Node 22)

Every result below comes from an actual run. Nothing was run against a cloud Supabase
project: no credentials exist yet. "Real Supabase" means the official local stack
started with `npx supabase start` (Postgres 17 + GoTrue + PostgREST in Docker),
which runs the same software as the hosted service.

| Check | Command | Result |
|---|---|---|
| TypeScript | `npm run typecheck` (part of `npm run check`) | pass, 0 errors |
| Lint | `npm run lint` (oxlint) | pass, 0 warnings, 0 errors |
| Unit + UI tests | `npm test` | **74 passed**, 10 skipped (the integration suite skips without a database); ran 6 times in a row, all green |
| Production build | `npm run build` | pass |
| Migration + SQL tests | `npm run test:db` (plain PostgreSQL 16 with a Supabase auth shim) | **47 checks passed** |
| Migration on Supabase stack | `npx supabase start` | migration applied without errors |
| Integration tests | `npm run test:integration` against the local Supabase stack | **10 passed** |
| Browser end-to-end | `tests/e2e/e2e.mjs` (Chrome, production build + local Supabase) | **all steps passed**, no console errors, no horizontal overflow at 375 / 390 / 768 / 1024 / 1440 px in dark and light themes |
| Application startup | `vite preview` serving `dist/` | served, all routes return the app (SPA) |

## Bugs found and fixed during testing

* Work Time filters overflowed horizontally by 42 px at 1024 px width → layout changed.
* Modal autofocus could move focus to the date field while the user was already typing
  (characters landed in the wrong field on slow devices) → it now focuses the hours
  field only if the user has not focused anything yet, and no longer re-runs on every render.
* Forms re-initialised in effects could race with fast input → forms now mount fresh
  on open with their initial values.

## Not tested here (needs your accounts)

* Real email delivery (confirmation, password reset) from your Supabase project.
* The deployed Vercel site (use the checklist in `DEPLOYMENT.md`).
* Physical phones/tablets (layouts were checked in Chrome at the listed widths).
