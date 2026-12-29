import test from 'node:test';
import assert from 'node:assert/strict';
import { parseIngredient, shoppingNeeds, deductions, normName, addDays, foodEmoji } from '../logic.js';

test('parses ingredient lines', () => {
  assert.deepEqual(parseIngredient('2 cups flour'), { qty: 2, unit: 'cup', name: 'flour' });
  assert.deepEqual(parseIngredient('1 1/2 tsp salt'), { qty: 1.5, unit: 'tsp', name: 'salt' });
  assert.deepEqual(parseIngredient('500g pasta'), { qty: 500, unit: 'g', name: 'pasta' });
  assert.deepEqual(parseIngredient('3 eggs'), { qty: 3, unit: '', name: 'eggs' });
  assert.deepEqual(parseIngredient('salt'), { qty: null, unit: '', name: 'salt' });
});

test('names match across plurals', () => {
  assert.equal(normName('Eggs'), normName('egg'));
  assert.equal(normName('Tomatoes'), normName('tomato'));
});

test('shopping needs subtract inventory, list and convert units', () => {
  const needs = ['4 eggs', '1 kg flour', '2 cups milk', 'salt', '1 onion'].map(parseIngredient);
  const have = [{ name: 'Egg', qty: 6, unit: '' }, { name: 'flour', qty: 400, unit: 'g' }, { name: 'milk', qty: 1, unit: 'bag' }, { name: 'salt', qty: null, unit: '' }, { name: 'onion', qty: 3, unit: '', expires: '2000-01-01' }];
  assert.deepEqual(shoppingNeeds(needs, have, [], '2026-01-01'), [
    { name: 'flour', qty: 0.6, unit: 'kg', note: '' },
    { name: 'milk', qty: 2, unit: 'cup', note: 'check: at home or listed: 1 bag' },
    { name: 'onion', qty: 1, unit: '', note: '' },
  ]);
});

test('running it twice adds nothing new', () => {
  const needs = ['4 eggs', 'salt'].map(parseIngredient);
  const first = shoppingNeeds(needs, [], []);
  assert.equal(first.length, 2);
  assert.deepEqual(shoppingNeeds(needs, [], first), []);
});

test('cooking uses the soonest-expiring stock and reports unit mismatches', () => {
  const inv = [{ id: 'b', name: 'egg', qty: 6, unit: '' }, { id: 'a', name: 'eggs', qty: 2, unit: '', expires: '2030-01-01' }, { id: 'm', name: 'milk', qty: 1, unit: 'bag' }];
  const r = deductions(['3 eggs', '1 cup milk'].map(parseIngredient), inv);
  assert.deepEqual([...r.changes], [['a', 0], ['b', 5]]);
  assert.deepEqual(r.skipped, ['milk']);
});

test('dates roll over months', () => assert.equal(addDays('2026-12-30', 3), '2027-01-02'));

test('food pictures', () => {
  assert.equal(foodEmoji('Eggs'), '🥚');
  assert.equal(foodEmoji('Peanut butter'), '🥜');
  assert.equal(foodEmoji('Tomatoes'), '🍅');
  assert.equal(foodEmoji('Steak'), '🥩');
  assert.equal(foodEmoji('dish soap'), '🛒');
});
