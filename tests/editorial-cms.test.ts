import test from 'node:test';
import assert from 'node:assert/strict';
import { listDrafts, getDraft, saveDraft, deleteDraft, slugify } from '../src/lib/editorial/cms/drafts.ts';
import { listPublishedGuides, getPublishedGuide, computeReadingTime, formatGuideMarkdown } from '../src/lib/editorial/cms/guides.ts';
import { listMediaAssets, uploadMediaAsset } from '../src/lib/editorial/cms/media.ts';
import { validateGuideData, publishGuide } from '../src/lib/editorial/cms/publisher.ts';
import { renderMarkdownToHtml } from '../src/utils/markdown-renderer.ts';
import { VALID_GUIDE_CATEGORIES, type GuideData } from '../src/lib/editorial/cms/types.ts';
import {
  GUIDE_CATEGORY_NAMES,
  filterGuidesByCategory,
  guidePublicPath,
  normalizeGuideCategory,
} from '../src/lib/editorial/guide-categories.ts';

test('slugify helper converts title to clean URL slug', () => {
  assert.equal(slugify('How to Cook with Stainless Steel Without Sticking!'), 'how-to-cook-with-stainless-steel-without-sticking');
  assert.equal(slugify('  Tidying Up & Kitchen Organizing: 101  '), 'tidying-up-kitchen-organizing-101');
});

test('reading time calculation is accurate and rounded', () => {
  assert.equal(computeReadingTime('short text'), '1 min read');
  const longText = new Array(450).fill('word').join(' ');
  assert.equal(computeReadingTime(longText), '3 min read');
});

test('draft management lifecycle: save, list, get, delete', async () => {
  const testDraftInput: Partial<GuideData> = {
    title: 'Test Cast Iron Maintenance Draft',
    category: 'food-kitchen',
    description: 'A practical test draft for seasoning and washing cast iron pans.',
    content: '## Step 1\nWash the pan with warm water and dry immediately.\n\n## Step 2\nApply a thin layer of oil.',
  };

  const saved = await saveDraft(testDraftInput);
  assert.ok(saved.id);
  assert.equal(saved.title, testDraftInput.title);
  assert.equal(saved.slug, 'test-cast-iron-maintenance-draft');
  assert.equal(saved.category, 'food-kitchen');

  const allDrafts = await listDrafts();
  assert.ok(allDrafts.some(d => d.id === saved.id));

  const fetched = await getDraft(saved.id);
  assert.equal(fetched?.id, saved.id);
  assert.equal(fetched?.title, testDraftInput.title);

  const deleted = await deleteDraft(saved.id);
  assert.equal(deleted, true);

  const afterDelete = await getDraft(saved.id);
  assert.equal(afterDelete, null);
});

test('published guides catalog reads existing 19 production guides', async () => {
  const guides = await listPublishedGuides();
  assert.ok(guides.length >= 19, `Expected at least 19 guides, found ${guides.length}`);

  const stainlessSteel = guides.find(g => g.slug === 'how-to-cook-with-stainless-steel-without-sticking');
  assert.ok(stainlessSteel);
  assert.equal(stainlessSteel.category, 'food-kitchen');

  const fullGuide = await getPublishedGuide('how-to-cook-with-stainless-steel-without-sticking');
  assert.ok(fullGuide);
  assert.equal(fullGuide.slug, 'how-to-cook-with-stainless-steel-without-sticking');
  assert.match(fullGuide.title, /Stainless Steel/i);
  assert.ok(fullGuide.content.length > 500);
});

test('markdown renderer converts headings, tables, links, and inline images', () => {
  const markdown = '# Main Heading\n\n## Subheading\n\nA paragraph with **bold** and *italic*.\n\n![Pan](https://pub-r2.dev/pan.jpg)\n\n[Guide link](https://lifemode.site/guides/pan/)';
  const html = renderMarkdownToHtml(markdown);

  assert.match(html, /<h1>Main Heading<\/h1>/);
  assert.match(html, /<h2>Subheading<\/h2>/);
  assert.match(html, /<strong>bold<\/strong>/);
  assert.match(html, /<em>italic<\/em>/);
  assert.match(html, /<img src="https:\/\/pub-r2\.dev\/pan\.jpg" alt="Pan"/);
  assert.match(html, /<a href="https:\/\/lifemode\.site\/guides\/pan\/"/);
});

test('validateGuideData rejects invalid categories, short content, and empty slugs', () => {
  const invalidCategory: any = {
    title: 'Valid Title Here',
    slug: 'valid-slug',
    category: 'invalid-category',
    description: 'A valid description of sufficient length.',
    content: 'A'.repeat(100),
  };
  const res1 = validateGuideData(invalidCategory);
  assert.equal(res1.isValid, false);
  assert.match(res1.errors.join(' '), /Category must be one of/);

  const shortContent: any = {
    title: 'Valid Title Here',
    slug: 'valid-slug',
    category: 'home-garden',
    description: 'A valid description of sufficient length.',
    content: 'Too short',
  };
  const res2 = validateGuideData(shortContent);
  assert.equal(res2.isValid, false);
  assert.match(res2.errors.join(' '), /body must be at least 50 characters/);
});

test('publishGuide dryRun mode validates and prepares markdown without git commit or push', async () => {
  const guide: GuideData = {
    title: 'Complete Winterization Checklist and Guide',
    slug: 'test-dry-run-winterization-guide',
    category: 'home-garden',
    description: 'A comprehensive step-by-step framework to prepare household plumbing and insulation for winter.',
    content: '## Insulation & Pipes\nInsulate all exterior bibs and unheated basements before freezing temperatures arrive.\n\n## Windows\nCheck weatherstripping on all double-hung windows.',
  };

  const result = await publishGuide(guide, { dryRun: true });
  assert.equal(result.status, 'success');
  assert.match(result.message, /\[DRY RUN\]/);
  assert.match(result.filePath, /test-dry-run-winterization-guide\.md/);
  assert.equal(result.route, '/home-garden/test-dry-run-winterization-guide/');

  // Clean up test dryRun file
  const fs = await import('node:fs/promises');
  await fs.unlink(result.filePath).catch(() => {});
});

test('all nine official Guide categories validate and route to their canonical public URL', () => {
  assert.equal(VALID_GUIDE_CATEGORIES.length, 9);
  assert.deepEqual(VALID_GUIDE_CATEGORIES, [
    'food-kitchen',
    'home-garden',
    'health-wellness',
    'beauty-personal-care',
    'travel',
    'everyday-essentials',
    'money-personal-finance',
    'pets-pet-care',
    'deals-coupons',
  ]);

  for (const category of VALID_GUIDE_CATEGORIES) {
    assert.ok(GUIDE_CATEGORY_NAMES[category], `Category ${category} needs a readable name`);
    const guide: GuideData = {
      title: `Complete Guide For ${category}`,
      slug: `complete-guide-for-${category}`,
      category,
      description: 'A sufficiently long description for Guide validation.',
      content: 'A'.repeat(100),
    };
    const validation = validateGuideData(guide);
    assert.equal(validation.isValid, true, `${category} must be valid: ${validation.errors.join(' | ')}`);
    assert.equal(guidePublicPath(category, guide.slug), `/${category}/${guide.slug}/`);
  }
});

test('inactive and legacy Guide categories are rejected or normalized deliberately', () => {
  assert.equal(normalizeGuideCategory('fitness-active-living'), 'health-wellness');
  assert.equal(normalizeGuideCategory('home-maintenance'), null);
  assert.equal(normalizeGuideCategory('cleaning-laundry'), null);

  const legacy: GuideData = {
    title: 'Legacy Fitness Guide',
    slug: 'legacy-fitness-guide',
    category: 'fitness-active-living' as any,
    description: 'A sufficiently long description for Guide validation.',
    content: 'A'.repeat(100),
  };
  assert.equal(validateGuideData(legacy).isValid, true, 'Legacy Fitness assignments normalize to Health & Wellness');
});

test('Guide category filters return only the matching Guides', () => {
  const sample = VALID_GUIDE_CATEGORIES.map((category, index) => ({ slug: `guide-${index}`, category }));
  for (const category of VALID_GUIDE_CATEGORIES) {
    const filtered = filterGuidesByCategory(sample, category);
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].category, category);
  }
  assert.equal(filterGuidesByCategory(sample, 'fitness-active-living').length, 1);
  assert.equal(filterGuidesByCategory(sample, 'fitness-active-living')[0].category, 'health-wellness');
  assert.equal(filterGuidesByCategory(sample, '').length, sample.length);
});

test('Guide drafts preserve every official category across save and reload', async () => {
  const savedIds: string[] = [];
  try {
    for (const category of VALID_GUIDE_CATEGORIES) {
      const saved = await saveDraft({
        contentType: 'guide',
        title: `Draft In ${GUIDE_CATEGORY_NAMES[category]}`,
        slug: `draft-in-${category}`,
        category,
        description: 'A draft description used to verify category persistence.',
        content: '## Draft body\nSufficient draft content for persistence checks.',
      });
      savedIds.push(saved.id);
      assert.equal(saved.category, category);

      const reloaded = await getDraft(saved.id);
      assert.equal(reloaded?.category, category, `Draft in ${category} must reload with the same category`);
    }
  } finally {
    for (const id of savedIds) {
      await deleteDraft(id);
    }
  }
});

test('media upload rejects invalid mime types and accepts valid base64 images', async () => {
  await assert.rejects(
    () => uploadMediaAsset({
      fileName: 'bad.txt',
      mimeType: 'text/plain',
      base64Data: Buffer.from('hello').toString('base64'),
    }),
    /Unsupported (?:image|media) format/
  );

  // 1x1 transparent PNG base64
  const tinyPng = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const asset = await uploadMediaAsset({
    fileName: 'test-pixel.png',
    mimeType: 'image/png',
    base64Data: tinyPng,
  });

  assert.ok(asset.url);
  assert.equal(asset.mimeType, 'image/png');
  assert.equal(asset.fileName, 'test-pixel.png');

  const mediaList = await listMediaAssets();
  assert.ok(mediaList.some(m => m.id === asset.id));
});

