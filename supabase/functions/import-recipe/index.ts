// Reads a recipe from a web page. Runs as a Supabase Edge Function named "import-recipe".
// Most recipe sites embed their recipe as schema.org JSON-LD, which is what this reads.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', frac12: '½', frac14: '¼', frac34: '¾', deg: '°', ndash: '-', mdash: '-', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

function clean(value) {
  const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (all, e) => {
    if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? all;
    const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return n <= 0x10ffff ? String.fromCodePoint(n) : all;
  });
  return decode(decode(String(value ?? '')).replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

const isType = (node, type) => [node?.['@type']].flat().includes(type);

function findRecipe(node, depth = 0) {
  if (!node || typeof node !== 'object' || depth > 8) return null;
  if (isType(node, 'Recipe')) return node;
  for (const child of Object.values(node)) {
    const found = findRecipe(child, depth + 1);
    if (found) return found;
  }
  return null;
}

// Instructions come as a string, a list of strings, steps, or sections of steps.
function steps(value) {
  if (!value) return [];
  if (typeof value === 'string') return value.split(/\n|<\/p>|<\/li>|<br\s*\/?>/i).map(clean).filter(Boolean);
  if (Array.isArray(value)) return value.flatMap(steps);
  if (value.itemListElement) return [...(value.name ? [clean(value.name) + ':'] : []), ...steps(value.itemListElement)];
  return steps(value.text ?? value.name);
}

export function extractRecipe(html) {
  for (const [, json] of html.matchAll(/<script[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try {
      // Some sites leave raw line breaks inside strings, which JSON does not allow.
      data = JSON.parse(json.replace(/[\u0000-\u001f]+/g, ' '));
    } catch {
      continue;
    }
    const r = findRecipe(data);
    if (!r) continue;
    const ingredients = [r.recipeIngredient ?? r.ingredients ?? []].flat().map(clean).filter(Boolean);
    if (!ingredients.length) continue;
    return { name: clean(r.name), ingredients, steps: steps(r.recipeInstructions).join('\n') };
  }
  return null;
}

// Links on a list page (search results, a category) that might lead to recipes.
export function extractLinks(html, base) {
  const site = (u) => u.hostname.replace(/^www\./, '');
  const home = new URL(base);
  const found = new Set();
  const add = (href) => {
    let url;
    try { url = new URL(clean(href), home); } catch { return; }
    url.hash = '';
    if (!['http:', 'https:'].includes(url.protocol) || site(url) !== site(home)) return;
    if (url.pathname === '/' || url.pathname === home.pathname) return;
    if (/\.(jpe?g|png|gif|webp|svg|pdf|css|js|xml|zip)$/i.test(url.pathname)) return;
    if (/\/(tag|tags|author|about|contact|privacy|terms|login|signin|register|account|cart|shop|search|feed|wp-admin|wp-json)(\/|$)/i.test(url.pathname)) return;
    found.add(url.href);
  };
  // Some list pages name their recipes in structured data; those go first.
  for (const [, json] of html.matchAll(/<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    for (const [, href] of json.matchAll(/"(?:url|@id)"\s*:\s*("(?:[^"\\]|\\.)*")/g)) {
      try { add(JSON.parse(href)); } catch { /* skip */ }
    }
  }
  for (const [, quoted, single] of html.matchAll(/<a\s[^>]*?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) add(quoted ?? single);
  return [...found].slice(0, 300);
}

// Only ordinary public web addresses: no IP addresses or internal names.
export function isPublicUrl(text) {
  let url;
  try { url = new URL(text); } catch { return false; }
  const host = url.hostname.replace(/\.$/, '');
  return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.port &&
    host.includes('.') && !host.includes(':') && !/^[\d.]+$/.test(host) &&
    !/(^|\.)(localhost|local|internal|arpa)$/i.test(host);
}

async function fetchPage(start) {
  let url = start;
  const signal = AbortSignal.timeout(12000);
  for (let hop = 0; hop < 6; hop++) {
    if (!isPublicUrl(url)) throw new Error('That is not a web page address.');
    const res = await fetch(url, { redirect: 'manual', signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; RecipeImport/1.0)', accept: 'text/html' } });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      url = new URL(res.headers.get('location'), url).href;
      continue;
    }
    if (!res.ok || !res.body) throw new Error(`The site did not allow the page to be read (${res.status}).`);
    const decoder = new TextDecoder();
    let html = '';
    for await (const chunk of res.body) {
      html += decoder.decode(chunk, { stream: true });
      if (html.length > 4_000_000) break;
    }
    return { html, url };
  }
  throw new Error('The link redirected too many times.');
}

async function handle(req) {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, OPTIONS',
    'access-control-allow-headers': req.headers.get('access-control-request-headers') ?? 'authorization, apikey, content-type',
  };
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  const reply = (body, status = 200) => Response.json(body, { status, headers: cors });

  // Only your signed-in household may use this.
  const who = await fetch(`${Deno.env.get('SUPABASE_URL')}/auth/v1/user`, {
    headers: { authorization: req.headers.get('authorization') ?? '', apikey: req.headers.get('apikey') ?? '' },
  });
  if (!who.ok) return reply({ error: 'Please sign in again.' }, 401);

  try {
    const { url, links } = await req.json();
    const page = await fetchPage(String(url));
    if (links) return reply({ links: extractLinks(page.html, page.url) });
    const recipe = extractRecipe(page.html);
    return recipe ? reply(recipe) : reply({ error: 'No recipe found on that page.' }, 422);
  } catch (e) {
    return reply({ error: e.message || 'Could not read that page.' }, 422);
  }
}

if (typeof Deno !== 'undefined') Deno.serve(handle);
