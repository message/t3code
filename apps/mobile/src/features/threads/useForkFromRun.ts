import { scopeProjectRef, scopeThreadRef } from "@t3tools/client-runtime/environment";
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import { type EnvironmentId, type RunId, ThreadId } from "@t3tools/contracts";
import * as Haptics from "expo-haptics";
import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react-native";
import { useState } from "react";

import * as Dialog from "../../components/ui/Dialog";
import { uuidv4 } from "../../lib/uuid";
import { useProject, useThreadShell } from "../../state/entities";
import { serverEnvironment } from "../../state/server";
import { threadEnvironment } from "../../state/threads";
import { useAtomCommand } from "../../state/use-atom-command";
import { useSelectWorkspaceDetail } from "../layout/workspace/useSelectWorkspaceDetail";
import { waitForThreadShell, watchShownPage } from "./threadForkNavigation";

export function useForkFromRun(environmentId: EnvironmentId, sourceTitle: string) {
  const gt = useGT();
  const forkFromRun = useAtomCommand(threadEnvironment.forkFromRun, "fork from response");
  const selectDetail = useSelectWorkspaceDetail();
  const [busy, setBusy] = useState(false);
  const fork = (
    { sourceThreadId, runId }: { sourceThreadId: ThreadId; runId: RunId },
    newWorktree?: boolean,
  ) => {
    if (busy) return;
    const targetThreadId = ThreadId.make(uuidv4());
    const stillOnSourcePage = watchShownPage();
    setBusy(true);
    void Haptics.selectionAsync();
    void forkFromRun({
      environmentId,
      input: {
        sourceThreadId,
        targetThreadId,
        runId,
        title: gt`${{ title: sourceTitle }} fork`,
        creationSource: "mobile",
        ...(newWorktree ? { newWorktree: true } : {}),
      },
    })
      .then(async (result) => {
        if (isAtomCommandInterrupted(result)) return;
        if (result._tag !== "Success") {
          Dialog.alert(
            gt`Could not confirm fork`,
            gt`Reconnect and check the thread list before trying again.`,
          );
          return;
        }
        const targetThreadReady = await waitForThreadShell(
          scopeThreadRef(environmentId, targetThreadId),
        );
        if (!targetThreadReady) {
          Dialog.alert(
            gt`Fork created`,
            gt`Its thread data did not reach this client. Reconnect and try opening it from the thread list.`,
          );
          return;
        }
        if (!stillOnSourcePage()) return;
        selectDetail({
          name: "Thread",
          params: { environmentId, threadId: targetThreadId },
        });
      })
      .finally(() => setBusy(false));
  };
  return { fork, busy };
}

/** Whether this thread's fork can start in a worktree: a server that does it, and a Git project. */
export function useOffersForkWorktree(environmentId: EnvironmentId, threadId: ThreadId) {
  const config = useAtomValue(serverEnvironment.configValueAtom(environmentId));
  const thread = useThreadShell(scopeThreadRef(environmentId, threadId));
  const project = useProject(
    thread === null ? null : scopeProjectRef(environmentId, thread.projectId),
  );
  return (
    config?.environment.capabilities.threadForkWorktree === true &&
    project !== null &&
    !project.isScratch &&
    (project.repositoryIdentity != null || thread?.branch != null || thread?.worktreePath != null)
  );
}
