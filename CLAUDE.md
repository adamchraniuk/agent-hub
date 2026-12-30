# Rules for this repo

- **One system.** The hub, the agents and the shared packages are parts of one connected system. Build what they all need, such as login, once and share it.
- **Architecture changes update the README.** Every change to the architecture updates the README in the same pull request: a new or removed app, package, module, database, port, setting or protocol, or a new way in which the parts talk to each other. The whole system is described in the root `README.md` with its diagrams, a single app in the README of its folder.
- **Staging before main.** Starts when the first version with the full login is deployed. From then on every change is merged into `staging`, never straight into `main`. A pull request into `staging` is a squash merge (`gh pr merge --squash`), so it is one commit there. `staging` goes into `main` with a merge commit (`gh pr merge --merge`), so both keep the same history. Only the owner orders a deploy, which moves `staging` to `main`. Nobody else, and no agent, does it on their own.
- **Asked to run the project?** Follow [AGENTS.md](AGENTS.md).

## Agent skills

### Issue tracker

Specs and tickets are private files in `../specs/`, outside this public repo. Never put them in the repo or in GitHub issues. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default names, written in the `Status:` line. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` and `docs/adr/` at the root. See `docs/agents/domain.md`.
