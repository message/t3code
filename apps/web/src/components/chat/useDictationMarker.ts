import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { useMessages } from "gt-react";

import type { ComposerDictationMarker } from "../ComposerPromptEditorTiptap";
import { resolveSpeechPresentation } from "./ComposerSpeechButton";

/** Only live recording draws inside the editor line; every other status lives at the mic icon. */
export function useDictationMarker(state: VoiceInputState): ComposerDictationMarker | null {
  const m = useMessages();
  if (state.phase !== "recording") return null;
  const label = resolveSpeechPresentation(state, null, m).status;
  return label ? { kind: "recording", label } : null;
}
