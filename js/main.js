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
  const hireBtn = hire ? `<a class="btn btn-primary lg mag" href="${hire}" target="_blank" rel="noopener">Hire me on WhatsApp</a>` : '';
  const mailBtn = p.email ? `<a class="btn ghost lg mag" href="mailto:${esc(p.email)}">Email me</a>` : '';
  const driveAll = safeUrl(p.drive_all);
  const igUrl = p.instagram ? (/^https?:/.test(p.instagram) ? p.instagram : 'https://instagram.com/' + p.instagram.replace(/^@/, '')) : '';
  const img = (path, alt, w, eager) => `<img ${eager ? '' : 'loading="lazy" '}decoding="async" src="${esc(publicUrl(path))}" alt="${esc(alt)}" ${w?.width && w?.height ? `width="${w.width}" height="${w.height}"` : ''}>`;
  const ratio = (w) => (w?.width && w?.height ? `${w.width} / ${w.height}` : '4 / 3');

  // hero: headline split into words (animated in), highlight the last two
  const words = (p.tagline || BRAND).split(/\s+/).filter(Boolean);
  const hlFrom = Math.max(0, words.length - (words.length > 3 ? 2 : 1));
  const h1 = words.map((w, i) => `<span class="w${i >= hlFrom ? ' hl' : ''}"><b style="--i:${i}">${esc(w)}</b></span>`).join('');
  const seen = new Set();
  const showcase = [...cats.map(coverOf), ...favs].filter((w) => w && !seen.has(w.id) && seen.add(w.id)).slice(0, 3);
  const collage = showcase.length
    ? `<div class="collage" id="collage">${showcase.map((w, i) => `<button class="cl c${i + 1}" data-depth="${[16, 26, 10][i]}" data-id="${w.id}" aria-label="${esc(w.title)}">${img(w.thumb_path, w.title, w, true)}</button>`).join('')}<span class="tag"><i></i>Let’s work together</span></div>`
    : '';

  // marquee of what I make
  const mqWords = [...new Set(['Logos', 'Posters', 'Social Media', 'Thumbnails', 'Branding', 'Flyers', 'Video Editing', ...cats])];
  const mqHalf = [...mqWords, ...mqWords].map((x) => `<span>${esc(x)}</span><i>✦</i>`).join('');

  // favorites: one or two endless rows
  const favCard = (w) => `<button class="fav" data-id="${w.id}" data-t="${esc(w.title)}" style="aspect-ratio:${ratio(w)}" aria-label="${esc(w.title)}">${img(w.thumb_path, w.title, w)}</button>`;
  const reelRow = (list, rev) => {
    const half = Array.from({ length: list.length * Math.max(1, Math.ceil(8 / list.length)) }, (_, i) => list[i % list.length]);
    return `<div class="reel${rev ? ' rev' : ''}" style="--dur:${Math.max(45, half.length * 7)}s">${[...half, ...half].map(favCard).join('')}</div>`;
  };
  const reels = favs.length ? reelRow(favs) + (favs.length >= 5 ? reelRow([...favs.slice(Math.ceil(favs.length / 2)), ...favs.slice(0, Math.ceil(favs.length / 2))], true) : '') : '';

  const stat = (n, label) => `<div><dt data-n="${n}">0</dt><dd>${label}</dd></div>`;
  const wa = hire ? `<a class="fab" href="${hire}" target="_blank" rel="noopener" aria-label="WhatsApp"><svg viewBox="0 0 24 24"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"/></svg></a>` : '';

  app.innerHTML = `
    <div class="progress" id="progress"></div>
    <header class="nav2" id="nav">
      <a class="brand2" href="#top"><i class="logo-dot"></i><span>ADEEL</span><em>DESIGN</em></a>
      <nav>
        ${works.length ? '<a class="lnk" href="#styles">Work</a>' : ''}
        ${p.about ? '<a class="lnk" href="#about">About</a>' : ''}
        <a class="lnk" href="#contact">Contact</a>
        ${works.length ? '<button class="picks-btn" id="picks-open" aria-label="My picks">♥ <b id="picks-n">0</b></button>' : ''}
        ${hire ? `<a class="btn btn-primary cta" href="${hire}" target="_blank" rel="noopener">Hire me</a>` : ''}
      </nav>
    </header>

    <main id="top">
      <section class="hx" id="hero">
        <div class="hx-bg"><i class="g1"></i><i class="g2"></i><i class="grid-lines"></i></div>
        <div class="hx-spot"></div>
        <div class="wrap hx-inner${collage ? '' : ' solo'}">
          <div>
            <p class="eyebrow">Graphic Designer &amp; Video Editor</p>
            <h1>${h1}</h1>
            <p class="sub2">${p.name ? `Hi, I’m ${esc(p.name)}. ` : ''}Logos, posters, social media, thumbnails and edits that make people stop scrolling.</p>
            <div class="btn-row">${hireBtn}${works.length ? '<a class="btn ghost lg mag" href="#styles">Explore work ↓</a>' : mailBtn}</div>
            ${works.length ? `<dl class="stats2">${stat(works.length, 'Designs')}${stat(cats.length, cats.length === 1 ? 'Style' : 'Styles')}${favs.length ? stat(favs.length, 'Favorites') : ''}</dl>` : ''}
          </div>
          ${collage}
        </div>
      </section>

      ${works.length ? `
      <div class="mq" aria-hidden="true"><div class="mq-track">${mqHalf}${mqHalf}</div></div>

      ${favs.length ? `
      <section class="sec wrap" id="favorites">
        <div class="sec-h reveal"><h2>Fan <em>favorites</em></h2><p>Handpicked work. Tap any design to see it full size.</p></div>
        <div class="reel-box reveal" id="reel-box">${reels}</div>
      </section>` : ''}

      <section class="sec wrap" id="styles">
        <div class="sec-h reveal"><h2>Choose your <em>style</em></h2><p>Tap a style to see every design inside it.</p></div>
        <div class="bento">${cats.map((c, i) => { const cv = coverOf(c); const n = works.filter((w) => w.category === c).length; return `<button class="st reveal" style="--bg:url('${esc(new URL(publicUrl(cv.thumb_path), location.href).href)}');--d:${i % 3}" data-cat="${esc(c)}"><span class="st-no">${String(i + 1).padStart(2, '0')}</span><div class="st-img">${img(cv.thumb_path, c, cv)}</div><div class="st-in"><small>${plural(n, 'design', 'designs')}</small><strong>${esc(c)}</strong><span class="st-go">→</span></div></button>`; }).join('')}</div>
      </section>

      <section class="sec wrap" id="process">
        <div class="sec-h reveal"><h2>How it <em>works</em></h2><p>Simple and quick. No confusing steps.</p></div>
        <div class="steps">
          <div class="step reveal" style="--d:0"><h3>Pick a style</h3><p>Browse the work and tap ♥ on the designs you like.</p></div>
          <div class="step reveal" style="--d:1"><h3>Send me your picks</h3><p>One tap sends your favorites to me on WhatsApp.</p></div>
          <div class="step reveal" style="--d:2"><h3>Tell me your idea</h3><p>Share your brand name, text and what you want to say.</p></div>
          <div class="step reveal" style="--d:3"><h3>Get your design</h3><p>I create it and send you the final files.</p></div>
        </div>
      </section>` : `<section class="wrap empty"><h2 class="disp">Portfolio coming soon</h2><p class="muted">New work will appear here shortly.</p></section>`}

      ${p.about ? `<section id="about" class="sec wrap"><div class="about2"><div class="sec-h reveal" style="margin:0"><h2>Meet the <em>designer</em></h2></div><div class="reveal"><p>${esc(p.about).replace(/\n/g, '<br>')}</p><div class="sign">— ${esc(p.name || DEV)}</div></div></div></section>` : ''}

      <section id="contact" class="sec wrap">
        <div class="cta2 reveal">
          <h2>Let’s make your brand <em>unforgettable</em></h2>
          <p>Logo, poster, social media post or thumbnail? Message me now and let’s start.</p>
          <div class="btn-row center">${hireBtn}${mailBtn}${igUrl ? `<a class="btn ghost lg mag" href="${esc(igUrl)}" target="_blank" rel="noopener">Instagram</a>` : ''}${driveAll ? `<a class="btn ghost lg mag" href="${esc(driveAll)}" target="_blank" rel="noopener">More work on Drive ↗</a>` : ''}</div>
          ${!p.whatsapp && !p.email ? '<p class="muted" style="margin-top:1.5rem">Contact details coming soon.</p>' : ''}
        </div>
        <div class="devband reveal">
          <div>
            <p class="eyebrow">Website developer</p>
            <h2>Need a website like this?</h2>
            <p class="muted">This site was designed and developed by <strong>${DEV}</strong>. Want one for your business or brand?</p>
          </div>
          ${devLink ? `<a class="btn btn-primary lg" href="${devLink}" target="_blank" rel="noopener">Get your website</a>` : ''}
        </div>
      </section>
    </main>

    <footer class="foot">
      <div class="foot-word" aria-hidden="true">ADEEL DESIGN</div>
      <div class="wrap foot-row"><span>© ${new Date().getFullYear()} ${BRAND} · Developed by ${DEV}</span><a href="#/admin" class="admin-link">Admin</a></div>
    </footer>
    ${wa}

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

  // ---------- motion: progress bar, nav, reveal, count-up, parallax, magnets ----------
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const bar0 = $('#progress', app), nav = $('#nav', app);
  const onScroll = () => {
    const h = document.documentElement.scrollHeight - innerHeight;
    bar0.style.transform = `scaleX(${h > 0 ? Math.min(1, scrollY / h) : 0})`;
    nav.classList.toggle('solid', scrollY > 40);
  };
  addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  const countUp = (el) => {
    const n = Number(el.dataset.n) || 0;
    if (calm || n < 2) { el.textContent = n; return; }
    const t0 = performance.now(), dur = 1100;
    const step = (t) => { const k = Math.min(1, (t - t0) / dur); el.textContent = Math.round(n * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  };
  const stats0 = app.querySelectorAll('[data-n]');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      if (e.target.dataset.n) countUp(e.target);
      io.unobserve(e.target);
    }), { threshold: 0.12 });
    app.querySelectorAll('.reveal').forEach((el) => io.observe(el));
    stats0.forEach((el) => io.observe(el));
  } else {
    app.querySelectorAll('.reveal').forEach((el) => el.classList.add('in'));
    stats0.forEach(countUp);
  }

  const hero = $('#hero', app);
  if (fine && !calm) {
    const cl = [...app.querySelectorAll('.cl')];
    hero.addEventListener('pointermove', (e) => {
      const r = hero.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      hero.style.setProperty('--mx', `${(x + 0.5) * 100}%`);
      hero.style.setProperty('--my', `${(y + 0.5) * 100}%`);
      cl.forEach((c) => { const d = Number(c.dataset.depth) || 12; c.style.setProperty('--px', `${-x * d * 2}px`); c.style.setProperty('--py', `${-y * d * 2}px`); });
    });
    app.querySelectorAll('.mag').forEach((m) => {
      m.addEventListener('pointermove', (e) => { const r = m.getBoundingClientRect(); m.style.transform = `translate(${(e.clientX - r.left - r.width / 2) * 0.18}px, ${(e.clientY - r.top - r.height / 2) * 0.28}px)`; });
      m.addEventListener('pointerleave', () => { m.style.transform = ''; });
    });
    app.querySelectorAll('.st').forEach((c) => c.addEventListener('pointermove', (e) => { const r = c.getBoundingClientRect(); c.style.setProperty('--mx', `${e.clientX - r.left}px`); c.style.setProperty('--my', `${e.clientY - r.top}px`); }));
  }
  const reelBox = $('#reel-box', app);
  if (reelBox) {
    const hold = () => reelBox.classList.add('hold'), free = () => setTimeout(() => reelBox.classList.remove('hold'), 1200);
    reelBox.addEventListener('pointerdown', hold);
    ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => reelBox.addEventListener(ev, free));
  }

  if (!works.length) return;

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
  $('.bento', app).addEventListener('click', (e) => { const b = e.target.closest('.st'); if (b) openCat(b.dataset.cat); });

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
  reelBox?.addEventListener('click', (e) => {
    const b = e.target.closest('.fav');
    if (b) openLb(favs, Math.max(0, favs.findIndex((w) => w.id === b.dataset.id)));
  });
  $('#collage', app)?.addEventListener('click', (e) => {
    const b = e.target.closest('.cl');
    if (b) openLb(showcase, Math.max(0, showcase.findIndex((w) => w.id === b.dataset.id)));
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
