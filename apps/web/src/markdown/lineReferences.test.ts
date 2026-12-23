import type { Element, Root } from "hast";
import { describe, expect, it } from "vite-plus/test";

import { buildLineReferencePatch, linkLineReferences, planLineReferences } from "./lineReferences";
import { wordsHast } from "./wordsHast";

const element = (
  tagName: string,
  children: Element["children"],
  properties: Element["properties"] = {},
): Element => ({ type: "element", tagName, properties, children });
const text = (value: string) => ({ type: "text" as const, value });
const fileLink = (href: string) => element("a", [text(href)], { href });

const links = (root: Root): string[] => {
  const found: string[] = [];
  const visit = (node: Root | Element) => {
    for (const child of node.children) {
      if (child.type !== "element") continue;
      if (child.tagName === "a") found.push(String(child.properties.href));
      visit(child);
    }
  };
  visit(root);
  return found;
};

describe("linkLineReferences", () => {
  it("links a bare line number to the file referenced before it in the same block", () => {
    const root: Root = {
      type: "root",
      children: [
        element("p", [
          text("Ports :80 and "),
          fileLink("way.py#L63"),
          text(" and :524, :600-610. At 12:30, localhost:8080."),
        ]),
        element("p", [text("Nothing to follow: :12")]),
      ],
    };

    linkLineReferences(root, false);

    expect(links(root)).toEqual(["way.py#L63", "way.py#L524", "way.py#L600-L610"]);
  });

  it("gives each block with a referenced line its code, once per message", () => {
    const parse = (markdown: string) =>
      wordsHast(markdown, {
        extensions: {},
        math: false,
        breaks: false,
        escapeHtml: true,
        insights: false,
        linePreviews: true,
      });

    const plan = planLineReferences([
      { offset: 0, tree: parse("In `way.py:63` and `:524`.\n\n") },
      { offset: 100, tree: parse("Again [way.py](way.py#L63), then [way.py](way.py#L9).") },
    ]);

    expect([...plan.blocks]).toEqual([
      ["0:0", ["way.py:63", "way.py#L524"]],
      ["100:0", ["way.py#L9"]],
    ]);
    expect([...plan.chips]).toEqual(["0:0", "100:1"]);
  });
});

describe("buildLineReferencePatch", () => {
  const contents = Array.from({ length: 40 }, (_, index) => `line ${index + 1}`).join("\n");

  it("takes the turn's diff where the turn changed the line, else the file's lines", () => {
    const turnPatch = [
      "diff --git a/way.py b/way.py",
      "--- a/way.py",
      "+++ b/way.py",
      "@@ -9,3 +9,4 @@",
      " line 9",
      "-old 10",
      "+line 10",
      "+line 11",
      " line 12",
      "",
    ].join("\n");

    expect(
      buildLineReferencePatch({
        path: "way.py",
        contents,
        turnPatch,
        ranges: [{ line: 30 }, { line: 10 }, { line: 99 }],
      }),
    ).toBe(
      [
        "diff --git a/way.py b/way.py",
        "--- a/way.py",
        "+++ b/way.py",
        "@@ -7,6 +7,7 @@",
        " line 7",
        " line 8",
        " line 9",
        "-old 10",
        "+line 10",
        "+line 11",
        " line 12",
        " line 13",
        "@@ -26,7 +27,7 @@",
        " line 27",
        " line 28",
        " line 29",
        " line 30",
        " line 31",
        " line 32",
        " line 33",
        "",
      ].join("\n"),
    );
  });

  it("keeps the referenced line when the turn changed only its neighbour", () => {
    // As Git writes a path with a space: the header line ends in a tab.
    const turnPatch = [
      // Another file that gained a line reading like the header searched for.
      "diff --git a/notes.txt b/notes.txt",
      "+++ b/notes.txt",
      "@@ -0,0 +1 @@",
      "+++ b/my way.py\t",
      "diff --git a/my way.py b/my way.py",
      "+++ b/my way.py\t",
      "@@ -6 +6 @@",
      "-old 6",
      "+line 6",
      "",
    ].join("\n");

    expect(
      buildLineReferencePatch({ path: "my way.py", contents, turnPatch, ranges: [{ line: 9 }] }),
    ).toContain("-old 6\n+line 6\n line 7\n line 8\n line 9\n");
  });

  it("is null when the file no longer has the line", () => {
    expect(
      buildLineReferencePatch({ path: "way.py", contents, ranges: [{ line: 41 }] }),
    ).toBeNull();
  });
});
