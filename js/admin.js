// Admin screen (#/admin): login, upload / edit / delete designs, edit profile.
import { getUser, login, logout, getSite, saveProfile, updateWork, deleteWork, uploadWork, setProfilePhoto, removeProfilePhoto, publicUrl, CATEGORIES, STORAGE_LIMIT } from './db.js';
import { $, esc, toast, fmtBytes } from './ui.js';

let root;

export async function renderAdmin(app) {
  root = app;
  document.title = 'Admin';
  document.body.classList.add('is-admin');
  const user = await getUser();
  if (!user) return renderLogin();
  return renderPanel();
}

function renderLogin() {
  root.innerHTML = `
    <div class="admin-wrap narrow">
      <a class="muted back" href="#/">← Back to site</a>
      <h1>Admin login</h1>
      <form id="login" class="form">
        <label>GitHub token<input name="token" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_..." required></label>
        <p class="error" id="err" hidden></p>
        <button class="btn btn-primary" type="submit">Log in</button>
      </form>
      <details class="card help">
        <summary>How do I get a token? (one time only)</summary>
        <ol>
          <li>Open <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">this GitHub page</a> and log in.</li>
          <li><strong>Token name:</strong> portfolio. <strong>Expiration:</strong> 1 year.</li>
          <li><strong>Repository access:</strong> choose <em>Only select repositories</em>, then pick <em>RANA-DAIRY-COLLECTION-</em>.</li>
          <li><strong>Permissions → Repository → Contents:</strong> set to <em>Read and write</em>.</li>
          <li>Press <strong>Generate token</strong>, copy it, paste it above and press Log in.</li>
        </ol>
        <p class="muted">The token stays only in your own browser. Never share it.</p>
      </details>
    </div>`;
  $('#login', root).addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    const btn = f.querySelector('button');
    btn.disabled = true;
    btn.textContent = 'Checking…';
    try {
      await login(f.token.value);
      renderAdmin(root);
    } catch (err) {
      const box = $('#err', root);
      box.textContent = err.message;
      box.hidden = false;
      btn.disabled = false;
      btn.textContent = 'Log in';
    }
  });
}

const cleanName = (file) => {
  const base = file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
  return /^(img|image|photo|screenshot|dsc|pxl)?\s*[\d\s]*$/i.test(base) ? '' : base; // camera names like IMG 2034 are not useful titles
};

async function renderPanel() {
  root.innerHTML = '<div class="splash"><div class="spinner"></div></div>';
  let profile, works;
  try {
    ({ profile, works } = await getSite(true));
  } catch (e) {
    root.innerHTML = `<div class="admin-wrap narrow"><p class="error">${esc(e.message)}</p><div class="btn-row"><button class="btn" id="retry">Try again</button><button class="btn" id="out">Log out</button></div></div>`;
    $('#retry', root).addEventListener('click', () => renderAdmin(root));
    $('#out', root).addEventListener('click', async () => { await logout(); renderAdmin(root); });
    return;
  }
  let tab = 'designs';
  let queue = []; // files chosen but not uploaded yet: {file, title, category, featured, url}
  const extraCats = []; // categories created in this session before their first upload
  const allCats = () => [...new Set([...CATEGORIES, ...works.map((w) => w.category), ...extraCats])];
  const catOptions = (sel) => `${allCats().map((c) => `<option ${c === sel ? 'selected' : ''}>${esc(c)}</option>`).join('')}<option value="__new__">＋ New category…</option>`;
  // Returns the chosen category, asking for a name when "New category" is picked. Empty = cancelled.
  const pickCat = (value) => {
    if (value !== '__new__') return value;
    const name = (prompt('New category name (for example: Food Posters)') || '').trim().slice(0, 40);
    if (name && !allCats().includes(name)) extraCats.push(name);
    return name;
  };

  const shell = () => {
    root.innerHTML = `
      <div class="admin-wrap">
        <header class="admin-head">
          <h1>Admin</h1>
          <div class="btn-row"><a class="btn" href="#/">View site</a><button class="btn" id="out">Log out</button></div>
        </header>
        <div class="tabs"><button data-t="designs">Designs</button><button data-t="profile">Profile &amp; contact</button></div>
        <div id="tab"></div>
      </div>`;
    $('#out', root).addEventListener('click', async () => { await logout(); renderAdmin(root); });
    root.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => { tab = b.dataset.t; draw(); }));
    draw();
  };

  const draw = () => {
    root.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('active', b.dataset.t === tab));
    (tab === 'designs' ? designsTab : profileTab)($('#tab', root));
  };

  // ---------------- Designs ----------------
  function designsTab(host) {
    const used = works.reduce((a, w) => a + (w.size_bytes || 0), 0);
    const pct = Math.min(100, (used / STORAGE_LIMIT) * 100);
    host.innerHTML = `
      <section class="card">
        <h2>Add designs</h2>
        <label class="drop" id="drop">
          <input type="file" id="files" accept="image/*" multiple hidden>
          <strong>Tap to choose designs from your gallery</strong>
          <span class="muted">Select as many as you like at once (JPG, PNG, WebP). They are compressed automatically.</span>
        </label>
        <div id="queue"></div>
      </section>

      <section class="card">
        <div class="section-head"><h2>My designs <small class="muted">(${works.length})</small></h2>
          <span class="muted">Storage: ${fmtBytes(used)} / 1 GB</span></div>
        <div class="meter"><i style="width:${pct}%"></i></div>
        ${works.length ? `<div class="list">${works.map(workRow).join('')}</div>` : '<p class="muted">No designs yet. Choose your first designs above.</p>'}
      </section>`;

    const files = $('#files', host);
    $('#drop', host).addEventListener('click', (e) => { if (e.target !== files) files.click(); });
    files.addEventListener('change', () => {
      for (const file of files.files) queue.push({ file, title: cleanName(file), category: allCats()[0], featured: false, cover: false, url: URL.createObjectURL(file) });
      files.value = '';
      drawQueue(host);
    });
    drawQueue(host);

    host.querySelector('.list')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const w = works.find((x) => x.id === btn.dataset.id);
      if (!w) return;
      if (btn.dataset.act === 'del') {
        if (!confirm(`Delete "${w.title}"? This cannot be undone.`)) return;
        btn.disabled = true;
        btn.textContent = 'Deleting…';
        try {
          await deleteWork(w);
          works = works.filter((x) => x.id !== w.id);
          toast('Design deleted');
          draw();
        } catch (ex) { toast(ex.message, 'err'); draw(); }
      } else if (btn.dataset.act === 'feat') {
        btn.disabled = true;
        try {
          Object.assign(w, await updateWork(w.id, { featured: !w.featured }));
        } catch (ex) { toast(ex.message, 'err'); }
        draw();
      } else if (btn.dataset.act === 'cover') {
        btn.disabled = true;
        try {
          await updateWork(w.id, { cover: !w.cover });
          ({ profile, works } = await getSite(true));
        } catch (ex) { toast(ex.message, 'err'); }
        draw();
      } else if (btn.dataset.act === 'edit') {
        editWork(w, () => draw());
      }
    });
  }

  function drawQueue(host) {
    const box = $('#queue', host);
    if (!queue.length) { box.innerHTML = ''; return; }
    box.innerHTML = `
      <div class="queue-head">
        <strong>${queue.length} ${queue.length === 1 ? 'design' : 'designs'} ready</strong>
        <label class="inline">Category for all
          <select id="all-cat"><option value="">— choose —</option>${catOptions('')}</select></label>
      </div>
      <div class="list" id="qlist">${queue.map((q, i) => `
        <article class="row q" data-i="${i}">
          <img src="${q.url}" alt="">
          <div class="q-fields">
            <input class="q-title" value="${esc(q.title)}" maxlength="80" placeholder="Title (e.g. Coffee shop logo)">
            <select class="q-cat">${catOptions(q.category)}</select>
            <label class="check"><input type="checkbox" class="q-feat" ${q.featured ? 'checked' : ''}> ★ Favorite (shows in the moving strip)</label>
            <label class="check"><input type="checkbox" class="q-cover" ${q.cover ? 'checked' : ''}> ◉ Main design of this category</label>
          </div>
          <button class="x" data-rm="${i}" aria-label="Remove">×</button>
        </article>`).join('')}</div>
      <p class="error" id="uerr" hidden></p>
      <div class="btn-row"><button class="btn btn-primary" id="go">Upload ${queue.length} ${queue.length === 1 ? 'design' : 'designs'}</button><button class="btn" id="clear">Clear list</button></div>`;

    $('#all-cat', box).addEventListener('change', (e) => {
      const c = pickCat(e.target.value);
      if (!c) return drawQueue(host);
      queue.forEach((q) => { q.category = c; });
      drawQueue(host);
    });
    $('#qlist', box).addEventListener('input', (e) => {
      const row = e.target.closest('.q');
      if (!row) return;
      const q = queue[Number(row.dataset.i)];
      if (e.target.classList.contains('q-title')) q.title = e.target.value;
      if (e.target.classList.contains('q-cat')) {
        const c = pickCat(e.target.value);
        if (c) q.category = c;
        if (e.target.value === '__new__') drawQueue(host);
      }
      if (e.target.classList.contains('q-feat')) q.featured = e.target.checked;
      if (e.target.classList.contains('q-cover')) q.cover = e.target.checked;
    });
    $('#qlist', box).addEventListener('click', (e) => {
      const rm = e.target.closest('[data-rm]');
      if (!rm) return;
      const [gone] = queue.splice(Number(rm.dataset.rm), 1);
      URL.revokeObjectURL(gone.url);
      drawQueue(host);
    });
    $('#clear', box).addEventListener('click', () => { queue.forEach((q) => URL.revokeObjectURL(q.url)); queue = []; drawQueue(host); });
    $('#go', box).addEventListener('click', () => uploadAll(host));
  }

  async function uploadAll(host) {
    const err = $('#uerr', host);
    err.hidden = true;
    const missing = queue.findIndex((q) => !q.title.trim());
    if (missing >= 0) {
      err.textContent = `Please give design ${missing + 1} a title.`;
      err.hidden = false;
      $('#qlist', host).querySelectorAll('.q-title')[missing].focus();
      return;
    }
    const btn = $('#go', host);
    btn.disabled = true;
    $('#clear', host).disabled = true;
    const total = queue.length;
    let ok = 0;
    let firstError = '';
    for (const q of [...queue]) {
      btn.textContent = `Uploading ${ok + 1} of ${total}… keep this page open`;
      try {
        await uploadWork(q.file, { title: q.title.trim(), category: q.category, description: '', featured: q.featured, cover: q.cover });
        URL.revokeObjectURL(q.url);
        queue = queue.filter((x) => x !== q);
        ok++;
      } catch (ex) {
        firstError = ex.message;
        break; // stop on the first failure; the rest stay in the list to retry
      }
    }
    try { ({ profile, works } = await getSite(true)); } catch { /* keep old list */ }
    if (ok) toast(`${ok} ${ok === 1 ? 'design' : 'designs'} uploaded. They appear on the website in 1-2 minutes.`);
    if (firstError) toast(firstError, 'err');
    draw();
  }

  const workRow = (w) => `
    <article class="row">
      <img src="${esc(publicUrl(w.thumb_path))}" alt="" loading="lazy">
      <div class="row-main"><strong>${esc(w.title)}</strong><small class="muted">${esc(w.category)}${w.featured ? ' · ★ favorite' : ''}${w.cover ? ' · ◉ main design' : ''} · ${fmtBytes(w.size_bytes || 0)}</small></div>
      <div class="row-actions">
        <button class="btn sm" data-act="feat" data-id="${w.id}">${w.featured ? '★ Unfavorite' : '☆ Favorite'}</button>
        <button class="btn sm" data-act="cover" data-id="${w.id}">${w.cover ? '◉ Main' : '○ Make main'}</button>
        <button class="btn sm" data-act="edit" data-id="${w.id}">Edit</button>
        <button class="btn sm danger" data-act="del" data-id="${w.id}">Delete</button>
      </div>
    </article>`;

  function editWork(w, done) {
    const dlg = document.createElement('dialog');
    dlg.innerHTML = `
      <form method="dialog" class="form" id="ef">
        <h2>Edit design</h2>
        <label>Title<input name="title" value="${esc(w.title)}" maxlength="80" required></label>
        <label>Category<select name="category">${[...new Set([...CATEGORIES, w.category])].map((c) => `<option ${c === w.category ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label>Description <small class="muted">(optional, 1-2 short lines)</small><textarea name="description" rows="3" maxlength="300">${esc(w.description || '')}</textarea></label>
        <div class="btn-row"><button class="btn btn-primary" value="save">Save</button><button class="btn" value="cancel" formnovalidate>Cancel</button></div>
      </form>`;
    document.body.appendChild(dlg);
    dlg.showModal();
    dlg.addEventListener('close', async () => {
      const f = dlg.querySelector('form');
      const save = dlg.returnValue === 'save';
      const vals = { title: f.title.value.trim(), category: f.category.value, description: f.description.value.trim() || null };
      dlg.remove();
      if (!save || !vals.title) return;
      try {
        Object.assign(w, await updateWork(w.id, vals));
        toast('Saved');
        done();
      } catch (ex) { toast(ex.message, 'err'); }
    });
  }

  // ---------------- Profile ----------------
  function profileTab(host) {
    const p = profile || {};
    const stat = (i) => p.stats?.[i] || {};
    const capText = (p.services || []).map((c) => `${c.t}${c.d ? ' | ' + c.d : ''}`).join('\n');
    host.innerHTML = `
      <section class="card">
        <h2>Your photo</h2>
        <p class="muted">Shown big at the top of your website. A clear photo of you on a plain or transparent (PNG) background looks best.</p>
        <div class="photo-row">
          <div class="photo-prev" id="photo-prev">${p.photo ? `<img src="${esc(publicUrl(p.photo))}" alt="Your photo">` : '<span class="muted">No photo yet</span>'}</div>
          <div class="photo-btns">
            <label class="btn btn-primary" for="photo-file">${p.photo ? 'Change photo' : 'Add photo'}</label>
            <input id="photo-file" type="file" accept="image/*" hidden>
            <button class="btn danger" id="photo-del" type="button" ${p.photo ? '' : 'hidden'}>Remove photo</button>
            <p class="muted" id="photo-msg"></p>
          </div>
        </div>
      </section>
      <section class="card">
        <h2>Profile &amp; contact</h2>
        <p class="muted">This appears on your public website. Anything left empty is not shown.</p>
        <form id="pf" class="form">
          <label>Your name<input name="name" value="${esc(p.name || '')}" maxlength="60"></label>
          <label>Big headline <small class="muted">(2 words work best, e.g. "Graphic Designer")</small><input name="headline" value="${esc(p.headline || '')}" maxlength="40" placeholder="Graphic Designer"></label>
          <label>Tagline <small class="muted">(small line above the headline)</small><input name="tagline" value="${esc(p.tagline || '')}" maxlength="120"></label>
          <label>About you<textarea name="about" rows="5" maxlength="1200">${esc(p.about || '')}</textarea></label>
          <div class="row2">
            <label>WhatsApp number<input name="whatsapp" inputmode="tel" value="${esc(p.whatsapp || '')}" placeholder="0300 1234567"></label>
            <label>Email<input name="email" type="email" value="${esc(p.email || '')}"></label>
          </div>
          <div class="row2">
            <label>Location <small class="muted">(optional)</small><input name="location" value="${esc(p.location || '')}" placeholder="Pakpattan, Pakistan"></label>
            <label>Availability <small class="muted">(empty = hidden)</small><input name="availability" value="${esc(p.availability ?? 'Freelance projects')}" maxlength="40"></label>
          </div>

          <h3 class="sub">Numbers in the grey box under your photo</h3>
          <p class="muted">Only add numbers that are true, for example “3+” and “Years experience”. Leave all empty to show your real design counts automatically.</p>
          ${[0, 1, 2, 3].map((i) => `<div class="row2"><label>Number ${i + 1}<input name="sv${i}" value="${esc(stat(i).v || '')}" maxlength="12" placeholder="e.g. 50+"></label><label>Label ${i + 1}<input name="sl${i}" value="${esc(stat(i).l || '')}" maxlength="28" placeholder="e.g. Happy clients"></label></div>`).join('')}

          <h3 class="sub">Core capabilities</h3>
          <p class="muted">One per line: <b>Title | short description</b>. Up to 6. Leave empty to use the default list (logos, social media, posters, thumbnails, video editing, banners).</p>
          <label><textarea name="services" rows="6" maxlength="900" placeholder="Logo Design | Memorable logos for your brand">${esc(capText)}</textarea></label>
          <label>Tools you use <small class="muted">(separate with commas, e.g. Photoshop, Illustrator, Premiere Pro)</small><input name="tools" value="${esc((p.tools || []).join(', '))}" maxlength="200"></label>

          <h3 class="sub">Social links <small class="muted">(optional, username or link)</small></h3>
          <label>Instagram<input name="instagram" value="${esc(p.instagram || '')}"></label>
          <div class="row2">
            <label>Behance<input name="behance" value="${esc(p.behance || '')}"></label>
            <label>Facebook<input name="facebook" value="${esc(p.facebook || '')}"></label>
          </div>
          <label>TikTok<input name="tiktok" value="${esc(p.tiktok || '')}"></label>

          <h3 class="sub">“More explore” links (Google Drive)</h3>
          <p class="muted">Clients see a “More explore” button with these links. Make sure each Drive folder is shared as “Anyone with the link can view”.</p>
          <label>All work folder <small class="muted">(used when a style has no link of its own)</small><input name="drive_all" type="url" inputmode="url" value="${esc(p.drive_all || '')}" placeholder="https://drive.google.com/..."></label>
          ${[...new Set([...CATEGORIES, ...works.map((w) => w.category)])].map((c) => `<label>${esc(c)} folder <small class="muted">(optional)</small><input class="drive-cat" data-cat="${esc(c)}" type="url" inputmode="url" value="${esc(p.drive_cats?.[c] || '')}" placeholder="https://drive.google.com/..."></label>`).join('')}
          <p class="error" id="perr" hidden></p>
          <button class="btn btn-primary" type="submit">Save</button>
        </form>
      </section>`;

    // photo: uploads straight away
    const msg = $('#photo-msg', host), prev = $('#photo-prev', host), del = $('#photo-del', host);
    $('#photo-file', host).addEventListener('change', async (e) => {
      const file = e.target.files[0];
      e.target.value = '';
      if (!file) return;
      msg.textContent = 'Uploading your photo…';
      try {
        const path = await setProfilePhoto(file);
        profile = { ...(profile || {}), photo: path };
        prev.innerHTML = `<img src="${esc(publicUrl(path))}" alt="Your photo">`;
        del.hidden = false;
        msg.textContent = 'Photo saved. It appears on the website in 1-2 minutes.';
      } catch (ex) { msg.textContent = ''; toast(ex.message, 'err'); }
    });
    del.addEventListener('click', async () => {
      if (!confirm('Remove your photo from the website?')) return;
      try {
        await removeProfilePhoto();
        const { photo, ...rest } = profile || {};
        profile = rest;
        prev.innerHTML = '<span class="muted">No photo yet</span>';
        del.hidden = true;
        msg.textContent = 'Photo removed.';
      } catch (ex) { toast(ex.message, 'err'); }
    });

    $('#pf', host).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const v = (n) => f[n].value.trim() || null;
      const btn = f.querySelector('button');
      btn.disabled = true;
      $('#perr', host).hidden = true;
      try {
        const drive_cats = {};
        f.querySelectorAll('.drive-cat').forEach((i) => { if (i.value.trim()) drive_cats[i.dataset.cat] = i.value.trim(); });
        const stats = [0, 1, 2, 3].map((i) => ({ v: f[`sv${i}`].value.trim(), l: f[`sl${i}`].value.trim() })).filter((x) => x.v && x.l);
        const services = f.services.value.split('\n').map((ln) => ln.trim()).filter(Boolean).slice(0, 6).map((ln) => { const [t, ...d] = ln.split('|'); return { t: t.trim(), d: d.join('|').trim() }; }).filter((x) => x.t);
        const tools = f.tools.value.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 12);
        profile = await saveProfile({
          name: v('name'), headline: v('headline'), tagline: v('tagline'), about: v('about'), whatsapp: v('whatsapp'), email: v('email'),
          location: v('location'), availability: f.availability.value.trim(), stats, services, tools,
          instagram: v('instagram'), behance: v('behance'), facebook: v('facebook'), tiktok: v('tiktok'), drive_all: v('drive_all'), drive_cats,
        });
        toast('Profile saved. It appears on the website in 1-2 minutes.');
      } catch (ex) {
        const box = $('#perr', host);
        box.textContent = ex.message;
        box.hidden = false;
      }
      btn.disabled = false;
    });
  }

  shell();
}
