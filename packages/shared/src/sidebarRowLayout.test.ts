import { describe, expect, it } from "vite-plus/test";

import { DEFAULT_STORED_SIDEBAR_ROW_LAYOUT, sidebarRowLayoutProblem } from "./sidebarRowLayout.ts";

describe("sidebarRowLayoutProblem", () => {
  it("accepts a layout with five rows", () => {
    expect(
      sidebarRowLayoutProblem({
        ...DEFAULT_STORED_SIDEBAR_ROW_LAYOUT,
        rows: ["top", "middle", "bottom", "row-1", "row-2"],
        hidden: [],
        "row-1": [],
        "row-2": ["branch:wide", "servers"],
      }),
    ).toBeNull();
  });

  it.each([
    [{ ...DEFAULT_STORED_SIDEBAR_ROW_LAYOUT, rows: ["top", "top"] }, "`rows` must list"],
    [{ ...DEFAULT_STORED_SIDEBAR_ROW_LAYOUT, rows: [] }, "`rows` must list"],
    [{ ...DEFAULT_STORED_SIDEBAR_ROW_LAYOUT, side: [] }, '"side" is not a line'],
    [{ ...DEFAULT_STORED_SIDEBAR_ROW_LAYOUT, keep: ["bottom,middle"] }, "`keep` must be"],
    [{ ...DEFAULT_STORED_SIDEBAR_ROW_LAYOUT, middle: ["title:bold"] }, 'not "bold"'],
    [{ ...DEFAULT_STORED_SIDEBAR_ROW_LAYOUT, middle: ["title", "time"] }, '"time" appears more'],
    [{ ...DEFAULT_STORED_SIDEBAR_ROW_LAYOUT, middle: [], hidden: ["title"] }, "title cannot"],
    [{ ...DEFAULT_STORED_SIDEBAR_ROW_LAYOUT, hidden: [] }, "Missing: branch"],
    [{ ...DEFAULT_STORED_SIDEBAR_ROW_LAYOUT, middle: Array(7).fill("spacer") }, "at most 6"],
  ])("refuses %j", (layout, problem) => {
    expect(sidebarRowLayoutProblem(layout)).toContain(problem);
  });
});
