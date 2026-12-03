# Backups and personal data export

## What is (and is not) automatic

* **Supabase Free plan: no automatic backups.** Supabase states that Free projects do
  not get automatic daily backups; they are included from the Pro plan up
  (<https://supabase.com/kb/faqs/platform/free-plan-backups>). Do not assume your
  data is backed up unless you do it yourself or upgrade.
* Free projects can also be **paused after a period of inactivity**. Paused projects
  can be restored from the dashboard, but keep your own backups anyway.

## 1. Quick export from the app (anyone)

**Налаштування → Експорт даних** downloads CSV files: all hour entries, monthly
report, object statistics, salary history (with rate snapshots) and payments. This
is a readable copy of your data, not a full database restore.

## 2. Full database backup with the Supabase CLI (recommended monthly)

Requirements: Node.js and Docker are **not** needed for `db dump` against a remote
project; you need the database connection string.

1. Dashboard → **Connect** → *Session pooler* (or *Direct connection*) → copy the URI,
   e.g. `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-0-eu-central-1.pooler.supabase.com:5432/postgres`.
2. Run:

```bash
DB="postgresql://postgres.<ref>:<password>@<host>:5432/postgres"
npx supabase db dump --db-url "$DB" -f backup_schema.sql
npx supabase db dump --db-url "$DB" -f backup_data.sql --use-copy --data-only
npx supabase db dump --db-url "$DB" -f backup_roles.sql --role-only
```

Store the files somewhere safe (they contain all your records). Never commit them to Git.

### Restore into a new project

```bash
psql --single-transaction --variable ON_ERROR_STOP=1 \
  --file backup_roles.sql --file backup_schema.sql \
  --command 'SET session_replication_role = replica' \
  --file backup_data.sql \
  --dbname "$NEW_DB"
```

Official guide: <https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore>.

## 3. Alternative: plain pg_dump

```bash
pg_dump "$DB" --schema=public --data-only --format=custom -f worktime_$(date +%F).dump
```

Note: user accounts live in the `auth` schema; the CLI method above is the safer full backup.
