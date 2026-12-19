import type { MessageId, ScopedThreadRef, TimestampFormat } from "@t3tools/contracts";
import { T, useMessages } from "gt-react";

import { cn } from "~/lib/utils";
import { formatChatTimestampTooltip, formatDayAwareTimestamp } from "../../timestampFormat";
import ChatMarkdown from "../ChatMarkdown";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { capitalize, reasonOnly, type RoundAnswer, type RoundQuestion } from "./questionRound";
import { QuestionRoundAnswer } from "./QuestionRoundAnswer";
import {
  CollapsibleRoundAnswer,
  RecommendationBox,
  RecommendedReason,
  RecommendedTag,
} from "./QuestionRoundParts";
import { resolveQuestionRoundIndex, useQuestionRoundStore } from "./questionRoundStore";

const FIRST_QUESTION = /^❓/m;
const SEPARATOR = /^---\s*$/gm;

/** The prose the agent wrote around the questions: an opening line and what comes next. */
function roundProse(text: string) {
  const start = FIRST_QUESTION.exec(text)?.index ?? 0;
  const lastRecommendation = text.lastIndexOf("➡");
  const separators = [...text.matchAll(SEPARATOR)].filter(
    (match) => match.index > lastRecommendation,
  );
  const after = separators[0];
  return {
    intro: text.slice(0, start).trim(),
    outro: after ? text.slice(after.index + after[0].length).trim() : "",
  };
}

function answerText(question: RoundQuestion, answer: RoundAnswer): string | null {
  switch (answer.kind) {
    case "accept":
      return question.options.length > 0 && question.recommended.length > 0
        ? question.recommended.map((index) => question.options[index]?.text).join("; ")
        : question.recommendation;
    case "pick":
      return [...answer.options.map(({ text }) => text), answer.own.trim()]
        .filter(Boolean)
        .join("; ");
    case "edit":
      return answer.text;
    case "skip":
    case "explain":
      return null;
  }
}

/** A round of questions from the grilling format, one step per question on a rail instead of raw markdown. */
export function QuestionRoundBody({
  text,
  questions,
  messageId,
  earlier,
  cwd,
  threadRef,
  disabled,
  timestampFormat,
  onSend,
}: {
  readonly text: string;
  readonly questions: ReadonlyArray<RoundQuestion>;
  readonly messageId: MessageId;
  /** Newer messages followed this round; it can still be answered. */
  readonly earlier: boolean;
  readonly cwd: string | undefined;
  readonly threadRef: ScopedThreadRef | undefined;
  readonly disabled: boolean;
  readonly timestampFormat: TimestampFormat;
  readonly onSend: ((text: string) => void) | undefined;
}) {
  const m = useMessages();
  const progress = useQuestionRoundStore((state) => state.byMessageId[messageId]);
  const update = useQuestionRoundStore((state) => state.update);
  const { intro, outro } = roundProse(text);
  const live = Boolean(onSend && threadRef);
  const activeIndex = resolveQuestionRoundIndex(progress, questions);
  const answerTimestamp = (answeredAt: string | undefined) =>
    answeredAt ? (
      <SharedTooltipTrigger
        render={<span className="shrink-0 text-muted-foreground/70 text-xs tabular-nums" />}
        label={formatChatTimestampTooltip(answeredAt, timestampFormat, m)}
      >
        {formatDayAwareTimestamp(answeredAt, timestampFormat, undefined, undefined, m)}
      </SharedTooltipTrigger>
    ) : null;
  const md = (value: string, className?: string) => (
    <ChatMarkdown
      text={value}
      cwd={cwd}
      threadRef={threadRef}
      lineBreaks
      className={className ?? ""}
    />
  );

  return (
    <div className="space-y-3">
      {intro ? md(intro) : null}
      <ol className="space-y-2">
        {questions.map((question, index) => {
          const current = live && activeIndex === index;
          const answer = current ? undefined : progress?.answers[question.label];
          const answeredAt = current ? undefined : progress?.answeredAt[question.label];
          const given = answer ? answerText(question, answer) : undefined;
          return (
            <li
              key={question.label}
              data-question-step={`${messageId}:${question.label}`}
              className={cn(
                "relative grid grid-cols-[2.5rem_minmax(0,1fr)] pb-5 last:pb-0",
                live && !current && "cursor-pointer",
              )}
              onClick={live && !current ? () => update(messageId, { index }) : undefined}
            >
              {index < questions.length - 1 ? (
                <span
                  aria-hidden
                  className="absolute start-5 top-9 bottom-2 w-0.5 rounded-full bg-border"
                />
              ) : null}
              <span
                aria-hidden
                className={cn("relative text-center text-lg leading-6", answer && "grayscale")}
              >
                ❓
              </span>
              <div className="min-w-0 space-y-2">
                <h4 className="flex items-baseline gap-2 leading-6">
                  <span className="font-mono text-secondary-label text-xs">{question.label}</span>
                  <span
                    className={cn(
                      "font-semibold text-foreground",
                      current && "text-info-foreground",
                    )}
                  >
                    {question.title}
                  </span>
                </h4>
                {answer?.kind === "skip" ? (
                  <p className="flex items-baseline gap-2 text-muted-foreground text-sm">
                    <T>Skipped</T>
                    {answerTimestamp(answeredAt)}
                  </p>
                ) : answer?.kind === "explain" ? (
                  <p className="flex items-baseline gap-2 text-muted-foreground text-sm">
                    <T>Asked to explain</T>
                    {answerTimestamp(answeredAt)}
                  </p>
                ) : given !== undefined && given !== null ? (
                  <div className="space-y-1 text-sm">
                    <div className="flex gap-2">
                      <span aria-hidden>💬</span>
                      <CollapsibleRoundAnswer>
                        {md(given, "text-foreground/85")}
                      </CollapsibleRoundAnswer>
                    </div>
                    {answeredAt ? <div className="ps-6">{answerTimestamp(answeredAt)}</div> : null}
                  </div>
                ) : (
                  <>
                    {question.body ? md(capitalize(question.body), "text-foreground/85") : null}
                    {current && onSend && threadRef ? (
                      <QuestionRoundAnswer
                        messageId={messageId}
                        questions={questions}
                        cwd={cwd}
                        threadRef={threadRef}
                        disabled={disabled}
                        earlier={earlier}
                        onSend={onSend}
                      />
                    ) : (
                      <QuestionChoices question={question} md={md} />
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {outro ? md(outro, "text-foreground/80") : null}
    </div>
  );
}

function QuestionChoices({
  question,
  md,
}: {
  readonly question: RoundQuestion;
  readonly md: (value: string, className?: string) => React.ReactNode;
}) {
  if (question.options.length === 0) {
    return (
      <RecommendationBox own={false}>
        {md(question.recommendation, "text-foreground")}
      </RecommendationBox>
    );
  }
  return (
    <ul className="space-y-0.5">
      {question.options.map((option, position) => {
        const recommended = question.recommended.includes(position);
        return (
          <li
            key={option.marker}
            className={cn(
              "flex items-start gap-2.5 rounded-lg px-2 py-1 text-sm leading-6 -mx-2",
              recommended ? "bg-foreground/[0.05] text-foreground" : "text-muted-foreground",
            )}
          >
            <span
              className={cn(
                "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border text-2xs leading-none",
                recommended ? "border-foreground/50 text-foreground" : "border-border",
              )}
            >
              {option.marker}
            </span>
            <div className="min-w-0 flex-1">
              {md(option.text)}
              {recommended && question.reason ? (
                <RecommendedReason>
                  {md(reasonOnly(option.text, question.reason))}
                </RecommendedReason>
              ) : null}
            </div>
            {recommended ? <RecommendedTag /> : null}
          </li>
        );
      })}
    </ul>
  );
}
