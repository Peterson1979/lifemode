import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CATEGORIES } from '../src/utils/categories.ts';

test('homepage exposes the 9 active categories without internal taxonomy labels', async () => {
  const source = await readFile(new URL('../src/pages/index.astro', import.meta.url), 'utf8');
  assert.equal(Object.keys(CATEGORIES).length, 9, 'must have exactly 9 active categories');
  for (const internalLabel of ['Knowledge Taxonomy', 'Interactive Decision Support', 'Practical Reference Library']) {
    assert.equal(source.includes(internalLabel), false, `homepage must not expose ${internalLabel}`);
  }
  assert.ok(source.includes('id="guides"'), 'homepage must include guides section');
  assert.ok(source.includes('categoryCards.map'), 'homepage renders category cards');
});

test('Daily Ideas disclosure is consolidated below the product grid and cards constrain images', async () => {
  const source = await readFile(new URL('../src/pages/daily-ideas/index.astro', import.meta.url), 'utf8');
  const grid = source.indexOf('class="store-grid"');
  const disclosure = source.indexOf('class="store-disclosure"');
  assert.ok(grid >= 0 && disclosure > grid);
  assert.equal((source.match(/class="affiliate-disclosure"/g) || []).length, 2);
  assert.match(source, /As an Amazon Associate I earn from qualifying purchases\./);
  assert.match(source, /aspect-ratio: 16 \/ 10/);
  assert.match(source, /object-fit: contain/);
  assert.match(source, /minmax\(min\(100%, 320px\), 1fr\)/);
});
