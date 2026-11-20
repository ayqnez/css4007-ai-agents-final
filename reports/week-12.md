# Semester Week 12 Progress Report

Week 12 runs from 16 to 22 November 2026. The work below was completed and verified on 20 November.

## Completed Work

Added nine fictional half-hour slots and connected scheduling to the existing Study Planner CLI. The model selects the operation and date range. A scheduling function assigns available slots in deadline order. A second function checks the proposed assignment and slot IDs before the CLI shows any sessions. [Availability fixture](../data/availability.json) · [Planning functions](../src/planning.mjs)

Added 12 scheduling tests and 3 CLI tests. The full offline run of `npm test` passed all 36 tests, including the 10 instructor starter tests. Codex assisted with implementation, testing and this report.

## Important Commits

- `42c5694` implements the scheduling milestone, its tests and runnable examples. Inspect the local change with `git show 42c5694`. [CLI](../src/study-planner.mjs) · [Core tests](../tests/planning.test.mjs) · [CLI tests](../tests/study-planner.test.mjs)
- Earlier on 20 November, `d60a414` recorded the proposal and `2ce2745` recorded the first live integration. The [Week 10](week-10.md) and [Week 11](week-11.md) reports document those catch-up milestones.

## Current Functionality

Three requests ran through `npm start` with local `qwen3:8b`. All exited successfully. The lab required 180 minutes and was due on 25 November at 18:00 UTC+05:00. [Commands to reproduce](../README.md#study-planner-prototype)

| Request | Observed result |
|---|---|
| Schedule study from 23 through 25 November | Complete. Six sessions covered 180 minutes. The last session ran from 17:30 to 18:00 on the due date. |
| Schedule study from 24 through 25 November | Partial. Four sessions covered 120 minutes. The CLI identified the AI lab and its 60 outstanding minutes. |
| Total the workload due from 23 through 29 November | 270 minutes, covering the lab and the history essay. |

## Problems Encountered

Different slot IDs can refer to overlapping times. Two timestamp strings can also represent the same instant using different UTC offsets. Either case can distort coverage when a schedule is checked by ID or date text alone.

## Solutions

The checker reconstructs times from the source records, compares timestamp instants and credits minutes only to accepted sessions. It returns a structured result with status, sessions, outstanding minutes and conflicts. Tests cover overlap, repeated and unknown IDs, malformed inputs, and the exact deadline boundary.

## What I Learned

A schedule can contain only valid sessions and still leave work unfinished. Moving the start date by one day in the live demo kept every session valid but removed 60 minutes of capacity. Tracking remaining minutes per assignment makes that difference visible.

## Next Week

Expose availability lookup and plan checking as separate model-callable tools. Record which tool the model selected, its validated arguments and its result for the Week 13 demonstration.
