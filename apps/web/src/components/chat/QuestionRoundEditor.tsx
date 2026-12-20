import { useAtomValue } from "@effect/atom-react";
import type { EnvironmentId } from "@t3tools/contracts";
import type { VoiceDraftSnapshot } from "@t3tools/client-runtime/voice-input";
import { ComposerTextDirectionExtension } from "@t3tools/client-runtime/composer-editor/text-direction";
import { ComposerMarkdownSourceExtension } from "@t3tools/client-runtime/composer-editor/markdown-source";
import { MARKDOWN_SOURCE_MARK } from "@t3tools/client-runtime/composer-editor/rich-text";
import {
  buildTiptapContent,
  ComposerBoldExtension,
  ComposerCodeExtension,
  ComposerItalicExtension,
  ComposerStrikeExtension,
  flatToMarkdown,
  flatToPm,
  markdownToFlat,
  pmToFlat,
  serializeEditorDoc,
  stepCaretAcrossStyledEdge,
  surroundSelectionWithMark,
} from "@t3tools/client-runtime/composer-editor/rich-text-doc";
import Paragraph from "@tiptap/extension-paragraph";
import { TextSelection } from "@tiptap/pm/state";
import { EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useRef, useState, type RefObject } from "react";

import { cn } from "~/lib/utils";
import { useDictationShortcut } from "~/speech/useDictationShortcut";
import { useEnvironmentSpeechInput } from "~/speech/useEnvironmentSpeechInput";
import type { TextFieldSpeech } from "~/speech/useTextFieldSpeech";
import {
  ComposerDictationCaretExtension,
  DictationCaretPluginKey,
  type ComposerDictationMarker,
} from "./dictationCaretExtension";
import type { VoiceLevelSource } from "./VoiceLevelMeter";

import { primaryServerKeybindingsAtom } from "~/state/server";

const SURROUND_CLOSE: Record<string, string> = {
  "(": ")",
  "[": "]",
  "{": "}",
  "'": "'",
  '"': '"',
  "“": "”",
  "`": "`",
  "<": ">",
  "*": "*",
  "~": "~",
};

const ROUND_EDITOR_EXTENSIONS = [
  StarterKit.configure({
    blockquote: false,
    bulletList: false,
    codeBlock: false,
    heading: false,
    horizontalRule: false,
    listItem: false,
    link: false,
    orderedList: false,
    underline: false,
    dropcursor: false,
    gapcursor: false,
    trailingNode: false,
    code: false,
    listKeymap: false,
    italic: false,
    bold: false,
    strike: false,
    paragraph: false,
  }),
  Paragraph.extend({ selectable: false }),
  ComposerTextDirectionExtension,
  ComposerMarkdownSourceExtension,
  ComposerItalicExtension,
  ComposerBoldExtension,
  ComposerStrikeExtension,
  ComposerCodeExtension,
  ComposerDictationCaretExtension,
];

function contentFromMarkdown(value: string) {
  return {
    type: "doc",
    content: buildTiptapContent(value, () => null, { styling: true, blocks: false }),
  };
}

export interface QuestionRoundEditorHandle {
  readDraft(): {
    readonly text: string;
    readonly selection: { readonly start: number; readonly end: number };
  };
  commitDraft(text: string, selection: { readonly start: number; readonly end: number }): void;
}

/** Binds voice dictation to the inline Tiptap editor inside a question round card. */
export function useQuestionRoundSpeech(input: {
  readonly environmentId: EnvironmentId;
  readonly ownerKey: string;
  readonly text: string;
  readonly editorHandleRef: RefObject<QuestionRoundEditorHandle | null>;
  readonly hostRef: RefObject<HTMLElement | null>;
  readonly onTextChange: (text: string) => void;
  readonly disabled: boolean;
}): TextFieldSpeech {
  const latest = useRef(input);
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- publishes committed callbacks to the async recording controller
  useEffect(() => {
    latest.current = input;
  });
  const keybindings = useAtomValue(primaryServerKeybindingsAtom);
  const speech = useEnvironmentSpeechInput({
    environmentId: input.environmentId,
    ownerKey: input.ownerKey,
    disabled: input.disabled,
    offerSetup: false,
    readsActivity: false,
    readDraft: () =>
      latest.current.editorHandleRef.current?.readDraft() ?? {
        text: latest.current.text,
        selection: { start: latest.current.text.length, end: latest.current.text.length },
      },
    commitDraft: (text, selection) => {
      if (latest.current.editorHandleRef.current) {
        latest.current.editorHandleRef.current.commitDraft(text, selection);
        return;
      }
      latest.current.onTextChange(text);
    },
  });
  const shortcutLabel = useDictationShortcut({
    keybindings,
    speech,
    disabled: input.disabled,
    terminalOpen: false,
    modelPickerOpen: false,
    targetRef: input.hostRef,
    spaceTarget: input.hostRef,
  });
  return { ...speech, ownerKey: input.ownerKey, shortcutLabel };
}

/** Render-prop wrapper matching `SpeechTextField` for the inline Tiptap answer editor. */
export function QuestionRoundSpeechField({
  children,
  ...input
}: Parameters<typeof useQuestionRoundSpeech>[0] & {
  children: (speech: TextFieldSpeech) => React.ReactNode;
}) {
  return children(useQuestionRoundSpeech(input));
}

/** Inline rich-text input for editing a question round answer with the composer's inline formatting. */
export function QuestionRoundEditor({
  value,
  placeholder,
  ariaLabel,
  disabled = false,
  readOnly = false,
  autoFocus = false,
  dictationMarker = null,
  voiceLevelSource = null,
  transcriptDraft,
  handleRef,
  onChange,
  onSubmit,
  onCancel,
}: {
  readonly value: string;
  readonly placeholder: string;
  readonly ariaLabel: string;
  readonly disabled?: boolean;
  readonly readOnly?: boolean;
  readonly autoFocus?: boolean;
  readonly dictationMarker?: ComposerDictationMarker | null | undefined;
  readonly voiceLevelSource?: VoiceLevelSource | null | undefined;
  readonly transcriptDraft?: VoiceDraftSnapshot | undefined;
  readonly handleRef: RefObject<QuestionRoundEditorHandle | null>;
  readonly onChange: (value: string) => void;
  readonly onSubmit: () => void;
  readonly onCancel?: (() => void) | undefined;
}) {
  const [isEmpty, setIsEmpty] = useState(() => value.length === 0);
  const lastEmittedRef = useRef(value);
  const callbacksRef = useRef({ onChange, onSubmit, onCancel, disabled, readOnly });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps ProseMirror handlers reading the latest callbacks without recreating the editor
  useEffect(() => {
    callbacksRef.current = { onChange, onSubmit, onCancel, disabled, readOnly };
  });

  const editable = !disabled && !readOnly;
  const editor = useEditor({
    extensions: ROUND_EDITOR_EXTENSIONS,
    content: contentFromMarkdown(value),
    editable,
    autofocus: autoFocus && editable ? "end" : false,
    editorProps: {
      attributes: {
        class:
          "composer-tiptap block max-h-64 min-h-lh w-full overflow-y-auto px-3 py-1.5 text-base leading-normal whitespace-pre-wrap wrap-anywhere text-foreground outline-none data-dictation-caret-hidden:caret-transparent sm:text-sm",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": ariaLabel,
        "aria-placeholder": placeholder,
        "data-composer-rich-text": "true",
        "data-composer-empty": String(value.length === 0),
        "data-dictation-editor": "true",
        "data-testid": "question-round-editor",
      },
      handleKeyDown: (view, event) => {
        if (event.isComposing) return false;
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
          event.preventDefault();
          event.stopPropagation();
          if (!callbacksRef.current.disabled) callbacksRef.current.onSubmit();
          return true;
        }
        if (event.key === "Escape" && callbacksRef.current.onCancel) {
          event.preventDefault();
          event.stopPropagation();
          callbacksRef.current.onCancel();
          return true;
        }
        if (
          (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
          !event.shiftKey &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.altKey
        ) {
          const stepTr = stepCaretAcrossStyledEdge(view.state, event.key === "ArrowLeft" ? -1 : 1);
          if (stepTr) {
            view.dispatch(stepTr);
            return true;
          }
        }
        return false;
      },
      handleTextInput: (view, from, to, text) => {
        if (view.composing || text.length !== 1) return false;
        const closer = SURROUND_CLOSE[text];
        const { selection } = view.state;
        if (
          !closer ||
          !(selection instanceof TextSelection) ||
          selection.empty ||
          selection.from !== from ||
          selection.to !== to
        ) {
          return false;
        }
        let touchesStyled = false;
        view.state.doc.nodesBetween(from, to, (node) => {
          if (node.isText && node.marks.some((mark) => mark.type.name !== MARKDOWN_SOURCE_MARK)) {
            touchesStyled = true;
            return false;
          }
          return true;
        });
        if (touchesStyled) return false;
        const markTr = surroundSelectionWithMark(view.state, from, to, text);
        if (markTr) {
          view.dispatch(markTr);
          return true;
        }
        const tr = view.state.tr.insertText(closer, to).insertText(text, from);
        tr.setSelection(TextSelection.create(tr.doc, from + text.length, to + text.length));
        view.dispatch(tr);
        return true;
      },
    },
    onUpdate: ({ editor: instance }) => {
      const next = serializeEditorDoc(instance.state.doc).value;
      lastEmittedRef.current = next;
      const empty = next.length === 0;
      setIsEmpty(empty);
      instance.view.dom.setAttribute("data-composer-empty", String(empty));
      callbacksRef.current.onChange(next);
    },
  });

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- syncs editable flag and external value resets into the mounted ProseMirror instance
  useEffect(() => {
    if (!editor) return;
    if (editor.isEditable !== editable) editor.setEditable(editable, false);
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value;
      editor.commands.setContent(contentFromMarkdown(value), { emitUpdate: false });
      const empty = value.length === 0;
      setIsEmpty(empty);
      editor.view.dom.setAttribute("data-composer-empty", String(empty));
    }
  }, [editor, editable, value]);

  const { kind, label } = dictationMarker ?? {};
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- tells the editor's decoration plugin what to draw at the caret
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    const marker = kind && label ? { kind, label } : null;
    editor.view.dispatch(
      editor.state.tr.setMeta(
        DictationCaretPluginKey,
        marker ? { marker, draft: transcriptDraft, levelSource: voiceLevelSource } : null,
      ),
    );
  }, [editor, kind, label, transcriptDraft, voiceLevelSource]);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- exposes the mounted editor instance to the speech dictation controller
  useEffect(() => {
    if (!editor) {
      handleRef.current = null;
      return;
    }
    handleRef.current = {
      readDraft: () => {
        const map = serializeEditorDoc(editor.state.doc);
        const { from, to } = editor.state.selection;
        return {
          text: map.value,
          selection: {
            start: flatToMarkdown(map, pmToFlat(map, from)),
            end: flatToMarkdown(map, pmToFlat(map, to)),
          },
        };
      },
      commitDraft: (text, selection) => {
        lastEmittedRef.current = text;
        editor.commands.setContent(contentFromMarkdown(text), { emitUpdate: false });
        const empty = text.length === 0;
        setIsEmpty(empty);
        editor.view.dom.setAttribute("data-composer-empty", String(empty));
        callbacksRef.current.onChange(text);
        const map = serializeEditorDoc(editor.state.doc);
        const from = flatToPm(map, markdownToFlat(map, selection.start));
        const to = flatToPm(map, markdownToFlat(map, selection.end));
        editor.commands.setTextSelection({ from, to });
        editor.commands.focus();
      },
    };
    return () => {
      handleRef.current = null;
    };
  }, [editor, handleRef]);

  return (
    <div
      className={cn(
        "relative w-full rounded-lg border border-input bg-background text-foreground shadow-xs/5 ring-ring/24 transition-shadow has-[.ProseMirror:focus-visible]:border-ring has-[.ProseMirror:focus-visible]:shadow-none has-[.ProseMirror:focus-visible]:ring-2 has-[.ProseMirror:focus-visible]:ring-inset dark:bg-input/32",
        disabled && "opacity-64 shadow-none",
      )}
      data-slot="question-round-editor"
    >
      {isEmpty && !dictationMarker && placeholder ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-x-3 top-1.5 truncate text-base leading-normal text-muted-foreground/70 select-none sm:text-sm"
        >
          {placeholder}
        </span>
      ) : null}
      <EditorContent editor={editor} />
    </div>
  );
}
