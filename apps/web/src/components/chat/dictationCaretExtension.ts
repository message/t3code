import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import {
  flatToPm,
  markdownToFlat,
  serializeEditorDoc,
} from "@t3tools/client-runtime/composer-editor/rich-text-doc";
import {
  resolveTranscriptInsertionRange,
  type VoiceDraftSnapshot,
} from "@t3tools/client-runtime/voice-input";

import { createVoiceLevelMeterElement, type VoiceLevelSource } from "./VoiceLevelMeter";

export type ComposerDictationMarker = {
  kind: "recording";
  label: string;
};

export type DictationMarkerPlacement = {
  marker: ComposerDictationMarker;
  draft: VoiceDraftSnapshot | undefined;
  levelSource: VoiceLevelSource | null;
};

type DictationCaretState = (DictationMarkerPlacement & { position: number | null }) | null;

export const DictationCaretPluginKey = new PluginKey<DictationCaretState>(
  "composer-dictation-caret",
);

const dictationMarkerCleanups = new WeakMap<globalThis.Node, () => void>();

function markerPosition(state: EditorState, placement: DictationCaretState): number | null {
  if (!placement) return null;
  return placement.position ?? state.selection.to;
}

function shouldHideCaret(state: EditorState): boolean {
  const placement = DictationCaretPluginKey.getState(state);
  const pos = markerPosition(state, placement ?? null);
  return pos !== null && state.selection.empty && state.selection.to === pos;
}

function isFlushStart(state: EditorState, pos: number): boolean {
  const clamped = Math.max(0, Math.min(pos, state.doc.content.size));
  const $pos = state.doc.resolve(clamped);
  return $pos.parentOffset === 0 && $pos.nodeBefore === null;
}

function syncCaretHiddenAttribute(dom: HTMLElement, state: EditorState) {
  if (shouldHideCaret(state)) dom.setAttribute("data-dictation-caret-hidden", "");
  else dom.removeAttribute("data-dictation-caret-hidden");
}

/**
 * Draws the single-channel level meter at the dictation insertion point and hides the blinking
 * native caret while the caret sits there. Shared by the main composer and question round editors.
 */
export const ComposerDictationCaretExtension = Extension.create({
  name: "composer-dictation-caret",
  addProseMirrorPlugins() {
    return [
      new Plugin<DictationCaretState>({
        key: DictationCaretPluginKey,
        state: {
          init: () => null,
          apply: (tr, previous) => {
            const next: DictationMarkerPlacement | null | undefined =
              tr.getMeta(DictationCaretPluginKey);
            if (next === undefined && !tr.docChanged) return previous;
            const placement = next === undefined ? previous : next;
            if (!placement) return null;
            const { draft } = placement;
            if (!draft) return { ...placement, position: null };
            const map = serializeEditorDoc(tr.doc);
            const { end } = resolveTranscriptInsertionRange(draft, map.value);
            return { ...placement, position: flatToPm(map, markdownToFlat(map, end)) };
          },
        },
        view: (view) => {
          syncCaretHiddenAttribute(view.dom, view.state);
          return {
            update: (nextView) => syncCaretHiddenAttribute(nextView.dom, nextView.state),
            destroy: () => view.dom.removeAttribute("data-dictation-caret-hidden"),
          };
        },
        props: {
          decorations: (state) => {
            const placement = DictationCaretPluginKey.getState(state);
            const marker = placement?.marker;
            const pos = markerPosition(state, placement ?? null);
            if (!placement || !marker || pos === null) return DecorationSet.empty;
            const flushStart = isFlushStart(state, pos);
            return DecorationSet.create(state.doc, [
              Decoration.widget(
                pos,
                (view) => {
                  const { element, cleanup } = createVoiceLevelMeterElement(
                    view.dom.ownerDocument,
                    {
                      label: marker.label,
                      markerKind: marker.kind,
                      levelSource: placement.levelSource,
                      flushStart,
                    },
                  );
                  dictationMarkerCleanups.set(element, cleanup);
                  return element;
                },
                {
                  key: JSON.stringify([
                    marker.kind,
                    marker.label,
                    Boolean(placement.levelSource),
                    flushStart,
                  ]),
                  ignoreSelection: true,
                  stopEvent: () => true,
                  destroy: (node) => {
                    dictationMarkerCleanups.get(node)?.();
                    dictationMarkerCleanups.delete(node);
                  },
                },
              ),
            ]);
          },
        },
      }),
    ];
  },
});
