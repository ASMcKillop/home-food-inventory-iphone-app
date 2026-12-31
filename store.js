// Local-first storage: every change is saved on the phone, then synced when online.
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

const read = (k, fallback) => {
  try { return JSON.parse(localStorage.getItem('pantry.' + k)) ?? fallback; } catch { return fallback; }
};

let records = read('records', {});
let dirty = read('dirty', {}); // id -> revision counter of unsent changes
let since = read('since', '1970-01-01T00:00:00Z');
let owner = read('owner', null);
let client = null;
let onChange = () => {};
let syncing = null;

export const status = { configured: Boolean(SUPABASE_URL && SUPABASE_ANON_KEY), signedIn: false, error: '', saveFailed: false };

function persist() {
  try {
    for (const [k, v] of Object.entries({ records, dirty, since, owner })) localStorage.setItem('pantry.' + k, JSON.stringify(v));
    status.saveFailed = false;
  } catch {
    status.saveFailed = true;
  }
}

export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

export function list(kind) {
  return Object.values(records).filter((r) => r.kind === kind && !r.deleted).map((r) => ({ ...r.data, id: r.id }));
}

export function get(id) {
  const r = records[id];
  return r && !r.deleted ? { ...r.data, id } : null;
}

function write(id, kind, data, deleted = false) {
  records[id] = { id, kind, data, deleted };
  dirty[id] = (dirty[id] || 0) + 1;
  persist();
  onChange();
  clearTimeout(write.timer);
  write.timer = setTimeout(sync, 400);
}

export function save(kind, item) {
  const { id = uid(), ...data } = item;
  write(id, kind, data);
  return id;
}

export function remove(id) {
  if (records[id]) write(id, records[id].kind, records[id].data, true);
}

export function exportData() {
  return JSON.stringify(Object.values(records).filter((r) => !r.deleted), null, 2);
}

async function push() {
  const sent = Object.entries(dirty);
  if (!sent.length) return;
  const rows = sent.map(([id]) => {
    const { kind, data, deleted } = records[id];
    return { id, kind, data, deleted };
  });
  const { error } = await client.from('records').upsert(rows, { onConflict: 'owner,id' });
  if (error) throw error;
  for (const [id, rev] of sent) if (dirty[id] === rev) delete dirty[id];
}

async function pull() {
  const size = 500;
  let newest = since;
  let changed = false;
  for (let from = 0; ; from += size) {
    const { data, error } = await client.from('records').select('id,kind,data,deleted,updated_at')
      .gt('updated_at', since).order('updated_at').order('id').range(from, from + size - 1);
    if (error) throw error;
    for (const { updated_at, ...r } of data) {
      if (Date.parse(updated_at) > Date.parse(newest)) newest = updated_at;
      if (dirty[r.id]) continue;
      if (JSON.stringify(records[r.id]) !== JSON.stringify(r)) changed = true;
      records[r.id] = r;
    }
    if (data.length < size) break;
  }
  // Re-read the last minute next time, in case a slow write lands with an older timestamp.
  if (newest !== since) since = new Date(Date.parse(newest) - 60000).toISOString();
  return changed;
}

export function sync() {
  if (!client || !status.signedIn) return Promise.resolve();
  syncing ??= (async () => {
    const before = status.error;
    let changed = false;
    try {
      await push();
      changed = await pull();
      status.error = '';
    } catch (e) {
      status.error = navigator.onLine === false ? 'offline' : (e.message || 'sync failed');
    }
    persist();
    syncing = null;
    if (changed || before !== status.error) onChange();
    if (!status.error && Object.keys(dirty).length) setTimeout(sync, 400);
  })();
  return syncing;
}

function setSession(session) {
  status.signedIn = Boolean(session);
  if (session && owner !== session.user.id) {
    // Changes made before the first sign-in are kept and uploaded; another account's data is not.
    if (owner) { records = {}; dirty = {}; }
    since = '1970-01-01T00:00:00Z';
    owner = session.user.id;
    persist();
  }
}

export async function init(listener) {
  onChange = listener;
  if (!status.configured || !window.supabase) return;
  client = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  const { data } = await client.auth.getSession();
  setSession(data.session);
  onChange();
  await sync();
  setInterval(() => { if (!document.hidden) sync(); }, 10000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) sync(); });
  window.addEventListener('online', sync);
}

export async function signIn(email, password) {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  setSession(data.session);
  onChange();
  await sync();
}

export const importRecipe = (url) => helper({ url });

export async function recipeLinks(url) {
  const data = await helper({ url, links: true }).catch((e) => {
    // An older helper treats the list page as a single recipe.
    if (e.message === 'No recipe found on that page.') return {};
    throw e;
  });
  if (!data.links) throw new Error('Update the Import-Recipe function in Supabase to search a site.');
  return data.links;
}

async function helper(body) {
  if (!client || !status.signedIn) throw new Error('Sign in first to import from a link.');
  const { data, error } = await client.functions.invoke('Import-Recipe', { body });
  if (!error) return data;
  const reply = await error.context?.json?.().catch(() => null);
  if (error.context?.status === 404) throw new Error('Link import is not set up in Supabase yet.');
  throw new Error(reply?.error || 'Could not reach the import helper. Check your connection.');
}

export async function signOut() {
  await sync();
  if (Object.keys(dirty).length) throw new Error('Some changes have not synced yet. Connect to the internet first.');
  await client.auth.signOut({ scope: 'local' });
  records = {}; owner = null; since = '1970-01-01T00:00:00Z';
  status.signedIn = false;
  persist();
  onChange();
}
