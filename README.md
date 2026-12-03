# 🥛 Rana Dairy Collection

Milk collection, selling/delivery, weekly accounting and reports — a complete digital register for a
milk business. Works on **mobile and laptop**, hosted free on **GitHub Pages**, data stored in **Supabase**.

**Features:** dashboard with stats & charts · customers (supplier / buyer / both) · daily collection
(morning/evening) · selling with Paid/Unpaid · quick entry for a whole shift · duplicate-entry warning ·
oversell warning · calendar with any day's account · records with filters/edit/delete (with confirmation) ·
daily/weekly/monthly reports (customer-wise & date-wise) · WhatsApp share · PDF / Excel / CSV export ·
payment tracking (to receive / to pay) · per-customer rate management · week finalise/re-open ·
full JSON/Excel/CSV backup · light & dark mode · login with Supabase Auth and Row Level Security.

> Full design notes: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)

---

## Setup (about 15 minutes, one time)

### Step 1 — Create the Supabase project (free)

1. Go to <https://supabase.com> → sign up → **New project**. Choose a name, a strong database password, and the region nearest to you.
2. Wait until the project is ready.

### Step 2 — Create the database tables

1. In Supabase open **SQL Editor → New query**.
2. Open the file [`supabase/schema.sql`](supabase/schema.sql), copy **everything**, paste it, press **Run**.
   You should see “Success”. (It is safe to run again.)
   This creates all tables **and the Row Level Security rules** that keep your data private.

### Step 3 — Connect the website to Supabase

1. In Supabase: **Project Settings → API**.
2. Copy **Project URL** and the **anon public** key.
3. Open `js/config.js` and paste them:

   ```js
   SUPABASE_URL: 'https://xxxxxxxx.supabase.co',
   SUPABASE_ANON_KEY: 'eyJ...',
   ```

> ⚠️ Use only the **anon public** key. **Never** paste the `service_role` key anywhere in this repository.
> The anon key is meant to be public; your data is protected by login + RLS.

### Step 4 — Create your login

1. Supabase: **Authentication → Providers → Email**. For the simplest start, turn **off** “Confirm email”
   (or keep it on and confirm via the email you receive).
2. Open your website, click **Create account**, enter your email + password. This is your private login.
3. **Then lock the door:** in `js/config.js` set `ALLOW_SIGNUP: false`, and in Supabase
   **Authentication → Sign In / Providers → turn off “Allow new users to sign up”**.
   Nobody else can then create an account on your project.
4. (Optional) To make “Forgot password” emails work: Supabase **Authentication → URL Configuration →
   Site URL** = your GitHub Pages address (see below).

### Step 5 — Publish on GitHub Pages

1. Make sure the code is on the branch you want to publish (usually `main`; merge the working branch first).
2. GitHub repository → **Settings → Pages**.
3. **Source:** “Deploy from a branch” → choose your branch (e.g. `main`) and folder **`/ (root)`** → **Save**.
4. After a minute your site is live at  
   `https://<your-github-username>.github.io/<repository-name>/`
5. Open it on your phone and laptop, log in with the same email/password — same data on both.
   On a phone, use the browser menu → **Add to Home screen** for one-tap access.

To update the site later: change files → commit → push. GitHub Pages republishes automatically.

---

## Daily use

| I want to… | Go to |
|---|---|
| Add morning/evening milk from a house | **Collection** (date & shift are pre-selected; after Save the next supplier is auto-selected) |
| Record a delivery | **Selling** (choose Paid / Unpaid) |
| Enter a whole shift quickly | **Quick Entry** (one screen, every customer listed) |
| See a day's account | **Calendar** → tap the date |
| Weekly report | **Reports → Weekly** (Customer-wise / Date-wise) → WhatsApp, PDF, Excel, CSV |
| Close the week | **Reports → Weekly → Finalise week** (locks entries; “Re-open” needs your password) |
| Fix a wrong entry | **Records** (or tap ✎ in any list) |
| Who owes me / whom I owe | **Payments** |
| Set rates | **Settings** (defaults) and per customer in **Settings → Rate management** |
| Download everything | **Settings → Backup & export** |

**Remaining milk = Total collected − Total sold.** If you sell more than you collected the app warns you.
**Profit/Loss** appears when purchase and selling rates are entered.

WhatsApp tip: customer **mobile numbers** saved with country code (e.g. `923001234567`) let “Share on WhatsApp”
in a customer's History open a chat directly with that person.

---

## Security notes

* Only the public anon key is in the frontend. Row Level Security is enabled on **every** table
  (`user_id = auth.uid()`); logged-out visitors get no access.
* Turn off public sign-ups after creating your account (Step 4).
* Back up regularly from **Settings → Backup & export**.
* Customers with milk or payment history can't be deleted (history is never lost); mark them inactive instead.

## Development

No build step. Serve the folder with any static server, for example:

```bash
python3 -m http.server 8000     # then open http://localhost:8000
node tests/calc.test.mjs        # verifies the accounting formulas
```

## Troubleshooting

| Message | Fix |
|---|---|
| “Supabase is not connected yet” | Fill in `js/config.js` (Step 3) |
| “Database tables not found” | Run `supabase/schema.sql` (Step 2) |
| “Wrong email or password” | Use the account created in Step 4; reset via “Forgot password” |
| “Please confirm your email first” | Open the confirmation mail, or turn off “Confirm email” in Supabase |
| “No internet connection” | Reconnect; data you already loaded stays visible but saving needs internet |
| “This week is finalised” | **Reports → Weekly → Re-open for editing** (needs password) |
