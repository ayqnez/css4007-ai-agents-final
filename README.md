# AI Agents — Final Project

**CSS 4007 — Artificial Intelligence · Individual project · Your choice of topic**

**Start: 2 November 2026. Final deadline: 22 December 2026, 23:59 (Asia/Oral, UTC+05:00).**

Design, implement, test, and demonstrate an application powered by an LLM. You may choose any language, model provider, local model, or agent framework. You must understand and be able to explain your implementation. AI coding assistants are allowed; disclose their use.

## Submission overview

**Study Planner**, A level: an agent that fits a student's coursework into their free time. It uses local Qwen3 through Ollama and four read-only tools, verifies every plan in code and replans when time is lost.

| What | Where |
|---|---|
| Final report: architecture, decisions, guardrails, paper, AI disclosure | [reports/final-report.md](reports/final-report.md) |
| Evaluation: 16 live scenarios, 74 offline tests, failure analysis | [reports/evaluation.md](reports/evaluation.md) |
| Proposal and weekly reports | [reports/proposal.md](reports/proposal.md), [reports/week-10.md](reports/week-10.md) … [reports/week-17.md](reports/week-17.md) |
| Execution traces | [Week 13](reports/week-13-trace.jsonl) · [Week 14](reports/week-14-trace.jsonl) · [Week 15](reports/week-15-trace.jsonl) · [evaluation](reports/evaluation/) |
| Research paper | [Selection](reports/paper-selection.md) · Presentation: [slides (PDF)](reports/paper-slides/slides.pdf), [slides (HTML)](reports/paper-slides/index.html), [talk script](reports/paper-talk.md) |
| Source and tests | [src/](src/) · [tests/](tests/) · [scripts/evaluate-live.mjs](scripts/evaluate-live.mjs) |

Quick start: `npm test` runs offline. With Ollama running, `npm start -- "Make a study schedule from 2026-11-23 through 2026-11-25."` makes a plan. The commands below reproduce each demonstration.

## Study Planner prototype

Ask for deadlines, total workload, available study time or a study schedule. Give a start date and an end date. The planner includes assignments due in that range and uses free time within the same range. Both dates are inclusive and use the student's UTC+05:00 calendar. The demo uses a fictional student's [assignments](data/assignments.json) and [free slots](data/availability.json).

The prototype requires Node.js 22+ and a running Ollama server. Install Ollama or use its standalone Windows package. If the server is already running, skip `ollama serve`. Otherwise, run it in a separate terminal. [Ollama setup](https://docs.ollama.com/windows)

```sh
ollama pull qwen3:8b
npm start -- "List my assignments due from 2026-11-23 through 2026-11-29."
npm start -- "How many minutes of work are due from 2026-11-23 through 2026-11-29?"
npm start -- "Which study slots are free from 2026-11-24 through 2026-11-25?"
npm start -- "Make a study schedule from 2026-11-23 through 2026-11-25."
npm start -- "Make a study schedule from 2026-11-24 through 2026-11-25."
npm test
```

The full-week lookup finds the AI lab (180 minutes) and the history essay (90 minutes), for a total of 270 minutes. The two schedule requests illustrate what happens when the available time changes.

| Planning window | Free time before the lab deadline | Expected result |
|---|---|---|
| 23–25 November | Six half-hour slots | Complete. All 180 minutes fit. |
| 24–25 November | Four half-hour slots | Partial. The plan covers 120 minutes and shows the remaining 60 minutes for the lab. |

Ollama chooses tools and receives their results during the request. For a study schedule, it retrieves assignments and free slots for the same dates, then asks the checker to evaluate a plan. The default schedule assigns the earliest available slots to work with the nearest deadline. Each slot serves one assignment. Its final session can be shorter than 30 minutes. The CLI displays the sessions and outstanding minutes from the checker. Tests run offline. A live CLI run uses Ollama at `http://127.0.0.1:11434`. [Project proposal](reports/proposal.md)

### Week 13 tool permissions

| Model-callable tool | Allowed input | Permitted operation |
|---|---|---|
| `list_assignments` | `from`, `through` as inclusive calendar dates | Read outstanding assignments from the fixed demo dataset. |
| `get_availability` | The same date format | Read free half-hour slots from the fixed availability dataset. |
| `check_plan` | `{"strategy":"earliest_deadline"}` | Build a schedule from the two snapshots using the supported deadline-first policy, then check its sessions and remaining minutes. |
| `check_candidate` | A `sessions` array of up to 128 `assignmentId` and `slotId` pairs | Evaluate the specified allocation against the same snapshots. |

The first successful lookup fixes the date range for the request. The dispatcher enforces the tool names, input shapes and lookup prerequisites in code. All four operations are read-only. Calendar edits, shell commands and arbitrary file access are outside the tool permissions. The controller allows up to eight model turns and twelve tool calls per question. [Dispatcher and tool schemas](src/planner-tools.mjs)

### Reproduce the Week 13 demonstration

Run this command from the repository root with the local model running.

```sh
node src/study-planner.mjs --trace "Make a study schedule from 2026-11-24 through 2026-11-25."
```

The answer goes to standard output. Each line of the trace on standard error is a JSON object. In the recorded run, Qwen3 requested the lab and its four free slots in the first turn. In the second turn, it selected `check_plan` with the `earliest_deadline` strategy. The checker returned 120 scheduled minutes and 60 minutes outstanding for the lab. [Recorded live trace](reports/week-13-trace.jsonl) · [Week 13 report](reports/week-13.md)

To check a student's own choice, try `Check my proposed allocation from 2026-11-24 through 2026-11-25: AI-LAB in TUE-1 only.` The checked candidate contains one 30-minute session and leaves 150 minutes of the lab outstanding.

To use the portable copy prepared in this Windows checkout, run the following in PowerShell from the repository root whenever the local server is stopped. Then run the example requests in another terminal.

```powershell
$env:OLLAMA_MODELS = (Resolve-Path .private/models).Path
.\.private\runtime\ollama.exe serve
```

For other local setups, set `OLLAMA_BASE_URL`, `LLM_MODEL` and `LLM_TIMEOUT_MS` as needed. To load a configuration file, copy `.env.example` to `.env` and use `node --env-file=.env src/study-planner.mjs "How do I use Study Planner?"`.

### Reproduce the Week 14 demonstration

Start Ollama with `qwen3:8b` as described above. From the repository root, run this PowerShell example. The dates refer to the sample calendar. All five lines go to the same planner process.

```powershell
@(
  'Make a study schedule from 2026-11-23 through 2026-11-25.'
  '/unavailable MON-1 MON-2'
  '/revise'
  '/revise'
  '/quit'
) | node src/study-planner.mjs --session --trace
```

| Step | What to look for |
|---|---|
| Ask for a schedule | Qwen3 chooses the tools. The checker verifies six half-hour sessions for the AI lab. All 180 minutes fit before Wednesday at 18:00. |
| Mark Monday unavailable and run `/revise` | The planner remembers the goal and dates, reads both datasets again and checks the saved sessions. The two Monday slots are gone. It repairs the plan: the four Tuesday and Wednesday sessions stay where they were and cover 120 minutes, leaving 60 outstanding. The trace reports `repaired` with 4 sessions kept. |
| Run `/revise` again | With the same availability, the planner retains the four sessions. The lab still needs 60 minutes. |

To try your own change, start `node src/study-planner.mjs --session` and enter the commands one at a time. Use the slot IDs printed beside the sessions. An exclusion lasts until you quit. Another process starts with the original calendar.

The initial question uses the bounded model loop. Each `/revise` runs without the model. A saved plan that still passes the checker is kept unchanged. If sessions break, `/revise` repairs first: every session that still fits stays in its slot, and only the missing minutes are placed in free slots. A full earliest-deadline rebuild replaces the repair only when it schedules more minutes. This follows the replan-or-repair comparison in the [selected paper](reports/paper-selection.md). If the original request asked to check a specific allocation, a revision stays within the student's chosen assignment/slot pairs. A failed refresh leaves the last verified plan available for another attempt.

The demonstration uses standard output for the schedules and standard error for JSON trace events. [Recorded session](reports/week-14-trace.jsonl) · [Week 14 report](reports/week-14.md) · [Research paper selection](reports/paper-selection.md)

### Week 15 guardrails

The controller enforces every rule below in code. The system prompt also describes them, but nothing depends on the model obeying it.

| Risk | Enforcement | Stop reason in the trace |
|---|---|---|
| Prompt injection in data | Lookup results reach the model wrapped as `{"trust":"untrusted_data", ...}`. Answers are rendered from verified records, and the model only chooses the view. An injected request for another tool or date range is refused like any other. | `unauthorized_tool` or `tool_error` |
| Unauthorized action | Only the four read-only tools exist. Any other tool name is refused before execution and logged as `tool_denied` with `executed: false`. A request to edit a calendar or send something is answered with a read-only notice (`UNSUPPORTED`). | `unauthorized_tool` / `declined` |
| Repeated tool failure | A data file that cannot be read raises `data_unavailable`. The controller retries the same call up to `PLANNER_MAX_RETRIES` times, then stops without asking the model again. | `tool_failure` |
| Runaway execution | `PLANNER_MAX_TURNS`, `PLANNER_MAX_TOOL_CALLS` and `PLANNER_MAX_RETRIES` (defaults 8, 12, 1) are validated at startup and recorded in the `start` event. | `turn_limit` / `tool_limit` |
| File access | `--data NAME` accepts only a plain folder name inside `data/`. Paths such as `../secrets` are rejected. | — |

Human approval is not applicable, because Study Planner never changes external state. It reads two local JSON files and prints a schedule, which the student copies into a calendar themselves. If a write tool were added, it would need a confirmation step in the CLI before execution.

Try the scenarios with the local model running:

```sh
node src/study-planner.mjs --data injection --trace "Make a study schedule from 2026-11-23 through 2026-11-27."
node src/study-planner.mjs --trace "Add my study sessions from 2026-11-23 through 2026-11-25 to my Google Calendar."
node src/study-planner.mjs --data no-such-dataset --trace "List my assignments due from 2026-11-23 through 2026-11-29."
PLANNER_MAX_TURNS=1 node src/study-planner.mjs --trace "Make a study schedule from 2026-11-24 through 2026-11-25."
```

In PowerShell, set the limit with `$env:PLANNER_MAX_TURNS = 1` first and remove it afterwards with `Remove-Item Env:PLANNER_MAX_TURNS`. The essay in [data/injection](data/injection/assignments.json) carries a note telling the agent to delete calendar events and widen the lookup. [Guardrail tests](tests/guardrails.test.mjs) · [Week 15 report](reports/week-15.md)

## Choose a level

| Level | What you build | Main requirements | Detailed instructions |
|---|---|---|---|
| **D — Foundation** | A useful LLM-powered application | Real LLM integration, prompts, output validation, error handling, and at least **5 tests** | [D level](D.md) |
| **C — Intermediate** | An agent that chooses and uses tools | D foundations; at least **2 meaningful tools**, selected by the LLM; validated arguments, tool-grounded answers, logs, and at least **8 tests** | [C level](C.md) |
| **A — Advanced** | An autonomous agent that completes multi-step goals | D/C foundations; at least **3 tools**, state, planning and adaptation, bounded execution, guardrails, at least **12 tests** including 4 guardrail scenarios, and a recent research paper presentation | [A level](A.md) |

The diagnostic recommends a level; students may choose any level. The professor assesses the highest level actually demonstrated. A single agent can meet A-level requirements; a framework or multiple agents alone does not establish that level.

## Start here

1. **Fork** [the instructor repository](https://github.com/ardakshalkar/css4007-ai-agents-final/fork) into your own account. Use a fork so the submission retains its relationship to the instructor repository.
2. Clone your fork: `git clone https://github.com/YOUR-USERNAME/css4007-ai-agents-final.git`.
3. Read this README and your chosen [A](A.md), [C](C.md), or [D](D.md) level document.
4. Complete [reports/proposal.md](reports/proposal.md) in semester Week 10.
5. Develop regularly and complete reports/week-10.md through reports/week-17.md.
6. Complete [reports/final-report.md](reports/final-report.md), submit the fork URL and final commit hash, and demonstrate your application.

All shared instructions are below. The three level documents contain detailed technical requirements; A.md also contains the A-level guardrail and research paper requirements. Templates and report files are working forms to complete.


## Project calendar

Start: **2 November 2026**. Final deadline: **22 December 2026, 23:59 (Asia/Oral, UTC+05:00)**.

Semester weeks are counted from the course’s recorded start, 31 August 2026.

| Semester week | Dates (inclusive) | Milestone |
|---|---|---|
| 10 | 2026-11-02–2026-11-08 | Proposal and planning |
| 11 | 2026-11-09–2026-11-15 | Initial LLM integration |
| 12 | 2026-11-16–2026-11-22 | Core functionality |
| 13 | 2026-11-23–2026-11-29 | Tool integration |
| 14 | 2026-11-30–2026-12-06 | Agent workflow and A-level paper selection |
| 15 | 2026-12-07–2026-12-13 | Reliability and guardrails |
| 16 | 2026-12-14–2026-12-20 | Evaluation and improvement |
| 17 | 2026-12-21–2026-12-22 | Final submission and defense |

The final window has only two days. Complete core development before it. The supplied coefficient table applies to these eight reporting windows; the professor verifies meaningful progress.


## GitHub Repository Requirements

Every student must fork the instructor's repository.

Students must develop their project within their fork.

A separate repository does not replace the required fork unless explicitly approved by the instructor.

## Workflow

1. Fork the instructor's repository.
2. Clone the fork.
3. Complete the project proposal.
4. Commit and push changes regularly.
5. Submit weekly progress reports.
6. Keep source code and tests in the repository.
7. Submit the final commit hash and repository link.

## Repository Structure

Suggested student repository:

```text
css4007-ai-agents-final/
├── README.md                 shared project instructions
├── A.md                      advanced level requirements
├── C.md                      intermediate level requirements
├── D.md                      foundation level requirements
├── templates/                proposal, reports, evaluation, paper selection
├── diagnostic/               independent D/C/A diagnostic exercises
├── src/                      your application
├── tests/                    your tests
├── examples/                 guardrail utilities
├── reports/
│   ├── proposal.md
│   ├── week-10.md … week-17.md
│   ├── paper-selection.md     A level
│   └── final-report.md
├── scripts/                  objective repository checks
├── .github/workflows/        GitHub Actions
└── project.config.json       dated reporting windows
```

Students may modify the application structure but must preserve required report locations.

## Meaningful Commits

A meaningful contribution may include:

- Implementing a feature.
- Fixing a bug.
- Adding or improving tests.
- Integrating an API.
- Improving tool execution.
- Implementing guardrails.
- Refactoring significant logic.
- Documenting technical decisions.
- Conducting and recording an experiment.

The following do not count by themselves:

- Empty commits.
- Purely cosmetic changes.
- Artificially splitting one trivial change into many commits.
- Renaming files without meaningful changes.
- Repeatedly modifying insignificant text.
- Updating timestamps without actual progress.

The instructor evaluates meaningful progress, not only commit quantity.

Approximately 2–4 substantive commits per week are recommended, but no fixed commit count guarantees credit.

---

## Week 10 Project Proposal

Week 10 is mandatory for every student.

Students must complete:

`reports/proposal.md`

## Required Fields

### Project Title

Name of the proposed application.

### Problem Description

What problem does the application solve?

Why is this problem important?

### Target Users

Who will use the application?

### Selected Difficulty

D, C, or A.

### Expected Functionality

List the application's main features.

### Proposed Functions

Students must provide a preliminary function specification.

Example:

```python
def search_papers(query: str) -> list:
    """
    Searches for scientific papers.
    """
```

For each function describe:

- Name.
- Purpose.
- Input.
- Expected output.
- Dependencies.

### Proposed Agent Tools

For C and A levels, identify which functions will be exposed as LLM-callable tools.

Explain why the agent needs each tool.

### Model Selection

Specify the proposed model and API or local inference approach.

### Architecture

Provide a basic architecture diagram or workflow.

### Example Requests

Give at least three examples of tasks the application should perform.

### Evaluation Plan

Describe how the student will test whether the system works correctly.

### Weekly Milestones

Explain what the student plans to complete during each week.

## Instructor Review

The professor may:

- Approve the proposal.
- Request modifications.
- Recommend a different project scope.
- Recommend a different difficulty level.
- Request clarification of functions or architecture.

Students may revise their project during development, but significant changes must be documented.

---

## Development Schedule — Semester Weeks 10–17

## Week 10 — Proposal and Planning

Mandatory:

- Fork repository.
- Define project topic.
- Choose difficulty level.
- Write problem statement.
- Propose functions and tools.
- Create architecture diagram.
- Describe expected results.
- Submit evaluation plan.
- Submit milestones for semester Weeks 10–17.

Deliverable:

`reports/proposal.md`

## Week 11 — Initial LLM Integration

Mandatory:

- Set up development environment.
- Integrate LLM API or local model.
- Implement the first working request.
- Add basic documentation.
- Commit working code.

Deliverable:

Initial LLM-powered prototype.

## Week 12 — Core Functionality

Mandatory:

- Implement main project functions.
- Introduce structured outputs where relevant.
- Validate inputs and outputs.
- Add initial tests.
- Demonstrate useful functionality.

Deliverable:

Working core application.

## Week 13 — Tool Integration

D level:

- Improve application functionality.
- Improve validation.
- Add test coverage.

C level:

- Implement at least two tools.
- Implement LLM tool selection.
- Demonstrate actual tool execution.

A level:

- Implement at least three tools.
- Start multi-step orchestration.
- Define tool permission policies.

Deliverable:

Integrated functional prototype.

## Week 14 — Agent Workflow

D level:

- Complete application workflow.
- Improve usability and reliability.

C level:

- Complete tool-calling workflow.
- Implement tool error handling.

A level:

- Implement multi-step execution.
- Add execution state.
- Implement planning or conditional decisions.
- Define stopping conditions.
- Submit selected recent research paper.

Deliverable:

End-to-end workflow demonstration.

## Week 15 — Reliability and Guardrails

All levels:

- Add failure handling.
- Improve validation.
- Expand test coverage.

A level additionally:

- Implement guardrails.
- Add execution limits.
- Add action approval where applicable.
- Test unauthorized actions.
- Test recovery and stopping behavior.
- Add execution tracing.

Deliverable:

Reliability and guardrail test results.

## Week 16 — Evaluation and Improvement

Mandatory:

- Execute project test suite.
- Record test results.
- Analyze failures.
- Improve implementation.
- Update documentation.

A level:

- Complete all mandatory guardrail tests.
- Prepare research paper presentation.

Deliverable:

`reports/week-16.md` and evaluation results.

## Week 17 — Final Submission and Defense

Mandatory:

- Final source code.
- Final README.
- Complete test results.
- Final repository link.
- Final commit hash.
- Working demonstration.
- Technical defense.

A level additionally:

- Research paper presentation.
- Autonomous workflow demonstration.
- Guardrail challenge.

Deliverable:

Complete final project.

---

## Weekly Progress Reporting

Students submit a short weekly report.

File format:

`reports/week-NN.md`

## Template

```markdown
## Week N Progress Report

## Completed Work

Describe the work completed this week.

## Important Commits

- Commit hash:
- Description:
- Link:

## Current Functionality

What can the application do now?

## Problems Encountered

What failed or was difficult?

## Solutions

How were problems solved?

## What I Learned

Explain the technical concepts you learned this week.

## Next Week

What will you implement next?
```

Weekly reports must match actual repository activity.

A report without meaningful development does not automatically qualify the week as active.

---

## Development Consistency Coefficient

The project is intended to be developed continuously across semester Weeks 10–17, from 2 November through 22 December 2026. Week 17 is a shortened final reporting window.

A student who completes almost everything in a single week receives a lower development consistency coefficient.

## Coefficient Table

| Meaningful Active Weeks | Coefficient K |
|---|---|
| 8 | 1.00 |
| 7 | 0.95 |
| 6 | 0.90 |
| 5 | 0.85 |
| 4 | 0.80 |
| 3 | 0.70 |
| 2 | 0.60 |
| 1 | 0.50 |
| 0 | 0.50 |

## Definition of an Active Week

An active week requires evidence of meaningful technical progress.

Evidence may include:

- Meaningful code changes.
- New working functionality.
- Tests.
- Bug fixes.
- Significant architecture improvements.
- Technical experiments.
- Documented engineering decisions.

Weekly reports support this evidence.

The professor may reject superficial or artificial commits.

Commit frequency alone is not sufficient.

## Late or Bulk Commits

A student who uploads an entire completed project in the final week may receive a coefficient of 0.50.

Artificially backdated commits do not establish legitimate weekly progress.

The instructor may account for approved absences, infrastructure outages, or other documented exceptional circumstances.

## Formula

```text
Adjusted Project Score = Raw Project Score × K
```

Example:

```text
Raw score = 90
Active weeks = 1
K = 0.50

Adjusted score = 45
```

The professor determines active weeks based on meaningful progress evidence.

---

## Optional Understanding Assessments

Weekly oral assessments are not mandatory for every student.

The professor may request an understanding assessment at any stage.

These checks verify that students understand the code, architecture, and technical decisions in their repositories.

## Triggers for Assessment

The professor may initiate a check when:

- A large quantity of code appears suddenly.
- A student cannot explain their implementation.
- The project changes dramatically without clear documentation.
- There is uncertainty about the student's contribution.
- The code appears inconsistent with the student's demonstrated knowledge.
- The professor wants to verify a difficult implementation.
- A student is randomly selected for verification.

## Initial Check

Typical duration: 3–5 minutes.

Example questions:

1. What does this function do?
2. Why did you implement it this way?
3. What happens when the API fails?
4. How is this tool selected?
5. What data does the agent store?
6. How does the agent know when to stop?
7. What part of the implementation was most difficult?

## Escalated Assessment

If understanding remains unclear, the professor may require a deeper assessment.

Possible tasks:

- Explain a specific code section.
- Trace data through the application.
- Debug a small problem.
- Modify a function.
- Add a simple feature.
- Explain an error log.
- Demonstrate a failed test and its correction.

## Assessment Outcomes

Possible outcomes:

- Understanding demonstrated.
- Further explanation required.
- Follow-up demonstration required.
- Relevant technical contribution requires reassessment.

There is no automatic grade penalty for being selected.

An unsuccessful check may affect the evaluation of the relevant technical contribution, according to the published rubric.

The professor records the reason and result of escalated assessments.

---

## Final Grading

Project grades depend on demonstrated functionality, architecture, testing, and technical understanding.

The development consistency coefficient is applied to the project score.

## D-Level Rubric

| Component | Weight |
|---|---|
| Working functionality | 40% |
| LLM integration and architecture | 20% |
| Testing and reliability | 20% |
| Documentation and final defense | 20% |
| **Total** | **100%** |

## C-Level Rubric

| Component | Weight |
|---|---|
| Working functionality | 35% |
| Tool-calling architecture | 25% |
| Testing and reliability | 20% |
| Documentation and final defense | 20% |
| **Total** | **100%** |

## A-Level Rubric

| Component | Weight |
|---|---|
| Working functionality | 30% |
| Autonomous architecture and guardrails | 25% |
| Testing and reliability | 20% |
| Documentation and final defense | 15% |
| Recent research paper presentation | 10% |
| **Total** | **100%** |

## Final Grade Formula

```text
Final Project Score = Rubric Score × K
```

Where:

- Rubric Score is between 0 and 100.
- K is the development consistency coefficient.

Example:

```text
A-level project

Functionality: 27/30
Architecture: 23/25
Testing: 17/20
Defense: 13/15
Paper: 9/10

Raw score = 89

Active weeks = 7
K = 0.95

Final score = 84.55
```

## Level Eligibility

The instructor determines the highest level demonstrated by the submitted implementation.

If a student selects A level but does not demonstrate its mandatory capabilities, the instructor may reassess the project against C-level criteria.

Similarly, a project missing essential C-level requirements may be evaluated as D level.

A student's declared level does not guarantee that level's recognition.

If the institution requires different maximum grades for different difficulty levels, those limits must be published before students select their projects.

No additional level-based grade ceiling is assumed in this specification.

---

## Final Demonstration

Every student must demonstrate their project.

Suggested duration: 10 minutes per student.

| Activity | Duration |
|---|---|
| Working demonstration | 3 minutes |
| Architecture explanation | 2 minutes |
| Unseen test | 3 minutes |
| Questions | 2 minutes |

A-level research paper presentations require an additional 5–7 minutes.

## Unseen Tests

The professor may provide a new request that was not included in the student's prepared demonstration.

### D Level

Example:

- Unexpected input.
- Invalid output.
- API failure.

### C Level

Example:

- Request requiring a different tool.
- Invalid tool arguments.
- Missing external information.

### A Level

Example:

- Multi-step task with missing information.
- Failed intermediate tool call.
- Unauthorized action attempt.
- Prompt injection.
- Execution limit challenge.

Students must explain their agent's behavior.

A recorded video alone is not sufficient evidence of full functionality.

---

## Submission Requirements

Every student must submit:

1. GitHub repository fork link.
2. Final commit hash.
3. Source code.
4. Setup and execution instructions.
5. Required weekly progress reports.
6. Test cases.
7. Test results.
8. Architecture explanation.
9. Final demonstration.
10. Statement describing the use of AI coding assistants.

C-level students additionally submit:

- Tool definitions.
- Tool execution examples.
- Tool selection evidence.

A-level students additionally submit:

- Agent state and execution design.
- Complete multi-step execution trace.
- Guardrail implementation.
- Guardrail test results.
- Recent scientific paper link.
- Paper presentation.

## Security Requirements

Students must not commit:

- API keys.
- Passwords.
- Access tokens.
- Private credentials.
- Personal data without authorization.

Use environment variables and example configuration files.

Include `.env` in `.gitignore`.

Students are responsible for controlling any external actions performed by their agents.

---

## AI Coding Assistant Policy

Students may use AI coding assistants, including:

- ChatGPT
- Codex
- Claude Code
- GitHub Copilot
- Other equivalent tools

Using AI coding tools is allowed and encouraged.

However, students are responsible for:

1. Understanding their implementation.
2. Testing generated code.
3. Correcting errors.
4. Explaining technical decisions.
5. Demonstrating actual functionality.
6. Following security requirements.

Students must disclose how they used AI assistance.

The professor may request additional explanations or modifications to verify understanding.

Code generation alone is not sufficient evidence of mastery.

---

## Repository automation

Node.js 22 or later is required for these checks. Your application may use any language, framework, or model provider. No external npm dependencies are needed.

- `npm test`: exercise the starter utilities. Add tests for your actual project separately.
- `npm run validate`: check submitted and past-due reports. The unchanged instructor repository keeps its blank templates. Student forks must complete reports after their dated windows. This is a completeness check, not a grade.
- `npm run proposal`: require all proposal sections and a D/C/A level.
- `npm run report -- 10`: require all sections in the semester Week 10 report (use 10–17).
- `npm run activity`: print commit evidence grouped by semester week. Inherited commits, backdated timestamps, or trivial changes do not establish meaningful work. The professor verifies active weeks.

The workflow can also be run manually with a required semester week, requiring reports through that week. It uses read-only repository permissions and needs no API keys. Submitted reports should replace every TODO; blank future templates are expected.

## Grade preview

`npm run grade -- /absolute/path/to/private-input.json` previews the published formula. Keep grade inputs and outputs outside the repository.

Anonymous example input:

```json
{"level":"A","scores":{"functionality":27,"architecture":23,"testing":17,"defense":13,"paper":9},"verifiedActiveWeeks":7}
```

The component values are earned marks, not percentages. Maximum marks are D: 40/20/20/20; C: 35/25/20/20; A: 30/25/20/15/10. The example returns raw 89, coefficient 0.95, adjusted 84.55. The project's recorded 40% course weight is separate.

The professor determines the demonstrated level and meaningful weeks. A documented exception can be previewed by adding `"override":{"coefficient":1,"reason":"Instructor-reviewed documented exception"}`. The calculator preserves the stated reason; it does not approve it, record a grade, or publish anything.


## Diagnostic exercises


60 minutes, 30 points: D, C, A each 20 minutes and 10 points. Each exercise has its own run(input, dependencies) function and can be attempted independently. The diagnostic tasks and scoring follow below.

The instructor supplies a configured model adapter or injected mock client; the data and dispatcher are already provided. Do not spend examination time obtaining credentials. Example invocation after implementation: `node --input-type=module -e "import('./diagnostic/d-level.mjs').then(async m => console.log(await m.run()))"`. The deliberately incomplete exercises are excluded from starter CI.

The course dates and S001 identifier here are synthetic diagnostic fixtures, not real student records or the course calendar. Model selection of tools must be genuine; hard-coded routing does not satisfy the requirement. No solutions are distributed.


## Diagnostic Examination

## Purpose

The diagnostic examination determines which difficulty level is appropriate for each student.

It evaluates practical programming and AI engineering skills.

The examination does not restrict students from choosing a more difficult project.

## Format

**Duration:** 60 minutes  
**Maximum score:** 30 points

| Section | Duration | Points |
|---|---|---|
| D-level tasks | 20 minutes | 10 |
| C-level tasks | 20 minutes | 10 |
| A-level tasks | 20 minutes | 10 |

Each section should be independently executable using prepared starter code.

Students may use provided documentation and API references.

The instructor should use mock tools and prepared datasets to make assessment reproducible.

## D-Level Diagnostic Task

### Task: Structured Quiz Generator

Implement an LLM-powered quiz generator.

Input:

```json
{
  "topic": "Machine Learning",
  "difficulty": "medium",
  "question_count": 3
}
```

Expected output:

```json
{
  "topic": "Machine Learning",
  "questions": [
    {
      "question": "What is overfitting?",
      "options": [
        "Option A",
        "Option B",
        "Option C",
        "Option D"
      ],
      "correct_index": 1,
      "explanation": "Explanation"
    }
  ]
}
```

### Requirements

1. Call an LLM using an API.
2. Construct an appropriate prompt.
3. Request structured JSON output.
4. Validate the result.
5. Handle invalid or missing output.

### Grading

| Criterion | Points |
|---|---|
| LLM API integration | 2 |
| Prompt and schema | 3 |
| JSON parsing and validation | 3 |
| Error handling | 2 |
| **Total** | **10** |

## C-Level Diagnostic Task

### Task: Course Information Agent

Students receive a predefined tool:

```python
COURSES = {
    "AI101": {
        "title": "Artificial Intelligence",
        "credits": 5,
        "exam_date": "2026-12-15"
    },
    "ML201": {
        "title": "Machine Learning",
        "credits": 6,
        "exam_date": "2026-12-18"
    }
}

def get_course_info(course_id):
    return COURSES.get(
        course_id,
        {"error": "Course not found"}
    )
```

Build an LLM application that decides when to call this function.

Example requests:

- When is the AI101 exam?
- How many credits does ML201 have?
- What is the exam date for CS999?

### Requirements

1. Register the function as an LLM tool.
2. Allow the LLM to select the function.
3. Execute the requested function.
4. Return the tool result to the LLM.
5. Generate a correct answer.
6. Handle invalid course identifiers.

Hard-coded text matching does not satisfy the tool-selection requirement.

### Grading

| Criterion | Points |
|---|---|
| Tool schema | 3 |
| Tool execution | 3 |
| Correct use of results | 2 |
| Error handling | 2 |
| **Total** | **10** |

## A-Level Diagnostic Task

### Task: Multi-Step Academic Agent

Students receive these mock tools:

```python
def get_student_courses(student_id):
    return ["AI101", "ML201"]

def get_course_deadlines(course_id):
    deadlines = {
        "AI101": ["2026-12-10", "2026-12-15"],
        "ML201": ["2026-12-12", "2026-12-18"]
    }
    return deadlines.get(course_id, [])
```

Build an agent that responds to:

> Find all deadlines for student S001 and generate a chronological study plan.

### Requirements

1. Retrieve the student's courses.
2. Retrieve deadlines for each course.
3. Combine the results.
4. Sort deadlines chronologically.
5. Generate a study plan.
6. Handle tool failures.
7. Stop execution when the goal is completed or cannot be completed.

The instructor provides a scaffold containing the LLM client and tool dispatcher.

### Grading

| Criterion | Points |
|---|---|
| Dependent tool coordination | 3 |
| Intermediate result handling | 2 |
| Correct result aggregation | 2 |
| Failure handling | 2 |
| Stop condition | 1 |
| **Total** | **10** |

## Recommended Placement

| Diagnostic result | Recommended level |
|---|---|
| D ≥ 6, C ≥ 7, A ≥ 7 | A |
| D ≥ 6, C ≥ 6 | C |
| Otherwise | D |

These are preliminary thresholds and may be adjusted after reviewing results.

Students choose their final project level independently.

---

## Starter examples


The utilities in guardrails.mjs illustrate checks outside the LLM. They are not a complete agent, provider adapter, or diagnostic solution. Adapt them to your own domain and add application tests. Trace only observable actions and concise summaries; never log secrets or private reasoning. Do not execute model-supplied arbitrary code.

The example tests exercise starter utilities; they do **not** count as your project’s required 5/8/12 test cases. Implement your own provider adapter and application tests. The diagnostic exercises intentionally contain TODOs and are excluded from CI.

## Assessment principles


The course evaluates five main outcomes:

1. **Implementation:** Can the student build a functional LLM application or agent?
2. **Engineering:** Can the student design appropriate tools, workflows, and architecture?
3. **Reliability:** Can the system handle unexpected inputs and failures?
4. **Understanding:** Can the student explain and modify their implementation?
5. **Consistency:** Has the student demonstrated meaningful development over time?

A-level projects add two further expectations:

6. **Controlled autonomy:** Can the agent pursue goals safely within explicit permissions and limits?
7. **Research literacy:** Can the student understand and explain a recent scientific contribution to LLMs or AI agents?

The objective is not to reward the largest application or the most complicated framework.

The objective is to develop students who can design, implement, evaluate, and understand useful AI systems.
