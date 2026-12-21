import {
  ASSISTANT_CITATION_MAX_MARKDOWN_LENGTH,
  ASSISTANT_CITATION_MAX_TEXT_LENGTH,
  EnvironmentId,
  MessageId,
  ThreadId,
  type AssistantCitation,
} from "@t3tools/contracts";

import {
  chatMarkdownClipboardPayload,
  MARKDOWN_CHROME_SELECTOR,
  mathWrapperOf,
  serializeCodeBlockToMarkdown,
} from "@t3tools/shared/markdownClipboard";

export {
  createAssistantTextSelector,
  findAssistantCitationText,
} from "@t3tools/shared/assistantCitations";
import {
  createAssistantTextSelector,
  findAssistantCitationText,
  splitsSurrogatePair,
  type AssistantTextSelector,
} from "@t3tools/shared/assistantCitations";
export type { AssistantTextSelector } from "@t3tools/shared/assistantCitations";

export type AssistantCitationSourceAnchor = {
  source: HTMLElement;
  range: Range;
  viewport: HTMLElement;
  /** Where Cite was clicked, relative to `source`. */
  clickedAt?: { x: number; y: number };
  /** Screen rect for selections inside an opaque-origin iframe where host ranges have no text rects. */
  rect?: DOMRect;
};

/**
 * Quotes a rendered image or video of a response by its Markdown source, which is what the
 * provider needs to tell which one is meant. Null outside a response.
 */
export function captureAssistantMediaCitation(
  element: Element,
): { citation: AssistantCitation; sourceAnchor: AssistantCitationSourceAnchor } | null {
  const media = element.closest<HTMLElement>("[data-markdown-copy]");
  const source = media?.closest<HTMLElement>("[data-assistant-citation-source]");
  const viewport = source?.closest<HTMLElement>("[data-assistant-citation-viewport]");
  const text = media?.dataset.markdownCopy;
  const {
    assistantCitationSource: messageId,
    assistantCitationEnvironment: environmentId,
    assistantCitationThread: threadId,
  } = source?.dataset ?? {};
  if (!media || !source || !viewport || !messageId || !environmentId || !threadId) return null;
  // An inline data: image can outgrow a citation.
  if (!text?.startsWith("![") || text.length > ASSISTANT_CITATION_MAX_TEXT_LENGTH) return null;
  const range = source.ownerDocument.createRange();
  range.selectNode(media);
  return {
    citation: {
      version: 1,
      environmentId: EnvironmentId.make(environmentId),
      threadId: ThreadId.make(threadId),
      messageId: MessageId.make(messageId),
      text,
      start: 0,
      end: text.length,
      prefix: "",
      suffix: "",
    },
    sourceAnchor: { source, range, viewport },
  };
}

export function findAssistantCitationSourceAnchor(
  document: Document,
  citation: AssistantCitation,
): AssistantCitationSourceAnchor | null {
  const source = [
    ...document.querySelectorAll<HTMLElement>("[data-assistant-citation-source]"),
  ].find(
    (element) =>
      element.dataset.assistantCitationSource === citation.messageId &&
      element.dataset.assistantCitationEnvironment === citation.environmentId &&
      element.dataset.assistantCitationThread === citation.threadId,
  );
  const viewport = source?.closest<HTMLElement>("[data-assistant-citation-viewport]");
  if (!source || !viewport) return null;
  const range = resolveAssistantCitationRange(source, citation);
  return range ? { source, range, viewport } : null;
}

const CONTROL_SELECTOR = "button, input, textarea, select, [role=button], [contenteditable]";
const EXCLUDED_SELECTOR = `${CONTROL_SELECTOR}, ${MARKDOWN_CHROME_SELECTOR}, [hidden], [aria-hidden=true], script, style, template, noscript, svg`;
const BLOCK_SELECTOR =
  "address, article, aside, blockquote, dd, div, dl, dt, figcaption, figure, footer, h1, h2, h3, h4, h5, h6, header, hr, li, main, nav, ol, p, pre, section, table, td, th, tr, ul";

/** A text node, or a whole rendered formula standing for its TeX. */
type TextChunk = { node: Text | Element; start: number; end: number };

const isText = (node: Node): node is Text => node.nodeType === 3;

function readAssistantText(root: HTMLElement) {
  const parts: string[] = [];
  const chunks: TextChunk[] = [];
  let length = 0;
  let separator = false;

  const append = (node: Text | Element, text: string) => {
    if (separator && length > 0) {
      parts.push("\n");
      length += 1;
    }
    separator = false;
    chunks.push({ node, start: length, end: length + text.length });
    parts.push(text);
    length += text.length;
  };

  const visit = (node: Node) => {
    if (node.nodeType === 3) {
      const text = node as Text;
      if (text.length > 0) append(text, text.data);
      return;
    }
    if (node.nodeType !== 1) return;
    const element = node as Element;
    if (element.matches(EXCLUDED_SELECTOR)) return;
    const block = element.matches(BLOCK_SELECTOR);
    if (block || element.tagName === "BR") separator = true;
    if (element.matches("[data-markdown-math]")) {
      append(element, element.getAttribute("data-markdown-copy")?.trim() ?? "");
    } else {
      for (const child of element.childNodes) visit(child);
    }
    if (block) separator = true;
  };

  visit(root);
  return { text: parts.join(""), chunks };
}

function excludedAncestor(node: Node): Element | null {
  const element = node.nodeType === 1 ? (node as Element) : node.parentElement;
  return element?.closest(EXCLUDED_SELECTOR) ?? null;
}

function isUsableRange(root: HTMLElement, range: Range): boolean {
  if (
    range.collapsed ||
    !root.contains(range.startContainer) ||
    !root.contains(range.endContainer) ||
    excludedAncestor(range.startContainer) !== null ||
    excludedAncestor(range.endContainer) !== null
  ) {
    return false;
  }
  return true;
}

function isUnselectable(text: Text): boolean {
  const element = mathWrapperOf(text.parentElement) ?? text.parentElement;
  if (element?.closest(MARKDOWN_CHROME_SELECTOR)) return true;
  const view = element?.ownerDocument?.defaultView;
  return !!element && !!view && view.getComputedStyle(element).userSelect === "none";
}

function selectedTextBoundary(range: Range, node: Node, last: boolean): Text | null {
  if (!range.intersectsNode(node)) return null;
  if (node.nodeType === 3) {
    const text = node as Text;
    const start = node === range.startContainer ? range.startOffset : 0;
    const end = node === range.endContainer ? range.endOffset : text.length;
    // Triple-click ranges include unselected text from unselectable rows and the next response.
    return start < end && !isUnselectable(text) ? text : null;
  }
  for (
    let child = last ? node.lastChild : node.firstChild;
    child !== null;
    child = last ? child.previousSibling : child.nextSibling
  ) {
    const boundary = selectedTextBoundary(range, child, last);
    if (boundary !== null) return boundary;
  }
  return null;
}

type AssistantQuote = AssistantTextSelector & { markdown?: string };

/** `markdown` for a quote of `text`, unless it would show nothing the text does not. */
function quoteFormatting(text: string, markdown: string): { markdown?: string } {
  return markdown.replace(/\n{2,}/g, "\n") === text ||
    markdown.length > ASSISTANT_CITATION_MAX_MARKDOWN_LENGTH
    ? {}
    : { markdown };
}

/** The formatting of a captured selection, read from the rendered response. */
export function assistantQuoteFormatting(text: string, range: Range): { markdown?: string } {
  return quoteFormatting(text, rangeMarkdown(range));
}

function rangeMarkdown(range: Range): string {
  const common = range.commonAncestorContainer;
  const code = (isText(common) ? common.parentElement : (common as Element))?.closest("pre, code");
  if (!code) {
    return (
      chatMarkdownClipboardPayload({ rangeCount: 1, getRangeAt: () => range })?.text ??
      range.toString()
    );
  }
  // A range inside code copies as its bare text, which would not show as code.
  const source = range.toString();
  if (code.closest("pre")) return serializeCodeBlockToMarkdown(source, null);
  return source.includes("`") ? source : `\`${source}\``;
}

export function captureAssistantTextSelection(
  viewport: HTMLElement,
  selection: Selection | null,
): { source: HTMLElement; selector: AssistantTextSelector; range: Range } | null {
  if (selection === null || selection.isCollapsed || selection.rangeCount !== 1) return null;
  const range = selection.getRangeAt(0).cloneRange();
  const first = selectedTextBoundary(range, range.commonAncestorContainer, false);
  const last = selectedTextBoundary(range, range.commonAncestorContainer, true);
  if (first === null || last === null) return null;
  const source = first.parentElement?.closest<HTMLElement>("[data-assistant-citation-source]");
  if (!source || !viewport.contains(source)) return null;

  // Paragraph selection can end at the next block's offset 0 or a parent
  // boundary. Validate the text actually selected, not that empty endpoint.
  // An endpoint inside a formula's glyphs takes in the whole formula.
  const startFormula = mathWrapperOf(first.parentElement);
  const endFormula = mathWrapperOf(last.parentElement);
  if (startFormula) range.setStartBefore(startFormula);
  else range.setStart(first, first === range.startContainer ? range.startOffset : 0);
  if (endFormula) range.setEndAfter(endFormula);
  else range.setEnd(last, last === range.endContainer ? range.endOffset : last.length);
  if (!isUsableRange(source, range)) return null;

  const stream = readAssistantText(source);
  let rawStart: number | null = null;
  let rawEnd = 0;
  for (const chunk of stream.chunks) {
    if (!range.intersectsNode(chunk.node)) continue;
    const start = range.startContainer === chunk.node ? range.startOffset : 0;
    const end = range.endContainer === chunk.node ? range.endOffset : chunk.end - chunk.start;
    if (start === end) continue;
    rawStart ??= chunk.start + start;
    rawEnd = chunk.start + end;
  }
  if (rawStart === null) return null;
  const selector = createAssistantTextSelector(stream.text, rawStart, rawEnd);
  return selector === null ? null : { source, selector, range };
}

/** How much of a response a reply carries: enough to recognise it, not to resend it. */
const RESPONSE_OPENING_LENGTH = 300;

/** The opening of a response. Falls back to the raw text when the source is virtualized away or
 * renders no text, as in an image-only response. */
export function captureAssistantMessageOpening(
  source: HTMLElement | null,
  fallbackText: string,
): AssistantQuote | null {
  const rendered = source ? readAssistantText(source).text : "";
  const text = rendered.trim() ? rendered : fallbackText;
  const rawStart = text.length - text.trimStart().length;
  let rawEnd = Math.min(text.trimEnd().length, rawStart + RESPONSE_OPENING_LENGTH);
  if (splitsSurrogatePair(text, rawEnd)) rawEnd -= 1;
  const selector = createAssistantTextSelector(text, rawStart, rawEnd);
  if (selector === null) return null;
  // The response's own source; a cut syntax at the end is past what the card shows.
  let markdown = fallbackText.trim().slice(0, RESPONSE_OPENING_LENGTH);
  if (splitsSurrogatePair(fallbackText.trim(), markdown.length)) markdown = markdown.slice(0, -1);
  return { ...selector, ...quoteFormatting(selector.text, markdown) };
}

function rawTextOffset(text: string, normalizedOffset: number): number {
  let offset = 0;
  for (const match of text.matchAll(/\s+|\S+/g)) {
    const whitespace = /\s/.test(match[0][0]!);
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

export function resolveAssistantCitationRange(
  root: HTMLElement,
  selector: AssistantTextSelector & { markdown?: string | undefined },
): Range | null {
  if (excludedAncestor(root) !== null) return null;
  // A quoted image or video has no text; its element carries the quoted Markdown. A quote of
  // the same Markdown written as text has formatting or text around it.
  const { markdown, prefix, suffix } = selector;
  if (selector.text.startsWith("![") && !markdown && !prefix && !suffix) {
    const media = [...root.querySelectorAll("[data-markdown-copy]")].find(
      (element) => element.getAttribute("data-markdown-copy") === selector.text,
    );
    if (media) {
      const range = root.ownerDocument.createRange();
      range.selectNode(media);
      return range;
    }
  }
  const stream = readAssistantText(root);
  const match = findAssistantCitationText(stream.text, selector);
  if (match === null) return null;

  const start = rawTextOffset(stream.text, match.start);
  const end = rawTextOffset(stream.text, match.end);
  const first = stream.chunks.find((chunk) => chunk.end > start);
  const last = stream.chunks.findLast((chunk) => chunk.start < end);
  if (first === undefined || last === undefined) return null;

  const range = root.ownerDocument.createRange();
  // A match that touches a formula covers the formula as rendered.
  if (isText(first.node)) range.setStart(first.node, Math.max(0, start - first.start));
  else range.setStartBefore(first.node);
  if (isText(last.node)) range.setEnd(last.node, Math.min(last.node.length, end - last.start));
  else range.setEndAfter(last.node);
  return isUsableRange(root, range) ? range : null;
}
