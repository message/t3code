import {
  DEFAULT_STORED_SIDEBAR_ROW_LAYOUT,
  SIDEBAR_ROW_ITEM_FORMS,
  DEFAULT_SIDEBAR_ROW_LINES,
  storedSidebarRowVisibleLines,
  type DefaultStoredSidebarRowLayout,
  type SidebarRowItemForm,
  type SidebarRowItemId,
  type SidebarRowLine,
  type SidebarRowVisibleLine,
  type StoredSidebarRowLayout,
} from "@t3tools/shared/sidebarRowLayout";
import type { ServerSettings } from "@t3tools/contracts";
import { msg } from "gt-i18n";

export type {
  SidebarRowItemForm,
  SidebarRowItemId,
  SidebarRowLine,
  SidebarRowVisibleLine,
  StoredSidebarRowLayout,
};

export const SIDEBAR_ROW_ITEMS = [
  { id: "title", label: msg("Thread title") },
  { id: "projectIcon", label: msg("Project icon") },
  { id: "projectName", label: msg("Project name") },
  { id: "environment", label: msg("Environment") },
  { id: "branch", label: msg("Branch and worktree") },
  { id: "terminals", label: msg("Running terminals") },
  { id: "servers", label: msg("Running servers") },
  { id: "pullRequest", label: msg("Pull request") },
  { id: "issues", label: msg("Linked issues") },
  {
    id: "agents",
    label: msg({ context: "the AI provider running a thread, shown as its logo" })`Provider`,
  },
  { id: "subagents", label: msg("Running subagents") },
  // A thread's status, such as Working or Done, shows in the time's place.
  {
    id: "time",
    label: msg({
      context: "how long ago a thread was active, or its status such as Working",
    })`Time and status`,
  },
  { id: "spacer", label: msg({ context: "flexible empty space in a layout" })`Spacer` },
] as const satisfies ReadonlyArray<{ readonly id: SidebarRowItemId; readonly label: unknown }>;

/** The forms an item can take, in their default-first order; empty for items with one look. */
export function sidebarRowItemForms(id: SidebarRowItemId): ReadonlyArray<SidebarRowItemForm> {
  return SIDEBAR_ROW_ITEM_FORMS[id] ?? [];
}

export interface SidebarRowToken {
  readonly id: SidebarRowItemId;
  readonly form: SidebarRowItemForm | null;
  /** Unique within a layout, so several spacers can be told apart while dragging. */
  readonly key: string;
}

type VisibleLineTokens<T> = Partial<Record<SidebarRowVisibleLine, T>>;

export type SidebarRowLayout = Readonly<VisibleLineTokens<ReadonlyArray<SidebarRowToken>>> & {
  readonly hidden: ReadonlyArray<SidebarRowToken>;
  readonly visibleLines: ReadonlyArray<SidebarRowVisibleLine>;
  /** Lines kept even when their items have no content, so every card has the same height. */
  readonly keepLines: ReadonlyArray<SidebarRowVisibleLine>;
};

type MutableLayout = VisibleLineTokens<SidebarRowToken[]> & {
  hidden: SidebarRowToken[];
  visibleLines: ReadonlyArray<SidebarRowVisibleLine>;
  keepLines: ReadonlyArray<SidebarRowVisibleLine>;
};

const ITEM_IDS = new Set<string>(SIDEBAR_ROW_ITEMS.map((item) => item.id));

function parseToken(stored: string): Omit<SidebarRowToken, "key"> | null {
  const [id, form] = stored.split(":");
  if (id === undefined || !ITEM_IDS.has(id)) return null;
  const forms = SIDEBAR_ROW_ITEM_FORMS[id as SidebarRowItemId];
  return {
    id: id as SidebarRowItemId,
    form: forms ? (forms.find((candidate) => candidate === form) ?? forms[0] ?? null) : null,
  };
}

/** Mobile's thread list keeps its two-line look until someone edits the layout. */
export const MOBILE_DEFAULT_STORED_LAYOUT: DefaultStoredSidebarRowLayout = {
  top: ["projectIcon", "title:wrap", "time"],
  middle: [],
  bottom: ["environment:wide", "spacer", "pullRequest", "agents"],
  hidden: ["projectName", "branch:wide", "terminals", "servers", "subagents", "issues"],
  keep: ["middle", "bottom"],
};

export function resolveSidebarRowLayout(
  stored: StoredSidebarRowLayout,
  defaults: DefaultStoredSidebarRowLayout = DEFAULT_STORED_SIDEBAR_ROW_LAYOUT,
): SidebarRowLayout {
  const placed = new Set<string>();
  let spacers = 0;
  const visibleLines = storedSidebarRowVisibleLines(stored);
  const lines = [...visibleLines, "hidden"] as const;
  const hasStored =
    stored.rows !== undefined || lines.some((line) => (stored[line]?.length ?? 0) > 0);
  const keep = hasStored ? stored.keep : defaults.keep;
  const layout: MutableLayout = {
    ...Object.fromEntries(visibleLines.map((line) => [line, []])),
    hidden: [],
    visibleLines,
    keepLines: keep?.some((line) => line === "middle" || line === "bottom") ? visibleLines : [],
  };
  const titleFallback = visibleLines.includes("middle") ? "middle" : visibleLines[0]!;
  const place = (line: SidebarRowLine, token: Omit<SidebarRowToken, "key">) => {
    if (token.id === "spacer") {
      if (line !== "hidden") layout[line]?.push({ ...token, key: `spacer-${spacers++}` });
      return;
    }
    if (placed.has(token.id)) return;
    placed.add(token.id);
    layout[token.id === "title" && line === "hidden" ? titleFallback : line]?.push({
      ...token,
      key: token.id,
    });
  };
  const source: StoredSidebarRowLayout = hasStored ? stored : defaults;
  for (const line of lines) {
    for (const value of source[line] ?? []) {
      const token = parseToken(value);
      if (token) place(line, token);
    }
  }
  // Items a saved layout never mentions take their default line if it still exists.
  for (const line of [...DEFAULT_SIDEBAR_ROW_LINES, "hidden"] as const) {
    for (const value of defaults[line]) {
      const token = parseToken(value);
      if (token && token.id !== "spacer") {
        place(line === "hidden" || visibleLines.includes(line) ? line : "hidden", token);
      }
    }
  }
  return layout;
}

export const DEFAULT_SIDEBAR_ROW_LAYOUT = resolveSidebarRowLayout({});

export function sidebarRowVisibleLines(layout: SidebarRowLayout) {
  return layout.visibleLines;
}

function allLines(layout: SidebarRowLayout) {
  return [...layout.visibleLines, "hidden"] as const;
}

export function sidebarRowLineTokens(layout: SidebarRowLayout, line: SidebarRowLine) {
  return layout[line] ?? [];
}

function storedLines(layout: SidebarRowLayout) {
  return {
    ...Object.fromEntries(
      allLines(layout).map((line) => [
        line,
        sidebarRowLineTokens(layout, line).map((token) =>
          token.form ? `${token.id}:${token.form}` : token.id,
        ),
      ]),
    ),
    rows: layout.visibleLines,
    keep: layout.keepLines.length > 0 ? ["middle", "bottom"] : [],
  };
}

export function isDefaultSidebarRowLayout(
  layout: SidebarRowLayout,
  defaults: DefaultStoredSidebarRowLayout = DEFAULT_STORED_SIDEBAR_ROW_LAYOUT,
) {
  // Compared resolved, so a default written without its form ("title") equals "title:truncate".
  const expected = resolveSidebarRowLayout({}, defaults);
  return (
    layout.visibleLines.join() === expected.visibleLines.join() &&
    layout.keepLines.length === expected.keepLines.length &&
    allLines(layout).every((line) => {
      const current = sidebarRowLineTokens(layout, line);
      const standard = sidebarRowLineTokens(expected, line);
      return (
        current.length === standard.length &&
        current.every(
          (token, index) =>
            token.id === standard[index]?.id && token.form === standard[index]?.form,
        )
      );
    })
  );
}

/** A layout equal to the default saves as `{}`, so later default changes still reach it. */
export function storedSidebarRowLayout(
  layout: SidebarRowLayout,
  defaults: DefaultStoredSidebarRowLayout = DEFAULT_STORED_SIDEBAR_ROW_LAYOUT,
): StoredSidebarRowLayout {
  return isDefaultSidebarRowLayout(layout, defaults) ? {} : storedLines(layout);
}

export function findSidebarRowToken(layout: SidebarRowLayout, key: string) {
  for (const line of allLines(layout)) {
    const tokens = sidebarRowLineTokens(layout, line);
    const index = tokens.findIndex((token) => token.key === key);
    const token = tokens[index];
    if (token) return { line, index, token };
  }
  return null;
}

function mapLines(
  layout: SidebarRowLayout,
  map: (tokens: ReadonlyArray<SidebarRowToken>) => SidebarRowToken[],
): MutableLayout {
  return {
    ...Object.fromEntries(
      layout.visibleLines.map((line) => [line, map(sidebarRowLineTokens(layout, line))]),
    ),
    hidden: map(layout.hidden),
    visibleLines: layout.visibleLines,
    keepLines: layout.keepLines,
  };
}

function withoutToken(layout: SidebarRowLayout, key: string) {
  return mapLines(layout, (tokens) => tokens.filter((token) => token.key !== key));
}

/**
 * Moves a token to `index` of `line`; an index past the end appends. A spacer moved to hidden is
 * removed, and the title cannot be hidden.
 */
export function moveSidebarRowToken(
  layout: SidebarRowLayout,
  key: string,
  line: SidebarRowLine,
  index: number,
): SidebarRowLayout {
  const found = findSidebarRowToken(layout, key);
  if (!found || !layout[line] || (found.token.id === "title" && line === "hidden")) return layout;
  const next = withoutToken(layout, key);
  if (found.token.id === "spacer" && line === "hidden") return next;
  const tokens = next[line]!;
  tokens.splice(Math.max(0, Math.min(index, tokens.length)), 0, found.token);
  return next;
}

export function setSidebarRowTokenForm(
  layout: SidebarRowLayout,
  key: string,
  form: SidebarRowItemForm,
): SidebarRowLayout {
  return mapLines(layout, (tokens) =>
    tokens.map((token) =>
      token.key === key && sidebarRowItemForms(token.id).includes(form)
        ? { ...token, form }
        : token,
    ),
  );
}

/** Row height is all-or-nothing: every collapsible line is kept, or none. */
export function setSidebarRowLinesKept(layout: SidebarRowLayout, kept: boolean): SidebarRowLayout {
  return { ...layout, keepLines: kept ? layout.visibleLines : [] };
}

export function insertSidebarRowSpacer(
  layout: SidebarRowLayout,
  line: Exclude<SidebarRowLine, "hidden">,
  index: number,
): { layout: SidebarRowLayout; key: string } {
  const used = new Set(
    allLines(layout).flatMap((name) => sidebarRowLineTokens(layout, name).map((t) => t.key)),
  );
  let n = 0;
  while (used.has(`spacer-${n}`)) n++;
  const key = `spacer-${n}`;
  const next = withoutToken(layout, key);
  const tokens = next[line];
  if (!tokens) return { layout, key };
  tokens.splice(Math.max(0, Math.min(index, tokens.length)), 0, {
    id: "spacer",
    form: null,
    key,
  });
  return { layout: next, key };
}

/** Hides items without saving, as mobile does for terminals and servers, which its list does not track. */
export function withoutSidebarRowItem(
  layout: SidebarRowLayout,
  ...ids: ReadonlyArray<SidebarRowItemId>
): SidebarRowLayout {
  return ids.reduce(
    (current, id) => moveSidebarRowToken(current, id, "hidden", Number.POSITIVE_INFINITY),
    layout,
  );
}

export function addSidebarRowLine(layout: SidebarRowLayout): SidebarRowLayout {
  const used = new Set(layout.visibleLines);
  let number = 1;
  while (used.has(`row-${number}`)) number++;
  const line = `row-${number}` as const;
  const visibleLines = [...layout.visibleLines, line];
  return setSidebarRowLinesKept(
    { ...layout, visibleLines, [line]: [] },
    layout.keepLines.length > 0,
  );
}

export function removeSidebarRowLine(
  layout: SidebarRowLayout,
  line: SidebarRowVisibleLine,
): SidebarRowLayout {
  const index = layout.visibleLines.indexOf(line);
  if (index < 0 || layout.visibleLines.length === 1) return layout;
  const neighbor = layout.visibleLines[index === 0 ? 1 : index - 1]!;
  const { [line]: removed = [], ...remaining } = layout;
  const neighborTokens = sidebarRowLineTokens(layout, neighbor);
  const title = removed.filter((token) => token.id === "title");
  return setSidebarRowLinesKept(
    {
      ...remaining,
      visibleLines: layout.visibleLines.filter((candidate) => candidate !== line),
      [neighbor]: index === 0 ? [...title, ...neighborTokens] : [...neighborTokens, ...title],
      hidden: [
        ...layout.hidden,
        ...removed.filter((token) => token.id !== "title" && token.id !== "spacer"),
      ],
    },
    layout.keepLines.length > 0,
  );
}

/**
 * What each line of a thread row holds, or null when it folds away. A line with nothing but
 * agents and spacers folds, and its agents join the title's line. A kept line holds its place
 * unless it has no items at all. A kept line holding only a spacer reserves blank space.
 */
export function resolveSidebarRowLines(input: {
  readonly lines: Readonly<VisibleLineTokens<ReadonlyArray<SidebarRowToken>>>;
  readonly visibleLines: ReadonlyArray<SidebarRowVisibleLine>;
  readonly titleLine: SidebarRowVisibleLine;
  readonly keepLines: ReadonlyArray<SidebarRowVisibleLine>;
  /** False when this thread has nothing to show for the item, such as no pull request. */
  readonly hasContent: (token: SidebarRowToken) => boolean;
}): VisibleLineTokens<ReadonlyArray<SidebarRowToken> | null> {
  const folds = (line: SidebarRowVisibleLine) => {
    const tokens = input.lines[line] ?? [];
    const kept = input.keepLines.includes(line) && tokens.length > 0;
    return (
      line !== input.visibleLines[0] &&
      line !== input.titleLine &&
      !kept &&
      !tokens.some(
        (token) => token.id !== "agents" && token.id !== "spacer" && input.hasContent(token),
      )
    );
  };
  const folded = new Set(input.visibleLines.filter(folds));
  const foldedAgents = [...folded].flatMap((line) =>
    (input.lines[line] ?? []).filter((token) => token.id === "agents"),
  );
  const resolve = (line: SidebarRowVisibleLine) =>
    folded.has(line)
      ? null
      : line === input.titleLine
        ? [...(input.lines[line] ?? []), ...foldedAgents]
        : (input.lines[line] ?? []);
  return Object.fromEntries(input.visibleLines.map((line) => [line, resolve(line)]));
}

/**
 * The newest layout an agent set on any connected server after `localSetAt`, when this device's
 * layout last changed. Each client applies it once, so later edits in Settings win.
 */
export function newestAgentSidebarRowLayout(
  configs: Iterable<{
    readonly settings: Pick<
      ServerSettings,
      "defaultSidebarRowLayout" | "defaultSidebarRowLayoutSetAt"
    >;
  }>,
  localSetAt: string,
) {
  let newest: { layout: StoredSidebarRowLayout; setAt: string } | null = null;
  for (const { settings } of configs) {
    const setAt = settings.defaultSidebarRowLayoutSetAt;
    if (setAt > (newest?.setAt ?? localSetAt)) {
      newest = { layout: settings.defaultSidebarRowLayout, setAt };
    }
  }
  return newest;
}

/**
 * When a local edit happened, never older than the last set time, so an agent set already applied
 * cannot replay over the edit when a server's clock runs ahead of this device's.
 */
export function sidebarRowLayoutEditedAt(localSetAt: string, now: string): string {
  return localSetAt > now ? localSetAt : now;
}
