# Semester Week 17 Progress Report

Week 17 is the final window, 21–22 December 2026. The repair change below was committed on 20 December, at the end of Week 16, while preparing the defense. The re-run results and this report were committed on 21 December.

## Completed Work

- **Repair-first `/revise`.** While rehearsing the paper link for the defense I checked the claim in the final report that `/revise` "keeps sessions that still fit". The code did not do that: when any saved session broke, it rebuilt the whole plan, and sessions only stayed in place because the earliest-deadline planner is deterministic. I added real plan repair. `/revise` now keeps every session that still passes the checker and places only the missing minutes in free slots. A full rebuild is computed for comparison and replaces the repair only if it schedules more minutes: coverage first, stability second. This is the repair-versus-replan trade-off from the [selected paper](paper-selection.md). [repairPlan](../src/planning.mjs) · [revision workflow](../src/planner-session.mjs)
- **Tests.** Two new session tests. In the first, repair keeps another assignment's sessions where a rebuild would move them; both schedule 120 minutes. In the second, a rebuild replaces the repair because the only free slot is past the deadline. The live check E11 now requires `repaired` with 4 sessions kept. [Session tests](../tests/planner-session.test.mjs)
- **Paper presentation.** 12 slides on *Replan, Repair, or Edit?* (arXiv:2609.19654), as a PDF and a standalone HTML page, plus a short talk script in English and Russian. [Slides (PDF)](paper-slides/slides.pdf) · [Talk script](paper-talk.md)
- **Final evaluation.** Re-ran the full test suite and all 16 live scenarios on the final code. Updated the [README](../README.md), [final report](final-report.md) and [evaluation report](evaluation.md) to describe the repair behaviour and the new test counts.
- Claude Code assisted with the repair change, tests, slides, report updates and git housekeeping, as disclosed in the [final report](final-report.md#ai-assistance-disclosure).

## Important Commits

- `0e2bcb9`, `Repair revised plans before rebuilding and add the paper presentation`, 20 December: `repairPlan`, the revision policy, two tests, the updated E11 check, slides, talk script, README and final report. Inspect it with `git show 0e2bcb9`.
- The final commit, 21 December, adds this report, run 3 in the [evaluation log](evaluation/runs.md) and its [trace](evaluation/run-3-trace.jsonl). It is the head of `main` at submission. Its hash is given in the submission form, because a commit cannot contain its own hash.

## Current Functionality

| Check | Result |
|---|---|
| `npm test` | **74 passed, 0 failed** (64 application tests, 10 starter tests) |
| `npm run validate` | Complete (instructor review still required) |
| Live run 3 on `qwen3:8b`, CPU | **16/16**: 11 functional and 5 guardrail scenarios. [Run 3](evaluation/runs.md#run-3--repair-first-revision-commit-0e2bcb9) |

Live revision in the demo session (plan 23–25 Nov, then `/unavailable MON-1 MON-2`, then `/revise`):

| Step | Trace event | Result |
|---|---|---|
| Repair | `revision_repair` | 4 sessions kept, 120 minutes scheduled |
| Comparison rebuild | `revision_rebuild` | 120 minutes, `accepted: false` |
| Outcome | `revision_stop` | `repaired`, 60 minutes of the lab outstanding |
| `/revise` again | `revision_stop` | `retained` |

Demonstration commands are in the [README](../README.md). The defense covers a single question with `--trace`, a session with `/unavailable` and `/revise`, and the four guardrail scenarios.

## Problems Encountered

- **Documentation did not match the code.** The final report and the slides said `/revise` keeps sessions that still fit. The code rebuilt the plan whenever a saved session broke. In the demo data the result looked the same, so no test or live run had shown the difference.
- **A rebuild can move sessions that still fit.** With two assignments, losing one slot let the earliest-deadline rebuild give a later slot to the first assignment and push the second assignment's sessions to other times. Both plans scheduled the same number of minutes.
- **Repair can schedule less.** Keeping old sessions can leave the free slots in the wrong place: the remaining slot may be after the deadline of the assignment that lost time.
- **Latency for the demo.** On CPU the first request after loading takes about a minute. The slowest live scenario, E7, took 237 s.

## Solutions

- **Repair first, then compare.** `repairPlan` rechecks the saved pairs, keeps the valid sessions, and fills the outstanding minutes into free slots that do not overlap kept sessions and end before the deadline. The checker verifies the combined plan. `/revise` also computes a full rebuild and uses it only if it schedules more minutes, or if the repair is not valid. The trace records both candidates, and `revision_stop` reports `repaired`, `rebuilt` or `retained` with the number of sessions kept.
- **Tests for both outcomes.** One test shows the repair keeping the second assignment's sessions where a rebuild would move them. The other shows the rebuild winning when the repair would leave minutes unscheduled.
- **Reports corrected.** README, final report and evaluation report now describe the actual behaviour. The live E11 check fails if the revision is not `repaired`.
- **Demo preparation.** Start Ollama and send one warm-up request before the demo, so the model is already loaded.

## What I Learned

A claim in a report is a requirement on the code, and it needs a test. The old `/revise` produced the right numbers in every demo, so the gap between "keeps what still fits" and "rebuilds, and the result happens to look the same" was invisible until I read the code while preparing to explain it.

The paper's trade-off appeared in my own system. Replanning and repair scheduled the same minutes, but repair changed fewer of the student's sessions. Repair is not always enough, though: sometimes the kept sessions block the slots that the missing work needs. Choosing by coverage first and stability second gives a simple rule that the trace can show.

## Next Week

The course ends with the Week 17 defense. Future work: a `/available` command or calendar integration to add free time from the conversation; repair that can also shift a kept session when that frees a slot for urgent work; repeated live runs to measure failure rates instead of single passes; and a GPU or smaller model for interactive latency.
