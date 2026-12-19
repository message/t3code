import type { MessageId, ScopedThreadRef } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { useRef } from "react";

import { SpeechTextField, TextFieldSpeechControls } from "~/speech/useTextFieldSpeech";
import { cn } from "~/lib/utils";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import { Radio, RadioGroup } from "../ui/radio-group";
import { Textarea } from "../ui/textarea";
import { ComposerDictationLevel } from "./ComposerSpeechButton";
import {
  formatRoundAnswers,
  reasonOnly,
  toList,
  type RoundAnswer,
  type RoundQuestion,
} from "./questionRound";
import { RecommendationBox, RecommendedReason, RecommendedTag } from "./QuestionRoundParts";
import { EMPTY_ROUND_PROGRESS, useQuestionRoundStore } from "./questionRoundStore";

/** Answers the open question of a round in place; the last answer puts them all in the composer. */
export function QuestionRoundAnswer({
  messageId,
  questions,
  cwd,
  threadRef,
  disabled,
  earlier,
  onSend,
}: {
  readonly messageId: MessageId;
  readonly questions: ReadonlyArray<RoundQuestion>;
  readonly cwd: string | undefined;
  readonly threadRef: ScopedThreadRef;
  readonly disabled: boolean;
  /** Newer messages followed this round. */
  readonly earlier: boolean;
  readonly onSend: (text: string) => void;
}) {
  const gt = useGT();
  const progress = useQuestionRoundStore(
    (state) => state.byMessageId[messageId] ?? EMPTY_ROUND_PROGRESS,
  );
  const update = useQuestionRoundStore((state) => state.update);
  const answerRef = useRef<HTMLTextAreaElement>(null);
  const { index, answers, picks, drafts } = progress;
  const question = questions[index];
  if (!question) return null;

  const answer = answers[question.label];
  // "Other" is picked like an option: its index is the one after the last option.
  const picksOf = ({ label, recommended }: RoundQuestion) => picks[label] ?? recommended;
  const draftKey = (of: RoundQuestion) => `${of.label}:${picksOf(of).join()}`;
  // Questions can be answered in any order; one with an open edit is not answered yet.
  const settled = questions.filter((of) => answers[of.label] && drafts[draftKey(of)] === undefined);
  const rest = [...questions.slice(index + 1), ...questions.slice(0, index)].filter(
    (of) => !settled.includes(of),
  );
  const picked = picksOf(question);
  const multiple = progress.multiple[question.label] ?? question.recommended.length > 1;
  const other = question.options.length;
  const writesOwn = other > 0 && picked.includes(other);
  const own = writesOwn ? (progress.own[question.label] ?? "") : "";
  const options = question.options.filter((_, position) => picked.includes(position));
  const asRecommended = picked.join() === question.recommended.join();
  const incomplete = !asRecommended && (writesOwn ? !own.trim() : options.length === 0);
  const draft = drafts[draftKey(question)];
  const setDraft = (text: string) =>
    update(messageId, { drafts: { ...drafts, [draftKey(question)]: text } });
  const otherDrafts = { ...drafts, [draftKey(question)]: undefined };
  const cancelDraft = () => update(messageId, { drafts: otherDrafts });
  const edited = answer?.kind === "edit";
  const suggestion = asRecommended
    ? question.recommendation
    : options.length === 1
      ? options[0]!.text
      : toList(options.map(({ text }) => text));
  const asSuggested: RoundAnswer = asRecommended
    ? { kind: "accept" }
    : { kind: "pick", options, own };
  const shownAnswer = edited ? answer.text : suggestion;
  const editingField = writesOwn || draft !== undefined;

  const pick = (next: ReadonlyArray<number>) => {
    // The saved answer was for the other options, so the question is open again.
    update(messageId, {
      picks: { ...picks, [question.label]: next.toSorted((a, b) => a - b) },
      answers: { ...answers, [question.label]: undefined },
      drafts: edited ? { ...drafts, [draftKey(question)]: answer.text } : drafts,
    });
  };
  const toggle = (position: number) =>
    pick(
      picked.includes(position)
        ? picked.filter((other) => other !== position)
        : [...picked, position],
    );
  const toggleMultiple = () => {
    if (multiple && picked.length !== 1) pick([picked[0] ?? question.recommended[0] ?? 0]);
    update(messageId, { multiple: { ...progress.multiple, [question.label]: !multiple } });
  };
  const setOwn = (text: string) =>
    update(messageId, {
      own: { ...progress.own, [question.label]: text },
      answers: { ...answers, [question.label]: undefined },
    });

  const choose = (next: RoundAnswer) => {
    if (disabled || (incomplete && next.kind !== "skip" && next.kind !== "explain")) return;
    const nextAnswers = { ...answers, [question.label]: next };
    const nextOpen = rest[0];
    update(messageId, {
      answers: nextAnswers,
      drafts: otherDrafts,
      // Past the last question nothing is open, so a second click cannot add the answers twice.
      index: nextOpen ? questions.indexOf(nextOpen) : questions.length,
    });
    if (!nextOpen) onSend(formatRoundAnswers(questions, nextAnswers, { earlier }));
  };
  const saveDraft = () => {
    // An emptied field shows the suggestion as its placeholder, so that is what it saves.
    choose(draft?.trim() ? { kind: "edit", text: draft } : asSuggested);
  };
  const submitShown = () => choose(edited ? answer : asSuggested);

  const control = (position: number) =>
    multiple ? (
      <Checkbox
        variant="contrast"
        className="mt-0.5"
        checked={picked.includes(position)}
        disabled={disabled}
        onCheckedChange={() => toggle(position)}
      />
    ) : (
      <Radio value={position} className="mt-0.5" />
    );

  const rowClass = (position: number) =>
    cn(
      "flex items-start gap-2.5 rounded-lg px-2 py-1 text-sm leading-6",
      disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
      picked.includes(position)
        ? "bg-foreground/[0.05] text-foreground"
        : cn("text-muted-foreground", !disabled && "hover:bg-foreground/[0.04]"),
    );
  const optionRows = (
    <div className="-mx-2 space-y-0.5">
      {question.options.map(({ marker, text }, position) => (
        <label key={marker} className={rowClass(position)}>
          {control(position)}
          <span className="min-w-0 flex-1">
            <ChatMarkdown text={text} cwd={cwd} threadRef={threadRef} lineBreaks />
            {question.recommended.includes(position) && question.reason ? (
              <RecommendedReason>
                <ChatMarkdown
                  text={reasonOnly(text, question.reason)}
                  cwd={cwd}
                  threadRef={threadRef}
                  lineBreaks
                />
              </RecommendedReason>
            ) : null}
          </span>
          {question.recommended.includes(position) ? <RecommendedTag /> : null}
        </label>
      ))}
      <div className="relative">
        <label className={rowClass(other)}>
          {control(other)}
          <T context="option: the user writes their own answer">Other</T>
        </label>
        <div className="absolute inset-y-0 end-0 flex items-center">
          <Button
            type="button"
            size="xs"
            variant="ghost-muted"
            disabled={disabled}
            onClick={toggleMultiple}
          >
            {multiple ? <T>Pick only one</T> : <T>Pick several</T>}
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <SpeechTextField
      environmentId={threadRef.environmentId}
      ownerKey={JSON.stringify([
        "question-answer",
        threadRef.environmentId,
        threadRef.threadId,
        messageId,
        question.label,
        writesOwn ? "own" : draftKey(question),
      ])}
      text={writesOwn ? own : (draft ?? "")}
      textareaRef={answerRef}
      onTextChange={writesOwn ? setOwn : setDraft}
      disabled={disabled || !editingField}
    >
      {(speech) => {
        const dictating = speech.blocksSubmission;
        const keys =
          (submit: () => void, cancel?: () => void) =>
          (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              event.stopPropagation();
              if (!dictating) submit();
            } else if (event.key === "Escape" && cancel) {
              event.preventDefault();
              event.stopPropagation();
              cancel();
            }
          };
        return (
          <div className="space-y-2">
            {other > 0 ? (
              multiple ? (
                <div role="group" aria-label={question.title}>
                  {optionRows}
                </div>
              ) : (
                <RadioGroup
                  aria-label={question.title}
                  value={picked[0]}
                  disabled={disabled}
                  onValueChange={(position) => pick([position])}
                >
                  {optionRows}
                </RadioGroup>
              )
            ) : null}
            {writesOwn ? (
              <Textarea
                key="own"
                ref={answerRef}
                autoFocus
                rows={1}
                readOnly={speech.freezesEditor}
                aria-label={gt`Your answer`}
                placeholder={
                  options.length > 0 ? gt`Add to the options you picked` : gt`Write your own answer`
                }
                value={own}
                disabled={disabled}
                onChange={(event) => setOwn(event.target.value)}
                onKeyDown={keys(submitShown)}
              />
            ) : draft === undefined ? (
              // The picked radio already says it; the box is for a written answer.
              other > 0 && !edited ? null : (
                // Same box as the textarea below, so Edit changes the text in place.
                <RecommendationBox own={edited || !asRecommended}>
                  <ChatMarkdown
                    text={incomplete ? gt`Pick at least one option.` : shownAnswer}
                    cwd={cwd}
                    threadRef={threadRef}
                    lineBreaks
                    className="text-foreground"
                  />
                </RecommendationBox>
              )
            ) : (
              <Textarea
                key="draft"
                ref={answerRef}
                autoFocus
                rows={1}
                readOnly={speech.freezesEditor}
                aria-label={gt`Your answer`}
                placeholder={suggestion}
                value={draft}
                disabled={disabled}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={keys(saveDraft, cancelDraft)}
              />
            )}
            <div className="flex items-center justify-end gap-1.5">
              {editingField ? (
                <>
                  {speech.state.phase === "recording" || speech.state.phase === "transcribing" ? (
                    <div className="flex w-28">
                      <ComposerDictationLevel
                        ownerKey={speech.ownerKey}
                        live={speech.state.phase === "recording"}
                        size="compact"
                      />
                    </div>
                  ) : null}
                  <TextFieldSpeechControls speech={speech} disabled={disabled} />
                </>
              ) : null}
              {draft === undefined ? (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost-muted"
                    disabled={disabled}
                    onClick={() => choose({ kind: "explain" })}
                  >
                    <T context="button: ask the agent to explain this question">Explain</T>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost-muted"
                    disabled={disabled}
                    onClick={() => choose({ kind: "skip" })}
                  >
                    <T context="button: leave this question for later">Skip</T>
                  </Button>
                  {writesOwn ? null : (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={disabled || incomplete}
                      onClick={() => setDraft(shownAnswer)}
                    >
                      <T context="button: change the recommended answer">Edit</T>
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={disabled || incomplete || dictating}
                    onClick={submitShown}
                  >
                    {edited || !asRecommended ? (
                      <T>Use this answer</T>
                    ) : (
                      <T context="button: go with the recommended answer">Accept</T>
                    )}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost-muted"
                    disabled={disabled}
                    onClick={() => {
                      speech.cancel();
                      cancelDraft();
                    }}
                  >
                    <T>Cancel</T>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={disabled || dictating}
                    onClick={saveDraft}
                  >
                    <T>Use this answer</T>
                  </Button>
                </>
              )}
            </div>
          </div>
        );
      }}
    </SpeechTextField>
  );
}
