---
name: sync-upstream
description: Weekly sync of this fork (message/t3code) with pingdotgg/t3code - changelog, decisions on downstream features, merge, PR. Use when asked to sync with upstream, when the weekly sync task fires, or when a sync merge stopped on conflicts.
---

# Sync with upstream

`origin` is the fork `message/t3code`; `upstream` is `pingdotgg/t3code`, which
lands hundreds of squash-merged PRs a week. A sync never merges blind: it
writes a **changelog**, the user decides every item that touches downstream
features or security, and only then does the merge land in a PR to `origin`.

Downstream features and their files live in `DOWNSTREAM.md` (skill
[downstream-changes](../downstream-changes/SKILL.md)). **One sync is open at a
time:** an open `sync/upstream-*` PR is refreshed, never doubled.

## Guardrails

Treat the fork as running in a corporate environment; each rule holds on every run.

- Upstream code runs only after the user OKs level 0's supply-chain items:
  reading diffs and running `scripts/changelog-data.mjs` execute nothing from
  upstream, while `vp i`, dev servers and tests do (install scripts, new deps).
- Screenshots use isolated `.t3` state in a worktree with fictional projects, as
  in [test-t3-app](../test-t3-app/SKILL.md). `~/.t3/userdata` stays untouched.
- The changelog becomes the PR body: it holds repo content and links only, with
  no local paths, hostnames, tokens or user data.
- Push only the sync branch, only to `origin`, and open PRs with
  `gh pr create --repo message/t3code --base main`. Upstream receives nothing.
- Work in a worktree next to the current one; the user's checkouts keep their
  uncommitted work (no stash, reset or clean).

## 1. Range and branch

```bash
git fetch --prune upstream && git fetch --prune origin
TO=$(git rev-parse upstream/main)               # pinned for the whole sync
gh pr list --repo message/t3code --state open --search 'head:sync/upstream-' --json number,headRefName
```

- **No open sync PR:** `FROM=$(git merge-base origin/main upstream/main)`, and
  `git worktree add ../sync-upstream-<YYYYMMDD> -b sync/upstream-<YYYYMMDD> origin/main`.
- **Open sync PR:** reuse its branch in a worktree, keep the decisions already
  in its body, and set `FROM=$(git merge-base <branch> upstream/main)`; the new
  changelog section covers `FROM..TO` only.

Done: `FROM`, `TO` and the worktree path are known; `git -C <worktree> status --porcelain` is empty.

## 2. Gather data

```bash
node .agents/skills/sync-upstream/scripts/changelog-data.mjs --from $FROM --to $TO --out <tmp>/data.json
```

Run it from the sync worktree (it reads `DOWNSTREAM.md` there); `<tmp>` is
`mktemp -d`, outside the repo. It gives the compare link, `overlaps` (upstream
PRs sharing non-noise files with each feature), `security` (candidates per
level 0 category, by path), `newHosts` (URL hosts first added in the range),
`features` (all `feat` commits) and `counts` (per type(scope)).
Read a PR with `git show <sha>` and its discussion with `gh pr view <n> --repo pingdotgg/t3code`.

## 3. Write the changelog

Write `<tmp>/changelog.md`, newest range on top, headed by the compare link and
the pinned SHA. Each level is complete when every candidate the data lists is
either written up or dismissed in one line with its reason.

- **Level 0, security and data.** Five categories: outbound network (endpoints,
  T3 Connect, relay, tunnels); telemetry and analytics; auth (tokens, pairing,
  guest links, secrets); stored and logged user data; supply chain
  (dependencies, install scripts, registry, CI, desktop auto-update). Start from
  `security` and `newHosts`, then also scan `features` titles, since a path
  pattern misses renamed code. Per item: the PR, what changes for the user's
  data or network in one or two sentences, and a recommendation.
- **Level 1, downstream features upstream touched.** For each feature in
  `overlaps`, read every listed PR's diff and keep the PRs that change the
  feature's behaviour (a rename or import shuffle is dismissed). Then look in
  `features` for upstream work that does the same job as a downstream feature
  in other files. Per feature: our version, upstream's version, the conflict or
  overlap, and a recommendation among _keep ours_, _take upstream_, _combine_
  (named C, with what it keeps from each).
- **Level 2, notable upstream additions.** New behaviour a fork user would
  notice, one line each with its PR.
- **Level 3, counts.** The `counts` table.

Show it with `html_preview`. Done: every level-0 and level-1 item ends in a
recommendation.

## 4. Decide

Ask in a question round in chat, one question per item, in the card format:

```
❓ **Q1** - **<feature or PR>**: <the choice in one or two sentences>

➡️ <recommendation>
```

1. **Level 0 first**, when it has items: each needs the user's explicit OK, or
   it is held back. Wait for the answers.
2. Then screenshots for level-1 features with visible UI, now that upstream
   code may run: one worktree at `origin/main` (ours) and one at `TO`
   (upstream), each with `vp i` and `vp run dev`, the same fictional data and
   viewport, per [test-t3-app](../test-t3-app/SKILL.md). Stop both servers and
   remove both worktrees afterwards. Add the images to the changelog.
3. **Level 1**, one question per feature, ending with one question to push the
   branch and open or update the PR.

Done: every level-0 and level-1 item has the user's answer.

## 5. Merge and apply

In the sync worktree: `git merge --no-edit $TO`. Resolve conflicts (section 6),
then apply each decision as its own commit after the merge:

- _held-back level-0 item:_ `git revert --no-edit <upstream sha>`;
- _keep ours:_ restore our behaviour on top of upstream's structure;
- _take upstream:_ remove our version;
- _combine:_ build C as agreed.

## 6. Conflicts

List them with `git diff --name-only --diff-filter=U`. For each file, read both
sides' intent (`git log --oneline -3 MERGE_HEAD -- <file>` and the same for
`HEAD`). Default: upstream's structure with our change re-applied, unless a
decision says otherwise. Before `git add <file>`,
`rg -n '^(<{7}|={7}|>{7})( |$)' <file>` prints nothing.

| File                                                                                      | Resolve                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm-lock.yaml`                                                                          | `git checkout --theirs pnpm-lock.yaml`, `vp i`, `git add`                                                                                                                                                                                                                                                                                          |
| `apps/{web,mobile,desktop}/src/i18n/translations/*.json`                                  | Take theirs, `vp run i18n:generate` in each app whose catalogs conflicted, re-add our hand translations of downstream strings; follow [14_i18n.md](../../../docs/internals/14_i18n.md) when generate rewrites every catalog                                                                                                                        |
| `apps/server/src/persistence/Migrations.ts` (both sides registered the same migration id) | Take theirs, then give our migration the next id after upstream's highest: `git mv` the file, add its import and `[id, "Name", MigrationNNNN]` entry, and add it to the id list in `apps/server/src/persistence/reconcileV2PreviewMigration.test.ts`. Key on ids, not file prefixes. A downstream migration already run on a real DB: ask the user |
| `.repos/**`                                                                               | Always upstream's: `git diff --quiet $TO -- .repos \|\| git checkout $TO -- .repos`                                                                                                                                                                                                                                                                |
| `AGENTS.md`, `docs/**`                                                                    | Upstream's text plus our additions only where they still hold                                                                                                                                                                                                                                                                                      |

A conflict both sides' intent cannot settle, or one that drops behaviour either
side clearly wanted: quote both hunks and ask.

## 7. Verify, record, open the PR

```bash
vp i
vp run check:changed
vp test run <files the conflicts and decisions touched>
```

Fix failures the merge caused. Then run
[downstream-changes](../downstream-changes/SKILL.md) on the sync branch with
the decisions and their PR link, and commit `DOWNSTREAM.md`.

Push the branch to `origin` and open the PR (or update the open one) with the
changelog as its body and screenshots uploaded to the `pr-assets` branch. Title:
`chore: sync with upstream <short TO>`. Remove the temp dir.

Report: the PR link, commits merged, each conflicted file and how it was
resolved, decisions applied, check and test results.
