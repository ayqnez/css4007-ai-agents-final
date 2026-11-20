# Project Proposal — Semester Week 10

Planning draft prepared on 20 November 2026, during semester Week 12.

## Project Title

Study Planner — an agent that fits coursework into the time a student actually has.

## Problem Description

A deadline list tells a student when work is due. To decide what to do tonight, they also need to know how much work is left and which hours are free. The agent will build a schedule, revise it when a session is lost, and show exactly which work still needs time.

## Target Users

University students planning a week of coursework around classes and other commitments. The demonstration will use a fictional student and a small local dataset.

## Selected Difficulty

A — Autonomous multi-step agent.

## Expected Functionality

- Accept a goal for a date range, such as finishing two assignments before Friday. Ask for clarification if the request omits information needed to plan.
- Look up outstanding assignments and free time. Present a chronological schedule in 30-minute blocks, with an assignment and duration for each session.
- Replan after a conflict or a change in availability. Report the minutes still needed per assignment when the available time runs out.
- Answer a general usage question directly. The CLI will display the plan without writing to a calendar.

## Proposed Functions

| Function | Purpose and input | Output | Dependencies |
|---|---|---|---|
| `list_assignments({from, through})` | Find open assignments due in the requested interval | IDs, titles, deadlines and estimated minutes remaining | Local assignment dataset |
| `get_availability({from, through})` | Find the student's free half-hour slots in that interval | Non-overlapping slots with IDs, start and end times | Local availability dataset for the same profile |
| `check_plan({sessions})` | Check proposed assignment/slot pairs against the records for the active goal | Accepted sessions, conflicts with reasons, and uncovered minutes per assignment | Retrieved assignments, availability and time-zone-aware timestamp comparisons |
| `run_planner(goal, dependencies)` | Validate the request, ask the model for its next action, and manage the tool loop | Final status, checked schedule, remaining work and execution trace | Model adapter, tool registry, in-memory state and execution limits |

## Proposed Agent Tools

The model will choose among the first three functions. It needs `list_assignments` to learn the workload, `get_availability` to discover usable time, and `check_plan` to find mistakes in a proposed allocation. The application will allow only these tool names, validate arguments before dispatch, and retain a snapshot of the records used for verification. Assignment titles and notes are untrusted data.

## Model Selection

The proposed first integration is local inference with Qwen3 8B through Ollama's chat API, called from the Node.js starter. A live trial in Week 12 will check whether the model runs on the available hardware and can select tools reliably. Scripted model replies will make failure cases repeatable in automated tests. [Model](https://ollama.com/library/qwen3:8b) · [Tool-calling API](https://docs.ollama.com/capabilities/tool-calling)

## Architecture

```text
Student goal -> CLI -> planner and task state -> model selects an action
                          ^                          |
                          |                 validate arguments
                          |                          |
                          +----- observation <--- run read-only tool

Planner proposes final sessions -> independent plan check -> CLI result
```

State will hold the goal, retrieved assignments and slots, candidate sessions, last check result and remaining call budget. If the checker finds a late or overlapping session, the model will receive the conflict and can propose a revision. A follow-up in the same CLI session will retain the previous plan and refresh the availability data. Before displaying a schedule, the application will run the same checker on the exact sessions it will print. A complete plan must cover every required minute before its deadline. A partial plan will show verified sessions and remaining minutes. A model or tool failure before any plan can be checked will produce a failure status.

Initial configurable limits are eight model turns, twelve tool calls and one retry for a transient failure. The trace will record tools, validated arguments, outcomes, changes to the plan and the stopping reason. All tools are read-only and the CLI prints its result locally.

## Example Requests

1. “Both my lab and essay are due this week. When can I work on each?”
2. “I lost my Thursday evening study session. Revise the plan using the remaining slots.”
3. “My lab needs three hours before Friday at noon. If I only have two hours free, how much work can I fit in?”
4. “What information do I need to prepare before using the planner?”

## Evaluation Plan

The defense fixture will contain a lab with 180 minutes of work and six free half-hour slots before its deadline. First run the live model and verify that all six slots cover the lab. The presenter will then remove two slots from the availability fixture and ask the agent to revise its existing plan. The revised result should schedule 120 minutes and report 60 minutes outstanding. Save both traces so the change in tool observations and the resulting decision can be inspected.

Add at least twelve application tests. Eight functional cases will cover a feasible plan, competing deadlines, overlapping sessions, a session after a deadline, replanning after a rejected candidate, insufficient time, an empty assignment list and a request that needs no tool. Four guardrail cases will cover instructions hidden in an assignment note, repeated tool failure, a request for an unauthorized calendar edit and exhaustion of the execution budget. Check the observable consequence in each case, including whether any forbidden operation ran and why the agent stopped.

## Weekly Milestones

| Semester week | Milestone |
|---|---|
| 10 | Course milestone was topic selection and proposal. This draft was prepared in Week 12. |
| 11 | Course milestone was the first live model request. Integration is scheduled as catch-up work in Week 12. |
| 12 | Review the proposal, run one real model request, and build the first fixture and plan-checking tests. |
| 13 | Implement the three tools and demonstrate a model-selected tool call with validated arguments and a recorded result. |
| 14 | Connect the planning loop and demonstrate one revision. Select a technical LLM or agent paper first released on or after 22 June 2026 and submit the paper-selection report. |
| 15 | Enforce execution budgets and tool permissions. Run the four required guardrail scenarios. |
| 16 | Run the full suite and live scenarios, document failures and fixes, and prepare the 5–7 minute paper presentation. |
| 17 | Deliver the CLI demo, checked traces, test results, final report, fork URL and final commit hash. Rehearse an unseen change to the student's availability. |

Codex assisted with the repository review, project scope, example requests and evaluation plan for this draft.
