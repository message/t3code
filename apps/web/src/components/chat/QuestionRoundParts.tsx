import { T } from "gt-react";
import { LightbulbIcon } from "lucide-react";
import type { CSSProperties, ReactNode } from "react";

import type { MessageId } from "@t3tools/contracts";

import { cn } from "~/lib/utils";
import { ComposerBanner } from "./ComposerBanner";
import type { RoundQuestion } from "./questionRound";
import { EMPTY_ROUND_PROGRESS, useQuestionRoundStore } from "./questionRoundStore";

// ponytail: prototype switch between recommendation looks; drop it once one is picked.
type RecommendationStyle = "neutral" | "rule" | "icon";
function recommendationStyle(): RecommendationStyle {
  const value = globalThis.localStorage?.getItem("t3.questionRoundRec");
  return value === "rule" || value === "icon" ? value : "neutral";
}

/** The agent's suggested answer, or the user's own once edited. */
export function RecommendationBox({
  own,
  children,
}: {
  readonly own: boolean;
  readonly children: ReactNode;
}) {
  const style = recommendationStyle();
  const label = (
    <div className="text-2xs font-medium tracking-wide text-muted-foreground uppercase">
      {own ? <T>Your answer</T> : <T>Recommended</T>}
    </div>
  );
  if (style === "icon") {
    return (
      <div className="flex gap-2.5 rounded-lg bg-foreground/[0.04] px-3 py-2">
        <LightbulbIcon aria-hidden className="mt-1 size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">{children}</div>
      </div>
    );
  }
  return (
    <div
      className={cn(
        "space-y-0.5",
        style === "rule"
          ? "border-s-2 border-foreground/25 py-0.5 ps-3"
          : "rounded-lg bg-foreground/[0.04] px-3 py-2",
      )}
    >
      {label}
      {children}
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
  return recommendationStyle() === "icon" ? (
    <span className="flex gap-2 text-muted-foreground">
      <LightbulbIcon aria-hidden className="mt-1 size-3.5 shrink-0" />
      {children}
    </span>
  ) : (
    <span className="block text-muted-foreground">{children}</span>
  );
}

const RADIUS = 6;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

/** A ring that closes clockwise one question at a time, like GitHub's viewed-files count. */
export function RoundProgress({ done, total }: { readonly done: number; readonly total: number }) {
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

/** Shows where a round stands above the composer, so the count is in view while answering. */
export function QuestionRoundStrip({
  messageId,
  questions,
}: {
  readonly messageId: MessageId;
  readonly questions: ReadonlyArray<RoundQuestion>;
}) {
  const progress = useQuestionRoundStore(
    (state) => state.byMessageId[messageId] ?? EMPTY_ROUND_PROGRESS,
  );
  const update = useQuestionRoundStore((state) => state.update);
  const done = questions.filter((question) => progress.answers[question.label]).length;
  const current = questions[progress.index];
  const open = (index: number) => {
    update(messageId, { index });
    document
      .querySelector(`[data-question-step="${messageId}:${questions[index]?.label}"]`)
      ?.scrollIntoView({ block: "center", behavior: "smooth" });
  };
  return (
    <ComposerBanner.Attachment>
      <ComposerBanner.Root
        data-chat-composer-top-drawer="true"
        variant="info"
        style={STRIP_SURFACE}
      >
        <div className="flex items-center gap-3 px-3 py-1.5">
          <RoundProgress done={done} total={questions.length} />
          {current && done < questions.length ? (
            <button
              type="button"
              className="min-w-0 flex-1 truncate text-start text-muted-foreground text-xs hover:text-foreground"
              onClick={() => open(progress.index)}
            >
              <span className="font-mono">{current.label}</span> {current.title}
            </button>
          ) : (
            <span className="flex-1" />
          )}
          <ol className="flex shrink-0 gap-1">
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
                        : answer
                          ? "bg-foreground/10 text-foreground"
                          : "text-muted-foreground hover:bg-foreground/5",
                      index === progress.index &&
                        done < questions.length &&
                        "ring-1 ring-foreground/40",
                    )}
                    onClick={() => open(index)}
                  >
                    {question.label}
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}
