// Data layer on GitHub only (no database, no third-party server):
//  - public visitors read  data/site.json  and  images/*  from this same website
//  - the owner (Admin page) saves them through the GitHub API with a personal access token.
import { CONFIG } from './config.js';

const { GH_OWNER: OWNER, GH_REPO: REPO, GH_BRANCH: BRANCH } = CONFIG;
const API = 'https://api.github.com';
const DATA_PATH = 'data/site.json';
const TOKEN_KEY = 'pf_gh_token';

export const CATEGORIES = ['Logo / Branding', 'Social Media', 'Poster / Print', 'Thumbnail / Video'];
export const STORAGE_LIMIT = 1024 * 1024 * 1024; // GitHub recommends keeping a repo under ~1 GB

let adminMode = false;
let cache = null;

// ---------- helpers ---------------------------------------------------------
function withTimeout(promise, ms, message) {
  let t;
  const timer = new Promise((_, reject) => { t = setTimeout(() => reject(new Error(message)), ms); });
  return Promise.race([Promise.resolve(promise), timer]).finally(() => clearTimeout(t));
}

const getToken = () => { try { return localStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } };
const setToken = (v) => { try { v ? localStorage.setItem(TOKEN_KEY, v) : localStorage.removeItem(TOKEN_KEY); } catch { /* private mode */ } };

async function gh(path, { method = 'GET', body, ms = 30000 } = {}) {
  const token = getToken();
  if (!token) throw new Error('Please log in with your token first.');
  let res;
  try {
    res = await withTimeout(
      fetch(`${API}${path}`, {
        method,
        cache: 'no-store', // never reuse an old answer: a stale file version causes "does not match" errors
        headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      }),
      ms,
      'GitHub is not responding. Check your internet and try again.'
    );
  } catch (e) {
    if (/not responding/.test(e.message)) throw e;
    throw new Error('Could not reach GitHub. Check your internet connection.');
  }
  if (res.status === 401) { setToken(''); throw new Error('Your token is wrong or has expired. Please log in again.'); }
  if (res.status === 403 || res.status === 404) {
    const j = await res.json().catch(() => ({}));
    const denied = /not accessible by personal access token/i.test(j.message || '');
    const err = new Error(
      denied
        ? 'This token is not allowed to save changes. In GitHub, open Settings → Personal access tokens, open your token, set Contents to "Read and write" and press Update.'
        : res.status === 404
          ? 'Repository or file not found, or the token has no access to this repository.'
          : (j.message || 'GitHub refused the request (permission or rate limit).')
    );
    err.status = res.status;
    throw err;
  }
  if (!res.ok) {
    const j = await res.json().catch(() => ({}));
    const err = new Error(j.message || `GitHub error ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.status === 204 ? null : res.json();
}

const utf8ToB64 = (s) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const b64ToUtf8 = (b64) => {
  const bin = atob(b64.replace(/\n/g, ''));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
};
const blobToB64 = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1]);
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.readAsDataURL(blob);
  });

const normalize = (d) => ({ profile: d?.profile || {}, works: Array.isArray(d?.works) ? d.works : [] });

// ---------- client / auth ---------------------------------------------------
export async function initClient() { /* nothing to load: no third-party library needed */ }

export async function getUser() { return getToken() ? { id: 'owner' } : null; }

export async function login(token) {
  token = token.trim();
  if (!token) throw new Error('Please paste your token.');
  setToken(token);
  try {
    const repo = await gh(`/repos/${OWNER}/${REPO}`);
    if (!repo.permissions?.push) throw new Error('This token needs Contents: Read and write permission on this repository.');
  } catch (e) {
    setToken('');
    throw e;
  }
}
export async function logout() { setToken(''); adminMode = false; cache = null; known = null; }

// ---------- reads ------------------------------------------------------------
export async function getSite(fresh = false) {
  if (fresh) {
    adminMode = true;
    const k = known && Date.now() - knownAt < 20000 ? known : await readSite(true); // just saved: our own copy is newer than GitHub's lagging reads
    cache = { ...k.data, sha: k.sha };
    return cache;
  }
  adminMode = false;
  try {
    const res = await withTimeout(fetch(`${DATA_PATH}?t=${Math.floor(Date.now() / 60000)}`, { cache: 'no-cache' }), 20000, 'Could not load the website data. Check your internet and try again.');
    if (!res.ok) throw new Error('Website data not found.');
    return normalize(await res.json());
  } catch (e) {
    throw e.message ? e : new Error('Could not load the website data.');
  }
}
export const getProfile = async (fresh) => (await getSite(fresh)).profile;
export const getWorks = async (fresh) => (await getSite(fresh)).works;

// Public site: relative file on this website. Admin: straight from the repo (updates faster than Pages).
export function publicUrl(path) {
  return adminMode ? `https://raw.githubusercontent.com/${OWNER}/${REPO}/${BRANCH}/${path}` : path;
}

// ---------- writes (serialised so two saves never collide) -------------------
let chain = Promise.resolve();
const serial = (fn) => { const run = chain.then(fn, fn); chain = run.catch(() => {}); return run; };

// Last known copy of data/site.json (from our own last save). GitHub's read replicas can lag a few seconds
// behind a save, so right after saving we trust our own copy instead of re-reading an old one.
let known = null;
let knownAt = 0;

async function readSite(pinned) {
  let ref = BRANCH;
  if (pinned) { // ask for the newest commit first, then read the file exactly at that commit
    const r = await gh(`/repos/${OWNER}/${REPO}/git/ref/heads/${BRANCH}?_=${Date.now()}`);
    ref = r.object.sha;
  }
  const f = await gh(`/repos/${OWNER}/${REPO}/contents/${DATA_PATH}?ref=${encodeURIComponent(ref)}&_=${Date.now()}`);
  known = { sha: f.sha, data: normalize(JSON.parse(b64ToUtf8(f.content))) };
  knownAt = 0;
  return known;
}

async function updateSite(mutator, message, attempt = 0) {
  const cur = known && attempt === 0 ? known : await readSite(attempt > 0);
  const data = JSON.parse(JSON.stringify(cur.data));
  const next = mutator(data) || data;
  try {
    const r = await gh(`/repos/${OWNER}/${REPO}/contents/${DATA_PATH}`, {
      method: 'PUT',
      body: { message, branch: BRANCH, sha: cur.sha, content: utf8ToB64(JSON.stringify(next, null, 2) + '\n') },
    });
    known = { sha: r.content.sha, data: next };
    knownAt = Date.now();
    cache = { ...next, sha: r.content.sha };
    return next;
  } catch (e) {
    known = null;
    if (e.status === 409 || e.status === 422) {
      if (attempt < 7) {
        await new Promise((r) => setTimeout(r, Math.min(4000, 700 * (attempt + 1)) + Math.random() * 500));
        return updateSite(mutator, message, attempt + 1);
      }
      throw new Error('Two saves happened at the same time (for example from another tab or device). Please wait a few seconds and try again.');
    }
    throw e;
  }
}

// the profile photo is changed only by its own buttons, so a normal "Save" never drops it
export const saveProfile = (values) =>
  serial(async () => (await updateSite((d) => { d.profile = { ...values, ...(d.profile.photo ? { photo: d.profile.photo } : {}) }; }, 'Update profile')).profile);

export const updateWork = (id, values) =>
  serial(async () => {
    let out;
    await updateSite((d) => {
      const w = d.works.find((x) => x.id === id);
      if (!w) throw new Error('Design not found.');
      Object.assign(w, values);
      if (values.cover === true) d.works.forEach((x) => { if (x.id !== w.id && x.category === w.category) x.cover = false; }); // one main design per category
      out = { ...w };
    }, 'Edit design');
    return out;
  });

async function putFile(path, blob) {
  return gh(`/repos/${OWNER}/${REPO}/contents/${path}`, {
    method: 'PUT',
    ms: 120000,
    body: { message: `Add ${path}`, branch: BRANCH, content: await blobToB64(blob) },
  });
}

async function removeFile(path) {
  try {
    const f = await gh(`/repos/${OWNER}/${REPO}/contents/${path}?ref=${encodeURIComponent(BRANCH)}`);
    await gh(`/repos/${OWNER}/${REPO}/contents/${path}`, { method: 'DELETE', body: { message: `Remove ${path}`, branch: BRANCH, sha: f.sha } });
  } catch (e) {
    if (e.status !== 404) throw e; // already gone is fine
  }
}

export const deleteWork = (work) =>
  serial(async () => {
    await updateSite((d) => { d.works = d.works.filter((x) => x.id !== work.id); }, `Delete ${work.title}`);
    await removeFile(work.image_path); // list is updated first, so the site never points to a missing file
    await removeFile(work.thumb_path);
  });

// ---------- image upload (compress in the browser first) ---------------------
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`"${file.name}" could not be opened. Please choose a JPG, PNG or WebP image.`)); };
    img.src = url;
  });
}

function toBlob(canvas, quality) {
  return new Promise((resolve) => {
    canvas.toBlob((b) => (b && b.type === 'image/webp' ? resolve({ blob: b, ext: 'webp' }) : canvas.toBlob((j) => resolve({ blob: j, ext: 'jpg' }), 'image/jpeg', quality)), 'image/webp', quality);
  });
}

async function resize(img, maxSide, quality) {
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale));
  const h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  canvas.getContext('2d').drawImage(img, 0, 0, w, h);
  return { ...(await toBlob(canvas, quality)), width: w, height: h };
}

export async function uploadWork(file, { title, category, description, featured, cover }) {
  if (!/^image\//.test(file.type)) throw new Error(`"${file.name}" is not an image file.`);
  const { img, url } = await loadImage(file);
  try {
    const full = await resize(img, 1800, 0.85);
    const thumb = await resize(img, 640, 0.8);
    const id = crypto.randomUUID();
    const work = {
      id, title, category, description: description || null, featured: !!featured, cover: !!cover,
      image_path: `images/${id}.${full.ext}`, thumb_path: `images/${id}-thumb.${thumb.ext}`,
      width: full.width, height: full.height, size_bytes: full.blob.size + thumb.blob.size,
      created_at: new Date().toISOString(),
    };
    return await serial(async () => {
      await putFile(work.image_path, full.blob);
      try {
        await putFile(work.thumb_path, thumb.blob);
        await updateSite((d) => {
          if (work.cover) d.works.forEach((x) => { if (x.category === work.category) x.cover = false; });
          d.works.unshift(work);
        }, `Add ${title}`);
      } catch (e) {
        await removeFile(work.image_path).catch(() => {});
        await removeFile(work.thumb_path).catch(() => {});
        throw e;
      }
      return work;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// ---------- profile photo (shown big at the top of the website) --------------
export async function setProfilePhoto(file) {
  if (!/^image\//.test(file.type)) throw new Error(`"${file.name}" is not an image file.`);
  const { img, url } = await loadImage(file);
  try {
    const pic = await resize(img, 1100, 0.86);
    const path = `images/profile-${Date.now()}.${pic.ext}`;
    return await serial(async () => {
      await putFile(path, pic.blob);
      let old = '';
      try {
        await updateSite((d) => { old = d.profile.photo || ''; d.profile = { ...d.profile, photo: path }; }, 'Update profile photo');
      } catch (e) {
        await removeFile(path).catch(() => {});
        throw e;
      }
      if (old && old !== path) await removeFile(old).catch(() => {});
      return path;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export const removeProfilePhoto = () =>
  serial(async () => {
    let old = '';
    await updateSite((d) => { old = d.profile.photo || ''; const { photo, ...rest } = d.profile; d.profile = rest; }, 'Remove profile photo');
    if (old) await removeFile(old).catch(() => {});
  });
