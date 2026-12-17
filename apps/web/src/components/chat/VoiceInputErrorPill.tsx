import { msg, useGT, useMessages } from "gt-react";
import type { VoiceInputErrorCode } from "@t3tools/client-runtime/voice-input";
import { useNavigate } from "@tanstack/react-router";
import { CircleAlertIcon, MicOffIcon, RotateCcwIcon, SettingsIcon, XIcon } from "lucide-react";

import { Button } from "../ui/button";
import { VoiceInputPill, VoiceInputPillSlot } from "./VoiceInputPill";
import { cn } from "~/lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export const VOICE_ERROR_LABELS: Readonly<Record<VoiceInputErrorCode, string>> = {
  "microphone-blocked": msg("Mic blocked"),
  "microphone-missing": msg("No mic found"),
  "draft-unavailable": msg("Draft unavailable"),
  "already-recording": msg("Already recording"),
  unavailable: msg("Voice input unavailable"),
  "still-transcribing": msg("Still transcribing"),
  "language-unsupported": msg("Language unsupported"),
  "start-failed": msg("Couldn’t start"),
  interrupted: msg("Recording interrupted"),
  "finish-failed": msg("Couldn’t finish"),
  "transcription-failed": msg("Transcription failed"),
  "draft-changed": msg("Draft changed"),
  "no-speech": msg("No speech heard"),
  "microphone-failed": msg("Mic failed"),
  "microphone-disconnected": msg("Mic disconnected"),
};

export function VoiceInputErrorPill(props: {
  error: string | null;
  errorAction: "retry" | "settings" | null;
  errorCode?: VoiceInputErrorCode | undefined;
  disabled?: boolean;
  cancelShortcutLabel?: string | null;
  size?: "default" | "compact" | undefined;
  /** Holds its full width instead of sharing the row; see `VoiceInputPill`. */
  fit?: boolean | undefined;
  onRetry(): void;
  onDismiss(): void;
}) {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const message = props.error ?? gt`Voice input failed`;
  const openSettings = props.errorAction === "settings";
  const compact = props.size === "compact";
  const errorLabel = props.errorCode ? VOICE_ERROR_LABELS[props.errorCode] : undefined;
  const action = openSettings
    ? { label: gt`Open voice settings`, text: gt`Settings` }
    : props.errorCode === "transcription-failed"
      ? {
          label: gt`Retry transcription`,
          text: gt({ context: "verb, retries transcription" })`Retry`,
        }
      : { label: gt`Record again`, text: gt`Record again` };
  const quiet = props.errorCode === "no-speech";
  const ActionIcon = openSettings ? SettingsIcon : RotateCcwIcon;
  const runAction = () => {
    if (openSettings) {
      props.onDismiss();
      void navigate({ to: "/settings/voice" });
    } else {
      props.onRetry();
    }
  };
  return (
    <VoiceInputPill tone={quiet ? "default" : "error"} size={props.size} fit={props.fit}>
      <VoiceInputPillSlot size={props.size}>
        {quiet ? (
          <MicOffIcon aria-hidden className="size-3.5 text-muted-foreground" />
        ) : (
          <CircleAlertIcon aria-hidden className="size-3.5" />
        )}
      </VoiceInputPillSlot>
      <SharedTooltipTrigger
        render={
          <span
            tabIndex={0}
            role="status"
            aria-label={message}
            className={cn(
              "min-w-0 truncate rounded-sm pe-1 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              quiet ? "text-muted-foreground" : "font-medium",
            )}
          />
        }
        label={message}
      >
        {errorLabel ? m(errorLabel) : gt`Voice input failed`}
      </SharedTooltipTrigger>
      {props.errorAction ? (
        <>
          <Button
            type="button"
            size={compact ? "xs-pill" : "sm-pill"}
            variant="secondary"
            aria-label={action.label}
            disabled={props.disabled}
            onPointerDown={(event) => event.preventDefault()}
            onClick={runAction}
            className="ms-auto @max-md/composer-footer:hidden"
          >
            {action.text}
          </Button>
          {/* A narrow composer keeps the action as its icon, so the capsule leaves the model picker room. */}
          <SharedTooltipTrigger
            render={
              <Button
                type="button"
                size={compact ? "icon-xs-pill" : "icon-sm-pill"}
                variant="secondary"
                aria-label={action.label}
                disabled={props.disabled}
                onPointerDown={(event) => event.preventDefault()}
                onClick={runAction}
                className="ms-auto hidden @max-md/composer-footer:inline-flex"
              />
            }
            label={action.label}
          >
            <ActionIcon />
          </SharedTooltipTrigger>
        </>
      ) : null}
      {/* Silence is not a failure: its note clears itself, so it needs no dismiss. */}
      {quiet ? null : (
        <SharedTooltipTrigger
          render={
            <Button
              type="button"
              size={compact ? "icon-xs-pill" : "icon-sm-pill"}
              variant="ghost"
              aria-label={gt`Dismiss voice input error`}
              onPointerDown={(event) => event.preventDefault()}
              onClick={props.onDismiss}
              className={cn("shrink-0", !props.errorAction && "ms-auto")}
            >
              <XIcon />
            </Button>
          }
          label={
            props.cancelShortcutLabel
              ? gt`Dismiss (${{ shortcut: props.cancelShortcutLabel }})`
              : gt`Dismiss`
          }
        />
      )}
      {quiet && !props.errorAction ? <span aria-hidden className="w-1.5 shrink-0" /> : null}
    </VoiceInputPill>
  );
}
