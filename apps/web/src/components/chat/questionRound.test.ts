import { expect, it } from "vite-plus/test";

import { formatRoundAnswers, parseQuestionRound } from "./questionRound";

const ROUND = `Here is what I found.

**Q7 is settled.** The server handles it.

**Q10: How this works.** The client reads the result.

❓ **Q1** - **Where does \`it\` live?**: Pick one:

1. Server
2. Client

➡️ Client.

It needs no wire change.

---

❓ **Q2** - **Scope**: Web only?

➡️ Yes.

---

The rest comes next round.`;

it("reads each question and keeps the prose around the round out of it", () => {
  expect(parseQuestionRound(ROUND)).toEqual([
    {
      label: "Q1",
      title: "Where does it live?",
      body: "Pick one:",
      options: [
        { marker: "1", text: "Server" },
        { marker: "2", text: "Client" },
      ],
      recommended: [1],
      showMarkers: false,
      recommendation: "Client.\n\nIt needs no wire change.",
    },
    {
      label: "Q2",
      title: "Scope",
      body: "Web only?",
      recommendation: "Yes.",
      options: [],
      recommended: [],
      showMarkers: false,
    },
  ]);
});

it("offers a list as options only when the recommendation names one of its items", () => {
  const ask = (body: string, recommendation: string) =>
    parseQuestionRound(`❓ **Q1** - **Title**: ${body}\n\n➡️ ${recommendation}`)![0]!;
  const numbered = "Pick one:\n1. Design only.\n2. Design,\n   then code.\n\nTake your time.";
  const lettered = "Ways:\n- (a) one server;\n- (b) two servers.";

  expect(ask(numbered, "Option 2. Code after that.")).toMatchObject({
    body: "Pick one:\nTake your time.",
    options: [{ text: "Design only." }, { text: "Design,\n   then code." }],
    recommended: [1],
    recommendation: "Design,\n   then code.\n\nCode after that.",
    showMarkers: false,
  });
  expect(ask(lettered, "**(b)**: simpler.")).toMatchObject({
    recommended: [1],
    recommendation: "two servers. Simpler.",
  });
  expect(ask(lettered, "(b). **One** less hop.").recommendation).toBe(
    "two servers. **One** less hop.",
  );
  expect(ask(lettered, "**(b). Simpler** to run.").recommendation).toBe(
    "two servers. Simpler to run.",
  );
  // The reason still says "(a)", so the list has to keep its letters.
  expect(ask(lettered, "(b), and if it fails, (a).").showMarkers).toBe(true);
  expect(ask(lettered, "Go with (a), it is cheap.").recommended).toEqual([0]);

  // Steps to agree with: the list stays in the body.
  expect(ask(numbered, "Yes.")).toMatchObject({ options: [], body: numbered });
  expect(ask(numbered, "Yes, 2 commits.").options).toEqual([]);

  // Bold option markers and parenthetical notes after named options.
  const boldLetters = "Pick:\n- **A)** first\n- **(B)** second\n**C) third**";
  expect(ask(boldLetters, "**Option A** (fast): avoids jumping.")).toMatchObject({
    body: "Pick:",
    options: [
      { marker: "A", text: "first" },
      { marker: "B", text: "second" },
      { marker: "C", text: "**third**" },
    ],
    recommended: [0],
    reason: "(fast): avoids jumping.",
    recommendation: "first. (fast): avoids jumping.",
    showMarkers: false,
  });
  expect(ask(boldLetters, "**Option C (label)**: works.")).toMatchObject({
    recommended: [2],
    reason: "(label): works.",
    recommendation: "**third**. (label): works.",
  });
  expect(
    ask("Pick:\n**1.** one\n**2.** two", "**Вариант 1** (`26rem` / `416px`): fits better."),
  ).toMatchObject({
    options: [
      { marker: "1", text: "one" },
      { marker: "2", text: "two" },
    ],
    recommended: [0],
    reason: "(`26rem` / `416px`): fits better.",
    recommendation: "one. (`26rem` / `416px`): fits better.",
    showMarkers: false,
  });
  expect(ask("Pick:\n- A)** one\n- B)** two", "Option A")).toMatchObject({ options: [] });
  expect(ask("Pick:\n- f) first\n- g) second", "f(x) is unrelated.")).toMatchObject({
    options: [],
  });
});

it.each([
  // Several named items: the question takes more than one answer.
  ["1 and 3.", [0, 2]],
  ["**1, 2, and 4**. The rest later.", [0, 1, 3]],
  ["Options 1, 3: both are cheap.", [0, 2]],
  ["Take (1) + (2), 3 later.", [0, 1]],
  ["1 und 3.", [0, 2]],
  ["1-3.", [0, 1, 2]],
  // One named item, whatever else the reason mentions.
  ["1, or 3 if it fails.", [0]],
  ["1, not 2.", [0]],
  ["1, 2 days of work.", [0]],
  ["1. 2 and 3 can wait.", [0]],
])("reads which items %j recommends", (recommendation, recommended) => {
  const text = `❓ **Q1** - **Clients**: Which?\n1. Web\n2. Desktop\n3. Mobile\n4. CLI\n\n➡️ ${recommendation}`;
  const question = parseQuestionRound(text)![0]!;
  expect(question.recommended).toEqual(recommended);
  if (recommended.length > 1) {
    expect(question).toMatchObject({ recommendation, showMarkers: true });
  }
});

it("shows no round rather than one with a question missing", () => {
  const incomplete = ROUND.replace("➡️ Yes.", "Yes.");
  expect(parseQuestionRound("Plain reply.")).toBeNull();
  expect(parseQuestionRound(incomplete)).toBeNull();
  expect(
    parseQuestionRound(incomplete.replace("❓ **Q2** - **Scope**:", "**Q2 — Scope**:")),
  ).toBeNull();
  expect(
    parseQuestionRound(ROUND.replace("❓ **Q1**", "**Q1**").replace("➡️ Client.", "Client.")),
  ).toBeNull();
});

it("never reports an unanswered question as agreement", () => {
  const questions = parseQuestionRound(ROUND)!;
  expect(formatRoundAnswers(questions, { Q1: { kind: "edit", text: " Server. " } })).toBe(
    "Q1: Server.\n\nQ2: skipping for now; don't treat it as agreement, come back to it later",
  );
  expect(formatRoundAnswers(questions, { Q1: { kind: "accept" }, Q2: { kind: "skip" } })).toContain(
    "Q1: Client.\n\nIt needs no wire change.",
  );
  const { options } = questions[0]!;
  expect(
    formatRoundAnswers(questions.slice(0, 1), { Q1: { kind: "pick", options, own: "" } }),
  ).toBe("Q1:\n- Server\n- Client");
  expect(
    formatRoundAnswers(questions.slice(0, 1), {
      Q1: { kind: "pick", options: options.slice(0, 1), own: " An edge cache.\nLater. " },
    }),
  ).toBe("Q1:\n- Server\n- An edge cache.\n  Later.");
});

it("reads the heading shapes agents drift into, but not prose that names a question", () => {
  const titles = (heading: string) =>
    parseQuestionRound(`${heading} Body?\n\n➡️ Yes.`)?.map(({ label, title, body }) => [
      label,
      title,
      body,
    ]);

  expect(titles("❓ **Q1** - **Scope**:")).toEqual([["Q1", "Scope", "Body?"]]);
  expect(titles("❓ **Q1 — Scope of `web`?**")).toEqual([["Q1", "Scope of web?", "Body?"]]);
  expect(titles("❓ **Q1**: Scope:")).toEqual([["Q1", "Scope", "Body?"]]);
  expect(titles("### Q1. **Scope**")).toEqual([["Q1", "Scope", "Body?"]]);
  expect(titles("**Q1 — Scope**")).toEqual([["Q1", "Scope", "Body?"]]);
  expect(titles("Q1 - Scope:")).toBeUndefined();
});

it("names the round when answering one that newer messages followed", () => {
  const questions = parseQuestionRound(ROUND)!;
  const answers = { Q1: { kind: "edit", text: "Server." }, Q2: { kind: "accept" } } as const;
  expect(formatRoundAnswers(questions, answers, { earlier: true })).toBe(
    'Answers to your earlier questions (Q1 "Where does it live?"):\n\nQ1: Server.\n\nQ2: Yes.',
  );
});

it("formats explain requests alongside answers in the round summary", () => {
  const questions = parseQuestionRound(ROUND)!;
  expect(formatRoundAnswers(questions, { Q1: { kind: "explain" }, Q2: { kind: "explain" } })).toBe(
    "Q1: please explain this question in more detail and plain language (ELI5), with concrete examples and tradeoffs between the options; don't treat it as answered yet\n\nQ2: please explain this question in more detail and plain language (ELI5), with concrete examples and tradeoffs; don't treat it as answered yet",
  );
  expect(
    formatRoundAnswers(
      questions,
      { Q1: { kind: "edit", text: "Server." }, Q2: { kind: "explain" } },
      { earlier: true },
    ),
  ).toBe(
    'Answers to your earlier questions (Q1 "Where does it live?"):\n\nQ1: Server.\n\nQ2: please explain this question in more detail and plain language (ELI5), with concrete examples and tradeoffs; don\'t treat it as answered yet',
  );
});
