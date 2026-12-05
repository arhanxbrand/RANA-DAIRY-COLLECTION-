# Graphic Designer Portfolio

Dark, premium portfolio website on GitHub Pages. Visitors see your work and contact you on WhatsApp or email.
You use a hidden Admin page (`/#/admin`) to add, edit or delete designs yourself. No code needed.

- **Favorites** (★) run in a self-moving strip. Each style shows one **main design** (◉) on the homepage; tapping it opens all designs of that style with a **More explore** button to your Google Drive folder.
- Clients can tap ♥ on designs they like and send their shortlist to you on WhatsApp. The page stays short: spotlight carousel, style cards, and "Show more" (9 at a time).
- Upload many designs at once, each with its own title and category.
- Plain HTML/CSS/JS, no build step, no database, no third-party server.
- Your designs are stored in this repo: `data/site.json` (profile + list) and `images/` (compressed WebP, max 1800px plus a 640px preview).
- The Admin page saves through the GitHub API with a personal access token (fine-grained, **Contents: Read and write** on this repo only). The token is typed once and stays only in your own browser (localStorage). It is never in the code.
- A new upload shows on the public site after GitHub Pages republishes (about 1-2 minutes).
- Keep the repo under ~1 GB (the Admin page shows a meter).

`js/config.js` holds the owner, repo and the branch that GitHub Pages publishes. If you change the Pages branch (for example to `main`), change `GH_BRANCH` too.
