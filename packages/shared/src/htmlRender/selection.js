import {
  createAssistantTextSelector,
  findAssistantCitationText,
} from "../assistantTextSelector.ts";
import {
  CLEAR_SELECTION_METHOD,
  HIGHLIGHT_CITATION_METHOD,
  SELECTION_CHANGED_METHOD,
} from "./protocol.ts";

const EXCLUDED_SELECTOR =
  "input, textarea, select, [hidden], [aria-hidden=true], script, style, template, noscript";
const BLOCK_SELECTOR =
  "address, article, aside, blockquote, dd, div, dl, dt, figcaption, figure, footer, h1, h2, h3, h4, h5, h6, header, hr, li, main, nav, ol, p, pre, section, table, td, th, tr, ul";
const HIGHLIGHT_NAME = "t3-assistant-citation";
const HIGHLIGHT_STYLE_ID = "t3-citation-style";
const HIGHLIGHT_OPACITY_VAR = "--assistant-citation-highlight-opacity";
const HIGHLIGHT_PEAK = 0.45;
const PULSE_MS = 650;
const HOLD_MS = 1575;
const FADE_MS = 450;
const TOTAL_MS = 1.5 * PULSE_MS + HOLD_MS + FADE_MS;
const MAX_SELECTION_TEXT_LENGTH = 8_000;
const INSTALLED_FLAG = "__t3HtmlRenderSelection";

function readDocumentText(root) {
  const parts = [];
  const chunks = [];
  let length = 0;
  let separator = false;

  const append = (node, text) => {
    if (separator && length > 0) {
      parts.push("\n");
      length += 1;
    }
    separator = false;
    chunks.push({ node, start: length, end: length + text.length });
    parts.push(text);
    length += text.length;
  };

  const visit = (node) => {
    if (node.nodeType === 3) {
      if (node.length > 0) append(node, node.data);
      return;
    }
    if (node.nodeType !== 1) return;
    if (node.matches(EXCLUDED_SELECTOR)) return;
    const block = node.matches(BLOCK_SELECTOR);
    if (block || node.tagName === "BR") separator = true;
    for (const child of node.childNodes) visit(child);
    if (block) separator = true;
  };

  visit(root);
  return { text: parts.join(""), chunks };
}

function rawTextOffset(text, normalizedOffset) {
  let offset = 0;
  for (const match of text.matchAll(/\s+|\S+/g)) {
    const whitespace = /\s/.test(match[0][0]);
    const length = whitespace ? 1 : match[0].length;
    if (normalizedOffset <= offset + length) {
      return (
        match.index +
        (whitespace && normalizedOffset > offset ? match[0].length : normalizedOffset - offset)
      );
    }
    offset += length;
  }
  return text.length;
}

function captureSelection() {
  const root = document.body;
  const selection = window.getSelection();
  if (!root || !selection || selection.isCollapsed || selection.rangeCount !== 1) return null;
  const range = selection.getRangeAt(0);
  if (range.collapsed || !root.contains(range.commonAncestorContainer)) return null;
  const stream = readDocumentText(root);
  let rawStart = null;
  let rawEnd = 0;
  for (const chunk of stream.chunks) {
    if (!range.intersectsNode(chunk.node)) continue;
    const start = range.startContainer === chunk.node ? range.startOffset : 0;
    const end = range.endContainer === chunk.node ? range.endOffset : chunk.end - chunk.start;
    if (start === end) continue;
    if (rawStart === null) rawStart = chunk.start + start;
    rawEnd = chunk.start + end;
  }
  if (rawStart === null) return null;
  const selector = createAssistantTextSelector(stream.text, rawStart, rawEnd);
  if (!selector) return null;
  const rect = range.getBoundingClientRect();
  if (rect.width <= 0 && rect.height <= 0) return null;
  const tooLong = selector.text.length > MAX_SELECTION_TEXT_LENGTH;
  const clampedSelector = tooLong
    ? createAssistantTextSelector(
        stream.text,
        rawStart,
        Math.min(rawEnd, rawStart + MAX_SELECTION_TEXT_LENGTH),
      )
    : selector;
  if (!clampedSelector) return null;
  return {
    selector: clampedSelector,
    tooLong,
    rect: {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom,
    },
  };
}

function ensureHighlightStyle() {
  if (document.getElementById(HIGHLIGHT_STYLE_ID)) return;
  const style = document.createElement("style");
  style.id = HIGHLIGHT_STYLE_ID;
  style.textContent = `::highlight(${HIGHLIGHT_NAME}){background-color:color-mix(in oklab,var(--primary) calc(var(${HIGHLIGHT_OPACITY_VAR},0)*100%),transparent)}`;
  (document.head ?? document.documentElement).appendChild(style);
}

function resolveSelectorRange(selector) {
  const root = document.body;
  if (!root) return null;
  const stream = readDocumentText(root);
  const match = findAssistantCitationText(stream.text, selector);
  if (!match) return null;
  const start = rawTextOffset(stream.text, match.start);
  const end = rawTextOffset(stream.text, match.end);
  const first = stream.chunks.find((chunk) => chunk.end > start);
  const last = stream.chunks.findLast((chunk) => chunk.start < end);
  if (!first || !last) return null;
  const range = document.createRange();
  range.setStart(first.node, Math.max(0, start - first.start));
  range.setEnd(last.node, Math.min(last.node.length, end - last.start));
  return range.collapsed ? null : range;
}

export function listenForSelections() {
  if (window[INSTALLED_FLAG]) return;
  window[INSTALLED_FLAG] = true;

  let pointerDown = false;
  let lastRelease = null;
  let postedSelection = false;
  let frame = null;
  let highlightAnimation = null;

  const post = (params) => {
    window.parent.postMessage({ jsonrpc: "2.0", method: SELECTION_CHANGED_METHOD, params }, "*");
  };

  const clearHighlight = () => {
    highlightAnimation?.cancel();
    highlightAnimation = null;
    if (window.CSS?.highlights) {
      window.CSS.highlights.delete(HIGHLIGHT_NAME);
    }
  };

  const applyHighlight = (selector) => {
    clearHighlight();
    if (!selector || !window.Highlight || !window.CSS?.highlights) return;
    ensureHighlightStyle();
    const range = resolveSelectorRange(selector);
    if (!range) return;
    const highlight = new window.Highlight(range);
    window.CSS.highlights.set(HIGHLIGHT_NAME, highlight);
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;
    const at = (ms) => ms / TOTAL_MS;
    const holdEnd = at(TOTAL_MS - FADE_MS);
    highlightAnimation = document.documentElement.animate(
      reduced
        ? [
            { offset: 0, [HIGHLIGHT_OPACITY_VAR]: HIGHLIGHT_PEAK },
            { offset: holdEnd, [HIGHLIGHT_OPACITY_VAR]: HIGHLIGHT_PEAK },
            { offset: 1, [HIGHLIGHT_OPACITY_VAR]: 0 },
          ]
        : [
            { offset: 0, [HIGHLIGHT_OPACITY_VAR]: 0 },
            { offset: at(PULSE_MS * 0.5), [HIGHLIGHT_OPACITY_VAR]: HIGHLIGHT_PEAK },
            { offset: at(PULSE_MS), [HIGHLIGHT_OPACITY_VAR]: 0 },
            { offset: at(PULSE_MS * 1.5), [HIGHLIGHT_OPACITY_VAR]: HIGHLIGHT_PEAK },
            { offset: holdEnd, [HIGHLIGHT_OPACITY_VAR]: HIGHLIGHT_PEAK },
            { offset: 1, [HIGHLIGHT_OPACITY_VAR]: 0 },
          ],
      { duration: TOTAL_MS, easing: "ease-in-out" },
    );
    highlightAnimation.finished.then(
      () => {
        if (window.CSS?.highlights?.get(HIGHLIGHT_NAME) === highlight) {
          window.CSS.highlights.delete(HIGHLIGHT_NAME);
        }
      },
      () => {},
    );
  };

  const flush = (release) => {
    frame = null;
    const captured = captureSelection();
    if (!captured) {
      if (postedSelection) {
        postedSelection = false;
        post(null);
      }
      return;
    }
    postedSelection = true;
    post({ ...captured, release });
  };

  const schedule = (useRelease) => {
    if (frame !== null) cancelAnimationFrame(frame);
    const release = useRelease ? lastRelease : null;
    lastRelease = null;
    frame = requestAnimationFrame(() => flush(release));
  };

  document.addEventListener(
    "pointerdown",
    (event) => {
      if (event.button !== 0) return;
      pointerDown = true;
      lastRelease = null;
      if (postedSelection) {
        postedSelection = false;
        post(null);
      }
    },
    true,
  );

  document.addEventListener(
    "pointerup",
    (event) => {
      if (event.button !== 0) return;
      pointerDown = false;
      lastRelease =
        event.pointerType !== "touch" && event.detail <= 1
          ? { x: event.clientX, y: event.clientY }
          : null;
      schedule(true);
    },
    true,
  );

  document.addEventListener("pointercancel", () => {
    pointerDown = false;
    lastRelease = null;
  });

  document.addEventListener("selectionchange", () => {
    if (pointerDown) return;
    schedule(false);
  });

  window.addEventListener(
    "scroll",
    () => {
      if (!postedSelection) return;
      schedule(false);
    },
    { capture: true, passive: true },
  );

  window.addEventListener("message", ({ source, data }) => {
    if (source !== window.parent || data?.jsonrpc !== "2.0") return;
    if (data.method === CLEAR_SELECTION_METHOD) {
      window.getSelection()?.removeAllRanges();
      postedSelection = false;
      post(null);
      return;
    }
    if (data.method === HIGHLIGHT_CITATION_METHOD) {
      applyHighlight(data.params?.selector ?? null);
    }
  });
}
