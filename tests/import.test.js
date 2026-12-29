import test from 'node:test';
import assert from 'node:assert/strict';
import { extractRecipe, isPublicUrl } from '../supabase/functions/import-recipe/index.ts';
import { parseIngredient } from '../logic.js';

const page = (data) => `<html><script type="application/ld+json">${JSON.stringify(data)}</script></html>`;

test('reads a recipe nested in a graph, with sections and entities', () => {
  const r = extractRecipe(page({ '@graph': [{ '@type': 'WebPage' }, { '@type': ['Recipe'], name: 'Mac &amp; Cheese', recipeIngredient: ['2 cups <b>macaroni</b>', '&frac12; cup milk'],
    recipeInstructions: [{ '@type': 'HowToSection', name: 'Sauce', itemListElement: [{ '@type': 'HowToStep', text: 'Melt.' }] }] }] }));
  assert.deepEqual(r, { name: 'Mac & Cheese', ingredients: ['2 cups macaroni', '½ cup milk'], steps: 'Sauce:\nMelt.' });
});

test('returns null when there is no recipe', () => {
  assert.equal(extractRecipe('<html></html>'), null);
  assert.equal(extractRecipe(page({ '@type': 'Article' })), null);
});

test('refuses internal addresses', () => {
  assert.ok(isPublicUrl('https://www.example.com/soup'));
  for (const u of ['http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://[::1]/', 'http://db.internal/', 'file:///etc/passwd', 'https://example.com:8080/']) assert.equal(isPublicUrl(u), false, u);
});

test('ranges use the larger amount', () => assert.deepEqual(parseIngredient('2-3 tbsp oil'), { qty: 3, unit: 'tbsp', name: 'oil' }));
