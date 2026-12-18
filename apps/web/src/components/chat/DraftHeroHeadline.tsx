import type { DraftId } from "~/composerDraftStore";
import { useComposerDraftStore } from "~/composerDraftStore";
import type { ScopedProjectRef } from "@t3tools/contracts";
import { T, useGT, Var } from "gt-react";
import { ListTreeIcon } from "lucide-react";
import { shortcutLabelForCommand } from "~/keybindings";
import { isTriagePrompt } from "@t3tools/shared/triagePrompt";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { InlineButton } from "../ui/button";
import { DraftHeroProjectHeading } from "./DraftHeroProjectHeading";
import { useDraftProjectPicker, type useDraftProjectSelection } from "./DraftProjectPicker";
import { TriageDraftHero } from "./TriageDraftHero";

interface DraftHeroHeadlineProps {
  readonly draftId: DraftId | null;
  readonly activeProjectRef: ScopedProjectRef | null;
  readonly activeProjectTitle: string | null;
  readonly onSelectProject: ReturnType<typeof useDraftProjectSelection>["selectDraftProject"];
  readonly startScratchDraft: ReturnType<typeof useDraftProjectSelection>["startScratchDraft"];
}

export function DraftHeroHeadline({ startScratchDraft, ...pickerOptions }: DraftHeroHeadlineProps) {
  const { draftId, activeProjectRef, activeProjectTitle } = pickerOptions;
  const gt = useGT();
  const {
    projectSelector,
    resolvedProjectTitle,
    canChooseProject,
    isScratchDraft,
    environments,
    keybindings,
    scratchWorkspaceRoot,
    scratchTargetEnvironmentId,
    openScratchProject,
  } = useDraftProjectPicker(pickerOptions);
  const hasResolvedProject = activeProjectTitle !== null;
  // A boolean, so typing in a draft does not re-render the hero.
  const isTriageDraftPrompt = useComposerDraftStore((store) =>
    draftId ? isTriagePrompt(store.getComposerDraft(draftId)?.prompt ?? "") : false,
  );
  const groupName = useComposerDraftStore((store) =>
    draftId ? (store.getDraftSession(draftId)?.group?.name ?? null) : null,
  );
  // A machine with Thread groups off starts the thread ungrouped, so the draft names no group.
  const sendsToGroup =
    environments.find((entry) => entry.environmentId === activeProjectRef?.environmentId)
      ?.serverConfig?.settings.threadGroupsEnabled === true;
  const noProjectShortcut = shortcutLabelForCommand(keybindings, "chat.newWithoutProject");
  const orStartWithoutProject =
    scratchTargetEnvironmentId !== null &&
    scratchWorkspaceRoot !== null &&
    !isScratchDraft &&
    (hasResolvedProject || canChooseProject) ? (
      <Tooltip>
        <TooltipTrigger
          render={
            <InlineButton
              tone="muted"
              className="pointer-events-auto"
              onClick={() =>
                void startScratchDraft(scratchTargetEnvironmentId, openScratchProject).then(
                  (started) => {
                    if (started) {
                      document.querySelector<HTMLElement>("[data-draft-project-trigger]")?.focus();
                    }
                  },
                )
              }
            />
          }
        >
          <T>or start without a project</T>
        </TooltipTrigger>
        {noProjectShortcut ? <TooltipPopup side="bottom">{noProjectShortcut}</TooltipPopup> : null}
      </Tooltip>
    ) : null;

  if (isScratchDraft && isTriageDraftPrompt) {
    const environment = environments.find(
      (entry) => entry.environmentId === activeProjectRef?.environmentId,
    );
    return (
      <TriageDraftHero
        machineLabel={environment?.label ?? null}
        serverVersion={environment?.serverConfig?.environment.serverVersion ?? null}
      />
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col items-center">
      {hasResolvedProject && !isScratchDraft ? (
        <DraftHeroProjectHeading projectName={resolvedProjectTitle ?? gt`Choose a project`}>
          {projectSelector}
        </DraftHeroProjectHeading>
      ) : (
        <h1 className="w-full text-center font-normal text-2xl text-foreground tracking-tight sm:text-3xl">
          {isScratchDraft ? (
            <T>What should we work on?</T>
          ) : canChooseProject ? (
            <T>
              <Var>{projectSelector}</Var> to start
            </T>
          ) : (
            <T>Add a project to start</T>
          )}
        </h1>
      )}
      {scratchWorkspaceRoot === null ? null : (
        <p className="mt-2 flex h-6 w-full items-center justify-center text-sm">
          {isScratchDraft ? projectSelector : orStartWithoutProject}
        </p>
      )}
      {groupName === null || !sendsToGroup ? null : (
        <p className="mt-2 flex max-w-full items-center justify-center gap-1.5 text-muted-foreground text-sm">
          <ListTreeIcon aria-hidden className="size-4 shrink-0" />
          <span className="min-w-0 truncate">{gt`In group ${{ name: groupName }}`}</span>
        </p>
      )}
    </div>
  );
}
