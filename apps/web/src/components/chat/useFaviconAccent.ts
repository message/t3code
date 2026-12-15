import { useEffect, useState } from "react";

const SAMPLE_SIZE = 16;
const MIN_SATURATED_WEIGHT = 2;

/** The saturation-weighted average colour of an image, or null for grey, blank or unreadable ones. */
function sampleAccent(image: HTMLImageElement): string | null {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SAMPLE_SIZE;
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(image, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const { data } = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  let r = 0;
  let g = 0;
  let b = 0;
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    const max = Math.max(data[i]!, data[i + 1]!, data[i + 2]!);
    const min = Math.min(data[i]!, data[i + 1]!, data[i + 2]!);
    const weight = (data[i + 3]! / 255) * (max === 0 ? 0 : (max - min) / max);
    r += data[i]! * weight;
    g += data[i + 1]! * weight;
    b += data[i + 2]! * weight;
    total += weight;
  }
  if (total < MIN_SATURATED_WEIGHT) return null;
  return `rgb(${Math.round(r / total)} ${Math.round(g / total)} ${Math.round(b / total)})`;
}

export function useFaviconAccent(src: string | null): string | null {
  const [accent, setAccent] = useState<{ src: string; color: string | null } | null>(null);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- decoding an image is external async work
  useEffect(() => {
    if (!src) return;
    let cancelled = false;
    const image = new Image();
    // A cross-origin icon without CORS headers fails to load; the caller falls back to the hash colour.
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (!cancelled) setAccent({ src, color: sampleAccent(image) });
    };
    image.onerror = () => {
      if (!cancelled) setAccent({ src, color: null });
    };
    image.src = src;
    return () => {
      cancelled = true;
    };
  }, [src]);
  return accent?.src === src ? accent.color : null;
}
