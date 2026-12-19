import * as Effect from "effect/Effect";
import * as SqlClient from "effect/sql/SqlClient";

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient;

  // Delete cleared answers; only answered questions keep a row and timestamp.
  yield* sql`
    CREATE TABLE IF NOT EXISTS question_round_answers (
      thread_id TEXT NOT NULL,
      message_id TEXT NOT NULL,
      question_label TEXT NOT NULL,
      answer_json TEXT NOT NULL,
      answered_at TEXT NOT NULL,
      PRIMARY KEY (thread_id, message_id, question_label)
    ) WITHOUT ROWID
  `;
});
