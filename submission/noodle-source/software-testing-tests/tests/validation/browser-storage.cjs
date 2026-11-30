// Compare the storage stub results with the messages and saved sets in Chrome.
const assert = require('node:assert/strict');
const { newPage, runBrowser, saveScreenshot, sourceHashes } = require('./browser-support.cjs');
const browserHelpers = require('./browser-data.cjs');

// Start the local site with npm run dev:testing.
const baseUrl = process.env.LO2_BASE_URL || 'http://127.0.0.1:5175';
const notes = 'LO2 Biology control: cells contain DNA. Cell membranes control transport.';
const report = {
  base: baseUrl, notes, checks: [], observations: {}, screenshots: [],
  isolation: 'Fresh Chrome profiles with requests limited to the test site.',
  // identify the code used in this run
  sourceHashes: sourceHashes([
    'src/lib/repo/localRepo.ts', 'src/pages/NewSet.tsx', 'software-testing-tests/tests/scaffold.ts',
    'software-testing-tests/tests/validation/browser-storage.cjs', 'software-testing-tests/tests/validation/browser-data.cjs',
    'software-testing-tests/tests/validation/browser-support.cjs', 'software-testing-tests/tests/validation/stub-controls.test.ts',
    'software-testing-tests/tests/validation/vitest.config.ts',
  ]),
};

// Record the outcome of each check, including the first failure.
async function check(name, test) {
  try {
    await test();
    report.checks.push({ name, pass: true });
    console.log('   ✓ ' + name);
  } catch (error) {
    console.error('   × ' + name);
    report.checks.push({ name, pass: false, error: String(error) });
    throw error;
  }
}

runBrowser('browser/browser-storage.json', report, async (browser) => {
  // Start with empty browser storage.
  const page = await newPage(browser, baseUrl, 15000);

  /**
   * Saves notes using the form, reloads the page and checks that the visible notes and the
   * stored record still match.
   */
  await check('Normal UI save survives browser reload', async () => {
    await browserHelpers.saveSet(page, baseUrl, notes);
    const setsBeforeReload = await browserHelpers.savedSets(page);
    assert.equal(setsBeforeReload.length, 1);
    assert.equal(setsBeforeReload[0].notes, notes);
    await page.reload();
    // Wait until the saved notes are visible after reload.
    await page.getByText('Show notes', { exact: true }).click();
    await page.getByText(notes, { exact: true }).waitFor();
    const setsAfterReload = await browserHelpers.savedSets(page);
    assert.deepEqual(setsAfterReload, setsBeforeReload);
    report.observations.normal = { savedSet: setsBeforeReload[0], afterReload: setsAfterReload[0] };
    await saveScreenshot(page, '01-normal-save-reloaded.png', report);
  });

  /**
   * Compares saved notes with the original and then with a changed copy. Only the original
   * should match.
   */
  await check('Positive and negative note-comparison controls', async () => {
    const [savedSet] = await browserHelpers.savedSets(page);
    assert.equal(savedSet.notes, notes);
    function compareWithWrongNotes() {
      assert.equal(savedSet.notes, notes + 'WRONG');
    }
    assert.throws(compareWithWrongNotes, { code: 'ERR_ASSERTION' });
  });

  // Keep one saved set before filling storage.
  const fullStoragePage = await newPage(browser, baseUrl, 15000);
  await browserHelpers.saveSet(fullStoragePage, baseUrl, notes);

  /**
   * Fills the browser storage until Chrome refuses another write. The earlier saved record
   * must still be intact.
   */
  await check('Real quota exception preserves previous stored record', async () => {
    const quotaResult = await browserHelpers.fillStorage(fullStoragePage);
    assert.equal(quotaResult.probeError, 'QuotaExceededError');
    assert.equal(quotaResult.previous, quotaResult.after);
    const dataBeforeFill = JSON.parse(quotaResult.previous);
    const dataAfterFill = JSON.parse(quotaResult.after);
    report.observations.quota = { ...quotaResult, previous: dataBeforeFill, after: dataAfterFill };
  });

  /**
   * Reproduces E1 in Chrome. The page says the new set was saved, but only the earlier set
   * survives reopening.
   */
  await check('Full-storage UI save reports success but new data is not persisted (E1)', async () => {
    const unsavedNotes = 'LO2 Quota control: these new notes must not be reported as saved.';
    await browserHelpers.saveSet(fullStoragePage, baseUrl, unsavedNotes);
    await fullStoragePage.getByText('Study set saved.', { exact: true }).waitFor();
    const notesInMemory = (await browserHelpers.readApp(fullStoragePage)).sets.map((set) => set.notes);
    const notesInStorage = (await browserHelpers.savedSets(fullStoragePage)).map((set) => set.notes);
    assert.ok(notesInMemory.includes(unsavedNotes));
    assert.ok(!notesInStorage.includes(unsavedNotes));
    await saveScreenshot(fullStoragePage, '02-quota-false-success.png', report);
    await fullStoragePage.goto(baseUrl + '/app');
    await fullStoragePage.getByRole('link', { name: /LO2 Biology control/ }).first().waitFor();
    assert.ok(!(await fullStoragePage.locator('body').innerText()).includes('LO2 Quota control'));
    report.observations.falseSuccess = { memory: notesInMemory, stored: notesInStorage, successToast: 'Study set saved.', afterReloadMissing: true };
    await saveScreenshot(fullStoragePage, '03-quota-reload-previous-set-only.png', report);
  });

  // E4: damaged data opens as an empty list with no warning.
  const damagedStoragePage = await newPage(browser, baseUrl, 15000);
  await damagedStoragePage.goto(baseUrl + '/app');
  /**
   * Reloads a damaged record in Chrome. An empty list with no warning reproduces E4.
   */
  await check('Damaged real JSON opens an empty repository without warning (E4)', async () => {
    await damagedStoragePage.evaluate(() => localStorage.setItem('noodle:v1', 'not json at all'));
    await damagedStoragePage.reload();
    await damagedStoragePage.getByRole('link', { name: 'New study set' }).first().waitFor();
    const appState = await browserHelpers.readApp(damagedStoragePage);
    assert.equal(appState.status, 'ready');
    assert.equal(appState.notice, null);
    assert.equal(appState.sets.length, 0);
    report.observations.damaged = appState;
    await saveScreenshot(damagedStoragePage, '04-damaged-storage-no-warning.png', report);
  });

  /**
   * Opens a frame with storage access blocked and checks the error Chrome gives when it
   * tries to read.
   */
  await check('Opaque-origin frame denies real storage access', async () => {
    const blockedStorageResult = await browserHelpers.blockedStorage(page);
    assert.equal(blockedStorageResult.error, 'SecurityError');
    report.observations.blocked = blockedStorageResult;
  });

  /**
   * Opens a readable record with no set list in Chrome. Reading the list currently raises
   * a TypeError (E3).
   */
  await check('Wrong-shaped real JSON makes LocalRepo.listSets reject (E3)', async () => {
    const wrongShapePage = await newPage(browser, baseUrl, 15000);
    await wrongShapePage.goto(baseUrl + '/app');
    const wrongShapeResult = await browserHelpers.wrongShape(wrongShapePage);
    assert.equal(wrongShapeResult.error, 'TypeError');
    report.observations.wrongShape = wrongShapeResult;
  });
});
