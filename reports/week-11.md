# Semester Week 11 Progress Report

Week 11 ran from 9 to 15 November 2026. No project work took place during this window. The initial integration was undertaken on 20 November, in semester Week 12.

## Completed Work

Implemented a Node.js CLI, an Ollama chat adapter and a read-only lookup for a fictional student's assignments. Added setup instructions and tests for the model boundary and CLI. Codex assisted with the implementation, tests and report.

On 20 November, both [README examples](../README.md#study-planner-prototype) ran against `qwen3:8b` on CPU with Ollama 0.40.16 and Node.js 22.17.1. For 23–29 November, the first request returned the AI lab due 25 November at 18:00 (180 minutes) and the history essay due 27 November at 17:00 (90 minutes), both UTC+05:00. The workload request returned **270 minutes**. Both CLI commands exited successfully and the results matched the [fixture](../data/assignments.json).

The separate offline run of `npm test` passed all 21 tests, including 5 model-adapter tests, 6 Study Planner tests and 10 inherited starter tests.

## Important Commits

There were no student commits in Week 11. Local commit `2ce2745` from 20 November contains the working integration, tests, fixture and run instructions. Inspect it with `git show 2ce2745`.

## Current Functionality

For a given date range, the CLI can list assignments or total their remaining work. The model can request one lookup. The CLI validates that request, supplies the matching rows in a second model turn and renders dates and totals from those rows. A usage question can finish in a single model turn.

## Problems Encountered

The Windows checkout initially had Node.js 22.17.1 but no running Ollama service or downloaded model. The application also needs to distinguish a model naming a tool from the tool actually returning records.

## Solutions

Prepared a portable CPU runtime in the checkout's Git-ignored `.private` directory. The application validates the tool name and dates before searching the fixture. Unknown tools, malformed replies and expired requests produce explicit errors. The automated suite uses an injected transport so it can run without a model download.

## What I Learned

The first model reply can contain tool arguments instead of a final answer. Returning the real lookup result to the model lets it choose how to present the answer. Rendering the factual fields directly from the records keeps the deadline and workload figures traceable to their source.

## Next Week

Implement availability lookup and a checker for proposed half-hour sessions. Test a valid schedule, an overlap and a lab with too few free minutes before its deadline.
