// Save the code used in each test run.
// Vitest guide to the JSON report read by final-run-results.cjs: https://vitest.dev/guide/reporters.html#json-reporter
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const sourceFolders = ['src', 'shared', 'server', 'api', 'software-testing-tests/tests'];
const sourceExtensions = ['.ts', '.tsx', '.js', '.mjs', '.cjs'];
const settingsFiles = [
  'package.json',
  'package-lock.json',
  'tsconfig.json',
  'vite.config.ts',
  'software-testing-tests/vitest.lo3.config.ts',
];

function projectPath(projectRoot, file) {
  return path.relative(projectRoot, file).replaceAll('\\', '/');
}

function gitOutput(projectRoot, args) {
  if (!fs.existsSync(path.join(projectRoot, '.git'))) return null;
  const gitResult = spawnSync('git', args, { cwd: projectRoot, encoding: 'utf8' });
  return gitResult.status === 0 ? gitResult.stdout.trim() : null;
}

// Look through subfolders for code and skip saved test results.
function findCode(folder) {
  const files = [];
  for (const directoryEntry of fs.readdirSync(folder, { withFileTypes: true })) {
    if (directoryEntry.name === 'results') continue;
    const file = path.join(folder, directoryEntry.name);
    if (directoryEntry.isDirectory()) files.push(...findCode(file));
    else if (sourceExtensions.includes(path.extname(file))) files.push(file);
  }
  return files;
}

// Keep a copy of the code and settings as they were before the tests ran.
function readSources(projectRoot) {
  const files = settingsFiles.map((file) => path.join(projectRoot, file));
  for (const folder of sourceFolders) {
    files.push(...findCode(path.join(projectRoot, folder)));
  }

  const snapshot = {};
  for (const file of files) {
    const content = fs.readFileSync(file, 'utf8');
    // The hash shows whether the file contents have changed.
    const sha256 = crypto.createHash('sha256').update(content).digest('hex');
    snapshot[projectPath(projectRoot, file)] = { content, sha256 };
  }
  return snapshot;
}

// After the run, check whether any recorded file changed or went missing.
function sourcesMatch(projectRoot, snapshot) {
  for (const [file, recordedSource] of Object.entries(snapshot)) {
    const savedFile = path.join(projectRoot, file);
    if (!fs.existsSync(savedFile)) return false;
    if (fs.readFileSync(savedFile, 'utf8') !== recordedSource.content) return false;
  }
  return true;
}

function sourceHashes(snapshot) {
  const hashes = {};
  for (const [file, recordedSource] of Object.entries(snapshot)) {
    hashes[file] = recordedSource.sha256;
  }
  return hashes;
}

module.exports = { gitOutput, projectPath, readSources, sourcesMatch, sourceHashes };
