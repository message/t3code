import { unquoteGitPatchPath } from "@t3tools/shared/gitPatchPath";
import { inlineCodeFilePathCandidate, parseMarkdownFileLink } from "@t3tools/shared/markdownLinks";
import type { Element, ElementContent, Root } from "hast";

/** The element standing for the code under a paragraph or list item that references lines. */
export const LINE_PREVIEW_TAG = "t3-line-preview";

export interface LineReference {
  /** The number of the chip naming it; a `:12` written in the text has none. */
  readonly chip?: number;
  readonly href: string;
}

// `:12` or `:12-20` standing alone; not a time, a port in a URL, or part of a path.
const CONTINUATION = /(?<![^\s(,;/])(:[1-9]\d*(?:[-–]\d+)?)(?![\w:])/g;
const CODE_CONTINUATION = /^:[1-9]\d*(?:[-–]\d+)?$/;
const SCOPE_TAGS = /^(?:p|li|td|th|h[1-6])$/;

interface Scope {
  path?: string;
  readonly references: LineReference[];
}

const textOf = (node: ElementContent): string =>
  node.type === "text"
    ? node.value
    : node.type === "element"
      ? node.children.map(textOf).join("")
      : "";

function reference(scope: Scope, href: string, chip?: number) {
  scope.path = href.replace(/[?#].*$/, "").replace(/:\d+(?:[-–]\d+|:\d+)?$/, "");
  if (parseMarkdownFileLink(href)?.line !== undefined)
    scope.references.push(chip === undefined ? { href } : { chip, href });
}

function continuationLink(scope: Scope, text: string, children: ElementContent[]): Element {
  const [start, end] = text.slice(1).split(/[-–]/);
  const href = `${scope.path}#L${start}${end ? `-L${end}` : ""}`;
  reference(scope, href);
  return { type: "element", tagName: "a", properties: { href, dataLineReference: "" }, children };
}

/**
 * Turns a `:524` after a file link in the same paragraph or list item into a link to that line, and
 * with `previews` marks where the referenced code goes.
 */
export function linkLineReferences(root: Root, previews: boolean): void {
  // The parser gives paragraphs and inline code no source position, so both are numbered here.
  let chips = 0;
  let blocks = 0;
  const chipReference = (scope: Scope, href: string, chip: Element) => {
    if (previews) chip.properties.dataLineChip = chips;
    reference(scope, href, chips++);
  };
  const visit = (node: Root | Element, scope: Scope) => {
    for (let index = 0; index < node.children.length; index++) {
      const child = node.children[index]!;
      if (child.type === "text" && scope.path !== undefined) {
        const parts = child.value.split(CONTINUATION);
        if (parts.length === 1) continue;
        const nodes = parts.flatMap<ElementContent>((part, at) =>
          at % 2
            ? [continuationLink(scope, part, [{ type: "text", value: part }])]
            : part
              ? [{ type: "text", value: part }]
              : [],
        );
        node.children.splice(index, 1, ...nodes);
        index += nodes.length - 1;
        continue;
      }
      if (child.type !== "element" || child.tagName === "pre") continue;
      if (child.tagName === "a") {
        const href = String(child.properties.href ?? "");
        if (parseMarkdownFileLink(href)) chipReference(scope, href, child);
        continue;
      }
      if (child.tagName === "code") {
        if (child.properties.dataInlineCode === undefined) continue;
        const code = textOf(child).trim();
        if (scope.path !== undefined && CODE_CONTINUATION.test(code)) {
          node.children[index] = continuationLink(scope, code, [child]);
        } else {
          const candidate = inlineCodeFilePathCandidate(code);
          if (candidate !== null) chipReference(scope, candidate, child);
        }
        continue;
      }
      if (!SCOPE_TAGS.test(child.tagName)) {
        visit(child, scope);
        continue;
      }
      const inner: Scope = { references: [] };
      visit(child, inner);
      if (!previews || inner.references.length === 0) continue;
      const preview: Element = {
        type: "element",
        tagName: LINE_PREVIEW_TAG,
        properties: { dataPreview: blocks++, dataReferences: JSON.stringify(inner.references) },
        children: [],
      };
      if (child.tagName === "p") {
        node.children.splice(++index, 0, preview);
      } else if (child.tagName === "li") {
        const nested = child.children.findIndex(
          (item) => item.type === "element" && (item.tagName === "ul" || item.tagName === "ol"),
        );
        child.children.splice(nested === -1 ? child.children.length : nested, 0, preview);
      }
    }
  };
  visit(root, { references: [] });
}

export interface LineReferencePlan {
  /** The files and lines to show under each block, by `lineReferenceKey` of the block. */
  readonly blocks: ReadonlyMap<string, ReadonlyArray<string>>;
  /** `lineReferenceKey` of each chip whose line its block shows. */
  readonly chips: ReadonlySet<string>;
}

/** A block or chip number is only unique within one parsed part of the message. */
export const lineReferenceKey = (offset: number, id: unknown) => `${offset}:${String(id)}`;

/** Which references of a finished message get code, so lines shown once do not repeat below. */
export function planLineReferences(
  parts: ReadonlyArray<{ readonly offset: number; readonly tree: Root }>,
): LineReferencePlan {
  const blocks = new Map<string, string[]>();
  const chips = new Set<string>();
  const shown = new Set<string>();
  const visit = (node: Root | Element, offset: number) => {
    for (const child of node.children) {
      if (child.type !== "element") continue;
      if (child.tagName !== LINE_PREVIEW_TAG) {
        visit(child, offset);
        continue;
      }
      const keys: string[] = [];
      const hrefs: string[] = [];
      const references = JSON.parse(String(child.properties.dataReferences)) as LineReference[];
      for (const { chip, href } of references) {
        const file = parseMarkdownFileLink(href);
        if (file?.line === undefined) continue;
        const key = `${file.path.replace(/^\.\//, "")}:${file.line}-${file.endLine ?? file.line}`;
        if (shown.has(key)) continue;
        if (chip !== undefined) chips.add(lineReferenceKey(offset, chip));
        if (!keys.includes(key)) hrefs.push(href);
        keys.push(key);
      }
      for (const key of keys) shown.add(key);
      if (hrefs.length > 0) {
        blocks.set(lineReferenceKey(offset, child.properties.dataPreview), hrefs);
      }
    }
  };
  for (const { offset, tree } of parts) visit(tree, offset);
  return { blocks, chips };
}

export interface LineRange {
  readonly line: number;
  readonly endLine?: number | undefined;
}

const CONTEXT_LINES = 3;
const MAX_LINES = 20;

const splitLines = (contents: string) => contents.replace(/\r?\n$/, "").split(/\r?\n/);

/** Whether the file still has the referenced line. */
export const hasLine = (contents: string, line: number) => line <= splitLines(contents).length;

interface Row {
  readonly sign: " " | "+" | "-";
  readonly text: string;
  /** The row's line in the new file; for a removed one, the line it stood before. */
  readonly newLine: number;
}

function diffRows(patch: string, path: string): Row[] {
  // Git ends a path holding a space with a tab, and quotes one that is not plain ASCII. Only the
  // part above the first hunk is read: a changed line can look like a `+++` header.
  const section = patch.split(/^diff --git /m).find((file) =>
    file
      .split(/^@@ /m)[0]!
      .split("\n")
      .some(
        (line) =>
          line.startsWith("+++ ") &&
          unquoteGitPatchPath(line.slice(4).split("\t")[0]!) === `b/${path}`,
      ),
  );
  const rows: Row[] = [];
  let newLine: number | undefined;
  for (const line of section?.split("\n") ?? []) {
    const header = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (header) {
      // A side with no lines names the line before the change.
      newLine = Number(header[1]) + (header[2] === "0" ? 1 : 0);
      continue;
    }
    const sign = line[0];
    if (newLine === undefined || (sign !== " " && sign !== "+" && sign !== "-")) continue;
    rows.push({ sign, text: line.slice(1), newLine });
    if (sign !== "-") newLine++;
  }
  return rows;
}

/**
 * A patch of one file around the referenced lines: the turn's diff where it changed them, else the
 * lines as the file has them. Null when the file has none of them.
 */
export function buildLineReferencePatch(input: {
  readonly path: string;
  readonly contents: string;
  readonly ranges: ReadonlyArray<LineRange>;
  readonly turnPatch?: string | undefined;
}): string | null {
  const lines = splitLines(input.contents);
  const windows: { from: number; to: number }[] = [];
  for (const { line, endLine = line } of input.ranges.toSorted((a, b) => a.line - b.line)) {
    if (line > lines.length) continue;
    const from = Math.max(1, line - CONTEXT_LINES);
    const to = Math.min(
      lines.length,
      Math.max(line, endLine) + CONTEXT_LINES,
      from + MAX_LINES - 1,
    );
    const previous = windows.at(-1);
    if (previous && from <= previous.to + 1) previous.to = Math.max(previous.to, to);
    else windows.push({ from, to });
  }
  if (windows.length === 0) return null;
  const turnRows = input.turnPatch ? diffRows(input.turnPatch, input.path) : [];
  const body = windows.flatMap(({ from, to }) => {
    const inside = turnRows.filter((row) => row.newLine >= from && row.newLine <= to);
    const changed = inside.some((row) => row.sign !== " ");
    const rows: { sign: Row["sign"]; text: string }[] = [];
    // The file fills what the hunks leave out, so every referenced line is in the block.
    for (let line = from; line <= to; line++) {
      const turn = changed ? inside.filter((row) => row.newLine === line) : [];
      rows.push(...turn);
      if (!turn.some((row) => row.sign !== "-")) rows.push({ sign: " ", text: lines[line - 1]! });
    }
    const grown = turnRows.reduce(
      (sum, row) =>
        row.newLine >= from || row.sign === " " ? sum : sum + (row.sign === "+" ? 1 : -1),
      0,
    );
    const newCount = to - from + 1;
    const oldCount = rows.filter((row) => row.sign !== "+").length;
    return [
      `@@ -${from - grown - (oldCount ? 0 : 1)},${oldCount} +${from},${newCount} @@`,
      ...rows.map((row) => `${row.sign}${row.text}`),
    ];
  });
  return [
    `diff --git a/${input.path} b/${input.path}`,
    `--- a/${input.path}`,
    `+++ b/${input.path}`,
    ...body,
    "",
  ].join("\n");
}
