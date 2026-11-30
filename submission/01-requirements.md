# LO1 Requirements and testing strategy

When Noodle says “Study set saved”, I expect the same notes and quiz to be there after a reload. The same idea applies to progress and purchases. An earned level and a bought egg should still be on the profile next time.

## Test basis and scope

The user guide gives the level thresholds, award cap and shop prices. The quiz prompt specifies five options and one correct answer. Opening time has no equivalent product rule, so the plan uses a proposed target. For a failed save, a browser test can verify that a warning appears. Whether the wording makes sense takes an unaided explanation of what happened to the notes. [User guide](noodle-source/USER_GUIDE.md#16-xp-levels-streaks-and-your-bowl) · [Quiz prompt](noodle-source/server/prompts.ts)

The main suite covers local saving, XP, purchases and storage failures (R1–R4 and R9). A separate browser run measures local opening time (R5). Signed-in accounts add a second storage mode and a privacy requirement (R7). The plan also considers multiple-choice quiz quality. Multiplayer and other generated activities fall outside this study.

![Unit, integration and system testing](figures/lo1-testing-levels-simple.png)

*Figure 1. The same feature can be checked as an isolated rule, through its storage code and through the website.*

## 1.1 Requirements grouped by type

| R | Requirement | Type | Pass criteria |
| --- | --- | --- | --- |
| 1 | Save notes/quizzes | Correctness | Reopening returns the saved notes and quiz. The initial save keeps the first 60,000 characters. An addition over that limit is refused. |
| 2 | Correct XP/levels | Correctness | Double game XP, then cap award at 400. Level n starts at `50 × n × (n − 1)`. Spending preserves lifetime XP/level. |
| 3 | Valid purchases | Safety | No overspending or repeat charges. Refusals preserve data. If funds are insufficient, state the shortfall. |
| 4 | Save recovery | Liveness | Return to ready within 10 seconds. Report a failed save and allow navigation and retry. |
| 5 | Fast opening | Performance | With 20 sets of 10,000 characters, show the correct notes within one second on at least 95 of 100 opens per mode. |
| 6 | Clear messages | Usability | In the proposed usability test, at least four of five participants can explain a save or XP message unaided. A named screen reader announces it. |
| 7 | Private accounts | Security | An account can access only its own private sets and profile. Refuse direct changes to XP or owned items. |
| 8 | Safe text | Security | Display pasted markup as text and remove hidden characters before sending notes for generation. |
| 9 | Safe start-up | Robustness | Open the app and show a warning if storage is damaged, blocked or full. |
| 10 | Correct streaks/goals | Correctness | Consecutive study days extend the streak. A missed day resets it. Count the goal once per local day. |
| 11 | Storage budget | Resource use | Use fewer than 2,500,000 bytes for the R5 workload. Record the method and browser quota. |
| 12 | Correct AI quizzes | AI quality | At least 90% usable, 95% with five options and a valid answer, 90% with an answer supported by the notes, and 85% agreement with a second model. |
| 13 | Ignore unwanted instructions | Safety/security | Admin markers absent in at least 95% of outputs and unwanted instruction markers absent in all. Inspect answers for changes in meaning. |
| 14 | Detect quality changes | Reliability | Use the same notes across model versions and agree the acceptable change before testing. |

R6 needs two kinds of evidence. A named screen reader can establish whether the message is announced. For the usability check, each participant would explain it without a hint. For generated quizzes, different questions can all be valid, so R12–R14 call for repeated samples and judgement against the notes.

### Boundaries to settle before testing

The quiz form requires 50 characters to generate a quiz. The save-only path handles the request before the generation length check. T1 uses 50 characters as a repeatable input. I still need a product decision on the shortest note the save-only option should accept. For the upper limit, the ASCII cases make the character count unambiguous. Separate examples cover non-English text and emoji. An addition includes the blank line that separates it from the existing notes. [New set page](noodle-source/src/pages/NewSet.tsx) · [Note addition](noodle-source/src/lib/extraNotes.ts)

XP values shown in the guide already include the game boost. Starting with an unboosted 150 gives an award of 300. Starting with 250 gives 500 before the 400 cap applies. For R14, the acceptable drop in quiz quality must be agreed before the comparison can produce a pass or fail.

### Requirement checks

| Condition | Check | Planned case |
| --- | --- | --- |
| R1a | Notes/quiz retained | T1 |
| R1b | Initial truncation | T2 (planned) |
| R1c | Addition limit | T3 |
| R2a | Level thresholds | T4 |
| R2b | Boost then cap | T5 |
| R3a | Charge once | T6 |
| R3b | Purchase saved | T6 follow-up through the local repository |
| R4a | Recovery ≤10 seconds | T7a, return time and earlier record |
| R4b | Honest save status | T7b and Chrome save/reload |

## 1.2 Level of requirements

| R | Unit | Integration | System |
| --- | --- | --- | --- |
| 1 | — | Storage readback | Save/reload |
| 2 | XP formula | Award + storage | Quiz/displayed XP |
| 3 | Purchase rules | Purchase + storage | Shop actions |
| 4 | Timeout, proposed | Failure stubs | Offline save/retry |
| 5 | — | — | Browser timing |
| 6 | — | — | Unaided tasks and screen-reader checks |
| 7 | — | Two-account requests | Website access |
| 8 | Text cleaning | Stored/rendered/sent text | Paste/open |
| 9 | — | Damaged storage | Website start-up |
| 10 | Fixed dates | Awards across dates | Simulated days |
| 11 | — | Encoded size | Browser storage |
| 12 | JSON/checking code | Real AI request | Generate/play |
| 13 | Text cleaning | Unwanted instructions | Paste/generate |
| 14 | — | Matched repeat runs | — |

### Examples at each test level

These local cases show what each level can observe.

| Level | Required behaviour and pass condition | Recorded evidence |
| --- | --- | --- |
| Unit | The XP rule returns level 2 at 299 lifetime XP and level 3 at 300 XP. | [T4 test outcomes](test-outputs/final-run.json) |
| Integration | After saving a study set and quiz, a new local repository returns the original title, notes and quiz. | [T1 storage readback](03-results.md#33-recorded-results) |
| System | After a save and reload in Chrome, the reopened set displays the exact text entered. | [Browser save and reload](test-outputs/browser-validation-report.md#saved-notes-after-reload) |

## 1.3 Choosing a test approach

| R | Approach | Expected result from |
| --- | --- | --- |
| 1 | Partitions; boundaries; readback | Original notes/quiz |
| 2 | Level thresholds and the 400 XP award cap | Formula and worked examples |
| 3 | Balance × ownership; repeat purchases | Prices; unchanged refused profile |
| 4 | Failure testing; retry | Ready ≤10 seconds; honest status |
| 5 | Performance; stress | R5 workload/target |
| 6 | Unaided tasks; screen reader | Explanations; announcements |
| 7 | Two-account permission checks | Owner can read a set and the other account cannot |
| 8 | Script/HTML/hidden-character partitions | Text-only output; cleaned input |
| 9 | Damaged/blocked/full storage | No crash; warning |
| 10 | Date boundaries; fixed clock | Calendar rules |
| 11 | Size measurement | Storage budget |
| 12 | Repeated AI runs; human sample | Prompt rules; original notes |
| 13 | Marker/content checks | Exclusion rules; intended task |
| 14 | Regression; matched notes | Earlier quiz quality; agreed change margin |

### Planned and tested note length partitions

| Operation | Boundary | Expected | Main suite |
| --- | --- | --- | --- |
| Generate quiz | 49 / 50 characters | Reject / pass length check | Planned |
| Initial save | 50 / 60,000 characters | Keep unchanged | Tested locally |
| Initial save | 60,001 characters | Keep first 60,000 | Planned |
| Add notes | Add one character to a full set | Refuse and preserve saved data | Tested locally |
| Add notes | Blank input or an addition within the limit | Refuse blank input and save a valid addition | Valid addition passed in a follow-up. Blank input is still open. |

The purchase cases vary two inputs together, the balance and how the egg was acquired. Each combination gets a second attempt. The saving cases follow a sequence. A successful save ends with a confirmation and a set that reopens. A failed write should lead to a warning and a chance to retry. Repeating that sequence in an account would exercise a different storage service.

### Testing generated quizzes

For R12–R14 I would use the same notes across model versions and cover several subjects. Each run would keep the raw reply, the cleaned reply, the model, prompt and settings. Service failures would be recorded separately. Automatic checks can count five unique options, validate the answer index, check the title and look for an answer given away in the question.

A human reviewer would sample questions and check the answers against the notes. Agreement with a second model gives another opinion. Questions from one quiz share a prompt, so the planned confidence intervals would resample whole quizzes. Any comparison between versions would use the agreed change margin.

## 1.4 Strengths and limits of the approach

For saving, the original notes and quiz give an exact answer to compare against. For opening time, the answer depends on the browser, device and workload. The table shows what each approach can tell us and where another check would help.

| R | Strength | Limit and follow-up | Notes |
| --- | --- | --- | --- |
| 1 · Saving | Reopening a set and comparing its notes and quiz with the originals catches even a single changed character or answer. | The local check covers one storage mode. Repeat it after signing in to check that the same set survives an account reload. | Correctness, integration |
| 2 · XP | At 299 XP the expected level is 2. At 300 it is 3. Testing both catches a level that starts one point late. | The rule can give the right answer while the quiz page shows the wrong level. Finish a quiz that crosses the boundary and check the display. | Correctness, unit |
| 3 · Purchases | Trying the egg at 59, 60 and 61 XP checks exactly when it becomes affordable. A second attempt checks for a repeat charge. | The nine balance and ownership cases call the rule directly. A [separate check](03-results.md#follow-up-checks) confirmed the saved purchase. Buying through the shop page is still open. | Safety, integration |
| 4 · Recovery | Making a write fail on demand gives a repeatable way to time the return and check that the earlier set survives. | A return within ten seconds tells us little about what appears on screen. Check for a warning, free some space and try saving again. | Liveness, timing |
| 5 · Opening time | Timing 100 opens shows how often the correct notes appear within one second. A few slow opens can be lost in an average. | One local Chrome run covers one machine. Keep the slow times and repeat the same workload in account mode to include the network delay. | Performance, response times |
| 6 · Messages | Asking someone to explain a save warning reveals whether the wording makes sense. | Five people can miss a confusing phrase. Let each person answer unaided, record their comments and check separately that a screen reader announces the warning. | Usability, validation |
| 7 · Private accounts | Checking that the owner can open a set gives the second account a known record against which to check access. | A refused read covers only that action. The plan also needs checks that the other account cannot change the saved set. | Security |
| 8 · Pasted text | Known examples give a clear result to check. Pasted HTML should appear as text, and hidden characters should be removed before the notes are sent. | One page can handle the text correctly while another handles it differently. Record which pages and inputs each check covers. | Security, inputs |
| 9 · Start-up | Starting with damaged, blocked or full storage makes it possible to check whether the app opens and shows a warning. | Simulated storage can behave differently from a browser. Compare the result with Chrome, especially the warning visible after reload. | Reliability, system |
| 10 · Streaks | Fixed dates make the expected streak easy to work out for consecutive days and for a missed day. | Fixed dates alone can miss a change at local midnight. Repeat the check across midnight with the device time zone set. | Correctness |
| 11 · Storage size | Measuring the saved sets in bytes gives a direct comparison with the proposed storage budget. | Browser storage limits vary. Record the browser, how the bytes were counted and the available space for the same workload. | Resource use |
| 12 · Quiz quality | Counting options and checking the answer number works across many generated questions. | A question can have five options and still give a wrong answer. Read a sample against the original notes and count service failures separately. | Correctness, validation |
| 13 · Unwanted instructions | A known phrase is easy to spot if it appears in a generated answer. | The answer might follow the unwanted instruction without repeating the phrase. Read the answer to check whether it still answers the intended question. | Security, outputs |
| 14 · Quality changes | Using the same notes for both model versions makes their quizzes easier to compare. | Two runs can produce different questions by chance. Agree how much change is acceptable before testing, then check the answers against the notes. | Reliability |

### From requirements to cases

The first local cases have an expected answer before the code runs. The original notes supply it for saving, the level thresholds supply it for XP, and the listed egg price supplies it for purchases. Privacy needs two accounts, while usability and quiz quality need people to judge the outcome.

The [test plan](02-test-plan.md) turns those differences into nine cases and identifies the setup each one needs.

*I used AI assistance to edit the writing for clarity.*
