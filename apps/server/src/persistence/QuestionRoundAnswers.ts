import {
  IsoDateTime,
  MessageId,
  QuestionRoundAnswer,
  type QuestionRoundAnswerRecord,
  type QuestionRoundSetAnswerInput,
} from "@t3tools/contracts";
import * as NodeSqliteClient from "@t3tools/shared/nodeSqliteClient";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Schema from "effect/Schema";
import * as SqlClient from "effect/sql/SqlClient";
import * as SqlSchema from "effect/sql/SqlSchema";

import {
  PersistenceDecodeError,
  PersistenceSqlError,
  type QuestionRoundAnswersRepositoryError,
} from "./Errors.ts";

const QuestionRoundAnswerRow = Schema.Struct({
  messageId: MessageId,
  questionLabel: Schema.String,
  answerJson: Schema.String,
  answeredAt: IsoDateTime,
});

const decodeAnswerJson = Schema.decodeUnknownEffect(Schema.fromJsonString(QuestionRoundAnswer));
const encodeAnswerJson = Schema.encodeUnknownEffect(Schema.fromJsonString(QuestionRoundAnswer));

export class QuestionRoundAnswersRepository extends Context.Service<
  QuestionRoundAnswersRepository,
  {
    readonly listByThread: (
      threadId: string,
    ) => Effect.Effect<
      ReadonlyArray<QuestionRoundAnswerRecord>,
      QuestionRoundAnswersRepositoryError
    >;
    readonly set: (
      input: QuestionRoundSetAnswerInput,
    ) => Effect.Effect<IsoDateTime | null, QuestionRoundAnswersRepositoryError>;
  }
>()("t3/persistence/QuestionRoundAnswers/QuestionRoundAnswersRepository") {}

function toSqlOrDecodeError(sqlOperation: string, decodeOperation: string) {
  return (cause: unknown): QuestionRoundAnswersRepositoryError =>
    Schema.isSchemaError(cause)
      ? PersistenceDecodeError.fromSchemaError(decodeOperation, cause)
      : new PersistenceSqlError({ operation: sqlOperation, cause });
}

const make = Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  const listRows = SqlSchema.findAll({
    Request: Schema.String,
    Result: QuestionRoundAnswerRow,
    execute: (threadId) =>
      sql`
        SELECT
          message_id AS "messageId",
          question_label AS "questionLabel",
          answer_json AS "answerJson",
          answered_at AS "answeredAt"
        FROM question_round_answers
        WHERE thread_id = ${threadId}
        ORDER BY message_id, question_label
      `,
  });

  return QuestionRoundAnswersRepository.of({
    listByThread: Effect.fn("QuestionRoundAnswersRepository.listByThread")(function (threadId) {
      return listRows(threadId).pipe(
        NodeSqliteClient.readOnly,
        Effect.flatMap((rows) =>
          Effect.forEach(rows, (row) =>
            decodeAnswerJson(row.answerJson).pipe(
              Effect.map((answer): QuestionRoundAnswerRecord => ({
                messageId: row.messageId,
                questionLabel: row.questionLabel,
                answer,
                answeredAt: row.answeredAt,
              })),
            ),
          ),
        ),
        Effect.mapError(toSqlOrDecodeError("listQuestionRoundAnswers", "QuestionRoundAnswer")),
      );
    }),

    set: Effect.fn("QuestionRoundAnswersRepository.set")(function* (input) {
      if (input.answer === null) {
        yield* sql`
          DELETE FROM question_round_answers
          WHERE thread_id = ${input.threadId}
            AND message_id = ${input.messageId}
            AND question_label = ${input.questionLabel}
        `.pipe(
          Effect.mapError(
            (cause) => new PersistenceSqlError({ operation: "deleteQuestionRoundAnswer", cause }),
          ),
        );
        return null;
      }
      const answerJson = yield* encodeAnswerJson(input.answer).pipe(
        Effect.mapError(toSqlOrDecodeError("setQuestionRoundAnswer", "QuestionRoundAnswer")),
      );
      const answeredAt = IsoDateTime.make(DateTime.formatIso(yield* DateTime.now));
      yield* sql`
        INSERT INTO question_round_answers (
          thread_id,
          message_id,
          question_label,
          answer_json,
          answered_at
        )
        VALUES (
          ${input.threadId},
          ${input.messageId},
          ${input.questionLabel},
          ${answerJson},
          ${answeredAt}
        )
        ON CONFLICT (thread_id, message_id, question_label)
        DO UPDATE SET answer_json = excluded.answer_json, answered_at = excluded.answered_at
      `.pipe(
        Effect.mapError(
          (cause) => new PersistenceSqlError({ operation: "setQuestionRoundAnswer", cause }),
        ),
      );
      return answeredAt;
    }),
  });
});

export const layer = Layer.effect(QuestionRoundAnswersRepository, make);
