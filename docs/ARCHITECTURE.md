# Architecture & Database Design

## Overview

```
 Phone / Laptop browser
        │  (HTML + CSS + JavaScript ES modules, no build step)
        ▼
 GitHub Pages  ──── static files only (index.html, css/, js/)
        │
        │  HTTPS, public "anon" key + the user's login token
        ▼
 Supabase
   ├─ Auth      (email + password, JWT)
   └─ Postgres  (tables below, Row Level Security on every table)
```

* **No backend server.** The browser talks to Supabase directly.
* **Security** comes from Supabase Auth + Row Level Security (RLS). The anon key in
  `js/config.js` is public by design; without a valid login it can read/write nothing.
  The `service_role` key is never used and must never be added to this repo.
* **Data is permanent**: it lives in Postgres, not in the browser. Different devices see the
  same data after logging in. Nothing is ever deleted automatically.

## Code layout

| Path | Purpose |
|---|---|
| `index.html` | Single page shell |
| `css/styles.css` | Design system, light/dark themes, responsive layout |
| `js/config.js` | Supabase URL + anon key (only file you edit) |
| `js/api.js` | Supabase client, auth, in-memory store, all DB calls, friendly errors |
| `js/calc.js` | Pure calculation code (totals, reports, balances) – unit tested |
| `js/export.js` | WhatsApp text, PDF, Excel, CSV, full backup |
| `js/ui.js` | Shared UI: entry form, entry tables, edit/delete flows, report HTML |
| `js/utils.js` | Dates, number formatting, modal, toast helpers |
| `js/pages/*.js` | One file per screen (dashboard, entries, customers, records, reports, payments, settings) |
| `supabase/schema.sql` | Tables, indexes, triggers, RLS policies |
| `tests/calc.test.mjs` | `node tests/calc.test.mjs` – checks the accounting formulas |

Data loading: the last 120 days are loaded at start (fast on mobile). Older history is fetched
on demand (reports, records, calendar, backup) in pages of 1000 rows, so nothing is ever missed.

## Database structure

All tables have `user_id uuid default auth.uid()` and an RLS policy `user_id = auth.uid()`.

| Table | Columns (main) | Notes |
|---|---|---|
| `settings` | business_name, default_purchase_rate, default_sale_rate, week_start | one row per user |
| `customers` | name, phone, address, is_supplier, is_buyer, purchase_rate, sale_rate, notes, active | at least one of supplier/buyer; same person can be both |
| `collections` | customer_id, entry_date, shift (`morning`/`evening`), quantity_kg, rate, **amount** (generated) | milk received from suppliers |
| `sales` | customer_id, entry_date, shift, quantity_kg, rate, **amount** (generated), paid | milk delivered to buyers |
| `payments` | customer_id, direction (`paid`/`received`), amount, pay_date, note | payouts to suppliers |
| `week_closings` | week_start, week_end, snapshot (jsonb), closed_at | a row = week is finalised |

* `amount = round(quantity_kg × coalesce(rate, 0), 2)` is computed by the database, so it can never drift.
* `customer_id` references `customers` with `ON DELETE RESTRICT` → a customer with history cannot be
  deleted (the app offers “make inactive” instead). History is never lost.
* A trigger (`block_closed_week`) rejects inserts/updates/deletes on entries inside a finalised week.
  Marking a sale Paid/Unpaid is still allowed. Re-opening a week deletes its `week_closings` row; the
  app asks for your password first.
* Duplicate (same customer + date + shift) is a **warning**, not a hard block, because sometimes a
  second delivery in a shift is real. The app lets you replace or add a separate entry.

## Calculations (js/calc.js)

```
Remaining milk   = Total collected − Total sold            (day, week, month)
Daily difference = collected − sold for that date          (negative ⇒ warning)
Profit / loss    = Selling amount − Purchase amount        (only when both have rates)
Buyer owes       = sum of sales marked Unpaid
Supplier balance = total purchase amount − payments made
```

## Week closing

Weeks start on the day chosen in Settings (default Monday). “Finalise week” locks every entry in
that week (enforced in the browser **and** by the database trigger). “Re-open” asks for the account
password and removes the lock so entries can be corrected; finalise again afterwards.
