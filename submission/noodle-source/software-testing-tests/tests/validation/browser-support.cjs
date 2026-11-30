// AI helped fix the issue that prevented the Chrome tests from starting.

// Playwright controls Chrome for the storage and timing tests.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { gitOutput } = require('../final-run-source.cjs');
const playwright = require(process.env.LO2_PLAYWRIGHT_PATH || 'playwright');

const projectRoot = path.resolve(__dirname, '../../..');
const outputFolder = path.resolve(projectRoot, process.env.NOODLE_TEST_OUTPUT_DIR || 'submission/test-outputs');
// Use the same window size to keep runs comparable.
const viewport = { width: 1440, height: 1000 };

async function runBrowser(reportFileName, report, runTests) {
  // Record the setup so another run can use the same conditions.
  report.recordedAt = new Date().toISOString();
  report.node = process.version;
  report.platform = process.platform + ' ' + process.arch;
  report.viewport = viewport;
  report.revision = gitOutput(projectRoot, ['rev-parse', 'HEAD']);

  const suite = path.basename(reportFileName, '.json');
  console.log('\n RUN  ' + suite + ' (Chrome)\n');
  try {
    await runInChrome(report, runTests);
  } catch (error) {
    report.error = String(error);
    if (report.checks) report.runError = report.error;
    console.error(error);
    process.exitCode = 1;
  }

  // Save the report even if a check fails.
  report.completedAt = new Date().toISOString();
  const reportFile = path.join(outputFolder, reportFileName);
  fs.mkdirSync(path.dirname(reportFile), { recursive: true });
  fs.writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n');
  if (report.checks) {
    const passed = report.checks.filter((check) => check.pass).length;
    const failed = report.checks.length - passed;
    console.log('\n Checks  ' + passed + ' passed' + (failed ? ' | ' + failed + ' failed' : '') + ' (' + report.checks.length + ')');
  }
  console.log('    Run  ' + (report.error ? '× failed' : '✓ passed'));
  console.log(' Report  ' + path.relative(projectRoot, reportFile));
}

// Always close Chrome after a run.
async function runInChrome(report, runTests) {
  const browser = await playwright.chromium.launch({ channel: 'chrome', headless: true });
  try {
    report.browser = browser.version();
    await runTests(browser);
  } finally {
    await browser.close();
  }
}

async function newPage(browser, baseUrl, timeoutMs = 10000) {
  // Each page starts with fresh browser storage.
  const page = await browser.newPage({
    viewport,
    reducedMotion: 'reduce', // Reduce motion for more consistent timings.
    locale: 'en-GB',
    serviceWorkers: 'block', // Keep service workers from serving a cached page.
  });
  page.setDefaultTimeout(timeoutMs);

  // Allow the local test site and inline data only.
  await page.context().route('**/*', (route) => {
    const url = route.request().url();
    if (url.startsWith(baseUrl + '/') || url.startsWith('data:')) return route.continue();
    return route.abort();
  });
  return page;
}

async function withLocalServer(runTests) {
  // Port zero asks the system for a free port.
  const vite = await import('vite');
  const server = await vite.createServer({
    root: projectRoot,
    mode: 'lo2-evidence',
    // Keep file writes from reloading the page during timing.
    server: { host: '127.0.0.1', port: 0, strictPort: true, watch: null, hmr: false },
  });
  try {
    await server.listen();
    const port = server.httpServer.address().port;
    await runTests('http://127.0.0.1:' + port);
  } finally {
    await server.close();
  }
}

async function saveScreenshot(page, screenshotName, report) {
  const screenshotFolder = path.join(outputFolder, 'browser');
  fs.mkdirSync(screenshotFolder, { recursive: true });
  await page.screenshot({ path: path.join(screenshotFolder, screenshotName), animations: 'disabled' });
  report.screenshots.push({ file: screenshotName, url: page.url(), capturedAt: new Date().toISOString() });
}

// A changed file has a different hash in the report.
function sourceHashes(files) {
  const hashes = {};
  for (const sourceFile of files) {
    const sourceContents = fs.readFileSync(path.join(projectRoot, sourceFile));
    hashes[sourceFile] = crypto.createHash('sha256').update(sourceContents).digest('hex');
  }
  return hashes;
}

module.exports = { newPage, runBrowser, saveScreenshot, sourceHashes, withLocalServer };
