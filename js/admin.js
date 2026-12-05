// Admin screen (#/admin): login, upload / edit / delete designs, edit profile.
import { getUser, login, logout, getSite, saveProfile, updateWork, deleteWork, uploadWork, publicUrl, CATEGORIES, STORAGE_LIMIT } from './db.js';
import { $, esc, toast, fmtBytes } from './ui.js';

let root;

export async function renderAdmin(app) {
  root = app;
  document.title = 'Admin';
  document.body.classList.add('is-admin');
  const user = await getUser();
  if (!user) return renderLogin();
  return renderPanel(user);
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
        <summary>Token kaise banate hain? (sirf ek baar)</summary>
        <ol>
          <li><a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">Yeh GitHub page</a> kholo (login karo).</li>
          <li><strong>Token name:</strong> portfolio. <strong>Expiration:</strong> 1 year (ya No expiration).</li>
          <li><strong>Repository access</strong> mein <em>Only select repositories</em> chuno aur <em>RANA-DAIRY-COLLECTION-</em> chuno.</li>
          <li><strong>Permissions → Repository permissions → Contents</strong> ko <em>Read and write</em> karo.</li>
          <li>Neeche <strong>Generate token</strong> dabao, token copy karo aur yahan paste karke Log in dabao.</li>
        </ol>
        <p class="muted">Token sirf aap ke apne browser mein save hota hai. Kisi ko mat dena.</p>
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

async function renderPanel(user) {
  root.innerHTML = '<div class="splash"><div class="spinner"></div></div>';
  let profile, works;
  try {
    ({ profile, works } = await getSite(true));
  } catch (e) {
    root.innerHTML = `<div class="admin-wrap narrow"><p class="error">${esc(e.message)}</p><button class="btn" id="out">Log out</button></div>`;
    $('#out', root).addEventListener('click', async () => { await logout(); renderAdmin(root); });
    return;
  }
  const isOwner = true; // the token itself proves write access to this repo
  let tab = 'designs';

  const shell = () => {
    root.innerHTML = `
      <div class="admin-wrap">
        <header class="admin-head">
          <h1>Admin</h1>
          <div class="btn-row"><a class="btn" href="#/">View site</a><button class="btn" id="out">Log out</button></div>
        </header>
        ${isOwner ? '' : '<p class="error">Yeh account is website ka owner nahi hai, is liye edit nahi kar sakta.</p>'}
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
        <form id="up" class="form">
          <label class="drop" id="drop">
            <input type="file" id="files" accept="image/*" multiple hidden>
            <strong>Tap karke designs chuno</strong>
            <span class="muted">Ek saath kai images chun sakte ho (JPG, PNG, WebP). Automatic chhoti ho kar save hongi. Upload mein thora waqt lag sakta hai.</span>
            <span id="picked" class="muted"></span>
          </label>
          <div class="row2">
            <label>Category<select name="category">${CATEGORIES.map((c) => `<option>${esc(c)}</option>`).join('')}</select></label>
            <label>Title <small class="muted">(khali chhodo to file ka naam)</small><input name="title" maxlength="80" placeholder="e.g. Coffee shop logo"></label>
          </div>
          <label>Description <small class="muted">(optional)</small><textarea name="description" rows="2" maxlength="300"></textarea></label>
          <label class="check"><input type="checkbox" name="featured"> Sab se upar dikhao (featured)</label>
          <p class="error" id="uerr" hidden></p>
          <button class="btn btn-primary" id="go" type="submit" ${isOwner ? '' : 'disabled'}>Upload</button>
        </form>
      </section>

      <section class="card">
        <div class="section-head"><h2>My designs <small class="muted">(${works.length})</small></h2>
          <span class="muted">Storage: ${fmtBytes(used)} / 1 GB</span></div>
        <div class="meter"><i style="width:${pct}%"></i></div>
        ${works.length ? `<div class="list">${works.map(workRow).join('')}</div>` : '<p class="muted">Abhi koi design nahi. Upar se pehla design upload karo.</p>'}
      </section>`;

    const files = $('#files', host);
    $('#drop', host).addEventListener('click', (e) => { if (e.target !== files) files.click(); });
    files.addEventListener('change', () => { $('#picked', host).textContent = files.files.length ? `${files.files.length} file chuni gayi` : ''; });

    $('#up', host).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const list = [...files.files];
      const err = $('#uerr', host);
      err.hidden = true;
      if (!list.length) { err.textContent = 'Pehle koi design chuno.'; err.hidden = false; return; }
      const btn = $('#go', host);
      btn.disabled = true;
      let ok = 0;
      const failed = [];
      for (let i = 0; i < list.length; i++) {
        btn.textContent = `Uploading ${i + 1} / ${list.length}…`;
        const base = list[i].name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'Untitled';
        const title = list.length === 1 && f.title.value.trim() ? f.title.value.trim() : base;
        try {
          const w = await uploadWork(list[i], { title, category: f.category.value, description: f.description.value.trim(), featured: f.featured.checked });
          works.unshift(w);
          ok++;
        } catch (ex) {
          failed.push(ex.message);
        }
      }
      works = await getSite(true).then((x) => x.works).catch(() => works);
      if (ok) toast(`${ok} design upload ho gaye. Website par 1-2 minute mein nazar aayenge.`);
      if (failed.length) toast(failed[0], 'err');
      draw();
    });

    host.querySelector('.list')?.addEventListener('click', async (e) => {
      const btn = e.target.closest('button[data-act]');
      if (!btn) return;
      const w = works.find((x) => x.id === btn.dataset.id);
      if (!w) return;
      if (btn.dataset.act === 'del') {
        if (!confirm(`"${w.title}" delete karna hai? Yeh wapis nahi aayega.`)) return;
        btn.disabled = true;
        try {
          await deleteWork(w);
          works = works.filter((x) => x.id !== w.id);
          toast('Design delete ho gaya');
          draw();
        } catch (ex) { toast(ex.message, 'err'); btn.disabled = false; }
      } else if (btn.dataset.act === 'feat') {
        try {
          const upd = await updateWork(w.id, { featured: !w.featured });
          Object.assign(w, upd);
          draw();
        } catch (ex) { toast(ex.message, 'err'); }
      } else if (btn.dataset.act === 'edit') {
        editWork(w, () => draw());
      }
    });
  }

  const workRow = (w) => `
    <article class="row">
      <img src="${esc(publicUrl(w.thumb_path))}" alt="" loading="lazy">
      <div class="row-main"><strong>${esc(w.title)}</strong><small class="muted">${esc(w.category)}${w.featured ? ' · ★ featured' : ''} · ${fmtBytes(w.size_bytes || 0)}</small></div>
      <div class="row-actions">
        <button class="btn sm" data-act="feat" data-id="${w.id}">${w.featured ? 'Unfeature' : 'Feature'}</button>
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
        <label>Description<textarea name="description" rows="3" maxlength="300">${esc(w.description || '')}</textarea></label>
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
        toast('Save ho gaya');
        done();
      } catch (ex) { toast(ex.message, 'err'); }
    });
  }

  // ---------------- Profile ----------------
  function profileTab(host) {
    const p = profile || {};
    host.innerHTML = `
      <section class="card">
        <h2>Profile &amp; contact</h2>
        <p class="muted">Yeh sab public website par dikhega. Jo khana khali hoga woh website par nahi aayega.</p>
        <form id="pf" class="form">
          <label>Aap ka naam<input name="name" value="${esc(p.name || '')}" maxlength="60"></label>
          <label>Tagline <small class="muted">(bari heading, e.g. "Logos & posters jo brand ko yaad rakhwate hain")</small><input name="tagline" value="${esc(p.tagline || '')}" maxlength="120"></label>
          <label>About <small class="muted">(apne baare mein)</small><textarea name="about" rows="5" maxlength="1200">${esc(p.about || '')}</textarea></label>
          <div class="row2">
            <label>WhatsApp number<input name="whatsapp" inputmode="tel" value="${esc(p.whatsapp || '')}" placeholder="0300 1234567"></label>
            <label>Email<input name="email" type="email" value="${esc(p.email || '')}"></label>
          </div>
          <label>Instagram <small class="muted">(optional, username ya link)</small><input name="instagram" value="${esc(p.instagram || '')}"></label>
          <p class="error" id="perr" hidden></p>
          <button class="btn btn-primary" type="submit" ${isOwner ? '' : 'disabled'}>Save</button>
        </form>
      </section>`;
    $('#pf', host).addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      const v = (n) => f[n].value.trim() || null;
      const btn = f.querySelector('button');
      btn.disabled = true;
      try {
        profile = await saveProfile({ name: v('name'), tagline: v('tagline'), about: v('about'), whatsapp: v('whatsapp'), email: v('email'), instagram: v('instagram') });
        toast('Profile save ho gaya');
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
