// Public portfolio page. The admin screen (#/admin) is loaded only when asked for.
import { initClient, getSite, publicUrl, CATEGORIES } from './db.js';
import { $, esc, waLink } from './ui.js';

const app = document.getElementById('app');
const PAGE = 8; // designs shown inside a style before "Show more"
const PICKS_KEY = 'pf_picks';
const BRAND = 'ADEEL DESIGN';
const DEV = 'ADEEL ASHRAF';

function fail(e) {
  app.innerHTML = `<div class="splash"><div><p>${esc(e.message)}</p><button class="btn btn-primary" id="retry">Try again</button></div></div>`;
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

let mode = null; // 'admin' | 'site'. In-page anchors (#styles, #about) must not re-render the page.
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

const readPicks = () => { try { return JSON.parse(localStorage.getItem(PICKS_KEY) || '[]'); } catch { return []; } };
const writePicks = (a) => { try { localStorage.setItem(PICKS_KEY, JSON.stringify(a)); } catch { /* private mode */ } };
const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;

async function renderSite() {
  document.body.classList.remove('is-admin');
  let profile = null, works = [];
  try {
    ({ profile, works } = await getSite());
  } catch (e) {
    return fail(e);
  }
  const p = profile || {};
  document.title = `${BRAND} · Graphic Designer`;
  const site = location.href.split('#')[0];
  const byId = new Map(works.map((w) => [w.id, w]));
  let picks = readPicks().filter((id) => byId.has(id));

  const cats = [...CATEGORIES.filter((c) => works.some((w) => w.category === c)), ...new Set(works.map((w) => w.category).filter((c) => !CATEGORIES.includes(c)))];
  const inCat = (c) => {
    const list = works.filter((w) => w.category === c); // newest first
    return [...list.filter((w) => w.cover), ...list.filter((w) => !w.cover)]; // the main design leads
  };
  const coverOf = (c) => inCat(c)[0];
  const driveFor = (c) => safeUrl(p.drive_cats?.[c]) || safeUrl(p.drive_all);
  const favs = works.filter((w) => w.featured).slice(0, 20);

  const hire = waLink(p.whatsapp, 'Hi! I saw your portfolio and I would like to hire you for a design.');
  const devLink = waLink(p.whatsapp, `Hi ${DEV}, I saw your portfolio website and I would like a website for my business.`);
  const hireBtn = hire ? `<a class="btn btn-primary" href="${hire}" target="_blank" rel="noopener">Hire me on WhatsApp</a>` : '';
  const mailBtn = p.email ? `<a class="btn" href="mailto:${esc(p.email)}">Email me</a>` : '';
  const driveAll = safeUrl(p.drive_all);
  const igUrl = p.instagram ? (/^https?:/.test(p.instagram) ? p.instagram : 'https://instagram.com/' + p.instagram.replace(/^@/, '')) : '';
  const img = (path, alt, w) => `<img loading="lazy" src="${esc(publicUrl(path))}" alt="${esc(alt)}" ${w?.width && w?.height ? `width="${w.width}" height="${w.height}"` : ''}>`;
  const ratio = (w) => (w?.width && w?.height ? `${w.width} / ${w.height}` : '4 / 3');
  // same height for every card, width follows each design's own shape, so nothing is cropped
  const favCard = (w) => `<button class="card-big" data-id="${w.id}" style="aspect-ratio:${ratio(w)}" aria-label="${esc(w.title)}">${img(w.thumb_path, w.title, w)}<span><strong>${esc(w.title)}</strong></span></button>`;
  // the strip loops forever, so make sure it has enough cards to loop smoothly
  const reps = favs.length ? 2 * Math.max(1, Math.ceil(6 / favs.length)) : 0; // even number of full copies, so the loop is seamless
  const stripItems = Array.from({ length: favs.length * reps }, (_, i) => favs[i % favs.length]);

  app.innerHTML = `
    <header class="nav">
      <a class="brand" href="#top"><i class="logo-dot"></i><span>ADEEL</span> <em>DESIGN</em></a>
      <nav>
        ${works.length ? '<a href="#styles">Work</a>' : ''}
        ${p.about ? '<a href="#about">About</a>' : ''}
        <a href="#contact">Contact</a>
        ${works.length ? '<button class="picks-btn" id="picks-open" aria-label="My picks">♥ <b id="picks-n">0</b></button>' : ''}
      </nav>
    </header>

    <main id="top">
      <section class="hero">
        <div class="blob b1"></div><div class="blob b2"></div>
        <p class="eyebrow">Graphic Designer</p>
        <h1>${esc(p.tagline || BRAND)}</h1>
        ${p.tagline ? `<p class="lead">by ${esc(p.name || BRAND)}</p>` : ''}
        <div class="btn-row">${hireBtn}${works.length ? '<a class="btn" href="#styles">Explore work ↓</a>' : mailBtn}</div>
        ${works.length ? `<dl class="stats"><div><dt>${works.length}</dt><dd>designs</dd></div><div><dt>${cats.length}</dt><dd>${cats.length === 1 ? 'style' : 'styles'}</dd></div></dl>` : ''}
      </section>

      ${favs.length ? `
      <section class="section reveal" id="favorites">
        <div class="section-head"><h2>★ Favorites</h2><span class="muted">tap to view</span></div>
        <div class="rail" id="rail">${stripItems.map(favCard).join('')}</div>
      </section>` : ''}

      ${works.length ? `
      <section class="section reveal" id="styles">
        <div class="section-head"><h2>Choose a style</h2></div>
        <p class="hint">Tap a style to see all its designs.</p>
        <div class="cats">${cats.map((c, i) => { const cv = coverOf(c); return `<button class="cat" data-cat="${esc(c)}" style="--bg:url('${esc(publicUrl(cv.thumb_path))}')"><div class="cat-img">${img(cv.thumb_path, c, cv)}</div><span><small>${plural(works.filter((w) => w.category === c).length, 'design', 'designs')}</small><strong>${esc(c)}</strong><em>Explore →</em></span></button>`; }).join('')}</div>
      </section>` : `<section class="section empty"><h2>Portfolio coming soon</h2><p class="muted">New work will appear here shortly.</p></section>`}

      ${p.about ? `<section id="about" class="section about reveal"><div class="section-head"><h2>About me</h2></div><p>${esc(p.about).replace(/\n/g, '<br>')}</p></section>` : ''}

      <section id="contact" class="section contact reveal">
        <h2>Let’s create something<br>people remember</h2>
        <p class="muted">Logo, poster, social media or thumbnail? Message me now.</p>
        <div class="btn-row center">${hireBtn}${mailBtn}${igUrl ? `<a class="btn" href="${esc(igUrl)}" target="_blank" rel="noopener">Instagram</a>` : ''}${driveAll ? `<a class="btn" href="${esc(driveAll)}" target="_blank" rel="noopener">More work on Drive ↗</a>` : ''}</div>
        ${!p.whatsapp && !p.email ? '<p class="muted">Contact details coming soon.</p>' : ''}
      </section>
    </main>

    <section class="devband">
      <div>
        <p class="eyebrow">Website developer</p>
        <h2>Need a website like this?</h2>
        <p class="muted">This site was designed and developed by <strong>${DEV}</strong>. Want one for your business or brand?</p>
      </div>
      ${devLink ? `<a class="btn btn-primary" href="${devLink}" target="_blank" rel="noopener">Get your website</a>` : ''}
    </section>
    <footer class="footer"><span>© ${new Date().getFullYear()} ${BRAND} · Developed by ${DEV}</span><a href="#/admin" class="admin-link">Admin</a></footer>

    <button class="picks-bar" id="picks-bar" hidden></button>
    <div class="sheet" id="sheet" hidden><div class="sheet-box"><div class="section-head"><h2>My picks</h2><button class="x" id="sheet-close" aria-label="Close">×</button></div><div id="sheet-list"></div><div class="btn-row" id="sheet-cta"></div></div></div>

    <div class="panel" id="panel" hidden>
      <div class="panel-box">
        <div class="panel-head"><button class="btn sm" id="panel-close">← Back</button><h2 id="panel-title"></h2><span class="muted" id="panel-count"></span></div>
        <div class="grid" id="pgrid"></div>
        <div class="more"><button class="btn" id="pmore">Show more</button></div>
        <div class="drive" id="pdrive"></div>
      </div>
    </div>

    <div class="lightbox" id="lb" hidden>
      <button class="lb-close" aria-label="Close">×</button>
      <button class="lb-nav lb-prev" aria-label="Previous">‹</button>
      <figure><img alt=""><figcaption></figcaption></figure>
      <button class="lb-nav lb-next" aria-label="Next">›</button>
      <div class="lb-cta"></div>
    </div>`;

  if (!works.length) return;

  // ---------- scroll reveal ----------
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: 0.08 });
    app.querySelectorAll('.reveal').forEach((el) => io.observe(el));
  } else app.querySelectorAll('.reveal').forEach((el) => el.classList.add('in'));

  // ---------- favorites strip: moves by itself, swipe to take over ----------
  const rail = $('#rail', app);
  if (rail && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    let pos = 0, last = 0, hold = 0;
    const pause = (ms = 2500) => { hold = performance.now() + ms; };
    ['pointerdown', 'wheel', 'touchstart'].forEach((ev) => rail.addEventListener(ev, () => pause(), { passive: true }));
    rail.addEventListener('scroll', () => { if (performance.now() < hold) pos = rail.scrollLeft; }, { passive: true });
    rail.addEventListener('mouseenter', () => pause(1e9));
    rail.addEventListener('mouseleave', () => pause(600));
    const tick = (t) => {
      if (!app.contains(rail)) return;
      const dt = Math.min(64, t - last);
      last = t;
      if (t > hold && !document.hidden) {
        pos += dt * 0.045; // about 45 px per second
        const half = rail.scrollWidth / 2;
        if (pos >= half) pos -= half;
        rail.scrollLeft = pos;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame((t) => { last = t; tick(t); });
  }

  // ---------- style page (all designs of one style) ----------
  const panel = $('#panel', app);
  let curCat = '', limit = PAGE, catList = [];
  const heart = (id) => `<span class="heart ${picks.includes(id) ? 'on' : ''}" data-heart="${id}" role="button" aria-label="Add to my picks">♥</span>`;
  function drawPanel() {
    const vis = catList.slice(0, limit);
    $('#panel-count', app).textContent = plural(catList.length, 'design', 'designs');
    $('#pgrid', app).innerHTML = vis.map((w, i) => `<div class="tile" data-i="${i}" tabindex="0" role="button" aria-label="${esc(w.title)}">${img(w.thumb_path, w.title, w)}${heart(w.id)}<span class="tile-cap"><strong>${esc(w.title)}</strong></span></div>`).join('');
    const more = $('#pmore', app);
    more.hidden = catList.length <= limit;
    more.textContent = `Show more (${catList.length - limit} left)`;
  }
  function openCat(c, push = true) {
    curCat = c;
    limit = PAGE;
    catList = inCat(c);
    $('#panel-title', app).textContent = c;
    const d = driveFor(c);
    $('#pdrive', app).innerHTML = d ? `<p class="muted">Want to see even more ${esc(c.toLowerCase())} work?</p><a class="btn btn-primary" href="${esc(d)}" target="_blank" rel="noopener">More explore on Google Drive ↗</a>` : '';
    drawPanel();
    panel.hidden = false;
    panel.scrollTop = 0;
    document.body.classList.add('no-scroll');
    if (push) history.pushState({ cat: c }, '');
  }
  function closePanel(fromPop) {
    if (panel.hidden) return;
    panel.hidden = true;
    document.body.classList.remove('no-scroll');
    if (!fromPop && history.state?.cat) history.back(); // keep the phone Back button in sync
  }
  window.addEventListener('popstate', () => { if (!panel.hidden && !history.state?.cat) closePanel(true); });
  $('#panel-close', app).addEventListener('click', () => closePanel(false));
  $('#pmore', app).addEventListener('click', () => { limit += PAGE; drawPanel(); });
  $('.cats', app).addEventListener('click', (e) => { const b = e.target.closest('.cat'); if (b) openCat(b.dataset.cat); });

  // ---------- picks (client shortlist -> WhatsApp) ----------
  const bar = $('#picks-bar', app), sheet = $('#sheet', app);
  const lb = $('#lb', app);
  let idx = 0, shownLb = [];
  const savePicks = () => { writePicks(picks); refreshPicks(); };
  function refreshPicks() {
    $('#picks-n', app).textContent = picks.length;
    bar.hidden = picks.length === 0;
    bar.textContent = `♥ ${plural(picks.length, 'pick', 'picks')} · View & send`;
    app.querySelectorAll('[data-heart]').forEach((h) => h.classList.toggle('on', picks.includes(h.dataset.heart)));
    const lbHeart = $('#lb-heart', app);
    if (lbHeart && !lb.hidden) lbHeart.classList.toggle('on', picks.includes(shownLb[idx]?.id));
  }
  const togglePick = (id) => { picks = picks.includes(id) ? picks.filter((x) => x !== id) : [...picks, id]; savePicks(); };
  const lockScroll = () => { if (panel.hidden && lb.hidden && sheet.hidden) document.body.classList.remove('no-scroll'); };
  function openSheet() {
    const list = picks.map((id) => byId.get(id));
    $('#sheet-list', app).innerHTML = list.length
      ? list.map((w) => `<div class="pick"><img src="${esc(publicUrl(w.thumb_path))}" alt=""><div><strong>${esc(w.title)}</strong><small class="muted">${esc(w.category)}</small></div><button class="x" data-rm="${w.id}" aria-label="Remove">×</button></div>`).join('')
      : '<p class="muted">No picks yet. Tap ♥ on designs you like.</p>';
    const lines = list.map((w, i) => `${i + 1}. ${w.title} (${w.category}): ${new URL(publicUrl(w.image_path), site).href}`);
    const link = waLink(p.whatsapp, `Hi! I liked these designs in your portfolio:\n\n${lines.join('\n')}\n\nI would like something similar for my brand.`);
    $('#sheet-cta', app).innerHTML = list.length ? `${link ? `<a class="btn btn-primary" href="${link}" target="_blank" rel="noopener">Send my picks on WhatsApp</a>` : ''}<button class="btn" id="clear-picks">Clear all</button>` : '';
    sheet.hidden = false;
    document.body.classList.add('no-scroll');
  }
  const closeSheet = () => { sheet.hidden = true; lockScroll(); };
  bar.addEventListener('click', openSheet);
  $('#picks-open', app).addEventListener('click', openSheet);
  $('#sheet-close', app).addEventListener('click', closeSheet);
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) return closeSheet();
    const rm = e.target.closest('[data-rm]');
    if (rm) { togglePick(rm.dataset.rm); return openSheet(); }
    if (e.target.id === 'clear-picks') { picks = []; savePicks(); closeSheet(); }
  });

  // ---------- lightbox ----------
  const lbImg = lb.querySelector('img');
  const cap = lb.querySelector('figcaption');
  const show = (i) => {
    idx = (i + shownLb.length) % shownLb.length;
    const w = shownLb[idx];
    lbImg.src = publicUrl(w.image_path);
    lbImg.alt = w.title;
    cap.innerHTML = `<strong>${esc(w.title)}</strong> <span class="muted">${esc(w.category)}</span>${w.description ? `<p>${esc(w.description)}</p>` : ''}`;
    const link = waLink(p.whatsapp, `Hi! I would like a design like "${w.title}".`);
    lb.querySelector('.lb-cta').innerHTML = `<span class="heart lb-heart ${picks.includes(w.id) ? 'on' : ''}" id="lb-heart" role="button" aria-label="Add to my picks">♥</span>${link ? `<a class="btn btn-primary" href="${link}" target="_blank" rel="noopener">Order a design like this</a>` : ''}`;
  };
  const openLb = (list, i) => { shownLb = list; lb.hidden = false; document.body.classList.add('no-scroll'); show(i); };
  const closeLb = () => { lb.hidden = true; lbImg.removeAttribute('src'); lockScroll(); };

  const pgrid = $('#pgrid', app);
  pgrid.addEventListener('click', (e) => {
    const h = e.target.closest('[data-heart]');
    if (h) { e.stopPropagation(); return togglePick(h.dataset.heart); }
    const t = e.target.closest('.tile');
    if (t) openLb(catList.slice(0, limit), Number(t.dataset.i));
  });
  pgrid.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('tile')) { e.preventDefault(); e.target.click(); } });
  rail?.addEventListener('click', (e) => {
    const b = e.target.closest('.card-big');
    if (b) openLb(favs, favs.findIndex((w) => w.id === b.dataset.id));
  });
  lb.querySelector('.lb-close').addEventListener('click', closeLb);
  lb.querySelector('.lb-prev').addEventListener('click', () => show(idx - 1));
  lb.querySelector('.lb-next').addEventListener('click', () => show(idx + 1));
  lb.addEventListener('click', (e) => {
    if (e.target === lb) return closeLb();
    if (e.target.id === 'lb-heart') togglePick(shownLb[idx].id);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (!lb.hidden) return closeLb();
      if (!sheet.hidden) return closeSheet();
      if (!panel.hidden) return closePanel(false);
    }
    if (lb.hidden) return;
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
  refreshPicks();
}

boot();
