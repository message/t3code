import { ORCHESTRATION_V2_WS_METHODS, WS_METHODS } from "@t3tools/contracts";
import { createOrchestrationEnvironmentAtoms } from "@t3tools/client-runtime/state/orchestration";
import { createEnvironmentRpcCommand } from "@t3tools/client-runtime/state/runtime";

import { connectionAtomRuntime } from "../connection/runtime";
import { environmentShell } from "./shell";

export const orchestrationEnvironment = createOrchestrationEnvironmentAtoms(connectionAtomRuntime, {
  shellState: environmentShell.stateValueAtom,
});

export const threadTitlesRead = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:orchestration:thread-titles-read",
  tag: ORCHESTRATION_V2_WS_METHODS.getThreadTitles,
});

export const questionRoundsList = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:question-rounds:list",
  tag: WS_METHODS.questionRoundsList,
});

export const questionRoundsSetAnswer = createEnvironmentRpcCommand(connectionAtomRuntime, {
  label: "environment-data:question-rounds:set-answer",
  tag: WS_METHODS.questionRoundsSetAnswer,
});
