import * as store from './store.js';
import * as L from './logic.js';

const LOCATIONS = ['Fridge', 'Freezer', 'Pantry'];
const $ = (s) => document.querySelector(s);
let tab = 'pantry';
let search = '';

// Builds DOM nodes; text is always inserted as text, never as HTML.
function h(tag, props = {}, ...kids) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) el[k] = v;
    else if (k in el && typeof v !== 'string') el[k] = v;
    else if (v !== false && v != null) el.setAttribute(k, v);
  }
  el.append(...kids.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return el;
}

const byName = (a, b) => a.name.localeCompare(b.name);
const num = (v) => (v === '' || v == null ? null : Number(v));

function toast(text) {
  const t = $('#toast');
  t.textContent = text;
  t.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => { t.hidden = true; }, 3500);
}

// ---------- dialogs ----------
function openForm(title, fields, onSave, extra = []) {
  const dlg = $('#dialog');
  const form = h('form', {
    onsubmit: (e) => {
      e.preventDefault();
      const values = Object.fromEntries(new FormData(e.target));
      dlg.close();
      onSave(values);
    },
  },
  h('h2', {}, title), fields,
  h('div', { class: 'actions' },
    extra,
    h('span', { class: 'spacer' }),
    h('button', { type: 'button', onclick: () => dlg.close() }, 'Cancel'),
    h('button', { class: 'primary' }, 'Save')));
  dlg.replaceChildren(form);
  dlg.showModal();
}

const field = (label, control) => h('label', {}, h('span', {}, label), control);
const input = (name, value = '', props = {}) => h('input', { name, value: value ?? '', autocomplete: 'off', ...props });
const select = (name, options, value) => h('select', { name },
  options.map(([v, label]) => h('option', { value: v, selected: v === value }, label)));
const deleteButton = (id) => (id ? h('button', {
  type: 'button', class: 'danger',
  onclick: () => { store.remove(id); $('#dialog').close(); },
}, 'Delete') : null);

function nameList() {
  const names = new Set(['product', 'item', 'shop'].flatMap((k) => store.list(k).map((i) => i.name)));
  return h('datalist', { id: 'names' }, [...names].sort().map((n) => h('option', { value: n })));
}

function rememberProduct(v) {
  if (v.barcode) store.save('product', { id: 'barcode-' + v.barcode, name: v.name, unit: v.unit });
}

const amountFields = (item) => h('div', { class: 'row' },
  field('Amount', input('qty', item.qty, { type: 'number', step: 'any', min: '0', inputmode: 'decimal' })),
  field('Unit', select('unit', L.UNITS.map((u) => [u, u || '—']), item.unit || '')));

const bestBefore = (value) => field('Best before (optional)', input('expires', value, { type: 'date' }));

// Shown when a scan matches something already on the shopping list.
function boughtForm(item, code) {
  openForm(`Bought ${item.name}`, [bestBefore(item.expires)], (v) => {
    store.save('shop', { ...item, done: true, barcode: code, expires: v.expires });
    toast(`Ticked off ${item.name}`);
  });
}

function itemForm(item = {}) {
  const last = store.list('item').find((i) => L.normName(i.name) === L.normName(item.name));
  openForm(item.id ? 'Edit item' : 'Add to inventory', [
    field('Name', input('name', item.name, { required: true, list: 'names' })), nameList(),
    amountFields(item),
    field('Where', select('location', LOCATIONS.map((l) => [l, l]), item.location || last?.location || 'Pantry')),
    bestBefore(item.expires),
  ], (v) => {
    const data = { name: v.name.trim(), qty: num(v.qty), unit: v.unit, location: v.location, expires: v.expires, barcode: item.barcode || '' };
    if (!data.name) return;
    store.save('item', item.id ? { id: item.id, ...data } : data);
    rememberProduct(data);
  }, [deleteButton(item.id)]);
}

function shopForm(item = {}) {
  openForm(item.id ? 'Edit item' : 'Add to shopping list', [
    field('Name', input('name', item.name, { required: true, list: 'names' })), nameList(),
    amountFields(item),
    bestBefore(item.expires),
    field('Note', input('note', item.note)),
  ], (v) => {
    // A date means the item is in your hand, so it counts as bought.
    const data = { name: v.name.trim(), qty: num(v.qty), unit: v.unit, note: v.note.trim(), expires: v.expires, done: item.done || Boolean(v.expires), barcode: item.barcode || '' };
    if (!data.name) return;
    store.save('shop', item.id ? { id: item.id, ...data } : data);
    rememberProduct(data);
  }, [deleteButton(item.id)]);
}

function recipeForm(recipe = {}) {
  const lines = recipe.lines?.join('\n') ?? (recipe.ingredients || []).map((i) => [i.qty == null ? '' : L.round(i.qty), i.unit, i.name].filter((x) => x !== '').join(' ')).join('\n');
  openForm(recipe.id ? 'Edit recipe' : recipe.source ? 'Check and save' : 'New recipe', [
    field('Name', input('name', recipe.name, { required: true })),
    field('Ingredients, one per line', h('textarea', { name: 'ingredients', rows: 7, placeholder: '2 cups flour\n1 lb ground beef\nsalt' }, lines)),
    field('Steps', h('textarea', { name: 'steps', rows: 6 }, recipe.steps || '')),
  ], (v) => {
    const ingredients = v.ingredients.split('\n').map(L.parseIngredient).filter((i) => i.name);
    if (!v.name.trim()) return;
    const data = { name: v.name.trim(), ingredients, steps: v.steps, source: recipe.source || '' };
    store.save('recipe', recipe.id ? { id: recipe.id, ...data } : data);
  }, [deleteButton(recipe.id)]);
}

function importForm(link = '') {
  openForm('Import from a link', [
    field('Recipe page address', input('url', link, { type: 'url', required: true, placeholder: 'https://…' })),
  ], async (v) => {
    const url = v.url.trim();
    toast('Reading the recipe…');
    try {
      const r = await store.importRecipe(url);
      $('#toast').hidden = true;
      // Don't replace a form opened while waiting.
      if ($('#dialog').open) return toast('Close this, then import the link again.');
      recipeForm({ name: r.name, lines: r.ingredients, steps: r.steps, source: url });
    } catch (e) {
      toast(e.message);
    }
  });
  $('#dialog button.primary').textContent = 'Import';
}

function findForm() {
  const dlg = $('#dialog');
  const status = h('p', { class: 'status', role: 'status' });
  const results = h('ul', {});
  const found = [];
  let stop = false;
  const go = h('button', { class: 'primary' }, 'Search');
  const saveButton = h('button', {
    type: 'button', class: 'wide primary', hidden: true,
    onclick: () => {
      const picked = found.filter((f) => f.box.checked);
      for (const { recipe, source } of picked) {
        store.save('recipe', { name: recipe.name, ingredients: recipe.ingredients.map(L.parseIngredient).filter((i) => i.name), steps: recipe.steps, source });
      }
      dlg.close();
      toast(`Saved ${picked.length} recipe(s)`);
    },
  });
  const count = () => {
    const n = found.filter((f) => f.box.checked).length;
    saveButton.hidden = !found.length;
    saveButton.disabled = !n;
    saveButton.textContent = `Save ${n} recipe(s)`;
  };

  async function search(v) {
    stop = false;
    found.length = 0;
    results.replaceChildren();
    count();
    const words = L.splitKeywords(v.words);
    const wanted = Math.min(20, Math.max(1, Number(v.count) || 5));
    const stopped = () => stop || !dlg.open || !form.isConnected;
    const start = v.url.trim();
    status.textContent = 'Reading the list page…';
    const links = L.rankLinks(await store.recipeLinks(start), words);
    const saved = new Set(store.list('recipe').map((r) => L.pageKey(r.source)));
    const queue = links.filter((l) => !saved.has(L.pageKey(l))).slice(0, 60);
    let checked = 0;
    let failed = 0;
    let lastError = '';
    const worker = async () => {
      while (queue.length && found.length < wanted && !stopped()) {
        const source = queue.shift();
        try {
          const recipe = await store.importRecipe(source);
          if (!stopped() && found.length < wanted && L.matchesKeywords(recipe, words, v.mode)) {
            const box = h('input', { type: 'checkbox', checked: true, onchange: count, 'aria-label': `Save ${recipe.name}` });
            found.push({ recipe, source, box });
            results.append(h('li', {}, box, h('span', { class: 'text' }, h('strong', {}, recipe.name), h('small', {}, `${recipe.ingredients.length} ingredients`))));
            count();
          }
        } catch (e) {
          if (e.message !== 'No recipe found on that page.') { failed++; lastError = e.message; }
        }
        checked++;
        if (!stopped()) status.textContent = `Checked ${checked} page(s), found ${found.length} of ${wanted}…`;
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    const problem = !found.length && failed ? ` ${lastError}` : '';
    status.textContent = found.length
      ? `Found ${found.length} of ${wanted} after checking ${checked} page(s).`
      : `No matching recipes on that page (checked ${checked}).${problem} Try another list page or fewer keywords.`;
  }

  const form = h('form', {
    onsubmit: async (e) => {
      e.preventDefault();
      if (go.textContent === 'Stop') { stop = true; return; }
      const values = Object.fromEntries(new FormData(e.target));
      go.textContent = 'Stop';
      go.type = 'button';
      go.onclick = () => { stop = true; status.textContent = 'Stopping…'; };
      try { await search(values); } catch (err) { status.textContent = err.message; }
      go.textContent = 'Search';
      go.onclick = null;
      go.type = 'submit';
    },
  },
  h('h2', {}, 'Find recipes on a site'),
  field('A page that lists recipes', input('url', '', { type: 'url', required: true, placeholder: 'https://… search results or category' })),
  field('Key ingredients or words (optional)', input('words', '', { placeholder: 'chicken, rice' })),
  h('div', { class: 'row' },
    field('Recipes must have', select('mode', [['all', 'All of them'], ['any', 'Any of them']], 'all')),
    field('How many (up to 20)', input('count', 5, { type: 'number', min: '1', max: '20', inputmode: 'numeric' }))),
  status, results, saveButton,
  h('div', { class: 'actions' }, h('button', { type: 'button', onclick: () => dlg.close() }, 'Close'), h('span', { class: 'spacer' }), go));
  dlg.replaceChildren(form);
  dlg.showModal();
}

function planForm(date) {
  const recipes = store.list('recipe').sort(byName);
  openForm('Plan a meal', [
    field('Day', input('date', date, { type: 'date', required: true })),
    field('Recipe', select('recipeId', [['', 'None (type below)'], ...recipes.map((r) => [r.id, r.name])], '')),
    field('Or something else', input('text', '', { placeholder: 'Leftovers, eating out…' })),
  ], (v) => {
    if (!v.recipeId && !v.text.trim()) return toast('Pick a recipe or type a meal.');
    store.save('plan', { date: v.date, recipeId: v.recipeId, text: v.text.trim(), cooked: false });
  });
}

// ---------- barcodes ----------
async function lookupBarcode(code) {
  const known = store.get('barcode-' + code);
  if (known) return { name: known.name, unit: known.unit };
  try {
    const res = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,brands`, { signal: AbortSignal.timeout(6000) });
    const body = await res.json();
    const p = body.product;
    if (p?.product_name) {
      const brand = (p.brands || '').split(',')[0].trim();
      const name = brand && !p.product_name.toLowerCase().includes(brand.toLowerCase()) ? `${brand} ${p.product_name}` : p.product_name;
      return { name, unit: '' };
    }
  } catch { /* offline or unknown: the name is typed by hand */ }
  return { name: '', unit: '' };
}

async function handleCode(code) {
  const found = await lookupBarcode(code);
  if (!found.name) toast('New barcode. Type the name once and it will be remembered.');
  if (tab === 'shop') {
    const match = store.list('shop').find((i) => !i.done && (i.barcode === code || (found.name && L.normName(i.name) === L.normName(found.name))));
    if (match) return boughtForm(match, code);
    return shopForm({ name: found.name, unit: found.unit, qty: 1, barcode: code });
  }
  itemForm({ name: found.name, unit: found.unit, qty: 1, barcode: code });
}

// Returns the barcode in an image or video frame, or null.
function decodeFrame(source, width, height) {
  const Z = window.ZXing;
  const scale = Math.min(1, 1600 / Math.max(width, height));
  const canvas = decodeFrame.canvas ??= document.createElement('canvas');
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  canvas.getContext('2d', { willReadFrequently: true }).drawImage(source, 0, 0, canvas.width, canvas.height);
  const hints = new Map([
    [Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]],
    [Z.DecodeHintType.TRY_HARDER, true],
  ]);
  const bitmap = new Z.BinaryBitmap(new Z.HybridBinarizer(new Z.HTMLCanvasElementLuminanceSource(canvas)));
  try { return new Z.MultiFormatReader().decode(bitmap, hints).getText(); } catch { return null; }
}

async function scan() {
  const dlg = $('#scanner');
  const video = $('#video');
  let stream = null;
  let finished = false;
  const finish = (code) => {
    if (finished) return;
    finished = true;
    stream?.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
    dlg.close();
    if (code) handleCode(code);
  };
  dlg.oncancel = (e) => { e.preventDefault(); finish(); };
  $('#scan-cancel').onclick = () => finish();
  $('#scan-photo').onchange = async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    const img = new Image();
    img.src = URL.createObjectURL(file);
    await img.decode().catch(() => {});
    const code = img.naturalWidth ? decodeFrame(img, img.naturalWidth, img.naturalHeight) : null;
    URL.revokeObjectURL(img.src);
    if (code) finish(code);
    else toast('No barcode found in that photo.');
  };
  $('#scan-type').onclick = () => {
    const code = $('#scan-code').value.replace(/\D/g, '');
    if (code) { $('#scan-code').value = ''; finish(code); }
  };
  $('#scan-msg').textContent = 'Point the camera at the barcode.';
  dlg.showModal();
  try {
    const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
    if (finished) return s.getTracks().forEach((t) => t.stop());
    stream = s;
    video.srcObject = s;
    await video.play();
  } catch {
    if (!finished) $('#scan-msg').textContent = 'The camera is not available. Take a photo or type the number.';
    return;
  }
  let last = '';
  const tick = () => {
    if (finished) return;
    const code = video.videoWidth ? decodeFrame(video, video.videoWidth, video.videoHeight) : null;
    // Two matching reads in a row guard against misreads.
    if (code && code === last) return finish(code);
    if (code) last = code;
    setTimeout(tick, 150);
  };
  tick();
}

// ---------- screens ----------
const row = (main, sub, onclick, ...side) => h('li', {},
  h('button', { class: 'main', onclick },
    h('span', { class: 'pic', 'aria-hidden': 'true' }, L.foodEmoji(main, tab === 'plan' || tab === 'recipes' ? '🍽️' : '🛒')),
    h('span', { class: 'text' }, h('strong', {}, main), sub ? h('small', {}, sub) : null)), side);
const empty = (picture, text) => h('div', { class: 'empty' }, h('span', { 'aria-hidden': 'true' }, picture), h('p', {}, text));

function pantryView() {
  const today = L.isoDate();
  const soon = L.addDays(today, 5);
  const items = store.list('item').filter((i) => i.name.toLowerCase().includes(search.toLowerCase())).sort(byName);
  const line = (i) => {
    const expiry = i.expires ? (i.expires < today ? `past best before ${i.expires}` : `best before ${i.expires}`) : '';
    const li = row(i.name, [L.formatAmount(i.qty, i.unit), expiry].filter(Boolean).join(' · '), () => itemForm(i),
      h('button', {
        class: 'chip', 'aria-label': `Add ${i.name} to shopping list`,
        onclick: () => { store.save('shop', { name: i.name, qty: null, unit: '', note: '', done: false, barcode: i.barcode }); toast(`${i.name} added to shopping list`); },
      }, '+ List'));
    if (i.expires && i.expires <= soon) li.className = i.expires < today ? 'expired' : 'soon';
    return li;
  };
  const groups = LOCATIONS.map((loc) => {
    const inLoc = items.filter((i) => i.location === loc);
    return inLoc.length ? [h('h2', {}, `${{ Fridge: '❄️', Freezer: '🧊', Pantry: '🥫' }[loc]} ${loc}`), h('ul', {}, inLoc.map(line))] : null;
  });
  return [
    items.length ? groups : empty(search ? '🔍' : '🧺', search ? 'Nothing matches.' : 'Nothing here yet. Scan something or tap Add.'),
  ];
}

function shopView() {
  const items = store.list('shop').sort(byName);
  const line = (i) => {
    const li = row(i.name, [L.formatAmount(i.qty, i.unit), i.expires && `best before ${i.expires}`, i.note].filter(Boolean).join(' · '), () => shopForm(i));
    li.prepend(h('input', { type: 'checkbox', checked: Boolean(i.done), 'aria-label': `Bought ${i.name}`, onchange: (e) => store.save('shop', { ...i, done: e.target.checked }) }));
    if (i.done) li.className = 'done';
    return li;
  };
  const done = items.filter((i) => i.done);
  return [
    items.length ? h('ul', {}, [...items.filter((i) => !i.done), ...done].map(line)) : empty('📝', 'Your list is empty.'),
    done.length ? h('button', { class: 'wide primary', onclick: () => putAway(done) }, `Put ${done.length} bought into inventory`) : null,
  ];
}

function putAway(done) {
  const inventory = store.list('item');
  for (const s of done) {
    const same = inventory.filter((i) => L.normName(i.name) === L.normName(s.name));
    // Top up a matching entry only when the units agree and it has no expiry date of its own.
    const target = same.find((i) => !i.expires && !s.expires && i.unit === s.unit && i.qty != null && s.qty != null);
    if (target) {
      target.qty = L.round(target.qty + s.qty);
      store.save('item', target);
    } else {
      const item = { name: s.name, qty: s.qty, unit: s.unit, location: same[0]?.location || 'Pantry', expires: s.expires || '', barcode: s.barcode || '' };
      inventory.push({ ...item, id: store.save('item', item) });
    }
    store.remove(s.id);
  }
  toast('Added to inventory. Tap an item to set where it is or when it expires.');
}

function planView() {
  const today = L.isoDate();
  const plans = store.list('plan');
  const days = Array.from({ length: 7 }, (_, n) => L.addDays(today, n));
  const dayName = (d) => new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });
  return [
    h('button', { class: 'wide primary', onclick: () => addWeek(days) }, "Add this week's missing ingredients to list"),
    days.map((d) => [
      h('h2', { class: d === today ? 'today' : '' }, d === today ? `Today · ${dayName(d)}` : dayName(d), h('button', { class: 'chip', onclick: () => planForm(d), 'aria-label': `Plan a meal for ${dayName(d)}` }, '+ Meal')),
      h('ul', {}, plans.filter((p) => p.date === d).map((p) => {
        const recipe = p.recipeId ? store.get(p.recipeId) : null;
        const li = row(recipe?.name || p.text || 'Deleted recipe', p.cooked ? 'cooked' : '', recipe ? () => showRecipe(recipe) : () => {},
          recipe && !p.cooked ? h('button', { class: 'chip', onclick: () => cook(p, recipe) }, 'Cooked') : null,
          h('button', { class: 'chip', 'aria-label': 'Remove meal', onclick: () => store.remove(p.id) }, '✕'));
        if (p.cooked) li.className = 'done';
        return li;
      })),
    ]),
  ];
}

function addWeek(days) {
  const needs = store.list('plan').filter((p) => days.includes(p.date) && !p.cooked && p.recipeId)
    .flatMap((p) => store.get(p.recipeId)?.ingredients || []);
  if (!needs.length) return toast('Plan at least one recipe this week first.');
  const missing = L.shoppingNeeds(needs, store.list('item'), store.list('shop'));
  for (const m of missing) store.save('shop', { ...m, done: false, barcode: '' });
  toast(missing.length ? `Added ${missing.length} item(s) to the shopping list` : 'You already have everything, or it is on the list');
}

function cook(plan, recipe) {
  const { changes, skipped } = L.deductions(recipe.ingredients, store.list('item'));
  for (const [id, qty] of changes) {
    if (qty <= 0) store.remove(id);
    else store.save('item', { ...store.get(id), qty });
  }
  store.save('plan', { ...plan, cooked: true });
  toast(skipped.length ? `Inventory updated. Check by hand: ${skipped.join(', ')}` : 'Inventory updated');
}

function showRecipe(r) {
  const dlg = $('#dialog');
  dlg.replaceChildren(h('div', {},
    h('h2', {}, r.name),
    h('ul', { class: 'plain' }, r.ingredients.map((i) => h('li', {}, `${L.formatAmount(i.qty, i.unit)} ${i.name}`.trim()))),
    h('p', { class: 'steps' }, r.steps || ''),
    /^https?:\/\//i.test(r.source || '') ? h('p', {}, h('a', { href: r.source, target: '_blank', rel: 'noopener' }, 'Original page')) : null,
    h('div', { class: 'actions' },
      h('button', { onclick: () => { dlg.close(); recipeForm(r); } }, 'Edit'),
      h('span', { class: 'spacer' }),
      h('button', { class: 'primary', onclick: () => dlg.close() }, 'Close'))));
  dlg.showModal();
}

function recipesView() {
  const recipes = store.list('recipe').sort(byName);
  return [
    h('button', { class: 'wide', onclick: () => importForm() }, 'Import from a link'),
    h('button', { class: 'wide', onclick: findForm }, 'Find recipes on a site'),
    recipes.length
      ? h('ul', {}, recipes.map((r) => row(r.name, `${r.ingredients.length} ingredients`, () => showRecipe(r))))
      : empty('📖', 'No recipes yet. Import one, or tap Add to type it.'),
  ];
}

function signInView() {
  return h('form', {
    class: 'signin',
    onsubmit: async (e) => {
      e.preventDefault();
      const f = new FormData(e.target);
      try { await store.signIn(f.get('email'), f.get('password')); } catch (err) { toast(err.message); }
    },
  },
  h('p', {}, 'Sign in with your household account.'),
  field('Email', input('email', '', { type: 'email', required: true, autocomplete: 'username' })),
  field('Password', input('password', '', { type: 'password', required: true, autocomplete: 'current-password' })),
  h('button', { class: 'wide primary' }, 'Sign in'));
}

function backup() {
  const a = h('a', { href: URL.createObjectURL(new Blob([store.exportData()], { type: 'application/json' })), download: `pantry-${L.isoDate()}.json` });
  a.click();
}

const TABS = {
  pantry: { title: 'Inventory', view: pantryView, add: () => itemForm(), scan: true },
  shop: { title: 'Shopping', view: shopView, add: () => shopForm(), scan: true },
  plan: { title: 'Meals', view: planView },
  recipes: { title: 'Recipes', view: recipesView, add: () => recipeForm() },
};

function render() {
  const t = TABS[tab];
  const locked = store.status.configured && !store.status.signedIn;
  $('#search').hidden = locked || tab !== 'pantry';
  // A sync must not wipe a half-typed sign-in.
  if (locked && $('.signin')) return;
  $('#title').textContent = t.title;
  $('#add').hidden = locked || !t.add;
  $('#scan').hidden = locked || !t.scan;
  $('nav').hidden = locked;
  $('#notice').textContent = store.status.saveFailed ? 'This phone could not save the last change.'
    : !store.status.configured ? 'This device only. See README to sync two phones.'
      : store.status.error ? `Not synced: ${store.status.error}` : '';
  $('#view').replaceChildren(...[locked ? signInView() : t.view()].flat(3).filter(Boolean));
  for (const b of document.querySelectorAll('nav button')) b.classList.toggle('on', b.dataset.tab === tab);
  $('#account').hidden = locked;
}

const MANUAL = 'docs/Pantry-User-Manual.pdf';

async function shareManual() {
  try {
    const blob = await (await fetch(MANUAL)).blob();
    await navigator.share({ files: [new File([blob], 'Pantry-User-Manual.pdf', { type: 'application/pdf' })] });
  } catch (e) {
    if (e.name !== 'AbortError') toast('Could not share the manual. Open it instead.');
  }
}

function help() {
  const dlg = $('#dialog');
  const tip = (title, text) => h('p', {}, h('strong', {}, title), h('br'), h('small', {}, text));
  dlg.replaceChildren(h('div', {},
    h('h2', {}, 'Help'),
    tip('Add food', 'On Inventory, tap Add, or Scan a barcode.'),
    tip('Shopping', 'Tick items as you buy them, then tap "Put bought into inventory".'),
    tip('Meals', 'Plan recipes for the week, then add the missing ingredients to your list.'),
    h('a', { class: 'filebtn primary', href: MANUAL, target: '_blank', rel: 'noopener' }, 'Open the user manual (PDF)'),
    navigator.share ? h('button', { class: 'wide', onclick: shareManual }, 'Share or save the manual') : null,
    h('button', { class: 'wide', onclick: () => dlg.close() }, 'Close')));
  dlg.showModal();
}

function account() {
  const dlg = $('#dialog');
  dlg.replaceChildren(h('div', {},
    h('h2', {}, 'Settings'),
    h('button', { class: 'wide', onclick: backup }, 'Download a backup'),
    store.status.signedIn ? h('button', {
      class: 'wide danger',
      onclick: async () => { try { await store.signOut(); dlg.close(); } catch (e) { toast(e.message); dlg.close(); } },
    }, 'Sign out') : null,
    h('p', {}, h('small', {}, 'App version 3. Product names come from Open Food Facts.')),
    h('button', { class: 'wide primary', onclick: () => dlg.close() }, 'Close')));
  dlg.showModal();
}

$('#add').onclick = () => TABS[tab].add();
$('#scan').onclick = scan;
$('#account').onclick = account;
$('#help').onclick = help;
for (const b of document.querySelectorAll('nav button')) b.onclick = () => { tab = b.dataset.tab; search = $('#search').value = ''; render(); };
$('#search').oninput = (e) => { search = e.target.value; render(); };

render();
store.init(render);
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
