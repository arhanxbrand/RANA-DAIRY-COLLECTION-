# Graphic Designer Portfolio

Dark, premium portfolio website on GitHub Pages. Visitors see your work and contact you on WhatsApp or email.
You use a hidden Admin page (`/#/admin`) to add, edit or delete designs yourself. No code needed.

- Plain HTML/CSS/JS, no build step, no database, no third-party server.
- Your designs are stored in this repo: `data/site.json` (profile + list) and `images/` (compressed WebP, max 1800px plus a 640px preview).
- The Admin page saves through the GitHub API with a personal access token (fine-grained, **Contents: Read and write** on this repo only). The token is typed once and stays only in your own browser (localStorage). It is never in the code.
- A new upload shows on the public site after GitHub Pages republishes (about 1-2 minutes).
- Keep the repo under ~1 GB (the Admin page shows a meter).

`js/config.js` holds the owner, repo and the branch that GitHub Pages publishes. If you change the Pages branch (for example to `main`), change `GH_BRANCH` too.
