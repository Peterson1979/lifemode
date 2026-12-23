import * as path from 'node:path';
import { runGuideSocialPipeline, loadSocialConfig } from '../src/lib/social/index.ts';
import { GitCli } from '../src/lib/editorial/git-publisher/git-cli.ts';

async function main() {
  try {
    process.loadEnvFile?.();
  } catch {}

  const args = process.argv.slice(2);
  const isJson = args.includes('--json');
  const isLivePublish = args.includes('--publish') || args.includes('--live');
  const isExplicitDryRun = args.includes('--dry-run');
  const isCommit = args.includes('--commit');
  const isPush = args.includes('--push');

  // Safe defaults: dryRun: true, allowPublish: false, allowCommit: false, allowPush: false
  const overrides: any = {
    enabled: true,
  };

  if (isLivePublish && !isExplicitDryRun) {
    overrides.allowPublish = true;
    overrides.dryRun = false;
    overrides.allowCommit = isCommit;
    overrides.allowPush = isPush;
  } else {
    overrides.allowPublish = false;
    overrides.dryRun = true;
    overrides.allowCommit = false;
    overrides.allowPush = false;
  }

  const config = loadSocialConfig(overrides);

  if (!isJson) {
    console.log('====================================================');
    console.log(' LifeMode Guide Social Publishing Pipeline          ');
    console.log('====================================================\n');
    console.log(`* Dry-Run:         ${config.dryRun ? 'YES (Safe Mode - No External API Calls)' : 'NO (Live Execution)'}`);
    console.log(`* Publish Allowed: ${config.allowPublish ? 'YES' : 'NO'}`);
    console.log('----------------------------------------------------\n');
  }

  const result = await runGuideSocialPipeline({
    config,
    dryRun: config.dryRun,
    allowPublish: config.allowPublish,
  });

  let pushedToRemote = false;
  let gitPersistenceError: string | null = null;
  // Persist the history entry for FAILED runs too: a platform failure is
  // evidence, and it must not vanish with the runner. SKIPPED/DRY_RUN runs
  // write no history entry, so there is nothing to commit for them.
  if (
    config.allowCommit &&
    !config.dryRun &&
    (result.status === 'COMPLETED' || result.status === 'FAILED')
  ) {
    try {
      const gitCli = new GitCli();
      const repoRoot = path.resolve(process.cwd());
      const isRepo = await gitCli.isGitRepo(repoRoot);
      if (!isRepo) {
        throw new Error(`Working directory is not a git repository: ${repoRoot}`);
      }
      const historyRelPath = gitCli.normalizeGitPath(
        path.relative(repoRoot, path.resolve(process.cwd(), config.storageDir, 'history.json'))
      );
      const currentStatus = await gitCli.getRepoStatus(repoRoot, historyRelPath);
      let committedHistory = false;
      if (
        currentStatus.modifiedFiles.includes(historyRelPath) ||
        currentStatus.untrackedFiles.includes(historyRelPath)
      ) {
        await gitCli.stageSingleFile(repoRoot, historyRelPath);
        await gitCli.createCommit(
          repoRoot,
          result.status === 'COMPLETED'
            ? 'chore(social): publish guide social [skip ci]'
            : 'chore(social): record failed guide social attempt [skip ci]',
          {
            name: 'LifeMode Guide Social Automation',
            email: 'social-automation@lifemode.local',
          }
        );
        committedHistory = true;
      }
      // Only push when this run actually committed history evidence; never
      // push unrelated local commits as a side effect.
      if (config.allowPush && committedHistory) {
        await gitCli.push(repoRoot, config.gitRemote, config.gitBranch);
        pushedToRemote = true;
      }
    } catch (gitErr: any) {
      // Do not swallow this: if the evidence cannot be persisted, the run
      // must fail loudly below instead of looking like a clean success.
      // The publishing result itself is still reported unchanged.
      gitPersistenceError = gitErr?.message || String(gitErr);
      console.error('[Guide Social Git Persistence Error]', gitPersistenceError);
    }
  }

  if (isJson) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(result.summary);
    if (config.allowCommit && !config.dryRun) {
      console.log(`* Git Push:        ${pushedToRemote ? 'COMPLETED' : 'SKIPPED'}`);
    }
    console.log('\n====================================================');
    console.log(` Guide Social Publishing Finished [${result.status}]`);
    console.log('====================================================\n');
  }

  if (result.status === 'FAILED' || gitPersistenceError) {
    if (gitPersistenceError && result.status !== 'FAILED') {
      console.error(
        '[Guide Social] Publishing finished, but history evidence could not be persisted:',
        gitPersistenceError
      );
    }
    process.exit(1);
  }
}

main().catch((err) => {
  console.error('\nFatal Guide Social Publishing Error:', err);
  process.exit(1);
});
