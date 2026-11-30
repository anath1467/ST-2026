// Run the main tests and save their results for the portfolio.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const source = require('./final-run-source.cjs');
const reports = require('./final-run-results.cjs');

const projectRoot = path.resolve(__dirname, '../..');
const reportsFolder = path.join(projectRoot, 'submission/test-outputs');
const vitestScript = path.join(path.dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
const testArgs = ['run', '--config', 'software-testing-tests/vitest.lo3.config.ts'];

function main() {
  const startedAt = new Date().toISOString();
  const runFolderName = startedAt.replaceAll(':', '-').replaceAll('.', '-');
  const runFolder = path.join(projectRoot, '.tmp/lo3-final-runs', runFolderName);
  fs.mkdirSync(runFolder, { recursive: true });
  fs.mkdirSync(reportsFolder, { recursive: true });

  // Keep a copy of the exact code being tested.
  const snapshot = source.readSources(projectRoot);
  saveJson(runFolder, 'source-snapshot', snapshot);
  const env = testEnvironment(runFolder);
  const manifest = runDetails(startedAt, runFolder, env);
  saveJson(runFolder, 'manifest', manifest);

  const vitestProcess = spawnSync(process.execPath, [vitestScript, ...testArgs], { cwd: projectRoot, env, encoding: 'utf8' });
  const testLog = copyOutput(vitestProcess, runFolder);
  if (vitestProcess.error) {
    manifest.launchError = String(vitestProcess.error);
    console.error(manifest.launchError);
  }

  const { counts, outcomes, runnerCounts } = reports.readResults(runFolder, projectRoot, snapshot);
  manifest.completedAt = new Date().toISOString();
  manifest.exitCode = vitestProcess.status;
  manifest.sourceUnchangedDuringRun = source.sourcesMatch(projectRoot, snapshot);
  manifest.counts = counts;
  manifest.runnerCounts = runnerCounts;
  const sourceHashes = source.sourceHashes(snapshot);
  const checkRecords = reports.readCheckRecords(runFolder);

  saveJson(runFolder, 'manifest', manifest);
  saveJson(runFolder, 'outcomes', outcomes);
  reports.writeSummary(runFolder, testLog);
  saveJson(reportsFolder, 'final-run', { manifest, outcomes, sourceHashes, checkRecords });
  fs.writeFileSync(path.join(reportsFolder, 'final-run.txt'), testLog);
  console.log('Saved final-run.json and final-run.txt in submission/test-outputs.');
  console.log('Run summary: ' + source.projectPath(projectRoot, path.join(runFolder, 'run-summary.md')));

  const runIsComplete = manifest.sourceUnchangedDuringRun && counts.other === 0 && counts.total > 0;
  process.exitCode = vitestProcess.status ?? 1;
  if (process.exitCode === 0 && !runIsComplete) process.exitCode = 1;
}

function testEnvironment(runFolder) {
  const env = { ...process.env, LO3_RESULTS_DIR: runFolder };
  if (process.platform === 'win32') {
    // Keep temporary test files inside the project on Windows.
    env.TEMP = path.join(projectRoot, '.tmp');
    env.TMP = env.TEMP;
  }
  return env;
}

function runDetails(startedAt, runFolder, env) {
  const accountSettings = [
    'TEST_SUPABASE_URL', 'TEST_SUPABASE_ANON_KEY',
    'TEST_A_EMAIL', 'TEST_A_PASSWORD', 'TEST_B_EMAIL', 'TEST_B_PASSWORD',
  ];
  const revision = source.gitOutput(projectRoot, ['rev-parse', 'HEAD']);
  return {
    startedAt,
    command: 'npm run test:lo3:final',
    testCommand: 'node node_modules/vitest/vitest.mjs ' + testArgs.join(' '),
    nodeExecutable: process.execPath,
    revision,
    workingTree: source.gitOutput(projectRoot, ['status', '--short']),
    node: process.version,
    vitest: require('vitest/package.json').version,
    platform: process.platform,
    architecture: process.arch,
    osRelease: os.release(),
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    // Record whether the login settings exist. Keep their values private.
    environment: {
      LO3_RESULTS_DIR: source.projectPath(projectRoot, runFolder),
      TEMP: env.TEMP,
      TMP: env.TMP,
      privacySetupComplete: accountSettings.every((name) => Boolean(env[name])),
    },
    scope: 'The three files selected by software-testing-tests/vitest.lo3.config.ts.',
    note: revision ? 'HEAD plus working changes. Source hashes are in final-run.json.' : 'Source copy. Source hashes are in final-run.json.',
  };
}

function copyOutput(vitestProcess, runFolder) {
  const standardOutput = vitestProcess.stdout || '';
  const standardError = vitestProcess.stderr || '';
  process.stdout.write(standardOutput);
  process.stderr.write(standardError);
  const testLog = standardOutput + standardError;
  fs.writeFileSync(path.join(runFolder, 'run.txt'), testLog);
  return testLog;
}

function saveJson(runFolder, name, data) {
  fs.writeFileSync(path.join(runFolder, name + '.json'), JSON.stringify(data, null, 2) + '\n');
}

main();
