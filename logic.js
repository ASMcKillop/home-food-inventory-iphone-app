// Pure functions: no DOM, no storage.
export const UNITS = ['', 'g', 'kg', 'ml', 'L', 'oz', 'lb', 'tsp', 'tbsp', 'cup', 'can', 'bag', 'box', 'bottle', 'jar', 'pack', 'loaf', 'bunch', 'dozen'];

const UNIT_ALIASES = {
  gram: 'g', grams: 'g', kilo: 'kg', kilos: 'kg', l: 'L', litre: 'L', litres: 'L', liter: 'L', liters: 'L',
  lbs: 'lb', pound: 'lb', pounds: 'lb', ounce: 'oz', ounces: 'oz', teaspoon: 'tsp', teaspoons: 'tsp',
  tablespoon: 'tbsp', tablespoons: 'tbsp', cups: 'cup', cans: 'can', bags: 'bag', boxes: 'box',
  bottles: 'bottle', jars: 'jar', packs: 'pack', loaves: 'loaf', bunches: 'bunch',
};

export function normUnit(u) {
  const s = String(u || '').trim().replace(/\.$/, '');
  if (UNITS.includes(s)) return s;
  const l = s.toLowerCase();
  return UNIT_ALIASES[l] ?? (UNITS.includes(l) ? l : '');
}

// Matching key: case, spacing and simple plurals are ignored.
export function normName(n) {
  return String(n || '').toLowerCase().trim().replace(/\s+/g, ' ')
    .replace(/(tomato|potato)es$/, '$1').replace(/ies$/, 'y').replace(/([^s])s$/, '$1');
}

const FRACTIONS = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };

function parseQty(s) {
  if (FRACTIONS[s]) return FRACTIONS[s];
  let m = s.match(/^(\d+)([½¼¾⅓⅔])$/);
  if (m) return Number(m[1]) + FRACTIONS[m[2]];
  m = s.match(/^(\d+)\/(\d+)$/);
  if (m) return Number(m[2]) ? m[1] / m[2] : null;
  return /^\d*\.?\d+$/.test(s) ? Number(s) : null;
}

// "2 cups flour" -> {qty: 2, unit: 'cup', name: 'flour'}; "salt" -> {qty: null, unit: '', name: 'salt'}
export function parseIngredient(line) {
  const words = String(line).trim().replace(/^[-*•]\s*/, '').replace(/^\d+\s*(?:-|–|to)\s*(\d+)(?=\s+[a-zA-Z])/, '$1').replace(/^(\d*\.?\d+)([a-zA-Z]+)\b/, '$1 $2').split(/\s+/);
  let qty = null;
  let unit = '';
  if (words.length > 1 && parseQty(words[0]) !== null) {
    qty = parseQty(words.shift());
    if (words.length > 1 && /^(\d+\/\d+|[½¼¾⅓⅔])$/.test(words[0])) qty += parseQty(words.shift());
    if (words.length > 1 && normUnit(words[0])) unit = normUnit(words.shift());
    if (words.length > 1 && words[0].toLowerCase() === 'of') words.shift();
  }
  return { qty, unit, name: words.join(' ') };
}

export const round = (n) => Math.round(n * 100) / 100;

export function formatAmount(qty, unit) {
  if (qty === null || qty === undefined || qty === '') return unit || '';
  return unit ? `${round(qty)} ${unit}` : String(round(qty));
}

// A small picture for a food, guessed from its name. First match wins, so specific words come first.
const PICTURES = [
  ['pancake|waffle', '🥞'], ['pizza', '🍕'], ['burger', '🍔'], ['taco|burrito', '🌮'], ['soup|stew|chili|broth|stock', '🍲'], ['salad|lettuce|spinach|kale|greens', '🥗'],
  ['pasta|spaghetti|macaroni|noodle|lasagn', '🍝'], ['ice cream', '🍨'], ['peanut|almond|cashew|walnut|nut', '🥜'], ['egg', '🥚'], ['butter', '🧈'], ['cheese', '🧀'], ['milk|cream|yogh?urt', '🥛'],
  ['chicken|turkey', '🍗'], ['bacon', '🥓'], ['beef|steak|pork|ham|sausage', '🥩'], ['fish|salmon|tuna', '🐟'], ['shrimp|prawn', '🍤'],
  ['bread|bagel|loaf|bun', '🍞'], ['flour|oat|cereal|granola', '🌾'], ['rice', '🍚'], ['apple', '🍎'], ['banana', '🍌'], ['lemon|lime', '🍋'], ['orange', '🍊'], ['berry|berries', '🍓'], ['grape', '🍇'],
  ['tomato', '🍅'], ['potato', '🥔'], ['carrot', '🥕'], ['onion', '🧅'], ['garlic', '🧄'], ['pepper', '🫑'], ['corn', '🌽'], ['broccoli', '🥦'], ['mushroom', '🍄'], ['avocado', '🥑'], ['cucumber|pickle', '🥒'], ['bean|lentil', '🫘'],
  ['coffee', '☕'], ['tea', '🍵'], ['juice', '🧃'], ['wine', '🍷'], ['beer', '🍺'], ['water|soda|pop', '🥤'], ['salt|spice|seasoning', '🧂'], ['oil|vinegar|sauce', '🫙'], ['sugar|honey|syrup|jam', '🍯'],
  ['chocolate|candy', '🍫'], ['cookie|biscuit|cracker', '🍪'], ['cake|muffin', '🧁'],
].map(([words, picture]) => [new RegExp(`\\b(${words})(es|s)?\\b`, 'i'), picture]);

export const foodEmoji = (name, fallback = '🛒') => PICTURES.find(([re]) => re.test(name || ''))?.[1] ?? fallback;

export const splitKeywords = (text) => String(text || '').split(',').map((w) => w.trim()).filter(Boolean);

const wordPattern = (w) => {
  const stem = normName(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[^a-z])${stem.replace(/y$/, '(y|ie)')}(es|s)?($|[^a-z])`, 'i');
};

// Keywords are looked for in the recipe's name and ingredients.
export function matchesKeywords(recipe, words, mode = 'all') {
  if (!words.length) return true;
  const text = [recipe.name, ...recipe.ingredients].join(' \n ');
  return words[mode === 'any' ? 'some' : 'every']((w) => wordPattern(w).test(text));
}

// Links most likely to be matching recipes are tried first.
export function rankLinks(links, words) {
  const score = (link) => {
    const path = decodeURI(new URL(link).pathname).toLowerCase().replace(/[-_/]+/g, ' ');
    return words.filter((w) => wordPattern(w).test(path)).length * 4 + (/recipe/.test(path) ? 2 : 0) + (path.trim().split(' ').length >= 3 ? 1 : 0);
  };
  return links.map((link, i) => [score(link), i, link]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((x) => x[2]);
}

// The same page written slightly differently counts as one.
export const pageKey = (url) => String(url || '').split('#')[0].replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

export function isoDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  return isoDate(new Date(y, m - 1, d + n));
}

const BASE = { g: ['g', 1], kg: ['g', 1000], oz: ['g', 28.3495], lb: ['g', 453.592], ml: ['ml', 1], L: ['ml', 1000], tsp: ['ml', 4.92892], tbsp: ['ml', 14.7868], cup: ['ml', 236.588], dozen: ['', 12] };
export const toBase = (qty, unit) => {
  const [base, f] = BASE[unit] ?? [unit, 1];
  return { base, qty: qty * f, factor: f };
};

const hasQty = (x) => x.qty !== null && x.qty !== undefined && x.qty !== '';

// What must be bought so the planned recipes can be cooked.
// needs = recipe ingredients; have = inventory items; listed = items already on the shopping list.
export function shoppingNeeds(needs, have, listed, today = isoDate()) {
  const wanted = new Map();
  for (const n of needs) {
    const name = normName(n.name);
    if (!name) continue;
    const b = hasQty(n) ? toBase(Number(n.qty), n.unit) : null;
    const key = `${name}|${b ? b.base : '?'}`;
    const cur = wanted.get(key) ?? { name: n.name.trim(), key: name, unit: n.unit, base: b?.base, qty: b ? 0 : null };
    if (b) cur.qty += b.qty;
    wanted.set(key, cur);
  }
  const stock = [...have.filter((i) => !i.expires || i.expires >= today), ...listed]
    .filter((i) => !hasQty(i) || Number(i.qty) > 0);
  const out = [];
  for (const w of wanted.values()) {
    const same = stock.filter((i) => normName(i.name) === w.key);
    if (w.qty === null) {
      // No amount in the recipe: any amount on hand is enough.
      if (!same.length && ![...wanted.values()].some((o) => o !== w && o.key === w.key)) {
        out.push({ name: w.name, qty: null, unit: '', note: '' });
      }
      continue;
    }
    let remaining = w.qty;
    const other = [];
    for (const i of same) {
      const b = hasQty(i) ? toBase(Number(i.qty), i.unit) : null;
      if (b && b.base === w.base) remaining -= b.qty;
      else other.push(formatAmount(i.qty, i.unit) || 'some');
    }
    if (remaining > 0.001) {
      const factor = toBase(1, w.unit).factor;
      out.push({ name: w.name, qty: round(remaining / factor), unit: w.unit, note: other.length ? `check: at home or listed: ${other.join(', ')}` : '' });
    }
  }
  return out;
}

// Inventory changes after cooking. Uses the soonest-expiring stock first.
// Amounts that can't be compared (cups vs. bags) are left alone and reported.
export function deductions(ingredients, inventory) {
  const changes = new Map();
  const skipped = [];
  const items = inventory.map((i) => ({ ...i })).sort((a, b) => (a.expires || '9999').localeCompare(b.expires || '9999'));
  for (const ing of ingredients) {
    const same = items.filter((i) => normName(i.name) === normName(ing.name));
    if (!same.length || !hasQty(ing)) continue;
    const need = toBase(Number(ing.qty), ing.unit);
    let remaining = need.qty;
    let matched = false;
    for (const i of same) {
      if (!hasQty(i)) continue;
      const have = toBase(Number(i.qty), i.unit);
      if (have.base !== need.base) continue;
      matched = true;
      const used = Math.min(have.qty, remaining);
      if (used <= 0) continue;
      remaining -= used;
      i.qty = round((have.qty - used) / have.factor);
      changes.set(i.id, i.qty);
    }
    if (!matched) skipped.push(ing.name);
  }
  return { changes, skipped };
}
