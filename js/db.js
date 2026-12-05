// Data layer: Supabase client, auth, profile, works and image upload.
// Only the public publishable key is used. Row Level Security + login protect everything.
import { CONFIG } from './config.js';

const SUPABASE_ESM = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.45.4/+esm';
const BUCKET = 'portfolio';

export const CATEGORIES = ['Logo / Branding', 'Social Media', 'Poster / Print', 'Thumbnail / Video'];
export const STORAGE_LIMIT = 1024 * 1024 * 1024; // free plan: 1 GB of files

let sb = null;

function friendly(err) {
  const msg = err?.message || String(err);
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return new Error('Internet nahi chal raha. Check karke dobara try karo.');
  if (/Invalid login credentials/i.test(msg)) return new Error('Email ya password galat hai.');
  if (/Failed to fetch|NetworkError|Load failed/i.test(msg)) return new Error('Server tak nahi pahunch saka. Internet check karo.');
  if (err?.code === '42P01' || /does not exist|schema cache/i.test(msg)) return new Error('Database tables nahi mile. supabase/portfolio.sql Supabase SQL Editor mein run karo.');
  if (/row-level security|violates row/i.test(msg)) return new Error('Is account ko edit ki ijazat nahi hai.');
  return new Error(msg);
}

// Never wait forever on a slow or blocked network: fail with a clear message instead.
function withTimeout(promise, ms, message) {
  let t;
  const timer = new Promise((_, reject) => { t = setTimeout(() => reject(new Error(message)), ms); });
  return Promise.race([Promise.resolve(promise), timer]).finally(() => clearTimeout(t));
}

async function q(promise) {
  try {
    const { data, error } = await withTimeout(promise, 20000, 'Server se jawab nahi aa raha (Supabase tak net nahi pahunch raha). Net badal kar ya thori der baad dobara try karo.');
    if (error) throw error;
    return data;
  } catch (e) {
    throw friendly(e);
  }
}

export async function initClient() {
  if (sb) return sb;
  try {
    const { createClient } = await withTimeout(import(SUPABASE_ESM), 20000, 'x');
    sb = createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true },
    });
  } catch (e) {
    throw new Error('Website ki library (cdn.jsdelivr.net) load nahi hui. Aap ke net par woh site shayad block ya slow hai. Net badal kar dobara try karo.');
  }
  return sb;
}

// ---------- auth ----------------------------------------------------------
export async function getUser() {
  const { data } = await sb.auth.getSession();
  return data.session?.user || null;
}
export const login = (email, password) => q(sb.auth.signInWithPassword({ email, password }));
export const logout = () => sb.auth.signOut();

// ---------- public reads ---------------------------------------------------
export const getProfile = () => q(sb.from('site_profile').select('*').eq('id', 1).maybeSingle());
export const getWorks = () => q(sb.from('works').select('*').order('featured', { ascending: false }).order('created_at', { ascending: false }));

export function publicUrl(path) {
  return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}

// ---------- owner writes ----------------------------------------------------
export async function saveProfile(values) {
  const existing = await getProfile();
  const row = { ...values, updated_at: new Date().toISOString() };
  if (existing) return q(sb.from('site_profile').update(row).eq('id', 1).select().single());
  return q(sb.from('site_profile').insert({ id: 1, ...row }).select().single()); // first login becomes the owner
}

export const updateWork = (id, values) => q(sb.from('works').update(values).eq('id', id).select().single());

export async function deleteWork(work) {
  await q(sb.storage.from(BUCKET).remove([work.image_path, work.thumb_path]));
  await q(sb.from('works').delete().eq('id', work.id));
}

// ---------- image upload (compress in the browser first) ---------------------
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`"${file.name}" image nahi khul saki. JPG, PNG ya WebP file chuno.`)); };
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

export async function uploadWork(file, { title, category, description, featured }) {
  if (!/^image\//.test(file.type)) throw new Error(`"${file.name}" image file nahi hai.`);
  const { img, url } = await loadImage(file);
  try {
    const full = await resize(img, 1800, 0.85);
    const thumb = await resize(img, 640, 0.8);
    const id = crypto.randomUUID();
    const imagePath = `works/${id}.${full.ext}`;
    const thumbPath = `works/${id}-thumb.${thumb.ext}`;
    const opts = { contentType: full.blob.type, cacheControl: '31536000', upsert: false };
    await q(sb.storage.from(BUCKET).upload(imagePath, full.blob, opts));
    try {
      await q(sb.storage.from(BUCKET).upload(thumbPath, thumb.blob, { ...opts, contentType: thumb.blob.type }));
      return await q(
        sb.from('works').insert({
          id, title, category, description: description || null, featured: !!featured,
          image_path: imagePath, thumb_path: thumbPath, width: full.width, height: full.height,
          size_bytes: full.blob.size + thumb.blob.size,
        }).select().single()
      );
    } catch (e) {
      await sb.storage.from(BUCKET).remove([imagePath, thumbPath]); // do not leave orphan files behind
      throw e;
    }
  } finally {
    URL.revokeObjectURL(url);
  }
}
