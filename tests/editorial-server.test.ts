import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import http from 'node:http';

function makeRequest(port: number, path: string, method: string, payload: any, headers: Record<string, string>): Promise<{ status: number; body: any }> {
  return new Promise((resolve, reject) => {
    const data = payload ? JSON.stringify(payload) : null;
    const req = http.request(
      {
        host: '127.0.0.1',
        port,
        path,
        method,
        headers: {
          ...(data ? { 'Content-Length': Buffer.byteLength(data), 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
      },
      (res) => {
        let body = '';
        res.on('data', chunk => body += chunk);
        res.on('end', () => {
          try {
            resolve({ status: res.statusCode || 500, body: JSON.parse(body) });
          } catch {
            resolve({ status: res.statusCode || 500, body });
          }
        });
      }
    );
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

test('editorial operations dashboard server endpoints and security', async () => {
  const projectRoot = process.cwd();
  const port = 4333;
  const urlFile = join(projectRoot, 'logs', 'test-editorial-server.url');

  const env = {
    ...process.env,
    LIFEMODE_APPROVAL_PORT: String(port),
    LIFEMODE_APPROVAL_URL_FILE: urlFile,
  };

  const child = spawn(
    'node.exe',
    ['--experimental-strip-types', 'scripts/editorial-approval-dashboard.ts'],
    { cwd: projectRoot, env, stdio: ['ignore', 'pipe', 'pipe'] }
  );

  let token = '';

  try {
    for (let i = 0; i < 40; i++) {
      try {
        const content = (await readFile(urlFile, 'utf8')).trim();
        const m = content.match(/\?token=([a-f0-9]+)/);
        if (m) { token = m[1]; break; }
      } catch {}
      await new Promise(r => setTimeout(r, 200));
    }

    assert.ok(token, 'Server must emit a valid startup token');

    // 1. Unauthenticated requests are rejected
    const unauth = await makeRequest(port, '/api/overview', 'GET', null, {});
    assert.equal(unauth.status, 401);

    // 2. Authenticated overview
    const overview = await makeRequest(port, '/api/overview', 'GET', null, { Authorization: `Bearer ${token}` });
    assert.equal(overview.status, 200);
    assert.ok(overview.body.publishedCount >= 19);

    // 3. Draft creation and listing
    const draftRes = await makeRequest(port, '/api/drafts', 'POST', {
      title: 'Dashboard Automated Test Draft',
      category: 'home-garden',
      description: 'Test draft for verifying API endpoint functionality.',
      content: '## Automated Content\nTesting the save draft endpoint.',
    }, { Authorization: `Bearer ${token}` });
    assert.equal(draftRes.status, 200);
    assert.ok(draftRes.body.id);
    const draftId = draftRes.body.id;

    const draftsList = await makeRequest(port, '/api/drafts', 'GET', null, { Authorization: `Bearer ${token}` });
    assert.ok(draftsList.body.some((d: any) => d.id === draftId));

    // 4. Live markdown preview endpoint
    const previewRes = await makeRequest(port, '/api/preview', 'POST', {
      markdown: '## Heading Two\n\n![Alt text](https://pub.dev/test.png)\n\n[Link](https://example.com)',
    }, { Authorization: `Bearer ${token}` });
    assert.equal(previewRes.status, 200);
    assert.match(previewRes.body.html, /<h2>Heading Two<\/h2>/);
    assert.match(previewRes.body.html, /<img src="https:\/\/pub\.dev\/test\.png"/);

    // 5. Guides catalog endpoint
    const guidesList = await makeRequest(port, '/api/guides', 'GET', null, { Authorization: `Bearer ${token}` });
    assert.equal(guidesList.status, 200);
    assert.ok(guidesList.body.length >= 19);

    // 6. Safe dry-run publishing
    const dryRunPub = await makeRequest(port, '/api/publish', 'POST', {
      guide: {
        title: 'Complete Test Guide For Safe Dry Run Verification',
        slug: 'test-api-dry-run-guide',
        category: 'home-garden',
        description: 'A sufficiently long description for validating the publishing workflow safely.',
        content: '## Step One\nEnsure all cleaning agents are properly ventilated before applying.\n\n## Step Two\nWipe thoroughly.',
      },
      dryRun: true,
    }, { Authorization: `Bearer ${token}` });
    assert.equal(dryRunPub.status, 200);
    assert.match(dryRunPub.body.message, /\[DRY RUN\]/);
    assert.equal(dryRunPub.body.route, '/home-garden/test-api-dry-run-guide/');

    // 6b. Invalid Guide categories are rejected by the API
    const invalidPub = await makeRequest(port, '/api/publish', 'POST', {
      guide: {
        title: 'Complete Test Guide With Invalid Category',
        slug: 'test-api-invalid-category',
        category: 'home-maintenance',
        description: 'A sufficiently long description for validating category rejection.',
        content: '## Step One\nThis content is long enough to pass the body length requirement.',
      },
      dryRun: true,
    }, { Authorization: `Bearer ${token}` });
    assert.equal(invalidPub.status, 422);
    assert.match(JSON.stringify(invalidPub.body.errors || invalidPub.body.message), /Category must be one of/);

    // Clean up dry run file if created
    const fs = await import('node:fs/promises');
    await fs.unlink(dryRunPub.body.filePath).catch(() => {});

    // 7. Delete draft
    const deleteRes = await makeRequest(port, `/api/drafts/${encodeURIComponent(draftId)}`, 'DELETE', null, { Authorization: `Bearer ${token}` });
    assert.equal(deleteRes.status, 200);
    assert.equal(deleteRes.body.ok, true);
  } finally {
    child.kill();
    await unlink(urlFile).catch(() => {});
  }
});

