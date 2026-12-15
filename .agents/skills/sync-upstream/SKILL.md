---
name: sync-upstream
description: Use when this fork (message/t3code) needs the latest pingdotgg/t3code changes, when main or a feature branch is behind upstream, or when a merge from upstream stopped on conflicts.
---

# Sync with upstream

`origin` is the fork `message/t3code`; `upstream` is `pingdotgg/t3code`. Fork
work lives on feature branches that merge `main` in; `main` itself only
carries upstream plus the few fork-only files (such as this skill). Sync by
**merge**, never rebase or force-push: the branches are pushed and shared.

## 1. Remote and clean tree

```bash
git remote get-url upstream 2>/dev/null || git remote add upstream https://github.com/pingdotgg/t3code.git
git fetch --prune upstream && git fetch --prune origin
git status --porcelain   # must be empty; stop and ask if not
```

Never stash, reset or clean someone's uncommitted work to get a clean tree.

## 2. Update main

```bash
git switch main && git merge --ff-only origin/main
git rev-list --left-right --count main...upstream/main   # "<fork-only> <behind>"
git merge --ff-only upstream/main || git merge --no-edit upstream/main
```

`--ff-only` works while `main` has no fork-only commits; otherwise it falls
through to a merge commit. Conflicts: section 4.

## 3. Update a feature branch (only the ones asked for)

```bash
git switch <branch> && git merge --ff-only origin/<branch>
git merge --no-edit main
```

A branch checked out in another worktree (`git worktree list`): run the
merge inside that worktree, not here.

## 4. Resolve conflicts

List them with `git diff --name-only --diff-filter=U`. For each file, read
both sides' intent (`git log --oneline -3 MERGE_HEAD -- <file>` and the same
for `HEAD`) before editing. Default: keep upstream's structure and re-apply
the fork's change on top of it. Before `git add <file>`, check no markers
remain: `rg -n '^(<{7}|={7}|>{7})( |$)' <file>` prints nothing.

Files with a fixed recipe:

| File                                                                                                                                                                                      | Resolve                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm-lock.yaml`                                                                                                                                                                          | `git checkout --theirs pnpm-lock.yaml` (on `main`: upstream's), then `vp i` and `git add` it                                                                                                                                                                                                                                                                                                                                                                                    |
| `apps/{web,mobile,desktop}/src/i18n/translations/*.json`                                                                                                                                  | Take upstream's, then `vp run i18n:generate` in each of those apps whose catalogs conflicted; re-add the fork's hand translations of fork-only strings                                                                                                                                                                                                                                                                                                                          |
| `apps/server/src/persistence/Migrations.ts` (fork and upstream registered the same migration id; the `Migrations/NNN_*.ts` files have different names, so they never conflict themselves) | Take upstream's file (`--theirs` on `main`), then append the fork's migration after upstream's highest id: `git mv` the file to the new number and add its import and `[id, "Name", MigrationNNNN]` entry. Also add it to the id list in `apps/server/src/persistence/reconcileV2PreviewMigration.test.ts`. Key on ids in `Migrations.ts`, not file prefixes: upstream already has duplicate prefixes. A fork migration already run on a real DB needs the user's decision: ask |
| `.repos/**`                                                                                                                                                                               | Always upstream's. A fork edit can auto-merge without a conflict, so after merging into `main` run `git diff --quiet upstream/main -- .repos \|\| git checkout upstream/main -- .repos`                                                                                                                                                                                                                                                                                         |
| `AGENTS.md`, `docs/**`                                                                                                                                                                    | Upstream's text, plus the fork's additions only where they still hold                                                                                                                                                                                                                                                                                                                                                                                                           |

`--theirs` means the branch being merged in (`upstream/main` in section 2,
`main` in section 3).

A conflict you cannot resolve from both sides' intent, or one that drops
behaviour either side clearly wanted: stop, `git merge --abort` only if the
user agrees, and ask with the two hunks quoted.

## 5. Verify, then push

```bash
vp i                                   # if package.json or the lockfile changed
vp run check:changed
vp test run <files the conflicts touched>
```

Fix failures caused by the merge before committing (`git commit --no-edit`
for a conflicted merge). Pushing to `origin` is outward: confirm with the user
unless they already asked for the push, then `git push origin <branch>`.
Never push to `upstream`.

Report: commits brought in per branch, each conflicted file and how it was
resolved, check and test results.
