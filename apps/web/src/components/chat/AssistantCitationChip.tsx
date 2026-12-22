import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { AssistantCitation, ResponseContextRecord } from "@t3tools/contracts";
import {
  assistantCitationLabel,
  citedMediaName,
  serializeAssistantCitation,
} from "@t3tools/shared/assistantCitations";
import { Link, useNavigate } from "@tanstack/react-router";
import { useGT } from "gt-react";
import { PencilIcon, QuoteIcon, ReplyIcon } from "lucide-react";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react";
import {
  findAssistantCitationSourceAnchor,
  type AssistantCitationSourceAnchor,
} from "~/lib/assistantTextSelection";
import {
  assistantCitationRoute,
  openAssistantCitation,
  useSideChatParentId,
} from "../../lib/assistantCitationNavigation";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { cn } from "~/lib/utils";
import { ContextChip, ContextChipLabel } from "../ContextChip";
import { Button } from "../ui/button";
import { Popover, PopoverPopup, PopoverTrigger } from "../ui/popover";
import {
  AssistantCitationCommentEditor,
  type AssistantCitationCommentEditorHandle,
  type AssistantCitationSpeechTarget,
} from "./AssistantCitationCommentEditor";
import { resolveAssistantCitationCommentDismissal } from "./assistantCitationCommentDismissal";
import { observeAssistantCitationCommentSource } from "./AssistantCitationSource";
import { composerFloatingLayerProps } from "./composerEventScope";
import { QuoteMarkdown } from "./QuoteMarkdown";
import { textDirection } from "~/textDirection";

function useCitationSourceLinkProps(citation: AssistantCitation) {
  const navigate = useNavigate();
  const parentThreadId = useSideChatParentId(
    scopeThreadRef(citation.environmentId, citation.threadId),
  );
  return {
    ...assistantCitationRoute(citation, parentThreadId),
    "data-markdown-copy": serializeAssistantCitation(citation),
    onClick: (event: ReactMouseEvent<HTMLAnchorElement>) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return;
      }
      event.preventDefault();
      openAssistantCitation(navigate, citation, parentThreadId);
    },
  };
}

// Send is optional and both labels are translated. Measure Save before placing it under the click.
function saveOffset(popup: HTMLElement | null) {
  const save = popup?.querySelector("[data-citation-save]");
  if (!popup || !save) return null;
  const button = save.getBoundingClientRect();
  const bounds = popup.getBoundingClientRect();
  return {
    x: bounds.right - button.left - button.width / 2,
    y: bounds.bottom - button.top - button.height / 2,
  };
}

/** Where the comment popup attaches; its in-view check must use the same rect. */
function resolveCommentAnchorRect({
  source,
  range,
  clickedAt,
  rect: frameSelectionRect,
}: AssistantCitationSourceAnchor) {
  const bounds = source.getBoundingClientRect();
  if (clickedAt) {
    return new DOMRect(bounds.left + clickedAt.x, bounds.top + clickedAt.y, 0, 0);
  }
  if (frameSelectionRect) {
    const left = Math.min(Math.max(frameSelectionRect.left, bounds.left), bounds.right);
    const right = Math.max(Math.min(frameSelectionRect.right, bounds.right), left);
    return new DOMRect(left, frameSelectionRect.top, right - left, frameSelectionRect.height);
  }
  const rects = range.getClientRects();
  const rect = rects.item(rects.length - 1) ?? range.getBoundingClientRect();
  // Code blocks and tables scroll sideways inside the message, so the cited
  // text can end in their hidden overflow. Base UI only shifts the popup while
  // it still touches the anchor, so clamp the anchor to the message's width.
  const left = Math.min(Math.max(rect.left, bounds.left), bounds.right);
  const right = Math.max(Math.min(rect.right, bounds.right), left);
  return new DOMRect(left, rect.top, right - left, rect.height);
}

// Blank lines between blocks would use up the card's three lines.
const previewText = (text: string) => text.replace(/\n\s*\n/g, "\n").trim();

export const citationCardClassName =
  "block min-w-0 rounded-lg border bg-background px-3 py-2 text-start text-sm text-foreground! no-underline! wrap-break-word hover:border-foreground/25 focus-visible:outline-2 focus-visible:outline-ring";

export function CitationCardTitle({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-xs text-muted-foreground *:[svg]:size-3 *:[svg]:shrink-0">
      {icon}
      <span className="min-w-0 truncate" dir="auto">
        {children}
      </span>
    </span>
  );
}

/**
 * The card a response shows as inside a message. Clicking it goes to the source; a comment follows
 * as text. `leading` and `trailing` say it starts or ends its block, which already has spacing.
 */
function ResponseCard({
  citation,
  copyMarkdown,
  cardCopyMarkdown = copyMarkdown,
  label,
  icon,
  title,
  comment,
  action,
  leading,
  trailing,
}: {
  citation: AssistantCitation;
  copyMarkdown: string;
  cardCopyMarkdown?: string;
  label: string;
  icon: ReactNode;
  title: string;
  comment?: string | undefined;
  action?: ReactNode;
  leading: boolean;
  trailing: boolean;
}) {
  const linkProps = useCitationSourceLinkProps(citation);
  return (
    // One copy boundary for the card and its comment, so a copied card carries the comment once.
    <span
      data-markdown-copy={copyMarkdown}
      className={cn("relative block", !leading && "mt-[0.65rem]", !trailing && "mb-[0.65rem]")}
    >
      <Link
        {...linkProps}
        // A selection inside the card's boundary copies the card here and the comment as text.
        data-markdown-copy={cardCopyMarkdown}
        // The response is findable in its own message; here it is clamped and mostly hidden.
        data-thread-find-ignore
        data-quote-card
        aria-label={label}
        // The message's markdown styles colour and underline links; a card is neither.
        className={cn(citationCardClassName, action && "pe-9")}
      >
        <CitationCardTitle icon={icon}>{title}</CitationCardTitle>
        {citation.markdown && citation.markdown !== citation.text ? (
          <QuoteMarkdown markdown={citation.markdown} dir={textDirection(citation.text)} />
        ) : (
          <span
            className="mt-0.5 line-clamp-3 whitespace-pre-line"
            dir={textDirection(citation.text)}
          >
            {previewText(citedMediaName(citation.text) ?? citation.text)}
          </span>
        )}
      </Link>
      {/* Beside the link, not in it: a link cannot hold a button. */}
      {action ? <span className="absolute end-1.5 top-1.5 flex">{action}</span> : null}
      {comment ? (
        <span className="mt-1.5 block whitespace-pre-wrap" dir={textDirection(comment)}>
          {comment}
        </span>
      ) : null}
    </span>
  );
}

/** A passage quoted from a response, with the user's comment. */
export function AssistantCitationEmbed({
  citation,
  action,
  leading,
  trailing,
}: {
  citation: AssistantCitation;
  action?: ReactNode;
  leading: boolean;
  trailing: boolean;
}) {
  const gt = useGT();
  const { comment, ...quoted } = citation;
  return (
    <ResponseCard
      citation={citation}
      copyMarkdown={serializeAssistantCitation(citation)}
      cardCopyMarkdown={serializeAssistantCitation(quoted)}
      label={gt`Go to quoted response: ${{ label: assistantCitationLabel(quoted) }}`}
      icon={<QuoteIcon aria-hidden="true" />}
      title={gt`Quoted from response`}
      comment={comment}
      action={action}
      leading={leading}
      trailing={trailing}
    />
  );
}

/** The response a message replies to: its subagents, when it had any, and how it starts. */
export function ResponseReplyCard({
  record,
  copyMarkdown,
  leading,
  trailing,
}: {
  record: ResponseContextRecord;
  copyMarkdown: string;
  leading: boolean;
  trailing: boolean;
}) {
  const gt = useGT();
  return (
    <ResponseCard
      citation={record.citation}
      copyMarkdown={copyMarkdown}
      label={gt`Go to the response this replies to: ${{ label: record.label }}`}
      icon={<ReplyIcon aria-hidden="true" />}
      title={
        record.subagents?.map((subagent) => subagent.title).join(", ") || gt`Reply to response`
      }
      leading={leading}
      trailing={trailing}
    />
  );
}

/**
 * A citation in a draft. With a comment editor (the composer) it is the same card as in a sent
 * message; without one (queued messages) it is a chip.
 */
export function AssistantCitationChip({
  citation,
  commentEditor,
}: {
  citation: AssistantCitation;
  commentEditor?: {
    open: boolean;
    sourceAnchor?: AssistantCitationSourceAnchor | undefined;
    speechTarget?: AssistantCitationSpeechTarget | undefined;
    onOpenChange: (open: boolean) => void;
    onCancel?: () => void;
    onSave: (comment: string) => boolean;
    onSaveAndSend?: (comment: string) => boolean;
    onDraftChange?: (comment: string) => void;
    onRestoreFocus?: () => void;
  };
}) {
  const gt = useGT();
  const view = useOwnerWindow();
  const sourceLinkProps = useCitationSourceLinkProps(citation);
  const commentInputRef = useRef<HTMLTextAreaElement>(null);
  const commentPopupRef = useRef<HTMLDivElement>(null);
  const draftCommentRef = useRef<string | null>(null);
  const editorRef = useRef<AssistantCitationCommentEditorHandle>(null);
  const [voiceSetupOpen, setVoiceSetupOpen] = useState(false);
  const [unavailableSourceAnchor, setUnavailableSourceAnchor] =
    useState<AssistantCitationSourceAnchor | null>(null);
  const commentOpen = commentEditor?.open ?? false;
  const sourceAnchor = commentEditor?.sourceAnchor;
  const activeSourceAnchor = sourceAnchor === unavailableSourceAnchor ? undefined : sourceAnchor;
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- drops the uncommitted comment draft held in a ref once the parent closes the comment editor
  useEffect(() => {
    if (!commentOpen) draftCommentRef.current = null;
  }, [commentOpen]);
  const settleDraft = (reason: string): boolean => {
    const dismissal = resolveAssistantCitationCommentDismissal({
      reason,
      draft: draftCommentRef.current,
      savedComment: citation.comment,
    });
    if (dismissal.kind === "commit") return commentEditor?.onSave(dismissal.comment) ?? true;
    return dismissal.kind !== "keep-open";
  };
  // Closing unmounts the editor, which would discard its dictation, so it stays open until that lands.
  const settleDraftOnClose = (reason: string): boolean => {
    if (reason === "escape-key") {
      if (editorRef.current?.confirmDiscard()) return false;
      editorRef.current?.cancelDictation();
      return settleDraft(reason);
    }
    const finishing = editorRef.current?.finish((comment) => {
      draftCommentRef.current = comment;
      if (settleDraft(reason)) commentEditor?.onOpenChange(false);
    });
    if (finishing) return false;
    const closing = settleDraft(reason);
    // Failed or still starting dictation would otherwise move to the window-wide indicator.
    if (closing) editorRef.current?.cancelDictation();
    return closing;
  };
  // The timeline virtualizes rows, so a vanished source is routine; the user may still be typing.
  const onSourceUnavailable = useEffectEvent(() => {
    if (sourceAnchor) setUnavailableSourceAnchor(sourceAnchor);
  });
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- observes the cited DOM source while the comment editor is open and reacts when it disappears
  useEffect(() => {
    if (!commentOpen || sourceAnchor === unavailableSourceAnchor) return;
    const anchor = sourceAnchor ?? findAssistantCitationSourceAnchor(view.document, citation);
    if (!anchor) return;
    const stopObserving = observeAssistantCitationCommentSource({
      anchor,
      citation,
      onUnavailable: onSourceUnavailable,
    });
    if (!sourceAnchor) return stopObserving;
    // Base UI hides the popup once its anchor scrolls out of view, leaving focus in an unseen editor.
    const { viewport } = sourceAnchor;
    const checkInView = () => {
      const rect = resolveCommentAnchorRect(sourceAnchor);
      const bounds = viewport.getBoundingClientRect();
      if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) onSourceUnavailable();
    };
    checkInView();
    viewport.addEventListener("scroll", checkInView, { capture: true, passive: true });
    return () => {
      viewport.removeEventListener("scroll", checkInView, { capture: true });
      stopObserving();
    };
  }, [citation, commentOpen, sourceAnchor, unavailableSourceAnchor, view]);
  const popupAnchor = activeSourceAnchor
    ? {
        // Cite can sit in the margin outside the clipped text column. Use the column itself
        // so only its ancestors clip the click point and timeline scrolls still move the popup.
        contextElement: activeSourceAnchor.clickedAt
          ? (activeSourceAnchor.source.closest("[data-timeline-root]") ?? activeSourceAnchor.source)
          : activeSourceAnchor.source,
        getBoundingClientRect: () => resolveCommentAnchorRect(activeSourceAnchor),
      }
    : undefined;
  const label = assistantCitationLabel(citation);
  const composerSourceLink = (
    <Link
      {...sourceLinkProps}
      className="inline-flex min-w-0 items-center gap-[0.2em] self-baseline text-inherit no-underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-current rounded-sm"
      aria-label={gt`View cited assistant text: ${{ label }}`}
    >
      <QuoteIcon aria-hidden="true" />
      <ContextChipLabel className="max-w-[16em]" dir={textDirection(label)}>
        {label}
      </ContextChipLabel>
    </Link>
  );
  if (!commentEditor) {
    return (
      <ContextChip
        kind="citation"
        contentEditable={false}
        data-assistant-citation-chip="true"
        data-markdown-copy={serializeAssistantCitation(citation)}
      >
        {composerSourceLink}
      </ContextChip>
    );
  }
  return (
    // The composer keeps whitespace, which would show the card's markdown newlines as blank lines.
    <span
      className="block w-fit max-w-full whitespace-normal"
      contentEditable={false}
      data-assistant-citation-chip="true"
    >
      <AssistantCitationEmbed
        citation={citation}
        leading
        trailing
        action={
          <Popover
            open={commentEditor.open && !voiceSetupOpen}
            onOpenChange={(open, eventDetails) => {
              if (!open && !settleDraftOnClose(eventDetails.reason)) {
                eventDetails.cancel();
                return;
              }
              commentEditor.onOpenChange(open);
            }}
          >
            <PopoverTrigger
              aria-label={
                citation.comment ? gt`Edit citation comment` : gt`Add comment to citation`
              }
              data-citation-comment-trigger="true"
              render={<Button variant="ghost" size="icon-xs" />}
            >
              <PencilIcon aria-hidden="true" />
            </PopoverTrigger>
            {commentEditor.open ? (
              <PopoverPopup
                // The editor stays mounted while its voice setup dialog replaces the popover.
                keepMounted
                {...composerFloatingLayerProps}
                side={activeSourceAnchor && !activeSourceAnchor.clickedAt ? "bottom" : "top"}
                align="end"
                alignOffset={
                  activeSourceAnchor?.clickedAt
                    ? () => -(saveOffset(commentPopupRef.current)?.x ?? 0)
                    : undefined
                }
                sideOffset={
                  activeSourceAnchor?.clickedAt
                    ? ({ side, positioner }) => {
                        const offset = saveOffset(commentPopupRef.current);
                        if (!offset || side !== "top") return 4;
                        // If the popup would shift sideways, keep the entire row clear of the pointer.
                        const right = resolveCommentAnchorRect(activeSourceAnchor).right + offset.x;
                        return right > view.innerWidth - 8 || right - positioner.width < 8
                          ? 4
                          : -offset.y;
                      }
                    : undefined
                }
                anchor={popupAnchor}
                initialFocus={() => {
                  const input = commentInputRef.current;
                  if (input) {
                    input.focus({ preventScroll: true });
                    input.setSelectionRange(input.value.length, input.value.length);
                    // Moving the caret doesn't scroll a long comment to it.
                    input.scrollTop = input.scrollHeight;
                  }
                  return false;
                }}
                finalFocus={
                  commentEditor.onRestoreFocus
                    ? () => {
                        const activeElement = document.activeElement;
                        if (
                          activeElement === document.body ||
                          (activeElement !== null &&
                            commentPopupRef.current?.contains(activeElement))
                        ) {
                          commentEditor.onRestoreFocus?.();
                        }
                        return false;
                      }
                    : undefined
                }
                ref={commentPopupRef}
                aria-label={gt`Edit citation comment`}
                // Wide enough for the recording capsule to share a row with Cancel, Save and Send.
                width="lg"
                padding="compact"
                onPointerDown={(event) => event.stopPropagation()}
              >
                <AssistantCitationCommentEditor
                  key={serializeAssistantCitation(citation)}
                  citation={citation}
                  inputRef={commentInputRef}
                  editorRef={editorRef}
                  speechTarget={commentEditor.speechTarget}
                  onVoiceSetupOpenChange={setVoiceSetupOpen}
                  onDraftChange={(comment) => {
                    draftCommentRef.current = comment;
                    commentEditor.onDraftChange?.(comment);
                  }}
                  onSubmit={(comment) => {
                    if (!commentEditor.onSave(comment)) return false;
                    commentEditor.onOpenChange(false);
                    return true;
                  }}
                  {...(commentEditor.onSaveAndSend
                    ? {
                        onSubmitAndSend: (comment: string) => {
                          if (!commentEditor.onSaveAndSend?.(comment)) return false;
                          commentEditor.onOpenChange(false);
                          return true;
                        },
                      }
                    : {})}
                  onCancel={() => {
                    if (commentEditor.onCancel) {
                      commentEditor.onCancel();
                    } else {
                      commentEditor.onOpenChange(false);
                    }
                  }}
                />
              </PopoverPopup>
            ) : null}
          </Popover>
        }
      />
    </span>
  );
}
