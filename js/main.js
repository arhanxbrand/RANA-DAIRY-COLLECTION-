// Public portfolio page. The admin screen (#/admin) is loaded only when asked for.
import { initClient, getProfile, getWorks, publicUrl, CATEGORIES } from './db.js';
import { $, esc, waLink } from './ui.js';

const app = document.getElementById('app');

function fail(e) {
  app.innerHTML = `<div class="splash"><div><p>${esc(e.message)}</p><button class="btn btn-primary" id="retry">Dobara try karo</button></div></div>`;
  document.getElementById('retry').addEventListener('click', () => location.reload());
}

async function boot() {
  try {
    await initClient();
  } catch (e) {
    return fail(e);
  }
  window.addEventListener('hashchange', route);
  route();
}

let mode = null; // 'admin' | 'site'. In-page anchors (#work, #about) must not re-render the page.
async function route() {
  const next = location.hash.startsWith('#/admin') ? 'admin' : 'site';
  if (next === mode) return;
  mode = next;
  if (next === 'admin') {
    const { renderAdmin } = await import('./admin.js');
    return renderAdmin(app);
  }
  return renderSite();
}

async function renderSite() {
  document.body.classList.remove('is-admin');
  let profile = null, works = [];
  try {
    [profile, works] = await Promise.all([getProfile(), getWorks()]);
  } catch (e) {
    return fail(e);
  }
  const p = profile || {};
  const name = p.name || 'Graphic Designer';
  document.title = p.name ? `${p.name} — Graphic Designer` : 'Graphic Designer Portfolio';
  const wa = waLink(p.whatsapp, `Hi${p.name ? ' ' + p.name : ''}, mujhe aap ka design kaam pasand aaya. Mujhe ek design banwana hai.`);
  const cats = CATEGORIES.filter((c) => works.some((w) => w.category === c));
  const extra = [...new Set(works.map((w) => w.category))].filter((c) => !CATEGORIES.includes(c));
  const allCats = [...cats, ...extra];

  const hire = wa ? `<a class="btn btn-primary" href="${wa}" target="_blank" rel="noopener">Hire me on WhatsApp</a>` : '';
  const mail = p.email ? `<a class="btn" href="mailto:${esc(p.email)}">Email me</a>` : '';

  app.innerHTML = `
    <header class="nav">
      <a class="brand" href="#top">${esc(name)}</a>
      <nav>
        ${works.length ? '<a href="#work">Work</a>' : ''}
        ${allCats.length ? '<a href="#services">Services</a>' : ''}
        ${p.about ? '<a href="#about">About</a>' : ''}
        <a href="#contact">Contact</a>
      </nav>
    </header>

    <main id="top">
      <section class="hero">
        <p class="eyebrow">Graphic Designer</p>
        <h1>${esc(p.tagline || name)}</h1>
        ${p.tagline && p.name ? `<p class="lead">${esc(p.name)}</p>` : ''}
        <div class="btn-row">${hire}${works.length ? '<a class="btn" href="#work">See my work</a>' : mail}</div>
      </section>

      <section id="work" class="section" ${works.length ? '' : 'hidden'}>
        <div class="section-head"><h2>Selected work</h2><span class="muted" id="count"></span></div>
        <div class="chips" id="chips">
          <button class="chip active" data-cat="">All</button>
          ${allCats.map((c) => `<button class="chip" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
        <div class="grid" id="grid"></div>
      </section>

      ${works.length ? '' : `<section class="section empty"><h2>Portfolio coming soon</h2><p class="muted">Naya kaam jald yahan dikhega.</p></section>`}

      ${allCats.length ? `<section id="services" class="section">
        <div class="section-head"><h2>What I design</h2></div>
        <div class="services">${allCats.map((c) => `<div class="service"><h3>${esc(c)}</h3><p class="muted">${works.filter((w) => w.category === c).length} projects</p></div>`).join('')}</div>
      </section>` : ''}

      ${p.about ? `<section id="about" class="section about"><div class="section-head"><h2>About</h2></div><p>${esc(p.about).replace(/\n/g, '<br>')}</p></section>` : ''}

      <section id="contact" class="section contact">
        <h2>Let’s work together</h2>
        <p class="muted">Logo, poster, social media ya thumbnail chahiye? Abhi message karo.</p>
        <div class="btn-row center">${hire}${mail}${p.instagram ? `<a class="btn" href="${esc(/^https?:/.test(p.instagram) ? p.instagram : 'https://instagram.com/' + p.instagram.replace(/^@/, ''))}" target="_blank" rel="noopener">Instagram</a>` : ''}</div>
        ${!p.whatsapp && !p.email ? '<p class="muted">Contact details jald add honge.</p>' : ''}
      </section>
    </main>

    <footer class="footer"><span>© ${new Date().getFullYear()} ${esc(name)}</span><a href="#/admin" class="admin-link">Admin</a></footer>

    <div class="lightbox" id="lb" hidden>
      <button class="lb-close" aria-label="Close">×</button>
      <button class="lb-nav lb-prev" aria-label="Previous">‹</button>
      <figure><img alt=""><figcaption></figcaption></figure>
      <button class="lb-nav lb-next" aria-label="Next">›</button>
      <div class="lb-cta"></div>
    </div>`;

  if (!works.length) return;
  let filter = '';
  let shown = works;
  const grid = $('#grid', app);

  const draw = () => {
    shown = works.filter((w) => !filter || w.category === filter);
    $('#count', app).textContent = `${shown.length} ${shown.length === 1 ? 'design' : 'designs'}`;
    grid.innerHTML = shown
      .map((w, i) => `<button class="tile" data-i="${i}" aria-label="${esc(w.title)}">
        <img loading="lazy" src="${esc(publicUrl(w.thumb_path))}" alt="${esc(w.title)}" ${w.width && w.height ? `width="${w.width}" height="${w.height}" style="aspect-ratio:${w.width}/${w.height}"` : ''}>
        <span class="tile-cap"><strong>${esc(w.title)}</strong><small>${esc(w.category)}</small></span></button>`)
      .join('');
  };
  draw();

  $('#chips', app).addEventListener('click', (e) => {
    const b = e.target.closest('.chip');
    if (!b) return;
    filter = b.dataset.cat;
    app.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === b));
    draw();
  });

  // ----- lightbox -----
  const lb = $('#lb', app);
  const img = lb.querySelector('img');
  const cap = lb.querySelector('figcaption');
  let idx = 0;
  const show = (i) => {
    idx = (i + shown.length) % shown.length;
    const w = shown[idx];
    img.src = publicUrl(w.image_path);
    img.alt = w.title;
    cap.innerHTML = `<strong>${esc(w.title)}</strong> <span class="muted">${esc(w.category)}</span>${w.description ? `<p>${esc(w.description)}</p>` : ''}`;
    const link = waLink(p.whatsapp, `Hi, mujhe "${w.title}" jaisa design chahiye.`);
    lb.querySelector('.lb-cta').innerHTML = link ? `<a class="btn btn-primary" href="${link}" target="_blank" rel="noopener">Order a design like this</a>` : '';
  };
  const close = () => { lb.hidden = true; img.removeAttribute('src'); document.body.classList.remove('no-scroll'); };
  grid.addEventListener('click', (e) => {
    const t = e.target.closest('.tile');
    if (!t) return;
    lb.hidden = false;
    document.body.classList.add('no-scroll');
    show(Number(t.dataset.i));
  });
  lb.querySelector('.lb-close').addEventListener('click', close);
  lb.querySelector('.lb-prev').addEventListener('click', () => show(idx - 1));
  lb.querySelector('.lb-next').addEventListener('click', () => show(idx + 1));
  lb.addEventListener('click', (e) => { if (e.target === lb) close(); });
  document.addEventListener('keydown', (e) => {
    if (lb.hidden) return;
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') show(idx - 1);
    if (e.key === 'ArrowRight') show(idx + 1);
  });
  let sx = null;
  lb.addEventListener('touchstart', (e) => { sx = e.touches[0].clientX; }, { passive: true });
  lb.addEventListener('touchend', (e) => {
    if (sx == null) return;
    const dx = e.changedTouches[0].clientX - sx;
    if (Math.abs(dx) > 50) show(idx + (dx < 0 ? 1 : -1));
    sx = null;
  });
}

boot();
