import test from 'node:test';
import assert from 'node:assert/strict';
import { extractLinks } from '../supabase/functions/import-recipe/index.ts';
import { matchesKeywords, rankLinks, splitKeywords, pageKey } from '../logic.js';

test('collects links on the same site only', () => {
  const html = `<script type="application/ld+json">{"itemListElement":[{"url":"https:\\/\\/www.site.com\\/recipe\\/1"}]}</script>
    <a href="/recipe/2#top">a</a><a href='https://site.com/recipe/2'>b</a><a href="https://other.com/x">c</a><a href="/tag/soup">d</a><a href="/a.jpg">e</a><a href="/">f</a><a href="mailto:x@y.z">g</a>`;
  assert.deepEqual(extractLinks(html, 'https://www.site.com/list'), ['https://www.site.com/recipe/1', 'https://www.site.com/recipe/2', 'https://site.com/recipe/2']);
});

test('keywords match whole words and plurals', () => {
  const r = { name: 'Weeknight curry', ingredients: ['2 chicken thighs', '1 cup rice', 'cherry tomatoes'] };
  assert.ok(matchesKeywords(r, splitKeywords('Chicken, tomato, cherries')));
  assert.ok(!matchesKeywords(r, ['chicken', 'beef']));
  assert.ok(matchesKeywords(r, ['chicken', 'beef'], 'any'));
  assert.ok(!matchesKeywords(r, ['ice']));
  assert.ok(matchesKeywords(r, []));
});

test('likely recipes are tried first, and repeats are recognised', () => {
  assert.equal(rankLinks(['https://s.com/news', 'https://s.com/recipes/chicken-soup'], ['chicken'])[0], 'https://s.com/recipes/chicken-soup');
  assert.equal(pageKey('https://www.s.com/a/'), pageKey('http://s.com/a#x'));
});
