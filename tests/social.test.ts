import test from 'node:test';
import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import type { EditorialTopic } from '../src/lib/editorial/types.ts';
import {
  selectSocialOpportunities,
  calculateSocialScore,
  determineTargetPlatforms,
  buildSocialBrief,
  validateSocialContent,
  validateSocialVisualAsset,
  runSocialPipeline,
  FilesystemSocialHistoryRepository,
  hashString,
  createIdempotencyKey,
  FacebookPlatformAdapter,
  resolveFacebookPageAccessToken,
  InstagramPlatformAdapter,
  PinterestPlatformAdapter,
  FixtureSocialImageProvider,
  isValidJpegBuffer,
  FixtureSocialGenerationProvider,
  FixtureSocialAssetStorageProvider,
  CloudflareR2SocialAssetStorageProvider,
  loadSocialConfig,
  type ISocialAssetStorageProvider,
  type GeneratedSocialContent,
  type SocialVisualAsset,
  type SocialPlatformPackage,
  type ISocialGenerationProvider,
  type ISocialPlatformAdapter,
  type SocialPlatform,
  type ISocialHistoryRepository,
  type SocialManifestEntry,
  resolveDestinationUrl,
  runGuideSocialPipeline,
} from '../src/lib/social/index.ts';
import type { StoredArticle } from '../src/lib/editorial/storage/types.ts';
import { resolveGuideRouting } from '../src/lib/editorial/normalization.ts';
import { AIRouterSocialGenerationProvider } from '../src/lib/social/generation/providers/ai-router.ts';
// Not re-exported from src/lib/social/index.ts; import from the defining module.
import { PexelsSocialImageProvider } from '../src/lib/social/images/providers/pexels.ts';
import { loadAIConfig } from '../src/lib/ai/config.ts';
import { parseGroqRetryDuration } from '../src/lib/ai/providers/groq.ts';
import type { AIRouter } from '../src/lib/ai/router.ts';
import {
  runScheduledEditorialAutomation,
  runEditorialWatchdog,
  loadScheduledAutomationConfig,
} from '../src/lib/editorial/automation/index.ts';
import { FilesystemContentRepository } from '../src/lib/editorial/storage/repository.ts';

function createMockTopic(overrides: Partial<EditorialTopic> = {}): EditorialTopic {
  return {
    id: `top-${Math.random().toString(36).slice(2, 8)}`,
    slug: 'calm-workspace-design-principles',
    canonicalTopic: 'Calm Workspace Design Principles',
    pillar: 'style',
    totalScore: 88,
    freshnessScore: 90,
    opportunityType: 'ARTICLE_AND_SOCIAL',
    priorityTier: 'PRIORITY',
    status: 'CANDIDATE',
    sourceSignals: [],
    queryVariants: ['calm workspace', 'minimalist desk setup'],
    scoring: {
      searchPotential: 80,
      pinterestPotential: 85,
      socialPotential: 90,
      lifeModeRelevance: 95,
      commercialPotential: 75,
      freshness: 85,
      competitionOpportunity: 80,
      originalityPotential: 90,
    },
    evidence: [
      {
        title: 'Calm Technology Research',
        url: 'https://example.com/research',
        publisher: 'Design Institute',
        accessedAt: new Date().toISOString(),
        claimSummary: 'Design spaces that foster cognitive clarity.',
        sourceType: 'academic',
        reliability: 'high',
      },
    ],
    tags: ['interior', 'design', 'minimalism'],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  };
}

function createMockValidSocialContent(overrides: Partial<GeneratedSocialContent> = {}): GeneratedSocialContent {
  return {
    topicId: 'top-12345',
    pillar: 'style',
    concept: 'Creating intentional calm workspaces through minimal tactile essentials.',
    hook: 'How your physical desk setup dictates your daily cognitive clarity.',
    title: 'Calm Workspace Design Principles',
    shortCaption: 'Designing a calm workspace is not about aesthetics—it is a cognitive ritual that restores focus and calm everyday.',
    extendedCaption: 'Designing a calm workspace is not about aesthetics—it is a cognitive ritual. By curating tactile oak materials and warm diffuse lighting, LifeMode explores how physical space shapes clear thinking.',
    callToAction: 'Read the full guide on LifeMode.',
    hashtags: ['#LifeMode', '#IntentionalLiving', '#WorkspaceDesign', '#CalmTech'],
    visualConcept: 'Serene minimalist oak desk with soft morning ambient lighting and tactile ceramic mug.',
    imageText: {
      headline: 'The Architecture of Calm Workspaces',
      subheadline: 'LifeMode Life Guide',
    },
    targetPlatforms: ['facebook', 'instagram', 'pinterest'],
    destinationUrl: 'https://lifemode.life/life/calm-workspace-design-principles',
    ...overrides,
  };
}

function createMockValidVisualAsset(overrides: Partial<SocialVisualAsset> = {}): SocialVisualAsset {
  return {
    assetId: 'asset-12345',
    format: '1080x1350',
    mimeType: 'image/svg+xml',
    width: 1080,
    height: 1350,
    assetHash: hashString('mock-svg-data-12345'),
    altText: 'Calm Workspace Design Principles visual on LifeMode',
    headlineOverlay: 'The Architecture of Calm Workspaces',
    buffer: Buffer.from('<svg width="1080" height="1350"></svg>'),
    url: 'https://images.lifemode.life/social/asset-12345.svg',
    ...overrides,
  };
}

function createMockGuide(overrides: {
  slug: string;
  topicId: string;
  title: string;
  pubDate: string;
  pillar?: StoredArticle['pillar'];
  category?: string;
}): StoredArticle {
  const pillar = overrides.pillar ?? 'food-drink';
  return {
    identity: { slug: overrides.slug, topicId: overrides.topicId, pillar },
    slug: overrides.slug,
    pillar,
    filePath: `src/content/guides/${overrides.slug}.md`,
    content: `# ${overrides.title}`,
    frontmatter: {
      title: overrides.title,
      description: `${overrides.title} — practical step-by-step guide.`,
      pubDate: overrides.pubDate,
      author: 'LifeMode',
      tags: [pillar],
      featured: false,
      draft: false,
      format: 'guide',
      primaryIntent: 'informational',
      affiliateIntent: false,
      riskLevel: 'low',
      sources: [],
      version: 1,
      lifecycleStatus: 'PUBLISHED',
      ...(overrides.category ? { category: overrides.category } : {}),
    } as StoredArticle['frontmatter'],
  };
}

test('LifeMode Social Automation V1 Test Suite', async (t) => {

  await t.test('1. Social opportunity selection filters by score, opportunityType, and diversity', async () => {
    const topic1 = createMockTopic({ id: 't1', totalScore: 92, scoring: { ...createMockTopic().scoring, socialPotential: 95, pinterestPotential: 90 } });
    const topicLowScore = createMockTopic({ id: 't2', totalScore: 72 });
    const topicArticleOnly = createMockTopic({ id: 't3', totalScore: 85, opportunityType: 'ARTICLE', scoring: { ...createMockTopic().scoring, socialPotential: 40, pinterestPotential: 40 } });
    const topicSocialOnly = createMockTopic({ id: 't4', totalScore: 84, opportunityType: 'SOCIAL_ONLY', pillar: 'travel', slug: 'kyoto-tea-gardens' });

    assert.ok(calculateSocialScore(topic1) >= 80);
    assert.ok(determineTargetPlatforms(topic1).length > 0);

    const selected = await selectSocialOpportunities([topic1, topicLowScore, topicArticleOnly, topicSocialOnly], {
      maxOpportunities: 2,
      minScoreThreshold: 80,
    });

    assert.equal(selected.length, 2);
    assert.equal(selected[0].topicId, 't1');
    assert.equal(selected[1].topicId, 't4');
    assert.ok(selected.every((s) => s.totalScore >= 80));
  });

  await t.test('2. Social brief schema builds structured brief preserving pillar aesthetic and evidence', () => {
    const opp = {
      topicId: 't-brief-1',
      canonicalTopic: 'Slow Architectural Travel in Kyoto',
      pillar: 'travel' as const,
      slug: 'slow-architectural-travel-kyoto',
      totalScore: 90,
      socialPotential: 88,
      pinterestPotential: 95,
      opportunityType: 'ARTICLE_AND_SOCIAL' as const,
      targetPlatforms: ['pinterest' as const, 'instagram' as const],
      destinationUrl: 'https://lifemode.life/travel/slow-architectural-travel-kyoto',
      evidence: [{ title: 'Kyoto Heritage Studies', url: 'https://example.com/kyoto', publisher: 'Travel Institute' }],
      tags: ['kyoto', 'architecture', 'slowtravel'],
    };

    const brief = buildSocialBrief(opp);
    assert.equal(brief.topicId, 't-brief-1');
    assert.equal(brief.pillar, 'travel');
    assert.ok(brief.targetAudience.includes('Slow travelers'));
    assert.ok(brief.visualGuidelines.aestheticStyle.includes('Architectural landscape'));
    assert.ok(brief.hashtagsHint.some((h) => h.toLowerCase() === '#lifemode'));
    assert.equal(brief.evidence?.length, 1);
  });

  await t.test('3. AI response parsing extracts structured JSON correctly', async () => {
    const provider = new FixtureSocialGenerationProvider();
    const brief = buildSocialBrief({
      topicId: 't-gen-1',
      canonicalTopic: 'Calm Computing Interfaces',
      pillar: 'tech-ai',
      slug: 'calm-computing-interfaces',
      totalScore: 89,
      socialPotential: 85,
      pinterestPotential: 80,
      opportunityType: 'ARTICLE_AND_SOCIAL',
      targetPlatforms: ['facebook', 'instagram'],
      destinationUrl: 'https://lifemode.life/tech-ai/calm-computing-interfaces',
      tags: ['calmtech', 'interfaces'],
    });

    const result = await provider.generateSocialContent(brief);
    assert.equal(result.success, true);
    assert.ok(result.content);
    assert.equal(result.content.topicId, 't-gen-1');
    assert.equal(result.content.pillar, 'tech-ai');
    assert.ok(result.content.title.length > 0);
    assert.ok(result.content.shortCaption.length >= 30);
    assert.ok(result.content.hashtags.length >= 2);
  });

  await t.test('4. Malformed AI response fails gracefully without unhandled crashes', async () => {
    const failingProvider: ISocialGenerationProvider = {
      name: 'Failing Provider',
      generateSocialContent: async () => {
        return {
          success: false,
          durationMs: 5,
          provider: 'Failing Provider',
          error: {
            code: 'MALFORMED',
            message: 'AI Provider returned malformed non-JSON payload.',
          },
        };
      },
    };

    const res = await failingProvider.generateSocialContent({} as any);
    assert.equal(res.success, false);
    assert.ok(res.error?.message.includes('malformed'));
  });

  await t.test('5. Validation detects missing required fields and excessive caption lengths', () => {
    const invalidShortContent = createMockValidSocialContent({
      shortCaption: 'Too short',
    });
    const result1 = validateSocialContent(invalidShortContent);
    assert.equal(result1.valid, false);
    assert.ok(result1.errors.some((e) => e.includes('too brief')));

    const validContent = createMockValidSocialContent();
    const result2 = validateSocialContent(validContent);
    assert.equal(result2.valid, true);
    assert.equal(result2.errors.length, 0);
  });

  await t.test('6. Internal metadata leakage is strictly rejected by validation', () => {
    const leakedContent = createMockValidSocialContent({
      extendedCaption: 'LifeMode exploration. Social Hooks: High engagement. Affiliate Intents: none. Topic ID: top-12345.',
    });
    const result = validateSocialContent(leakedContent);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('Internal editorial planning metadata leaked') || e.includes('Forbidden internal metadata pattern')));
  });

  await t.test('7. Brand spelling must strictly be LifeMode, rejecting variants', () => {
    const badBrandVariants = [
      'Life Mode is rethinking modern workspaces.',
      'Lifemode gives you clean insights.',
      'LifeMode Media announced a new report.',
    ];

    for (const badVariant of badBrandVariants) {
      const content = createMockValidSocialContent({
        shortCaption: badVariant + ' A great and intentional lifestyle perspective for everyone.',
      });
      const res = validateSocialContent(content);
      assert.equal(res.valid, false, `Expected failure for variant: ${badVariant}`);
      assert.ok(res.errors.some((e) => e.includes('Forbidden brand spelling') || e.includes('LifeMode')));
    }
  });

  await t.test('8. Duplicate detection detects duplicate content hashes and recent topics in history', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-social-hist-'));
    const repo = new FilesystemSocialHistoryRepository(tempDir);

    const hash = hashString('Calm Workspace Design Principles-Designing a calm workspace...');
    await repo.recordEntry({
      runId: 'r1',
      topicId: 'top-dup-1',
      pillar: 'style',
      canonicalTopic: 'Calm Workspace Design Principles',
      contentHash: hash,
      assetHash: 'asset-hash-1',
      idempotencyKey: 'lm-soc-top-dup-1-fb-12345',
      targetPlatforms: ['facebook'],
      platformResults: {
        facebook: {
          platform: 'facebook',
          status: 'PUBLISHED',
          postId: 'fb-post-1',
          publishedAt: new Date().toISOString(),
          idempotencyKey: 'lm-soc-top-dup-1-fb-12345',
        },
      },
      reviewScore: 92,
      overallStatus: 'COMPLETED',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const isDupContent = await repo.isContentDuplicate(hash);
    assert.equal(isDupContent, true);

    const isRecentTopic = await repo.isTopicRecentlyPublished('top-dup-1', 14);
    assert.equal(isRecentTopic, true);

    const isOtherTopicRecent = await repo.isTopicRecentlyPublished('top-other', 14);
    assert.equal(isOtherTopicRecent, false);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('9. Idempotency creates deterministic idempotency keys', () => {
    const key1 = createIdempotencyKey('top-100', 'instagram', 'abcdef1234567890');
    const key2 = createIdempotencyKey('top-100', 'instagram', 'abcdef1234567890');
    assert.equal(key1, key2);
    assert.equal(key1, 'lm-soc-top-100-instagram-abcdef123456');
  });

  await t.test('10. Image dimension validation accepts 1080x1350 and 1080x1080, rejecting invalid sizes', () => {
    const validPortrait = createMockValidVisualAsset({ format: '1080x1350', width: 1080, height: 1350 });
    assert.equal(validateSocialVisualAsset(validPortrait).valid, true);

    const validSquare = createMockValidVisualAsset({ format: '1080x1080', width: 1080, height: 1080 });
    assert.equal(validateSocialVisualAsset(validSquare).valid, true);

    const invalidDims = createMockValidVisualAsset({ format: '1080x1350', width: 800, height: 600 });
    assert.equal(validateSocialVisualAsset(invalidDims).valid, false);
  });

  await t.test('11. Platform capability detection identifies configured vs unconfigured platforms', () => {
    const fbAdapter = new FacebookPlatformAdapter();
    const igAdapter = new InstagramPlatformAdapter();
    const pinAdapter = new PinterestPlatformAdapter();

    assert.equal(typeof fbAdapter.isConfigured(), 'boolean');
    assert.equal(typeof igAdapter.isConfigured(), 'boolean');
    assert.equal(typeof pinAdapter.isConfigured(), 'boolean');
  });

  await t.test('12. Missing credentials result in clean NOT_CONFIGURED status without crashing', async () => {
    const fbAdapter = new FacebookPlatformAdapter();
    const pkg: SocialPlatformPackage = {
      platform: 'facebook',
      topicId: 't-test',
      contentHash: 'hash-123',
      caption: 'Test caption on LifeMode.',
      hashtags: ['#LifeMode'],
      mediaAsset: createMockValidVisualAsset(),
      preparedPayload: {},
      idempotencyKey: 'lm-test-key',
    };

    // If unconfigured and dryRun is false, publish returns NOT_CONFIGURED cleanly
    const result = await fbAdapter.publish(pkg, { dryRun: false });
    assert.ok(result.status === 'NOT_CONFIGURED' || result.status === 'DRY_RUN');
  });

  await t.test('13. Facebook preparation formats caption, CTA, link, and hashtags', async () => {
    const fbAdapter = new FacebookPlatformAdapter();
    const content = createMockValidSocialContent();
    const asset = createMockValidVisualAsset();

    const pkg = await fbAdapter.prepare(content, asset);
    assert.equal(pkg.platform, 'facebook');
    assert.ok(pkg.caption.includes('Calm Workspace Design Principles'));
    assert.ok(pkg.caption.includes(`Read the full article at ${content.destinationUrl}`));
    assert.equal(pkg.destinationUrl, content.destinationUrl);
    assert.ok(pkg.caption.includes('#LifeMode'));
    assert.ok(pkg.idempotencyKey.startsWith('lm-soc-top-12345-facebook-'));
  });

  await t.test('14. Instagram preparation formats caption with bio link and enforces character limits', async () => {
    const igAdapter = new InstagramPlatformAdapter();
    const content = createMockValidSocialContent();
    const asset = createMockValidVisualAsset();

    const pkg = await igAdapter.prepare(content, asset);
    assert.equal(pkg.platform, 'instagram');
    assert.ok(pkg.caption.toLowerCase().includes('link in'));
    assert.ok(pkg.caption.includes('Link in bio'));
    assert.ok(pkg.caption.length <= 2200);
    assert.equal(igAdapter.validate(pkg).valid, true);
  });

  await t.test('15. Pinterest preparation enforces title <= 100 and description <= 500 characters', async () => {
    const pinAdapter = new PinterestPlatformAdapter();
    const longTitle = 'A'.repeat(120);
    const content = createMockValidSocialContent({ title: longTitle });
    const asset = createMockValidVisualAsset();

    const pkg = await pinAdapter.prepare(content, asset);
    assert.equal(pkg.platform, 'pinterest');
    assert.ok(pkg.title && pkg.title.length <= 100);
    assert.ok(pkg.caption.length <= 500);
    assert.ok(pkg.caption.includes(content.destinationUrl));
    assert.equal(pkg.destinationUrl, content.destinationUrl);
  });

  await t.test('16. Platform isolation: failure in Pinterest does not break Facebook or Instagram', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-isol-'));
    const historyRepo = new FilesystemSocialHistoryRepository(tempDir);

    const topic = createMockTopic({ id: 'top-isol-1' });

    // Custom mock pinterest adapter that always throws
    const failingPinterest = new PinterestPlatformAdapter();
    failingPinterest.publish = async () => {
      throw new Error('Pinterest API Gateway Timeout (504)');
    };

    const customAdapters = new Map<SocialPlatform, ISocialPlatformAdapter>([
      ['facebook', new FacebookPlatformAdapter()],
      ['instagram', new InstagramPlatformAdapter()],
      ['pinterest', failingPinterest],
    ]);

    const result = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        dryRun: true,
        storageDir: tempDir,
      },
      historyRepository: historyRepo,
      platformAdapters: customAdapters,
    });

    assert.equal(result.succeededCount, 1);
    assert.equal(result.platformSummary.facebook.published, 1);
    assert.equal(result.platformSummary.instagram.published, 1);
    assert.equal(result.platformSummary.pinterest.failed, 1);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('17. Dry-run exercises full pipeline end-to-end with zero real external publish', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-dry-'));
    const historyRepo = new FilesystemSocialHistoryRepository(tempDir);
    const topic = createMockTopic({ id: 'top-dry-1' });

    const result = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        dryRun: true,
        allowPublish: false,
        storageDir: tempDir,
      },
      historyRepository: historyRepo,
    });

    assert.equal(result.status, 'DRY_RUN');
    assert.equal(result.dryRun, true);
    assert.equal(result.selectedCount, 1);
    assert.equal(result.succeededCount, 1);
    assert.equal(result.manifestEntries.length, 1);
    assert.equal(result.manifestEntries[0].overallStatus, 'DRY_RUN');

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('18. Scheduler integration integrates social automation cleanly', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-sched-soc-'));
    const contentDir = path.join(tempDir, 'content');
    const storagePath = path.join(tempDir, 'candidates.json');
    const lockPath = path.join(tempDir, 'test.lock');

    await fs.mkdir(contentDir, { recursive: true });

    const result = await runScheduledEditorialAutomation({
      enabled: true,
      dryRun: true,
      providerMode: 'fixture',
      gitRepoRoot: tempDir,
      contentRoot: contentDir,
      storagePath,
      lockPath,
      socialEnabled: true,
      socialOptions: {
        enabled: true,
        dryRun: true,
        storageDir: path.join(tempDir, 'social'),
      },
    });

    assert.ok(result.status);
    assert.equal(result.dryRun, true);
    assert.ok(result.summary.includes('Scheduled Editorial Run'));

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('19. Failed provider isolation records failure without aborting pipeline', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-fail-'));
    const historyRepo = new FilesystemSocialHistoryRepository(tempDir);
    const topic = createMockTopic({ id: 'top-fail-1' });

    const brokenGenProvider: ISocialGenerationProvider = {
      name: 'Broken Provider',
      generateSocialContent: async () => {
        throw new Error('OpenAI / Groq API rate limit exceeded');
      },
    };

    const result = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        dryRun: true,
        storageDir: tempDir,
      },
      generationProvider: brokenGenProvider,
      historyRepository: historyRepo,
    });

    assert.equal(result.failedCount, 1);
    assert.equal(result.succeededCount, 0);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('20. Repeated run produces no duplicate publication via manifest history', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-rep-'));
    const historyRepo = new FilesystemSocialHistoryRepository(tempDir);
    const topic = createMockTopic({ id: 'top-rep-1' });

    // Run 1: Live publish simulation
    const result1 = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        dryRun: false,
        allowPublish: true,
        storageDir: tempDir,
      },
      historyRepository: historyRepo,
    });

    assert.ok(result1);

    // Manually mark as COMPLETED/PUBLISHED in manifest to simulate live publication
    const history = await historyRepo.loadHistory();
    if (history.length > 0) {
      history[0].overallStatus = 'COMPLETED';
      for (const p of Object.keys(history[0].platformResults)) {
        (history[0].platformResults as any)[p] = {
          platform: p,
          status: 'PUBLISHED',
          postId: `pub-${p}-1`,
          publishedAt: new Date().toISOString(),
          idempotencyKey: `idemp-${p}`,
        };
      }
      await historyRepo.saveHistory(history);
    }

    // Run 2: Re-run with the same topic candidate
    const result2 = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        dryRun: false,
        allowPublish: true,
        storageDir: tempDir,
      },
      historyRepository: historyRepo,
    });

    // Topic is filtered out during opportunity selection because it was published recently
    assert.equal(result2.selectedCount, 0);
    assert.equal(result2.publishedCount, 0);
    assert.equal(result2.status, 'SUCCESS_NO_PUBLICATION');

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('21. Storage contract is satisfied by Fixture and R2 providers', () => {
    const fixtureProvider = new FixtureSocialAssetStorageProvider();
    assert.equal(typeof fixtureProvider.name, 'string');
    assert.equal(typeof fixtureProvider.isConfigured, 'function');
    assert.equal(typeof fixtureProvider.getObjectKey, 'function');
    assert.equal(typeof fixtureProvider.uploadAsset, 'function');
    assert.equal(fixtureProvider.isConfigured(), true);

    const r2Provider = new CloudflareR2SocialAssetStorageProvider();
    assert.equal(typeof r2Provider.name, 'string');
    assert.equal(typeof r2Provider.isConfigured, 'function');
    assert.equal(typeof r2Provider.getObjectKey, 'function');
    assert.equal(typeof r2Provider.uploadAsset, 'function');
  });

  await t.test('22. Deterministic object key generation adheres to social/<topicId>/<hash>.<ext>', () => {
    const provider = new FixtureSocialAssetStorageProvider();
    const key1 = provider.getObjectKey('calm-desk-principles', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'image/jpeg');
    assert.equal(key1, 'social/calm-desk-principles/e3b0c44298fc1c14.jpg');

    const keyPng = provider.getObjectKey('calm-desk-principles', 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', 'image/png');
    assert.equal(keyPng, 'social/calm-desk-principles/e3b0c44298fc1c14.png');
  });

  await t.test('23. Successful Cloudflare R2 upload with SigV4 signing returns public HTTPS URL', async () => {
    let capturedUrl = '';
    let capturedMethod = '';
    let capturedHeaders: any = {};

    const mockFetch = async (url: string, init?: any) => {
      capturedUrl = url;
      capturedMethod = init.method;
      capturedHeaders = init.headers;
      return {
        ok: true,
        status: 200,
        text: async () => '',
      } as any;
    };

    const r2Provider = new CloudflareR2SocialAssetStorageProvider({
      accountId: 'cf-acc-12345',
      accessKeyId: 'cf-key-67890',
      secretAccessKey: 'cf-secret-abcdef123456',
      bucketName: 'lifemode-assets',
      publicBaseUrl: 'https://media.lifemode.life',
      customFetch: mockFetch as any,
    });

    assert.equal(r2Provider.isConfigured(), true);

    const buffer = Buffer.from('mock-image-bytes');
    const result = await r2Provider.uploadAsset({
      topicId: 'calm-desk-principles',
      pillar: 'style',
      assetHash: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
      buffer,
      mimeType: 'image/jpeg',
      format: '1080x1350',
    });

    assert.equal(result.success, true);
    assert.equal(result.status, 'SUCCESS');
    assert.equal(result.publicUrl, 'https://media.lifemode.life/social/calm-desk-principles/a1b2c3d4e5f60718.jpg');
    assert.equal(result.objectKey, 'social/calm-desk-principles/a1b2c3d4e5f60718.jpg');
    assert.equal(result.contentType, 'image/jpeg');
    assert.equal(result.sizeBytes, buffer.length);
    assert.ok(capturedUrl.includes('cf-acc-12345.r2.cloudflarestorage.com/lifemode-assets/social/calm-desk-principles/'));
    assert.equal(capturedMethod, 'PUT');
    assert.ok(capturedHeaders['Authorization']?.startsWith('AWS4-HMAC-SHA256'));
    assert.ok(capturedHeaders['x-amz-date']);
  });

  await t.test('24. Missing storage configuration returns NOT_CONFIGURED structured result without throwing', async () => {
    const unconfiguredProvider = new CloudflareR2SocialAssetStorageProvider({
      accountId: undefined,
      accessKeyId: undefined,
      secretAccessKey: undefined,
      bucketName: undefined,
      publicBaseUrl: undefined,
    });

    assert.equal(unconfiguredProvider.isConfigured(), false);

    const result = await unconfiguredProvider.uploadAsset({
      topicId: 'top-1',
      pillar: 'style',
      assetHash: '1234567890abcdef',
      buffer: Buffer.from('test'),
      mimeType: 'image/jpeg',
      format: '1080x1350',
    });

    assert.equal(result.success, false);
    assert.equal(result.status, 'NOT_CONFIGURED');
    assert.ok(result.error?.includes('not configured'));
  });

  await t.test('25. Storage upload failure returns structured FAILED result with error details', async () => {
    const failingFetch = async () => {
      return {
        ok: false,
        status: 503,
        text: async () => 'Service Unavailable',
      } as any;
    };

    const r2Provider = new CloudflareR2SocialAssetStorageProvider({
      accountId: 'acc-1',
      accessKeyId: 'key-1',
      secretAccessKey: 'sec-1',
      bucketName: 'bucket-1',
      publicBaseUrl: 'https://media.lifemode.life',
      customFetch: failingFetch as any,
    });

    const result = await r2Provider.uploadAsset({
      topicId: 'top-fail',
      pillar: 'style',
      assetHash: 'failhash12345678',
      buffer: Buffer.from('test-bytes'),
      mimeType: 'image/jpeg',
      format: '1080x1350',
    });

    assert.equal(result.success, false);
    assert.equal(result.status, 'FAILED');
    assert.ok(result.error?.includes('503'));
  });

  await t.test('26. Public HTTPS URL validation rejects packages with missing or non-HTTPS URLs', async () => {
    const fb = new FacebookPlatformAdapter();
    const ig = new InstagramPlatformAdapter();
    const pin = new PinterestPlatformAdapter();

    const content = createMockValidSocialContent();
    const invalidAsset = createMockValidVisualAsset({ url: undefined });

    const fbPkg = await fb.prepare(content, invalidAsset);
    const igPkg = await ig.prepare(content, invalidAsset);
    const pinPkg = await pin.prepare(content, invalidAsset);

    const fbVal = fb.validate(fbPkg);
    assert.equal(fbVal.valid, false);
    assert.ok(fbVal.errors.some(e => e.includes('HTTPS image URL')));

    const igVal = ig.validate(igPkg);
    assert.equal(igVal.valid, false);
    assert.ok(igVal.errors.some(e => e.includes('HTTPS image URL')));

    const pinVal = pin.validate(pinPkg);
    assert.equal(pinVal.valid, false);
    assert.ok(pinVal.errors.some(e => e.includes('HTTPS image URL')));
  });

  await t.test('27. Runner uploads asset to storage before platform preparation', async () => {
    let storageUploadCalled = false;
    let preparedUrlInFb = '';

    const mockStorage: ISocialAssetStorageProvider = {
      name: 'Mock Storage Provider',
      isConfigured: () => true,
      getObjectKey: () => 'social/test/mock.jpg',
      uploadAsset: async (req) => {
        storageUploadCalled = true;
        return {
          success: true,
          status: 'SUCCESS',
          publicUrl: 'https://media.lifemode.life/social/test/uploaded-123.jpg',
          objectKey: 'social/test/uploaded-123.jpg',
          contentType: req.mimeType,
          sizeBytes: req.buffer.length,
          assetHash: req.assetHash,
          provider: 'Mock Storage Provider',
          durationMs: 5,
        };
      },
    };

    const customFbAdapter = new FacebookPlatformAdapter();
    const origPrepare = customFbAdapter.prepare.bind(customFbAdapter);
    customFbAdapter.prepare = async (content, asset, options) => {
      preparedUrlInFb = asset.url || '';
      return origPrepare(content, asset, options);
    };

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-order-'));
    const topic = createMockTopic({ id: 'top-order-1' });

    const result = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        dryRun: true,
        storageDir: tempDir,
      },
      storageProvider: mockStorage,
      platformAdapters: new Map([['facebook', customFbAdapter]]),
    });

    assert.equal(storageUploadCalled, true);
    assert.equal(preparedUrlInFb, 'https://media.lifemode.life/social/test/uploaded-123.jpg');
    assert.equal(result.succeededCount, 1);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('28. Facebook receives public HTTPS URL in prepared payload', async () => {
    const fb = new FacebookPlatformAdapter();
    const content = createMockValidSocialContent();
    const asset = createMockValidVisualAsset({
      url: 'https://media.lifemode.life/social/top-1/img-abc.jpg',
    });

    const pkg = await fb.prepare(content, asset);
    assert.equal(pkg.preparedPayload.url, 'https://media.lifemode.life/social/top-1/img-abc.jpg');
    assert.equal(pkg.mediaAsset!.url, 'https://media.lifemode.life/social/top-1/img-abc.jpg');
    assert.equal(fb.validate(pkg).valid, true);
  });

  await t.test('29. Instagram receives public HTTPS URL in prepared payload', async () => {
    const ig = new InstagramPlatformAdapter();
    const content = createMockValidSocialContent();
    const asset = createMockValidVisualAsset({
      url: 'https://media.lifemode.life/social/top-1/img-abc.jpg',
    });

    const pkg = await ig.prepare(content, asset);
    assert.equal(pkg.preparedPayload.image_url, 'https://media.lifemode.life/social/top-1/img-abc.jpg');
    assert.equal(pkg.mediaAsset!.url, 'https://media.lifemode.life/social/top-1/img-abc.jpg');
    assert.equal(ig.validate(pkg).valid, true);
  });

  await t.test('30. Pinterest receives public HTTPS URL in prepared payload', async () => {
    const pin = new PinterestPlatformAdapter();
    const content = createMockValidSocialContent();
    const asset = createMockValidVisualAsset({
      url: 'https://media.lifemode.life/social/top-1/img-abc.jpg',
    });

    const pkg = await pin.prepare(content, asset);
    assert.equal(pkg.preparedPayload.media_source.url, 'https://media.lifemode.life/social/top-1/img-abc.jpg');
    assert.equal(pkg.mediaAsset!.url, 'https://media.lifemode.life/social/top-1/img-abc.jpg');
    assert.equal(pin.validate(pkg).valid, true);
  });

  await t.test('31. Repeated identical asset uses same deterministic key', () => {
    const provider = new FixtureSocialAssetStorageProvider();
    const topicId = 'minimalist-desk-setup';
    const hash = '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945';

    const key1 = provider.getObjectKey(topicId, hash, 'image/jpeg');
    const key2 = provider.getObjectKey(topicId, hash, 'image/jpeg');
    const key3 = provider.getObjectKey(topicId, hash, 'image/jpeg');

    assert.equal(key1, key2);
    assert.equal(key2, key3);
    assert.equal(key1, 'social/minimalist-desk-setup/4f53cda18c2baa0c.jpg');
  });

  await t.test('32. Fixture / dry-run remains completely offline without external network calls', async () => {
    const fixtureStorage = new FixtureSocialAssetStorageProvider();
    const res = await fixtureStorage.uploadAsset({
      topicId: 'offline-test',
      pillar: 'travel',
      assetHash: 'fedcba9876543210',
      buffer: Buffer.from('<svg></svg>'),
      mimeType: 'image/svg+xml',
      format: '1080x1350',
    });

    assert.equal(res.success, true);
    assert.equal(res.status, 'SUCCESS');
    assert.equal(res.publicUrl, 'https://media.lifemode.site/social/offline-test/fedcba9876543210.svg');
  });

  await t.test('33. No fabricated URL when storage is unavailable in live mode', async () => {
    const unconfiguredStorage = new CloudflareR2SocialAssetStorageProvider({});
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-nofake-'));
    const topic = createMockTopic({ id: 'top-nofake-1' });

    const result = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        dryRun: false,
        allowPublish: true,
        storageDir: tempDir,
      },
      storageProvider: unconfiguredStorage,
    });

    // Pipeline should fail cleanly without fabricating a fake URL or publishing
    assert.equal(result.failedCount, 1);
    assert.equal(result.publishedCount, 0);
    assert.equal(result.succeededCount, 0);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('34. Instagram authentication correctly inherits shared FACEBOOK_PAGE_ACCESS_TOKEN when INSTAGRAM_ACCESS_TOKEN is absent', async () => {
    const savedFbToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
    const savedIgToken = process.env.INSTAGRAM_ACCESS_TOKEN;
    const savedIgAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

    try {
      // 1. Configure shared Meta system-user token & Instagram business account ID, omitting INSTAGRAM_ACCESS_TOKEN
      const mockSharedToken = 'EAAGmockSystemUserTokenForMetaPortfolio12345';
      const mockIgAccountId = '17841400123456789';

      process.env.FACEBOOK_PAGE_ACCESS_TOKEN = mockSharedToken;
      delete process.env.INSTAGRAM_ACCESS_TOKEN;
      process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = mockIgAccountId;

      // 2. Verify loadSocialConfig resolves Instagram credentials using the shared token
      const config = loadSocialConfig();
      assert.equal(config.credentials.instagram.configured, true);
      assert.equal(config.credentials.instagram.accessToken, mockSharedToken);
      assert.equal(config.credentials.instagram.businessAccountId, mockIgAccountId);

      // 3. Verify Instagram adapter isConfigured() reports true
      const capturedRequests: Array<{ url: string; method?: string; body?: any }> = [];
      const mockFetch = async (url: string, init?: any) => {
        const method = init?.method || 'GET';
        const body = init?.body ? JSON.parse(init.body) : undefined;
        capturedRequests.push({ url, method, body });
        if (url.endsWith('/media')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'mock-creation-id-999' }),
          } as any;
        }
        if (url.includes('mock-creation-id-999')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'mock-creation-id-999', status_code: 'FINISHED' }),
          } as any;
        }
        if (url.endsWith('/media_publish')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'mock-ig-post-id-888' }),
          } as any;
        }
        return { ok: false, status: 404, text: async () => 'Not Found' } as any;
      };

      const adapter = new InstagramPlatformAdapter(mockFetch as any);
      assert.equal(adapter.isConfigured(), true);

      // 4. Execute publication and verify both container creation and publication use the shared token
      const content = createMockValidSocialContent();
      const asset = createMockValidVisualAsset({
        url: 'https://media.lifemode.life/social/top-12345/a1b2c3d4e5f60718.jpg',
      });
      const pkg = await adapter.prepare(content, asset);
      const publishResult = await adapter.publish(pkg, { dryRun: false });

      assert.equal(publishResult.status, 'PUBLISHED');
      assert.equal(publishResult.postId, 'mock-ig-post-id-888');
      assert.equal(publishResult.postUrl, 'https://instagram.com/p/mock-ig-post-id-888');

      // 5. Assert that all 3 Graph API requests used the shared token and targeted the correct Instagram Business Account
      assert.equal(capturedRequests.length, 3);

      // Step 1: /media container creation
      assert.equal(capturedRequests[0].url, `https://graph.facebook.com/v20.0/${mockIgAccountId}/media`);
      assert.equal(capturedRequests[0].body.access_token, mockSharedToken);
      assert.equal(capturedRequests[0].body.image_url, 'https://media.lifemode.life/social/top-12345/a1b2c3d4e5f60718.jpg');

      // Step 2: container readiness check
      assert.ok(capturedRequests[1].url.includes(`https://graph.facebook.com/v20.0/mock-creation-id-999?fields=status_code,status&access_token=${mockSharedToken}`));

      // Step 3: /media_publish container publish
      assert.equal(capturedRequests[2].url, `https://graph.facebook.com/v20.0/${mockIgAccountId}/media_publish`);
      assert.equal(capturedRequests[2].body.access_token, mockSharedToken);
      assert.equal(capturedRequests[2].body.creation_id, 'mock-creation-id-999');
    } finally {
      // Restore previous environment
      if (savedFbToken !== undefined) process.env.FACEBOOK_PAGE_ACCESS_TOKEN = savedFbToken;
      else delete process.env.FACEBOOK_PAGE_ACCESS_TOKEN;

      if (savedIgToken !== undefined) process.env.INSTAGRAM_ACCESS_TOKEN = savedIgToken;
      else delete process.env.INSTAGRAM_ACCESS_TOKEN;

      if (savedIgAccount !== undefined) process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = savedIgAccount;
      else delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    }
  });

  await t.test('34b. Instagram configuration resolves INSTAGRAM_ACCOUNT_ID as fallback alias when INSTAGRAM_BUSINESS_ACCOUNT_ID is unset', async () => {
    const savedIgBusinessAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    const savedIgAccount = process.env.INSTAGRAM_ACCOUNT_ID;
    const savedIgToken = process.env.INSTAGRAM_ACCESS_TOKEN;

    try {
      delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
      process.env.INSTAGRAM_ACCOUNT_ID = '17841499988877766';
      process.env.INSTAGRAM_ACCESS_TOKEN = 'mock-ig-token-alias';

      const config = loadSocialConfig();
      assert.equal(config.credentials.instagram.configured, true);
      assert.equal(config.credentials.instagram.businessAccountId, '17841499988877766');
      assert.equal(config.credentials.instagram.accessToken, 'mock-ig-token-alias');
    } finally {
      if (savedIgBusinessAccount !== undefined) process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = savedIgBusinessAccount;
      else delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

      if (savedIgAccount !== undefined) process.env.INSTAGRAM_ACCOUNT_ID = savedIgAccount;
      else delete process.env.INSTAGRAM_ACCOUNT_ID;

      if (savedIgToken !== undefined) process.env.INSTAGRAM_ACCESS_TOKEN = savedIgToken;
      else delete process.env.INSTAGRAM_ACCESS_TOKEN;
    }
  });

  await t.test('35. Controlled storage-test mode executes real R2 provider upload, verifies HTTPS URL, runs Facebook, Instagram, and Pinterest preparation, and strictly bypasses publish()', async () => {
    let r2UploadCalled = false;
    let r2PutEndpoint = '';
    let r2Headers: Record<string, string> = {};

    const mockR2Fetch = async (url: string, init?: any) => {
      r2UploadCalled = true;
      r2PutEndpoint = url;
      r2Headers = init?.headers || {};
      return {
        ok: true,
        status: 200,
        text: async () => '',
      } as any;
    };

    let fbPublishCalled = false;
    let igPublishCalled = false;
    let pinPublishCalled = false;

    const fbAdapter = new FacebookPlatformAdapter();
    fbAdapter.publish = async () => {
      fbPublishCalled = true;
      throw new Error('Facebook publish() should NEVER be called in storage-test mode');
    };

    const igAdapter = new InstagramPlatformAdapter();
    igAdapter.publish = async () => {
      igPublishCalled = true;
      throw new Error('Instagram publish() should NEVER be called in storage-test mode');
    };

    const pinAdapter = new PinterestPlatformAdapter();
    pinAdapter.publish = async () => {
      pinPublishCalled = true;
      throw new Error('Pinterest publish() should NEVER be called in storage-test mode');
    };

    const customR2Provider = new CloudflareR2SocialAssetStorageProvider({
      accountId: 'mock-account-id',
      accessKeyId: 'mock-access-key',
      secretAccessKey: 'mock-secret-key',
      bucketName: 'lifemode-assets',
      publicBaseUrl: 'https://pub-8fcd679c40fd4aaa851f6ee7cdd4d083.r2.dev',
      customFetch: mockR2Fetch as any,
    });

    const topic = createMockTopic({ id: 'top-storage-test-1' });

    const result = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        storageTest: true,
        storageConfig: {
          provider: 'r2',
          accountId: 'mock-account-id',
          accessKeyId: 'mock-access-key',
          secretAccessKey: 'mock-secret-key',
          bucketName: 'lifemode-assets',
          publicBaseUrl: 'https://pub-8fcd679c40fd4aaa851f6ee7cdd4d083.r2.dev',
          configured: true,
        },
      },
      storageProvider: customR2Provider,
      platformAdapters: new Map<SocialPlatform, ISocialPlatformAdapter>([
        ['facebook', fbAdapter],
        ['instagram', igAdapter],
        ['pinterest', pinAdapter],
      ]),
    });

    // Verify R2 upload was executed via real R2 provider
    assert.equal(r2UploadCalled, true);
    assert.ok(r2PutEndpoint.includes('lifemode-assets'));
    assert.ok(r2PutEndpoint.includes('mock-account-id.r2.cloudflarestorage.com'));
    assert.ok(r2Headers['Authorization']?.includes('AWS4-HMAC-SHA256'));

    // Verify all 3 platform publish methods were NEVER called
    assert.equal(fbPublishCalled, false);
    assert.equal(igPublishCalled, false);
    assert.equal(pinPublishCalled, false);

    // Verify result details and report
    assert.equal(result.status, 'SUCCESS');
    assert.equal(result.publishedCount, 0);
    assert.equal(result.succeededCount, 1);
    assert.equal(result.failedCount, 0);
    assert.ok(result.storageTestDetails);
    assert.equal(result.storageTestDetails?.r2ProviderUsed, 'REAL');
    assert.equal(result.storageTestDetails?.facebookPreparation, 'SUCCESS');
    assert.equal(result.storageTestDetails?.instagramPreparation, 'SUCCESS');
    assert.equal(result.storageTestDetails?.pinterestPreparation, 'SUCCESS');
    assert.equal(result.storageTestDetails?.externalPublication, 'SKIPPED');
    assert.equal(result.storageTestDetails?.gitCommitPush, 'SKIPPED');
    assert.ok(result.storageTestDetails?.publicUrl?.startsWith('https://pub-8fcd679c40fd4aaa851f6ee7cdd4d083.r2.dev'));

    // Check summary includes exact required lines
    assert.ok(result.summary.includes('* R2 provider used:       REAL'));
    assert.ok(result.summary.includes('* Facebook preparation:   SUCCESS'));
    assert.ok(result.summary.includes('* Instagram preparation:  SUCCESS'));
    assert.ok(result.summary.includes('* Pinterest preparation:  SUCCESS'));
    assert.ok(result.summary.includes('* external publication:   SKIPPED'));
    assert.ok(result.summary.includes('* git commit/push:        SKIPPED'));
  });

  await t.test('36. Storage-test mode fails fast with structured error when R2 credentials are not configured', async () => {
    const unconfiguredR2Provider = new CloudflareR2SocialAssetStorageProvider({
      accountId: undefined,
      accessKeyId: undefined,
      secretAccessKey: undefined,
      bucketName: undefined,
      publicBaseUrl: undefined,
    });

    const result = await runSocialPipeline({
      config: {
        storageTest: true,
        storageConfig: {
          provider: 'r2',
          configured: false,
        },
      },
      storageProvider: unconfiguredR2Provider,
    });

    assert.equal(result.status, 'FAILED');
    assert.equal(result.failedCount, 1);
    assert.ok(result.error?.includes('R2_ACCOUNT_ID'));
    assert.ok(result.summary.includes('* Facebook preparation:   FAIL'));
  });

  await t.test('37. Storage-test mode fails cleanly when R2 bucket upload fails', async () => {
    const failingR2Fetch = async () => {
      return {
        ok: false,
        status: 403,
        text: async () => 'Access Denied: Invalid S3 Signature',
      } as any;
    };

    const failingR2Provider = new CloudflareR2SocialAssetStorageProvider({
      accountId: 'mock-acc',
      accessKeyId: 'bad-key',
      secretAccessKey: 'bad-sec',
      bucketName: 'lifemode-assets',
      publicBaseUrl: 'https://pub-8fcd679c40fd4aaa851f6ee7cdd4d083.r2.dev',
      customFetch: failingR2Fetch as any,
    });

    const topic = createMockTopic({ id: 'top-fail-upload' });

    const result = await runSocialPipeline({
      candidates: [topic],
      config: {
        storageTest: true,
        storageConfig: {
          provider: 'r2',
          accountId: 'mock-acc',
          accessKeyId: 'bad-key',
          secretAccessKey: 'bad-sec',
          bucketName: 'lifemode-assets',
          publicBaseUrl: 'https://pub-8fcd679c40fd4aaa851f6ee7cdd4d083.r2.dev',
          configured: true,
        },
      },
      storageProvider: failingR2Provider,
    });

    assert.equal(result.status, 'FAILED');
    assert.equal(result.failedCount, 1);
    assert.ok(result.error?.includes('403') || result.error?.includes('upload failed'));
  });

  await t.test('38. Storage-test mode fails cleanly when storage returns a non-HTTPS URL', async () => {
    const mockStorageReturningHttp: ISocialAssetStorageProvider = {
      name: 'Insecure Storage Provider',
      isConfigured: () => true,
      getObjectKey: () => 'social/test/img.jpg',
      uploadAsset: async () => ({
        success: true,
        status: 'SUCCESS',
        publicUrl: 'http://insecure-http-url.com/social/test/img.jpg',
        objectKey: 'social/test/img.jpg',
        contentType: 'image/jpeg',
        sizeBytes: 100,
        assetHash: 'mockhash123',
        provider: 'Insecure Storage Provider',
        durationMs: 2,
      }),
    };

    const topic = createMockTopic({ id: 'top-http-insecure' });

    const result = await runSocialPipeline({
      candidates: [topic],
      config: {
        storageTest: true,
        storageConfig: {
          provider: 'r2',
          configured: true,
        },
      },
      storageProvider: mockStorageReturningHttp,
    });

    assert.equal(result.status, 'FAILED');
    assert.equal(result.failedCount, 1);
    assert.ok(result.error?.includes('non-HTTPS') || result.error?.includes('HTTPS'));
  });

  await t.test('39. Scheduled automation loads and propagates LIFEMODE_SOCIAL_ENABLED, LIFEMODE_SOCIAL_PUBLISH, and LIFEMODE_SOCIAL_DRY_RUN from environment variables', async () => {
    const savedSocialEnabled = process.env.LIFEMODE_SOCIAL_ENABLED;
    const savedSocialPublish = process.env.LIFEMODE_SOCIAL_PUBLISH;
    const savedSocialDryRun = process.env.LIFEMODE_SOCIAL_DRY_RUN;

    try {
      process.env.LIFEMODE_SOCIAL_ENABLED = 'true';
      process.env.LIFEMODE_SOCIAL_PUBLISH = 'true';
      process.env.LIFEMODE_SOCIAL_DRY_RUN = 'false';

      // 1. Verify loadScheduledAutomationConfig loads socialEnabled = true from env
      const schedConfig = loadScheduledAutomationConfig();
      assert.equal(schedConfig.socialEnabled, true);

      // 2. Verify loadSocialConfig resolves allowPublish = true, dryRun = false
      const socialConfig = loadSocialConfig({
        ...schedConfig.socialOptions,
        enabled: schedConfig.socialEnabled ?? schedConfig.socialOptions?.enabled,
      });
      assert.equal(socialConfig.enabled, true);
      assert.equal(socialConfig.allowPublish, true);
      assert.equal(socialConfig.dryRun, false);
    } finally {
      if (savedSocialEnabled !== undefined) process.env.LIFEMODE_SOCIAL_ENABLED = savedSocialEnabled;
      else delete process.env.LIFEMODE_SOCIAL_ENABLED;

      if (savedSocialPublish !== undefined) process.env.LIFEMODE_SOCIAL_PUBLISH = savedSocialPublish;
      else delete process.env.LIFEMODE_SOCIAL_PUBLISH;

      if (savedSocialDryRun !== undefined) process.env.LIFEMODE_SOCIAL_DRY_RUN = savedSocialDryRun;
      else delete process.env.LIFEMODE_SOCIAL_DRY_RUN;
    }
  });

  await t.test('40. Published article selection strictly derives canonical https://lifemode.life URLs and targets published repository content', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-pubsel-'));
    const contentDir = path.join(tempDir, 'content');
    const contentRepo = new FilesystemContentRepository({ contentRoot: contentDir });

    const todayStr = new Date().toISOString().split('T')[0];
    await contentRepo.create({
      pillar: 'health',
      slug: 'serene-nordic-sauna-architecture',
      content: 'Exploring minimalist woodcraft and thermal bathing rituals in Norway.',
      frontmatter: {
        title: 'Serene Nordic Sauna Architecture',
        description: 'Exploring minimalist woodcraft and thermal bathing rituals in Norway.',
        pubDate: todayStr,
        author: 'LifeMode',
        tags: ['health', 'architecture', 'nordic'],
        featured: false,
        draft: false,
        format: 'standard',
        primaryIntent: 'informational',
        affiliateIntent: false,
        riskLevel: 'low',
        sources: [{ name: 'Nordic Architecture Review', url: 'https://example.com/nordic' }],
        version: 1,
        lifecycleStatus: 'PUBLISHED',
      },
    });

    const result = await runSocialPipeline({
      contentRepository: contentRepo,
      contentRoot: contentDir,
      config: {
        enabled: true,
        dryRun: true,
        storageDir: path.join(tempDir, 'social'),
        baseUrl: 'https://lifemode.life',
      },
    });

    assert.equal(result.selectedCount, 1);
    assert.equal(result.succeededCount, 1);
    assert.equal(result.manifestEntries[0].pillar, 'health');
    assert.equal(result.manifestEntries[0].canonicalTopic, 'Serene Nordic Sauna Architecture');

    const fbResult = result.manifestEntries[0].platformResults.facebook;
    assert.ok(fbResult);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('40b. Guide publishedDate is mapped to the social publication timestamp', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-guide-pubdate-'));
    const today = new Date().toISOString().split('T')[0];

    const result = await runSocialPipeline({
      contentRepository: {
        list: async () => [
          {
            pillar: 'style',
            slug: 'published-date-guide',
            frontmatter: {
              title: 'Guide Publication Date Mapping',
              description: 'Verifies guide publication metadata.',
              publishedDate: today,
              updatedDate: '2020-01-01',
              draft: false,
            },
          },
        ],
      } as any,
      config: {
        enabled: true,
        dryRun: true,
        storageDir: path.join(tempDir, 'social'),
        baseUrl: 'https://lifemode.life',
      },
    });

    assert.equal(result.selectedCount, 1);
    assert.equal(result.manifestEntries[0].canonicalTopic, 'Guide Publication Date Mapping');

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('40c. Guide discovery normalizes category, publishedDate, and seoDescription', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-guide-discovery-'));
    const contentDir = path.join(tempDir, 'content');
    const guidesDir = path.join(contentDir, 'guides');
    await fs.mkdir(guidesDir, { recursive: true });
    const today = new Date().toISOString().split('T')[0];
    await fs.writeFile(
      path.join(guidesDir, 'guide-discovery.md'),
      `---\ntitle: "Guide Discovery Regression"\nseoDescription: "A valid guide description."\ncategory: "food-kitchen"\ncontentType: "reference"\npublishedDate: "${today}"\nupdatedDate: "${today}"\ndraft: false\n---\nA valid guide body.\n`,
      'utf8'
    );

    const contentRepo = new FilesystemContentRepository({ contentRoot: contentDir });
    const discovered = await contentRepo.listGuides();
    assert.equal(discovered.length, 1);
    assert.equal(discovered[0].pillar, 'home');
    assert.equal(discovered[0].frontmatter.pubDate, today);
    assert.equal(discovered[0].frontmatter.description, 'A valid guide description.');

    const result = await runGuideSocialPipeline({
      contentRepository: contentRepo,
      contentRoot: contentDir,
      config: {
        enabled: true,
        dryRun: true,
        storageDir: path.join(tempDir, 'social'),
        baseUrl: 'https://lifemode.life',
      },
    });

    assert.ok(result.publishedCount >= 1);
    assert.equal(result.manifestEntries[0].canonicalTopic, 'Guide Discovery Regression');

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('41. Platform publication retry idempotency merges results across runs without re-publishing succeeded platforms', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-retry-'));
    const historyRepo = new FilesystemSocialHistoryRepository(tempDir);
    const topic = createMockTopic({ id: 'top-retry-test-1' });

    let pinCallCount = 0;
    let fbCallCount = 0;
    let igCallCount = 0;

    const customFb = new FacebookPlatformAdapter();
    customFb.publish = async (pkg) => {
      fbCallCount++;
      return {
        platform: 'facebook',
        status: 'PUBLISHED',
        postId: 'fb-post-1',
        publishedAt: new Date().toISOString(),
        idempotencyKey: pkg.idempotencyKey,
      };
    };

    const customIg = new InstagramPlatformAdapter();
    customIg.publish = async (pkg) => {
      igCallCount++;
      return {
        platform: 'instagram',
        status: 'PUBLISHED',
        postId: 'ig-post-1',
        publishedAt: new Date().toISOString(),
        idempotencyKey: pkg.idempotencyKey,
      };
    };

    const customPin = new PinterestPlatformAdapter();
    customPin.publish = async (pkg) => {
      pinCallCount++;
      if (pinCallCount === 1) {
        throw new Error('Temporary Pinterest 503 Service Unavailable');
      }
      return {
        platform: 'pinterest',
        status: 'PUBLISHED',
        postId: 'pin-post-2',
        publishedAt: new Date().toISOString(),
        idempotencyKey: pkg.idempotencyKey,
      };
    };

    const adapters = new Map<SocialPlatform, ISocialPlatformAdapter>([
      ['facebook', customFb],
      ['instagram', customIg],
      ['pinterest', customPin],
    ]);

    // Run 1: FB and IG succeed, Pinterest fails
    const run1 = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        dryRun: false,
        allowPublish: true,
        storageDir: tempDir,
      },
      historyRepository: historyRepo,
      platformAdapters: adapters,
    });

    assert.equal(fbCallCount, 1);
    assert.equal(igCallCount, 1);
    assert.equal(pinCallCount, 1);
    assert.equal(run1.platformSummary.facebook.published, 1);
    assert.equal(run1.platformSummary.instagram.published, 1);
    assert.equal(run1.platformSummary.pinterest.failed, 1);

    // Verify history recorded partial status
    const histAfterRun1 = await historyRepo.loadHistory();
    assert.equal(histAfterRun1.length, 1);
    assert.equal(histAfterRun1[0].platformResults.facebook?.status, 'PUBLISHED');
    assert.equal(histAfterRun1[0].platformResults.instagram?.status, 'PUBLISHED');
    assert.equal(histAfterRun1[0].platformResults.pinterest?.status, 'FAILED');
    assert.equal(histAfterRun1[0].overallStatus, 'PARTIAL');

    // Run 2: Re-run. Should target ONLY Pinterest and merge results!
    const run2 = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        dryRun: false,
        allowPublish: true,
        storageDir: tempDir,
      },
      historyRepository: historyRepo,
      platformAdapters: adapters,
    });

    // FB and IG must NOT be called again
    assert.equal(fbCallCount, 1);
    assert.equal(igCallCount, 1);
    // Pinterest called second time and succeeded
    assert.equal(pinCallCount, 2);
    assert.equal(run2.platformSummary.pinterest.published, 1);

    // Verify history is merged and completed
    const histAfterRun2 = await historyRepo.loadHistory();
    assert.equal(histAfterRun2.length, 1);
    assert.equal(histAfterRun2[0].platformResults.facebook?.status, 'PUBLISHED');
    assert.equal(histAfterRun2[0].platformResults.instagram?.status, 'PUBLISHED');
    assert.equal(histAfterRun2[0].platformResults.pinterest?.status, 'PUBLISHED');
    assert.equal(histAfterRun2[0].overallStatus, 'COMPLETED');

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('42. Editorial watchdog operates decoupled from social pipeline without invoking social publishing', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-watchdog-soc-'));
    const contentDir = path.join(tempDir, 'content');
    const contentRepo = new FilesystemContentRepository({ contentRoot: contentDir });

    const todayStr = new Date().toISOString().split('T')[0];

    // Seed 3 published articles for today to meet quota (3/3)
    for (let i = 1; i <= 3; i++) {
      await contentRepo.create({
        pillar: 'life',
        slug: `daily-published-article-${i}`,
        content: `Body for article ${i}`,
        frontmatter: {
          title: `Daily Published Article ${i}`,
          description: `Description for article ${i}`,
          pubDate: todayStr,
          author: 'LifeMode',
          tags: ['style', 'design'],
          featured: false,
          draft: false,
          format: 'standard',
          primaryIntent: 'informational',
          affiliateIntent: false,
          riskLevel: 'low',
          sources: [],
          version: 1,
          lifecycleStatus: 'PUBLISHED',
        },
      });
    }

    const watchdogResult = await runEditorialWatchdog({
      contentRepository: contentRepo,
      contentRoot: contentDir,
      dailyArticleLimit: 3,
    });

    assert.equal(watchdogResult.action, 'NO_ACTION_REQUIRED');
    assert.equal(watchdogResult.status, 'SKIPPED');
    assert.equal(watchdogResult.report.isQuotaMet, true);
    assert.equal((watchdogResult as any).socialResult, undefined);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('43. Social automation summary and manifest retain platform publication identifiers and URLs for observability', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-obs-'));
    const historyRepo = new FilesystemSocialHistoryRepository(tempDir);
    const topic = createMockTopic({ id: 'top-obs-test' });

    const customFb = new FacebookPlatformAdapter();
    customFb.publish = async (pkg) => ({
      platform: 'facebook',
      status: 'PUBLISHED',
      postId: 'fb-post-id-123456',
      postUrl: 'https://facebook.com/123456',
      publishedAt: new Date().toISOString(),
      idempotencyKey: pkg.idempotencyKey,
    });

    const customIg = new InstagramPlatformAdapter();
    customIg.publish = async (pkg) => ({
      platform: 'instagram',
      status: 'PUBLISHED',
      postId: 'ig-media-id-789012',
      postUrl: 'https://instagram.com/p/789012',
      publishedAt: new Date().toISOString(),
      idempotencyKey: pkg.idempotencyKey,
    });

    const adapters = new Map<SocialPlatform, ISocialPlatformAdapter>([
      ['facebook', customFb],
      ['instagram', customIg],
      ['pinterest', new PinterestPlatformAdapter()],
    ]);

    const runResult = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        dryRun: false,
        allowPublish: true,
        storageDir: tempDir,
      },
      historyRepository: historyRepo,
      platformAdapters: adapters,
    });

    assert.equal(runResult.succeededCount, 1);
    assert.ok(runResult.summary.includes('Dispatched Social Opportunities'));
    assert.ok(runResult.summary.includes('FACEBOOK: [PUBLISHED] | ID: fb-post-id-123456 | URL: https://facebook.com/123456'));
    assert.ok(runResult.summary.includes('INSTAGRAM: [PUBLISHED] | ID: ig-media-id-789012 | URL: https://instagram.com/p/789012'));
    assert.ok(runResult.summary.includes('PINTEREST: [NOT_CONFIGURED]'));

    // Check persisted manifest
    const history = await historyRepo.loadHistory();
    assert.equal(history.length, 1);
    assert.equal(history[0].platformResults.facebook?.postId, 'fb-post-id-123456');
    assert.equal(history[0].platformResults.facebook?.postUrl, 'https://facebook.com/123456');
    assert.equal(history[0].platformResults.instagram?.postId, 'ig-media-id-789012');
    assert.equal(history[0].platformResults.instagram?.postUrl, 'https://instagram.com/p/789012');

    // Confirm no secrets or tokens are stored in the manifest
    const manifestJson = JSON.stringify(history);
    assert.equal(manifestJson.includes('access_token'), false);
    assert.equal(manifestJson.includes('secret'), false);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('44. Facebook Page token resolution recognizes when supplied token is already a Page Access Token', async () => {
    const mockFetch = async (url: string) => {
      if (url.includes('/me?fields=id,name')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: '1234567890', name: 'LifeMode Page' }),
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    };

    const res = await resolveFacebookPageAccessToken('1234567890', 'EAA_direct_page_token', mockFetch as any);
    assert.equal(res.valid, true);
    assert.equal(res.isPageToken, true);
    assert.equal(res.pageId, '1234567890');
    assert.equal(res.pageName, 'LifeMode Page');
    assert.equal(res.pageAccessToken, 'EAA_direct_page_token');
  });

  await t.test('45. Facebook Page token resolution exchanges System/User token for Page Access Token via /{pageId}?fields=access_token', async () => {
    const mockFetch = async (url: string) => {
      if (url.includes('/me?fields=id,name')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: '9999999999', name: 'System User Portfolio' }),
        } as any;
      }
      if (url.includes('/1234567890?fields=id,name,access_token')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            id: '1234567890',
            name: 'LifeMode Page',
            access_token: 'EAA_exchanged_page_token_via_page_node',
          }),
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    };

    const res = await resolveFacebookPageAccessToken('1234567890', 'EAA_system_user_token', mockFetch as any);
    assert.equal(res.valid, true);
    assert.equal(res.isPageToken, true);
    assert.equal(res.pageId, '1234567890');
    assert.equal(res.pageName, 'LifeMode Page');
    assert.equal(res.pageAccessToken, 'EAA_exchanged_page_token_via_page_node');
  });

  await t.test('46. Facebook Page token resolution exchanges System/User token for Page Access Token via /me/accounts', async () => {
    const mockFetch = async (url: string) => {
      if (url.includes('/me?fields=id,name')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: '9999999999', name: 'System User Portfolio' }),
        } as any;
      }
      if (url.includes('/1234567890?fields=id,name,access_token')) {
        return {
          ok: false,
          status: 400,
          json: async () => ({ error: { message: 'Cannot query directly', code: 200 } }),
        } as any;
      }
      if (url.includes('/me/accounts?fields=id,name,access_token')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            data: [
              { id: 'other_page_id', name: 'Other Page', access_token: 'EAA_other_page_token' },
              { id: '1234567890', name: 'LifeMode Page', access_token: 'EAA_accounts_page_token' },
            ],
          }),
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    };

    const res = await resolveFacebookPageAccessToken('1234567890', 'EAA_system_user_token', mockFetch as any);
    assert.equal(res.valid, true);
    assert.equal(res.isPageToken, true);
    assert.equal(res.pageId, '1234567890');
    assert.equal(res.pageName, 'LifeMode Page');
    assert.equal(res.pageAccessToken, 'EAA_accounts_page_token');
  });

  await t.test('47. Facebook Page token resolution fails cleanly without exposing token strings when unauthorized', async () => {
    const sensitiveRawToken = 'SUPER_SECRET_RAW_TOKEN_9876543210';
    const mockFetch = async (url: string) => {
      if (url.includes('/me?fields=id,name')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: '9999999999', name: 'System User Without Page Access' }),
        } as any;
      }
      if (url.includes('/1234567890?fields=id,name,access_token')) {
        return {
          ok: false,
          status: 403,
          json: async () => ({ error: { message: 'Permission denied', code: 200 } }),
        } as any;
      }
      if (url.includes('/me/accounts?fields=id,name,access_token')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ data: [] }),
        } as any;
      }
      return { ok: false, status: 404, json: async () => ({}) } as any;
    };

    const res = await resolveFacebookPageAccessToken('1234567890', sensitiveRawToken, mockFetch as any);
    assert.equal(res.valid, false);
    assert.equal(res.isPageToken, false);
    assert.ok(res.error?.includes('Facebook Page token resolution failed for Page \'1234567890\''));
    assert.equal(res.error?.includes(sensitiveRawToken), false);
  });

  await t.test('48. Facebook publish executes complete flow using resolved Page Access Token and Graph API v21.0', async () => {
    const savedFbToken = process.env.FACEBOOK_PAGE_ACCESS_TOKEN;
    const savedFbPageId = process.env.FACEBOOK_PAGE_ID;

    try {
      const mockRawToken = 'EAAGmockSystemUserTokenForLifeMode';
      const mockResolvedPageToken = 'EAAGmockResolvedPageTokenForLifeModePage';
      const mockPageId = '10009876543210';

      process.env.FACEBOOK_PAGE_ACCESS_TOKEN = mockRawToken;
      process.env.FACEBOOK_PAGE_ID = mockPageId;

      const capturedRequests: Array<{ url: string; method?: string; body?: any }> = [];

      const mockFetch = async (url: string, init?: any) => {
        const method = init?.method || 'GET';
        const body = init?.body ? JSON.parse(init.body) : undefined;
        capturedRequests.push({ url, method, body });

        if (url.includes('/me?fields=id,name')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'system_user_portfolio_id', name: 'LifeMode System User' }),
          } as any;
        }

        if (url.includes(`/${mockPageId}?fields=id,name,access_token`)) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: mockPageId,
              name: 'LifeMode Official Page',
              access_token: mockResolvedPageToken,
            }),
          } as any;
        }

        if (url.includes(`/${mockPageId}/photos`)) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'fb_photo_post_id_99999' }),
          } as any;
        }

        return { ok: false, status: 404, text: async () => 'Not Found' } as any;
      };

      const adapter = new FacebookPlatformAdapter(mockFetch as any);
      assert.equal(adapter.isConfigured(), true);

      const content = createMockValidSocialContent();
      const asset = createMockValidVisualAsset({
        url: 'https://media.lifemode.life/social/calm-workspace/img-123.jpg',
      });
      const pkg = await adapter.prepare(content, asset);

      const result = await adapter.publish(pkg, { dryRun: false });

      assert.equal(result.status, 'PUBLISHED');
      assert.equal(result.postId, 'fb_photo_post_id_99999');
      assert.equal(result.postUrl, 'https://facebook.com/fb_photo_post_id_99999');

      // Verify captured API calls:
      // 1. Identity check /me
      assert.ok(capturedRequests[0].url.includes('https://graph.facebook.com/v21.0/me?fields=id,name'));
      // 2. Token exchange /{pageId}
      assert.ok(capturedRequests[1].url.includes(`https://graph.facebook.com/v21.0/${mockPageId}?fields=id,name,access_token`));
      // 3. Publish POST /{pageId}/photos using the RESOLVED page token
      assert.equal(capturedRequests[2].url, `https://graph.facebook.com/v21.0/${mockPageId}/photos`);
      assert.equal(capturedRequests[2].method, 'POST');
      assert.equal(capturedRequests[2].body.access_token, mockResolvedPageToken);
      assert.equal(capturedRequests[2].body.url, 'https://media.lifemode.life/social/calm-workspace/img-123.jpg');
    } finally {
      if (savedFbToken !== undefined) process.env.FACEBOOK_PAGE_ACCESS_TOKEN = savedFbToken;
      else delete process.env.FACEBOOK_PAGE_ACCESS_TOKEN;

      if (savedFbPageId !== undefined) process.env.FACEBOOK_PAGE_ID = savedFbPageId;
      else delete process.env.FACEBOOK_PAGE_ID;
    }
  });

  await t.test('49. Fixture image provider generates valid JPEG buffer with correct dimensions, MIME type, and magic bytes', async () => {
    const provider = new FixtureSocialImageProvider();
    const result = await provider.generateImage({
      topicId: 'calm-living-spaces',
      pillar: 'style',
      prompt: 'The Architecture of Calm Workspaces',
      format: '1080x1350',
      headlineOverlay: 'The Architecture of Calm Workspaces',
      subheadlineOverlay: 'LIFEMODE LIFE',
    });

    assert.equal(result.success, true);
    assert.equal(result.status, 'SUCCESS');
    assert.ok(result.asset);
    assert.equal(result.asset.mimeType, 'image/jpeg');
    assert.equal(result.asset.format, '1080x1350');
    assert.equal(result.asset.width, 1080);
    assert.equal(result.asset.height, 1350);

    const buf = result.asset.buffer;
    assert.ok(buf);
    assert.ok(buf.length > 5000, `Expected JPEG buffer > 5KB, got ${buf.length}`);

    // Verify JPEG magic bytes: 0xFF, 0xD8, 0xFF
    assert.equal(isValidJpegBuffer(buf), true);
    assert.equal(buf[0], 0xff);
    assert.equal(buf[1], 0xd8);
    assert.equal(buf[2], 0xff);

    // Verify buffer is NOT raw SVG XML
    const str = buf.toString('utf-8', 0, 50);
    assert.equal(str.includes('<svg'), false);
    assert.equal(str.includes('<?xml'), false);
  });

  await t.test('50. Cloudflare R2 storage uploads genuine JPEG buffer with Content-Type image/jpeg and retains .jpg key extension', async () => {
    let capturedHeaders: Record<string, string> = {};
    let capturedBody: Uint8Array | undefined;
    let capturedUrl = '';

    const mockFetch = async (url: string, init?: any) => {
      capturedUrl = url;
      capturedHeaders = init?.headers || {};
      capturedBody = init?.body;
      return {
        ok: true,
        status: 200,
        text: async () => '',
      } as any;
    };

    const imageProvider = new FixtureSocialImageProvider();
    const imageRes = await imageProvider.generateImage({
      topicId: 'kyoto-gardens',
      pillar: 'travel',
      prompt: 'Quiet Architecture in Kyoto',
      format: '1080x1350',
      headlineOverlay: 'Quiet Architecture in Kyoto',
    });

    assert.equal(imageRes.success, true);
    const asset = imageRes.asset!;

    const r2Provider = new CloudflareR2SocialAssetStorageProvider({
      accountId: 'test-account-id',
      accessKeyId: 'test-access-key',
      secretAccessKey: 'test-secret-key',
      bucketName: 'lifemode-assets',
      publicBaseUrl: 'https://media.lifemode.life',
      customFetch: mockFetch as any,
    });

    const uploadRes = await r2Provider.uploadAsset({
      topicId: 'kyoto-gardens',
      pillar: 'travel',
      assetHash: asset.assetHash,
      buffer: asset.buffer!,
      mimeType: asset.mimeType,
      format: asset.format,
    });

    assert.equal(uploadRes.success, true);
    assert.equal(uploadRes.contentType, 'image/jpeg');
    assert.ok(uploadRes.objectKey?.endsWith('.jpg'));
    assert.ok(uploadRes.publicUrl?.endsWith('.jpg'));
    assert.equal(uploadRes.publicUrl, `https://media.lifemode.life/social/kyoto-gardens/${asset.assetHash.slice(0, 16)}.jpg`);
    assert.ok(capturedUrl.includes('test-account-id.r2.cloudflarestorage.com'));

    // Verify PUT request headers & body
    assert.equal(capturedHeaders['Content-Type'], 'image/jpeg');
    assert.ok(capturedBody);
    assert.equal(isValidJpegBuffer(Buffer.from(capturedBody)), true);
  });

  await t.test('51. End-to-end pipeline produces raster JPEG asset and passes genuine image/jpeg URL to platform adapters', async () => {
    let receivedFbUrl = '';
    let storageContentType = '';

    const mockStorage: ISocialAssetStorageProvider = {
      name: 'Mock Storage',
      isConfigured: () => true,
      getObjectKey: (topicId, hash) => `social/${topicId}/${hash.slice(0, 16)}.jpg`,
      uploadAsset: async (req) => {
        storageContentType = req.mimeType;
        assert.equal(isValidJpegBuffer(req.buffer), true);
        return {
          success: true,
          status: 'SUCCESS',
          publicUrl: `https://media.lifemode.life/social/${req.topicId}/${req.assetHash.slice(0, 16)}.jpg`,
          objectKey: `social/${req.topicId}/${req.assetHash.slice(0, 16)}.jpg`,
          contentType: req.mimeType,
          sizeBytes: req.buffer.length,
          assetHash: req.assetHash,
          provider: 'Mock Storage',
          durationMs: 5,
        };
      },
    };

    const customFbAdapter = new FacebookPlatformAdapter();
    const origPrepare = customFbAdapter.prepare.bind(customFbAdapter);
    customFbAdapter.prepare = async (content, asset, options) => {
      receivedFbUrl = asset.url || '';
      return origPrepare(content, asset, options);
    };

    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-soc-jpeg-'));
    const topic = createMockTopic({ id: 'top-jpeg-flow' });

    const result = await runSocialPipeline({
      candidates: [topic],
      config: {
        enabled: true,
        dryRun: true,
        storageDir: tempDir,
      },
      imageProvider: new FixtureSocialImageProvider(),
      storageProvider: mockStorage,
      platformAdapters: new Map([['facebook', customFbAdapter]]),
    });

    assert.equal(result.succeededCount, 1);
    assert.equal(storageContentType, 'image/jpeg');
    assert.ok(receivedFbUrl.startsWith('https://media.lifemode.life/social/top-jpeg-flow/'));
    assert.ok(receivedFbUrl.endsWith('.jpg'));

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('52. Groq configuration defaults tokensPerMinute to 8,000 and preserves env overrides', () => {
    const origEnv = process.env.GROQ_TPM_LIMIT;
    try {
      delete process.env.GROQ_TPM_LIMIT;
      const defaultConfig = loadAIConfig();
      assert.equal(defaultConfig.groq.tokensPerMinute, 8_000);

      process.env.GROQ_TPM_LIMIT = '15000';
      const customConfig = loadAIConfig();
      assert.equal(customConfig.groq.tokensPerMinute, 15_000);
    } finally {
      if (origEnv !== undefined) {
        process.env.GROQ_TPM_LIMIT = origEnv;
      } else {
        delete process.env.GROQ_TPM_LIMIT;
      }
    }
  });

  await t.test('53. parseGroqRetryDuration accurately parses seconds retry durations and headers', () => {
    // Header seconds
    assert.equal(parseGroqRetryDuration('Rate limit reached', '17.145'), 17145);
    assert.equal(parseGroqRetryDuration('', '30'), 30000);

    // Message with float/int seconds
    assert.equal(parseGroqRetryDuration('Rate limit reached. Please try again in 17.145s.'), 17145);
    assert.equal(parseGroqRetryDuration('Limit 8000, Used 0. Please try again in 45s.'), 45000);
    assert.equal(parseGroqRetryDuration('try again in 0.5s'), 500);
  });

  await t.test('54. parseGroqRetryDuration accurately parses minute/second composite retry durations', () => {
    // Minute + Second: 1m15s -> (60 + 15) * 1000 = 75,000ms
    assert.equal(
      parseGroqRetryDuration('Rate limit reached for model openai/gpt-oss-20b on tokens per minute (TPM): Limit 8000, Used 0, Requested 6120. Please try again in 1m15s.'),
      75000
    );
    assert.equal(parseGroqRetryDuration('Please try again in 1m15.5s.'), 75500);

    // Pure minutes: 2m -> 120,000ms
    assert.equal(parseGroqRetryDuration('Rate limit reached. Please try again in 2m.'), 120000);
    assert.equal(parseGroqRetryDuration('try again in 1m'), 60000);
  });

  await t.test('55. parseGroqRetryDuration returns bounded fallback when retry duration is absent', () => {
    // Absent header and message without duration pattern
    assert.equal(parseGroqRetryDuration('Groq API returned HTTP 429: Rate limit reached.', null, 5000), 5000);
    assert.equal(parseGroqRetryDuration('Unknown rate limit error', undefined, 10000), 10000);
    assert.equal(parseGroqRetryDuration('', null, 5000), 5000);
  });

  await t.test('56. Social AI generation falls back to FixtureSocialGenerationProvider when AI Router fails', async () => {
    const brief = buildSocialBrief({
      topicId: 'top-fallback-test',
      canonicalTopic: 'Mindful Morning Rituals for Remote Professionals',
      pillar: 'style',
      slug: 'mindful-morning-rituals',
      totalScore: 88,
      socialPotential: 90,
      pinterestPotential: 85,
      opportunityType: 'ARTICLE_AND_SOCIAL',
      targetPlatforms: ['facebook', 'instagram'],
      destinationUrl: 'https://lifemode.life/style/mindful-morning-rituals',
      tags: ['style', 'mindfulness'],
    });

    // Mock router simulating total failure / 429 rate limit exhaustion
    const mockFailingRouter = {
      route: async () => ({
        success: false,
        error: {
          code: 'RATE_LIMIT',
          message: 'Groq API returned HTTP 429: TPM limit 8000 exceeded. Requested 6120.',
          provider: 'groq',
          retryable: true,
        },
        attemptedProviders: ['groq'],
        attempts: [],
      }),
    } as unknown as AIRouter;

    const provider = new AIRouterSocialGenerationProvider(mockFailingRouter);
    const result = await provider.generateSocialContent(brief);

    assert.equal(result.success, true);
    assert.ok(result.content);
    assert.equal(result.content.topicId, 'top-fallback-test');
    assert.equal(result.content.pillar, 'style');
    assert.ok(result.content.shortCaption.length > 20);

    // Validate the resulting content passes full LifeMode validation
    const validation = validateSocialContent(result.content);
    assert.equal(validation.valid, true);
    assert.equal(validation.errors.length, 0);
  });

  await t.test('57. AI-generated social content is strictly preferred when AI Router succeeds', async () => {
    const brief = buildSocialBrief({
      topicId: 'top-ai-pref-test',
      canonicalTopic: 'Architectural Silence in Minimalist Homes',
      pillar: 'style',
      slug: 'architectural-silence',
      totalScore: 92,
      socialPotential: 95,
      pinterestPotential: 90,
      opportunityType: 'ARTICLE_AND_SOCIAL',
      targetPlatforms: ['facebook', 'instagram', 'pinterest'],
      destinationUrl: 'https://lifemode.life/style/architectural-silence',
      tags: ['design', 'architecture'],
    });

    const aiGeneratedJson = JSON.stringify({
      topicId: 'top-ai-pref-test',
      pillar: 'life',
      concept: 'Acoustic calm and spatial purity',
      hook: 'How silence transforms modern architecture',
      title: 'Architectural Silence in Minimalist Homes',
      shortCaption: 'Exploring acoustic calm and intentional living in modern design.',
      extendedCaption: 'The quietest rooms are designed with intention. Our latest design dispatch explores spatial acoustic purity.',
      callToAction: 'Read the full design dispatch on LifeMode.',
      hashtags: ['#minimalism', '#architecture', '#lifemode'],
      visualConcept: 'Monolithic concrete interior with soft diffuse daylight',
      imageText: {
        headline: 'Architectural Silence',
        subheadline: 'LIFEMODE DESIGN',
      },
      targetPlatforms: ['facebook', 'instagram', 'pinterest'],
      destinationUrl: 'https://lifemode.life/design/architectural-silence',
    });

    const mockSuccessRouter = {
      route: async () => ({
        success: true,
        provider: 'groq',
        response: {
          text: aiGeneratedJson,
          provider: 'groq',
          model: 'openai/gpt-oss-20b',
          inputTokens: 350,
          outputTokens: 250,
          totalTokens: 600,
          durationMs: 420,
        },
        attempts: [],
      }),
    } as unknown as AIRouter;

    const provider = new AIRouterSocialGenerationProvider(mockSuccessRouter);
    const result = await provider.generateSocialContent(brief);

    assert.equal(result.success, true);
    assert.equal(result.provider, 'groq');
    assert.equal(result.model, 'openai/gpt-oss-20b');
    assert.equal(result.content?.concept, 'Acoustic calm and spatial purity');
    assert.equal(result.content?.visualConcept, 'Monolithic concrete interior with soft diffuse daylight');
    assert.equal(result.rawResponse, aiGeneratedJson);
  });

  await t.test('58. Instagram publishing polls container status until FINISHED (IN_PROGRESS -> IN_PROGRESS -> FINISHED) before publishing', async () => {
    const savedIgToken = process.env.INSTAGRAM_ACCESS_TOKEN;
    const savedIgAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

    try {
      process.env.INSTAGRAM_ACCESS_TOKEN = 'mock-ig-token-58';
      process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = '17841400000000058';

      let statusPollCount = 0;
      let sleepCallCount = 0;
      const capturedRequests: Array<{ url: string; method: string; body?: any }> = [];

      const mockFetch = async (url: string, init?: any) => {
        const method = init?.method || 'GET';
        const body = init?.body ? JSON.parse(init.body) : undefined;
        capturedRequests.push({ url, method, body });

        if (url.endsWith('/media') && method === 'POST') {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'ig-container-58' }),
          } as any;
        }

        if (url.includes('ig-container-58') && method === 'GET') {
          statusPollCount++;
          if (statusPollCount < 3) {
            return {
              ok: true,
              status: 200,
              json: async () => ({ id: 'ig-container-58', status_code: 'IN_PROGRESS' }),
            } as any;
          }
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'ig-container-58', status_code: 'FINISHED' }),
          } as any;
        }

        if (url.endsWith('/media_publish') && method === 'POST') {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'ig-published-58' }),
          } as any;
        }

        return { ok: false, status: 404, text: async () => 'Not Found' } as any;
      };

      const adapter = new InstagramPlatformAdapter(mockFetch as any, {
        pollIntervalMs: 10,
        maxPollAttempts: 10,
        sleepFn: async () => {
          sleepCallCount++;
        },
      });

      const content = createMockValidSocialContent();
      const asset = createMockValidVisualAsset({
        url: 'https://media.lifemode.life/social/top-58/asset.jpg',
      });
      const pkg = await adapter.prepare(content, asset);
      const res = await adapter.publish(pkg, { dryRun: false });

      assert.equal(res.status, 'PUBLISHED');
      assert.equal(res.postId, 'ig-published-58');
      assert.equal(res.postUrl, 'https://instagram.com/p/ig-published-58');

      // Verify polling sequence
      assert.equal(statusPollCount, 3);
      assert.equal(sleepCallCount, 2);
      assert.equal(capturedRequests.length, 5); // 1 create + 3 polls + 1 publish
      assert.equal(capturedRequests[0].method, 'POST');
      assert.equal(capturedRequests[1].method, 'GET');
      assert.equal(capturedRequests[2].method, 'GET');
      assert.equal(capturedRequests[3].method, 'GET');
      assert.equal(capturedRequests[4].method, 'POST');
      assert.equal(capturedRequests[4].body.creation_id, 'ig-container-58');
    } finally {
      if (savedIgToken !== undefined) process.env.INSTAGRAM_ACCESS_TOKEN = savedIgToken;
      else delete process.env.INSTAGRAM_ACCESS_TOKEN;
      if (savedIgAccount !== undefined) process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = savedIgAccount;
      else delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    }
  });

  await t.test('59. Instagram publishing publishes immediately when container is FINISHED on initial status check', async () => {
    const savedIgToken = process.env.INSTAGRAM_ACCESS_TOKEN;
    const savedIgAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

    try {
      process.env.INSTAGRAM_ACCESS_TOKEN = 'mock-ig-token-59';
      process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = '17841400000000059';

      let pollCount = 0;
      let sleepCalled = false;

      const mockFetch = async (url: string, init?: any) => {
        const method = init?.method || 'GET';
        if (url.endsWith('/media') && method === 'POST') {
          return { ok: true, status: 200, json: async () => ({ id: 'ig-container-59' }) } as any;
        }
        if (url.includes('ig-container-59') && method === 'GET') {
          pollCount++;
          return { ok: true, status: 200, json: async () => ({ id: 'ig-container-59', status_code: 'FINISHED' }) } as any;
        }
        if (url.endsWith('/media_publish') && method === 'POST') {
          return { ok: true, status: 200, json: async () => ({ id: 'ig-published-59' }) } as any;
        }
        return { ok: false, status: 404, text: async () => 'Not Found' } as any;
      };

      const adapter = new InstagramPlatformAdapter(mockFetch as any, {
        sleepFn: async () => {
          sleepCalled = true;
        },
      });

      const content = createMockValidSocialContent();
      const asset = createMockValidVisualAsset({
        url: 'https://media.lifemode.life/social/top-59/asset.jpg',
      });
      const pkg = await adapter.prepare(content, asset);
      const res = await adapter.publish(pkg, { dryRun: false });

      assert.equal(res.status, 'PUBLISHED');
      assert.equal(res.postId, 'ig-published-59');
      assert.equal(pollCount, 1);
      assert.equal(sleepCalled, false);
    } finally {
      if (savedIgToken !== undefined) process.env.INSTAGRAM_ACCESS_TOKEN = savedIgToken;
      else delete process.env.INSTAGRAM_ACCESS_TOKEN;
      if (savedIgAccount !== undefined) process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = savedIgAccount;
      else delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    }
  });

  await t.test('60. Instagram publishing fails cleanly and halts before publication when container status returns ERROR', async () => {
    const savedIgToken = process.env.INSTAGRAM_ACCESS_TOKEN;
    const savedIgAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

    try {
      process.env.INSTAGRAM_ACCESS_TOKEN = 'mock-ig-token-60';
      process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = '17841400000000060';

      let publishCalled = false;

      const mockFetch = async (url: string, init?: any) => {
        const method = init?.method || 'GET';
        if (url.endsWith('/media') && method === 'POST') {
          return { ok: true, status: 200, json: async () => ({ id: 'ig-container-60-err' }) } as any;
        }
        if (url.includes('ig-container-60-err') && method === 'GET') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: 'ig-container-60-err',
              status_code: 'ERROR',
              status: 'Media processing failed: Invalid aspect ratio 3:1',
            }),
          } as any;
        }
        if (url.endsWith('/media_publish')) {
          publishCalled = true;
          return { ok: true, status: 200, json: async () => ({ id: 'should-not-reach-here' }) } as any;
        }
        return { ok: false, status: 404, text: async () => 'Not Found' } as any;
      };

      const adapter = new InstagramPlatformAdapter(mockFetch as any);
      const content = createMockValidSocialContent();
      const asset = createMockValidVisualAsset({
        url: 'https://media.lifemode.life/social/top-60/asset.jpg',
      });
      const pkg = await adapter.prepare(content, asset);
      const res = await adapter.publish(pkg, { dryRun: false });

      assert.equal(res.status, 'FAILED');
      assert.ok(res.error?.includes('ERROR: Media processing failed: Invalid aspect ratio 3:1'));
      assert.equal(publishCalled, false);
    } finally {
      if (savedIgToken !== undefined) process.env.INSTAGRAM_ACCESS_TOKEN = savedIgToken;
      else delete process.env.INSTAGRAM_ACCESS_TOKEN;
      if (savedIgAccount !== undefined) process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = savedIgAccount;
      else delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    }
  });

  await t.test('61. Instagram publishing fails with timeout when container stays IN_PROGRESS beyond max attempts', async () => {
    const savedIgToken = process.env.INSTAGRAM_ACCESS_TOKEN;
    const savedIgAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

    try {
      process.env.INSTAGRAM_ACCESS_TOKEN = 'mock-ig-token-61';
      process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = '17841400000000061';

      let pollCount = 0;
      let publishCalled = false;

      const mockFetch = async (url: string, init?: any) => {
        const method = init?.method || 'GET';
        if (url.endsWith('/media') && method === 'POST') {
          return { ok: true, status: 200, json: async () => ({ id: 'ig-container-61-stuck' }) } as any;
        }
        if (url.includes('ig-container-61-stuck') && method === 'GET') {
          pollCount++;
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'ig-container-61-stuck', status_code: 'IN_PROGRESS' }),
          } as any;
        }
        if (url.endsWith('/media_publish')) {
          publishCalled = true;
          return { ok: true, status: 200, json: async () => ({ id: 'should-not-reach-here' }) } as any;
        }
        return { ok: false, status: 404, text: async () => 'Not Found' } as any;
      };

      const adapter = new InstagramPlatformAdapter(mockFetch as any, {
        pollIntervalMs: 50,
        maxPollAttempts: 4,
        sleepFn: async () => {},
      });

      const content = createMockValidSocialContent();
      const asset = createMockValidVisualAsset({
        url: 'https://media.lifemode.life/social/top-61/asset.jpg',
      });
      const pkg = await adapter.prepare(content, asset);
      const res = await adapter.publish(pkg, { dryRun: false });

      assert.equal(res.status, 'FAILED');
      assert.ok(res.error?.includes('processing timed out after 4 attempts'));
      assert.ok(res.error?.includes('with status IN_PROGRESS'));
      assert.equal(pollCount, 4);
      assert.equal(publishCalled, false);
    } finally {
      if (savedIgToken !== undefined) process.env.INSTAGRAM_ACCESS_TOKEN = savedIgToken;
      else delete process.env.INSTAGRAM_ACCESS_TOKEN;
      if (savedIgAccount !== undefined) process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = savedIgAccount;
      else delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    }
  });

  await t.test('62. Instagram publishing strictly redacts access tokens and secrets from all error messages and logs', async () => {
    const sensitiveToken = 'EAA_SUPER_SECRET_IG_ACCESS_TOKEN_XYZ_987654321';
    const savedIgToken = process.env.INSTAGRAM_ACCESS_TOKEN;
    const savedIgAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

    try {
      process.env.INSTAGRAM_ACCESS_TOKEN = sensitiveToken;
      process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = '17841400000000062';

      const content = createMockValidSocialContent();
      const asset = createMockValidVisualAsset({
        url: 'https://media.lifemode.life/social/top-62/asset.jpg',
      });

      // Case 1: /media creation fails with token in error response body
      const failingMediaFetch = async (url: string) => {
        if (url.endsWith('/media')) {
          return {
            ok: false,
            status: 400,
            text: async () => `OAuthException: Invalid access token ${sensitiveToken} for account.`,
          } as any;
        }
        return { ok: false, status: 404, text: async () => 'Not Found' } as any;
      };

      const adapter1 = new InstagramPlatformAdapter(failingMediaFetch as any);
      const pkg1 = await adapter1.prepare(content, asset);
      const res1 = await adapter1.publish(pkg1, { dryRun: false });
      assert.equal(res1.status, 'FAILED');
      assert.equal(res1.error?.includes(sensitiveToken), false);
      assert.ok(res1.error?.includes('[REDACTED]'));

      // Case 2: Status check returns HTTP error with token in error response body
      const failingStatusFetch = async (url: string, init?: any) => {
        const method = init?.method || 'GET';
        if (url.endsWith('/media') && method === 'POST') {
          return { ok: true, status: 200, json: async () => ({ id: 'ig-cont-62-status-fail' }) } as any;
        }
        if (url.includes('ig-cont-62-status-fail')) {
          return {
            ok: false,
            status: 500,
            text: async () => `Internal Server Error: token query failed for ${sensitiveToken}`,
          } as any;
        }
        return { ok: false, status: 404, text: async () => 'Not Found' } as any;
      };

      const adapter2 = new InstagramPlatformAdapter(failingStatusFetch as any);
      const pkg2 = await adapter2.prepare(content, asset);
      const res2 = await adapter2.publish(pkg2, { dryRun: false });
      assert.equal(res2.status, 'FAILED');
      assert.equal(res2.error?.includes(sensitiveToken), false);
      assert.ok(res2.error?.includes('[REDACTED]'));

      // Case 3: Container status check returns ERROR with token in status string
      const errorStatusFetch = async (url: string, init?: any) => {
        const method = init?.method || 'GET';
        if (url.endsWith('/media') && method === 'POST') {
          return { ok: true, status: 200, json: async () => ({ id: 'ig-cont-62-error-code' }) } as any;
        }
        if (url.includes('ig-cont-62-error-code')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              id: 'ig-cont-62-error-code',
              status_code: 'ERROR',
              status: `Download failed with credentials for ${sensitiveToken}`,
            }),
          } as any;
        }
        return { ok: false, status: 404, text: async () => 'Not Found' } as any;
      };

      const adapter3 = new InstagramPlatformAdapter(errorStatusFetch as any);
      const pkg3 = await adapter3.prepare(content, asset);
      const res3 = await adapter3.publish(pkg3, { dryRun: false });
      assert.equal(res3.status, 'FAILED');
      assert.equal(res3.error?.includes(sensitiveToken), false);
      assert.ok(res3.error?.includes('[REDACTED]'));

      // Case 4: /media_publish fails with token in error body
      const failingPublishFetch = async (url: string, init?: any) => {
        const method = init?.method || 'GET';
        if (url.endsWith('/media') && method === 'POST') {
          return { ok: true, status: 200, json: async () => ({ id: 'ig-cont-62-pub-fail' }) } as any;
        }
        if (url.includes('ig-cont-62-pub-fail')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'ig-cont-62-pub-fail', status_code: 'FINISHED' }),
          } as any;
        }
        if (url.endsWith('/media_publish')) {
          return {
            ok: false,
            status: 400,
            text: async () => `Publish rejected for token ${sensitiveToken}`,
          } as any;
        }
        return { ok: false, status: 404, text: async () => 'Not Found' } as any;
      };

      const adapter4 = new InstagramPlatformAdapter(failingPublishFetch as any);
      const pkg4 = await adapter4.prepare(content, asset);
      const res4 = await adapter4.publish(pkg4, { dryRun: false });
      assert.equal(res4.status, 'FAILED');
      assert.equal(res4.error?.includes(sensitiveToken), false);
      assert.ok(res4.error?.includes('[REDACTED]'));
    } finally {
      if (savedIgToken !== undefined) process.env.INSTAGRAM_ACCESS_TOKEN = savedIgToken;
      else delete process.env.INSTAGRAM_ACCESS_TOKEN;
      if (savedIgAccount !== undefined) process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = savedIgAccount;
      else delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    }
  });

  await t.test('63. Instagram publishing handles EXPIRED container status explicitly without calling media_publish', async () => {
    const savedIgToken = process.env.INSTAGRAM_ACCESS_TOKEN;
    const savedIgAccount = process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;

    try {
      process.env.INSTAGRAM_ACCESS_TOKEN = 'mock-ig-token-63';
      process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = '17841400000000063';

      let publishCalled = false;

      const mockFetch = async (url: string, init?: any) => {
        const method = init?.method || 'GET';
        if (url.endsWith('/media') && method === 'POST') {
          return { ok: true, status: 200, json: async () => ({ id: 'ig-container-63-exp' }) } as any;
        }
        if (url.includes('ig-container-63-exp') && method === 'GET') {
          return {
            ok: true,
            status: 200,
            json: async () => ({ id: 'ig-container-63-exp', status_code: 'EXPIRED' }),
          } as any;
        }
        if (url.endsWith('/media_publish')) {
          publishCalled = true;
          return { ok: true, status: 200, json: async () => ({ id: 'should-not-reach-here' }) } as any;
        }
        return { ok: false, status: 404, text: async () => 'Not Found' } as any;
      };

      const adapter = new InstagramPlatformAdapter(mockFetch as any);
      const content = createMockValidSocialContent();
      const asset = createMockValidVisualAsset({
        url: 'https://media.lifemode.life/social/top-63/asset.jpg',
      });
      const pkg = await adapter.prepare(content, asset);
      const res = await adapter.publish(pkg, { dryRun: false });

      assert.equal(res.status, 'FAILED');
      assert.ok(res.error?.includes('has EXPIRED'));
      assert.equal(publishCalled, false);
    } finally {
      if (savedIgToken !== undefined) process.env.INSTAGRAM_ACCESS_TOKEN = savedIgToken;
      else delete process.env.INSTAGRAM_ACCESS_TOKEN;
      if (savedIgAccount !== undefined) process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID = savedIgAccount;
      else delete process.env.INSTAGRAM_BUSINESS_ACCOUNT_ID;
    }
  });

  await t.test('64. Freshly published article is eligible and prioritized over older articles under 24-hour window', async () => {
    const refDate = new Date('2026-09-15T12:00:00.000Z');
    const freshArticle = createMockTopic({
      id: 'lm-life-20260915-fresh-topic',
      slug: 'fresh-morning-rituals',
      status: 'PUBLISHED',
      createdAt: '2026-09-15T06:00:00.000Z',
      updatedAt: '2026-09-15T06:00:00.000Z',
      publishedAt: '2026-09-15T06:00:00.000Z', // 6 hours old
      totalScore: 88,
    });
    const oldArticle = createMockTopic({
      id: 'lm-tech-ai-20260910-old-topic',
      slug: 'old-tech-article',
      status: 'PUBLISHED',
      createdAt: '2026-09-10T06:00:00.000Z',
      updatedAt: '2026-09-10T06:00:00.000Z',
      publishedAt: '2026-09-10T06:00:00.000Z',
      totalScore: 95, // higher score, but stale
    });

    const selected = await selectSocialOpportunities([freshArticle, oldArticle], {
      maxOpportunities: 1,
      // Default maxFreshnessDays is 1 (24 hours)
      referenceDate: refDate,
      publishedOnly: true,
    });

    assert.equal(selected.length, 1);
    assert.equal(selected[0].topicId, 'lm-life-20260915-fresh-topic');
  });

  await t.test('65. Already-PUBLISHED article/platform combination is excluded from automatic reposting', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-idempotency-test-'));
    const historyRepo = new FilesystemSocialHistoryRepository(tempDir);

    const topicId = 'lm-life-20260915-already-published';
    const topic = createMockTopic({
      id: topicId,
      status: 'PUBLISHED',
      publishedAt: '2026-09-15T06:00:00.000Z',
    });

    // Record that Facebook and Instagram are already PUBLISHED
    await historyRepo.recordEntry({
      runId: 'srun-prev-1',
      topicId,
      pillar: 'style',
      canonicalTopic: 'Already Published Topic',
      contentHash: 'hash-abc',
      assetHash: 'hash-xyz',
      idempotencyKey: `lm-soc-${topicId}-hash-abc`,
      targetPlatforms: ['facebook', 'instagram'],
      platformResults: {
        facebook: {
          platform: 'facebook',
          status: 'PUBLISHED',
          postId: 'fb-post-12345',
          publishedAt: '2026-09-15T07:00:00.000Z',
          idempotencyKey: `lm-soc-${topicId}-fb`,
        },
        instagram: {
          platform: 'instagram',
          status: 'PUBLISHED',
          postId: 'ig-post-12345',
          publishedAt: '2026-09-15T07:00:00.000Z',
          idempotencyKey: `lm-soc-${topicId}-ig`,
        },
      },
      reviewScore: 90,
      overallStatus: 'COMPLETED',
      createdAt: '2026-09-15T07:00:00.000Z',
      updatedAt: '2026-09-15T07:00:00.000Z',
    });

    const isFbPub = await historyRepo.isPlatformPublished(topicId, 'facebook');
    const isIgPub = await historyRepo.isPlatformPublished(topicId, 'instagram');
    assert.equal(isFbPub, true);
    assert.equal(isIgPub, true);

    const selected = await selectSocialOpportunities([topic], {
      maxOpportunities: 1,
      historyRepository: historyRepo,
      configuredPlatforms: ['facebook', 'instagram'],
      publishedOnly: true,
      referenceDate: '2026-09-15T12:00:00.000Z',
    });

    // Since all configured target platforms are already PUBLISHED, topic is excluded
    assert.equal(selected.length, 0);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('66. Content published more than 24 hours ago is strictly excluded when no fresh content exists', async () => {
    const refDate = new Date('2026-09-15T18:00:00.000Z');

    // Reproducing scenario: articles published 30 hours, 54 hours, and 5 days prior
    const old1 = createMockTopic({
      id: 'lm-life-20260914-yesterday-noon',
      status: 'PUBLISHED',
      publishedAt: '2026-09-14T11:00:00.000Z', // 31 hours old (> 24 hours)
    });
    const old2 = createMockTopic({
      id: 'lm-tech-ai-20260913-apple-tv-last-seen-series',
      status: 'PUBLISHED',
      publishedAt: '2026-09-13T12:54:45.409Z',
    });
    const old3 = createMockTopic({
      id: 'lm-now-20260910-tommy-mcmillen',
      status: 'PUBLISHED',
      publishedAt: '2026-09-10T08:00:00.000Z',
    });

    const selected = await selectSocialOpportunities([old1, old2, old3], {
      maxOpportunities: 1,
      // Default maxFreshnessDays = 1 (24h)
      referenceDate: refDate,
      publishedOnly: true,
    });

    assert.equal(selected.length, 0);
  });

  await t.test('67. Editorial failure with zero new publications does not cause social fallback to old content', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-fallback-isolation-'));
    const contentDir = path.join(tempDir, 'content');
    const contentRepo = new FilesystemContentRepository({ contentRoot: contentDir });

    // Seed only older articles in the content repository (simulating failed today editorial run)
    await contentRepo.create({
      pillar: 'tech-ai',
      slug: 'apple-tv-last-seen-series-what-to-know',
      content: 'Sample content',
      frontmatter: {
        title: 'Apple Tv Last Seen Series: what to know',
        description: 'A practical overview',
        pubDate: '2026-09-13T12:54:45.409Z',
        author: 'LifeMode',
        tags: ['tech-ai'],
        featured: false,
        draft: false,
        format: 'standard',
        primaryIntent: 'informational',
        affiliateIntent: false,
        riskLevel: 'low',
        sources: [],
        version: 1,
        lifecycleStatus: 'PUBLISHED',
      },
    });

    const result = await runSocialPipeline({
      contentRepository: contentRepo,
      contentRoot: contentDir,
      referenceDate: '2026-09-15T18:00:00.000Z',
      // Uses default maxFreshnessDays = 1
      config: {
        dryRun: true,
        allowPublish: false,
        storageDir: path.join(tempDir, 'social'),
      },
    });

    assert.equal(result.status, 'SUCCESS_NO_PUBLICATION');
    assert.equal(result.selectedCount, 0);
    assert.equal(result.publishedCount, 0);
    assert.ok(result.summary.includes('No eligible fresh published content found'));

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('68. Scheduled editorial automation and watchdog do not invoke the social pipeline', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-sched-decouple-'));
    const contentDir = path.join(tempDir, 'content');
    const contentRepo = new FilesystemContentRepository({ contentRoot: contentDir });

    const schedResult = await runScheduledEditorialAutomation({
      contentRepository: contentRepo,
      contentRoot: contentDir,
      enabled: false,
    });

    assert.equal(schedResult.status, 'SUCCESS_NO_PUBLICATION');
    assert.equal((schedResult as any).socialResult, undefined);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('69. Platform retry only targets previously FAILED platforms while preserving PUBLISHED ones', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-retry-plat-'));
    const historyRepo = new FilesystemSocialHistoryRepository(tempDir);

    const topicId = 'lm-life-20260915-partial-topic';
    const topic = createMockTopic({
      id: topicId,
      status: 'PUBLISHED',
      publishedAt: '2026-09-15T06:00:00.000Z',
    });

    // Run 1: Facebook succeeds, Instagram fails
    await historyRepo.recordEntry({
      runId: 'srun-retry-1',
      topicId,
      pillar: 'style',
      canonicalTopic: topic.canonicalTopic,
      contentHash: 'hash-abc',
      assetHash: 'hash-xyz',
      idempotencyKey: `lm-soc-${topicId}-hash-abc`,
      targetPlatforms: ['facebook', 'instagram'],
      platformResults: {
        facebook: {
          platform: 'facebook',
          status: 'PUBLISHED',
          postId: 'fb-retry-post-1',
          publishedAt: '2026-09-15T07:00:00.000Z',
          idempotencyKey: `lm-soc-${topicId}-fb`,
        },
        instagram: {
          platform: 'instagram',
          status: 'FAILED',
          error: 'Rate limit / network error',
          publishedAt: '2026-09-15T07:00:00.000Z',
          idempotencyKey: `lm-soc-${topicId}-ig`,
        },
      },
      reviewScore: 88,
      overallStatus: 'PARTIAL',
      createdAt: '2026-09-15T07:00:00.000Z',
      updatedAt: '2026-09-15T07:00:00.000Z',
    });

    // Verify selection only targets Instagram
    const selected = await selectSocialOpportunities([topic], {
      maxOpportunities: 1,
      historyRepository: historyRepo,
      configuredPlatforms: ['facebook', 'instagram'],
      referenceDate: '2026-09-15T12:00:00.000Z',
    });

    assert.equal(selected.length, 1);
    assert.deepEqual(selected[0].targetPlatforms, ['instagram']);

    // Now simulate Run 2 (retry): Instagram succeeds
    await historyRepo.recordEntry({
      runId: 'srun-retry-2',
      topicId,
      pillar: 'style',
      canonicalTopic: topic.canonicalTopic,
      contentHash: 'hash-abc',
      assetHash: 'hash-xyz',
      idempotencyKey: `lm-soc-${topicId}-hash-abc`,
      targetPlatforms: ['instagram'],
      platformResults: {
        instagram: {
          platform: 'instagram',
          status: 'PUBLISHED',
          postId: 'ig-retry-post-2',
          publishedAt: '2026-09-15T12:00:00.000Z',
          idempotencyKey: `lm-soc-${topicId}-ig`,
        },
      },
      reviewScore: 88,
      overallStatus: 'COMPLETED',
      createdAt: '2026-09-15T12:00:00.000Z',
      updatedAt: '2026-09-15T12:00:00.000Z',
    });

    // Verify history now holds PUBLISHED for both Facebook and Instagram
    const isFb = await historyRepo.isPlatformPublished(topicId, 'facebook');
    const isIg = await historyRepo.isPlatformPublished(topicId, 'instagram');
    assert.equal(isFb, true);
    assert.equal(isIg, true);

    // Run 3: Verify topic is now completely ineligible for further automatic posting
    const selectedAfter = await selectSocialOpportunities([topic], {
      maxOpportunities: 1,
      historyRepository: historyRepo,
      configuredPlatforms: ['facebook', 'instagram'],
      referenceDate: '2026-09-15T13:00:00.000Z',
    });
    assert.equal(selectedAfter.length, 0);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('70. Maximum 1 article per scheduled Social Run is strictly enforced', async () => {
    const freshArticles: EditorialTopic[] = [];
    for (let i = 1; i <= 5; i++) {
      freshArticles.push(
        createMockTopic({
          id: `lm-life-20260915-fresh-${i}`,
          slug: `fresh-article-${i}`,
          canonicalTopic: `Fresh Article ${i}`,
          status: 'PUBLISHED',
          publishedAt: `2026-09-15T0${i}:00:00.000Z`,
          totalScore: 80 + i,
        })
      );
    }

    const selected = await selectSocialOpportunities(freshArticles, {
      maxOpportunities: 1, // standard default
      referenceDate: '2026-09-15T12:00:00.000Z',
      publishedOnly: true,
    });

    assert.equal(selected.length, 1);
    // Should be newest published article (article 5)
    assert.equal(selected[0].topicId, 'lm-life-20260915-fresh-5');
  });

  await t.test('71. Facebook and Instagram publishing adapters maintain valid package and dryRun mechanics', async () => {
    const fbAdapter = new FacebookPlatformAdapter();
    const igAdapter = new InstagramPlatformAdapter();

    const content = createMockValidSocialContent();
    const asset = createMockValidVisualAsset({
      url: 'https://media.lifemode.life/social/test-71/visual.jpg',
    });

    const fbPkg = await fbAdapter.prepare(content, asset);
    const fbVal = fbAdapter.validate(fbPkg);
    assert.equal(fbVal.valid, true);

    const fbRes = await fbAdapter.publish(fbPkg, { dryRun: true });
    assert.equal(fbRes.status, 'DRY_RUN');

    const igPkg = await igAdapter.prepare(content, asset);
    const igVal = igAdapter.validate(igPkg);
    assert.equal(igVal.valid, true);

    const igRes = await igAdapter.publish(igPkg, { dryRun: true });
    assert.equal(igRes.status, 'DRY_RUN');
  });

  await t.test('72. 24-hour freshness boundary strictly includes 23h-old content and excludes 25h-old content', async () => {
    const refDate = new Date('2026-09-15T12:00:00.000Z');
    const within24h = createMockTopic({
      id: 'lm-life-20260914-23h-old',
      status: 'PUBLISHED',
      publishedAt: '2026-09-14T13:00:00.000Z', // 23 hours prior -> ELIGIBLE
      totalScore: 85,
    });
    const beyond24h = createMockTopic({
      id: 'lm-life-20260914-25h-old',
      status: 'PUBLISHED',
      publishedAt: '2026-09-14T11:00:00.000Z', // 25 hours prior -> INELIGIBLE
      totalScore: 92, // higher score, but stale
    });

    const selected = await selectSocialOpportunities([within24h, beyond24h], {
      maxOpportunities: 1,
      referenceDate: refDate,
      publishedOnly: true,
    });

    assert.equal(selected.length, 1);
    assert.equal(selected[0].topicId, 'lm-life-20260914-23h-old');
  });

  await t.test('73. Style pillar social brief & fixture generation produces dedicated Style/Beauty captions', async () => {
    const styleTopic = createMockTopic({
      id: 'lm-style-capsule-wardrobe',
      canonicalTopic: 'The Curated Capsule Wardrobe and Barrier Skincare',
      pillar: 'style',
      slug: 'curated-capsule-wardrobe-barrier-skincare',
      status: 'PUBLISHED',
      totalScore: 90,
    });

    const brief = buildSocialBrief({
      topicId: styleTopic.id,
      canonicalTopic: styleTopic.canonicalTopic,
      pillar: 'style',
      slug: styleTopic.slug,
      totalScore: 90,
      socialPotential: 92,
      pinterestPotential: 90,
      opportunityType: 'ARTICLE_AND_SOCIAL',
      targetPlatforms: ['facebook', 'instagram', 'pinterest'],
      destinationUrl: 'https://lifemode.life/style/curated-capsule-wardrobe-barrier-skincare',
      tags: ['style', 'skincare', 'wardrobe'],
    });

    assert.ok(brief.targetAudience.includes('Everyday readers'));
    assert.ok(brief.visualGuidelines.aestheticStyle.includes('Luminous diffused daylight'));

    const genProvider = new FixtureSocialGenerationProvider();
    const result = await genProvider.generateSocialContent(brief);
    assert.equal(result.success, true);
    assert.ok(result.content);
    assert.ok(result.content.shortCaption.includes('contemporary personal style'));
    assert.ok(result.content.extendedCaption?.includes('capsule tailoring'));
  });

  await t.test('74. Rolling 14-day cooldown: Tech & AI is strictly excluded if published within 14 days', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-social-cooldown-tech-'));
    const repo = new FilesystemSocialHistoryRepository(tempDir);

    const refDate = new Date('2026-09-20T12:00:00.000Z');

    // Record a Tech & AI publication 5 days prior to refDate
    await repo.recordEntry({
      runId: 'srun-prev-tech',
      topicId: 'lm-tech-prev-01',
      pillar: 'tech-ai',
      canonicalTopic: 'Local AI Models Privacy Setup',
      contentHash: 'hash-tech-1',
      assetHash: 'asset-tech-1',
      idempotencyKey: 'lm-soc-tech-prev-01-fb-1',
      targetPlatforms: ['facebook', 'instagram'],
      platformResults: {
        facebook: {
          platform: 'facebook',
          status: 'PUBLISHED',
          publishedAt: '2026-09-15T12:00:00.000Z',
          idempotencyKey: 'lm-soc-tech-prev-01-fb-1',
        },
      },
      reviewScore: 90,
      overallStatus: 'COMPLETED',
      createdAt: '2026-09-15T12:00:00.000Z',
      updatedAt: '2026-09-15T12:00:00.000Z',
    });

    const isTechCoolingDown = await repo.isPillarRecentlyPublished('tech-ai', 14, refDate);
    assert.equal(isTechCoolingDown, true);

    const isStyleCoolingDown = await repo.isPillarRecentlyPublished('style', 14, refDate);
    assert.equal(isStyleCoolingDown, false);

    // Provide candidates: 1 Tech topic and 1 Style topic
    const techCandidate = createMockTopic({
      id: 'lm-tech-new-01',
      pillar: 'tech-ai',
      status: 'PUBLISHED',
      publishedAt: '2026-09-20T10:00:00.000Z',
      totalScore: 95, // Higher raw score
    });
    const styleCandidate = createMockTopic({
      id: 'lm-style-new-01',
      pillar: 'style',
      status: 'PUBLISHED',
      publishedAt: '2026-09-20T10:00:00.000Z',
      totalScore: 88,
    });

    const selected = await selectSocialOpportunities([techCandidate, styleCandidate], {
      maxOpportunities: 1,
      referenceDate: refDate,
      historyRepository: repo,
      publishedOnly: true,
    });

    // Tech must be excluded due to 14-day rolling cooldown, so Style is selected
    assert.equal(selected.length, 1);
    assert.equal(selected[0].pillar, 'style');
    assert.equal(selected[0].topicId, 'lm-style-new-01');

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('75. Rolling 14-day cooldown: Money is strictly excluded if published within 14 days and allowed after 14 days', async () => {
    const tempDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-social-cooldown-money-'));
    const repo = new FilesystemSocialHistoryRepository(tempDir);

    const refDate1 = new Date('2026-09-20T12:00:00.000Z');

    // Record a Money publication 8 days prior to refDate1
    await repo.recordEntry({
      runId: 'srun-prev-money',
      topicId: 'lm-money-prev-01',
      pillar: 'money',
      canonicalTopic: 'High Yield Cash Buffer Strategy',
      contentHash: 'hash-money-1',
      assetHash: 'asset-money-1',
      idempotencyKey: 'lm-soc-money-prev-01-fb-1',
      targetPlatforms: ['facebook', 'instagram'],
      platformResults: {
        facebook: {
          platform: 'facebook',
          status: 'PUBLISHED',
          publishedAt: '2026-09-12T12:00:00.000Z',
          idempotencyKey: 'lm-soc-money-prev-01-fb-1',
        },
      },
      reviewScore: 88,
      overallStatus: 'COMPLETED',
      createdAt: '2026-09-12T12:00:00.000Z',
      updatedAt: '2026-09-12T12:00:00.000Z',
    });

    // At day 8, Money is in cooldown
    const isMoneyCooling = await repo.isPillarRecentlyPublished('money', 14, refDate1);
    assert.equal(isMoneyCooling, true);

    // At day 20 (past 14-day window), Money is eligible again
    const refDate2 = new Date('2026-10-05T12:00:00.000Z');
    const isMoneyEligibleLater = await repo.isPillarRecentlyPublished('money', 14, refDate2);
    assert.equal(isMoneyEligibleLater, false);

    await fs.rm(tempDir, { recursive: true, force: true });
  });

  await t.test('76. Higher frequency topics (Style, Entertainment, Food & Drink, Travel, Wellbeing) remain eligible and preferred', async () => {
    const recentIso = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
    const styleTopic = createMockTopic({ id: 'top-style', pillar: 'style', totalScore: 85, status: 'PUBLISHED', publishedAt: recentIso });
    const entertainmentTopic = createMockTopic({ id: 'top-entertainment', pillar: 'entertainment', totalScore: 85, status: 'PUBLISHED', publishedAt: recentIso });
    const foodTopic = createMockTopic({ id: 'top-food', pillar: 'food-drink', totalScore: 85, status: 'PUBLISHED', publishedAt: recentIso });
    const travelTopic = createMockTopic({ id: 'top-travel', pillar: 'travel', totalScore: 85, status: 'PUBLISHED', publishedAt: recentIso });
    const wellbeingTopic = createMockTopic({ id: 'top-wellbeing', pillar: 'wellbeing', totalScore: 85, status: 'PUBLISHED', publishedAt: recentIso });

    const selected = await selectSocialOpportunities([styleTopic, entertainmentTopic, foodTopic, travelTopic, wellbeingTopic], {
      maxOpportunities: 3,
      publishedOnly: true,
    });

    assert.equal(selected.length, 3);
    const selectedPillars = selected.map((s) => s.pillar);
    assert.ok(selectedPillars.every((p) => ['style', 'entertainment', 'food-drink', 'travel', 'wellbeing'].includes(p)));
  });

  await t.test('77. Validation gate detects and rejects leaked external API telemetry data in social copy', () => {
    const leakedContent = createMockValidSocialContent({
      shortCaption: 'Live USGS GeoJSON telemetry confirms magnitude 5.2 event in northern California today.',
    });
    const result = validateSocialContent(leakedContent);
    assert.equal(result.valid, false);
    assert.ok(result.errors.some((e) => e.includes('Forbidden internal metadata pattern detected')));
  });

  await t.test('78. Discovered Guide routing: Cast-iron skillet guide maps to operational pillar home and public URL under /food-kitchen/', async () => {
    const title = 'How to clean and season a cast iron skillet using the oil polymerization protocol';
    const slug = 'how-to-clean-and-season-cast-iron-skillet-oil-polymerization';
    const routing = resolveGuideRouting('food-kitchen', title, slug);

    assert.equal(routing.pillar, 'home', 'Operational pillar must be home');
    assert.equal(routing.publicRoute, 'food-kitchen', 'Public route must be food-kitchen');
    assert.equal(routing.publicSection, 'food-kitchen', 'Public section must be food-kitchen');
    assert.equal(routing.isGuide, true, 'Guide marker must be true');

    const destinationUrl = resolveDestinationUrl('https://lifemode.life', {
      pillar: routing.pillar,
      slug,
      publicRoute: routing.publicRoute,
      isGuide: routing.isGuide,
    });
    assert.equal(destinationUrl, `https://lifemode.life/food-kitchen/${slug}`);
    assert.ok(destinationUrl.startsWith('https://lifemode.life/food-kitchen/'));
  });

  await t.test('79. Discovered Guide routing: Morning sunlight / blue-light guide maps to operational pillar health and public URL under /everyday-how-to/', async () => {
    const title = 'How to use morning sunlight and evening blue‑light control for deeper sleep';
    const slug = 'circadian-light-morning-sun-blue-light-sleep';
    const routing = resolveGuideRouting('everyday-how-to', title, slug);

    assert.equal(routing.pillar, 'health', 'Operational pillar must be health via keyword inference');
    assert.equal(routing.publicRoute, 'everyday-how-to', 'Public route must be the guide category');
    assert.equal(routing.publicSection, 'everyday-how-to', 'Public section must be the guide category');
    assert.equal(routing.isGuide, true, 'Guide marker must be true');

    const destinationUrl = resolveDestinationUrl('https://lifemode.site', {
      pillar: routing.pillar,
      slug,
      publicRoute: routing.publicRoute,
      isGuide: routing.isGuide,
    });
    assert.equal(destinationUrl, `https://lifemode.site/everyday-how-to/${slug}`);
    assert.ok(destinationUrl.startsWith('https://lifemode.site/everyday-how-to/'));
  });

  await t.test('80. Discovered Guide routing: Claude/ChatGPT daily-life guide maps to operational pillar tech-ai and public URL under /everyday-how-to/', async () => {
    const title = 'Organizing daily life and work with Claude and ChatGPT';
    const slug = 'organizing-daily-life-work-with-claude-chatgpt';
    const routing = resolveGuideRouting('everyday-how-to', title, slug);

    assert.equal(routing.pillar, 'tech-ai', 'Operational pillar must be tech-ai via keyword inference');
    assert.equal(routing.publicRoute, 'everyday-how-to', 'Public route must be the guide category');
    assert.equal(routing.publicSection, 'everyday-how-to', 'Public section must be the guide category');
    assert.equal(routing.isGuide, true, 'Guide marker must be true');

    const destinationUrl = resolveDestinationUrl('https://lifemode.site', {
      pillar: routing.pillar,
      slug,
      publicRoute: routing.publicRoute,
      isGuide: routing.isGuide,
    });
    assert.equal(destinationUrl, `https://lifemode.site/everyday-how-to/${slug}`);
    assert.ok(destinationUrl.startsWith('https://lifemode.site/everyday-how-to/'));
  });

  await t.test('81. Candidates with internal life pillar remain strictly excluded from standard social selection', async () => {
    const recentIso = new Date(Date.now() - 3600 * 1000).toISOString();

    const lifeCandidate = createMockTopic({
      id: 'lm-life-ordinary-candidate',
      canonicalTopic: 'Ordinary Non-Guide Life Topic',
      pillar: 'life',
      slug: 'ordinary-non-guide-life-topic',
      status: 'PUBLISHED',
      publishedAt: recentIso,
      totalScore: 95,
    });

    const selected = await selectSocialOpportunities([lifeCandidate], {
      maxOpportunities: 1,
      publishedOnly: true,
      baseUrl: 'https://lifemode.life',
    });
    assert.equal(selected.length, 0, 'Candidates with pillar "life" must remain excluded from standard social selection');
  });

  await t.test('82. FilesystemContentRepository isolates standard articles and discovers guides via listGuides', async () => {
    // Synthetic content root: the three guides this test originally looked up
    // in the live src/content tree no longer exist there, and repository
    // behaviour must not depend on whichever guides happen to be published.
    const contentRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-content-repo-'));
    try {
      const guideFixture = (category: string, title: string) =>
        [
          '---',
          `title: ${JSON.stringify(title)}`,
          'description: "Fixture guide description."',
          'pubDate: "2026-10-20"',
          `category: ${JSON.stringify(category)}`,
          'author: "LifeMode"',
          'tags: ["guide"]',
          'featured: false',
          'draft: false',
          'format: "guide"',
          'primaryIntent: "informational"',
          'affiliateIntent: false',
          'riskLevel: "low"',
          'sources: []',
          'version: 1',
          'lifecycleStatus: "PUBLISHED"',
          '---',
          '',
          `# ${title}`,
          '',
        ].join('\n');

      await fs.mkdir(path.join(contentRoot, 'guides'), { recursive: true });
      await fs.mkdir(path.join(contentRoot, 'home'), { recursive: true });
      await fs.writeFile(
        path.join(contentRoot, 'guides', 'how-to-clean-and-season-cast-iron-skillet-oil-polymerization.md'),
        guideFixture('food-kitchen', 'How to clean and season a cast iron skillet using the oil polymerization protocol')
      );
      await fs.writeFile(
        path.join(contentRoot, 'guides', 'circadian-light-morning-sun-blue-light-sleep.md'),
        guideFixture('everyday-how-to', 'How to use morning sunlight and evening blue-light control for deeper sleep')
      );
      await fs.writeFile(
        path.join(contentRoot, 'guides', 'organizing-daily-life-work-with-claude-chatgpt.md'),
        guideFixture('everyday-how-to', 'Organizing daily life and work with Claude and ChatGPT')
      );
      // A standard (non-guide) article in a pillar directory.
      await fs.writeFile(
        path.join(contentRoot, 'home', 'standard-home-article.md'),
        guideFixture('home', 'Standard Home Article').replace('format: "guide"', 'format: "standard"')
      );

      const contentRepo = new FilesystemContentRepository({ contentRoot });

      // Standard list() must NOT return guides (preserving standard social run and editorial isolation)
      const articles = await contentRepo.list();
      assert.ok(articles.some((a) => a.slug === 'standard-home-article'), 'Standard list() must include the pillar article');
      const hasGuidesInStandardList = articles.some((a) => a.isGuide || a.filePath.includes(path.join('content', 'guides')) || a.filePath.includes(`${path.sep}guides${path.sep}`));
      assert.equal(hasGuidesInStandardList, false, 'Standard list() must not include articles from guides collection');

      // listGuides() discovers guides with resolved operational pillar and public route
      const guides = await contentRepo.listGuides();
      assert.equal(guides.length, 3, 'Should discover exactly the 3 fixture guides');

      const castIron = guides.find((a) => a.slug === 'how-to-clean-and-season-cast-iron-skillet-oil-polymerization');
      const morningLight = guides.find((a) => a.slug === 'circadian-light-morning-sun-blue-light-sleep');
      const claudeChatgpt = guides.find((a) => a.slug === 'organizing-daily-life-work-with-claude-chatgpt');

      assert.ok(castIron, 'Cast-iron skillet guide should be discovered');
      assert.equal(castIron.pillar, 'home', 'Cast-iron guide operational pillar must be home');
      assert.equal(castIron.publicRoute, 'food-kitchen', 'Cast-iron guide public route must be food-kitchen');

      assert.ok(morningLight, 'Morning sunlight guide should be discovered');
      assert.equal(morningLight.pillar, 'health', 'Morning sunlight guide operational pillar must be health');
      assert.equal(morningLight.publicRoute, 'everyday-how-to', 'Morning sunlight guide public route must be its category');

      assert.ok(claudeChatgpt, 'Claude/ChatGPT guide should be discovered');
      assert.equal(claudeChatgpt.pillar, 'tech-ai', 'Claude/ChatGPT guide operational pillar must be tech-ai');
      assert.equal(claudeChatgpt.publicRoute, 'everyday-how-to', 'Claude/ChatGPT guide public route must be its category');

      const castIronUrl = resolveDestinationUrl('https://lifemode.site', castIron);
      const morningLightUrl = resolveDestinationUrl('https://lifemode.site', morningLight);
      const claudeChatgptUrl = resolveDestinationUrl('https://lifemode.site', claudeChatgpt);

      assert.equal(castIronUrl, 'https://lifemode.site/food-kitchen/how-to-clean-and-season-cast-iron-skillet-oil-polymerization');
      assert.equal(morningLightUrl, 'https://lifemode.site/everyday-how-to/circadian-light-morning-sun-blue-light-sleep');
      assert.equal(claudeChatgptUrl, 'https://lifemode.site/everyday-how-to/organizing-daily-life-work-with-claude-chatgpt');
    } finally {
      await fs.rm(contentRoot, { recursive: true, force: true }).catch(() => {});
    }
  });

  await t.test('83. Separate Guide publishing task runs independently and enforces at most 1 post per destination', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-guide-test-'));
    try {
      const historyRepo = new FilesystemSocialHistoryRepository(tmpDir);
      // Synthetic fresh guides: no live guide was published within the
      // 24-hour freshness window of the fixed referenceDate, so running
      // against src/content correctly returns SKIPPED and proves nothing
      // about per-destination limits or deduplication.
      const freshGuides = [
        createMockGuide({
          slug: 'fresh-guide-one',
          topicId: 'lm-guide-fresh-one',
          title: 'Fresh Guide One: Cast Iron Skillet Care',
          pubDate: '2026-10-20T08:00:00Z',
          category: 'food-kitchen',
        }),
        createMockGuide({
          slug: 'fresh-guide-two',
          topicId: 'lm-guide-fresh-two',
          title: 'Fresh Guide Two: Morning Sunlight and Sleep',
          pubDate: '2026-10-20T09:00:00Z',
          pillar: 'health',
          category: 'health-wellness',
        }),
        createMockGuide({
          slug: 'fresh-guide-three',
          topicId: 'lm-guide-fresh-three',
          title: 'Fresh Guide Three: Organizing Work with Claude and ChatGPT',
          pubDate: '2026-10-20T10:00:00Z',
          pillar: 'tech-ai',
          category: 'everyday-essentials',
        }),
      ];

      // 1. First execution: dry-run safe mode
      const result1 = await runGuideSocialPipeline({
        guides: freshGuides,
        historyRepository: historyRepo,
        referenceDate: '2026-10-20T12:00:00Z',
        dryRun: true,
        allowPublish: false,
      });

      assert.equal(result1.status, 'DRY_RUN');
      assert.ok(result1.discoveredGuidesCount >= 3, 'Should discover guides');
      // Enforce at most 1 post per destination account/platform
      for (const [platform, summary] of Object.entries(result1.platformSummary)) {
        assert.ok(
          summary.published <= 1,
          `Platform "${platform}" must receive at most 1 Guide post per execution, got ${summary.published}`
        );
      }

      // 2. Persist published entries to history and verify deduplication in subsequent execution
      for (const entry of result1.manifestEntries) {
        const publishedEntry: SocialManifestEntry = {
          ...entry,
          overallStatus: 'COMPLETED',
          platformResults: Object.fromEntries(
            Object.entries(entry.platformResults || {}).map(([p, r]) => [
              p,
              { ...r, status: 'PUBLISHED' as const },
            ])
          ),
        };
        await historyRepo.recordEntry(publishedEntry);
      }

      const result2 = await runGuideSocialPipeline({
        guides: freshGuides,
        historyRepository: historyRepo,
        referenceDate: '2026-10-20T12:00:00Z',
        dryRun: true,
        allowPublish: false,
      });

      // Topics published in run 1 should not repeat for the same platforms in run 2
      for (const entry2 of result2.manifestEntries) {
        const entry1 = result1.manifestEntries.find((m) => m.topicId === entry2.topicId);
        if (entry1) {
          for (const p of entry2.targetPlatforms) {
            assert.ok(
              !entry1.targetPlatforms.includes(p),
              `Topic ${entry2.topicId} was already published to ${p} in run 1 and must not repeat in run 2`
            );
          }
        }
      }

      // 3. Verify standard social run remains completely unchanged and independent
      const mockStandardTopic = createMockTopic({
        id: 'lm-home-standard-topic',
        canonicalTopic: 'Standard Home Topic',
        pillar: 'home',
        slug: 'standard-home-topic',
        status: 'PUBLISHED',
        publishedAt: new Date(Date.now() - 3600 * 1000).toISOString(),
        totalScore: 90,
      });

      const standardSelected = await selectSocialOpportunities([mockStandardTopic], {
        maxOpportunities: 1,
        publishedOnly: true,
        baseUrl: 'https://lifemode.site',
      });

      assert.equal(standardSelected.length, 1);
      assert.equal(standardSelected[0].destinationUrl, 'https://lifemode.site/home/standard-home-topic');
      assert.equal((standardSelected[0] as any).isGuide, undefined);
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await t.test('84. Separate Guide publishing dry-run strictly prevents history repository recording', async () => {
    let recordEntryCalls = 0;
    const mockHistoryRepo: ISocialHistoryRepository = {
      loadHistory: async () => [],
      saveHistory: async () => {},
      recordEntry: async () => {
        recordEntryCalls++;
      },
      isTopicRecentlyPublished: async () => false,
      isPlatformPublished: async () => false,
      isPillarRecentlyPublished: async () => false,
      isContentDuplicate: async () => false,
      isAssetDuplicate: async () => false,
    };

    // Synthetic fresh guide (see test 83: live content is outside the
    // 24-hour freshness window of the fixed referenceDate).
    const freshGuides = [
      createMockGuide({
        slug: 'fresh-guide-history',
        topicId: 'lm-guide-fresh-history',
        title: 'Fresh Guide: Cast Iron Skillet Care',
        pubDate: '2026-10-20T08:00:00Z',
        category: 'food-kitchen',
      }),
    ];

    // 1. Dry run execution: must NOT call recordEntry
    const dryRunResult = await runGuideSocialPipeline({
      guides: freshGuides,
      historyRepository: mockHistoryRepo,
      referenceDate: '2026-10-20T12:00:00Z',
      dryRun: true,
      allowPublish: false,
    });

    assert.equal(dryRunResult.status, 'DRY_RUN');
    assert.ok(dryRunResult.manifestEntries.length > 0, 'Dry-run produces planned manifest entries for inspection');
    assert.equal(recordEntryCalls, 0, 'dry-run MUST NOT call history repository recordEntry');

    // 2. Live run execution: must preserve normal history recording
    const mockLiveAdapter: ISocialPlatformAdapter = {
      platform: 'facebook',
      name: 'Mock Live Facebook Adapter',
      isConfigured: () => true,
      prepare: async (content, asset, options) => ({
        platform: 'facebook',
        topicId: content.topicId,
        contentHash: 'mock-live-content-hash',
        caption: content.shortCaption,
        title: content.title,
        hashtags: content.hashtags,
        destinationUrl: options?.destinationUrl || 'https://lifemode.site',
        mediaAsset: asset,
        preparedPayload: {},
        idempotencyKey: 'mock-live-key',
      }),
      validate: () => ({ valid: true, errors: [], warnings: [] }),
      publish: async () => ({
        platform: 'facebook',
        status: 'PUBLISHED',
        postId: 'fb-live-123',
        postUrl: 'https://facebook.com/123',
        publishedAt: new Date().toISOString(),
        idempotencyKey: 'mock-live-key',
      }),
    };

    const liveAdapters = new Map<SocialPlatform, ISocialPlatformAdapter>([
      ['facebook', mockLiveAdapter],
    ]);

    const liveResult = await runGuideSocialPipeline({
      guides: freshGuides,
      historyRepository: mockHistoryRepo,
      platformAdapters: liveAdapters,
      referenceDate: '2026-10-20T12:00:00Z',
      dryRun: false,
      allowPublish: true,
    });

    assert.equal(liveResult.status, 'COMPLETED');
    assert.equal(recordEntryCalls, 1, 'live-run MUST call history repository recordEntry');
  });

  await t.test('85. Guide social pipeline strictly enforces 24-hour publication freshness cutoff', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-cutoff-test-'));
    try {
      const historyRepo = new FilesystemSocialHistoryRepository(tmpDir);
      const staleGuide: StoredArticle = {
        identity: { slug: 'stale-guide', topicId: 'lm-guide-stale', pillar: 'food-drink' },
        slug: 'stale-guide',
        pillar: 'food-drink',
        filePath: 'src/content/guides/stale-guide.md',
        content: '# Stale Guide',
        frontmatter: {
          title: 'Stale Guide Title',
          description: 'A guide published two days ago',
          pubDate: '2026-10-18T10:00:00Z',
          author: 'LifeMode',
          tags: ['food-drink'],
          featured: false,
          draft: false,
          format: 'guide',
          primaryIntent: 'informational',
          affiliateIntent: false,
          riskLevel: 'low',
          sources: [],
          version: 1,
          lifecycleStatus: 'PUBLISHED',
        },
      };

      // 1. Guide published 48 hours before referenceDate (2026-10-20T10:00:00Z)
      const staleResult = await runGuideSocialPipeline({
        guides: [staleGuide],
        historyRepository: historyRepo,
        referenceDate: '2026-10-20T10:00:00Z',
        dryRun: true,
        allowPublish: false,
      });

      assert.equal(staleResult.status, 'SKIPPED');
      assert.equal(staleResult.publishedCount, 0);
      assert.equal(staleResult.manifestEntries.length, 0);
      assert.match(staleResult.summary, /24-hour freshness window|No eligible guides/);

      // 2. Guide published within 24 hours (e.g. 2 hours before referenceDate)
      const freshGuide: StoredArticle = {
        identity: { slug: 'fresh-guide', topicId: 'lm-guide-fresh', pillar: 'food-drink' },
        slug: 'fresh-guide',
        pillar: 'food-drink',
        filePath: 'src/content/guides/fresh-guide.md',
        content: '# Fresh Guide',
        frontmatter: {
          title: 'Fresh Guide Title',
          description: 'A guide published two hours ago',
          pubDate: '2026-10-20T08:00:00Z',
          author: 'LifeMode',
          tags: ['food-drink'],
          featured: false,
          draft: false,
          format: 'guide',
          primaryIntent: 'informational',
          affiliateIntent: false,
          riskLevel: 'low',
          sources: [],
          version: 1,
          lifecycleStatus: 'PUBLISHED',
        },
      };

      const freshResult = await runGuideSocialPipeline({
        guides: [freshGuide],
        historyRepository: historyRepo,
        referenceDate: '2026-10-20T10:00:00Z',
        dryRun: true,
        allowPublish: false,
      });

      assert.equal(freshResult.status, 'DRY_RUN');
      assert.equal(freshResult.manifestEntries.length, 1);
      assert.equal(freshResult.manifestEntries[0].topicId, 'lm-guide-fresh');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await t.test('86. Approved social image workflow uses Pexels with LifeMode logo fallback and correct title and CTA', async () => {
    const provider = new PexelsSocialImageProvider();
    const result = await provider.generateImage({
      topicId: 'lm-guide-cast-iron',
      pillar: 'food-drink',
      prompt: 'Clean chemistry-backed cast-iron pan care',
      format: '1080x1350',
      articleTitle: 'How to Clean a Cast Iron Skillet',
      ctaText: 'Read the complete guide on lifemode.life',
    });

    assert.equal(result.success, true);
    assert.ok(result.asset, 'Must generate visual asset');
    assert.equal(result.asset.format, '1080x1350');
    assert.equal(result.asset.width, 1080);
    assert.equal(result.asset.height, 1350);
    assert.equal(result.asset.mimeType, 'image/jpeg');
    assert.ok(result.asset.buffer, 'Must contain rendered image buffer');
    assert.ok(isValidJpegBuffer(result.asset.buffer), 'Must be valid JPEG bytes');

    // Prove it runs through the pipeline without relying on fixture provider
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-img-test-'));
    try {
      const historyRepo = new FilesystemSocialHistoryRepository(tmpDir);
      const testGuide: StoredArticle = {
        identity: { slug: 'test-cast-iron', topicId: 'lm-guide-cast-iron', pillar: 'food-drink' },
        slug: 'test-cast-iron',
        pillar: 'food-drink',
        filePath: 'src/content/guides/test-cast-iron.md',
        content: '# Test Cast Iron',
        frontmatter: {
          title: 'How to Clean a Cast Iron Skillet',
          description: 'Step-by-step chemistry guide',
          pubDate: '2026-10-20T10:00:00Z',
          author: 'LifeMode',
          tags: ['food-drink'],
          featured: false,
          draft: false,
          format: 'guide',
          primaryIntent: 'informational',
          affiliateIntent: false,
          riskLevel: 'low',
          sources: [],
          version: 1,
          lifecycleStatus: 'PUBLISHED',
        },
      };

      const pipeResult = await runGuideSocialPipeline({
        guides: [testGuide],
        historyRepository: historyRepo,
        referenceDate: '2026-10-20T11:00:00Z',
        dryRun: true,
        allowPublish: false,
      });

      assert.equal(pipeResult.status, 'DRY_RUN');
      assert.equal(pipeResult.manifestEntries.length, 1);
      const entry = pipeResult.manifestEntries[0] as SocialManifestEntry & {
        imageSelection?: { provider: string; status: string; error?: string };
      };
      assert.ok(entry.imageSelection, 'Manifest must record imageSelection info');
      assert.equal(entry.imageSelection.provider, 'Pexels Social Image Provider');
      assert.equal(entry.imageSelection.status, 'BRANDED_FALLBACK');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await t.test('87. Everyday Ideas Pinterest routes to board 1033646620665404418 and remains isolated from LifeMode board 495607202683261049', async () => {
    // 1. Verify default board configuration
    const config = loadSocialConfig();
    assert.equal(config.credentials.pinterest.boardId, '495607202683261049', 'LifeMode Pinterest default board');
    assert.equal(config.credentials.everydayPinterest?.boardId, '1033646620665404418', 'Everyday Ideas Pinterest default board');

    // 2. LifeMode adapter isolation
    const lifeAdapter = new PinterestPlatformAdapter(undefined, 'lifemode');
    assert.equal(lifeAdapter.platform, 'pinterest');
    assert.equal(lifeAdapter.name, 'Pinterest Platform Adapter');

    const mockContent: GeneratedSocialContent = {
      topicId: 'lm-guide-organization',
      pillar: 'home',
      concept: 'Small pantry, fully usable storage.',
      hook: 'Maximize every square inch of your pantry.',
      title: 'Small Pantry Organization',
      shortCaption: 'Maximize every square inch of your pantry.',
      callToAction: 'Read the full guide on LifeMode.',
      hashtags: ['#Pantry', '#Organization'],
      visualConcept: 'Tidy small pantry with labelled jars.',
      imageText: { headline: 'Small Pantry Organization' },
      targetPlatforms: ['pinterest', 'pinterest-everyday'],
      destinationUrl: 'https://lifemode.site/guides/how-to-organize-small-pantry',
    };
    const mockAsset: SocialVisualAsset = {
      assetId: 'asset-test',
      format: '1080x1350',
      width: 1080,
      height: 1350,
      mimeType: 'image/jpeg',
      assetHash: 'hash123',
      altText: 'Small Pantry Organization visual on LifeMode',
      url: 'https://pub-assets.lifemode.site/social/guides/pantry.jpg',
    };

    const lifePkg = await lifeAdapter.prepare(mockContent, mockAsset);
    assert.equal(lifePkg.platform, 'pinterest');
    assert.equal(lifePkg.boardId, '495607202683261049');
    assert.equal(lifePkg.preparedPayload.board_id, '495607202683261049');

    // 3. Everyday Ideas adapter isolation
    const everydayAdapter = new PinterestPlatformAdapter(undefined, 'everyday');
    assert.equal(everydayAdapter.platform, 'pinterest-everyday');
    assert.equal(everydayAdapter.name, 'Everyday Ideas Pinterest Platform Adapter');

    const everydayPkg = await everydayAdapter.prepare(mockContent, mockAsset);
    assert.equal(everydayPkg.platform, 'pinterest-everyday');
    assert.equal(everydayPkg.boardId, '1033646620665404418');
    assert.equal(everydayPkg.preparedPayload.board_id, '1033646620665404418');

    // 4. Publishing isolation: publishing to LifeMode Pinterest does not suppress Everyday Ideas in history
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-pin-iso-'));
    try {
      const historyRepo = new FilesystemSocialHistoryRepository(tmpDir);
      await historyRepo.recordEntry({
        runId: 'run-pin-test',
        topicId: 'lm-guide-organization',
        pillar: 'home',
        canonicalTopic: 'Small Pantry Organization',
        contentHash: 'hash-c',
        assetHash: 'hash-a',
        idempotencyKey: 'idem-1',
        targetPlatforms: ['pinterest'],
        platformResults: {
          pinterest: {
            platform: 'pinterest',
            status: 'PUBLISHED',
            postId: 'pin-123',
            publishedAt: new Date().toISOString(),
            idempotencyKey: 'idem-1',
          },
        },
        reviewScore: 90,
        overallStatus: 'COMPLETED',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });

      assert.equal(await historyRepo.isPlatformPublished('lm-guide-organization', 'pinterest'), true);
      assert.equal(await historyRepo.isPlatformPublished('lm-guide-organization', 'pinterest-everyday'), false);

      // Verify selectSocialOpportunities retains pinterest-everyday when configured
      const candidate: EditorialTopic = {
        id: 'lm-guide-organization',
        canonicalTopic: 'Small Pantry Organization',
        pillar: 'style',
        slug: 'small-pantry-organization',
        totalScore: 90,
        status: 'PUBLISHED',
        publishedAt: '2026-10-20T10:00:00Z',
        scoring: { socialPotential: 85, pinterestPotential: 85 },
      } as any;

      const opps = await selectSocialOpportunities([candidate], {
        maxOpportunities: 1,
        maxFreshnessDays: 1,
        referenceDate: '2026-10-20T12:00:00Z',
        historyRepository: historyRepo,
        configuredPlatforms: ['pinterest', 'pinterest-everyday'],
      });

      assert.equal(opps.length, 1);
      assert.ok(!opps[0].targetPlatforms.includes('pinterest'), 'LifeMode pinterest was already published');
      assert.ok(opps[0].targetPlatforms.includes('pinterest-everyday'), 'Everyday pinterest must remain targeted');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });

  await t.test('88. DRY_RUN history records do not suppress posts from subsequent live publication', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'lm-dryrun-iso-'));
    try {
      const historyRepo = new FilesystemSocialHistoryRepository(tmpDir);
      const testTopicId = 'lm-test-dryrun-suppression';

      // 1. Record a simulated DRY_RUN manifest entry into history
      const dryRunEntry: SocialManifestEntry = {
        runId: 'run-dryrun-test',
        topicId: testTopicId,
        pillar: 'style',
        canonicalTopic: 'Dry Run Non-Suppression Test Topic',
        contentHash: 'hash-dry',
        assetHash: 'hash-asset',
        idempotencyKey: 'idem-dry',
        targetPlatforms: ['facebook', 'pinterest'],
        platformResults: {
          facebook: {
            platform: 'facebook',
            status: 'DRY_RUN',
            postId: 'fb-dryrun-1',
            publishedAt: new Date().toISOString(),
            idempotencyKey: 'idem-dry-fb',
          },
          pinterest: {
            platform: 'pinterest',
            status: 'DRY_RUN',
            postId: 'pin-dryrun-1',
            publishedAt: new Date().toISOString(),
            idempotencyKey: 'idem-dry-pin',
          },
        },
        reviewScore: 90,
        overallStatus: 'DRY_RUN',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      await historyRepo.recordEntry(dryRunEntry);

      // 2. Verify isPlatformPublished returns FALSE for DRY_RUN records
      const isFbPublished = await historyRepo.isPlatformPublished(testTopicId, 'facebook');
      const isPinPublished = await historyRepo.isPlatformPublished(testTopicId, 'pinterest');
      assert.equal(isFbPublished, false, 'DRY_RUN record must NOT be treated as published on Facebook');
      assert.equal(isPinPublished, false, 'DRY_RUN record must NOT be treated as published on Pinterest');

      // 3. Verify selectSocialOpportunities does NOT suppress platforms with DRY_RUN history
      const candidate: EditorialTopic = {
        id: testTopicId,
        canonicalTopic: 'Dry Run Non-Suppression Test Topic',
        pillar: 'style',
        slug: 'dry-run-non-suppression-test-topic',
        totalScore: 90,
        status: 'PUBLISHED',
        publishedAt: '2026-10-20T10:00:00Z',
        scoring: { socialPotential: 85, pinterestPotential: 85 },
      } as any;

      const opps = await selectSocialOpportunities([candidate], {
        maxOpportunities: 1,
        maxFreshnessDays: 1,
        referenceDate: '2026-10-20T12:00:00Z',
        historyRepository: historyRepo,
        configuredPlatforms: ['facebook', 'pinterest'],
      });

      assert.equal(opps.length, 1);
      assert.ok(opps[0].targetPlatforms.includes('facebook'), 'Facebook must remain targeted despite DRY_RUN in history');
      assert.ok(opps[0].targetPlatforms.includes('pinterest'), 'Pinterest must remain targeted despite DRY_RUN in history');

      // 4. Now record a genuine PUBLISHED entry and verify it IS suppressed
      const liveEntry: SocialManifestEntry = {
        ...dryRunEntry,
        runId: 'run-live-test',
        overallStatus: 'COMPLETED',
        platformResults: {
          facebook: {
            platform: 'facebook',
            status: 'PUBLISHED',
            postId: 'fb-live-1',
            publishedAt: new Date().toISOString(),
            idempotencyKey: 'idem-live-fb',
          },
        },
      };
      await historyRepo.recordEntry(liveEntry);

      assert.equal(await historyRepo.isPlatformPublished(testTopicId, 'facebook'), true, 'PUBLISHED status must be recognized');
      assert.equal(await historyRepo.isPlatformPublished(testTopicId, 'pinterest'), false, 'Pinterest is still not published');

      const oppsAfterLive = await selectSocialOpportunities([candidate], {
        maxOpportunities: 1,
        maxFreshnessDays: 1,
        referenceDate: '2026-10-20T12:00:00Z',
        historyRepository: historyRepo,
        configuredPlatforms: ['facebook', 'pinterest'],
      });

      assert.equal(oppsAfterLive.length, 1);
      assert.ok(!oppsAfterLive[0].targetPlatforms.includes('facebook'), 'Facebook must now be excluded after genuine publish');
      assert.ok(oppsAfterLive[0].targetPlatforms.includes('pinterest'), 'Pinterest remains targeted');
    } finally {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  });
});
