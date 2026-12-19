import { T, useGT, useMessages } from "gt-react";
import { ChevronUpIcon } from "lucide-react";
import { type CSSProperties, type ReactNode, useState } from "react";

import type { MessageId, TimestampFormat } from "@t3tools/contracts";

import { cn } from "~/lib/utils";
import { formatChatTimestampTooltip, formatDayAwareTimestamp } from "../../timestampFormat";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ComposerBanner } from "./ComposerBanner";
import { findRevealRef } from "./markdownFindContext";
import type { RoundAnswer, RoundQuestion } from "./questionRound";
import {
  EMPTY_ROUND_PROGRESS,
  resolveQuestionRoundIndex,
  useQuestionRoundStore,
} from "./questionRoundStore";
import { useTallEnoughToFold } from "./useTallEnoughToFold";

const FOLDED_ANSWER_MASK = "linear-gradient(to bottom, black calc(100% - 1.75rem), transparent)";

/** Clips tall round answers to match the chat's fold threshold without reopening the step on toggle. */
export function CollapsibleRoundAnswer({ children }: { readonly children: ReactNode }) {
  const [expanded, setExpanded] = useState(false);
  const revealRef = findRevealRef(() => setExpanded(true));
  const { ref: contentRef, tallEnough: canFold } = useTallEnoughToFold();
  const folded = canFold && !expanded;
  return (
    <div className="min-w-0 flex-1">
      <div
        ref={revealRef}
        className={cn("relative", folded && "max-h-44 overflow-hidden")}
        data-thread-find-text="true"
        data-thread-find-fold={folded ? "" : undefined}
        style={
          folded
            ? { WebkitMaskImage: FOLDED_ANSWER_MASK, maskImage: FOLDED_ANSWER_MASK }
            : undefined
        }
      >
        <div ref={contentRef}>{children}</div>
      </div>
      {canFold ? (
        <div className="mt-1 flex">
          <Button
            type="button"
            size="xs"
            variant="ghost-muted"
            aria-expanded={expanded}
            data-scroll-anchor-ignore
            className="-ms-[calc(--spacing(2)-1px)]"
            onClick={(event) => {
              // Keep the step's click handler from reopening the question for editing.
              event.stopPropagation();
              setExpanded((value) => !value);
            }}
          >
            {expanded ? <T>Show less</T> : <T>Show full answer</T>}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

/** The agent's suggested answer, or the user's own once edited. */
export function RecommendationBox({
  own,
  children,
}: {
  readonly own: boolean;
  readonly children: ReactNode;
}) {
  return (
    <div className="space-y-0.5 rounded-lg bg-foreground/[0.04] px-3 py-2">
      <div className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">
        {own ? <T>Your answer</T> : <T>Recommended</T>}
      </div>
      <CollapsibleRoundAnswer>{children}</CollapsibleRoundAnswer>
    </div>
  );
}

/** Marks the recommended option in a list. */
export function RecommendedTag() {
  return (
    <span className="flex h-6 shrink-0 items-center text-2xs font-medium tracking-wide text-muted-foreground uppercase">
      <T>Recommended</T>
    </span>
  );
}

/** Why the agent recommends an option, under that option. */
export function RecommendedReason({ children }: { readonly children: ReactNode }) {
  return <span className="block text-muted-foreground">{children}</span>;
}

const RADIUS = 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** A ring that closes clockwise one question at a time, like GitHub's viewed-files count. */
function RoundProgress({ done, total }: { readonly done: number; readonly total: number }) {
  return (
    <div className="flex shrink-0 items-center gap-1.5 text-muted-foreground text-xs">
      <svg aria-hidden width="16" height="16" className="-rotate-90">
        <circle cx="8" cy="8" r={RADIUS} fill="none" strokeWidth="2" className="stroke-border" />
        <circle
          cx="8"
          cy="8"
          r={RADIUS}
          fill="none"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={CIRCUMFERENCE}
          strokeDashoffset={CIRCUMFERENCE * (1 - done / total)}
          className="stroke-foreground"
          style={{ transition: "stroke-dashoffset 300ms cubic-bezier(0.23, 1, 0.32, 1)" }}
        />
      </svg>
      <span className="tabular-nums">
        {done} / {total}
      </span>
      <T context="progress: how many questions of the round have an answer">answered</T>
    </div>
  );
}

const STRIP_SURFACE = {
  "--chat-composer-attached-tint": "color-mix(in srgb, var(--foreground) 6%, transparent)",
  "--chat-composer-attached-outline": "color-mix(in srgb, var(--foreground) 14%, transparent)",
} as CSSProperties;

const INLINE_CHIP_LIMIT = 6;

type QuestionStatusFilter = "open" | "explain" | "skip" | "answered";

function statusOf(answer: RoundAnswer | undefined): QuestionStatusFilter {
  if (!answer) return "open";
  if (answer.kind === "skip") return "skip";
  if (answer.kind === "explain") return "explain";
  return "answered";
}

function StatusDot({
  status,
  active,
}: {
  readonly status: QuestionStatusFilter;
  readonly active?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "size-2 shrink-0 rounded-full border",
        active
          ? "border-info ring-2 ring-info/25"
          : status === "answered"
            ? "border-success bg-success"
            : status === "explain"
              ? "border-warning bg-warning"
              : status === "skip"
                ? "border-dashed border-muted-foreground/60 bg-transparent"
                : "border-muted-foreground/45 bg-transparent",
      )}
    />
  );
}

/** Shows where a round stands above the composer, collapsing to a searchable drawer when chips would crowd. */
export function QuestionRoundStrip({
  messageId,
  questions,
  timestampFormat,
  onNavigate,
}: {
  readonly messageId: MessageId;
  readonly questions: ReadonlyArray<RoundQuestion>;
  readonly timestampFormat: TimestampFormat;
  readonly onNavigate: (label: string) => void;
}) {
  const gt = useGT();
  const m = useMessages();
  const progress = useQuestionRoundStore(
    (state) => state.byMessageId[messageId] ?? EMPTY_ROUND_PROGRESS,
  );
  const update = useQuestionRoundStore((state) => state.update);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<QuestionStatusFilter | null>(null);

  const done = questions.filter((question) => progress.answers[question.label]).length;
  const activeIndex = resolveQuestionRoundIndex(progress, questions);
  const current = questions[activeIndex];
  const fitsInline = questions.length <= INLINE_CHIP_LIMIT;

  const counts: Record<QuestionStatusFilter, number> = {
    open: 0,
    explain: 0,
    skip: 0,
    answered: 0,
  };
  for (const question of questions) {
    counts[statusOf(progress.answers[question.label])] += 1;
  }

  const query = search.trim().toLowerCase();
  const filtered = questions
    .map((question, index) => ({
      question,
      index,
      status: statusOf(progress.answers[question.label]),
      answeredAt: progress.answeredAt[question.label],
    }))
    .filter(({ question, status }) => {
      if (statusFilter !== null && status !== statusFilter) return false;
      if (query && !`${question.label} ${question.title}`.toLowerCase().includes(query)) {
        return false;
      }
      return true;
    });

  const openQuestion = (index: number) => {
    const question = questions[index];
    if (!question) return;
    update(messageId, { index });
    setDrawerOpen(false);
    onNavigate(question.label);
  };

  const legendItems: ReadonlyArray<{
    readonly key: QuestionStatusFilter;
    readonly label: string;
  }> = [
    { key: "open", label: gt`Open` },
    { key: "explain", label: gt`Explain` },
    { key: "skip", label: gt`Skipped` },
    { key: "answered", label: gt`Answered` },
  ];

  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root
        data-chat-composer-top-drawer="true"
        variant="info"
        style={STRIP_SURFACE}
      >
        {drawerOpen ? (
          <div className="border-b border-border/60 px-2 pb-1.5 pt-1">
            <div className="flex items-center gap-2 border-b border-border/50 px-1 pb-1.5">
              <input
                type="text"
                autoFocus
                value={search}
                aria-label={gt`Filter questions`}
                placeholder={gt`Filter Q# or title…`}
                className="min-w-0 flex-1 bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground/60"
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Escape") {
                    event.preventDefault();
                    event.stopPropagation();
                    setDrawerOpen(false);
                  }
                }}
              />
              <div className="flex shrink-0 items-center gap-0.5">
                {legendItems
                  .filter(({ key }) => counts[key] > 0 || statusFilter === key)
                  .map(({ key, label }) => {
                    const pressed = statusFilter === key;
                    const dimmed = statusFilter !== null && !pressed;
                    return (
                      <SharedTooltipTrigger
                        key={key}
                        render={
                          <button
                            type="button"
                            aria-pressed={pressed}
                            aria-label={`${label}: ${counts[key]}`}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-2xs tabular-nums transition-colors",
                              pressed
                                ? "bg-foreground/12 text-foreground"
                                : "text-muted-foreground hover:bg-foreground/6 hover:text-foreground",
                              dimmed && "opacity-45",
                            )}
                            onClick={() => setStatusFilter(pressed ? null : key)}
                          />
                        }
                        label={`${label}: ${counts[key]}`}
                      >
                        <StatusDot status={key} />
                        {counts[key]}
                      </SharedTooltipTrigger>
                    );
                  })}
              </div>
            </div>
            <div className="mt-1 max-h-56 overflow-y-auto">
              {filtered.length === 0 ? (
                <p className="px-2 py-3 text-center text-muted-foreground text-xs">
                  <T>No matching questions</T>
                </p>
              ) : (
                <ol className="flex flex-col gap-0.5">
                  {filtered.map(({ question, index, status, answeredAt }) => {
                    const isActive = index === activeIndex && done < questions.length;
                    const isMuted = status === "answered" || status === "skip";
                    return (
                      <li key={question.label}>
                        <button
                          type="button"
                          className={cn(
                            "flex w-full items-center gap-2 rounded-lg px-2 py-1 text-start text-xs transition-colors",
                            isActive ? "bg-info/12 text-foreground" : "hover:bg-foreground/6",
                            !isActive && isMuted && "text-muted-foreground",
                          )}
                          onClick={() => openQuestion(index)}
                        >
                          <StatusDot status={status} active={isActive} />
                          <span className="min-w-7 shrink-0 font-mono text-2xs text-muted-foreground">
                            {question.label}
                          </span>
                          <span className="min-w-0 flex-1 truncate">{question.title}</span>
                          {answeredAt ? (
                            <SharedTooltipTrigger
                              render={
                                <span className="shrink-0 text-2xs text-muted-foreground/70 tabular-nums" />
                              }
                              label={formatChatTimestampTooltip(answeredAt, timestampFormat, m)}
                            >
                              {formatDayAwareTimestamp(
                                answeredAt,
                                timestampFormat,
                                undefined,
                                undefined,
                                m,
                              )}
                            </SharedTooltipTrigger>
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ol>
              )}
            </div>
          </div>
        ) : null}
        <div className="flex items-center gap-2.5 px-3 py-1.5">
          <button
            type="button"
            aria-expanded={drawerOpen}
            className="flex shrink-0 items-center gap-1 rounded-md px-1 py-0.5 -ms-1 transition-colors hover:bg-foreground/6"
            onClick={() => setDrawerOpen((value) => !value)}
          >
            <RoundProgress done={done} total={questions.length} />
            <ChevronUpIcon
              aria-hidden
              className={cn(
                "size-3 text-muted-foreground transition-transform",
                drawerOpen && "rotate-180",
                fitsInline && "@min-[560px]:hidden",
              )}
            />
          </button>
          {current && done < questions.length ? (
            <button
              type="button"
              className="min-w-0 flex-1 truncate text-start text-muted-foreground text-xs hover:text-foreground"
              onClick={() => openQuestion(activeIndex)}
            >
              <span className="font-mono text-info-foreground">{current.label}</span>{" "}
              {current.title}
            </button>
          ) : (
            <span className="flex-1" />
          )}
          {fitsInline ? (
            <ol className="hidden shrink-0 gap-1 @min-[560px]:flex">
              {questions.map((question, index) => {
                const answer = progress.answers[question.label];
                return (
                  <li key={question.label}>
                    <button
                      type="button"
                      aria-label={question.title}
                      className={cn(
                        "h-5 rounded-md px-1.5 font-mono text-2xs transition-colors",
                        answer?.kind === "skip"
                          ? "text-muted-foreground/60 line-through"
                          : answer?.kind === "explain"
                            ? "text-muted-foreground underline decoration-dotted underline-offset-2"
                            : answer
                              ? "bg-foreground/10 text-foreground"
                              : "text-muted-foreground hover:bg-foreground/5",
                        index === activeIndex &&
                          done < questions.length &&
                          "ring-1 ring-foreground/40",
                      )}
                      onClick={() => openQuestion(index)}
                    >
                      {question.label}
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : null}
        </div>
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}
