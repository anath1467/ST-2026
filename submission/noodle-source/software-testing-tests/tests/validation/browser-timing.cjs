// In Chrome, at least 95 of 100 opens must show the correct notes within one second.
const assert = require('node:assert/strict');
const { newPage, runBrowser, withLocalServer } = require('./browser-support.cjs');
const { seedSets } = require('./browser-data.cjs');

const workload = { sets: 20, charactersPerSet: 10000, warmUps: 5, opens: 100 };
const target = { withinMs: 1000, minimumOpens: 95 };
const report = {
  mode: 'local browser storage',
  conditions: 'Headless Chrome with reduced motion, a fresh profile and a local test server.',
  workload, target, measurements: [],
};

// Stop timing only when the open panel shows the exact notes.
async function waitForNotes(page, expectedNotes) {
  const timingHandle = await page.waitForFunction((expectedText) => {
    for (const notesElement of document.querySelectorAll('details[open] > p')) {
      if (notesElement.textContent === expectedText && notesElement.checkVisibility()) {
        return { durationMs: performance.now() - window.timingStart };
      }
    }
    // Keep waiting while the correct text is missing or hidden.
  }, expectedNotes);
  const { durationMs } = await timingHandle.jsonValue();
  await timingHandle.dispose();
  return durationMs;
}

/**
 * Shows the wrong notes first. The timer must keep going until the correct notes appear at
 * least 250 milliseconds later.
 */
async function checkTimer(page) {
  const delayMs = 250;
  await page.setContent('<details open><p>Wrong notes</p></details>');
  await page.evaluate((delayMsInPage) => {
    window.timingStart = performance.now();
    setTimeout(() => {
      document.querySelector('p').textContent = 'Correct notes';
    }, delayMsInPage);
  }, delayMs);
  const observedMs = await waitForNotes(page, 'Correct notes');
  report.control = { delayMs, observedMs, passed: observedMs >= delayMs };
  assert.ok(report.control.passed, 'The timer stopped too early');
}

async function measureOpen(page, studySet) {
  // Start timing at the click that opens the set.
  await page.locator(`a[href="/app/set/${studySet.id}"]`).evaluate((link) => {
    window.timingStart = performance.now();
    link.click();
  });
  await page.locator('summary').filter({ hasText: /^Show notes$/ }).evaluate((summary) => {
    summary.scrollIntoView({ block: 'center', behavior: 'instant' });
    summary.click();
  });
  const durationMs = await waitForNotes(page, studySet.notes);
  // Return home so the next open starts from the same page.
  await page.locator('main').getByRole('link', { name: 'Home', exact: true }).click();
  return durationMs;
}

function summarize(measurements) {
  const sortedDurationsMs = [];
  let opensWithinTarget = 0;
  for (const measurement of measurements) {
    sortedDurationsMs.push(measurement.durationMs);
    if (measurement.durationMs <= target.withinMs) opensWithinTarget++;
  }
  sortedDurationsMs.sort((first, second) => first - second);
  const middleIndex = sortedDurationsMs.length / 2;
  // The 95th sorted time is at index 94 because indexes start at zero.
  const percentileIndex = Math.ceil(sortedDurationsMs.length * 0.95) - 1;
  return {
    withinTarget: opensWithinTarget,
    overTarget: sortedDurationsMs.length - opensWithinTarget,
    // For an even count, average the two middle times.
    medianMs: (sortedDurationsMs[middleIndex - 1] + sortedDurationsMs[middleIndex]) / 2,
    p95Ms: sortedDurationsMs[percentileIndex],
    maxMs: sortedDurationsMs[sortedDurationsMs.length - 1],
    targetMet: opensWithinTarget >= target.minimumOpens,
  };
}

/**
 * Times 100 set opens in Chrome after five warm-ups. At least 95 must show the exact notes
 * within one second.
 */
runBrowser('browser-timing.json', report, async (browser) => {
  await withLocalServer(async (baseUrl) => {
    report.base = baseUrl;
    const page = await newPage(browser, baseUrl);

    await checkTimer(page);

    // Prepare the sets and let the home page load before timing.
    await page.goto(baseUrl + '/app', { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.getByRole('link', { name: 'New study set' }).first().waitFor({ timeout: 60000 });
    const studySets = await seedSets(page, workload);
    assert.ok(studySets.every((studySet) => studySet.notes.length === workload.charactersPerSet));
    await page.reload();

    // Leave the first five opens out of the results.
    for (const studySet of studySets.slice(0, workload.warmUps)) {
      await measureOpen(page, studySet);
    }

    // Cycle through the same 20 sets for 100 measured opens.
    for (let openIndex = 0; openIndex < workload.opens; openIndex++) {
      const studySet = studySets[openIndex % studySets.length];
      const durationMs = await measureOpen(page, studySet);
      report.measurements.push({ open: openIndex + 1, set: studySet.title, durationMs });
    }

    report.summary = summarize(report.measurements);
    console.log('   ' + (report.summary.targetMet ? '✓' : '×') + ' ' + report.summary.withinTarget + '/' + workload.opens + ' opens within one second');
    assert.ok(report.summary.targetMet, 'Too many opens took more than one second');
  });
});
