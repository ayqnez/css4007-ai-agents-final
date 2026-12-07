# Research Paper Selection — Semester Week 14 (A level)

## Title

*Replan, Repair, or Edit? A Unified Empirical Evaluation of Travel Agents for Itinerary Revision under Resource Disruptions*

## Authors

Xiaofei Yuan, Yan Zhang, Shaobo Qiao, Huangleshuai He, Leyan Ni, Mingchen Ju, Lujia Yang, Sijia Xu, Yifu Tang, and Zhengyi Yang.

## Original Public Release Date

17 September 2026. The arXiv submission history lists this as the date of version 1, within the course's 22 June–22 December 2026 window. [Original submission record](https://arxiv.org/abs/2609.19654v1)

## Paper Link

[Read the full preprint (arXiv:2609.19654v1)](https://arxiv.org/html/2609.19654v1)

## Relevance and Technical Contribution

What should a planning agent do when a booked hotel or flight becomes unavailable? The authors give three systems the same accepted itinerary and disruption. One uses an LLM and the Z3 solver to build a new itinerary, one repairs the affected part of the plan hierarchically, and one uses an LLM to edit the itinerary. A common checker tests each result against the updated constraints. The authors also measure how much of the accepted itinerary survives. [Sections 3 and 4.1](https://arxiv.org/html/2609.19654v1)

The study planner faces a similar decision when a student loses a study slot. Its checker can still credit the sessions that fit and report the minutes outstanding. Comparing the before-and-after schedules also shows whether the student has to move sessions that still fit. This second question matters even when two revisions schedule the same number of minutes. [Project defense scenario](proposal.md)

## Figure, Algorithm, or Experiment to Explain

I would explain the single-disruption experiment in Table 2. Of 500 cases, 375 allowed a valid repair and 125 required the agent to recognize a conflict. Full replanning with Gemini and Z3 succeeded on 485 cases and hierarchical repair on 484. Success here includes both valid repairs and correctly recognized conflicts. [Table 2 and Section 4.2](https://arxiv.org/html/2609.19654v1)

The most revealing comparison uses the 346 cases where **both** systems produced a valid repair. Full replanning preserved 64.70% of the original itinerary slots on average. Hierarchical repair preserved 92.68%. I would illustrate that difference with a cancelled Tuesday study session and ask which Wednesday commitments the student can still keep. The paper's percentages describe travel itineraries. The study planner's own trace can show which sessions changed in the classroom example. [Paired comparison following Table 2](https://arxiv.org/html/2609.19654v1)
