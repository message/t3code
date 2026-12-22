import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { useEffect, useRef, type ReactNode, type RefObject } from "react";

import { ComposerVoiceStatusControl } from "~/components/chat/ComposerSpeechButton";
import { VoiceLevelMeter } from "~/components/chat/VoiceLevelMeter";
import { VoiceInputSetup } from "~/components/chat/VoiceInputSetup";
import { Button } from "~/components/ui/button";
import { cn } from "~/lib/utils";
import { primaryServerKeybindingsAtom } from "~/state/server";
import { useDictationShortcut } from "./useDictationShortcut";
import {
  useEnvironmentSpeechInput,
  type VoiceInputPersistentDraft,
} from "./useEnvironmentSpeechInput";

/** Binds dictation to a plain textarea draft; the shortcut targets it only while it has focus. */
export function useTextFieldSpeech(input: {
  readonly environmentId: EnvironmentId;
  readonly projectId?: ProjectId | null | undefined;
  readonly ownerKey: string;
  readonly label?: string | null | undefined;
  readonly persistentDraft?: VoiceInputPersistentDraft | undefined;
  readonly text: string;
  readonly textareaRef: RefObject<HTMLTextAreaElement | null>;
  readonly onTextChange: (text: string) => void;
  readonly disabled?: boolean | undefined;
}) {
  const latest = useRef(input);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes committed field callbacks to the asynchronous recording controller
  useEffect(() => {
    latest.current = input;
  });
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const speech = useEnvironmentSpeechInput({
    environmentId: input.environmentId,
    projectId: input.projectId,
    ownerKey: input.ownerKey,
    label: input.label,
    persistentDraft: input.persistentDraft,
    disabled: input.disabled,
    offerSetup: false,
    readsActivity: false,
    readDraft: () => {
      const field = latest.current.textareaRef.current;
      const cursor = field?.selectionStart ?? latest.current.text.length;
      return {
        text: field?.value ?? latest.current.text,
        selection: { start: cursor, end: field?.selectionEnd ?? cursor },
      };
    },
    commitDraft: (text, selection) => {
      latest.current.onTextChange(text);
      window.requestAnimationFrame(() => {
        const field = latest.current.textareaRef.current;
        if (!field || !field.isConnected) return;
        field.focus({ preventScroll: true });
        field.setSelectionRange(selection.start, selection.end);
      });
    },
  });
  const shortcutLabel = useDictationShortcut({
    keybindings,
    speech,
    disabled: input.disabled ?? false,
    terminalOpen: false,
    modelPickerOpen: false,
    targetRef: input.textareaRef,
    spaceField: input.textareaRef,
  });
  return { ...speech, ownerKey: input.ownerKey, shortcutLabel };
}

export type TextFieldSpeech = ReturnType<typeof useTextFieldSpeech>;

export function TextFieldSpeechControls({
  speech,
  disabled = false,
  size = "compact",
  inlineMeter = false,
  errorInline = false,
}: {
  speech: TextFieldSpeech;
  disabled?: boolean;
  size?: "default" | "compact";
  /** True when the editor renders its own inline caret meter (e.g. Tiptap question rounds). */
  inlineMeter?: boolean;
  /** For a host that clips overflow, such as a popover: the error takes its own row. */
  errorInline?: boolean;
}) {
  const gt = useGT();
  const showCapsuleMeter =
    !inlineMeter && speech.draftHadText && speech.state.phase === "recording";
  return (
    <>
      {speech.available || speech.state.phase !== "idle" ? (
        <>
          {speech.state.phase !== "post-processing" ? null : (
            <Button
              type="button"
              size={size === "compact" ? "xs-pill" : "sm-pill"}
              variant="ghost"
              onPointerDown={(event) => event.preventDefault()}
              onClick={speech.skipPostProcessing}
              className="shrink-0"
            >
              {gt({ context: "verb, skips cleaning up the transcript" })`Skip`}
            </Button>
          )}
          <ComposerVoiceStatusControl
            ownerKey={speech.ownerKey}
            size={size}
            showMeter={showCapsuleMeter}
            state={speech.state}
            shortcutLabel={speech.shortcutLabel}
            holdsSpace
            canRetry={!disabled}
            errorInline={errorInline}
            disabled={disabled}
            onStart={() => void speech.start()}
            onPrewarm={speech.prewarm}
            onStop={() => void speech.stop()}
            onCancel={speech.cancel}
            onSkipPostProcessing={speech.skipPostProcessing}
            onCancelDownload={() => void speech.setup.cancelDownload()}
          />
        </>
      ) : null}
      <VoiceInputSetup
        environmentId={speech.transcriptionEnvironmentId}
        open={speech.setup.open}
        step={speech.setup.step}
        status={speech.status}
        model={speech.setup.model}
        language={speech.setup.language}
        downloading={speech.setup.downloading}
        error={speech.setup.error}
        onOpenChange={speech.setup.setOpen}
        onRetryCatalog={speech.setup.retryCatalog}
        onDownload={() => void speech.setup.download()}
        onCancelDownload={() => void speech.setup.cancelDownload()}
        onStartRecording={() => void speech.setup.startRecording()}
      />
    </>
  );
}

/**
 * Wraps a dictated textarea. Hides the blinking native caret across active dictation phases;
 * for an empty field, draws the single-channel level meter at the start of the text line while
 * keeping the field's height underneath. A field that already had text stays readable and shows
 * the meter in its recording capsule.
 */
export function TextFieldDictationCover({
  speech,
  inset = "field",
  children,
}: {
  speech: TextFieldSpeech | undefined;
  /** `field` lines the meter up with a Textarea's text; `flush` with a bare, unpadded textarea. */
  inset?: "field" | "flush";
  children: ReactNode;
}) {
  const phase = speech?.state.phase;
  const active = phase === "recording" || phase === "transcribing" || phase === "post-processing";
  const hadText = speech?.draftHadText === true;
  const covers = !hadText && active;
  return (
    <div
      className={cn(
        "relative",
        active && "[&_textarea]:caret-transparent",
        covers && "[&_textarea]:text-transparent [&_textarea]:placeholder:text-transparent",
      )}
    >
      {children}
      {speech && covers ? (
        <div
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 flex items-start",
            inset === "field" ? "px-3 pt-2.5" : "px-1 pt-1.5",
          )}
        >
          <VoiceLevelMeter
            size="inline"
            live={phase === "recording"}
            levelSource={speech.levelSource}
          />
        </div>
      ) : null}
    </div>
  );
}

/** Render-prop form for editors that only sometimes have an environment to dictate on. */
export function SpeechTextField({
  children,
  ...input
}: Parameters<typeof useTextFieldSpeech>[0] & {
  children: (speech: TextFieldSpeech) => ReactNode;
}) {
  return children(useTextFieldSpeech(input));
}
