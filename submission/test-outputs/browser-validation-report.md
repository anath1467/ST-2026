# LO3 Browser storage checks

On 24 November 2026, seven Chrome checks and eleven checks on the test tools gave the expected results. The Chrome checks reproduced the false save message, the missing warning and the broken set list.

## Setup

- **Site:** local Vite server on port 63335 for this run.
- **Browser:** Chrome on Windows; fresh test profile; 1440 × 1000.
- **Data:** fixed Biology notes; no personal data or AI requests.
- **Storage:** test profile only; external requests blocked.


## Browser compared with stubs

The stub makes normal, full and blocked storage repeatable. The Chrome checks show which of those results also occur in a browser.

| Test | Browser result | Stub comparison |
| --- | --- | --- |
| Normal save | Notes survive reload | Same readback result |
| Full storage | `QuotaExceededError`; old data kept | Same error and retained data |
| Save while full | Success message; new set lost after reload | Same unsaved data: E1 |
| Damaged JSON | Empty list; no warning | Same fallback; missing warning: E4 |
| Wrong-shaped JSON | `listSets` throws `TypeError` | Same error: E3; component check only |
| Blocked storage | Restricted frame throws `SecurityError` | Same error name; different access point |

This run used short notes in one browser. It covered saving a set through the page. Saving a generated quiz, switching to account storage and retrying after a failed write need separate checks. The blocked-access result applies to the restricted frame. T9 used its own 100-open browser run. [Timing results](browser-timing.json)

## Website screenshots

### Saved notes after reload

![Notes retained after reload](browser/01-normal-save-reloaded.png)

*I compared the visible notes and the stored record with the text I saved.*

### False save message

![Success message while storage is full](browser/02-quota-false-success.png)

*E1: “Study set saved” appears, but the new set was not stored.*

### New set lost after reload

![Only the earlier set remains](browser/03-quota-reload-previous-set-only.png)

*Only the earlier Biology set remains.*

### No damaged-data warning

![Empty page without a warning](browser/04-damaged-storage-no-warning.png)

*E4: damaged JSON gives an empty list without a warning.*

## Tool checks

| Input | Expected and observed |
| --- | --- |
| Correct notes/XP | Accepted |
| Wrong notes | Rejected |
| Wrong XP | Rejected |
| Fake clock: 9,999 ms | Still waiting |
| Fake clock: 10,000 ms | Completed |
| No-response request: 10,000 ms | Missing completion detected |

The remaining checks cover storage stubs, damaged JSON and E1. They test comparisons and the fake clock; they do not measure browser speed or validate every coverage/mutation result.

The raw records include the browser observations and the tool assertions. [Browser checks](browser/browser-storage.json) · [Tool checks](browser/stub-controls.json)

## Run again

From the [submitted source folder](../noodle-source/README.md), use Node 24, install Chrome and run `npm ci`.

1. Start the test site:

   ```sh
   npm run dev:testing
   ```

2. In a second terminal, run browser checks and capture screenshots:

   ```sh
   npm run test:browser
   ```

3. Check the test tools:

   ```sh
   npm run test:tools
   ```

Playwright launches Chrome against the local site at `http://127.0.0.1:5175`.

Each rerun writes its screenshots and results to `submission/test-outputs/browser/` beneath the source folder. The eleven tool checks also appear in the full Vitest run.

*I used AI assistance to edit the writing for clarity.*
