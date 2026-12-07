# Semester Week 13 Progress Report

The scheduled reporting window is 23–29 November 2026. This tool-integration milestone was prepared early on 20 November.

## Completed Work

Connected four read-only tools to the local Qwen3 model. Each request starts with fresh state. The model can retrieve assignments and free slots in either order, inspect the results, and ask the planner for a checked schedule or have a particular allocation checked. The CLI can record the goal, the tool calls, their outcomes and the stopping reason. Codex assisted with the implementation, tests, demonstration and report. [Tool registry](../src/planner-tools.mjs) · [CLI](../src/study-planner.mjs)

The offline suite passed all 52 tests, including 10 instructor starter tests. Six tests exercise the tool registry and 19 exercise the CLI. Scripted responses cover an unauthorized call, a guessed checker call before the model receives the data, a candidate after a deadline, and stopping after a repeated strategy error. [CLI tests](../tests/study-planner.test.mjs)

## Important Commits

Commit `d357e58` from 27 November, `Integrate read-only planner tools and trace multi-step scheduling`, contains this milestone. Inspect it with `git show d357e58`. The previous implementation commit was `42c5694`.

## Current Functionality

A single availability question can use the free-slot lookup alone. A scheduling request can combine that same lookup with the assignment list and a verified plan. The final schedule shows actual session times, scheduled minutes and the outstanding work for each assignment. [Reproduction instructions](../README.md#reproduce-the-week-13-demonstration)

On 20 November, local `qwen3:8b` running under Ollama 0.40.16 handled the 24–25 November scheduling request in two model turns. In the first turn it selected `list_assignments` and `get_availability`. Those tools returned a 180-minute lab and four half-hour slots. In the second turn the model requested `check_plan` with the `earliest_deadline` strategy. The checker verified 120 scheduled minutes and 60 outstanding minutes. The trace ends with three tool executions and the stopping reason `finished`. [Live execution trace](week-13-trace.jsonl)

In another live run the student explicitly selected `AI-LAB` in `TUE-1` only. After one retry for an empty model response, Qwen3 retrieved both datasets and chose `check_candidate`. It credited 30 minutes and left 150 minutes outstanding. Starting the generated plan one day earlier covered all 180 minutes in six slots.

## Problems Encountered

In the first live trial, one tool accepted an optional list of sessions. Qwen3 supplied a single Wednesday slot when asked to make a schedule for 24–25 November. That session was valid, so the checker accepted 30 minutes even though four available slots could cover 120.

## Solutions

Split the operations into `check_plan` for generating a schedule and `check_candidate` for checking a supplied allocation. The generation tool takes one named strategy, `earliest_deadline`. The first successful lookup fixes the date range, and both operations require the assignment and availability snapshots for that range. Each assignment and slot ID is resolved against those records. [Permission policy](../README.md#week-13-tool-permissions) · [Tool tests](../tests/planner-tools.test.mjs)

The workload example exposed a separate issue. After finding the two assignments, Qwen3 returned an empty message with the availability tool still offered. After a single lookup, the model now chooses a final view or requests another lookup with `CONTINUE`. Re-running the workload request returned 270 minutes from one tool execution.

## What I Learned

A tool schema tells the model what it can ask for. The dispatcher still has to decide whether the requested operation is permitted in the current state. For example, a correctly formed `check_plan` call can use the selected strategy only after both lookup results are available.

## Next Week

Carry state across a follow-up request. Demonstrate that removing a previously available session triggers a revision, record the changed outcome, and complete the Week 14 research paper selection.
