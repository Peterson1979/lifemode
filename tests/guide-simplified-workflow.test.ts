import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  parseArticleTitleAndBody,
  generateDeterministicMetadata,
  processArticleMetadata,
  formatGuideMarkdown,
  computeReadingTime,
  type GuideData,
} from '../src/lib/editorial/cms/guides.ts';
import { VALID_GUIDE_CATEGORIES } from '../src/lib/editorial/cms/types.ts';
import { saveDraft, getDraft, deleteDraft } from '../src/lib/editorial/cms/drafts.ts';
import { validateGuideData, publishGuide } from '../src/lib/editorial/cms/publisher.ts';
import { uploadMediaAsset, listMediaAssets } from '../src/lib/editorial/cms/media.ts';

const SAMPLE_COMPLETE_ARTICLE = `# The Ultimate Guide to Restoring Cast-Iron Cookware

Cast-iron cookware is nearly indestructible, but moisture and neglect can leave it coated in rust. In this comprehensive guide, we will walk you through the chemistry of seasoning, how to strip stubborn rust safely, and how to maintain a non-stick patina for decades.

## Why Cast-Iron Rusts

Iron reacts readily with oxygen and moisture to form iron oxide. Without a polymerized oil barrier, exposed skillet surfaces will degrade rapidly.

### What You Will Need

- Coarse kosher salt
- High-smoke-point oil (grapeseed or avocado)
- Stiff-bristle brush or chainmail scrubber
- Microfiber cloths

| Restoration Phase | Recommended Tool | Duration |
| :--- | :--- | :--- |
| Rust Stripping | Vinegar & Salt Scrub | 15 minutes |
| Neutralization | Cold water & soap rinse | 2 minutes |
| Polymerization | Oven at 450°F (232°C) | 60 minutes |

## Step-by-Step Stripping Method

1. Create a 50/50 water and white vinegar bath.
2. Submerge the pan for no more than 30 minutes.
3. Scrub vigorously with coarse kosher salt.
4. Immediately rinse with cold water and dry thoroughly on a hot burner.

For ongoing maintenance, we recommend using a [premium chainmail scrubber](https://amzn.to/example-scrubber) to clean without stripping your seasoning layer.

## Re-Seasoning the Surface

Apply a microscopic coat of neutral grapeseed oil over the entire pan inside and out. Wipe away all excess oil until the pan looks completely dry before baking upside down at 450°F for one hour.`;

test('1. Article Parsing: Title extraction and body preservation', () => {
  const parsed = parseArticleTitleAndBody(SAMPLE_COMPLETE_ARTICLE);
  assert.equal(parsed.title, 'The Ultimate Guide to Restoring Cast-Iron Cookware');
  assert.ok(parsed.body.includes('## Why Cast-Iron Rusts'));
  assert.ok(parsed.body.includes('| Restoration Phase | Recommended Tool | Duration |'));
  assert.ok(parsed.body.includes('[premium chainmail scrubber](https://amzn.to/example-scrubber)'));
  assert.ok(!parsed.body.startsWith('# The Ultimate Guide'));

  // Test article without leading #
  const noHashArticle = `How to Organize Your Spice Rack Efficiently\n\nA messy spice cabinet causes duplicate purchases and expired herbs.\n\n## Step 1: Purge`;
  const parsedNoHash = parseArticleTitleAndBody(noHashArticle);
  assert.equal(parsedNoHash.title, 'How to Organize Your Spice Rack Efficiently');
  assert.ok(parsedNoHash.body.includes('## Step 1: Purge'));
});

test('2. Deterministic Metadata: Generates slug, keywords, description across all 9 official categories', () => {
  const expectedCategories = [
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

  for (const cat of expectedCategories) {
    assert.ok(VALID_GUIDE_CATEGORIES.includes(cat as any), `Category ${cat} must be recognized`);
    const meta = generateDeterministicMetadata(
      'The Ultimate Guide to Restoring Cast-Iron Cookware',
      SAMPLE_COMPLETE_ARTICLE,
      cat as any
    );
    assert.equal(meta.slug, 'the-ultimate-guide-to-restoring-cast-iron-cookware');
    assert.ok(meta.seoTitle.length > 0 && meta.seoTitle.length <= 70);
    assert.ok(meta.primaryKeyword.length > 0);
    assert.ok(meta.seoDescription.length >= 50 && meta.seoDescription.length <= 165);
    assert.ok(meta.readingTime.includes('min read'));
  }
});

test('3. Process Article Metadata: Handles AI extraction or deterministic fallback gracefully', async () => {
  const meta = await processArticleMetadata(SAMPLE_COMPLETE_ARTICLE, 'food-kitchen');
  assert.equal(meta.title, 'The Ultimate Guide to Restoring Cast-Iron Cookware');
  assert.equal(meta.slug, 'the-ultimate-guide-to-restoring-cast-iron-cookware');
  assert.ok(meta.seoTitle.length > 0);
  assert.ok(meta.primaryKeyword.length > 0);
  assert.ok(meta.seoDescription.length > 0);
  assert.ok(meta.readingTime.includes('min read'));
  assert.ok(meta.source === 'ai' || meta.source === 'fallback');
});

test('4. Direct Media Upload: Image upload and guide association', async () => {
  const fs = await import('node:fs/promises');
  const mediaFile = join(process.cwd(), 'data', 'editorial', 'media-library.json');
  const originalMediaRaw = await fs.readFile(mediaFile, 'utf8').catch(() => '[]');

  try {
    const base64Pixel = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const asset = await uploadMediaAsset({
      fileName: 'cast-iron-hero.png',
      mimeType: 'image/png',
      base64Data: base64Pixel,
    });

    assert.ok(asset.url);
    assert.equal(asset.mimeType, 'image/png');

    const library = await listMediaAssets();
    const found = library.find(m => m.id === asset.id);
    assert.ok(found, 'Uploaded image must exist in media library');
  } finally {
    // Restore media library so working directory remains pristine
    await fs.writeFile(mediaFile, originalMediaRaw, 'utf8');
  }
});

test('5. Guide Markdown Formatting: Strips duplicate H1 and preserves all article sections', () => {
  const guideData: GuideData = {
    title: 'The Ultimate Guide to Restoring Cast-Iron Cookware',
    slug: 'the-ultimate-guide-to-restoring-cast-iron-cookware',
    category: 'food-kitchen',
    description: 'A comprehensive guide to stripping rust and re-seasoning cast-iron cookware.',
    seoTitle: 'Ultimate Cast-Iron Cookware Restoration Guide | LifeMode',
    seoDescription: 'A comprehensive guide to stripping rust and re-seasoning cast-iron cookware.',
    primaryKeyword: 'restoring cast-iron cookware',
    image: 'https://images.lifemode.com/guides/cast-iron-hero.png',
    content: SAMPLE_COMPLETE_ARTICLE,
    pubDate: '2026-11-11',
  };

  const md = formatGuideMarkdown(guideData, 'PUBLISHED');
  assert.ok(md.startsWith('---'));
  assert.ok(md.includes('title: "The Ultimate Guide to Restoring Cast-Iron Cookware"'));
  assert.ok(md.includes('category: "food-kitchen"'));
  assert.ok(md.includes('image: "https://images.lifemode.com/guides/cast-iron-hero.png"'));
  assert.ok(md.includes('seoTitle: "Ultimate Cast-Iron Cookware Restoration Guide | LifeMode"'));

  // Ensure duplicate H1 is not present in body
  const bodyAfterFrontmatter = md.split('---').slice(2).join('---').trim();
  assert.ok(!bodyAfterFrontmatter.startsWith('# The Ultimate Guide'));
  assert.ok(bodyAfterFrontmatter.includes('Cast-iron cookware is nearly indestructible'));
  assert.ok(bodyAfterFrontmatter.includes('## Why Cast-Iron Rusts'));
  assert.ok(bodyAfterFrontmatter.includes('| Restoration Phase | Recommended Tool | Duration |'));
  assert.ok(bodyAfterFrontmatter.includes('[premium chainmail scrubber](https://amzn.to/example-scrubber)'));
});

test('6. Guide Draft Lifecycle: Save draft with metadata & reload', async () => {
  const draftData: GuideData = {
    title: 'The Ultimate Guide to Restoring Cast-Iron Cookware',
    slug: 'cast-iron-cookware-restoration-test',
    category: 'food-kitchen',
    description: 'A comprehensive guide to stripping rust and re-seasoning cast-iron cookware.',
    seoTitle: 'Ultimate Cast-Iron Cookware Restoration Guide',
    seoDescription: 'A comprehensive guide to stripping rust and re-seasoning cast-iron cookware.',
    primaryKeyword: 'restoring cast-iron cookware',
    image: 'https://images.lifemode.com/guides/cast-iron-hero.png',
    content: SAMPLE_COMPLETE_ARTICLE,
  };

  const saved = await saveDraft(draftData);
  assert.ok(saved.id);
  assert.equal(saved.title, draftData.title);

  const reloaded = await getDraft(saved.id);
  assert.ok(reloaded);
  assert.equal(reloaded.title, draftData.title);
  assert.equal(reloaded.category, 'food-kitchen');
  assert.equal(reloaded.image, 'https://images.lifemode.com/guides/cast-iron-hero.png');
  assert.equal(reloaded.seoTitle, 'Ultimate Cast-Iron Cookware Restoration Guide');

  // Clean up
  await deleteDraft(saved.id);
});

test('7. Guide Validation and Dry-Run Publishing Safeguards', async () => {
  const guideData: GuideData = {
    title: 'The Ultimate Guide to Restoring Cast-Iron Cookware',
    slug: 'temp-test-dry-run-cast-iron-cookware',
    category: 'food-kitchen',
    description: 'A comprehensive guide to stripping rust and re-seasoning cast-iron cookware.',
    content: SAMPLE_COMPLETE_ARTICLE,
  };

  const validation = validateGuideData(guideData);
  assert.equal(validation.isValid, true);

  const dryRunResult = await publishGuide(guideData, { dryRun: true });
  assert.equal(dryRunResult.status, 'success');
  assert.ok(dryRunResult.message.includes('[DRY RUN]'));

  // Clean up dry-run file
  const fs = await import('node:fs/promises');
  await fs.unlink(dryRunResult.filePath).catch(() => {});
});

test('8. End-to-End Headless Chrome Verification: Simplified Guide Article Workflow', async () => {
  const serverPort = 4393;
  const cdpPort = 9225;
  const tempProfile = mkdtempSync(join(tmpdir(), 'chrome-guide-workflow-'));

  const serverProcess = spawn('node', ['--experimental-strip-types', 'scripts/editorial-approval-dashboard.ts'], {
    env: { ...process.env, LIFEMODE_APPROVAL_PORT: String(serverPort) },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  let serverUrl = '';
  serverProcess.stdout.on('data', data => {
    const text = data.toString();
    const match = text.match(/http:\/\/127\.0\.0\.1:4393\/\?token=[a-f0-9]+/);
    if (match) serverUrl = match[0];
  });

  for (let i = 0; i < 100; i++) {
    if (serverUrl) break;
    await new Promise(r => setTimeout(r, 100));
  }
  assert.ok(serverUrl, 'Editorial dashboard server must start and provide URL with token');

  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const chromeProcess = spawn(chromePath, [
    '--headless=new',
    `--remote-debugging-port=${cdpPort}`,
    `--user-data-dir=${tempProfile}`,
    '--no-first-run',
    '--no-default-browser-check',
    'about:blank'
  ]);

  let pages: any[] = [];
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${cdpPort}/json/list`);
      if (res.ok) {
        pages = (await res.json()) as any[];
        if (pages.length > 0) break;
      }
    } catch {}
    await new Promise(r => setTimeout(r, 200));
  }
  assert.ok(pages.length > 0, 'Chrome CDP must be reachable');

  const browserExceptions: any[] = [];

  try {
    const page = pages.find((p: any) => p.type === 'page') || pages[0];
    const wsUrl = page.webSocketDebuggerUrl;

    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = reject;
    });

    let msgId = 1;
    const pending = new Map<number, (res: any) => void>();

    ws.onmessage = (event) => {
      const msg = JSON.parse(event.data.toString());
      if (msg.id && pending.has(msg.id)) {
        pending.get(msg.id)!(msg);
        pending.delete(msg.id);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        browserExceptions.push(msg.params.exceptionDetails);
      }
    };

    function send(method: string, params: any = {}): Promise<any> {
      const id = msgId++;
      return new Promise(resolve => {
        pending.set(id, resolve);
        ws.send(JSON.stringify({ id, method, params }));
      });
    }

    const evaluate = async (expression: string) => {
      const res = await send('Runtime.evaluate', { expression, returnByValue: true });
      return res.result?.result?.value !== undefined ? res.result.result.value : res.result?.value;
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.navigate', { url: serverUrl });
    await new Promise(r => setTimeout(r, 2000));

    // Override alert/confirm to prevent modal freeze
    await evaluate('window.alert = (m) => console.log("ALERT:", m); window.confirm = () => true;');

    // Confirm no JS errors occurred during initial page load
    assert.equal(browserExceptions.length, 0, `Initial page load must have 0 exceptions: ${JSON.stringify(browserExceptions)}`);

    // Verify Guides Editor is active by default
    const activeTab = await evaluate('document.querySelector(".tab-btn.active")?.getAttribute("data-tab")');
    assert.equal(activeTab, 'editor');

    // -------------------------------------------------------------
    // Test Action 1: "🖼️ Select from Media" (#btn-pick-featured-image)
    // -------------------------------------------------------------
    const modalBefore = await evaluate('document.querySelector("#media-modal").classList.contains("open")');
    assert.equal(modalBefore, false, 'Modal should initially be closed');

    await evaluate('document.querySelector("#btn-pick-featured-image").click()');

    let cardsCount = 0;
    for (let i = 0; i < 20; i++) {
      cardsCount = await evaluate('document.querySelectorAll("#modal-media-grid .media-card").length');
      if (cardsCount > 0) break;
      await new Promise(r => setTimeout(r, 150));
    }
    assert.ok(cardsCount > 0, 'Media library must populate modal grid with cards');

    await evaluate('document.querySelector("#modal-media-grid .media-card button").click()');
    await new Promise(r => setTimeout(r, 400));

    const modalAfterPick = await evaluate('document.querySelector("#media-modal").classList.contains("open")');
    assert.equal(modalAfterPick, false, 'Modal should close after selecting asset');

    const imageVal = await evaluate('document.querySelector("#field-image").value');
    assert.ok(imageVal.length > 0, 'Featured image field must receive selected asset URL');

    const previewThumbSrc = await evaluate('document.querySelector("#guide-image-preview-container img")?.src');
    assert.ok(previewThumbSrc && previewThumbSrc.includes(imageVal), 'Thumbnail preview must display selected image');

    // -------------------------------------------------------------
    // Test Action 2: "📷 Upload Image" (#btn-upload-featured-image)
    // -------------------------------------------------------------
    await evaluate('removeFeaturedImage()');
    const clearedVal = await evaluate('document.querySelector("#field-image").value');
    assert.equal(clearedVal, '', 'Image should be cleared before upload test');

    const uploadInputType = await evaluate('document.querySelector("#guide-direct-file-input").type');
    assert.equal(uploadInputType, 'file', 'Upload button must connect to file input');

    await evaluate(`
      const dt = new DataTransfer();
      const pixelBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
      const byteChars = atob(pixelBase64);
      const byteNumbers = new Array(byteChars.length);
      for (let i = 0; i < byteChars.length; i++) {
        byteNumbers[i] = byteChars.charCodeAt(i);
      }
      const byteArray = new Uint8Array(byteNumbers);
      const file = new File([byteArray], 'browser-test-featured.png', { type: 'image/png' });
      dt.items.add(file);
      const input = document.querySelector('#guide-direct-file-input');
      input.files = dt.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    `);

    let uploadedImageUrl = '';
    for (let i = 0; i < 30; i++) {
      uploadedImageUrl = await evaluate('document.querySelector("#field-image").value');
      if (uploadedImageUrl && uploadedImageUrl.includes('.png')) break;
      await new Promise(r => setTimeout(r, 200));
    }
    assert.ok(uploadedImageUrl.includes('.png'), `Direct image upload must populate #field-image: ${uploadedImageUrl}`);

    const hasRemoveButton = await evaluate('Boolean(document.querySelector("#guide-image-preview-container .btn-danger"))');
    assert.equal(hasRemoveButton, true, 'Image preview widget must display Remove Image button');

    await evaluate('removeFeaturedImage()');
    const imageAfterRemoval = await evaluate('document.querySelector("#field-image").value');
    assert.equal(imageAfterRemoval, '', 'Removing featured image must clear field');

    // -------------------------------------------------------------
    // Test Action 3: "⚡ Process Article & Generate Metadata" (#btn-process-guide)
    // -------------------------------------------------------------
    const escapedArticle = JSON.stringify(SAMPLE_COMPLETE_ARTICLE);
    await evaluate(`
      const ta = document.querySelector('#article-content');
      ta.value = ${escapedArticle};
      ta.dispatchEvent(new Event('input', { bubbles: true }));
      document.querySelector('#field-category').value = 'food-kitchen';
    `);
    await new Promise(r => setTimeout(r, 300));

    await evaluate('document.querySelector("#btn-process-guide").click()');

    let processedTitle = '';
    for (let i = 0; i < 40; i++) {
      processedTitle = await evaluate('document.querySelector("#field-title").value');
      if (processedTitle) break;
      await new Promise(r => setTimeout(r, 200));
    }

    const metaValues = await evaluate(`({
      title: document.querySelector('#field-title').value,
      slug: document.querySelector('#field-slug').value,
      seoTitle: document.querySelector('#field-seo-title').value,
      cardDisplay: document.querySelector('#guide-metadata-review-card').style.display,
      previewText: document.querySelector('#preview-output').textContent
    })`);
    assert.equal(metaValues.title, 'The Ultimate Guide to Restoring Cast-Iron Cookware');
    assert.equal(metaValues.slug, 'the-ultimate-guide-to-restoring-cast-iron-cookware');
    assert.equal(metaValues.cardDisplay, 'block');
    assert.ok(metaValues.previewText.includes('food-kitchen'));
    assert.ok(metaValues.previewText.includes('Cast-iron cookware is nearly indestructible'));

    // Save Draft
    await evaluate('document.querySelector("#btn-save-draft").click()');
    await new Promise(r => setTimeout(r, 1200));

    const statusText = await evaluate('document.querySelector("#editor-status").textContent');
    assert.ok(statusText.includes('✓ Guide draft saved successfully'));

    // Clean up the draft created in test
    const draftId = await evaluate('document.querySelector("#field-id").value');
    if (draftId) {
      await deleteDraft(draftId).catch(() => {});
    }

    // Confirm still 0 browser exceptions throughout entire session
    assert.equal(browserExceptions.length, 0, `No JS exceptions should occur during workflow: ${JSON.stringify(browserExceptions)}`);

    ws.close();
  } finally {
    try { chromeProcess.kill(); } catch {}
    try { serverProcess.kill(); } catch {}
    try { rmSync(tempProfile, { recursive: true, force: true }); } catch {}
  }
});
