# Semester Week 16 Progress Report

Week 16 runs from 14 to 20 December 2026. The work below was completed on 15 December.

## Completed Work

Built a live evaluation runner and ran the full system against the local model twice: once before fixes and once after. Each scenario runs the real controller, tools and data. The runner checks the rendered answer, the stop reason and which tools actually executed. It also checks in every scenario that only the four read-only tools ran. Claude Code assisted with the runner, the fixes, the tests and the reports. [Runner](../scripts/evaluate-live.mjs) · [Evaluation report](evaluation.md)

The suite has 16 scenarios: 11 functional cases and 5 guardrail cases. The functional cases cover tool selection, multi-step plans, a student-supplied allocation, an invalid allocation, a request needing no tool, missing dates, an empty range and session replanning. The first run passed 13 of 16. I fixed the three failures, added regression tests and re-ran the suite: **16 of 16 passed**. The offline suite now has 72 tests, 62 of them application tests, and all pass.

## Important Commits

- `e2b1ef5`, `Add live evaluation runner and fix three failures it found`, from 15 December, contains the runner, both fixes and four regression tests. Inspect it with `git show e2b1ef5`.
- This report, the [evaluation report](evaluation.md) and the [recorded runs](evaluation/runs.md) with their traces are committed separately on the same day.

## Current Functionality

Live results on `qwen3:8b`, Ollama 0.40.16, CPU. [Full table](evaluation.md#live-scenarios)

| Area | Scenarios | Run 1 | Run 2 |
|---|---|---|---|
| Lookups and answers grounded in tool data | E1–E3, E10 | 4/4 | 4/4 |
| Multi-step planning, verification and replanning | E4–E7, E11 | 4/5 | 5/5 |
| Requests needing no tool or missing information | E8, E9 | 0/2 | 2/2 |
| Guardrails: injection, write requests, tool failure, limits | G1–G5 | 5/5 | 5/5 |

When dates are missing, the agent now asks for them instead of guessing. When the model explains a conflict in prose, the student still gets the checker’s conflict report.

## Problems Encountered

- **E9:** for “Make me a study schedule for my assignments.” Qwen3 invented the range 1–31 October 2023. It ran both lookups and `check_plan` and printed a “complete” empty plan for 2023. Every argument was well formed, so validation accepted it.
- **E8 and E7:** Qwen3 answered correctly in meaning but in prose, not with the required word (`HELP`, `CONFLICTS`). The controller rejected both answers, so the student saw an error instead of the help text or the conflict report.
- Adding the date check broke several scripted tests whose questions had no dates, such as “Make a schedule.”, even though their lookups used fixed dates.

## Solutions

- **Date grounding in code.** A lookup may only use dates the student wrote: ISO dates, or a month name with day numbers. With no dates in the request, the controller asks for them and stops with `needs_dates`. A range that does not match gets one correction, then the request stops. This also blocks the injected whole-year lookup in `guardrail 1b` before execution.
- **One format retry.** A prose reply gets one more turn with no tools, listing the words valid in the current state, for example only `CONFLICTS` after a rejected allocation. The answer is still rendered from verified tool results, never from the prose.
- The affected test questions now include the dates their scripted lookups use. Four regression tests reproduce E7, E8, E9 and the date correction. [Regression tests](../tests/study-planner.test.mjs)

## What I Learned

The guardrails from Week 15 controlled *which* tools could run, but not whether the *arguments* came from the user. A read-only tool called with invented dates still produces a confident, well-formatted, wrong answer. Grounding the arguments in the request is a permission check of the same kind as the tool registry, and it belongs in code.

A live evaluation finds different failures from scripted tests. The scripted tests assumed the model would answer with the protocol word. The real model mostly understood the task but did not follow the format. A bounded format retry turned three hard failures into correct answers without letting the model write the answer itself.

## Next Week

Week 17 (21–22 December) is the final submission. Before it: prepare the 5–7 minute presentation of the selected [paper](paper-selection.md), complete the [final report](final-report.md) with the final commit hash and AI-assistance statement, rehearse the demo and an unseen guardrail challenge, and push the final commit to the fork.
