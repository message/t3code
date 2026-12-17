export const DEFAULT_SIDEBAR_ROW_LINES = ["top", "middle", "bottom"] as const;
type DefaultSidebarRowLine = (typeof DEFAULT_SIDEBAR_ROW_LINES)[number];
export type SidebarRowVisibleLine = DefaultSidebarRowLine | "extra" | `row-${number}`;
export type SidebarRowLine = SidebarRowVisibleLine | "hidden";

function isSidebarRowVisibleLine(line: string): line is SidebarRowVisibleLine {
  return (
    line === "extra" ||
    DEFAULT_SIDEBAR_ROW_LINES.some((candidate) => line === candidate) ||
    /^row-[1-9][0-9]*$/.test(line)
  );
}

export function storedSidebarRowVisibleLines(
  layout: StoredSidebarRowLayout,
): SidebarRowVisibleLine[] {
  const configured = [...new Set(layout.rows?.filter(isSidebarRowVisibleLine))];
  if (configured.length > 0) return configured;
  return layout.extra?.length
    ? [...DEFAULT_SIDEBAR_ROW_LINES, "extra"]
    : [...DEFAULT_SIDEBAR_ROW_LINES];
}

// Ids are stored in client settings, so never rename one.
const SIDEBAR_ROW_ITEM_IDS = [
  "title",
  "projectIcon",
  "projectName",
  "environment",
  "branch",
  "terminals",
  "servers",
  "pullRequest",
  "issues",
  // Stored as "agents" from before it was named; it is the provider running the thread.
  "agents",
  "subagents",
  "time",
  "spacer",
] as const;
export type SidebarRowItemId = (typeof SIDEBAR_ROW_ITEM_IDS)[number];
export type SidebarRowItemForm = "wide" | "compact" | "truncate" | "wrap";

/**
 * Items with more than one look; the first form is the default. Environment and branch show as
 * icon and name ("wide") or icon only ("compact"); the title stays on one line ("truncate") or
 * wraps onto a second ("wrap").
 */
export const SIDEBAR_ROW_ITEM_FORMS: Partial<
  Record<SidebarRowItemId, ReadonlyArray<SidebarRowItemForm>>
> = {
  environment: ["wide", "compact"],
  branch: ["wide", "compact"],
  title: ["truncate", "wrap"],
};

export type StoredSidebarRowLayout = Readonly<Record<string, ReadonlyArray<string>>>;
export type DefaultStoredSidebarRowLayout = Readonly<
  Record<DefaultSidebarRowLine | "hidden", ReadonlyArray<string>>
> & {
  readonly keep?: ReadonlyArray<DefaultSidebarRowLine>;
};

// Stored as "id" or "id:form". Spacers may repeat; every other item appears once.
// The card as it looked before rows could be arranged, so nobody's sidebar changes until they edit
// it. Running subagents is new; it only shows while a thread runs some.
export const DEFAULT_STORED_SIDEBAR_ROW_LAYOUT: DefaultStoredSidebarRowLayout = {
  top: ["projectIcon", "projectName", "spacer", "time"],
  middle: ["title"],
  bottom: [
    "environment:wide",
    "spacer",
    "terminals",
    "subagents",
    "pullRequest",
    "issues",
    "agents",
  ],
  // Servers are opt-in: showing them keeps the host's listening-port scan running.
  hidden: ["branch:wide", "servers"],
};

// Every client receives the layout in server settings, so it stays small.
const MAX_SPACERS = 6;

/**
 * Why an agent's layout cannot be set, or null when it can. Unlike the clients' tolerant reading,
 * every item must be placed once, so the sidebar shows exactly what was asked for.
 */
export function sidebarRowLayoutProblem(layout: StoredSidebarRowLayout): string | null {
  if (Object.keys(layout).length === 0) return null;
  const visibleLines = storedSidebarRowVisibleLines(layout);
  if (
    layout.rows &&
    (layout.rows.length === 0 ||
      !layout.rows.every(isSidebarRowVisibleLine) ||
      visibleLines.length !== layout.rows.length)
  ) {
    return "`rows` must list one or more distinct line ids: top, middle, bottom, extra, or row-N (positive integer).";
  }
  const lines = new Set<string>([...visibleLines, "hidden"]);
  const placed = new Set<string>();
  let spacers = 0;
  for (const [line, values] of Object.entries(layout)) {
    if (line === "rows" || (line === "extra" && !layout.rows && values.length === 0)) continue;
    if (line === "keep") {
      // Keep the all-or-nothing encoding older clients understand.
      const both = values.length === 2 && values.includes("middle") && values.includes("bottom");
      if (values.length > 0 && !both) {
        return '`keep` must be [] or ["middle", "bottom"].';
      }
      continue;
    }
    if (!lines.has(line)) {
      return `"${line}" is not a line. Use ${[...lines, "rows", "keep"].join(", ")}.`;
    }
    for (const value of values) {
      const [id = "", form, extra] = value.split(":");
      if (!(SIDEBAR_ROW_ITEM_IDS as ReadonlyArray<string>).includes(id) || extra !== undefined) {
        return `"${value}" is not an item. Use ${SIDEBAR_ROW_ITEM_IDS.join(", ")}.`;
      }
      const forms = SIDEBAR_ROW_ITEM_FORMS[id as SidebarRowItemId] ?? [];
      if (form !== undefined && !(forms as ReadonlyArray<string>).includes(form)) {
        return forms.length > 0
          ? `"${id}" takes the forms ${forms.join(", ")}, not "${form}".`
          : `"${id}" has no forms.`;
      }
      if (id === "spacer") {
        if (line === "hidden") return "A spacer cannot be hidden. Leave it out.";
        if (++spacers > MAX_SPACERS) return `Use at most ${MAX_SPACERS} spacers.`;
        continue;
      }
      if (id === "title" && line === "hidden") return "The title cannot be hidden.";
      if (placed.has(id)) return `"${id}" appears more than once.`;
      placed.add(id);
    }
  }
  const missing = SIDEBAR_ROW_ITEM_IDS.filter((id) => id !== "spacer" && !placed.has(id));
  return missing.length > 0
    ? `Place every item. Missing: ${missing.join(", ")}. Put ones to hide in "hidden".`
    : null;
}

/** What an agent needs to arrange sidebar thread rows. `t3_theme_read` returns it. */
export const SIDEBAR_ROW_LAYOUT_GUIDE = [
  "Sidebar rows: `sidebarRowLayout` arranges each thread row in the sidebar and the mobile thread list. `t3_theme_read` returns the layout last set here, or the stock layout; a device's own edits may differ.",
  `Lines: top, middle, bottom by default, plus hidden. Set \`rows\` to an ordered array of visible line ids to change the number of lines, e.g. ["top", "middle", "bottom", "row-1", "row-2"]. List each line's items left to right. Items: ${SIDEBAR_ROW_ITEM_IDS.join(", ")}.`,
  "Place every item once, except spacer, which may repeat and fills free space. The title cannot be hidden.",
  'Forms: write "id:form". environment and branch take wide (icon and name) or compact (icon only). title takes truncate (one line) or wrap.',
  '`keep: ["middle", "bottom"]` gives every row the same height. Without it, a line with nothing to show for a thread folds away.',
  "`agents` is the provider's logo. `time` shows how long ago a thread was active, or its status such as Working.",
  "Each client applies a set once; a later change in that client's Settings wins. `{}` sets the stock layout.",
  "A set replaces the rows on every client, including an arrangement the user made in Settings, which no tool can read. If they arranged rows themselves, or want one device only, set nothing: send them to Settings → Appearance (mobile: Settings → Thread rows).",
].join("\n");
