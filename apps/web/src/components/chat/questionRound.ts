export interface RoundOption {
  /** How the agent numbered it: "2" or "b". */
  readonly marker: string;
  readonly text: string;
}

/** One question of a round an agent asked in prose, with the answer it recommends. */
export interface RoundQuestion {
  readonly label: string;
  readonly title: string;
  readonly body: string;
  readonly recommendation: string;
  /** The answers to pick from, taken out of the body. Empty for an open question. */
  readonly options: ReadonlyArray<RoundOption>;
  /** Indexes of the recommended options. More than one means the question takes several. */
  readonly recommended: ReadonlyArray<number>;
  /** The text refers to an option by its marker, so the markers have to be visible. */
  readonly showMarkers: boolean;
  /** What the agent said after naming the recommended option, without the option itself. */
  readonly reason?: string;
}

export type RoundAnswer =
  | { readonly kind: "accept" }
  | {
      readonly kind: "pick";
      readonly options: ReadonlyArray<RoundOption>;
      /** The user's own option, next to the picked ones or instead of them. */
      readonly own: string;
    }
  | { readonly kind: "edit"; readonly text: string }
  | { readonly kind: "skip" }
  | { readonly kind: "explain" };

/** "❓ **Q1** - **Title**:", "❓ **Q1 — Title**", "### Q1: Title": agents drift from the template. */
const QUESTION_START =
  /^(#{1,6}[ \t]+)?(❓️?[ \t]*)?(\*\*)?(Q\d+)(\*\*)?[ \t]*(?:[-–—:.][ \t]*)?/gmu;

/** The heading's title and how much of the line it takes, or null for prose that mentions "Q1". */
function readHeading(start: RegExpExecArray, text: string) {
  const [prefix, hash, mark, open, label = "", close] = start;
  // A plain "Q1 …" line is prose; a heading has a mark, bold or a markdown heading.
  if (!hash && !mark && !open) return null;
  const from = start.index + prefix.length;
  const lineEnd = text.indexOf("\n", from);
  const rest = text.slice(from, lineEnd < 0 ? undefined : lineEnd);
  // Inside one bold run with the label ("**Q1 — Title**") or a bold title of its own.
  const boldFrom = open && !close ? 0 : rest.startsWith("**") ? 2 : -1;
  const boldEnd = boldFrom < 0 ? -1 : rest.indexOf("**", boldFrom);
  const plain = rest.split(/:(?:\s|$)/)[0] ?? "";
  const [title, taken] =
    boldEnd >= 0 ? [rest.slice(boldFrom, boldEnd), boldEnd + 2] : [plain, plain.length];
  const end = from + taken + (rest.slice(taken).startsWith(":") ? 1 : 0);
  const clean = title
    .replaceAll("`", "")
    .replace(/[:\s]+$/, "")
    .trim();
  const explicit = Boolean(hash || mark || (open && close));
  return clean ? { label, title: clean, index: start.index, end, explicit } : null;
}
const RECOMMENDATION_MARKER = /^➡️?/m;
const SEPARATOR = /^---\s*$/m;

const OPTION = /^(\s*)(?:[-*+]\s+)?(\*\*)?(?:\((\d+|\p{L})\)|(\d+|\p{L})[.)])(\*\*)?\s+(.+)$/u;
/** "Option 2.", "(c): …", "Take (a), …": the recommendation opens by naming one option. */
const NAMED_OPTION =
  /^\**(?:\p{L}+\s+){0,3}\**\(?(\d+|\p{L})\)?\**(?=\s*(?:[.,:;—–-]|$)|\s+\()\s*(?:[.,:;—–-]\**)?\s*/u;

const NAMED = String.raw`\**\(?(?:\d+|\p{L})\)?\**(?![\p{Script=Latin}\p{Script=Cyrillic}\d])`;
// Only words for "and": "1, or 3 if it fails" and "1, not 3" recommend one option.
const AND = String.raw`(?:\s*[+&]\s*|[,、，]?\s+(?:and|und|och|et|e|y|i|и)\s+|\s*(?:と|和|및|와|과)\s*)`;
const COMMA = String.raw`\s*[,、，]\s*`;
/** "1 and 3", "Options (a), (c)." A comma alone must end the phrase: "1, 2 days of work". */
const NAMED_OPTIONS = new RegExp(
  String.raw`^\**(?:\p{L}+\s+){0,3}(${NAMED}(?:(?:${AND}|${COMMA})${NAMED})*(?:${AND}${NAMED}|${COMMA}${NAMED}(?=\s*(?:[.,:;。\p{Pd}]|$))))`,
  "iu",
);
const NAMED_RANGE = /^(\**(?:\p{L}+\s+){0,3}\**)(\d+)[-–](\d+)(?=\**\s*(?:[.,:;。]|$))/u;

/** Indexes of the options the recommendation opens with, when it names more than one. */
function severalNamed(recommendation: string, options: ReadonlyArray<RoundOption>): number[] {
  const indexOf = (marker: string) =>
    options.findIndex((option) => option.marker.toLowerCase() === marker.toLowerCase());
  const [, , from = "", to = ""] = NAMED_RANGE.exec(recommendation) ?? [];
  if (indexOf(from) >= 0 && indexOf(from) < indexOf(to)) {
    return options.map((_, index) => index).slice(indexOf(from), indexOf(to) + 1);
  }
  const run = NAMED_OPTIONS.exec(recommendation)?.[1] ?? "";
  const named = run
    .split(new RegExp(`${AND}|${COMMA}`, "iu"))
    .map((item) => indexOf(item.replace(/[*()]/g, "")));
  return named.length > 1 && !named.includes(-1)
    ? [...new Set(named)].toSorted((a, b) => a - b)
    : [];
}

/** "Option 2. It is simpler." → "<text of option 2>. It is simpler.", readable on its own. */
function spellOut(option: RoundOption, reason: string): string {
  if (!reason) return option.text;
  const sentence = reason.charAt(0).toUpperCase() + reason.slice(1);
  return option.text.includes("\n")
    ? `${option.text}\n\n${sentence}`
    : `${option.text.replace(/[^.!?…]$/u, "$&.")} ${sentence}`;
}

/** The opener may have taken the "**" that started a bold run ending later in the text. */
const closeBold = (text: string) =>
  text.split("**").length % 2 === 0 ? text.replace("**", "") : text;

const refersTo = (text: string, { marker }: RoundOption) =>
  new RegExp(
    /\d/.test(marker) ? `(?<![\\d.])${marker}(?![\\d.]\\d|\\d)` : `\\(${marker}\\)`,
    "iu",
  ).test(text);

/**
 * A list is a choice only when the recommendation names one of its items: agents also
 * list steps and facts, with a recommendation like "Yes".
 */
function parseOptions(
  body: string,
  recommendation: string,
): Omit<RoundQuestion, "label" | "title"> {
  const options: RoundOption[] = [];
  const prose: string[] = [];
  let indent: string | null = null;
  let inList = false;
  for (const line of body.split("\n")) {
    const [, lineIndent = "", open, bracketed, plain, close, text = ""] = OPTION.exec(line) ?? [];
    const marker = open || !close ? (bracketed ?? plain) : undefined;
    const last = options.at(-1);
    if (marker !== undefined && (indent ?? lineIndent) === lineIndent) {
      indent = lineIndent;
      inList = true;
      options.push({ marker, text: (open && !close ? open + text : text).trim() });
    } else if (inList && last && (line.trim() === "" || /^\s/.test(line))) {
      options[options.length - 1] = { ...last, text: `${last.text}\n${line}`.trimEnd() };
    } else {
      inList = false;
      prose.push(line);
    }
  }
  const choices = options.map(({ marker, text }) => ({ marker, text: text.replace(/[;,]$/, "") }));
  const opening = recommendation.replaceAll("*", "").toLowerCase();
  const [opener = "", named] = NAMED_OPTION.exec(recommendation) ?? [];
  const recommended = choices.findIndex(
    ({ marker, text }) =>
      marker.toLowerCase() === named?.toLowerCase() ||
      opening.startsWith(text.replaceAll("*", "").replace(/\.$/, "").toLowerCase()),
  );
  const distinct = new Set(options.map(({ marker }) => marker)).size === options.length;
  const choice = choices[recommended];
  const several = severalNamed(recommendation, choices);
  if ((!choice && several.length < 2) || options.length < 2 || !distinct) {
    return { body, recommendation, options: [], recommended: [], showMarkers: false };
  }
  const prompt = prose.join("\n").trim();
  if (!choice || several.length > 1) {
    return {
      body: prompt,
      recommendation,
      options: choices,
      recommended: several,
      showMarkers: true,
    };
  }
  const reason =
    choice.marker.toLowerCase() === named?.toLowerCase()
      ? closeBold(recommendation.slice(opener.length))
      : undefined;
  const text = [reason ?? recommendation, ...choices.map((option) => option.text)].join("\n");
  return {
    body: prompt,
    recommendation: reason === undefined ? recommendation : spellOut(choice, reason),
    ...(reason ? { reason } : {}),
    options: choices,
    recommended: [recommended],
    showMarkers: choices.some((option) => refersTo(text, option)),
  };
}

/**
 * Reads the question format of the "grilling" skill. Null when any question lacks a
 * recommendation, so a round is never shown with a question missing.
 */
export function parseQuestionRound(text: string): ReadonlyArray<RoundQuestion> | null {
  const headings = [...text.matchAll(QUESTION_START)].flatMap(
    (start) => readHeading(start, text) ?? [],
  );
  const questions: RoundQuestion[] = [];
  for (const [index, { label, title, end, explicit }] of headings.entries()) {
    const content = text.slice(end, headings[index + 1]?.index);
    const marker = RECOMMENDATION_MARKER.exec(content);
    if (!marker) {
      // Bold references to earlier questions can look like headings in the introduction.
      if (!explicit && questions.length === 0) continue;
      return null;
    }
    // A separator ends the recommendation: prose may follow the last question.
    const recommendation = content
      .slice(marker.index + marker[0].length)
      .split(SEPARATOR)[0]
      ?.trim();
    if (!recommendation) return null;
    questions.push({
      label,
      title,
      ...parseOptions(content.slice(0, marker.index).trim(), recommendation),
    });
  }
  return questions.length > 0 ? questions : null;
}

export const toList = (items: ReadonlyArray<string>) =>
  items.map((item) => `- ${item.replaceAll("\n", "\n  ")}`).join("\n");

/** The message the agent receives. It stays English, like all text written for agents. */
export function formatRoundAnswers(
  questions: ReadonlyArray<RoundQuestion>,
  answers: Readonly<Record<string, RoundAnswer | undefined>>,
  { earlier = false }: { readonly earlier?: boolean } = {},
): string {
  const body = questions
    .map(({ label, recommendation, options }) => {
      const answer = answers[label];
      switch (answer?.kind) {
        case "accept":
          return `${label}: ${recommendation}`;
        case "pick": {
          const own = answer.own.trim();
          const items = [...answer.options.map(({ text }) => text), ...(own ? [own] : [])];
          return items.length === 1 ? `${label}: ${items[0]}` : `${label}:\n${toList(items)}`;
        }
        case "edit":
          return `${label}: ${answer.text.trim()}`;
        case "explain": {
          const scope = options.length > 0 ? " between the options" : "";
          return `${label}: please explain this question in more detail and plain language (ELI5), with concrete examples and tradeoffs${scope}; don't treat it as answered yet`;
        }
        default:
          return `${label}: skipping for now; don't treat it as agreement, come back to it later`;
      }
    })
    .join("\n\n");
  // A newer round may reuse the same labels, so say which round these answer.
  const first = questions[0];
  return earlier && first
    ? // oxlint-disable-next-line t3code/no-untranslated-copy -- written for the agent, stays English
      `Answers to your earlier questions (${first.label} "${first.title}"):\n\n${body}`
    : body;
}

export const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

/** "(a), breeding: …" names the option again before the reason; the rail shows it once. */
export function reasonOnly(option: string, reason: string) {
  const lead = /^\*\*(.+?)\*\*/.exec(option)?.[1];
  const trimmed =
    lead && reason.toLowerCase().startsWith(lead.toLowerCase())
      ? reason.slice(lead.length).replace(/^\s*[:,—–-]\s*/, "")
      : reason;
  return capitalize(trimmed);
}
