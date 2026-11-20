# Semester Week 10 Progress Report

Week 10 ran from 2 to 8 November 2026. No project work took place during this window. The planning milestone was completed on 20 November, in semester Week 12.

## Completed Work

On 20 November, the project topic and level were selected and the [Study Planner proposal](proposal.md) was completed. The submission repository is a fork of the instructor's repository. [Student fork](https://github.com/ayqnez/css4007-ai-agents-final)

## Important Commits

There were no student commits in Week 10. The catch-up proposal is in local commit `d60a414`, dated 20 November. Run `git show d60a414 -- reports/proposal.md` to inspect its scope.

## Current Functionality

The proposal defines a CLI that will plan study sessions around assignment deadlines and available time. Its worked example specifies how to check whether a schedule covers all 180 minutes of a lab. The deliverable for this milestone is the design.

## Problems Encountered

The proposal deadline passed before the project began. The design also needed a clear way to distinguish a feasible schedule from one with unfinished work.

## Solutions

The proposal is dated to the catch-up week. It specifies a separate plan checker that will reject conflicting sessions and count uncovered minutes per assignment. The repository's proposal checker accepts all twelve sections.

## What I Learned

The design separates two decisions. The model can propose which assignment to schedule, while ordinary code can check that every session fits a free slot and finishes before the assignment deadline.

## Next Week

The next milestone in sequence is one live model request through the Node.js CLI. The [Week 11 report](week-11.md) records the integration work.
