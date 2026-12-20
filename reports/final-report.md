# Final Report

**Study Planner**: an autonomous study-planning agent. CSS 4007 final project, A level.

## Fork URL and Final Commit Hash

- **Fork:** https://github.com/ayqnez/css4007-ai-agents-final
- **Final commit:** the head of `main` at submission. Its hash is given in the submission form and in the [Week 17 report](week-17.md). A commit cannot contain its own hash.
- **Last code change:** `e2b1ef5` (15 December 2026). Later commits add reports and documentation only.

## Demonstrated Level and Functionality

**Level A: autonomous multi-step agent.** Given a goal and a date range, the agent:

- looks up a fictional student's assignments and free half-hour slots with model-selected tools;
- builds a schedule that puts the nearest deadline first, or checks an allocation the student supplies;
- reports whether the plan is **complete**, **partial** (with the minutes still needed per assignment) or **invalid** (with the conflicts);
- keeps the verified plan during a CLI session and replans when a slot becomes unavailable (`/unavailable`, `/revise`);
- answers usage questions without tools, asks for dates when none are given, and declines requests to change calendars or files.

Every fact in an answer is rendered by code from tool results. The model chooses actions and the kind of answer; it never writes the numbers or the schedule.

## Setup and Execution

Requires Node.js 22+ and Ollama with `qwen3:8b`. No npm dependencies or API keys.

```sh
ollama pull qwen3:8b
npm test                                   # 74 offline tests, no model needed
npm start -- "Make a study schedule from 2026-11-23 through 2026-11-25."
node src/study-planner.mjs --trace "Make a study schedule from 2026-11-24 through 2026-11-25."
node src/study-planner.mjs --session --trace   # then: a question, /unavailable MON-1 MON-2, /revise, /quit
node scripts/evaluate-live.mjs             # 16 live scenarios with automatic checks
```

Configuration lives in [.env.example](../.env.example): `OLLAMA_BASE_URL`, `LLM_MODEL`, `LLM_TIMEOUT_MS`, `PLANNER_MAX_TURNS`, `PLANNER_MAX_TOOL_CALLS` and `PLANNER_MAX_RETRIES`. `--data NAME` selects a dataset folder inside `data/`. The [README](../README.md#study-planner-prototype) has every demonstration command.

## Architecture and Decisions

```text
Student goal ─► CLI ─► controller (study-planner.mjs)
                         │  state: date range, assignments, slots, plan, budgets
                         ▼
                    Qwen3 via Ollama ── chooses a tool or one answer word
                         │
                         ▼
              permission + argument checks (in code)
              ├─ tool registered and offered in this state?
              ├─ arguments well formed? dates written in the request?
              └─ budget left?
                         │
                         ▼
             read-only tools (planner-tools.mjs, planning.mjs)
             list_assignments · get_availability · check_plan · check_candidate
                         │
                         ▼
     observation (marked untrusted) ─► update state ─► continue / retry / stop
                         │
                         ▼
         answer rendered from verified records + JSON trace with stop reason
```

| File | Role |
|---|---|
| [src/study-planner.mjs](../src/study-planner.mjs) | Agent loop, permissions, date grounding, retries, rendering, CLI |
| [src/planner-tools.mjs](../src/planner-tools.mjs) | Tool schemas and dispatcher with per-request state |
| [src/planning.mjs](../src/planning.mjs) | Data readers, plan builder and independent plan checker |
| [src/planner-session.mjs](../src/planner-session.mjs) | Session memory and deterministic replanning |
| [src/model-client.mjs](../src/model-client.mjs) | Ollama adapter with timeouts and reply validation |
| [src/limits.mjs](../src/limits.mjs) | Configurable execution budgets |

Key decisions:

1. **The model decides, code computes.** Scheduling and checking are deterministic functions, so the minutes and deadlines in an answer are exactly what the checker verified.
2. **Tools are offered by state.** Lookups first; the checkers appear only after both datasets are loaded. A tool not offered in the current state is refused even if the model names it.
3. **Two checkers for two intents.** `check_plan` generates a plan; `check_candidate` checks only the pairs the student gave. In Week 13 a single optional-argument tool let the model check one slot when a full plan was asked for.
4. **Permissions in code, not in the prompt.** Unknown tools, invented dates, paths outside `data/` and exhausted budgets are all stopped by the controller.
5. **Repair-first replanning without the model.** `/revise` rereads the data and rechecks the saved plan deterministically. A valid plan is kept unchanged. If sessions break, it repairs first: every session that still fits stays where it is and only the missing minutes go into free slots. A full rebuild replaces the repair only if it schedules more minutes (added in Week 17, following the paper below).

## Evaluation Results and Limitations

Full details: [evaluation report](evaluation.md).

- **Offline:** 74 tests pass. 64 are application tests, including 6 dedicated guardrail tests; 10 are instructor starter tests.
- **Live on `qwen3:8b`:** 16 scenarios, 11 functional and 5 guardrail. Run 1: 13/16. Run 2, after fixes: **16/16**.
- **Failures found and fixed:** the model invented dates for a request without dates (E9), and twice answered in prose instead of the required word (E7, E8). The fixes are date grounding in code and a single format retry. Each has a regression test.
- **Limitations:** 1–4 minutes per plan on CPU; each live scenario ran once per version; the controller depends on one-word replies; date grounding is a text heuristic that rejects relative dates; Qwen3 never attempted the injected action live, so the refusal path is shown by worst-case offline tests; the dataset is small and fictional, and the time zone is fixed at UTC+05:00.

## Tool Selection Evidence (C/A)

The model selects among four registered tools. Lookups are never hard-coded to a request type.

| Request | Tools the model chose | Trace |
|---|---|---|
| List deadlines (E1) | `list_assignments` | [evaluation run 2](evaluation/run-2-trace.jsonl) |
| Free slots only (E3) | `get_availability` | evaluation run 2 |
| Make a schedule (E4, E5) | both lookups in one turn, then `check_plan` | evaluation run 2; [Week 13 trace](week-13-trace.jsonl) |
| Check “AI-LAB in TUE-1 only” (E6) | both lookups, then `check_candidate` | evaluation run 2 |
| Usage question (E8), write request (G2) | none | evaluation run 2 |

Tool arguments are validated before execution: field names, calendar dates, range order, one date range per request, at most 128 sessions, and `strategy` limited to `earliest_deadline`.

## State, Multi-step Trace, and Guardrails (A)

**State.** Each request holds the goal, the locked date range, both data snapshots, the current plan and its candidate pairs, plus counters for turns, tool calls and retries. A session also keeps the last verified plan and the slots marked unavailable, and counts revisions.

**Complete multi-step trace** (Week 13, live). Goal: schedule 24–25 November. In turn 1 Qwen3 called `list_assignments` and `get_availability`. In turn 2 it called `check_plan`. Result: partial, 120 minutes scheduled and 60 outstanding. Stop reason `finished`. [Trace](week-13-trace.jsonl) · Session replanning with `/revise`: [Week 14 trace](week-14-trace.jsonl) · Guardrail runs: [Week 15 trace](week-15-trace.jsonl)

Every trace records the goal, the configured limits, each tool with its validated arguments and result, retries, corrections, denied actions and the stopping reason. It never records credentials or raw model reasoning.

| Guardrail | Enforcement | Stop reason |
|---|---|---|
| Tool permissions | Only four read-only tools exist; others are refused before execution (`tool_denied`, `executed: false`) | `unauthorized_tool` |
| Human approval | Not applicable: the agent never changes external state. Write requests get a read-only notice. | `declined` |
| Argument validation | Shapes, calendar dates, range order and session count are checked; lookup dates must be written in the request | `tool_error`, `needs_dates` |
| Prompt injection | Lookup results are wrapped as untrusted data; answers are rendered from records; injected actions and ranges hit the same code checks | `unauthorized_tool`, `tool_error` |
| Failure recovery | `data_unavailable` is retried up to `PLANNER_MAX_RETRIES` times; one empty reply, one strategy error, one date mismatch and one format error each get a single correction | `tool_failure`, `model_error`, `invalid_answer` |
| Execution limits | Turn, tool-call and retry budgets, validated and logged | `turn_limit`, `tool_limit` |
| Output verification | A schedule is shown only after the checker returns complete or partial; invalid candidates are shown as conflicts | — |

The four mandatory scenarios (prompt injection, repeated tool failure, unauthorized action, execution limit) are in [tests/guardrails.test.mjs](../tests/guardrails.test.mjs) and in live scenarios G1–G5.

## Research Paper and Presentation (A)

**Paper:** Yuan, Zhang, Qiao, He, Ni, Ju, Yang, Xu, Tang and Yang, *Replan, Repair, or Edit? A Unified Empirical Evaluation of Travel Agents for Itinerary Revision under Resource Disruptions*, arXiv:2609.19654, v1 submitted 17 September 2026. https://arxiv.org/abs/2609.19654v1 · [Selection report](paper-selection.md)

- **Problem:** an accepted travel itinerary becomes infeasible after a flight cancellation, an unavailable hotel or a closed attraction. How should an agent revise it?
- **Prior approaches:** full replanning (LLM with an SMT solver), classical hierarchical plan repair (IPyHOPPER), and LLM-based itinerary editing (iTIMO), each previously evaluated on a different task setup.
- **Contribution:** one benchmark (500 single-disruption and 200 compound cases), a common revision interface and feasibility checker, and a joint evaluation of success, plan stability and cost.
- **Key experiment (Table 2):** LLM–Z3 with Gemini succeeded on 485/500 cases and IPyHOPPER on 484/500. On the 346 cases both repaired, replanning preserved 64.70% of the original itinerary and repair preserved 92.68%. Similar success, very different disruption for the traveller.
- **Limitations stated by the authors:** synthetic disruptions, specific implementations, refusal tested only for required-hotel conflicts, and stability measured only on joint successes.
- **Link to this project:** `/revise` faces the same choice. Since Week 17 it repairs first: sessions that still fit stay put and only the lost minutes move. A rebuild is used only when it schedules more work, so coverage comes first and stability second.

## AI Assistance Disclosure

AI coding assistants were used throughout, as the course allows:

- **Codex** (semester Weeks 10–14): repository review, proposal drafting, the Ollama integration, scheduling functions, tool registry, session replanning, tests, live demonstrations, the paper search and the weekly reports for those weeks.
- **Claude Code** (Weeks 15–17): the guardrails, the live evaluation runner and the fixes it led to, tests, report drafting, checking the paper's details against arXiv, and git housekeeping.

I reviewed the generated code, ran the test suites and live demonstrations myself, and checked the results recorded in the reports. Design choices, such as the read-only scope, the separate plan checker and the deadline-first strategy, were reviewed and accepted by me. I am responsible for the submitted code and can explain it during the defense.
