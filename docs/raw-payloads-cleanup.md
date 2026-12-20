# Cleaning up `raw_payloads`

`raw_payloads` keeps the original copy of every synced record. On Dec 20, 2026 it held 688 MB of the 923 MB database, and most of it was old copies the app never reads. `scripts/raw-payloads-cleanup.mjs` removes those rows and gives the space back.

**Nothing has been deleted yet.** Both sites share this database, so Weston and the Neon project owner should both agree before anyone runs `delete`.

## What goes and what stays

| Deleted | Rows |
| --- | --- |
| Older copies of HubSpot orders | 161,050 |
| HubSpot reference records | 194,656 |
| Older copies of Shopify orders | 48,605 |
| SPINS rows already stored in `spins_rows` | 47,408 |
| KEHE sales rows | 26,705 |
| DSD sales rows | 12,070 |
| **Total** | **490,494** |

Kept: the newest copy of each Shopify and HubSpot order, one SPINS row per import (it holds the file name), KEHE stock files, anything not listed above, and anything received on or after Dec 4, 2026.

## Safety checks

- `delete` refuses to run without a backup branch that holds exactly the same rows.
- It stops if the row counts differ from the table above, or if a sync is running.
- It compares everything the app reads from this table before and after. If anything changes, the whole delete is undone.
- Every command except `check` needs `--confirm` with the database's endpoint name.
- It reads its own two settings, never the app's `DATABASE_URL`.

## Before you start

1. The project owner upgrades the Neon project to the Launch plan. On Dec 20 it had used 4.50 GB of the Free plan's 5 GB monthly data transfer, and it had too little free storage for a backup branch to be safe.
2. Pick a quiet time. HubSpot syncs start at 01:00, 11:00, 17:00 and 21:00 UTC, with a second sync at 02:30, 12:30, 18:30 and 22:30. KEHE stock runs at 12:00 UTC every other day.

## Steps

Run these in PowerShell from the project folder.

**1. Make the backup branch.** It is an instant copy inside Neon, so it uses no data transfer.

```powershell
npx neonctl branches create --project-id plain-grass-49295853 --parent br-fancy-river-bc7i3ijo --name backup-before-raw-cleanup --no-secrets
```

**2. Save both connections to a Git-ignored file.** This does not print them.

```powershell
$p = 'plain-grass-49295853'; $live = npx neonctl connection-string br-fancy-river-bc7i3ijo --project-id $p; $backup = npx neonctl connection-string backup-before-raw-cleanup --project-id $p; [IO.File]::WriteAllLines("$PWD\.env.cleanup.local", @("CLEANUP_DATABASE_URL=$live", "CLEANUP_BACKUP_DATABASE_URL=$backup"))
```

**3. Check.** Read-only. It should say the counts match, the app's data would stay the same, and the backup holds the same rows.

```powershell
node --env-file=.env.cleanup.local scripts/raw-payloads-cleanup.mjs check
```

**4. Delete.**

```powershell
node --env-file=.env.cleanup.local scripts/raw-payloads-cleanup.mjs delete --confirm ep-floral-band-bc6ejax5
```

**5. Compact.** Deleting alone does not lower Neon's number; this step does. SPINS, Tracking, KEHE stock and order lists may hang or fail while it runs.

```powershell
node --env-file=.env.cleanup.local scripts/raw-payloads-cleanup.mjs compact --confirm ep-floral-band-bc6ejax5
```

**6. Look at both sites.** Check SPINS (the import list), Tracking (company names), KEHE stock (the file link) and an order list opened from a sales tile (the HubSpot links).

## Undo

This copies the deleted rows back from the backup branch. It downloads and uploads them, so it uses data transfer, and the storage goes back up.

```powershell
node --env-file=.env.cleanup.local scripts/raw-payloads-cleanup.mjs restore --confirm ep-floral-band-bc6ejax5
```

## When you are satisfied

The backup branch may add to the storage bill while it exists. After a week or so, delete the branch `backup-before-raw-cleanup` in the Neon console, and delete `.env.cleanup.local`.
