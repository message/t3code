import { convertRgbToHsl, parse, parseHex } from "culori/fn";
import { mSource, msg, T, useGT, useMessages } from "gt-react";
import { CheckIcon, CopyIcon, PipetteIcon } from "lucide-react";
import { memo, useEffect, useRef, useState } from "react";
import { useCopyToClipboard } from "../../hooks/useCopyToClipboard";
import { useFormattingLocale } from "../../i18n/I18nProvider";
import type { MessageResolver } from "../../i18n/messages";
import { isThemeColor, themeColorToHex, type ThemeColorRole } from "../../themePalette";
import { cn } from "../../lib/utils";
import { hexToHsv, hsvToHex, type HsvColor } from "../../lib/color";
import { Button } from "../ui/button";
import { ColorAlphaSlider, ColorHueSlider, ColorSaturationValuePlane } from "../ui/color-picker";
import { Input } from "../ui/input";
import { NumberField, NumberFieldGroup, NumberFieldInput } from "../ui/number-field";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { toastManager } from "../ui/toast";
import { Toggle, ToggleGroup } from "../ui/toggle-group";
import { commitNumberFieldOnEnter } from "./commitNumberFieldOnEnter";

const COLOR_FORMATS = ["HEX", "RGBA", "HSLA"] as const;
type ColorFormat = (typeof COLOR_FORMATS)[number];

// step is one wheel notch; coarse is Ctrl+wheel and Shift+arrows. digits is the precision typed
// or stepped values keep; a color read back from hex keeps more, so the fields show whole numbers.
const RGB_CHANNELS = [
  { id: "r", label: msg("Red"), max: 255, digits: 0, step: 1, coarse: 10 },
  { id: "g", label: msg("Green"), max: 255, digits: 0, step: 1, coarse: 10 },
  { id: "b", label: msg("Blue"), max: 255, digits: 0, step: 1, coarse: 10 },
  { id: "a", label: msg("Alpha"), max: 1, digits: 2, step: 0.01, coarse: 0.1 },
] as const;

const HSLA_CHANNELS = [
  { id: "h", label: msg("Hue"), max: 360, digits: 0, step: 1, coarse: 10 },
  { id: "s", label: msg("Saturation"), max: 100, digits: 0, step: 1, coarse: 10 },
  { id: "l", label: msg("Lightness"), max: 100, digits: 0, step: 1, coarse: 10 },
  { id: "a", label: msg("Alpha"), max: 1, digits: 2, step: 0.01, coarse: 0.1 },
] as const;

type PickerChannel = (typeof RGB_CHANNELS)[number] | (typeof HSLA_CHANNELS)[number];
type PickerHsl = { h: number; s: number; l: number };

type EyeDropperWindow = Window & {
  EyeDropper?: new () => {
    open(options: { signal: AbortSignal }): Promise<{ sRGBHex: string }>;
  };
};

function pickWindowPoint(controller: AbortController): Promise<{ x: number; y: number }> {
  const { signal } = controller;
  const overlay = document.createElement("div");
  overlay.className =
    "fixed inset-0 z-[1000] cursor-crosshair touch-none [-webkit-app-region:no-drag]";
  overlay.dataset.themeEditorPanel = "";
  overlay.dataset.themeColorSampler = "";

  return new Promise((resolve, reject) => {
    signal.addEventListener(
      "abort",
      () => {
        overlay.remove();
        reject(signal.reason);
      },
      { once: true },
    );
    window.addEventListener("blur", () => controller.abort(), { signal });
    overlay.addEventListener("pointerdown", (event) => event.preventDefault(), { signal });
    overlay.addEventListener(
      "click",
      (event) => {
        event.stopPropagation();
        resolve({ x: event.clientX / window.innerWidth, y: event.clientY / window.innerHeight });
      },
      { once: true, signal },
    );
    document.body.append(overlay);
  });
}

async function pixelImageToHex(dataUrl: string | null): Promise<string> {
  if (!dataUrl) throw new Error("The pixel capture is empty.");
  const image = new Image();
  image.src = dataUrl;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 1;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not read the pixel capture.");
  context.drawImage(image, 0, 0);
  const rgba = context.getImageData(0, 0, 1, 1).data;
  return `#${rgba.slice(0, 3).reduce((hex, channel) => hex + channel.toString(16).padStart(2, "0"), "")}`;
}

// Resolves null when the user cancels; throws only on a real capture failure.
// Kept outside the component because React Compiler cannot lower try/finally.
async function samplePixelHex(
  controller: AbortController,
  captureThemePixel: ((point: { x: number; y: number }) => Promise<string | null>) | undefined,
  EyeDropper: EyeDropperWindow["EyeDropper"],
): Promise<string | null> {
  try {
    let hex: string;
    if (captureThemePixel) {
      const point = await pickWindowPoint(controller);
      hex = await pixelImageToHex(await captureThemePixel(point));
    } else if (EyeDropper) {
      // The native picker snapshots the screen when it opens, so wait until the highlight
      // overlays hidden by the sampling state are no longer painted.
      await new Promise<void>((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
      );
      controller.signal.throwIfAborted();
      hex = (await new EyeDropper().open({ signal: controller.signal })).sRGBHex;
    } else {
      return null;
    }
    return controller.signal.aborted ? null : hex;
  } catch (error) {
    if (
      controller.signal.aborted ||
      (error instanceof DOMException && error.name === "AbortError")
    ) {
      return null;
    }
    throw error;
  } finally {
    controller.abort();
  }
}

const THEME_ROLE_LABELS: Partial<Record<ThemeColorRole, string>> = {
  canvas: msg("Background"),
  toolbar: msg("Toolbar background"),
  toolbarForeground: msg("Toolbar text"),
  toolbarBorder: msg("Toolbar border"),
  toolbarControl: msg("Toolbar control"),
  toolbarControlForeground: msg("Toolbar control text"),
  toolbarControlHover: msg("Toolbar control hover"),
  accent: msg("Accent color"),
  errorForeground: msg("Error text"),
  errorSurface: msg("Error background"),
  warningForeground: msg("Warning text"),
  warningSurface: msg("Warning background"),
  updateForeground: msg("Update text"),
  updateSurface: msg("Update background"),
};

export function getThemeRoleLabel(
  role: ThemeColorRole,
  resolve: MessageResolver = mSource,
): string {
  const label = THEME_ROLE_LABELS[role];
  if (label) return resolve(label);
  return role.replace(/([A-Z])/g, " $1").replace(/^./, (character) => character.toUpperCase());
}

function themeRgbToColor(value: string): string | null {
  const normalized = value
    .trim()
    .replace(/^rgba?\(\s*/i, "")
    .replace(/\s*\)$/, "");
  const [r, g, b, a = 1, ...extra] = normalized
    .split(/[,\s/]+/)
    .filter(Boolean)
    .map(Number);
  const channels = [r, g, b];
  if (
    extra.length > 0 ||
    channels.some((channel) => !Number.isInteger(channel) || channel! < 0 || channel! > 255) ||
    !(a >= 0 && a <= 1)
  ) {
    return null;
  }

  return withPickerAlpha(rgbChannelsToHex(channels as number[]), a);
}

function rgbChannelsToHex(channels: readonly number[]) {
  return `#${channels.map((channel) => Math.round(channel).toString(16).padStart(2, "0")).join("")}`;
}

function isShortHexColor(value: string): boolean {
  return /^#[0-9a-f]{3,4}$/i.test(value.trim());
}

function themeHexToRgb(hex: string) {
  const numeric = Number.parseInt(hex.slice(1, 7), 16);
  return [numeric >> 16, (numeric >> 8) & 255, numeric & 255] as const;
}

function pickerAlpha(value: string, hex: string): number {
  const alpha = parse(value)?.alpha ?? parseHex(hex)?.alpha ?? 1;
  return Math.min(1, Math.max(0, alpha));
}

function withPickerAlpha(hex: string, alpha: number): string {
  return alpha === 1 ? hex : `rgb(${themeHexToRgb(hex).join(" ")} / ${alpha})`;
}

function getPickerHsl(hex: string, hue: number): PickerHsl {
  const [r, g, b] = themeHexToRgb(hex);
  const { s, l } = convertRgbToHsl({ r: r / 255, g: g / 255, b: b / 255 });
  return { h: hue, s: s * 100, l: l * 100 };
}

// Greys carry no hue, and hex-to-HSV reports red; keep the last hue (or a calm blue) instead.
function hexToPickerHsv(hex: string, fallbackHue: number): HsvColor {
  const color = hexToHsv(hex);
  return color.s === 0 ? { ...color, h: fallbackHue } : color;
}

function parsePickerColor(value: string, format: ColorFormat): string | null {
  const input = value.trim().toLowerCase();
  switch (format) {
    case "HEX":
      return /^#(?:[0-9a-f]{6}|[0-9a-f]{8})$/.test(input) ? input : null;
    case "RGBA":
      return themeRgbToColor(input);
    case "HSLA":
      return /^hsla?\(.+\)$/.test(input) ? input : null;
  }
}

// Local state updates immediately for a smooth thumb; the parent commit
// (which can regenerate a whole guided palette) is batched to one call per
// animation frame. The popover flushes it on close, the drag surfaces on
// release, and the picker on unmount, so the final frame is never lost.
function createFrameCommitter() {
  let pending: { readonly color: string; readonly commit: (color: string) => void } | null = null;
  let frame: number | null = null;
  const flush = () => {
    if (frame !== null) {
      cancelAnimationFrame(frame);
      frame = null;
    }
    const next = pending;
    pending = null;
    next?.commit(next.color);
  };
  return {
    schedule(color: string, commit: (color: string) => void) {
      pending = { color, commit };
      if (frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        flush();
      });
    },
    flush,
  };
}

type FrameCommitter = ReturnType<typeof createFrameCommitter>;

const WHEEL_NOTCH = 100;
const NEUTRAL_HUE = 210;

function roundTo(value: number, digits: number) {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

// Whole numbers in the fields, like Chrome's picker; the copied CSS keeps the stored precision.
function formatPickerCss(
  format: ColorFormat,
  hex: string,
  rgb: { r: number; g: number; b: number },
  hsla: PickerHsl & { a: number },
): string {
  const a = roundTo(hsla.a, 2);
  const alpha = a === 1 ? "" : ` / ${a}`;
  switch (format) {
    case "HEX":
      return hex;
    case "RGBA":
      return `rgb(${rgb.r} ${rgb.g} ${rgb.b}${alpha})`;
    case "HSLA":
      return `hsl(${roundTo(hsla.h, 1)} ${roundTo(hsla.s, 1)}% ${roundTo(hsla.l, 1)}%${alpha})`;
  }
}

function PickerChannelField({
  roleLabel,
  channel,
  value,
  onChange,
}: {
  roleLabel: string;
  channel: PickerChannel;
  value: number;
  onChange: (value: number) => void;
}) {
  const gt = useGT();
  const messages = useMessages();
  const locale = useFormattingLocale();
  const [isEmpty, setIsEmpty] = useState(false);
  const channelLabel = messages(channel.label);

  // A native non-passive listener: React's onWheel is passive, so it could not stop the
  // popover scrolling or Ctrl+wheel zooming the page.
  const wheelRef = (element: HTMLDivElement | null) => {
    if (!element) return;
    let travel = 0;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      travel += event.deltaMode === 0 ? event.deltaY : Math.sign(event.deltaY) * WHEEL_NOTCH;
      const notches = Math.trunc(travel / WHEEL_NOTCH);
      if (notches === 0) return;
      travel -= notches * WHEEL_NOTCH;
      const size = event.ctrlKey ? channel.coarse : channel.step;
      const next = Math.min(channel.max, Math.max(0, value - notches * size));
      if (next !== value) onChange(roundTo(next, channel.digits));
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  };

  return (
    <div ref={wheelRef} className="grid min-w-0 justify-items-center gap-1">
      <NumberField
        format={{ maximumFractionDigits: channel.digits }}
        locale={locale}
        min={0}
        max={channel.max}
        size="sm"
        step={channel.step}
        smallStep={channel.step}
        largeStep={channel.coarse}
        value={isEmpty ? null : value}
        onValueChange={(next) => {
          setIsEmpty(next === null);
          if (next !== null) onChange(roundTo(next, channel.digits));
        }}
        onValueCommitted={() => setIsEmpty(false)}
      >
        <NumberFieldGroup>
          <NumberFieldInput
            aria-label={gt`${{ roleLabel }} ${{ channelLabel }}`}
            onFocus={(event) => event.currentTarget.select()}
            onKeyDown={commitNumberFieldOnEnter}
          />
        </NumberFieldGroup>
      </NumberField>
      <span aria-hidden className="text-2xs font-medium text-muted-foreground">
        {channel.id === "s" || channel.id === "l"
          ? `${channel.id.toUpperCase()} %`
          : channel.id.toUpperCase()}
      </span>
    </div>
  );
}

function ThemeColorPickerPanel({
  label,
  value,
  committer,
  onChange,
  onPickPixel,
  opaque,
}: {
  label: string;
  value: string;
  committer: FrameCommitter;
  onChange: (value: string) => void;
  onPickPixel: (() => void) | undefined;
  opaque: boolean;
}) {
  const gt = useGT();
  const { copyToClipboard, isCopied } = useCopyToClipboard({
    onError: () => toastManager.add({ type: "error", title: gt`Could not copy the color` }),
  });
  const hexValue = themeColorToHex(value) ?? "#000000";
  const normalizedValue = hexValue.slice(0, 7);
  const alpha = pickerAlpha(value, hexValue);
  const [hsv, setHsv] = useState(() => hexToPickerHsv(normalizedValue, NEUTRAL_HUE));
  const [format, setFormat] = useState<ColorFormat>("HEX");
  const [draft, setDraft] = useState<string | null>(null);
  const [editedHsl, setEditedHsl] = useState<PickerHsl | null>(null);
  const [syncedValue, setSyncedValue] = useState(normalizedValue);
  const currentColor = hsvToHex(hsv.h, hsv.s, hsv.v);
  const currentHex = currentColor + hexValue.slice(7);

  if (syncedValue !== normalizedValue) {
    setSyncedValue(normalizedValue);
    // Preserve hue/saturation for echoed changes; hex-to-HSV loses them for greys, white, and black.
    if (currentColor !== normalizedValue) {
      setHsv(hexToPickerHsv(normalizedValue, hsv.h));
      setEditedHsl(null);
    }
  }

  const commitHsv = (nextHsv: HsvColor) => {
    setHsv(nextHsv);
    const nextColor = hsvToHex(nextHsv.h, nextHsv.s, nextHsv.v);
    setDraft(null);
    setEditedHsl(null);
    committer.schedule(withPickerAlpha(nextColor, alpha), onChange);
  };

  const commitColor = (nextColor: string, hex: string, hsl: PickerHsl | null = null) => {
    const nextHsv = hexToPickerHsv(hex.slice(0, 7), hsv.h);
    setHsv(hsl ? { ...nextHsv, h: hsl.h } : nextHsv);
    setEditedHsl(hsl);
    // Our own commit echoes back as this hex; without this the sync below re-derives hue,
    // saturation and lightness from the rounded hex and the fields drift.
    setSyncedValue(hex.slice(0, 7));
    committer.flush();
    onChange(nextColor);
  };

  const commitTextColor = (nextValue: string): boolean => {
    const nextColor = parsePickerColor(nextValue, format);
    if (!nextColor) return false;
    const hex = format === "HEX" ? nextColor : themeColorToHex(nextColor);
    if (!hex) return false;
    commitColor(
      format !== "HSLA" && hex.length === 7 ? withPickerAlpha(hex, alpha) : nextColor,
      hex,
    );
    return true;
  };

  const [r, g, b] = themeHexToRgb(currentHex);
  const rgb = { r, g, b };
  const hsla = { ...(editedHsl ?? getPickerHsl(currentHex, hsv.h)), a: alpha };
  const channels =
    format === "RGBA"
      ? RGB_CHANNELS.map((channel) => ({
          channel,
          value: { ...rgb, a: alpha }[channel.id],
          onChange(next: number) {
            const nextRgb = { ...rgb, a: alpha, [channel.id]: next };
            const hex = rgbChannelsToHex([nextRgb.r, nextRgb.g, nextRgb.b]);
            commitColor(withPickerAlpha(hex, nextRgb.a), hex);
          },
        }))
      : HSLA_CHANNELS.map((channel) => ({
          channel,
          value: hsla[channel.id],
          onChange(next: number) {
            const { a, ...hsl } = { ...hsla, [channel.id]: next };
            const color = `hsl(${hsl.h} ${hsl.s}% ${hsl.l}% / ${a})`;
            const hex = themeColorToHex(color);
            if (hex) commitColor(color, hex, hsl);
          },
        }));

  const pickPixelLabel = gt`Sample a pixel`;
  const copyLabel = gt`Copy ${{ format }} as CSS`;
  const cssValue = formatPickerCss(format, currentHex, rgb, hsla);

  return (
    <div className="w-80 max-w-[calc(100vw-2rem)]">
      <div className="flex items-center justify-between border-b border-border/70 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate text-xs font-semibold text-foreground">{label}</p>
          <p className="text-2xs text-muted-foreground">
            <T>Choose a color</T>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {onPickPixel && (
            <SharedTooltipTrigger
              label={pickPixelLabel}
              render={
                <Button
                  aria-label={pickPixelLabel}
                  onClick={onPickPixel}
                  size="icon-sm"
                  variant="ghost"
                >
                  <PipetteIcon />
                </Button>
              }
            />
          )}
          <span
            className="size-7 shrink-0 rounded-full shadow-sm"
            style={{ backgroundColor: currentHex }}
          />
        </div>
      </div>
      <div className="grid gap-3 px-3 pb-3 pt-3">
        <ColorSaturationValuePlane
          label={label}
          value={hsv}
          onChange={commitHsv}
          onInteractionEnd={committer.flush}
        />
        <ColorHueSlider
          label={gt`${{ label }} hue`}
          value={hsv.h}
          onChange={(h) => commitHsv({ ...hsv, h })}
          onInteractionEnd={committer.flush}
        />
        {!opaque && (
          <ColorAlphaSlider
            label={gt`${{ label }} opacity`}
            value={alpha}
            color={currentColor}
            onChange={(nextAlpha) =>
              committer.schedule(withPickerAlpha(currentColor, nextAlpha), onChange)
            }
            onInteractionEnd={committer.flush}
          />
        )}
        <div className="grid gap-1.5">
          <ToggleGroup
            aria-label={gt`Color format`}
            value={[format]}
            onValueChange={(next) => {
              const nextFormat = COLOR_FORMATS.find((format) => format === next[0]);
              if (!nextFormat) return;
              setDraft(null);
              setFormat(nextFormat);
            }}
          >
            {COLOR_FORMATS.map((format) => (
              <Toggle key={format} value={format}>
                {format}
              </Toggle>
            ))}
          </ToggleGroup>
          <div className="flex items-start gap-2">
            {format === "HEX" ? (
              <div className="min-w-0 flex-1">
                <Input
                  aria-label={gt`${{ label }} picker ${{ format }} value`}
                  font="mono"
                  nativeInput
                  onBlur={() => setDraft(null)}
                  onChange={(event) => {
                    const nextValue = event.currentTarget.value;
                    setDraft(nextValue);
                    commitTextColor(nextValue);
                  }}
                  onFocus={(event) => event.currentTarget.select()}
                  size="sm"
                  spellCheck={false}
                  value={draft ?? currentHex}
                />
              </div>
            ) : (
              <div
                className={cn("grid min-w-0 flex-1 gap-2", opaque ? "grid-cols-3" : "grid-cols-4")}
                onPasteCapture={(event) => {
                  if (commitTextColor(event.clipboardData.getData("text"))) event.preventDefault();
                }}
              >
                {channels
                  .filter(({ channel }) => !opaque || channel.id !== "a")
                  .map(({ channel, value, onChange }) => (
                    <PickerChannelField
                      key={channel.id}
                      roleLabel={label}
                      channel={channel}
                      value={value}
                      onChange={onChange}
                    />
                  ))}
              </div>
            )}
            <SharedTooltipTrigger
              label={copyLabel}
              render={
                <Button
                  aria-label={copyLabel}
                  onClick={() => copyToClipboard(cssValue, undefined)}
                  size="icon-sm"
                  variant="ghost"
                >
                  {isCopied ? <CheckIcon /> : <CopyIcon />}
                </Button>
              }
            />
          </div>
        </div>
      </div>
    </div>
  );
}

function ThemeColorPicker({
  label,
  value,
  onChange,
  onEditStart,
  onEditCancel,
  onInteract,
  opaque,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onEditStart?: () => void;
  onEditCancel?: () => void;
  onInteract?: () => void;
  opaque: boolean;
}) {
  const gt = useGT();
  const [committer] = useState(createFrameCommitter);
  const [isSampling, setIsSampling] = useState(false);
  const eyeDropperRef = useRef<AbortController | null>(null);
  const EyeDropper = (window as EyeDropperWindow).EyeDropper;
  // Electron on Linux exposes EyeDropper but cancels before the selection UI opens.
  const captureThemePixel = window.desktopBridge?.captureThemePixel;
  // Escape reverts the edit, so commits after it (the pending frame flushed on close, or a drag
  // still firing through the exit animation) are dropped instead of landing on the restored colors.
  const cancelledRef = useRef(false);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- releases picker interactions when the editor unmounts without closing the popover
  useEffect(() => {
    return () => {
      eyeDropperRef.current?.abort();
      eyeDropperRef.current = null;
      committer.flush();
    };
  }, [committer]);

  const pickPixel = async () => {
    if ((!captureThemePixel && !EyeDropper) || eyeDropperRef.current) return;
    const controller = new AbortController();
    eyeDropperRef.current = controller;
    setIsSampling(true);
    let hex: string | null = null;
    let failed = false;
    try {
      hex = await samplePixelHex(controller, captureThemePixel, EyeDropper);
    } catch {
      failed = true;
    }
    if (hex) {
      committer.flush();
      onChange(withPickerAlpha(hex, pickerAlpha(value, themeColorToHex(value) ?? "#000000")));
    }
    if (failed) toastManager.add({ type: "error", title: gt`Could not sample a pixel` });
    if (eyeDropperRef.current === controller) {
      eyeDropperRef.current = null;
      setIsSampling(false);
    }
  };
  return (
    <Popover
      onOpenChange={(open, eventDetails) => {
        // Base UI's dismiss skips composing keys but not a bare keyCode 229 from an IME.
        if (
          !open &&
          eventDetails.reason === "escape-key" &&
          eventDetails.event instanceof KeyboardEvent &&
          eventDetails.event.keyCode === 229
        ) {
          return eventDetails.cancel();
        }
        const isEscape = !open && eventDetails.reason === "escape-key";
        if (isEscape && eyeDropperRef.current) {
          eyeDropperRef.current.abort();
          return eventDetails.cancel();
        }
        if (
          !open &&
          captureThemePixel &&
          eyeDropperRef.current &&
          eventDetails.reason === "outside-press"
        ) {
          return eventDetails.cancel();
        }
        cancelledRef.current = isEscape;
        if (open) {
          onEditStart?.();
          return;
        }
        eyeDropperRef.current?.abort();
        eyeDropperRef.current = null;
        setIsSampling(false);
        committer.flush();
        if (cancelledRef.current) onEditCancel?.();
      }}
    >
      <SharedTooltipTrigger
        render={
          <PopoverTrigger
            render={
              <button
                aria-label={gt`Choose ${{ label }} color`}
                className="relative flex size-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-foreground/30 transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-ring"
                onFocus={onInteract}
                onPointerDown={onInteract}
                type="button"
              >
                <span
                  className="absolute inset-0 rounded-full shadow-sm"
                  style={{ backgroundColor: value }}
                />
              </button>
            }
          />
        }
        label={gt`Choose ${{ label }} color`}
      />
      <PopoverPopup
        align="end"
        data-theme-color-sampling={isSampling ? "" : undefined}
        padding="none"
        data-theme-editor-panel=""
        side="bottom"
        sideOffset={10}
      >
        <ThemeColorPickerPanel
          committer={committer}
          label={label}
          onChange={(nextValue) => {
            if (!cancelledRef.current) onChange(nextValue);
          }}
          onPickPixel={captureThemePixel || EyeDropper ? pickPixel : undefined}
          opaque={opaque}
          value={value}
        />
      </PopoverPopup>
    </Popover>
  );
}

export function ThemeColorValue({
  label,
  inputId,
  value,
  onChange,
  onEditStart,
  onEditCancel,
  onSelect,
  opaque = false,
}: {
  label: string;
  inputId: string;
  value: string;
  onChange: (value: string) => void;
  onEditStart: () => void;
  onEditCancel: () => void;
  onSelect?: (() => void) | undefined;
  opaque?: boolean;
}) {
  const gt = useGT();
  const isColorValue = isThemeColor(value);
  const swatchValue = isColorValue ? value : "#000000";
  const editorValue = value.trim().toLowerCase().startsWith("oklch(")
    ? (themeColorToHex(value) ?? value)
    : value;
  // While focused the input shows the typed text, not the committed value: a guided palette
  // rewrites the committed color, and echoing that mid-edit would replace the user's keystrokes.
  const [hexDraft, setHexDraft] = useState<string | null>(null);
  const hexText = hexDraft ?? editorValue;

  return (
    <div className="ml-auto flex shrink-0 items-center gap-2">
      <ThemeColorPicker
        label={label}
        onChange={onChange}
        onEditCancel={onEditCancel}
        onEditStart={onEditStart}
        onInteract={() => onSelect?.()}
        opaque={opaque}
        value={swatchValue}
      />
      <Input
        aria-invalid={!isThemeColor(hexText)}
        aria-label={gt`${{ label }} hex value`}
        className="w-28 shrink-0"
        font="mono"
        id={inputId}
        nativeInput
        onBlur={() => {
          if (hexDraft !== null && isShortHexColor(hexDraft)) onChange(hexDraft);
          setHexDraft(null);
        }}
        onChange={(event) => {
          const nextValue = event.currentTarget.value;
          setHexDraft(nextValue);
          // Shorthand is usually a longer hex mid-deletion, so commit it on blur instead.
          if (!isShortHexColor(nextValue)) onChange(nextValue);
        }}
        onFocus={() => {
          setHexDraft(editorValue);
          onSelect?.();
        }}
        onPointerDown={onSelect}
        size="compact"
        value={hexText}
      />
    </div>
  );
}

export const ThemeColorField = memo(function ThemeColorField({
  role,
  value,
  onChange,
  onEditStart,
  onEditCancel,
  onSelect,
  onToggleSelected,
  selected = false,
  label: customLabel,
}: {
  role: ThemeColorRole;
  value: string;
  onChange: (role: ThemeColorRole, value: string) => void;
  onEditStart?: (role: ThemeColorRole) => void;
  onEditCancel?: (role: ThemeColorRole) => void;
  onSelect?: (role: ThemeColorRole) => void;
  onToggleSelected?: (role: ThemeColorRole) => void;
  selected?: boolean;
  label?: string;
}) {
  const gt = useGT();
  const messages = useMessages();
  const label = customLabel ?? getThemeRoleLabel(role, messages);

  return (
    <div
      className={cn(
        "flex min-h-11 min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 transition-[background-color,box-shadow]",
        selected && "bg-accent/60 inset-ring inset-ring-ring",
      )}
      data-theme-color-role={role}
    >
      <SharedTooltipTrigger
        render={
          <button
            aria-label={selected ? gt`Hide ${{ label }} usage` : gt`Show ${{ label }} usage`}
            aria-pressed={selected}
            className="flex min-w-0 flex-1 cursor-pointer items-center rounded-md text-left text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
            onClick={() => onToggleSelected?.(role)}
            type="button"
          >
            <span className="min-w-0 flex-1 truncate">{label}</span>
          </button>
        }
        label={selected ? gt`Hide where ${{ label }} is used` : gt`Show where ${{ label }} is used`}
      />
      <ThemeColorValue
        label={label}
        inputId={`${role}-hex`}
        onChange={(nextValue) => onChange(role, nextValue)}
        onEditCancel={() => onEditCancel?.(role)}
        onEditStart={() => onEditStart?.(role)}
        onSelect={() => onSelect?.(role)}
        value={value}
      />
    </div>
  );
});
