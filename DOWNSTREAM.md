# Downstream changes

What this fork (`message/t3code`) carries on top of upstream (`pingdotgg/t3code`).
A commit is downstream when it is in `origin/main` and not in `upstream/main`.
The `downstream-changes` skill keeps this file current; `sync-upstream` reads it.

Status is one of: `ours only`, `partly upstream` (upstream shipped part of it),
`upstream replaced` (upstream ships its own take; a sync decision is due).

## Question round cards

- **What:** An agent's numbered questions (`❓ **Q1** - **Title**: …`) render as a card with Accept, Edit and Skip per question; older rounds stay answerable, the answers land in the composer, and a progress strip above the composer tracks the latest round.
- **Status:** ours only
- **Commits:** `382a723708` (#4), `0c9643fa09` (#21), `c08cb8f6be` (#28)
- **Files:** `apps/web/src/components/ChatView.tsx`, `apps/web/src/components/chat/ChatComposer.tsx`, `apps/web/src/components/chat/MessagesTimeline.tsx`, `apps/web/src/components/chat/QuestionRoundAnswer.tsx`, `apps/web/src/components/chat/QuestionRoundBody.tsx`, `apps/web/src/components/chat/QuestionRoundParts.tsx`, `apps/web/src/components/chat/TimelineAssistantRows.tsx`, `apps/web/src/components/chat/questionRound.ts`, `apps/web/src/components/chat/questionRound.test.ts`, `apps/web/src/components/chat/questionRoundStore.ts`, `apps/web/src/components/chat/timelineRowContext.ts`, `docs/user/composer.md`, `apps/web/src/index.css`
- **Last decision:** none yet

## Voice input in the composer

- **What:** Hold Space to dictate, the status shows at the caret, Send stops a recording, and a question can be answered by voice.
- **Status:** ours only
- **Commits:** `418a7ef0ff` (#1), `07b50763dd` (#9), `a35a2d4cca` (#10), `011904ed26` (#27)
- **Files:** `apps/server/src/speech/model.ts`, `apps/web/src/components/ChatView.tsx`, `apps/web/src/components/chat/ChatComposer.tsx`, `apps/web/src/components/chat/ComposerSpeechButton.tsx`, `apps/web/src/components/chat/VoiceInputErrorPill.tsx`, `apps/web/src/components/chat/VoiceInputPill.tsx`, `apps/web/src/components/settings/VoiceSettingsPanel.tsx`, `apps/web/src/speech/useDictationShortcut.ts`, `apps/web/src/speech/useDictationShortcut.browser.test.tsx`, `apps/web/src/speech/useEnvironmentSpeechInput.ts`, `apps/web/src/speech/useEnvironmentSpeechInput.browser.test.tsx`, `apps/web/src/speech/useTextFieldSpeech.tsx`, `packages/client-runtime/src/voice-input/controller.ts`, `packages/contracts/src/settings.ts`, `apps/web/src/components/ComposerPromptEditorTiptap.tsx`, `apps/web/src/components/chat/useDictationMarker.ts`, `apps/web/src/speech/voiceInputSession.ts`, `docs/internals/15_testing.md`, `docs/user/voice-input.md`, `packages/client-runtime/src/voice-input/index.ts`
- **Last decision:** none yet

## Theme color roles

- **What:** Themes get their own roles for chat tables, quotes and code, inline code fill and text, file links, the settings nav and its icons; the VS Code theme import maps them.
- **Status:** ours only
- **Commits:** `a0a28ee372` (#5), `10f098ca91` (#14), `c3fc505a6b` (#15), `55c10c1527` (#16)
- **Files:** `apps/web/src/index.css`, `apps/web/src/themePalette.ts`, `apps/web/src/themePalette.test.ts`, `apps/web/src/vscodeThemeImport.ts`, `packages/shared/src/themePalettes.ts`, `apps/web/src/components/settings/ThemeEditorPanel.tsx`, `apps/web/src/components/settings/SettingsSidebarNav.tsx`, `apps/web/src/components/ui/sidebar.tsx`, `apps/web/src/lib/contextChipAccents.ts`, `docs/internals/14_i18n.md`, `AGENTS.md`, `apps/web/src/bareFileNameLookup.ts`, `apps/web/src/components/ChatMarkdown.tsx`, `apps/web/src/components/ContextChip.tsx`, `apps/web/src/components/chat/MarkdownFileLink.tsx`, `docs/internals/15_testing.md`
- **Last decision:** none yet

## Theme editor tools

- **What:** The theme inspector has a Dim, Tint or Off control over inspected elements, and the color picker has an eyedropper (desktop IPC on Electron), a HEX/RGB/HSLA switch and an opacity slider.
- **Status:** ours only
- **Commits:** `e22fa4a28e` (#11), `27c8b62642` (#18), `a5d7381fe9` (#23), `8da655b139` (#24)
- **Files:** `apps/web/src/components/settings/ThemeEditorPanel.tsx`, `apps/web/src/components/settings/ThemeColorPicker.tsx`, `apps/web/src/components/ui/color-picker.tsx`, `apps/web/src/index.css`, `apps/web/src/themePalette.ts`, `apps/desktop/src/ipc/DesktopIpcHandlers.ts`, `apps/desktop/src/ipc/channels.ts`, `apps/desktop/src/ipc/methods/window.ts`, `apps/desktop/src/preload.ts`, `packages/contracts/src/ipc.ts`, `.agents/skills/test-t3-app/SKILL.md`
- **Last decision:** none yet

## Fixed environment artwork on custom themes

- **What:** A custom theme shows a fixed environment artwork instead of a changing one.
- **Status:** ours only
- **Commits:** `d0e05e22fa` (#17)
- **Files:** `apps/web/src/components/settings/AppearanceSettingsPanel.tsx`, `apps/web/src/hooks/useSettings.ts`
- **Last decision:** none yet

## Bare file names as links

- **What:** File names written bare in chat (`AGENTS.md`) link to the file when the workspace has it, and the chip shows the real path.
- **Status:** ours only
- **Commits:** `039f2c427a` (#12), `c3fc505a6b` (#15)
- **Files:** `apps/web/src/bareFileNameLookup.ts`, `apps/web/src/components/ChatMarkdown.tsx`, `apps/web/src/components/ContextChip.tsx`, `apps/web/src/components/chat/MarkdownFileLink.tsx`, `packages/shared/src/markdownLinks.ts`, `packages/shared/src/markdownLinks.test.ts`, `apps/web/src/components/settings/ThemeEditorPanel.tsx`, `apps/web/src/lib/contextChipAccents.ts`, `apps/web/src/themePalette.test.ts`, `apps/web/src/themePalette.ts`, `apps/web/src/vscodeThemeImport.ts`, `docs/internals/14_i18n.md`, `docs/internals/15_testing.md`, `packages/shared/src/themePalettes.ts`
- **Last decision:** none yet

## Sidebar section headers

- **What:** Sidebar sections have inline rule headers with theme roles, and the Working header shimmers (on a grey label) while it holds threads.
- **Status:** ours only
- **Commits:** `f50a20954f` (#19), `f38a84d404`, `dfdfa3b8ab`
- **Files:** `apps/web/src/components/Sidebar.tsx`, `apps/web/src/components/sidebar/SidebarListMarkers.tsx`, `apps/web/src/components/sidebar/SidebarDraftBlock.tsx`, `apps/web/src/components/sidebar/SidebarDraftBlock.browser.test.tsx`, `apps/web/src/components/sidebar/SidebarThreadGroup.tsx`, `apps/web/src/components/sidebar/SidebarThreadRow.tsx`, `apps/web/src/components/ui/collapsible-section-header.tsx`, `apps/web/src/components/settings/ThemeEditorPanel.tsx`, `apps/web/src/index.css`, `apps/web/src/themePalette.ts`, `apps/web/src/vscodeThemeImport.ts`, `packages/shared/src/themePalettes.ts`
- **Last decision:** none yet

## Configurable thread rows

- **What:** The user chooses what sidebar thread rows show, on web and both mobile clients, including an icon for a running server.
- **Status:** ours only
- **Commits:** `c0d6a8647a` (#20), `dd8414d728` (#25)
- **Files:** `apps/web/src/components/settings/SidebarRowLayoutRow.tsx`, `apps/web/src/components/sidebar/SidebarThreadRow.tsx`, `apps/web/src/components/Sidebar.browser.test.tsx`, `apps/mobile/src/features/settings/SettingsThreadRowsRouteScreen.tsx`, `apps/mobile/src/features/settings/ThreadRowLayoutLanes.tsx`, `apps/mobile/src/features/threads/thread-list-items.tsx`, `apps/mobile-nitro/src/features/home/ThreadListRow.tsx`, `apps/mobile-nitro/src/features/home/ThreadRowLines.tsx`, `apps/mobile-nitro/src/features/settings/ThreadRowsScreen.tsx`, `packages/client-runtime/src/threadRowLayout.ts`, `packages/client-runtime/src/threadRowLayout.test.ts`, `packages/contracts/src/settings.ts`, `packages/shared/src/sidebarRowLayout.ts`, `packages/shared/src/sidebarRowLayout.test.ts`, `docs/user/thread-sidebar.md`, `apps/mobile-nitro/src/features/home/HomeScreen.tsx`, `apps/mobile/src/features/threads/thread-row-layout.ts`, `docs/internals/15_testing.md`
- **Last decision:** none yet

## New-thread headline underline

- **What:** The project name in the new-thread headline gets a calm hand-drawn underline in the favicon's colour.
- **Status:** ours only
- **Commits:** `caf01cd171` (#6), `ce644beb0b`, `fb0fe8ffab` (#8)
- **Files:** `apps/web/src/components/chat/DraftHeroHeadline.tsx`, `apps/web/src/components/chat/DraftSketchUnderline.tsx`, `apps/web/src/components/chat/useFaviconAccent.ts`, `apps/web/src/components/ui/button.tsx`
- **Last decision:** none yet

## Working-for shimmer

- **What:** The "Working for" row in the timeline shimmers while the agent works.
- **Status:** ours only
- **Commits:** `87dc9f24f2`
- **Files:** `apps/web/src/components/chat/TimelineWorkGroupRows.tsx`
- **Last decision:** none yet

## Panel toggle icons

- **What:** Sidebar and panel toggle icons fill the side of the panel that is open.
- **Status:** ours only
- **Commits:** `6959e3c6c7` (#3), `7120279133`
- **Files:** `apps/web/src/components/chat/PanelLayoutControls.tsx`, `apps/web/src/components/ui/sidebar.tsx`
- **Last decision:** none yet

## Queued message label

- **What:** A queued message is labelled, so its dashed bubble explains itself.
- **Status:** ours only
- **Commits:** `ec3f75b5f1` (#26)
- **Files:** `apps/web/src/components/chat/QueuedRunsControl.tsx`
- **Last decision:** none yet

## Usage limit notice in settled threads

- **What:** An expired usage limit notice stays hidden in a settled thread.
- **Status:** ours only
- **Commits:** `7f316c0f1a` (#22)
- **Files:** `apps/web/src/components/chat/UsageLimitRecoveryBanner.tsx`
- **Last decision:** none yet

## Linux AppImage launcher

- **What:** A script links the latest local Linux AppImage build and adds a launcher for it.
- **Status:** ours only
- **Commits:** `8003079ba4` (#13)
- **Files:** `scripts/link-latest-linux-build.ts`, `package.json`, `docs/operations/00_development.md`
- **Last decision:** none yet

## Fork tooling

- **What:** Agents open PRs against the fork; `@pnpm/exe` is locked as the package manager dependency; the sync skills and this file.
- **Status:** ours only
- **Commits:** `a7f970378e`, `fe304be08f`, `d13a8e186e` (#29)
- **Files:** `AGENTS.md`, `DOWNSTREAM.md`, `.agents/skills/sync-upstream/SKILL.md`, `.agents/skills/downstream-changes/SKILL.md`, `.agents/skills/sync-upstream/scripts/changelog-data.mjs`
- **Last decision:** none yet

## Retired
