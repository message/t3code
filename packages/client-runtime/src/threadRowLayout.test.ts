import { describe, expect, it } from "vite-plus/test";

import {
  addSidebarRowLine,
  insertSidebarRowSpacer,
  MOBILE_DEFAULT_STORED_LAYOUT,
  moveSidebarRowToken,
  newestAgentSidebarRowLayout,
  removeSidebarRowLine,
  resolveSidebarRowLayout,
  resolveSidebarRowLines,
  setSidebarRowLinesKept,
  setSidebarRowTokenForm,
  SIDEBAR_ROW_ITEMS,
  sidebarRowLineTokens,
  sidebarRowVisibleLines,
  storedSidebarRowLayout,
  withoutSidebarRowItem,
  type SidebarRowLayout,
} from "./threadRowLayout.ts";

const ids = (tokens: ReadonlyArray<{ id: string }> | null | undefined) =>
  tokens?.map((token) => token.id);
const lines = (layout: SidebarRowLayout) => [...sidebarRowVisibleLines(layout), "hidden"] as const;

describe("stored thread row layouts", () => {
  it.each([
    {
      name: "unknown ids, junk, and bad forms",
      stored: { top: ["", ":", "bogus", "branch:bogus"] },
    },
  ])("tolerates $name and fills in what it never mentions", ({ stored }) => {
    const layout = resolveSidebarRowLayout(stored);
    const placed = lines(layout)
      .flatMap((line) => sidebarRowLineTokens(layout, line))
      .filter((token) => token.id !== "spacer");
    expect(placed.map((token) => token.id).toSorted()).toEqual(
      SIDEBAR_ROW_ITEMS.map((item) => item.id)
        .filter((id) => id !== "spacer")
        .toSorted(),
    );
    expect(layout.hidden.map((token) => token.id)).not.toContain("title");
    expect(layout.keepLines).toEqual([]);
    expect(resolveSidebarRowLayout(storedSidebarRowLayout(layout))).toEqual(layout);
  });
});

describe("legacy fourth row", () => {
  const stored = { top: ["title"], extra: ["branch:wide"] };

  it("keeps its items through a save and shows them only when a thread has content", () => {
    const layout = resolveSidebarRowLayout(stored);
    expect(ids(layout.extra)).toEqual(["branch"]);
    expect(resolveSidebarRowLayout(storedSidebarRowLayout(layout))).toEqual(layout);
    const resolve = (hasContent: boolean, keepLines = layout.keepLines) =>
      resolveSidebarRowLines({
        lines: layout,
        visibleLines: sidebarRowVisibleLines(layout),
        titleLine: "top",
        keepLines,
        hasContent: () => hasContent,
      });
    expect(ids(resolve(true).extra)).toEqual(["branch"]);
    expect(resolve(false).extra).toBeNull();
    expect(ids(resolve(false, ["middle", "bottom", "extra"]).extra)).toEqual(["branch"]);
  });

  it("is kept with the other lines, stored as the two older clients know", () => {
    const kept = setSidebarRowLinesKept(resolveSidebarRowLayout(stored), true);
    expect(kept.keepLines).toEqual(["top", "middle", "bottom", "extra"]);
    expect(storedSidebarRowLayout(kept).keep).toEqual(["middle", "bottom"]);
  });
});

it("keeps an empty added row and hides items when removing the first row", () => {
  const withFiveRows = addSidebarRowLine(addSidebarRowLine(resolveSidebarRowLayout({})));
  const [fourth, fifth] = sidebarRowVisibleLines(withFiveRows).slice(3);
  const withBranch = moveSidebarRowToken(withFiveRows, "branch", fifth!, 0);
  const updated = moveSidebarRowToken(withBranch, "title", "top", 1);
  const saved = storedSidebarRowLayout(removeSidebarRowLine(updated, "top"));
  const reloaded = resolveSidebarRowLayout(saved);
  expect(sidebarRowVisibleLines(reloaded)).toEqual(["middle", "bottom", fourth, fifth]);
  expect(ids(reloaded[fourth!])).toEqual([]);
  expect(ids(reloaded[fifth!])).toEqual(["branch"]);
  expect(ids(reloaded.middle)).toEqual(["title"]);
  expect(ids(reloaded.hidden)).toEqual(["servers", "projectIcon", "projectName", "time"]);
});

// Mulberry32: seeded, so a failure reproduces from its iteration.
function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), state | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe.each([
  { name: "web", defaults: undefined },
  { name: "mobile", defaults: MOBILE_DEFAULT_STORED_LAYOUT },
])("$name layout edits", ({ defaults }) => {
  it("keep every item once, the title visible, and survive a save after any edit sequence", () => {
    const next = random(42);
    const pick = <T>(values: ReadonlyArray<T>) => values[Math.floor(next() * values.length)]!;
    for (let run = 0; run < 60; run++) {
      let layout: SidebarRowLayout = resolveSidebarRowLayout({}, defaults);
      for (let step = 0; step < 20; step++) {
        const keys = lines(layout).flatMap((line) =>
          sidebarRowLineTokens(layout, line).map((token) => token.key),
        );
        const index = pick([0, 1, 3, Number.POSITIVE_INFINITY]);
        layout = pick([
          () => moveSidebarRowToken(layout, pick(keys), pick(lines(layout)), index),
          () => setSidebarRowTokenForm(layout, pick(keys), pick(["wide", "compact"] as const)),
          () => {
            // Every settings screen toggles all lines together.
            return setSidebarRowLinesKept(layout, next() < 0.5);
          },
          () => insertSidebarRowSpacer(layout, pick(sidebarRowVisibleLines(layout)), index).layout,
          () => addSidebarRowLine(layout),
          () => removeSidebarRowLine(layout, pick(sidebarRowVisibleLines(layout))),
          () => withoutSidebarRowItem(layout, pick(SIDEBAR_ROW_ITEMS).id),
        ])();
        const tokens = lines(layout).flatMap((line) => sidebarRowLineTokens(layout, line));
        const keysAfter = tokens.map((token) => token.key);
        expect(new Set(keysAfter).size, `run ${run} step ${step}`).toBe(keysAfter.length);
        expect(tokens.filter((token) => token.id !== "spacer")).toHaveLength(
          SIDEBAR_ROW_ITEMS.length - 1,
        );
        expect(ids(layout.hidden)).not.toContain("title");
        expect(sidebarRowVisibleLines(layout).length).toBeGreaterThan(0);
        expect(ids(layout.hidden)).not.toContain("spacer");
        const saved = storedSidebarRowLayout(layout, defaults);
        const reloaded = resolveSidebarRowLayout(saved, defaults);
        expect(sidebarRowVisibleLines(reloaded)).toEqual(sidebarRowVisibleLines(layout));
        expect(storedSidebarRowLayout(reloaded, defaults), `run ${run} step ${step}`).toEqual(
          saved,
        );
      }
    }
  });
});

it("takes the newest agent set across servers, and none older than a local edit", () => {
  const config = (setAt: string) => ({
    settings: { defaultSidebarRowLayout: { top: [setAt] }, defaultSidebarRowLayoutSetAt: setAt },
  });
  const configs = ["2026-11-27", "2026-11-29", "2026-11-28"].map(config);
  expect(newestAgentSidebarRowLayout(configs, "")).toEqual({
    layout: { top: ["2026-11-29"] },
    setAt: "2026-11-29",
  });
  expect(newestAgentSidebarRowLayout(configs, "2026-11-29")).toBeNull();
  expect(newestAgentSidebarRowLayout([config("")], "")).toBeNull();
});
