# LO4 Testing limitations and outcomes

## 4.1 Gaps and omissions

The [main suite](03-results.md#33-recorded-results) met both coverage targets. Yet when storage was full, Chrome confirmed the save and the new set disappeared on reload. The purchase and valid-append follow-ups showed that successful writes survived reopening. I ran out of coursework time to implement the full browser recovery check through freeing space, retrying and reopening the new notes.

I also deferred the initial truncation check and the signed-in timing run because of the time limit. The two-account privacy check was deferred because the test setup was unavailable. Other gaps include the exact combined note limit, blank additions, quiz replacement, zero XP, streak histories and using the shop through the website. [Missing cases](03-results.md#34-evaluation-and-missing-tests)

## 4.2 Target levels

The minimums are **70% statement coverage and 55% branch coverage** across the 20 selected functions. The failed write counted towards coverage because the save code ran. After a reload, only the earlier set was there.

The browser speed target is **at least 95 of 100 opens within one second** per storage mode. The one-second budget reflects the expectation of quick access to saved notes and the count makes occasional slow opens visible. After a failed save, I expect Noodle to return to a ready state within ten seconds, show a warning, preserve my earlier data and let me retry.

## 4.3 Results against targets

| Measure | Target | Observed result | Verdict |
| --- | --- | --- | --- |
| Selected statements | ≥70% | 86/103 (83.5%). 17 statements missed. | Met |
| Selected branch outcomes | ≥55% | 40/66 (60.6%). 26 outcomes missed. | Met |
| Purchase rules | All nine egg combinations and no duplicate charge | All nine passed, including repeats. Immediate local readback passed separately. | Met for these cases |
| Save status and warning | Zero false confirmations. Warn when a save fails. | Full Chrome storage still produces a success message. Damaged storage opens without a warning. | Missed (E1 and E4) |
| Earlier data under full storage | Keep the earlier set after reloading | The previous set survived in Chrome. | Met for this case |
| Recovery time and retry | Ready within 10 seconds and retry works | The local repository returned within 10 seconds. Browser recovery time and retry were unmeasured. | Partial evidence |
| Local browser timing | ≥95/100 within 1 second | 100/100 within 1 second. Median 50.7 ms, 95th percentile 64.8 ms, maximum 85.3 ms. | Met in this setup |
| Account timing | ≥95/100 within 1 second | No account-mode run | Unmeasured |

The whole four-file report reached 52.87% statements and 42.73% branches. The larger denominator includes functions outside the selected scope. Related cases share a setup, so these runs give limited evidence about other devices, browsers and network conditions. [Main run and coverage](03-results.md#33-recorded-results) · [Browser recovery evidence](test-outputs/browser-validation-report.md#browser-compared-with-stubs)

For local timing, Chrome opened 20 synthetic sets of 10,000 characters each. Five warm-ups preceded 100 measured opens, five per set. The script started the timer when selecting the set and opened **Show notes**. It stopped when the exact notes were visible. The script ran in Chrome on one Windows machine with reduced motion. The median is the midpoint of the sorted times and the 95th percentile is the 95th sorted observation. None of the 100 opens took more than one second. If each open is independent and has the same chance of being slow, the one-sided 95% upper confidence bound for that chance is 1 − 0.05^(1/100), or 2.95%. Each set was opened five times in one session, so the measurements may be correlated. The bound applies only under those assumptions. Run `npm run test:browser -- timing` to reproduce it. [Raw durations and timer control](test-outputs/browser-timing.json)

## 4.4 Improvements and reflection

| Gap | Follow-up check and expected result | Status |
| --- | --- | --- |
| Successful additions | Add `Genes are made of DNA.` to `Cells contain DNA.` and reopen. Expect both notes separated by one blank line and the original quiz intact. | Passed |
| Immediate purchase persistence | Buy the egg with 60 XP, then reopen. Expect egg ownership, 60 XP spent, 60 lifetime XP and no second charge on a repeat. | Passed |
| False save confirmation and recovery | Report the failed write to the page. In a test browser, fill storage, attempt a save and check the warning and earlier notes. Free space, retry and reload. Expect the new set exactly once. | E1 open. Retry remains to be checked. |
| Timing across storage modes | Run the same 20-set workload in a test account. Compare the within-target count, median and 95th percentile for the two modes. | Account mode unmeasured. |

I would fix the false confirmation first. Once “Study set saved” appears, it is easy to close the page and lose the only copy. [LO5](05-review.md) traces that message back to the write and examines a separate question about opening time in account mode.

*I used AI assistance to edit the writing for clarity.*
