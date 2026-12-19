import type { MessageId, QuestionRoundAnswerRecord } from "@t3tools/contracts";
import { create } from "zustand";

import type { RoundAnswer, RoundQuestion } from "./questionRound";

export interface QuestionRoundProgress {
  /** Undefined until the user opens or answers a question in this session, so persisted rounds land on the first open question. */
  readonly index: number | undefined;
  readonly answers: Readonly<Record<string, RoundAnswer | undefined>>;
  /** ISO timestamp when each question label was answered on the server (or optimistically in this session). */
  readonly answeredAt: Readonly<Record<string, string | undefined>>;
  /** Picked option indexes by question label, once they differ from the recommended ones. */
  readonly picks: Readonly<Record<string, ReadonlyArray<number>>>;
  /** Whether a question takes several options, when the user overrules the detected mode. */
  readonly multiple: Readonly<Record<string, boolean>>;
  /** The text of the "Other" option by question label. */
  readonly own: Readonly<Record<string, string>>;
  /** Open edits by question label and options, kept while the user looks at another one. */
  readonly drafts: Readonly<Record<string, string | undefined>>;
  readonly dismissed: boolean;
}

export const EMPTY_ROUND_PROGRESS: QuestionRoundProgress = {
  index: undefined,
  answers: {},
  answeredAt: {},
  picks: {},
  multiple: {},
  own: {},
  drafts: {},
  dismissed: false,
};

/** Returns the active question index, defaulting to the first unanswered question (or `questions.length` when all are answered). */
export function resolveQuestionRoundIndex(
  progress: QuestionRoundProgress | undefined,
  questions: ReadonlyArray<RoundQuestion>,
): number {
  if (progress?.index !== undefined) return progress.index;
  const firstOpen = questions.findIndex((question) => !progress?.answers[question.label]);
  return firstOpen < 0 ? questions.length : firstOpen;
}

interface QuestionRoundStore {
  readonly byMessageId: Readonly<Record<MessageId, QuestionRoundProgress>>;
  readonly update: (messageId: MessageId, patch: Partial<QuestionRoundProgress>) => void;
  readonly setAnsweredAt: (messageId: MessageId, label: string, answeredAt: string | null) => void;
  readonly hydrate: (records: ReadonlyArray<QuestionRoundAnswerRecord>) => void;
}

/** Answers given so far, mirrored from the server so reloading or restarting keeps them. */
export const useQuestionRoundStore = create<QuestionRoundStore>()((set) => ({
  byMessageId: {},
  update: (messageId, patch) =>
    set((state) => ({
      byMessageId: {
        ...state.byMessageId,
        [messageId]: { ...(state.byMessageId[messageId] ?? EMPTY_ROUND_PROGRESS), ...patch },
      },
    })),
  setAnsweredAt: (messageId, label, answeredAt) =>
    set((state) => {
      const current = state.byMessageId[messageId] ?? EMPTY_ROUND_PROGRESS;
      if (current.answeredAt[label] === (answeredAt ?? undefined)) return state;
      return {
        byMessageId: {
          ...state.byMessageId,
          [messageId]: {
            ...current,
            answeredAt: { ...current.answeredAt, [label]: answeredAt ?? undefined },
          },
        },
      };
    }),
  hydrate: (records) => {
    if (records.length === 0) return;
    set((state) => {
      const next = { ...state.byMessageId };
      for (const record of records) {
        const current = next[record.messageId] ?? EMPTY_ROUND_PROGRESS;
        next[record.messageId] = {
          ...current,
          answers: { ...current.answers, [record.questionLabel]: record.answer },
          answeredAt: { ...current.answeredAt, [record.questionLabel]: record.answeredAt },
        };
      }
      return { byMessageId: next };
    });
  },
}));
