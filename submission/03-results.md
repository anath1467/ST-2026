# LO3 Testing methods and results

The main local run covered T1, T3–T6 and part of T7 from the [nine-case plan](02-test-plan.md). Separate Chrome runs checked the save messages and measured opening time for T9.

## 3.1 Techniques and scope

| Technique | Checks | Reason |
| --- | --- | --- |
| Boundary value testing (functional) | XP level thresholds; 399/400/401 XP awards | Check just below, at and above a rule change |
| Category-partition testing (functional) | Plain text, non-English text and emoji; nine egg purchase combinations | Representative input groups with explicit expected results |
| Repeat actions | Buy the egg twice | Detect double charging |
| Persistence readback | Save notes and a fixed quiz; read through a new repository | Check stored data rather than memory |
| Fault injection and recovery checks | Full, blocked, damaged and wrongly shaped storage | Check data loss and start-up behaviour |
| Statement coverage and branch coverage (structural) | 20 selected functions | Identify statements and branch outcomes the tests missed |
| Mutation testing (fault-based) | 20 single-rule changes | Check that the assertions detect a changed rule, not just that code ran |

The default suite runs `saving.test.ts`, `xp-levels.test.ts` and `purchases.test.ts`. Initial truncation (T2) and account privacy (T8) remain open. [Local browser timing (T9)](04-evaluation.md#43-results-against-targets) was measured separately.

## 3.2 Adequacy criteria

The targets for this scope are **at least 70% statement coverage and 55% branch coverage of the selected functions**.

The 20 selected functions contain 103 statements and 66 branch outcomes. The four-file report covers all functions within the measured files, including code outside the selected scope.

| Adequacy check | Why it is useful for these requirements |
| --- | --- |
| Statement coverage | Shows whether the suite ran the code that handles saving, XP and charges. Assertions check the results of that code. |
| Branch coverage | Shows whether both outcomes of decisions were exercised, such as allowing and refusing a note addition. |
| Requirement-based cases | The nine egg balance and ownership combinations cover the selected purchase rules. Repeat attempts check for duplicate charges. Storage readback checks that a successful operation persisted. |

### How the coverage percentages were calculated

The script reads Vitest’s V8 report for the 20 selected functions. A statement that runs ten times still counts once. The same rule applies to each branch outcome. [Coverage script](noodle-source/software-testing-tests/tests/coverage-selected.mjs) · [Saved counts](test-outputs/coverage-selected.json)

- **Statement coverage** uses one test obligation per executable statement. The tests ran 86 of 103, so 86 ÷ 103 × 100 ≈ **83.5%**.
- **Branch coverage** uses one test obligation per reported branch outcome. The tests reached 40 of 66, so 40 ÷ 66 × 100 ≈ **60.6%**.

For example, the main suite tries to add text to a full set. The check `combined.length > NOTES_LIMIT` is true, so the rejection runs. The separate valid-append check exercises the false outcome and verifies the stored notes. The main-suite coverage totals below are for the original test set. [Note limit code](noodle-source/src/lib/extraNotes.ts)

## 3.3 Recorded results

| Measure | Result on 24 November 2026 |
| --- | --- |
| Ordinary passes | 33 |
| Expected failures | 3: E1, E3 and E4 |
| Unexpected failures | 0 |
| Skipped / TODO in main suite | 0 / 0 |
| Total cases | 36 |
| Selected statements | 86/103 = **83.5%**, against 70% target |
| Selected branch outcomes | 40/66 = **60.6%**, against 55% target |
| Whole measured four files | 138/261 statements (52.87%); 50/117 branches (42.73%) |

The three expected failures are known product faults. Vitest marks an `it.fails` case as expected when the assertion fails.

The run recorder originally misclassified passing cases. It now reads the Vitest verdict and identifies cases declared with `it.fails` before counting ordinary passes. [Reporting code](noodle-source/software-testing-tests/tests/final-run-results.cjs) · [Run log](test-outputs/final-run.txt)

| Case group | Current result | Limit |
| --- | --- | --- |
| T1, text retention | Notes and fixed quiz survive a fresh repository | No browser/account session in this run |
| T3 | Overflow addition refused; stored data unchanged | Does not check successful additions or blank input |
| T4 | Ten XP boundary values pass | Does not cover date/streak histories |
| T5 and cap | Worked boost example and 399/400/401 cap cases pass | Test doubles its own input; quiz-page caller untested |
| T6 and purchase partitions | Ten cases pass, including all nine combinations and repeats | Direct purchase function. A separate follow-up checks persistence |
| T7a | Repository returns within ten seconds and retains earlier record | Does not observe UI recovery or retry |
| E1 | Expected failure: full storage reported as saved | New work can be lost |
| E3 | Expected failure: valid JSON of wrong shape breaks set listing | Saved-data shape unchecked |
| E4 | Expected failure: damaged storage gives no warning | Silent reset remains |

### Evidence and commands

These commands reproduce my results from the submitted source folder.

| Command | Recorded evidence |
| --- | --- |
| `npm run test:lo3:final` | [36 case outcomes and source hashes](test-outputs/final-run.json) · [Main run log](test-outputs/final-run.txt) |
| `npm run test:all` | A fresh run of the six included files recorded 53 ordinary passes and three expected failures across the main suite, Node timing and tool checks. [Full log](test-outputs/all-vitest.txt) |
| `npm run coverage:lo3` then `node software-testing-tests/tests/coverage-selected.mjs` | [Counts for the 20 selected functions](test-outputs/coverage-selected.json) · [Four-file V8 report](test-outputs/coverage/coverage-final.json) |

The browser storage checks have their own log and screenshots. [Browser validation report](test-outputs/browser-validation-report.md)

### Follow-up checks

| Check | Recorded result | What it adds |
| --- | --- | --- |
| R1 valid note addition | Pass. A fresh repository returned `Cells contain DNA.`, a blank line and `Genes are made of DNA.` The original quiz was unchanged. | Shows that a valid addition is saved. The existing overflow case checks refusal. |
| R3 immediate purchase readback | Pass. A fresh repository showed the egg owned, 60 XP spent and 60 lifetime XP. A repeat was refused and a second readback showed the same profile. | Checks the saved profile immediately after checkout. The existing purchase cases check the calculation and decision. |

Run `npm run test:tools -- persistence`. [Follow-up code](noodle-source/software-testing-tests/tests/validation/persistence-follow-up.test.ts) · [Recorded result](test-outputs/persistence-follow-up.json)

## 3.4 Evaluation and missing tests

The original notes, level formula and egg price supplied the expected results. The suite met both coverage targets (83.5% statement coverage and 60.6% branch coverage). Fault injection exposed **three distinct faults**, including E1, where the page confirmed a save that disappeared on reload. The table identifies where each one appeared in Chrome.

| Fault | Technique that exposed it | Effect and current status |
| --- | --- | --- |
| E1 | Full-storage test with fresh repository readback | The save appears successful but the new set is lost. Reproduced through the Chrome UI. Unresolved. |
| E3 | Valid JSON with the wrong shape, followed by `listSets` | Set listing throws. Reproduced using the repository in Chrome. Unresolved. |
| E4 | Damaged JSON with an assertion on the start-up warning | When I reopened the list, it was empty and there was no warning about the damaged data. Reproduced through the Chrome UI. Unresolved. |

One fault can appear in multiple runs. The count of three applies to distinct faults observed in these storage checks. [Browser evidence](test-outputs/browser-validation-report.md#browser-compared-with-stubs)

| Missing check | What the existing tests miss | Next check |
| --- | --- | --- |
| Exact combined limit and blank text | Separator length and empty input decisions | Work out the separator length by hand; compare storage before/after |
| Zero XP and unknown item | Ordinary awards and real item IDs only | Assert unchanged profile; check that no save occurs for zero XP |
| Quiz replacement and second set | T1 saves one quiz once | Replace one set's quiz and check both sets |
| Missing set | All normal reads use existing IDs | Decide the expected missing-record response and check it |
| Date/streak and cram branches | Fresh profile and quiz source only | Choose explicit dates and work out expected counters |

A separate mutation run changed one rule at a time. The main suite killed 13 of 20 mutants (65%). M20 survived when the write after an egg purchase was removed. A direct test of the price could still pass. The later purchase readback checks that specific gap. [Mutation results](test-outputs/mutation.json) · [Follow-up checks](#follow-up-checks)

[LO4](04-evaluation.md) weighs those gaps against the targets and the consequences of the three storage faults.

*I used AI assistance to edit the writing to improve clarity and correct the error where Vitest results were not being shown correctly as well as Chrome not being able to read the source code to run the tests.*
