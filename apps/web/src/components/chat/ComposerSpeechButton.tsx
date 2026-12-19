import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { speechModelDownloadPercent } from "@t3tools/shared/speech";
import { mSource, msg, useGT, useMessages } from "gt-react";
import { MicIcon } from "lucide-react";
import { useEffect, useEffectEvent, useState, type PointerEvent } from "react";

import { VoiceInputErrorPill } from "./VoiceInputErrorPill";
import { VoiceLevelLine } from "./VoiceLevelLine";
import { VOICE_LEVEL_PILL_METER, VOICE_LEVEL_PILL_SURFACE, VoiceInputPill } from "./VoiceInputPill";
import type { MessageResolver } from "~/i18n/messages";
import { tickTextContent } from "~/lib/tickTextContent";
import { cn } from "~/lib/utils";
import { useVoiceTranscriptionDestination } from "~/speech/useEnvironmentSpeechInput";
import {
  SILENT_LEVEL_HISTORY,
  useRetainedVoiceInputSession,
  useVoiceInputSessionSnapshot,
} from "~/speech/voiceInputSession";
import { Button } from "../ui/button";
import { Spinner } from "../ui/spinner";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

type DownloadProgress = { downloaded: number; total: number } | null;

const keepFocus = (event: PointerEvent) => event.preventDefault();

/** One short status line per phase; also mirrored into the preview annotation editor. */
export function resolveSpeechPresentation(
  state: VoiceInputState,
  progress: DownloadProgress,
  resolve: MessageResolver = mSource,
): { status: string | null; active: boolean } {
  switch (state.phase) {
    case "idle":
      return { status: null, active: false };
    case "error":
      return { status: state.error ?? resolve(msg("Voice input failed")), active: false };
    case "preparing":
      return {
        status: progress
          ? resolve(
              msg`Downloading model ${{
                percent: speechModelDownloadPercent(
                  progress.downloaded,
                  Math.max(1, progress.total),
                ),
              }}%`,
            )
          : resolve(msg("Starting…")),
        active: true,
      };
    case "recording":
      return {
        status: resolve(msg({ context: "voice input status" })`Recording`),
        active: true,
      };
    case "transcribing":
      return { status: resolve(msg("Transcribing…")), active: true };
    case "post-processing":
      return { status: resolve(msg("Cleaning up…")), active: true };
  }
}

/** The recording-stop square, the same shape as the composer's Interrupt glyph. */
export function StopGlyph() {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="currentColor"
      aria-hidden="true"
      className="size-3 text-destructive"
    >
      <rect x="2" y="2" width="8" height="8" rx="1.5" />
    </svg>
  );
}

type SpeechControlsProps = {
  state: VoiceInputState;
  rawAudio?: boolean | undefined;
  shortcutLabel?: string | null | undefined;
  /** Space held in the empty draft records too, so the idle tooltip teaches it. */
  holdsSpace?: boolean | undefined;
  disabled?: boolean | undefined;
  /** Compact matches the `xs` buttons beside text-field editors. */
  size?: "default" | "compact" | undefined;
  /** A first-use model download in progress: the mic waits as a spinner until it ends. */
  download?: DownloadProgress | undefined;
  showTooltip?: boolean | undefined;
  onStart(): void;
  onStop(): void;
  /** Called when the pointer or focus reaches the idle mic, so the model loads before a press. */
  onPrewarm?: (() => void) | undefined;
};

/**
 * The one dictation control: a mic that becomes Stop while it records and a spinner while
 * dictation starts or the transcript is on its way. It never moves or grows.
 */
export function ComposerSpeechButton(props: SpeechControlsProps) {
  const gt = useGT();
  const m = useMessages();
  const { phase } = props.state;
  const download = props.rawAudio ? null : (props.download ?? null);
  const recording = phase === "recording";
  const idle = (phase === "idle" || phase === "error") && download === null;
  const label = idle
    ? props.rawAudio
      ? gt`Record audio`
      : gt`Start voice input`
    : recording
      ? gt`Stop voice input`
      : phase === "transcribing" && props.rawAudio
        ? gt`Saving…`
        : (resolveSpeechPresentation(
            download ? { ...props.state, phase: "preparing" } : props.state,
            download,
            m,
          ).status ?? "");
  const showsShortcut = (idle || recording) && props.shortcutLabel;
  const hint = recording
    ? gt`Esc discards the recording`
    : idle && props.holdsSpace
      ? gt`Or hold Space in the draft`
      : null;
  const onClick = () => {
    if (recording) props.onStop();
    else if (idle && !props.disabled) props.onStart();
  };

  const icon = idle ? <MicIcon /> : recording ? <StopGlyph /> : <Spinner aria-hidden size="sm" />;
  const control = (
    <Button
      type="button"
      size={props.size === "compact" ? "icon-xs" : "icon-sm"}
      variant="ghost"
      aria-label={label}
      aria-description={
        props.showTooltip === false
          ? [showsShortcut, hint].filter(Boolean).join(" ") || undefined
          : undefined
      }
      aria-busy={!idle && !recording ? true : undefined}
      aria-disabled={!idle && !recording ? true : undefined}
      disabled={idle && props.disabled}
      onPointerDown={keepFocus}
      onPointerEnter={idle ? props.onPrewarm : undefined}
      onFocus={idle ? props.onPrewarm : undefined}
      onClick={onClick}
      className="shrink-0"
    >
      {props.showTooltip === false ? icon : undefined}
    </Button>
  );
  if (props.showTooltip === false) return control;
  return (
    <SharedTooltipTrigger
      render={control}
      label={
        <>
          <div>
            {label}
            {showsShortcut ? ` (${props.shortcutLabel})` : ""}
          </div>
          {hint ? <div>{hint}</div> : null}
        </>
      }
    >
      {icon}
    </SharedTooltipTrigger>
  );
}

type ComposerSpeechControlsProps = SpeechControlsProps & {
  onCancel(): void;
  onSkipPostProcessing(): void;
};

/** Every dictation state for one editor: the mic, its error, and Skip while a transcript is cleaned up. */
export function ComposerSpeechControls(props: ComposerSpeechControlsProps) {
  const gt = useGT();
  const heardNothing = useQuietNoSpeech(props.state, props.onCancel);
  if (heardNothing) {
    return (
      <VoiceInputPill size={props.size}>
        <span role="status" className="px-3 text-sm text-muted-foreground">
          {gt`No speech heard`}
        </span>
      </VoiceInputPill>
    );
  }
  if (props.state.phase === "error") {
    return (
      <VoiceInputErrorPill
        size={props.size}
        error={props.state.error}
        errorAction={props.state.errorAction}
        errorCode={props.state.errorCode}
        disabled={props.disabled ?? false}
        cancelShortcutLabel="Esc"
        onRetry={props.onStart}
        onDismiss={props.onCancel}
      />
    );
  }
  return (
    <>
      {props.state.phase !== "post-processing" ? null : (
        <Button
          type="button"
          size={props.size === "compact" ? "xs-pill" : "sm-pill"}
          variant="ghost"
          onPointerDown={keepFocus}
          onClick={props.onSkipPostProcessing}
          className="shrink-0"
        >
          {gt({ context: "verb, skips cleaning up the transcript" })`Skip`}
        </Button>
      )}
      <ComposerSpeechButton {...props} />
    </>
  );
}

const formatRecordingClock = (elapsedMs: number) => {
  const seconds = Math.max(0, Math.floor(elapsedMs / 1_000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
};

/**
 * While a draft records, a full row of level bars stands in for its text, led by a red dot and the
 * elapsed time. It subscribes to the level and the clock itself, so the editor around it does not
 * re-render many times a second.
 */
export function ComposerDictationLevel(props: {
  ownerKey: string;
  live: boolean;
  /**
   * `row` fills an empty draft; `pill` is the capsule's meter that floats above the editor.
   * `compact` shares the controls row.
   */
  size?: "row" | "pill" | "compact";
}) {
  const { session } = useRetainedVoiceInputSession(useVoiceTranscriptionDestination());
  const { target, recordingStartedAt } = useVoiceInputSessionSnapshot(session);
  const owns = session !== null && target?.ownerKey === props.ownerKey;
  // After Stop the session forgets the start, but the clock holds the length that was recorded.
  const [startedAt, setStartedAt] = useState(recordingStartedAt);
  if (recordingStartedAt !== null && recordingStartedAt !== startedAt) {
    setStartedAt(recordingStartedAt);
  }
  const ticking = props.live && recordingStartedAt !== null;
  const row = (props.size ?? "row") === "row";
  // After Stop the bars and the time hold still, dimmed, until the transcript takes their place.
  return (
    <div
      className={cn(
        "flex items-center gap-2",
        row ? "w-full" : props.size === "compact" ? "min-w-6 flex-1" : "shrink-0",
        !props.live && "opacity-50",
      )}
    >
      {owns && startedAt !== null ? (
        <span
          aria-hidden
          className={cn(
            "flex shrink-0 items-center text-foreground tabular-nums",
            row ? "gap-1.5 text-sm" : "gap-1.5 text-xs",
          )}
        >
          <span
            className={cn(
              "block size-1.5 rounded-full",
              ticking ? "bg-destructive" : "bg-muted-foreground",
            )}
          />
          <span ref={tickTextContent((now) => formatRecordingClock(now - startedAt), ticking)} />
        </span>
      ) : null}
      <VoiceLevelLine
        subscribe={owns ? session.subscribeLevel : undefined}
        history={session?.getLevelHistory() ?? SILENT_LEVEL_HISTORY}
        fadeEdges={props.size === "pill" ? "symmetric" : true}
        className={cn(
          "text-foreground",
          props.size === "pill"
            ? cn(VOICE_LEVEL_PILL_METER, "mx-0.5 w-48")
            : props.size === "compact"
              ? "h-5 min-w-6 flex-1"
              : "h-8 min-w-0 flex-1",
        )}
      />
    </div>
  );
}

export function ComposerDictationLevelPill(props: { ownerKey: string; live: boolean }) {
  return (
    <div
      className={cn(
        VOICE_LEVEL_PILL_SURFACE,
        "flex h-8 items-center rounded-full px-0.75",
        // Rises into place from the composer below it.
        "origin-bottom transition-[opacity,translate,scale] duration-260 ease-out starting:translate-y-[3px] starting:scale-94 starting:opacity-0 motion-reduce:transition-none",
      )}
    >
      <ComposerDictationLevel size="pill" ownerKey={props.ownerKey} live={props.live} />
    </div>
  );
}

/**
 * Silence is not a failure: its note is quiet and clears itself. True while `state` is that note,
 * which `onDismiss` ends after a moment.
 */
export function useQuietNoSpeech(state: VoiceInputState, onDismiss: () => void): boolean {
  const heardNothing = state.phase === "error" && state.errorCode === "no-speech";
  const dismiss = useEffectEvent(onDismiss);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- a timer clears the "no speech" note
  useEffect(() => {
    if (!heardNothing) return;
    const timer = window.setTimeout(dismiss, 2_500);
    return () => window.clearTimeout(timer);
  }, [heardNothing]);
  return heardNothing;
}
