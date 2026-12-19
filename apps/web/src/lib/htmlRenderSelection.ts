import type { HtmlRenderSelection } from "@t3tools/shared/htmlRender";

export const HTML_RENDER_SELECTION_EVENT = "t3-html-render-selection";

export type HtmlRenderSelectionEventDetail =
  | { readonly frame: HTMLIFrameElement; readonly kind: "clear" }
  | {
      readonly frame: HTMLIFrameElement;
      readonly kind: "select";
      readonly selection: HtmlRenderSelection;
      readonly rect: DOMRect;
      readonly release: { readonly x: number; readonly y: number } | null;
    };

function projectHtmlRenderSelection(frame: HTMLIFrameElement, selection: HtmlRenderSelection) {
  const frameRect = frame.getBoundingClientRect();
  const scaleX = frame.offsetWidth > 0 ? frameRect.width / frame.offsetWidth : 1;
  const scaleY = frame.offsetHeight > 0 ? frameRect.height / frame.offsetHeight : 1;
  const left = frameRect.left + selection.rect.left * scaleX;
  const top = frameRect.top + selection.rect.top * scaleY;
  const right = frameRect.left + selection.rect.right * scaleX;
  const bottom = frameRect.top + selection.rect.bottom * scaleY;
  const release = selection.release
    ? {
        x: frameRect.left + selection.release.x * scaleX,
        y: frameRect.top + selection.release.y * scaleY,
      }
    : null;
  return {
    rect: new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top)),
    release,
  };
}

export function dispatchHtmlRenderSelectionClear(frame: HTMLIFrameElement) {
  const view = frame.ownerDocument.defaultView ?? window;
  frame.dispatchEvent(
    new view.CustomEvent<HtmlRenderSelectionEventDetail>(HTML_RENDER_SELECTION_EVENT, {
      bubbles: true,
      detail: { frame, kind: "clear" },
    }),
  );
}

export function dispatchHtmlRenderSelection(
  frame: HTMLIFrameElement,
  selection: HtmlRenderSelection,
) {
  const view = frame.ownerDocument.defaultView ?? window;
  const { rect, release } = projectHtmlRenderSelection(frame, selection);
  frame.dispatchEvent(
    new view.CustomEvent<HtmlRenderSelectionEventDetail>(HTML_RENDER_SELECTION_EVENT, {
      bubbles: true,
      detail: { frame, kind: "select", selection, rect, release },
    }),
  );
}
