---
name: test-t3-app
description: Test T3 Code's web and desktop UI through its built-in Browser panel against isolated development state. Use for browser verification, browser pairing recovery, and test fixtures. Use test-t3-mobile for native mobile verification.
---

# Test T3 web and desktop

Use T3's built-in Browser panel for verification. Follow the recovery steps
below before declaring it unavailable. Do not install or switch to another
automation system. For native mobile testing, use
[test-t3-mobile](../test-t3-mobile/SKILL.md).

## Start the app

Reuse this task's healthy dev server. Otherwise run `vp run dev` from the
repository root and retain its terminal session. Use the worktree's ignored
`.t3` state and read the actual ports and pairing URL from the dev-runner output.
Never run against `~/.t3/userdata` or set `VITE_HTTP_URL` or `VITE_WS_URL`.

For a fresh Replay-only instance, run `vp run dev --no-seed --auto-bootstrap-project-from-cwd`.
Choose **Start** on the welcome screen to use the bootstrapped project without importing local agent history.
If the test needs the repository root's `t3.json`, check the bootstrapped project's path. The dev runner can bootstrap `apps/server`. Add the repository root with `node apps/server/src/bin.ts project add --base-dir <dev-base-dir> <repository-root>` and run the test in that project.
For action tests, open **Thread details → Actions** and select the required action under **From t3.json** to import it into the isolated project first.

Stop the `vp run dev` process you started in this worktree before starting
`vp run dev:desktop`. Both start Vite for the same project, so the second runner
fails even on a different port.

When a native IPC check needs the Electron renderer, start `vp run dev:desktop`
with `T3CODE_DESKTOP_REMOTE_DEBUGGING_PORT` set to a free port, then attach as
in [the desktop smoke check](../../../scripts/smoke-desktop-app.ts). Use hash
routes such as `/#/settings/general` in Electron and path routes such as
`/settings/general` in the web client.

Test with meaningful project and thread data. For project-picker tests, create
fixture folders in a temporary directory outside the checkout so Git discovery
does not group them under the checkout's repository. Read
[references/sqlite-fixtures.md](references/sqlite-fixtures.md) only when
inspecting or seeding SQLite. Stop the test server before direct fixture writes.

## Drive agent turns for free

Do not spend a paid model to see a turn render. `vp run dev` registers the
`Replay (dev)` provider, which replays recorded turns with simulated streaming
through the real adapter and orchestration. Its models are scenarios:
`showcase` covers thinking, a plan, tool calls, an approval, and markdown.
Press `Ctrl+Alt+Shift+R` for a picker (GNOME takes that key for screen
recording), call `window.t3dev.replay("showcase")`
with `preview_evaluate`, or run
`node apps/server/src/bin.ts thread start --base-dir .t3 --provider devReplay --model showcase <project> "go"`.
The auto-bootstrapped project is rooted at `apps/server`, so pass that as
`<project>`. The CLI prompt renders as plain text: markdown in it, images
included, does not show in the timeline.
To see your own markdown in a reply, write a transcript in the scratchpad (copy
the `agent_message_chunk` shape from `apps/server/scripts/dev-replay/`), add it
to `SCENARIOS` in `apps/server/scripts/dev-replay-agent.ts` by absolute path,
and revert that edit afterwards; each message sent on that model streams it
again.
When the test needs real provider behavior, use that provider's cheapest
model, such as Haiku for Claude or Luna for Codex.

## Use the Browser panel

Call `preview_status`. If no tab can be automated, call `preview_open`, including
when status reports `available: false` or `tabId: null`. Status can report
unavailable simply because no tab exists yet; opening a tab needs no user action.
Stop verification and explain the blocker only if the tools are absent or
`preview_open` reports unavailable or fails.

Navigate to the complete startup pairing URL once with
`preview_navigate`, then use `preview_snapshot` and T3's interaction tools.
If the blank tab disappears before navigation, call `preview_open` with the
`environment-port` target and pass the pairing URL's path, query, and fragment
as its `path` so opening and navigation happen together.
If the token was consumed or expired, run `node apps/server/src/bin.ts pair`
for a fresh one. Keep using the same tab.

## Verify and retain

After changing a composer editor extension, reload the tab before exercising
the flow. A hot update can leave the recording button active while the caret
decoration is missing until a full reload.

A hidden preview tab can screenshot a blank or stale region right after typing
or a hot update. Before judging the image, force a repaint with
`preview_evaluate` (set `document.body.style.opacity` to `0.99`, wait two
animation frames, reset it) and take the snapshot again. Saved PNGs are at
device resolution (2x the reported size here), so scale crop coordinates.

To put timeline text behind the composer (glass, overlap), the showcase turn is
too short for a desktop viewport: `preview_resize` to about 1100×540, then
dispatch a `wheel` event on `.messages-timeline-scroll` and set its `scrollTop`.
A sent thread shows the context strip under the composer only with the
`persistComposerContextStrip` client setting on.

Check composer changes below 640px wide too: unfocused, the composer collapses
there into `CollapsedComposerPromptPreview`, which draws the draft's chips itself.

Exercise the affected flow and capture the state that proves it works. Actually
look at the rendered result and think as a user using the feature—check layout,
visual hierarchy, alignment, and end-to-end flow—and iterate on anything that
feels awkward or unfinished until you are satisfied before handing back. Keep
the server, state, and panel available while the user inspects or iterates.
An assistant turn ending is not teardown. Stop only processes you started,
using retained terminal sessions or captured PIDs.

When sharing is requested, start with `vp run dev --share` and give the user
a fresh complete pairing URL that you have not consumed. Keep other credentials
out of screenshots, commits, and replies.
