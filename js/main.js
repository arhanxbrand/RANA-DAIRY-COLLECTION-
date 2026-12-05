// Public portfolio page. The admin screen (#/admin) is loaded only when asked for.
import { initClient, getSite, publicUrl, CATEGORIES } from './db.js';
import { $, esc, waLink } from './ui.js';

const app = document.getElementById('app');
const PAGE = 8; // designs shown before "Show more" (keeps the page short)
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

const readPicks = () => { try { return JSON.parse(localStorage.getItem(PICKS_KEY) || '[]'); } catch { return []; } };
const writePicks = (a) => { try { localStorage.setItem(PICKS_KEY, JSON.stringify(a)); } catch { /* private mode */ } };

async function renderSite() {
  document.body.classList.remove('is-admin');
  let profile = null, works = [];
  try {
    ({ profile, works } = await getSite());
  } catch (e) {
    return fail(e);
  }
  const p = profile || {};
  const name = BRAND;
  document.title = `${BRAND} · Graphic Designer`;
  const site = location.href.split('#')[0];
  const byId = new Map(works.map((w) => [w.id, w]));
  let picks = readPicks().filter((id) => byId.has(id));

  const allCats = [...CATEGORIES.filter((c) => works.some((w) => w.category === c)), ...new Set(works.map((w) => w.category).filter((c) => !CATEGORIES.includes(c)))];
  const coverOf = (c) => works.find((w) => w.category === c); // works are newest first
  const spot = works.filter((w) => w.featured).slice(0, 8); // only designs you starred, so nothing is repeated by default
  const multi = allCats.length > 1; // style cards and filter chips only make sense with 2+ styles
  const hire = waLink(p.whatsapp, 'Hi! I saw your portfolio and I would like to hire you for a design.');
  const devLink = waLink(p.whatsapp, `Hi ${DEV}, I saw your portfolio website and I would like a website for my business.`);
  const hireBtn = hire ? `<a class="btn btn-primary" href="${hire}" target="_blank" rel="noopener">Hire me on WhatsApp</a>` : '';
  const mailBtn = p.email ? `<a class="btn" href="mailto:${esc(p.email)}">Email me</a>` : '';
  const igUrl = p.instagram ? (/^https?:/.test(p.instagram) ? p.instagram : 'https://instagram.com/' + p.instagram.replace(/^@/, '')) : '';
  const img = (path, alt, w) => `<img loading="lazy" src="${esc(publicUrl(path))}" alt="${esc(alt)}" ${w?.width && w?.height ? `width="${w.width}" height="${w.height}"` : ''}>`;

  app.innerHTML = `
    <header class="nav">
      <a class="brand" href="#top"><i class="logo-dot"></i><span>ADEEL</span> <em>DESIGN</em></a>
      <nav>
        ${works.length ? `${multi ? '<a href="#styles">Styles</a>' : ''}<a href="#work">Work</a>` : ''}
        ${p.about ? '<a href="#about">About</a>' : ''}
        <a href="#contact">Contact</a>
        ${works.length ? '<button class="picks-btn" id="picks-open" aria-label="My picks">♥ <b id="picks-n">0</b></button>' : ''}
      </nav>
    </header>

    <main id="top">
      <section class="hero">
        <div class="blob b1"></div><div class="blob b2"></div>
        <p class="eyebrow">Graphic Designer</p>
        <h1>${esc(p.tagline || name)}</h1>
        ${p.tagline ? `<p class="lead">by ${esc(p.name || BRAND)}</p>` : ''}
        <div class="btn-row">${hireBtn}${works.length ? '<a class="btn" href="#work">Explore work ↓</a>' : mailBtn}</div>
        ${works.length ? `<dl class="stats"><div><dt>${works.length}</dt><dd>designs</dd></div><div><dt>${allCats.length}</dt><dd>${allCats.length === 1 ? 'style' : 'styles'}</dd></div></dl>` : ''}
      </section>

      ${allCats.length ? `<div class="marquee" aria-hidden="true"><div class="track">${[...allCats, ...allCats, ...allCats, ...allCats].map((c) => `<span>${esc(c)}</span><i>✦</i>`).join('')}</div></div>` : ''}

      ${works.length ? `
      ${spot.length ? `<section class="section reveal" id="spotlight">
        <div class="section-head"><h2>Spotlight</h2><span class="muted">swipe →</span></div>
        <div class="rail">${spot.map((w) => `<button class="card-big" data-id="${w.id}" aria-label="${esc(w.title)}">${img(w.thumb_path, w.title, w)}<span><strong>${esc(w.title)}</strong><small>${esc(w.category)}</small></span></button>`).join('')}</div>
      </section>` : ''}

      ${multi ? `<section class="section reveal" id="styles">
        <div class="section-head"><h2>Pick a style</h2></div>
        <div class="cats">${allCats.map((c) => { const cv = coverOf(c); return `<button class="cat" data-cat="${esc(c)}">${img(cv.thumb_path, c, cv)}<span><strong>${esc(c)}</strong><small>${(n => `${n} ${n === 1 ? 'design' : 'designs'}`)(works.filter((w) => w.category === c).length)}</small></span></button>`; }).join('')}</div>
      </section>` : ''}

      <section class="section reveal" id="work">
        <div class="section-head"><h2>All work</h2><span class="muted" id="count"></span></div>
        <p class="hint">Tap the ♥ on designs you like, then send me your shortlist on WhatsApp.</p>
        ${multi ? `<div class="chips" id="chips"><button class="chip active" data-cat="">All</button>${allCats.map((c) => `<button class="chip" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>` : ''}
        <div class="grid" id="grid"></div>
        <div class="more"><button class="btn" id="more">Show more</button></div>
      </section>` : `<section class="section empty"><h2>Portfolio coming soon</h2><p class="muted">New work will appear here shortly.</p></section>`}

      ${p.about ? `<section id="about" class="section about reveal"><div class="section-head"><h2>About me</h2></div><p>${esc(p.about).replace(/\n/g, '<br>')}</p></section>` : ''}

      <section id="contact" class="section contact reveal">
        <h2>Let’s create something<br>people remember</h2>
        <p class="muted">Logo, poster, social media or thumbnail? Message me now.</p>
        <div class="btn-row center">${hireBtn}${mailBtn}${igUrl ? `<a class="btn" href="${esc(igUrl)}" target="_blank" rel="noopener">Instagram</a>` : ''}</div>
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

  // ---------- gallery (short by default: 9 at a time) ----------
  let filter = '', limit = PAGE, shown = works;
  const grid = $('#grid', app);
  const heart = (id) => `<span class="heart ${picks.includes(id) ? 'on' : ''}" data-heart="${id}" role="button" aria-label="Add to my picks">♥</span>`;
  const draw = () => {
    shown = works.filter((w) => !filter || w.category === filter);
    const vis = shown.slice(0, limit);
    $('#count', app).textContent = `${shown.length} ${shown.length === 1 ? 'design' : 'designs'}`;
    grid.innerHTML = vis.map((w, i) => `<div class="tile" data-i="${i}" tabindex="0" role="button" aria-label="${esc(w.title)}">${img(w.thumb_path, w.title, w)}${heart(w.id)}<span class="tile-cap"><strong>${esc(w.title)}</strong><small>${esc(w.category)}</small></span></div>`).join('');
    const more = $('#more', app);
    more.hidden = shown.length <= limit;
    more.textContent = `Show more (${shown.length - limit} left)`;
  };
  draw();
  $('#more', app).addEventListener('click', () => { limit += PAGE; draw(); });

  const setFilter = (c) => {
    filter = c;
    limit = PAGE;
    app.querySelectorAll('.chip').forEach((x) => x.classList.toggle('active', x.dataset.cat === c));
    draw();
  };
  $('#chips', app)?.addEventListener('click', (e) => { const b = e.target.closest('.chip'); if (b) setFilter(b.dataset.cat); });
  $('.cats', app)?.addEventListener('click', (e) => {
    const b = e.target.closest('.cat');
    if (!b) return;
    setFilter(b.dataset.cat);
    $('#work', app).scrollIntoView({ behavior: 'smooth' });
  });

  // ---------- picks (client shortlist -> WhatsApp) ----------
  const bar = $('#picks-bar', app), sheet = $('#sheet', app);
  const savePicks = () => { writePicks(picks); refreshPicks(); };
  function refreshPicks() {
    $('#picks-n', app).textContent = picks.length;
    bar.hidden = picks.length === 0;
    bar.textContent = `♥ ${picks.length} ${picks.length === 1 ? 'pick' : 'picks'} · View & send`;
    app.querySelectorAll('[data-heart]').forEach((h) => h.classList.toggle('on', picks.includes(h.dataset.heart)));
    const lbHeart = $('#lb-heart', app);
    if (lbHeart && !lb.hidden) lbHeart.classList.toggle('on', picks.includes(shownLb[idx]?.id));
  }
  const togglePick = (id) => { picks = picks.includes(id) ? picks.filter((x) => x !== id) : [...picks, id]; savePicks(); };
  function openSheet() {
    const list = picks.map((id) => byId.get(id));
    $('#sheet-list', app).innerHTML = list.length
      ? list.map((w) => `<div class="pick"><img src="${esc(publicUrl(w.thumb_path))}" alt=""><div><strong>${esc(w.title)}</strong><small class="muted">${esc(w.category)}</small></div><button class="x" data-rm="${w.id}" aria-label="Remove">×</button></div>`).join('')
      : '<p class="muted">No picks yet. Tap ♥ on designs you like.</p>';
    const lines = list.map((w, i) => `${i + 1}. ${w.title} (${w.category}): ${new URL(publicUrl(w.image_path), site).href}`);
    const msg = `Hi! I liked these designs in your portfolio:\n\n${lines.join('\n')}\n\nI would like something similar for my brand.`;
    const link = waLink(p.whatsapp, msg);
    $('#sheet-cta', app).innerHTML = list.length ? `${link ? `<a class="btn btn-primary" href="${link}" target="_blank" rel="noopener">Send my picks on WhatsApp</a>` : ''}<button class="btn" id="clear-picks">Clear all</button>` : '';
    sheet.hidden = false;
    document.body.classList.add('no-scroll');
  }
  const closeSheet = () => { sheet.hidden = true; if (lb.hidden) document.body.classList.remove('no-scroll'); };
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
  const lb = $('#lb', app);
  const lbImg = lb.querySelector('img');
  const cap = lb.querySelector('figcaption');
  let idx = 0, shownLb = [];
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
  const closeLb = () => { lb.hidden = true; lbImg.removeAttribute('src'); document.body.classList.remove('no-scroll'); };

  grid.addEventListener('click', (e) => {
    const h = e.target.closest('[data-heart]');
    if (h) { e.stopPropagation(); return togglePick(h.dataset.heart); }
    const t = e.target.closest('.tile');
    if (t) openLb(shown.slice(0, limit), Number(t.dataset.i));
  });
  grid.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('tile')) { e.preventDefault(); e.target.click(); } });
  $('.rail', app)?.addEventListener('click', (e) => {
    const b = e.target.closest('.card-big');
    if (b) openLb(spot, spot.findIndex((w) => w.id === b.dataset.id));
  });
  lb.querySelector('.lb-close').addEventListener('click', closeLb);
  lb.querySelector('.lb-prev').addEventListener('click', () => show(idx - 1));
  lb.querySelector('.lb-next').addEventListener('click', () => show(idx + 1));
  lb.addEventListener('click', (e) => {
    if (e.target === lb) return closeLb();
    if (e.target.id === 'lb-heart') togglePick(shownLb[idx].id);
  });
  document.addEventListener('keydown', (e) => {
    if (!sheet.hidden && e.key === 'Escape') return closeSheet();
    if (lb.hidden) return;
    if (e.key === 'Escape') closeLb();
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
