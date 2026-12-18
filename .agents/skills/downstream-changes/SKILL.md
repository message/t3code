---
name: downstream-changes
description: Build or update DOWNSTREAM.md, the list of features this fork carries on top of upstream. Use when DOWNSTREAM.md is missing or behind origin/main, after fork PRs merge, or when sync-upstream hands over its decisions.
---

# Downstream changes

`DOWNSTREAM.md` in the repo root lists every **downstream feature**: a change this
fork (`origin`) carries that upstream (`upstream`) does not. `sync-upstream`
reads its file lists to find which upstream PRs touch our work, so a stale or
wrong file list hides conflicts from the next sync.

**Downstream is decided by the git graph alone:** a non-merge commit in
`upstream/main..origin/main` (or `upstream/main..HEAD` on a sync branch) is
ours, whoever wrote it. Authors and organizations play no part.

## Entry shape

Each feature is one `## <Name>` section, named for what a user sees:

```markdown
## Question round cards

- **What:** one or two sentences on the behaviour.
- **Status:** ours only | partly upstream | upstream replaced
- **Commits:** `382a723708` (#4), `0c9643fa09` (#21)
- **Files:** `apps/web/src/components/ChatView.tsx`, …
- **Last decision:** none yet | <decision> ([sync PR](url))
```

`## Retired` is the last section; each retired feature is a `### <Name>` under
it with **What**, **Why retired** (who replaced it and how), **Decision** (sync
PR link) and **Commits** (to restore it from). When Retired outgrows the file,
move it to `RETIRED.md` and link it from here.

## Steps

1. Refresh: `git fetch --prune upstream && git fetch --prune origin`. Done: both
   fetches succeed.
2. List downstream commits with their files:
   `git log --no-merges --no-renames --name-only --format='%h %s' upstream/main..<ref>`
   (`<ref>` is `origin/main`, or `HEAD` on a sync branch). Done: every commit is
   either already in a section's **Commits** or on your list of new ones.
3. Place each new commit in the feature it changes, or start a new section when
   it adds a behaviour no section describes. Ask the user when a commit could
   belong to two features. A commit listed in a section that no longer shows in
   the range has reached upstream: set that feature's **Status** to
   `partly upstream`, or retire it when nothing of ours is left.
4. Write **Files** as the union of the feature's commits' files that exist at
   `<ref>`, leaving out `apps/*/src/i18n/translations/*` and `pnpm-lock.yaml`
   (every PR touches them; `sync-upstream` handles them by recipe). A file in two
   features is listed in both.
5. Apply decisions `sync-upstream` handed over: set **Last decision** with the
   sync PR link; "take upstream" moves the section to Retired.
6. Compare each section's **Files** with the union computed in step 4. Check
   for paths missing from the list as well as paths missing from the ref.
   The following command checks the paths already listed:
   ```bash
   grep -oP '^- \*\*Files:\*\*.*' DOWNSTREAM.md | grep -oP '`\K[^`,]+(?=`)' | sort -u |
     while read -r f; do git cat-file -e "<ref>:$f" 2>/dev/null || echo "missing $f"; done
   ```
   Done: every list matches its union, the command prints nothing (files added
   in the current uncommitted change excepted), and every commit from step 2
   appears in at least one live section's **Commits** or in Retired.

Report the sections added, changed and retired. A first build is a draft for the
user to proofread before it is committed.
