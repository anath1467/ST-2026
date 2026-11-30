// Count test outcomes and write a summary of the run. This is used to generate the final Vitest report for the LO3 test run.

// AI helped fix a report that marked passing tests as failures.
const fs = require('node:fs');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');
const { projectPath } = require('./final-run-source.cjs');

function readResults(folder, projectRoot, snapshot) {
  const counts = {
    passed: 0, expectedFailures: 0, unexpectedFailures: 0, unexpectedPasses: 0,
    skipped: 0, todo: 0, other: 0, total: 0,
  };
  const outcomes = [];
  const vitestReportPath = path.join(folder, 'vitest-results.json');
  if (!fs.existsSync(vitestReportPath)) return { counts, outcomes };

  // Vitest documents the JSON fields used below at https://vitest.dev/guide/reporters.html#json-reporter
  const vitestReport = JSON.parse(fs.readFileSync(vitestReportPath, 'utf8'));
  for (const suite of vitestReport.testResults) {
    const testFilePath = projectPath(projectRoot, suite.name);
    const expectedFailureTitles = expectedFailureNames(snapshot[testFilePath]?.content || '');
    for (const test of suite.assertionResults) {
      const expectedFailure = expectedFailureTitles.includes(test.title);
      const category = resultFor(test.status, expectedFailure);
      counts[category]++;
      counts.total++;
      outcomes.push({
        file: testFilePath,
        test: test.fullName,
        runnerStatus: test.status,
        expectedFailure,
        category,
        failureMessages: test.failureMessages,
      });
    }
  }

  const runnerCounts = {
    total: vitestReport.numTotalTests,
    passed: vitestReport.numPassedTests,
    failed: vitestReport.numFailedTests,
    pending: vitestReport.numPendingTests,
    todo: vitestReport.numTodoTests,
  };
  return { counts, outcomes, runnerCounts };
}

function expectedFailureNames(source) {
  // Read the it.fails titles so known faults get a separate count.
  const matches = source.matchAll(/\bit\.fails\(\s*(['"])(.*?)\1/g);
  return Array.from(matches, (match) => match[2]);
}

function resultFor(status, expectedFailure) {
  // Vitest reports a pass when an it.fails test fails as expected.
  if (status === 'passed') {
    if (expectedFailure) return 'expectedFailures';
    return 'passed';
  }
  if (status === 'failed') {
    if (expectedFailure) return 'unexpectedPasses';
    return 'unexpectedFailures';
  }
  if (status === 'todo') return 'todo';
  if (['pending', 'skipped', 'disabled'].includes(status)) return 'skipped';
  return 'other';
}

function readCheckRecords(folder) {
  const records = {};
  for (const name of ['saving', 'purchases', 'xp-levels', 'performance']) {
    const checkReportPath = path.join(folder, name + '.json');
    if (fs.existsSync(checkReportPath)) records[name] = JSON.parse(fs.readFileSync(checkReportPath, 'utf8'));
  }
  return records;
}

function writeSummary(folder, testLog) {
  // Indent the terminal output so Markdown keeps Vitest's spacing.
  const output = stripVTControlCharacters(testLog).trimEnd() || 'Vitest produced no output.';
  const lines = output.split(/\r?\n/).map((line) => '    ' + line);
  const summary = [
    '# Final test run',
    '',
    ...lines,
    '',
    '[Test results](outcomes.json) · [Run details](manifest.json) · [Source files](source-snapshot.json)',
    '',
  ];
  fs.writeFileSync(path.join(folder, 'run-summary.md'), summary.join('\n'));
}

module.exports = { readResults, readCheckRecords, writeSummary };
