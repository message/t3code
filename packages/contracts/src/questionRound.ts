import * as Schema from "effect/Schema";
import { IsoDateTime, MessageId, ThreadId } from "./baseSchemas.ts";

export const QuestionRoundOption = Schema.Struct({
  marker: Schema.String,
  text: Schema.String,
});

export const QuestionRoundAnswer = Schema.Union([
  Schema.Struct({ kind: Schema.Literal("accept") }),
  Schema.Struct({
    kind: Schema.Literal("pick"),
    options: Schema.Array(QuestionRoundOption),
    own: Schema.String,
  }),
  Schema.Struct({ kind: Schema.Literal("edit"), text: Schema.String }),
  Schema.Struct({ kind: Schema.Literal("skip") }),
  Schema.Struct({ kind: Schema.Literal("explain") }),
]);
export type QuestionRoundAnswer = typeof QuestionRoundAnswer.Type;

export const QuestionRoundAnswerRecord = Schema.Struct({
  messageId: MessageId,
  questionLabel: Schema.String,
  answer: QuestionRoundAnswer,
  answeredAt: IsoDateTime,
});
export type QuestionRoundAnswerRecord = typeof QuestionRoundAnswerRecord.Type;

export const QuestionRoundListInput = Schema.Struct({
  threadId: ThreadId,
});
export type QuestionRoundListInput = typeof QuestionRoundListInput.Type;

export const QuestionRoundListResult = Schema.Struct({
  answers: Schema.Array(QuestionRoundAnswerRecord),
});
export type QuestionRoundListResult = typeof QuestionRoundListResult.Type;

export const QuestionRoundSetAnswerInput = Schema.Struct({
  threadId: ThreadId,
  messageId: MessageId,
  questionLabel: Schema.String,
  answer: Schema.NullOr(QuestionRoundAnswer),
});
export type QuestionRoundSetAnswerInput = typeof QuestionRoundSetAnswerInput.Type;

export const QuestionRoundSetAnswerResult = Schema.Struct({
  answeredAt: Schema.NullOr(IsoDateTime),
});
export type QuestionRoundSetAnswerResult = typeof QuestionRoundSetAnswerResult.Type;

export class QuestionRoundError extends Schema.TaggedError<QuestionRoundError>()(
  "QuestionRoundError",
  {
    message: Schema.String,
  },
) {}
