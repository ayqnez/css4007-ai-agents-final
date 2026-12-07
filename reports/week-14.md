# Semester Week 14 Progress Report

Prepared on 27 November 2026, ahead of the 30 November–6 December reporting window.

## Completed Work

Added a CLI session that carries a verified study plan into a follow-up. A student can now mark a time slot unavailable and ask for a revision without retyping the goal or dates. The session can also pick up changes to the underlying assignment and availability files. Codex assisted with implementation, tests, the demonstration, the paper search and the report. [Session workflow](../src/planner-session.mjs) · [CLI](../src/session-cli.mjs)

Selected the September 2026 preprint *Replan, Repair, or Edit?* by Xiaofei Yuan and colleagues. It evaluates what happens to an accepted itinerary after a resource becomes unavailable. The selection includes the original release date, authors and a comparison from Table 2 to explain at the defense. [Paper selection](paper-selection.md)

The offline suite passed all 62 tests, including 10 new session and CLI scenarios. These tests use scripted model replies and run the real scheduling tools. The recorded demonstration used the local model. [Week 14 tests](../tests/planner-session.test.mjs) · [Live session trace](week-14-trace.jsonl)

## Important Commits

The starting point was `d357e58`, which integrated the model-selected tools. The Week 14 changes were written on 27 November and committed on 7 December 2026, in semester Week 15, as `Retain and revise verified study plans across a session`. There were no commits during the 30 November–6 December window.

## Current Functionality

The first scheduling request goes through the existing model loop. The planner records the goal, inclusive date range, assignments, available slots and checked sessions. In the same process, `/unavailable MON-1 MON-2` changes the student's availability for this session. On `/revise`, the controller reads both sources again, applies those exclusions and checks the saved assignment/slot pairs against the new records. [Reproduce the demonstration](../README.md#reproduce-the-week-14-demonstration)

For a generated schedule, a complete allocation passes immediately. A partial allocation prompts one attempt to fit more minutes under the earliest-deadline policy. The planner can keep a verified partial schedule when rebuilding offers no improvement. An invalid allocation requires a checked replacement. Each revision stops after a decision or an error. A failed refresh preserves the last accepted version so the student can retry. The initial model request has separate limits of eight model turns and twelve tool calls.

In the 27 November run, local `qwen3:8b` on Ollama 0.40.16 selected `list_assignments`, `get_availability` and `check_plan` in two model turns. The first plan covered all 180 minutes across six sessions. Removing both Monday slots produced two `unknown_slot` conflicts when checking the saved plan. The controller rebuilt it with the four remaining sessions and reported 60 minutes outstanding for `AI-LAB`. The next refresh retained the same four appointments. The final `revision_stop` has empty `added` and `removed` lists. [Recorded decisions and results](week-14-trace.jsonl)

## Problems Encountered

The previous implementation imported each JSON fixture once. A long-lived process could therefore keep offering a slot after the student removed it from the file. A partial plan also needs a second check. It might already use all available time, or new slots might have opened since the last request.

## Solutions

The two readers now open their fixed files on each lookup. Regression tests change the available slots between requests, simulate a failed refresh and retry, and check that an exclusion in one student's session leaves a second session independent. A second revision after cancelling Monday shows how the workflow stops when the four remaining sessions already use all the available time. [Workflow tests](../tests/planner-session.test.mjs)

I also checked the default file readers in an isolated copy of the project. Removing the Monday rows from the actual JSON file reduced the same process's plan to 120 minutes. A malformed file made the next revision fail and preserved the previous version. Restoring the original file brought the schedule back to 180 minutes.

## What I Learned

Counting scheduled minutes answers how much of the lab fits. Checking the slot IDs tells the student which appointments actually moved. In the Monday cancellation scenario, the lab loses an hour and all four Tuesday and Wednesday appointments can stay. The trace records both the change in coverage and the changed sessions.

## Next Week

Exercise the four Week 15 guardrail scenarios using an instruction hidden in an assignment, a repeatedly failing tool, an unauthorized calendar edit and an exhausted execution budget. Record the stopping reason and whether any prohibited action ran. [A-level guardrail requirements](../A.md#mandatory-guardrail-tests)
