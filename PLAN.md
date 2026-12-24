# IPON Tracker plan

## What the Excel file does today
- Weekly cash/GCash totals, a per-member amount sheet and a tick checklist are typed separately, so they can disagree.
- Expenses are a separate list.

## New design: enter once, everything else is computed
| Screen | Public | Admin |
|---|---|---|
| Summary (current fund, carry-over, collected, expenses, distributed) | view | view |
| Monthly (member x week grid, cash/GCash totals) | view | add payments |
| Members (saved, received, balance, share, individual record) | view | add, rename, deactivate, delete entries |
| Distribution | view | add, delete |
| Expenses | view, no receipts | add, delete |
| Logs | hidden | view |

Current fund = carry-over + ipon - expenses - distributions.
Wrong entries are deleted and re-added; both actions are logged.

## Stack
Static HTML/JS on GitHub Pages + Supabase (database, login, row-level security).

## Phases
1. Set up Supabase and import history.
2. Reconcile totals against the Excel file.
3. Deploy, then run alongside Excel for a month.
4. Later: CSV export, edit-in-place, private member logins.
