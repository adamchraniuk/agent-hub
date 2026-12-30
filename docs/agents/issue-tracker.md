# Issue tracker: local files outside the repo

Specs and tickets are markdown files in `../specs/`, seen from the root of the repo or of a worktree beside it. That folder is not in any repo, because this repo is public and the specs are private. Never copy a spec or a ticket into the repo, a GitHub issue or a pull request.

## Conventions

- One feature per directory: `../specs/<feature-slug>/`
- The spec is `../specs/<feature-slug>/spec.md`
- Tickets are one file each at `../specs/<feature-slug>/issues/<NN>-<slug>.md`, numbered from `01`, never a single combined file
- The state is a `Status:` line near the top of the file (see `triage-labels.md`), or `done` when the work is merged into the feature branch
- Blocking: a `Blocked by:` line with numbers. A ticket can start when all of them are `done`
- Comments go to the bottom of the file under `## Comments`

## When a skill says "publish to the issue tracker"

Create the file under `../specs/<feature-slug>/`.

## When a skill says "fetch the relevant ticket"

Read the file at the path or number given.
