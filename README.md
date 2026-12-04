# Graphic Designer Portfolio

Dark, premium portfolio website. Visitors see your work and contact you on WhatsApp or email.
You log in to a hidden Admin page (`/#/admin`) and add, edit or delete designs yourself. No code needed.

- Static site (plain HTML/CSS/JS, no build step) hosted on GitHub Pages.
- Supabase: Postgres (text), Storage (images), Auth (your login).
- Images are compressed in the browser before upload (max 1800px WebP + 640px preview), so the free 1 GB storage holds thousands of designs.
- Security: visitors can only read. Row Level Security allows writes only to the owner account. Only the public publishable key is in the code.

## Setup
1. Supabase Dashboard -> SQL Editor -> paste `supabase/portfolio.sql` -> Run.
2. Authentication -> Users: your login account (reuse the existing one or add a user). Keep "Allow new users to sign up" OFF.
3. Open `https://<your-pages-url>/#/admin`, log in, then fill **Profile & contact** first (this makes your account the owner), then upload designs.

`js/config.js` holds the Supabase URL and publishable key. Never put a `service_role` key in this repo.
