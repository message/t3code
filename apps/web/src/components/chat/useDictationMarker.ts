import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { useNavigate } from "@tanstack/react-router";
import { useGT, useMessages } from "gt-react";

import type { ComposerDictationMarker } from "../ComposerPromptEditorTiptap";
import { resolveSpeechPresentation, useQuietNoSpeech } from "./ComposerSpeechButton";
import { VOICE_ERROR_LABELS } from "./VoiceInputErrorPill";

export function useDictationMarker(input: {
  state: VoiceInputState;
  download: { downloaded: number; total: number } | null;
  setupError: string | null;
  rawAudio: boolean;
  canRetry: boolean;
  onStart(): void;
  onCancel(): void;
  onSkipPostProcessing(): void;
  onCancelDownload(): void;
}): ComposerDictationMarker | null {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const { state, download } = input;
  const heardNothing = useQuietNoSpeech(state, input.onCancel);
  if (heardNothing) return { kind: "notice", label: gt`No speech heard` };

  const dismiss = { label: gt`Dismiss voice input error`, run: input.onCancel };
  const settings = {
    label: gt`Settings`,
    description: gt`Open voice settings`,
    run: () => {
      input.onCancel();
      void navigate({ to: "/settings/voice" });
    },
  };
  if (state.phase === "idle" && input.setupError) {
    return { kind: "error", label: input.setupError, action: settings, dismiss };
  }

  if (state.phase === "error") {
    const label = state.errorCode ? m(VOICE_ERROR_LABELS[state.errorCode]) : gt`Voice input failed`;
    const action =
      state.errorAction === "settings"
        ? settings
        : state.errorAction === "retry" && input.canRetry
          ? state.errorCode === "transcription-failed"
            ? {
                label: gt({ context: "verb, retries transcription" })`Retry`,
                description: gt`Retry transcription`,
                run: input.onStart,
              }
            : { label: gt`Record again`, run: input.onStart }
          : undefined;
    return { kind: "error", label, action, dismiss };
  }

  const label =
    state.phase === "transcribing" && input.rawAudio
      ? gt`Saving…`
      : resolveSpeechPresentation(download ? { ...state, phase: "preparing" } : state, download, m)
          .status;
  if (!label) return null;
  if (state.phase === "recording") return { kind: "recording", label };
  return {
    kind: "busy",
    label,
    action: download
      ? { label: gt`Cancel download`, run: input.onCancelDownload }
      : state.phase === "post-processing"
        ? {
            label: gt({ context: "verb, skips cleaning up the transcript" })`Skip`,
            run: input.onSkipPostProcessing,
          }
        : undefined,
  };
}
