import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parse as parseYaml } from 'yaml';

import {
  publishApprovedPackage,
  enqueueEditorialApproval,
  reviewQueuedApprovalItem,
  requeueEditorialApprovalItem,
  approvalContentFingerprint,
} from '../src/lib/editorial/approval/service.ts';
import type { EditorialApprovalQueueItem } from '../src/lib/editorial/approval/service.ts';
import type { PublishingRequest } from '../src/lib/editorial/publishing/types.ts';
import type { GenerationRequest } from '../src/lib/editorial/generation/types.ts';
import { evaluatePublishingGate } from '../src/lib/editorial/publishing/gate.ts';
import { FixtureReviewProvider } from '../src/lib/editorial/review/providers/fixture.ts';
import { parseArticle } from '../src/lib/editorial/storage/serializer.ts';
import { guideSlug, isPubliclyVisibleGuide } from '../src/utils/guides.ts';

const longBody = `To clean a cast iron pan, remove loose residue, wash it with suitable soap and water, dry it promptly, and restore a thin protective layer. ${Array.from({ length: 100 }, (_, index) => `Practical cast-iron care sentence ${index + 1}.`).join(' ')}`;

const articleBody = `## Direct answer

${longBody}

## Step-by-step cleaning

1. Remove loose residue and rinse the pan.
2. Dry the pan and apply a thin protective layer.

## Common mistakes

Avoid leaving the pan wet to prevent rust.`;

function makeRequest(overrides: { title?: string; slug?: string; content?: string } = {}): PublishingRequest {
  const slug = overrides.slug || 'how-to-clean-cast-iron-pan-safely';
  return {
    article: {
      title: overrides.title || 'How to Clean a Cast Iron Pan Safely',
      slug,
      description: 'A practical guide for testing guide publication safely.',
      excerpt: 'A practical guide publication test article.',
      content: overrides.content ?? articleBody,
      faq: [],
      sources: [{ name: 'Official test source', url: 'https://www.usda.gov/' }],
      internalLinks: [],
      affiliateIntents: [],
      socialHooks: [],
    },
    review: {
      decision: 'PASS',
      overallScore: 92,
      dimensions: Object.fromEntries(
        ['factuality', 'usefulness', 'originality', 'readability', 'structure', 'searchIntent', 'seo', 'editorialFit', 'safety', 'monetizationFit']
          .map((key) => [key, { score: 92, rationale: 'Pass', issues: [] }]),
      ) as any,
      criticalIssues: [],
      warnings: [],
      reviewer: 'AI test reviewer',
      metadata: { provider: 'test', model: 'test', reviewedAt: new Date().toISOString(), durationMs: 1 },
      gatePassed: true,
    },
    context: {
      topicId: 'how-to-clean-cast-iron-pan',
      pillar: 'life',
      format: 'practical-guide',
      audience: 'LifeMode test readers',
      primaryIntent: 'informational',
      riskLevel: 'low',
      sourceUrls: ['https://www.usda.gov/'],
      contentVersion: 1,
      tags: ['cast iron', 'cookware'],
    },
    options: { dryRun: false, allowNoImageFallback: true, author: 'LifeMode Editorial' },
  };
}

const generationRequest = {
  topicId: 'how-to-clean-cast-iron-pan',
  titleAngle: 'How to Clean a Cast Iron Pan Safely',
  pillar: 'life',
  format: 'practical-guide',
  audience: 'LifeMode test readers',
  primaryIntent: 'informational',
  affiliateIntent: false,
  riskLevel: 'low',
  searchTargets: { primaryKeyword: 'editorial approval test' },
} as GenerationRequest;

function storedItem(request: PublishingRequest): EditorialApprovalQueueItem {
  return {
    id: 'approval-test-item-v1',
    contentId: `${request.context.topicId}:${request.article.slug}`,
    version: 1,
    contentHash: approvalContentFingerprint(request),
    status: 'PENDING',
    publishingRequest: request,
    generationRequest,
    createdAt: '2026-10-29T10:00:00.000Z',
    updatedAt: '2026-10-29T10:00:00.000Z',
  };
}

function storedGuideFile(title: string, body: string): string {
  return [
    '---',
    `title: ${JSON.stringify(title)}`,
    'description: "A stored LifeMode guide used for publication conflict tests."',
    'pubDate: "2026-10-29"',
    'draft: true',
    'lifecycleStatus: "STORED"',
    'format: "practical-guide"',
    'primaryIntent: "informational"',
    'contentType: "reference"',
    'difficulty: "Easy"',
    'timeNeeded: "10 minutes"',
    'readingTime: "7 min read"',
    'primaryKeyword: "cast iron test"',
    'author: "LifeMode Editorial"',
    'tags: ["cast iron", "cookware"]',
    'quickSummary: "Stored guide summary."',
    '---',
    '',
    body.trim(),
    '',
  ].join('\n');
}

async function tempEnv(): Promise<{
  contentRoot: string;
  guidesDir: string;
  queuePath: string;
  cleanup: () => Promise<void>;
}> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'lifemode-guide-publication-'));
  const guidesDir = path.join(dir, 'content', 'guides');
  await fs.mkdir(guidesDir, { recursive: true });
  return {
    contentRoot: path.join(dir, 'content'),
    guidesDir,
    queuePath: path.join(dir, 'queue.json'),
    cleanup: () => fs.rm(dir, { recursive: true, force: true }),
  };
}

test('Existing guide file is preserved byte-for-byte and routed to /<category>/<slug>/', async () => {
  const env = await tempEnv();
  try {
    const request = makeRequest();
    const filePath = path.join(env.guidesDir, `${request.article.slug}.md`);
    const original = storedGuideFile(request.article.title, articleBody);
    await fs.writeFile(filePath, original, 'utf8');

    const publication = await publishApprovedPackage(storedItem(request), request, { contentRoot: env.contentRoot });

    assert.equal(await fs.readFile(filePath, 'utf8'), original, 'existing guide file must not be rewritten');
    assert.equal(publication.path, filePath);
    assert.equal(publication.collection, 'guides');
    assert.equal(publication.route, `/food-kitchen/${request.article.slug}/`);
    assert.equal(publication.route, `/food-kitchen/${guideSlug(`${request.article.slug}.md`)}/`);
    assert.equal(publication.contentHash, approvalContentFingerprint(request));
  } finally {
    await env.cleanup();
  }
});

test('Different body in an existing guide file is a hard publication conflict', async () => {
  const env = await tempEnv();
  try {
    const request = makeRequest();
    const filePath = path.join(env.guidesDir, `${request.article.slug}.md`);
    await fs.writeFile(filePath, storedGuideFile(request.article.title, `${articleBody}\n\nExtra paragraph that was never approved.`), 'utf8');

    await assert.rejects(
      () => publishApprovedPackage(storedItem(request), request, { contentRoot: env.contentRoot }),
      /Publication conflict: .*already contains different content\./,
    );
    const after = await fs.readFile(filePath, 'utf8');
    assert.match(after, /Extra paragraph that was never approved\./, 'conflicting file must be left untouched');
  } finally {
    await env.cleanup();
  }
});

test('Different title in an existing guide file is a hard publication conflict', async () => {
  const env = await tempEnv();
  try {
    const request = makeRequest();
    const filePath = path.join(env.guidesDir, `${request.article.slug}.md`);
    await fs.writeFile(filePath, storedGuideFile('A completely different article title', articleBody), 'utf8');

    await assert.rejects(
      () => publishApprovedPackage(storedItem(request), request, { contentRoot: env.contentRoot }),
      /Publication conflict: .*already contains different content\./,
    );
  } finally {
    await env.cleanup();
  }
});

test('New guide files are generated with articleSchema-compatible frontmatter', async () => {
  const env = await tempEnv();
  try {
    const request = makeRequest();
    const filePath = path.join(env.guidesDir, `${request.article.slug}.md`);

    const publication = await publishApprovedPackage(storedItem(request), request, { contentRoot: env.contentRoot });
    assert.equal(publication.path, filePath);
    assert.equal(publication.route, `/food-kitchen/${request.article.slug}/`);

    const raw = await fs.readFile(filePath, 'utf8');
    assert.match(raw, /^---\n/, 'generated file must open with YAML frontmatter');

    // articleSchema requirements: string author, required pubDate, name/url sources,
    // string reading time, and the publication flags isPubliclyVisibleGuide reads.
    const [headerBlock] = raw.split('\n---\n');
    const parsed = parseYaml(headerBlock.replace(/^---\n/, '')) as Record<string, any>;
    assert.equal(typeof parsed.author, 'string', 'author must be a string, not an object');
    assert.ok(parsed.pubDate, 'pubDate is required by articleSchema');
    assert.equal(typeof parsed.description, 'string');
    assert.equal(typeof parsed.readingTime, 'string');
    assert.match(parsed.readingTime, /^\d+ min read$/);
    assert.equal(parsed.draft, false);
    assert.equal(parsed.lifecycleStatus, 'PUBLISHED');
    assert.ok(Array.isArray(parsed.tags) && parsed.tags.length > 0);
    assert.ok(Array.isArray(parsed.sources));
    for (const source of parsed.sources) {
      assert.equal(typeof source.name, 'string', 'sources must carry name (schema field)');
      assert.equal(typeof source.url, 'string');
    }
    assert.doesNotMatch(raw, /\nauthor:\n/, 'author must not be emitted as a nested object');

    // The established storage parser must accept the generated file, and the
    // stored body must match the approved package body exactly.
    const roundTrip = parseArticle(raw, request.context.pillar, request.article.slug, filePath);
    assert.equal(roundTrip.frontmatter.title, request.article.title);
    assert.equal(roundTrip.content.trim(), articleBody.trim());
    assert.equal(roundTrip.frontmatter.lifecycleStatus, 'PUBLISHED');
  } finally {
    await env.cleanup();
  }
});

test('Publication route matches the real Astro Guide category route', async () => {
  const page = await fs.readFile(path.join('src', 'pages', '[category]', '[slug].astro'), 'utf8');
  assert.match(page, /isPubliclyVisibleGuide/, 'category route must render only publicly visible guides');
  assert.match(page, /guideSlug\(guide\.id\)/);
  assert.match(page, /params: \{ category, slug: guideSlug\(guide\.id\) \}/);

  const request = makeRequest();
  const env = await tempEnv();
  try {
    const publication = await publishApprovedPackage(storedItem(request), request, { contentRoot: env.contentRoot });
    assert.equal(publication.route, '/food-kitchen/how-to-clean-cast-iron-pan-safely/');
    assert.equal(publication.route, `/food-kitchen/${guideSlug(`${request.article.slug}.md`)}/`);
    assert.equal(isPubliclyVisibleGuide({ data: { draft: false, lifecycleStatus: 'PUBLISHED' } } as any), true);
    assert.equal(isPubliclyVisibleGuide({ data: { draft: true, lifecycleStatus: 'STORED' } } as any), false);
  } finally {
    await env.cleanup();
  }
});

test('Review step stores a real review without approving, publishing, or releasing', async () => {
  const env = await tempEnv();
  try {
    const queued = await enqueueEditorialApproval(makeRequest(), generationRequest, env.queuePath);
    assert.equal(queued.status, 'PENDING');

    const { item, review } = await reviewQueuedApprovalItem(
      queued.id,
      { version: 1 },
      { reviewProvider: new FixtureReviewProvider({ outcome: 'PASS' }) },
      env.queuePath,
    );

    assert.equal(item.status, 'PENDING', 'review must not approve the item');
    assert.equal(item.version, 1, 'review must not change the content version');
    assert.equal(item.approval, undefined, 'review must not record a human approval');
    assert.equal(item.publication, undefined, 'review must not create a publication');
    assert.equal(review.decision, 'PASS');
    assert.ok(review.overallScore > 0);
    assert.equal(item.publishingRequest.review.decision, 'PASS');
    assert.equal(item.publishingRequest.context.humanApproval, undefined);
    assert.equal(
      approvalContentFingerprint(item.publishingRequest),
      item.contentHash,
      'content hash must be recomputed consistently after a review update',
    );

    // A manually edited queue record must still be rejected by the hash guard.
    const onDisk = JSON.parse(await fs.readFile(env.queuePath, 'utf8'));
    onDisk[0].publishingRequest.article.content = `${articleBody}\n\nHand-edited sentence.`;
    await fs.writeFile(env.queuePath, JSON.stringify(onDisk, null, 2), 'utf8');
    await assert.rejects(
      () => reviewQueuedApprovalItem(queued.id, { version: 1 }, { reviewProvider: new FixtureReviewProvider({ outcome: 'PASS' }) }, env.queuePath),
      /changed after it was queued/,
    );
    await assert.rejects(
      () => requeueEditorialApprovalItem(queued.id, { version: 1, context: { contentType: 'reference' } }, env.queuePath),
      /changed after it was queued/,
    );
  } finally {
    await env.cleanup();
  }
});

test('Requeue corrects editorial metadata through the queue mechanism only', async () => {
  const env = await tempEnv();
  try {
    const decisionTitle = 'How to Read Laundry Care Labels and Choose the Right Wash Cycle';
    // Mirrors the six queued guides: no AI review result has been recorded yet.
    const reviewlessRequest: any = makeRequest({ title: decisionTitle, slug: 'how-to-read-laundry-care-labels' });
    delete reviewlessRequest.review;
    const queued = await enqueueEditorialApproval(reviewlessRequest, generationRequest, env.queuePath);
    assert.equal(queued.publishingRequest.context.contentType, undefined);

    const gateBefore = evaluatePublishingGate({
      ...queued.publishingRequest,
      options: { ...queued.publishingRequest.options, dryRun: true },
    });
    assert.ok(
      gateBefore.reasons.some((reason) => reason.includes('required for Decision content')),
      `expected DECISION classification before requeue, got: ${JSON.stringify(gateBefore.reasons)}`,
    );
    assert.ok(
      gateBefore.reasons.some((reason) => reason.includes('AI Quality Review result is missing')),
      'an unreviewed queued item must be blocked before the metadata correction too',
    );

    const bodyBefore = queued.publishingRequest.article.content;
    const requeued = await requeueEditorialApprovalItem(
      queued.id,
      { version: 1, context: { contentType: 'reference' } },
      env.queuePath,
    );

    assert.equal(requeued.status, 'PENDING');
    assert.equal(requeued.version, 1, 'metadata correction must not invent a new content version');
    assert.equal(requeued.approval, undefined);
    assert.equal(requeued.publication, undefined);
    assert.equal(requeued.publishingRequest.context.contentType, 'reference');
    assert.equal(requeued.publishingRequest.article.content, bodyBefore, 'article body must be untouched');
    assert.equal(
      approvalContentFingerprint(requeued.publishingRequest),
      requeued.contentHash,
      'content hash must be recomputed through the queue mechanism',
    );

    const gateAfter = evaluatePublishingGate({
      ...requeued.publishingRequest,
      options: { ...requeued.publishingRequest.options, dryRun: true },
    });
    assert.equal(
      gateAfter.reasons.some((reason) => reason.includes('required for Decision content')),
      false,
      'reference metadata must classify the article as a reference guide',
    );
    assert.ok(
      gateAfter.reasons.some((reason) => reason.includes('AI Quality Review result is missing')),
      'the review gate must still block approval until a real review exists',
    );

    const onDisk = JSON.parse(await fs.readFile(env.queuePath, 'utf8'));
    assert.equal(onDisk.length, 1, 'requeue must update the record, not add a duplicate');
    assert.equal(onDisk[0].status, 'PENDING');

    await assert.rejects(
      () => requeueEditorialApprovalItem(queued.id, { version: 1, context: {} }, env.queuePath),
      /at least one editorial metadata field/,
    );
    await assert.rejects(
      () => requeueEditorialApprovalItem(queued.id, { version: 99, context: { contentType: 'reference' } }, env.queuePath),
      /version/i,
    );
  } finally {
    await env.cleanup();
  }
});

test('Dashboard exposes the explicit review action alongside the existing gates', async () => {
  const source = await fs.readFile(path.join('scripts', 'editorial-approval-dashboard.ts'), 'utf8');
  assert.match(source, /data-action="review"/);
  assert.match(source, /reviewQueuedApprovalItem/);
  assert.match(source, /data-action="approve"/);
  assert.match(source, /data-action="revise"/);
  assert.match(source, /data-action="reject"/);
  assert.doesNotMatch(source, /git push|git commit/);
});
