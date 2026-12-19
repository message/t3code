import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { speechModelDownloadPercent } from "@t3tools/shared/speech";
import { mSource, msg, useGT, useMessages } from "gt-react";
import { useNavigate } from "@tanstack/react-router";
import { MicIcon } from "lucide-react";
import { useEffect, useEffectEvent, useState, type PointerEvent } from "react";

import { VOICE_ERROR_LABELS, VoiceInputErrorPill } from "./VoiceInputErrorPill";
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
export function StopGlyph(props: { className?: string } = {}) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="currentColor"
      aria-hidden="true"
      className={cn("size-3", props.className ?? "text-destructive")}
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

type ComposerVoiceStatusControlProps = SpeechControlsProps & {
  ownerKey: string;
  setupError?: string | null | undefined;
  canRetry?: boolean | undefined;
  onCancel(): void;
  onSkipPostProcessing(): void;
  onCancelDownload(): void;
};

/**
 * Main composer voice control: fused timer + Stop capsule while recording, quiet spinner with
 * flat hover tooltips while busy, and flat mic-anchored status popovers for errors and silence.
 */
export function ComposerVoiceStatusControl(props: ComposerVoiceStatusControlProps) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const { session } = useRetainedVoiceInputSession(useVoiceTranscriptionDestination());
  const { target, recordingStartedAt } = useVoiceInputSessionSnapshot(session);
  const owns = session !== null && target?.ownerKey === props.ownerKey;
  const heardNothing = useQuietNoSpeech(props.state, props.onCancel);
  const { phase } = props.state;
  const download = props.rawAudio ? null : (props.download ?? null);
  const hasSetupError = phase === "idle" && Boolean(props.setupError);
  const hasError = phase === "error" && !heardNothing;
  const recording = phase === "recording";
  const busy = !recording && ((phase !== "idle" && phase !== "error") || download !== null);
  const idle = !recording && !busy;

  if (recording) {
    const startedAt = owns ? recordingStartedAt : null;
    const stopLabel = gt`Stop voice input`;
    const tooltip = (
      <>
        <div>
          {stopLabel}
          {props.shortcutLabel ? ` (${props.shortcutLabel})` : ""}
        </div>
        <div>{gt`Esc discards the recording`}</div>
      </>
    );
    return (
      <div
        data-slot="voice-recording-capsule"
        className="flex h-8 shrink-0 items-center gap-1.5 rounded-full border border-border bg-transparent ps-2.5 pe-0.5 text-foreground sm:h-7"
      >
        <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-recording-dot" />
        {startedAt !== null ? (
          <span
            aria-hidden
            className="text-xs leading-none tabular-nums"
            ref={tickTextContent((now) => formatRecordingClock(now - startedAt), true)}
          />
        ) : null}
        <span aria-hidden className="h-3 w-px shrink-0 bg-border" />
        <SharedTooltipTrigger
          variant="flat"
          render={
            <Button
              type="button"
              size="icon-xs-pill"
              variant="ghost"
              aria-label={stopLabel}
              onPointerDown={keepFocus}
              onClick={props.onStop}
              className="shrink-0"
            />
          }
          label={tooltip}
        >
          <StopGlyph className="text-foreground" />
        </SharedTooltipTrigger>
      </div>
    );
  }

  const busyLabel =
    phase === "transcribing" && props.rawAudio
      ? gt`Saving…`
      : (resolveSpeechPresentation(
          download ? { ...props.state, phase: "preparing" } : props.state,
          download,
          m,
        ).status ?? "");
  const idleLabel = props.rawAudio ? gt`Record audio` : gt`Start voice input`;
  const controlLabel = busy ? busyLabel : idleLabel;
  const showsShortcut = idle && props.shortcutLabel;
  const hint = idle && props.holdsSpace ? gt`Or hold Space in the draft` : null;

  const tooltipContent = busy ? (
    download ? (
      <div className="flex items-center gap-2">
        <span>{busyLabel}</span>
        <button
          type="button"
          onPointerDown={keepFocus}
          onClick={props.onCancelDownload}
          className="cursor-pointer rounded-sm font-medium text-foreground underline decoration-current/40 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
        >
          {gt`Cancel`}
        </button>
      </div>
    ) : phase === "post-processing" ? (
      <div className="flex items-center gap-2">
        <span>{busyLabel}</span>
        <button
          type="button"
          onPointerDown={keepFocus}
          onClick={props.onSkipPostProcessing}
          className="cursor-pointer rounded-sm font-medium text-foreground underline decoration-current/40 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring"
        >
          {gt({ context: "verb, skips cleaning up the transcript" })`Skip`}
        </button>
      </div>
    ) : (
      busyLabel
    )
  ) : (
    <>
      <div>
        {idleLabel}
        {showsShortcut ? ` (${props.shortcutLabel})` : ""}
      </div>
      {hint ? <div>{hint}</div> : null}
    </>
  );

  const errorText = hasSetupError
    ? props.setupError
    : hasError
      ? props.state.errorCode
        ? m(VOICE_ERROR_LABELS[props.state.errorCode])
        : gt`Voice input failed`
      : null;
  const errorAction = hasSetupError
    ? {
        label: gt`Open voice settings`,
        text: gt`Settings`,
        run: () => {
          props.onCancel();
          void navigate({ to: "/settings/voice" });
        },
      }
    : hasError && props.state.errorAction === "settings"
      ? {
          label: gt`Open voice settings`,
          text: gt`Settings`,
          run: () => {
            props.onCancel();
            void navigate({ to: "/settings/voice" });
          },
        }
      : hasError && props.state.errorAction === "retry" && props.canRetry
        ? props.state.errorCode === "transcription-failed"
          ? {
              label: gt`Retry transcription`,
              text: gt({ context: "verb, retries transcription" })`Retry`,
              run: props.onStart,
            }
          : {
              label: gt`Record again`,
              text: gt`Record again`,
              run: props.onStart,
            }
        : null;

  const icon = busy ? (
    <Spinner aria-hidden size="sm" tone="muted" />
  ) : (
    <span className="relative inline-flex items-center justify-center">
      <MicIcon />
      {hasError || hasSetupError ? (
        <span
          aria-hidden
          className="absolute -top-0.5 -end-0.5 size-1.5 rounded-full bg-destructive ring-2 ring-background"
        />
      ) : null}
    </span>
  );

  return (
    <div className="relative inline-flex shrink-0 items-center">
      {heardNothing ? (
        <div
          role="status"
          className="pointer-events-none absolute end-0 bottom-full z-20 mb-2 rounded-md border bg-popover px-2 py-1 text-xs leading-snug whitespace-nowrap text-muted-foreground"
        >
          {gt`No speech heard`}
        </div>
      ) : errorText ? (
        <div
          role="status"
          className="absolute end-0 bottom-full z-20 mb-2 flex w-max max-w-72 items-center gap-2 rounded-md border border-destructive/32 bg-popover px-2.5 py-1.5 text-xs leading-snug text-destructive"
        >
          <span className="min-w-0 wrap-break-word">{errorText}</span>
          {errorAction ? (
            <button
              type="button"
              aria-label={errorAction.label}
              disabled={props.disabled}
              onPointerDown={keepFocus}
              onClick={errorAction.run}
              className="shrink-0 cursor-pointer rounded-sm font-medium text-foreground underline decoration-current/40 underline-offset-2 hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
            >
              {errorAction.text}
            </button>
          ) : null}
          <button
            type="button"
            aria-label={gt`Dismiss voice input error`}
            onPointerDown={keepFocus}
            onClick={props.onCancel}
            className="shrink-0 cursor-pointer rounded-sm px-0.5 text-sm leading-none text-muted-foreground hover:text-destructive focus-visible:outline-2 focus-visible:outline-ring"
          >
            ×
          </button>
        </div>
      ) : null}
      <SharedTooltipTrigger
        variant="flat"
        disabled={Boolean(heardNothing || errorText)}
        render={
          <Button
            type="button"
            size="icon-sm-pill"
            variant={hasError || hasSetupError ? "ghost-destructive" : busy ? "secondary" : "ghost"}
            aria-label={controlLabel}
            aria-busy={busy ? true : undefined}
            aria-disabled={busy ? true : undefined}
            disabled={idle && props.disabled}
            onPointerDown={keepFocus}
            onPointerEnter={idle ? props.onPrewarm : undefined}
            onFocus={idle ? props.onPrewarm : undefined}
            onClick={() => {
              if (idle && !props.disabled) props.onStart();
            }}
            className="shrink-0"
          />
        }
        label={tooltipContent}
      >
        {icon}
      </SharedTooltipTrigger>
    </div>
  );
}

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
