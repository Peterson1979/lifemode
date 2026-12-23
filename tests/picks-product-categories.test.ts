import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PICKS_PRODUCT_CATEGORIES,
  PICKS_CATEGORY_EXCLUSIONS,
  getPicksProductCategories,
  isProductInPicksCategory,
  isExcludedFromPicksList,
  getPicksDisplayTitle,
} from '../src/utils/picks-product-categories.ts';
import { PICKS_CATEGORIES } from '../src/utils/picks-categories.ts';

// Regression coverage for the Picks category pollution fixed 2026-12-23:
// membership used to be a keyword regex without word boundaries, so
// "instant read" (meat thermometer) and "ready to use" (handheld vacuum)
// landed in Learning & Education, "targeted" (balm) in Pets, and the
// TP-Link products in no category at all. Membership is now an explicit
// per-product map; this test keeps it complete and sane. It reads
// products.json but never writes anything.

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const records = JSON.parse(
  readFileSync(join(repoRoot, 'data/commerce/products.json'), 'utf8'),
) as Array<Record<string, unknown>>;

const eligibleIds = records
  .filter(
    (r) =>
      (r.state === 'ACTIVE' || r.status === 'ACTIVE') &&
      r.eligibleForPicks === true,
  )
  .map((r) => String(r.id));

test('every Picks-eligible product is mapped or explicitly excluded', () => {
  assert.ok(eligibleIds.length > 0, 'expected eligible products in products.json');
  for (const id of eligibleIds) {
    const mapped = id in PICKS_PRODUCT_CATEGORIES;
    const excluded = id in PICKS_CATEGORY_EXCLUSIONS;
    assert.ok(
      mapped !== excluded,
      `"${id}" must be in exactly one of PICKS_PRODUCT_CATEGORIES / ` +
        'PICKS_CATEGORY_EXCLUSIONS (add it to src/utils/picks-product-categories.ts)',
    );
  }
});

test('map entries reference real categories, at most two per product', () => {
  for (const [id, categories] of Object.entries(PICKS_PRODUCT_CATEGORIES)) {
    assert.ok(categories.length >= 1, `"${id}" has no category`);
    assert.ok(
      categories.length <= 2,
      `"${id}" is in ${categories.length} categories; more than two needs a rethink`,
    );
    assert.equal(
      new Set(categories).size,
      categories.length,
      `"${id}" lists a category twice`,
    );
    for (const slug of categories) {
      assert.ok(slug in PICKS_CATEGORIES, `"${id}" uses unknown category "${slug}"`);
    }
  }
});

test('previously misfiled products are in their real categories', () => {
  const cases: Array<[string, string, string[]]> = [
    // id, expected category, categories it must NOT be in
    ['meat-thermometer-digital', 'kitchen-cooking', ['learning-education', 'health-fitness', 'tech-smart-home']],
    [
      'black-decker-dustbuster-advancedclean-handheld-vacuum-cordless',
      'home-living',
      ['learning-education', 'pets', 'digital-tools-software'],
    ],
    ['dr-melaxin-cemenrete-calcium-multi-balm', 'beauty-personal-care', ['pets', 'travel-experiences', 'digital-tools-software']],
    ['nintiue-dimmable-arc-floor-lamp', 'home-living', ['learning-education']],
    ['oliruim-abstract-thinker-statues', 'home-living', ['learning-education', 'kitchen-cooking', 'tech-smart-home']],
    ['amazon-basics-aa-alkaline-batteries-20-pack', 'tech-smart-home', ['pets', 'fashion-accessories', 'travel-experiences']],
    ['needoh-nice-cube', 'gifts-occasions', ['pets']],
    ['digital-luggage-scale', 'travel-experiences', ['kitchen-cooking', 'fashion-accessories']],
    ['innovation-award-winner-stainless-steel-cat-water-fountain', 'pets', ['health-fitness']],
    ['ezbasics-facial-steamer', 'beauty-personal-care', ['home-living']],
  ];
  for (const [id, expected, forbidden] of cases) {
    assert.ok(
      isProductInPicksCategory({ id }, expected),
      `"${id}" should be in ${expected}`,
    );
    for (const slug of forbidden) {
      assert.ok(
        !isProductInPicksCategory({ id }, slug),
        `"${id}" must not be in ${slug}`,
      );
    }
  }
});

test('TP-Link products have a category (the regex missed them entirely)', () => {
  for (const id of ['tp-link-deco-be63', 'tp-link-tapo-p110m']) {
    assert.deepEqual(getPicksProductCategories({ id }), ['tech-smart-home']);
  }
});

test('Learning & Education and Digital Tools hold no unrelated products', () => {
  for (const [id, categories] of Object.entries(PICKS_PRODUCT_CATEGORIES)) {
    assert.ok(
      !categories.includes('learning-education'),
      `"${id}" is in learning-education; only real books/courses/readers belong there`,
    );
    assert.ok(
      !categories.includes('digital-tools-software'),
      `"${id}" is in digital-tools-software; only real software belongs there`,
    );
  }
});

test('exclusions stay off category pages and the main list, but are documented', () => {
  for (const [id, reason] of Object.entries(PICKS_CATEGORY_EXCLUSIONS)) {
    assert.deepEqual(getPicksProductCategories({ id }), []);
    assert.equal(isExcludedFromPicksList({ id }), true);
    assert.ok(reason.length > 10, `exclusion for "${id}" needs a reason`);
  }
  assert.equal(isExcludedFromPicksList({ id: 'stanley' }), false);
});

test('display title override replaces the raw STANLEY brand title', () => {
  assert.equal(
    getPicksDisplayTitle({ id: 'stanley', title: 'STANLEY', name: 'STANLEY' }),
    'STANLEY Insulated Stainless Steel Water Bottle',
  );
  assert.equal(
    getPicksDisplayTitle({ id: 'other-product', title: 'Real Title', name: 'Name' }),
    'Real Title',
  );
});

test('unknown product falls back to a valid own category, never a guess', () => {
  assert.deepEqual(
    getPicksProductCategories({ id: 'brand-new-product', category: 'pets' }),
    ['pets'],
  );
  // Legacy/non-Picks category values must not invent a membership.
  assert.deepEqual(
    getPicksProductCategories({ id: 'brand-new-product', category: 'home' }),
    [],
  );
  assert.deepEqual(getPicksProductCategories({ id: 'brand-new-product' }), []);
});

test('assignment volume stays sane (was 139 for 58 products)', () => {
  const assignments = Object.values(PICKS_PRODUCT_CATEGORIES).reduce(
    (sum, categories) => sum + categories.length,
    0,
  );
  const multiCategory = Object.values(PICKS_PRODUCT_CATEGORIES).filter(
    (categories) => categories.length > 1,
  ).length;
  assert.ok(
    assignments <= eligibleIds.length + 10,
    `${assignments} assignments for ${eligibleIds.length} eligible products is too many`,
  );
  assert.ok(multiCategory <= 10, `${multiCategory} multi-category products is too many`);
});
