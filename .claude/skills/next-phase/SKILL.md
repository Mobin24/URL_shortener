---
name: next-phase
description: Build the next unfinished phase of PLAN.md on its own branch, verify it, and open a pull request.
argument-hint: "[phase number]"
disable-model-invocation: true
---

Build one phase of `PLAN.md`.

Requested phase (blank means the first one with unticked items): $ARGUMENTS

1. Read `PLAN.md` in full. If an earlier phase has unticked items or an unmerged
   pull request, say so and ask before going on.
2. Check any open question that affects this phase. Ask only if the answer
   changes what you build.
3. Update `main` from the remote and create a branch, such as `feat/phase-2-accounts`.
4. Load the skills that the table in `CLAUDE.md` lists for this work. Look up the
   library APIs you will use with Context7.
5. List the files you will add or change, briefly, then build the phase test first.
   Leave later phases alone. Commit in small steps.
6. Run `pnpm lint`, `pnpm typecheck` and `pnpm test`. Then actually perform the
   phase's **Done when** check against the running app.
7. Tick only the items that are finished and checked. If the design changed, update
   the matching section of `PLAN.md`.
8. Push the branch and open a pull request using the template. Wait for CI and fix
   what fails.
9. Report the pull request link, what you ran to confirm it works, and anything
   unfinished. Then stop: the user merges, and the next phase is a new request.
