import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, unlinkSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  filterProductsEmbeddedInline,
  findUnrenderableProductBoxIds,
  extractProductBoxIds,
  getArticleSummaryProducts,
} from '../src/lib/commerce/affiliate-renderer.ts';
import { renderMarkdownToHtml, needsAffiliateAwareRendering } from '../src/utils/markdown-renderer.ts';
import { publishGuide } from '../src/lib/editorial/cms/publisher.ts';
import type { GuideData } from '../src/lib/editorial/cms/types.ts';

const TEST_CATALOG_PATH = resolve('.tmp-test-catalog-affiliate-placement.json');

const sampleOffers = [
  {
    id: 'test-placement-offer',
    name: 'Placement Test Offer',
    title: 'Placement Test Product',
    merchant: 'Test Merchant',
    affiliateUrl: 'https://example.com/product?tag=lifemode-test',
    status: 'ACTIVE',
    eligibleForGuides: true,
    eligibleForPicks: true,
    description: 'Used to assert inline placement.',
  },
];

describe('Affiliate product box placement', () => {
  test('renders the box at its inline source position, not at the end of the article', () => {
    const markdown = [
      '## Intro paragraph',
      '',
      'Recommendation paragraph mentioning the product.',
      '',
      '::product-box{id="test-placement-offer"}',
      '',
      '### Closing paragraph',
      '',
      'Final words that must stay after the box.',
    ].join('\n');

    writeFileSync(TEST_CATALOG_PATH, JSON.stringify(sampleOffers, null, 2), 'utf8');
    process.env.LIFEMODE_OFFERS_PATH = TEST_CATALOG_PATH;
    try {
      const html = renderMarkdownToHtml(markdown, { context: 'guide' });
      const boxIndex = html.indexOf('<aside class="affiliate-product-box');
      assert.ok(boxIndex > -1, 'Box must render');

      const recommendationIndex = html.indexOf('Recommendation paragraph mentioning the product.');
      const closingIndex = html.indexOf('Final words that must stay after the box.');
      assert.ok(recommendationIndex > -1 && closingIndex > -1, 'Surrounding paragraphs must render');
      assert.ok(boxIndex > recommendationIndex, 'Box must come after the recommendation paragraph');
      assert.ok(boxIndex < closingIndex, 'Box must come before later paragraphs (inline, not appended)');

      assert.equal(
        html.split('<aside class="affiliate-product-box').length - 1,
        1,
        'The box must render exactly once'
      );
    } finally {
      delete process.env.LIFEMODE_OFFERS_PATH;
      if (existsSync(TEST_CATALOG_PATH)) unlinkSync(TEST_CATALOG_PATH);
    }
  });

  test('preview renderer and published page share the same directive resolver', () => {
    // The dashboard preview (/api/preview) and the guide templates both call
    // renderMarkdownToHtml for bodies with directives, so placement cannot drift.
    const previewSource = readFileSync(resolve('scripts/editorial-approval-dashboard.ts'), 'utf8');
    assert.match(previewSource, /renderMarkdownToHtml\(body\.markdown \|\| ''/);

    for (const pagePath of ['src/pages/guides/[slug].astro', 'src/pages/[category]/[slug].astro']) {
      const page = readFileSync(resolve(pagePath), 'utf8');
      assert.match(page, /renderMarkdownToHtml\(rawBody, \{ context: 'guide' \}\)/, `${pagePath} uses the shared renderer`);
      assert.match(page, /needsAffiliateAwareRendering\(rawBody\)/, `${pagePath} uses the shared decision`);
      assert.match(page, /getArticleSummaryProducts\(rawBody,/, `${pagePath} dedupes inline boxes`);
    }
  });

  test('affiliate-aware rendering is required for directives and for aff: links', () => {
    assert.equal(needsAffiliateAwareRendering('Intro\n\n::product-box{id="x"}'), true);
    assert.equal(needsAffiliateAwareRendering('Intro\n\n[product-box:x]'), true);
    assert.equal(needsAffiliateAwareRendering('Read [this review](aff:x) before buying.'), true);
    assert.equal(needsAffiliateAwareRendering('Read [this review](product:x) before buying.'), true);
    assert.equal(needsAffiliateAwareRendering('Plain body with [an internal link](/guides/x/).'), false);
  });

  test('frontmatter product summary never repeats a box already embedded inline', () => {
    const body = [
      'Intro',
      '',
      '::product-box{id="inline-offer-one"}',
      '',
      'Middle',
      '',
      '[product-box:inline-offer-two]',
    ].join('\n');

    const products = ['inline-offer-one', { id: 'inline-offer-two' }, 'summary-only-offer'];
    const remaining = filterProductsEmbeddedInline(body, products);

    assert.deepEqual(remaining, ['summary-only-offer'], 'Only non-inline products remain for the end summary');
    assert.deepEqual(extractProductBoxIds(body), ['inline-offer-one', 'inline-offer-two']);
  });

  test('summary drops products that cannot render so no empty heading is left behind', () => {
    writeFileSync(TEST_CATALOG_PATH, JSON.stringify(sampleOffers, null, 2), 'utf8');
    process.env.LIFEMODE_OFFERS_PATH = TEST_CATALOG_PATH;
    try {
      const summary = getArticleSummaryProducts('Body without inline boxes.', [
        'test-placement-offer',
        'missing-offer-id',
        { id: 'test-placement-offer', note: 'duplicate entry' },
      ]);
      assert.deepEqual(
        summary,
        ['test-placement-offer'],
        'The duplicate reference collapses to one box and the unrenderable offer is dropped'
      );
      assert.deepEqual(getArticleSummaryProducts('', ['missing-offer-id']), []);
    } finally {
      delete process.env.LIFEMODE_OFFERS_PATH;
      if (existsSync(TEST_CATALOG_PATH)) unlinkSync(TEST_CATALOG_PATH);
    }
  });

  test('a legacy inline product-callout block suppresses its summary duplicate', () => {
    writeFileSync(TEST_CATALOG_PATH, JSON.stringify(sampleOffers, null, 2), 'utf8');
    process.env.LIFEMODE_OFFERS_PATH = TEST_CATALOG_PATH;
    try {
      const body = [
        'Intro copy.',
        '',
        '<div class="product-callout">',
        '  <a href="https://example.com/product?tag=lifemode-test" class="product-affiliate-link">Buy</a>',
        '</div>',
      ].join('\n');

      assert.deepEqual(
        getArticleSummaryProducts(body, [{ id: 'test-placement-offer', ctaText: 'Buy' }]),
        [],
        'The offer is already on the page as a raw inline box, so it must not be appended again'
      );
    } finally {
      delete process.env.LIFEMODE_OFFERS_PATH;
      if (existsSync(TEST_CATALOG_PATH)) unlinkSync(TEST_CATALOG_PATH);
    }
  });

  test('picks template uses the same dedupe helper', () => {
    const picksPage = readFileSync(resolve('src/pages/picks/articles/[slug].astro'), 'utf8');
    assert.match(picksPage, /getArticleSummaryProducts\(rawBody, article\.data\.affiliateProducts\)/);
    assert.ok(
      !picksPage.includes('inlineBoxIds'),
      'Picks must not keep its own divergent dedupe implementation'
    );
  });

  test('a body with an aff: link but no box still uses the affiliate-aware renderer', () => {
    const markdown = 'See [the offer](aff:test-placement-offer) inline.';
    writeFileSync(TEST_CATALOG_PATH, JSON.stringify(sampleOffers, null, 2), 'utf8');
    process.env.LIFEMODE_OFFERS_PATH = TEST_CATALOG_PATH;
    try {
      assert.equal(needsAffiliateAwareRendering(markdown), true);
      const html = renderMarkdownToHtml(markdown, { context: 'guide' });
      assert.match(html, /class="affiliate-contextual-link"/);
      assert.match(html, /rel="nofollow noopener sponsored"/);
      assert.ok(!html.includes('href="aff:'), 'aff: placeholders must never reach published HTML');
    } finally {
      delete process.env.LIFEMODE_OFFERS_PATH;
      if (existsSync(TEST_CATALOG_PATH)) unlinkSync(TEST_CATALOG_PATH);
    }
  });
});

describe('Publishing guard: a box that cannot render blocks the publish', () => {
  const guide: GuideData = {
    title: 'Affiliate Placement Guard Test Guide',
    slug: 'test-affiliate-placement-guard',
    category: 'home-garden',
    description: 'A sufficiently long description used to exercise publish validation.',
    content: '## Section\n\nSome useful body copy that is long enough for validation.\n\n::product-box{id="missing-offer-id"}\n',
  };

  beforeEach(() => {
    writeFileSync(TEST_CATALOG_PATH, JSON.stringify(sampleOffers, null, 2), 'utf8');
    process.env.LIFEMODE_OFFERS_PATH = TEST_CATALOG_PATH;
  });

  afterEach(() => {
    delete process.env.LIFEMODE_OFFERS_PATH;
    if (existsSync(TEST_CATALOG_PATH)) unlinkSync(TEST_CATALOG_PATH);
    const filePath = resolve('src/content/guides/test-affiliate-placement-guard.md');
    if (existsSync(filePath)) unlinkSync(filePath);
  });

  test('reports the unresolvable box instead of silently publishing it', async () => {
    assert.deepEqual(findUnrenderableProductBoxIds(guide.content, { context: 'guide' }), ['missing-offer-id']);

    const result = await publishGuide(guide, { dryRun: true });
    assert.equal(result.status, 'validation-failed');
    assert.match(result.message, /missing-offer-id/);
    assert.match(result.message, /cannot render publicly/);
    assert.ok(
      !existsSync(resolve('src/content/guides/test-affiliate-placement-guard.md')),
      'A rejected publish must not write the article file'
    );
  });

  test('resolvable boxes pass validation and travel with the offers catalog', async () => {
    const catalog = JSON.parse(readFileSync(resolve('data/commerce/products.json'), 'utf8'));
    const liveOffer = catalog.find(
      (o: any) =>
        (o.status === 'ACTIVE' || o.state === 'ACTIVE') &&
        o.eligibleForGuides === true &&
        typeof o.id === 'string'
    );
    if (!liveOffer) {
      // No eligible offer in the shipped catalog; nothing to assert here.
      return;
    }

    delete process.env.LIFEMODE_OFFERS_PATH;
    const result = await publishGuide(
      {
        ...guide,
        content: `## Section\n\nBody copy.\n\n::product-box{id="${liveOffer.id}"}\n`,
      },
      { dryRun: true }
    );

    assert.equal(result.status, 'success', result.message);
    assert.ok(
      (result.targets || []).includes('data/commerce/products.json'),
      'The catalog entry an article depends on must be staged with the article'
    );
  });
});

describe('Affiliate link visibility without hover', () => {
  const css = readFileSync(resolve('src/styles/global.css'), 'utf8');

  test('shared article containers style links in their default state', () => {
    const defaultStateRule = css.match(
      /\.guide-article-body a:not\([^)]*\)[^{]*,\s*\.picks-article-body a:not\([^)]*\)[^{]*\{([^}]*)\}/
    );
    assert.ok(defaultStateRule, 'A default-state rule must exist for both article containers');
    const declarations = defaultStateRule![1];
    assert.match(declarations, /text-decoration:\s*underline/, 'Links need a persistent underline');
    assert.match(declarations, /color:\s*var\(--color-link/, 'Links need a distinct link color');
    assert.match(declarations, /text-decoration-thickness:/, 'Underline must be visible, not hairline');
  });

  test('link color is not the neutral body ink', () => {
    assert.match(css, /--color-link:\s*#0f766e/, 'Link color must differ from --color-primary (#0f172a)');
    const affiliateRule = css.match(/\.affiliate-contextual-link \{([^}]*)\}/);
    assert.ok(affiliateRule, '.affiliate-contextual-link must still be styled');
    assert.ok(
      !affiliateRule![1].includes('var(--color-primary'),
      'Affiliate links must not inherit the neutral deep-ink primary color'
    );
    assert.match(affiliateRule![1], /color:\s*var\(--color-link/);
  });

  test('touch/keyboard parity: focus-visible styling exists and hover is only an enhancement', () => {
    assert.match(css, /\.affiliate-contextual-link:focus-visible/);
    assert.match(css, /\.picks-article-body a:focus-visible/);
    // No rule may require hover to make an affiliate link recognizable.
    const hoverOnlyBlocks = Array.from(css.matchAll(/([^{}]*\.affiliate[^{}]*:hover[^{}]*)\{([^}]*)\}/g));
    for (const block of hoverOnlyBlocks) {
      assert.ok(
        !/text-decoration:\s*underline/.test(block[2]),
        'Underline must not be introduced only on hover'
      );
    }
  });

  test('article link styling lives in the shared stylesheet, not a page-scoped block', () => {
    const guidePage = readFileSync(resolve('src/pages/guides/[slug].astro'), 'utf8');
    assert.ok(
      !guidePage.includes(':global(.affiliate-contextual-link)'),
      'The duplicate page-scoped affiliate link rule must be removed so global.css is authoritative'
    );
  });

  test('the legacy inline product-callout box is styled by the shared stylesheet', () => {
    // Raw-HTML callouts in older articles render on both /guides/ and category
    // routes; a page-scoped block left them unstyled (dark, unboxed CTA) off the
    // guide template.
    assert.match(css, /^\.product-callout \{/m, 'global.css must style the callout box');
    assert.match(css, /^\.product-affiliate-link \{/m, 'global.css must style the callout CTA');
    const guidePage = readFileSync(resolve('src/pages/guides/[slug].astro'), 'utf8');
    assert.ok(
      !guidePage.includes(':global(.product-callout)'),
      'The page-scoped callout block must not be reintroduced'
    );
  });

  test('every published article template renders inside a shared article body container', () => {
    const templates = [
      'src/pages/guides/[slug].astro',
      'src/pages/[category]/[slug].astro',
      'src/pages/picks/articles/[slug].astro',
    ];
    for (const template of templates) {
      const source = readFileSync(resolve(template), 'utf8');
      assert.match(
        source,
        /class="(guide-article-body|picks-article-body) prose"/,
        `${template} must use the shared article body container`
      );
    }
  });
});

describe('Previously missing travel guide product references', () => {
  // Each reference was declared in guide frontmatter but had no catalog record,
  // so its box could never render. The destinations come from the guides' own
  // inline affiliate links and must be preserved exactly.
  const cases = [
    {
      guide: 'how-to-plan-a-better-trip.md',
      id: 'mavely-ij6tnhox8qb',
      url: 'https://mavely.app.link/e/IJ6tnHOX8Qb',
    },
    {
      guide: 'vacation-rentals-vs-hotels.md',
      id: 'mavely-kh4q35bj8qb',
      url: 'https://mavely.app.link/e/kh4q35bJ8Qb',
    },
    {
      guide: 'how-to-choose-the-right-hotel.md',
      id: 'mavely-lt948gfpl8b',
      url: 'https://mavely.app.link/LT948gFPl8b',
    },
  ];

  const catalog = JSON.parse(readFileSync(resolve('data/commerce/products.json'), 'utf8'));

  for (const entry of cases) {
    test(`${entry.id} exists, is guide-eligible, and keeps its exact destination`, () => {
      const offer = catalog.find((o: any) => o.id === entry.id);
      assert.ok(offer, `${entry.id} must exist in data/commerce/products.json`);
      assert.equal(offer.affiliateUrl, entry.url, 'Affiliate destination and tracking must be unchanged');
      assert.equal(offer.status, 'ACTIVE');
      assert.equal(offer.eligibleForGuides, true);

      const source = readFileSync(resolve('src/content/guides', entry.guide), 'utf8');
      const frontmatter = source.split('\n---')[0];
      assert.match(frontmatter, new RegExp(`id: "${entry.id}"`), 'The guide references the catalog id');
      assert.ok(
        frontmatter.split(`id: "${entry.id}"`).length - 1 === 1,
        'The reference must appear exactly once so it cannot render twice'
      );
      assert.ok(source.includes(entry.url), 'The guide body still links to the same destination');

      const body = source.split('\n---\n').slice(1).join('\n---\n');
      assert.deepEqual(
        getArticleSummaryProducts(body, [{ id: entry.id }]),
        [],
        'The inline box already shows this offer, so no duplicate end-of-article box may be added'
      );
    });
  }
});
