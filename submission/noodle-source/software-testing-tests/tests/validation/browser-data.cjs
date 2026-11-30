// Prepare and inspect saved study sets in Chrome.

// Use the save form to exercise the full page flow.
async function saveSet(page, baseUrl, notesText) {
  await page.goto(baseUrl + '/app/new');
  await page.getByLabel('Notes', { exact: true }).fill(notesText);
  await page.getByRole('radio', { name: 'Just save it' }).click();
  await page.getByRole('button', { name: 'Save study set', exact: true }).click();
  // The new set's URL tells us the save action finished.
  await page.waitForURL('**/app/set/*');
}

// Read directly from browser storage to see what was written.
function savedSets(page) {
  return page.evaluate(() => JSON.parse(localStorage.getItem('noodle:v1')).sets);
}

// Read the app state so the test can compare it with the stored data.
function readApp(page) {
  return page.evaluate(async () => {
    const { useApp } = await import('/src/store/app.ts');
    const { status, notice, repo } = useApp.getState();
    return { status, notice, sets: await repo.listSets(), raw: localStorage.getItem('noodle:v1') };
  });
}

function fillStorage(page) {
  return page.evaluate(() => {
    const storedDataBeforeFill = localStorage.getItem('noodle:v1');
    let largestSizeThatFits = 0; // Largest value saved so far.
    let upperSizeLimit = 16 * 1024 * 1024; // Start with an upper limit of 16 × 1,024 × 1,024 characters.
    const storageErrorNames = new Set();

    // Try the midpoint each time to find the largest value that fits.
    while (largestSizeThatFits < upperSizeLimit) {
      const trialSize = Math.ceil((largestSizeThatFits + upperSizeLimit) / 2);
      try {
        localStorage.setItem('lo2:quota', 'q'.repeat(trialSize));
        largestSizeThatFits = trialSize;
      } catch (error) {
        storageErrorNames.add(error.name);
        upperSizeLimit = trialSize - 1;
      }
    }

    // One extra write checks whether storage is full.
    let probeError = null;
    try {
      localStorage.setItem('lo2:probe', 'x');
    } catch (error) {
      probeError = error.name;
    }
    const storedDataAfterFill = localStorage.getItem('noodle:v1');
    return { fillCodeUnits: largestSizeThatFits, errors: [...storageErrorNames], probeError, previous: storedDataBeforeFill, after: storedDataAfterFill };
  });
}

// This frame runs JavaScript with storage access blocked.
async function blockedStorage(page) {
  await page.evaluate(() => {
    const storageFrame = document.createElement('iframe');
    storageFrame.id = 'storage-probe';
    storageFrame.sandbox.add('allow-scripts');
    storageFrame.srcdoc = '<p>Storage probe</p>';
    document.body.append(storageFrame);
  });
  return page.frameLocator('#storage-probe').getByText('Storage probe').evaluate(() => {
    try {
      localStorage.getItem('probe');
      return { error: null };
    } catch (error) {
      return { error: error.name };
    }
  });
}

// E3: an empty JSON object has no list of study sets.
function wrongShape(page) {
  return page.evaluate(async () => {
    const { LocalRepo } = await import('/src/lib/repo/localRepo.ts');
    localStorage.setItem('noodle:v1', '{}');
    try {
      await new LocalRepo().listSets();
      return { error: null };
    } catch (error) {
      return { error: error.name, message: error.message };
    }
  });
}

// Create the study sets before timing how long they take to open.
function seedSets(page, workload) {
  return page.evaluate(async ({ sets, charactersPerSet }) => {
    const { LocalRepo } = await import('/src/lib/repo/localRepo.ts');
    const repository = new LocalRepo();
    const studySets = [];
    for (let setNumber = 1; setNumber <= sets; setNumber++) {
      const title = 'Timing set ' + setNumber;
      const fullText = title + '. ' + 'Cells contain DNA. '.repeat(charactersPerSet);
      const notes = fullText.slice(0, charactersPerSet);
      studySets.push(await repository.createSet({ title, notes }));
    }
    return studySets;
  }, workload);
}

module.exports = { blockedStorage, fillStorage, readApp, savedSets, saveSet, seedSets, wrongShape };
