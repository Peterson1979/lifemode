import test from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveDestinationUrl,
  selectSocialOpportunities,
} from '../src/lib/social/selection.ts';

// Regression coverage for the 2026-12-21/22 guide-social failures: the
// section allowlist in resolveDestinationUrl only contained legacy sections
// plus food-kitchen/home-garden, so fresh guides in the other seven active
// categories crashed selection with "Invalid Guide public route".
// Kept in its own file with a direct import because tests/social.test.ts
// currently fails to load on an unrelated missing index export
// (PexelsSocialImageProvider).

const ACTIVE_CATEGORIES = [
  'food-kitchen',
  'home-garden',
  'health-wellness',
  'beauty-personal-care',
  'travel',
  'everyday-essentials',
  'money-personal-finance',
  'pets-pet-care',
  'deals-coupons',
];

test('fresh guides in every active category resolve to their canonical URL', () => {
  for (const category of ACTIVE_CATEGORIES) {
    const url = resolveDestinationUrl('https://lifemode.site', {
      pillar: 'health',
      slug: 'fresh-guide-example',
      publicRoute: category,
      isGuide: true,
    });
    assert.equal(url, `https://lifemode.site/${category}/fresh-guide-example`);
  }
});

test('legacy guide sections still resolve for historical content', () => {
  for (const legacy of ['everyday-how-to', 'storage-organization', 'guides']) {
    const url = resolveDestinationUrl('https://lifemode.site', {
      pillar: 'health',
      slug: 'legacy-guide-example',
      publicRoute: legacy,
      isGuide: true,
    });
    assert.equal(url, `https://lifemode.site/${legacy}/legacy-guide-example`);
  }
});

test('unknown guide sections are still rejected', () => {
  assert.throws(
    () =>
      resolveDestinationUrl('https://lifemode.site', {
        pillar: 'health',
        slug: 'fresh-guide-example',
        publicRoute: 'not-a-real-section',
        isGuide: true,
      }),
    /Invalid Guide public route: not-a-real-section/
  );
});

test('selection picks a fresh health-wellness guide (Reset article shape)', async () => {
  const resetGuide: any = {
    id: 'lm-guide-a-gentle-7-day-reset-for-women-who-feel-behind-on-everything',
    slug: 'a-gentle-7-day-reset-for-women-who-feel-behind-on-everything',
    canonicalTopic: 'A Gentle 7-Day Reset for Women Who Feel Behind on Everything',
    pillar: 'health',
    totalScore: 90,
    freshnessScore: 90,
    opportunityType: 'ARTICLE_AND_SOCIAL',
    priorityTier: 'PRIORITY',
    status: 'PUBLISHED',
    publishedAt: new Date().toISOString(),
    publicRoute: 'health-wellness',
    publicSection: 'health-wellness',
    isGuide: true,
    scoring: {
      socialPotential: 90,
      pinterestPotential: 85,
    },
    evidence: [],
    tags: ['health-wellness'],
  };

  const selected = await selectSocialOpportunities([resetGuide], {
    maxOpportunities: 1,
    publishedOnly: true,
    baseUrl: 'https://lifemode.site',
  });

  assert.equal(selected.length, 1);
  assert.equal(
    selected[0].destinationUrl,
    'https://lifemode.site/health-wellness/a-gentle-7-day-reset-for-women-who-feel-behind-on-everything'
  );
});

test('selection picks a fresh everyday-essentials guide (AI article shape)', async () => {
  const aiGuide: any = {
    id: 'lm-guide-how-to-start-learning-ai',
    slug: 'how-to-start-learning-ai',
    canonicalTopic: "How to Start Learning AI: A Practical Beginner's Roadmap",
    pillar: 'tech-ai',
    totalScore: 90,
    freshnessScore: 90,
    opportunityType: 'ARTICLE_AND_SOCIAL',
    priorityTier: 'PRIORITY',
    status: 'PUBLISHED',
    publishedAt: new Date().toISOString(),
    publicRoute: 'everyday-essentials',
    publicSection: 'everyday-essentials',
    isGuide: true,
    scoring: {
      socialPotential: 90,
      pinterestPotential: 85,
    },
    evidence: [],
    tags: ['everyday-essentials'],
  };

  const selected = await selectSocialOpportunities([aiGuide], {
    maxOpportunities: 1,
    publishedOnly: true,
    baseUrl: 'https://lifemode.site',
  });

  assert.equal(selected.length, 1);
  assert.equal(
    selected[0].destinationUrl,
    'https://lifemode.site/everyday-essentials/how-to-start-learning-ai'
  );
});
