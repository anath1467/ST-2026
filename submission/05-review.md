# LO5 Reviews, inspections and automated testing

Two questions followed from the [evaluation](04-evaluation.md). How could a failed write reach the success message? Which requests have to finish before the notes appear in account mode?

## 5.1 Code review

I reviewed the code by inspection against two criteria, one for saving (R1, R4) and one for opening a set (R5). For each, I stated what the code must guarantee, traced the code from the user's action down to storage, and noted every point where that guarantee could fail. I picked these two areas because tests could only partly answer the two questions above: they showed that a save could be lost, but not which other paths share the same fault, and they could not show how account mode behaves.

### R1 and R4 · Saving notes and reporting a failed save

**Review criterion.** When I see “Study set saved”, I expect to reload the page and read the same notes. If storage is full, the earlier set must survive and the page must report the failure. Test T1 checks normal saving by opening a fresh repository and comparing the notes and quiz. In the Chrome full-storage test, the earlier set survived, but the page confirmed the new save and the new set disappeared on reload (E1). [Saving tests](noodle-source/software-testing-tests/tests/saving.test.ts) · [Before and after reload](test-outputs/browser-validation-report.md#false-save-message)

`LocalRepo.createSet` adds the new set to memory. Its `save` method catches the failed storage write and returns normally, so `NewSet` displays the success message. The same helper is used by `saveGeneration` after it replaces a quiz in memory. Chrome reproduced the loss of a new set. A replacement quiz could be lost the same way, but that case still needs a test. [Local repository](noodle-source/src/lib/repo/localRepo.ts) · [Save action](noodle-source/src/pages/NewSet.tsx)

**Proposed correction and check.** The existing `appendNotes` method gives a model for the fix. Write to storage first, update memory after success, and pass any error to the page. A replacement quiz makes a useful regression case. With storage full, the page should show a warning and the original quiz should survive a reload. After freeing space and retrying, exactly one replacement should remain. [Successful note addition and quiz readback](noodle-source/software-testing-tests/tests/validation/persistence-follow-up.test.ts)

### R5 · Time to open a saved set

**Review criterion.** In each storage mode, at least 95 of 100 opens should show the correct notes within one second. The local Chrome run met the target on 100/100 opens. It used 20 sets of 10,000 characters each and started timing after five warm-ups. The timer stopped when the exact notes were visible. The 95th percentile was 64.8 ms. [Timing method](noodle-source/software-testing-tests/tests/validation/browser-timing.cjs) · [Recorded results](test-outputs/browser-timing.json)

`SetPage` starts `getSet` and `listGenerations` together and waits for both. In account mode these are separate database requests. Even if the notes arrive promptly, a slow activities request can hold them off screen. If that request fails, the page shows “set is not here”. Timing each request during the same workload in a test account would show whether this delay occurs. If it does, the page could display the notes as soon as their own request succeeds. [Set page](noodle-source/src/pages/SetPage.tsx) · [Account queries](noodle-source/src/lib/repo/supabaseRepo.ts)

## 5.2 CI pipeline design

The proposed GitHub Actions workflow would run whenever a pull request to `main` opens or receives an update. Merging would require passing test and build checks.

| Stage | What would run | Result used by the pipeline |
| --- | --- | --- |
| Set up | Check out the proposed revision, select Node 24 and run `npm ci`. | A clean install uses the versions in the lockfile. An install error stops the run. |
| Test | Run `npm test`, then `npm run test:tools -- persistence`. | An unexpected assertion failure stops the merge. Keep the test report with the revision so the failing input can be inspected. |
| Build | Run `npm run build` after the tests pass. | The command checks TypeScript and builds the site with Vite. Either step can fail the build check. |
| Measure response time | Run `npm run test:browser -- timing` separately on a scheduled machine with Chrome. | Save the individual times and the count within one second. Using the same machine makes runs easier to compare. |

[Project commands](noodle-source/package.json) · [Test configuration](noodle-source/software-testing-tests/vitest.lo3.config.ts)

The three declared storage failures can remain visible in a passing Vitest run. Fixing one would also require updating its expected-failure test to assert the corrected behaviour. After the pull-request checks pass, a reviewer would open a Vercel preview, save a study set, and reload it to confirm the notes are still visible. If that check fails, the change would stay on the branch for correction and the checks would run again on the next push. After approval and merge to `main`, the reviewed revision would be eligible for production deployment.

## 5.3 Automated testing

| Test level | Input and expected result | Evidence and limits |
| --- | --- | --- |
| Unit | Check XP just below, at and above a level change. For 299, 300 and 301 XP, expect levels 2, 3 and 3. | Fast enough to repeat on each change. The exact boundary matters because the adjacent cases can pass with the wrong comparison. [XP tests](noodle-source/software-testing-tests/tests/xp-levels.test.ts) |
| Integration | Add notes, reopen and check both text blocks and the original quiz. Buy an egg with 60 XP, reopen and check ownership, 60 spent and 60 lifetime XP. A second purchase must leave the profile unchanged. | Both follow-up checks passed locally. The main suite recorded 33 ordinary passes and three expected failures. Keep E1 (false save confirmation), E3 (invalid stored data) and E4 (missing warning) visible in the report. [Persistence results](test-outputs/persistence-follow-up.json) · [Main run](03-results.md#33-recorded-results) |
| System | In Chrome, select a set, open **Show notes** and wait for the exact text. Count how many of 100 measured opens finish within one second. | The timer control deliberately showed the wrong text, then delayed the correct text by 250 ms. It recorded 254.3 ms. This checks that the timer waits for the right text. Account timing remains open. [Timer control and measurements](test-outputs/browser-timing.json) |

## 5.4 Demonstration and expected results

**Observed locally.** I compared two runs of the same ten T4 boundary tests in an isolated copy of Noodle. The only change was in `levelFromXp`. With `<` in place of `<=`, the next level began one XP late. The test inputs and expected levels stayed the same.

| Comparison | Passed | Failed | Test result |
| --- | ---: | ---: | --- |
| Original `<=` | 10 | 0 | Exit code 0. All ten levels matched. |
| Changed `<` | 7 | 3 | Exit code 1. At 100, 300 and 1,500 XP, the code returned levels 1, 2 and 5 instead of 2, 3 and 6. |

At 299 and 301 XP both versions passed. The 300 XP case caught the change precisely where level 3 begins. In the proposed pipeline, exit code 1 would fail the test stage and stop the merge. The five award tests in the same file were outside the boundary-test filter. [Run output for both versions](test-outputs/lo5-xp-boundary.txt) · [Level calculation](noodle-source/src/lib/progress.ts)

**Expected system-test result.** If six opens took over one second, only 94/100 would meet the target. The scheduled test would fail and its report would identify the slow opens. The recorded local result was 100/100. The XP demonstration ran locally. To check the proposed merge rule, a pull request would need to show the failing test and the blocked merge. [Browser assertion](noodle-source/software-testing-tests/tests/validation/browser-timing.cjs) · [Local timing report](test-outputs/browser-timing.json)

*I used AI assistance to edit the writing for clarity.*
