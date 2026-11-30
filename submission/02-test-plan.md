# LO2 Test plan and instrumentation

## 2.1 Construction of the test plan

Each case has an expected result drawn from the [requirements](01-requirements.md). The local cases start with fixed inputs and fresh storage.

| Case | Level | Action and expected result |
| --- | --- | --- |
| T1 · R1 | Integration | Save 50 characters and a fixed quiz. Reopen and compare title, notes and quiz. Also check 60,000 characters, non-English text and emoji. |
| T2 · R1 | System | Save 60,001 ASCII characters in each storage mode. Reopen and expect the first 60,000. |
| T3 · R1 | Integration | Add one character to a full set. Expect refusal and unchanged notes and quiz. |
| T4 · R2 | Unit | Check just below, at and just above 100, 300 and 1,500 XP. At 299 XP expect level 2. |
| T5 · R2 | Integration | Send 500 XP (250 × 2). Reopen and expect a gain of 400. Check 399, 400 and 401 around the cap. |
| T6 · R3 | Unit | At 59, 60 and 61 spendable XP, try twice with the egg unowned, bought or earned. Charge 60 XP only on the first affordable purchase of an unowned egg. |
| T7 · R4/R9 | Integration and system | Try full, blocked, damaged and wrong-shaped storage. Check earlier data, warnings, retry and recovery time (≤10 seconds). |
| T8 · R7 | Integration | Check that two test accounts can read their own sets and cannot read or change one another’s. |
| T9 · R5 | System | Use 20 sets of 10,000 characters. After five warm-ups, time 100 opens per mode. At least 95 must show the correct notes within one second. |

The coverage targets are 70% of statements and 55% of branch outcomes across 20 functions. The run record includes the command, revision, environment, missed paths and expected and actual results. The timing report keeps every sample so the median, 95th percentile, maximum and count within target can be checked.

A purchase can give the right balance on screen and still fail to save it. The egg cases therefore check the price first, then reopen the profile after checkout. For a failed save, Chrome shows which message appears on the page. After a fix, the case that exposed the fault can check it again.

### Test order and risks

I tested saving (R1, R4) first because trusting a false “Study set saved” message could cost someone their only copy of their notes. I tested XP and purchases (R2, R3) next using the level rules and prices in the user guide.

I used the V-model to group the checks by level. The unit tests check individual rules and can run on every change. The integration cases involve storage or account access. The system cases use the built site in Chrome. I recorded the three known storage faults as expected failures (`it.fails`) so I can rerun those checks after a fix. Coverage and mutation results led me to add two persistence checks. [Follow-up results](03-results.md#follow-up-checks)

| Risk | Where it affects the tests | Response |
| --- | --- | --- |
| Account setup | Privacy testing needs a separate test project and two logins | Run the local cases first and defer privacy testing until the accounts are available |
| Technology | A storage stub may behave differently from a real browser | Repeat the storage checks in Chrome and compare |
| Requirements | No agreed shortest note for save-only, and no agreed quiz-quality margin (R14) | Settle these before writing the pass/fail check |

## 2.2 Evaluation of the quality of the test plan

- **Expected results.** T1 compares the reopened notes with the text that went in. T6 uses the documented egg price of 60 XP to check the charge. [Results](03-results.md)
- **Completed follow-ups.** Local browser timing and two persistence checks have separate records. [Timing](04-evaluation.md#43-results-against-targets) · [Persistence](03-results.md#follow-up-checks)
- **Deferred checks.** I ran out of time to implement T2 (initial note truncation), browser retry in T7 and signed-in timing in T9. I deferred T8 because the two-account test setup was unavailable. Other open checks cover the quiz and shop UI, usability, unsafe input, streaks, storage size and generated quiz quality.
- **Timing comparisons.** Use the same workload and machine for each storage mode.

## 2.3 Instrumentation of the code

- **Controlled inputs.** The scaffold supplies fixed profiles and simulates normal, full and blocked storage. [Test scaffold](noodle-source/software-testing-tests/tests/scaffold.ts)
- **Saved state.** A fresh repository reads back notes, the quiz or the purchase profile. T3 compares the stored data before and after a refused append. [Saving tests](noodle-source/software-testing-tests/tests/saving.test.ts) · [Persistence checks](noodle-source/software-testing-tests/tests/validation/persistence-follow-up.test.ts)
- **Timing.** `performance.now()` measures how long T7 takes to return and how long T9 takes from selecting a set to seeing the correct notes in Chrome. T9 saves each duration. [T7](noodle-source/software-testing-tests/tests/saving.test.ts) · [T9](noodle-source/software-testing-tests/tests/validation/browser-timing.cjs)
- **Reports.** The scaffold writes a short Markdown checklist and records expected and actual values in JSON. Vitest records the verdicts, and V8 counts statements and branch outcomes for the selected functions. [Scaffold](noodle-source/software-testing-tests/tests/scaffold.ts) · [Run log](test-outputs/final-run.txt) · [Coverage](noodle-source/software-testing-tests/tests/coverage-selected.mjs)

## 2.4 Evaluation of the instrumentation

- **Browser setup.** The browser checks ran after the support script was corrected to find the project folder. [Browser support](noodle-source/software-testing-tests/tests/validation/browser-support.cjs) · [Storage results](test-outputs/browser-validation-report.md) · [Timing results](test-outputs/browser-timing.json)
- **Browser comparison.** Chrome confirmed that earlier notes survived full storage and that the new set disappeared after a false success message (E1). The checks also reproduced the broken set list (E3) and missing warning (E4). [Browser evidence](test-outputs/browser-validation-report.md)
- **Assertion controls.** The 11 tool checks included correct and incorrect notes and XP, plus an unfinished request. The checks accepted the correct values and caught the deliberately wrong ones. [Tool checks](test-outputs/browser-validation-report.md#tool-checks)
- **Timer control.** The panel showed wrong text first. The correct text appeared after 250 ms and the timer stopped at 254.3 ms. [Raw timings](test-outputs/browser-timing.json)
- **Limits.** Blocked storage was tested in an iframe, and timing was measured in Chrome. Retry and account mode need separate browser checks. Use the Vitest verdicts for the full run. [Run log](test-outputs/final-run.txt)
