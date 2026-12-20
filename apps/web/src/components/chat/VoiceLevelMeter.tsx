import { useEffect, useRef } from "react";

import { cn } from "~/lib/utils";

export type VoiceLevelSource = {
  readonly subscribe: (listener: () => void) => () => void;
  readonly getHistory: () => Float32Array;
};

export type VoiceLevelMeterSize = "inline" | "capsule";

const METER_MIN_SCALE = 0.08;
const METER_FLOOR_DB = -55;
const METER_CEILING_DB = -12;
const TRAIL_TIME_CONSTANT_S = 0.22;
const PEAK_HOLD_MS = 900;
const PEAK_FALL_PER_S = 0.38;
const SETTLE_EPSILON = 0.004;

const METER_DIMENSIONS: Record<VoiceLevelMeterSize, { className: string; heightPx: number }> = {
  inline: { className: "h-[18px] w-[5px]", heightPx: 18 },
  capsule: { className: "h-4 w-1", heightPx: 16 },
};

function readNormalizedLevel(history: Float32Array): number {
  // The worklet reports RMS x 4; dB scaling keeps Chromium AGC startup overshoot from clipping.
  const rms = Math.max(0, history[history.length - 1] ?? 0) / 4;
  const db = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
  return Math.min(1, Math.max(0, (db - METER_FLOOR_DB) / (METER_CEILING_DB - METER_FLOOR_DB)));
}

function attachVoiceLevelMeter(
  track: HTMLElement,
  levelSource: VoiceLevelSource | null,
  options: { readonly size: VoiceLevelMeterSize; readonly live?: boolean },
): () => void {
  const doc = track.ownerDocument;
  const win = doc.defaultView;
  const heightPx = METER_DIMENSIONS[options.size].heightPx;
  const prefersReducedMotion = win?.matchMedia("(prefers-reduced-motion: reduce)").matches ?? false;
  const live = options.live ?? true;

  const trail = doc.createElement("span");
  trail.setAttribute("aria-hidden", "true");
  trail.className = "absolute inset-0 block origin-bottom";
  trail.style.backgroundColor = "color-mix(in srgb, var(--voice-meter) 38%, transparent)";
  trail.style.transform = `scaleY(${METER_MIN_SCALE})`;

  const fill = doc.createElement("span");
  fill.setAttribute("aria-hidden", "true");
  fill.className = "absolute inset-0 block origin-bottom";
  fill.style.backgroundColor = "var(--voice-meter)";
  fill.style.transform = `scaleY(${METER_MIN_SCALE})`;
  fill.style.opacity = "0.45";

  const peak = doc.createElement("span");
  peak.setAttribute("aria-hidden", "true");
  peak.className = "absolute inset-x-0 bottom-0 block h-px";
  peak.style.backgroundColor = "var(--voice-meter)";
  peak.style.opacity = "0";
  peak.style.transform = "translateY(0px)";

  track.replaceChildren(trail, fill, peak);

  if (!levelSource) return () => {};

  let currentLevel = 0;
  let trailLevel = 0;
  let peakLevel = 0;
  let peakHeldUntil = 0;
  let lastFrameAt = 0;
  let frameId: number | null = null;
  let disposed = false;

  const paint = () => {
    if (prefersReducedMotion) {
      fill.style.transform = "scaleY(0.55)";
      fill.style.opacity = String(0.4 + currentLevel * 0.6);
      trail.style.opacity = "0";
      peak.style.opacity = "0";
      return;
    }
    const barScale = METER_MIN_SCALE + currentLevel * (1 - METER_MIN_SCALE);
    const trailScale = METER_MIN_SCALE + trailLevel * (1 - METER_MIN_SCALE);
    fill.style.transform = `scaleY(${barScale.toFixed(3)})`;
    fill.style.opacity = String((0.42 + currentLevel * 0.58).toFixed(3));
    trail.style.transform = `scaleY(${trailScale.toFixed(3)})`;
    trail.style.opacity = trailLevel > currentLevel + SETTLE_EPSILON ? "1" : "0";
    if (peakLevel > SETTLE_EPSILON * 4) {
      const clampedY = Math.min(
        heightPx - 1,
        (METER_MIN_SCALE + peakLevel * (1 - METER_MIN_SCALE)) * heightPx,
      );
      peak.style.transform = `translateY(${(-clampedY).toFixed(2)}px)`;
      peak.style.opacity = String((0.45 + peakLevel * 0.55).toFixed(3));
    } else {
      peak.style.opacity = "0";
    }
  };

  const stepDecay = (now: number) => {
    frameId = null;
    if (disposed || prefersReducedMotion || !win) return;
    const dt = lastFrameAt > 0 ? Math.min(0.1, Math.max(0, (now - lastFrameAt) / 1_000)) : 0;
    lastFrameAt = now;

    if (trailLevel > currentLevel) {
      const factor = Math.exp(-dt / TRAIL_TIME_CONSTANT_S);
      trailLevel = currentLevel + (trailLevel - currentLevel) * factor;
      if (trailLevel - currentLevel < SETTLE_EPSILON) trailLevel = currentLevel;
    }
    if (peakLevel > currentLevel && now >= peakHeldUntil) {
      peakLevel = Math.max(currentLevel, peakLevel - PEAK_FALL_PER_S * dt);
      if (peakLevel - currentLevel < SETTLE_EPSILON) peakLevel = currentLevel;
    }
    paint();

    // Stop scheduling frames as soon as trail and peak settle back onto the live bar.
    if (trailLevel > currentLevel + SETTLE_EPSILON || peakLevel > currentLevel + SETTLE_EPSILON) {
      frameId = win.requestAnimationFrame(stepDecay);
    }
  };

  const scheduleDecay = () => {
    if (prefersReducedMotion || !live || !win || frameId !== null) return;
    if (trailLevel <= currentLevel + SETTLE_EPSILON && peakLevel <= currentLevel + SETTLE_EPSILON) {
      return;
    }
    lastFrameAt = win.performance.now();
    frameId = win.requestAnimationFrame(stepDecay);
  };

  const onLevel = () => {
    const now = win?.performance.now() ?? 0;
    const next = readNormalizedLevel(levelSource.getHistory());
    currentLevel = next;
    if (next >= trailLevel) trailLevel = next;
    if (next >= peakLevel) {
      peakLevel = next;
      peakHeldUntil = now + PEAK_HOLD_MS;
    }
    paint();
    scheduleDecay();
  };

  onLevel();
  const unsubscribe = live ? levelSource.subscribe(onLevel) : undefined;
  return () => {
    disposed = true;
    unsubscribe?.();
    if (frameId !== null && win) win.cancelAnimationFrame(frameId);
    frameId = null;
  };
}

/** Imperative single-channel meter widget shared by ProseMirror dictation carets. */
export function createVoiceLevelMeterElement(
  doc: Document,
  options: {
    readonly label: string;
    readonly markerKind: string;
    readonly levelSource: VoiceLevelSource | null;
    readonly flushStart?: boolean;
  },
): { readonly element: HTMLSpanElement; readonly cleanup: () => void } {
  const root = doc.createElement("span");
  root.dataset.dictationMarker = options.markerKind;
  root.setAttribute("role", "status");
  root.className = cn(
    options.flushStart ? "ms-0" : "ms-1.5",
    "inline-flex h-[18px] w-[5px] shrink-0 items-end align-text-bottom select-none",
  );

  const track = doc.createElement("span");
  track.setAttribute("aria-hidden", "true");
  track.className = "relative block h-full w-full overflow-hidden rounded-xs bg-foreground/11";

  const srLabel = doc.createElement("span");
  srLabel.className = "sr-only";
  srLabel.textContent = options.label;

  root.append(track, srLabel);
  const cleanup = attachVoiceLevelMeter(track, options.levelSource, { size: "inline", live: true });
  return { element: root, cleanup };
}

/** Single-channel Ableton-style meter: live bar, fast-decay trail, and peak-hold tick. */
export function VoiceLevelMeter(props: {
  readonly levelSource: VoiceLevelSource | null;
  readonly live?: boolean;
  readonly size?: VoiceLevelMeterSize;
  readonly className?: string;
}) {
  const { levelSource, live = true, size = "inline" } = props;
  const trackRef = useRef<HTMLSpanElement | null>(null);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drives imperative DOM transforms directly from microphone levels without React re-renders
  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    return attachVoiceLevelMeter(track, levelSource, { size, live });
  }, [levelSource, live, size]);

  return (
    <span
      ref={trackRef}
      aria-hidden="true"
      data-slot="voice-level-meter"
      className={cn(
        "relative block shrink-0 overflow-hidden rounded-xs bg-foreground/11",
        METER_DIMENSIONS[size].className,
        !live && "opacity-50",
        props.className,
      )}
    />
  );
}
