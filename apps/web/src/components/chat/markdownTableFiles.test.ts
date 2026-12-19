import type { Element as HastElement, Properties } from "hast";
import JSZip from "jszip";
import { describe, expect, it } from "vite-plus/test";

import {
  buildFilesZip,
  canonicalTableFileKey,
  extractTableDownloadableFiles,
  planArchiveEntries,
  type ExtractTableFilesContext,
} from "./markdownTableFiles";

function h(
  tagName: string,
  properties: Properties,
  children: Array<HastElement | { type: "text"; value: string }> = [],
): HastElement {
  return {
    type: "element",
    tagName,
    properties,
    children,
  };
}

function text(value: string) {
  return { type: "text" as const, value };
}

function baseContext(overrides: Partial<ExtractTableFilesContext> = {}): ExtractTableFilesContext {
  return {
    cwd: "/repo",
    imageBaseDir: undefined,
    homeDirectory: "/Users/dmitrijs.polovka",
    isMacOS: false,
    resolvedTheme: "light",
    windowsDrivePaths: true,
    markdownFileLinkMetaByHref: new Map(),
    inlineCodeFileLinkMetaByText: new Map(),
    ...overrides,
  };
}

describe("extractTableDownloadableFiles", () => {
  it("extracts all unique local file links from a screenshot comparison table", () => {
    const dir =
      "/Users/dmitrijs.polovka/.t3/scratch/2026-12-18-bcs-browser-https-dev-webapp-420a0cb0/.claude/scratch/2026-12-18-chat-scrollbar/screenshots";
    const names = [
      "desktop-1440x900-before.png",
      "desktop-1440x900-after.png",
      "tablet-820x963-before.png",
      "tablet-820x963-after.png",
      "mobile-390x844-before.png",
      "mobile-390x844-after.png",
    ];
    const table = h("table", {}, [
      h("thead", {}, [
        h("tr", {}, [
          h("th", {}, [text("Size")]),
          h("th", {}, [text("Before")]),
          h("th", {}, [text("After")]),
        ]),
      ]),
      h("tbody", {}, [
        h("tr", {}, [
          h("td", {}, [text("Desktop 1440×900")]),
          h("td", {}, [h("a", { href: `${dir}/${names[0]}` }, [text(names[0]!)])]),
          h("td", {}, [h("a", { href: `${dir}/${names[1]}` }, [text(names[1]!)])]),
        ]),
        h("tr", {}, [
          h("td", {}, [text("Tablet 820×963")]),
          h("td", {}, [h("a", { href: `${dir}/${names[2]}` }, [text(names[2]!)])]),
          h("td", {}, [h("a", { href: `${dir}/${names[3]}` }, [text(names[3]!)])]),
        ]),
        h("tr", {}, [
          h("td", {}, [text("Mobile 390×844")]),
          h("td", {}, [h("a", { href: `${dir}/${names[4]}` }, [text(names[4]!)])]),
          h("td", {}, [h("a", { href: `${dir}/${names[5]}` }, [text(names[5]!)])]),
        ]),
      ]),
    ]);

    const files = extractTableDownloadableFiles(table, baseContext());
    expect(files.map((file) => file.filePath)).toEqual(names.map((name) => `${dir}/${name}`));
  });

  it("deduplicates repeated links and skips non-downloadable entries", () => {
    const table = h("table", {}, [
      h("tbody", {}, [
        h("tr", {}, [
          h("td", {}, [h("a", { href: "/tmp/a.png" }, [text("a.png")])]),
          h("td", {}, [h("a", { href: "/tmp/a.png" }, [text("duplicate")])]),
          h("td", {}, [h("a", { href: "https://example.com/a.png" }, [text("web")])]),
          h("td", {}, [h("a", { href: "#section" }, [text("anchor")])]),
          h("td", {}, [h("a", { href: "/tmp/folder/" }, [text("folder")])]),
          h("td", {}, [h("a", { href: "/Applications/Demo.app" }, [text("Demo.app")])]),
          h("td", {}, [h("strong", {}, [h("a", { href: "docs/report.pdf" }, [text("report")])])]),
          h("td", {}, [h("img", { src: "/tmp/embedded.png", alt: "embedded" })]),
        ]),
      ]),
    ]);

    const files = extractTableDownloadableFiles(table, baseContext({ isMacOS: true }));
    expect(files.map((file) => file.filePath)).toEqual([
      "/tmp/a.png",
      "/repo/docs/report.pdf",
      "/tmp/embedded.png",
    ]);
  });

  it("extracts inline code paths and respects windowsDrivePaths", () => {
    const table = h("table", {}, [
      h("tbody", {}, [
        h("tr", {}, [
          h("td", {}, [h("code", { dataInlineCode: true }, [text("out/one.png")])]),
          h("td", {}, [
            h("a", { href: "C:/shots/two.png", "data-bare-drive-path": "" }, [text("two")]),
          ]),
          h("td", {}, [h("code", { dataInlineCode: true }, [text("C:\\shots\\three.png")])]),
        ]),
      ]),
    ]);

    expect(
      extractTableDownloadableFiles(table, baseContext({ windowsDrivePaths: false })).map(
        (file) => file.filePath,
      ),
    ).toEqual(["/repo/out/one.png"]);
  });

  it("uses the decoded rendered image path without workspace basename lookup", () => {
    const table = h("table", {}, [
      h("tbody", {}, [
        h("tr", {}, [
          h("td", {}, [h("img", { src: "before.png", alt: "Before" })]),
          h("td", {}, [h("img", { src: "before%23dark.png", alt: "Hash" })]),
          h("td", {}, [h("img", { src: "before%2520dark.png", alt: "Encoded" })]),
        ]),
      ]),
    ]);
    const files = extractTableDownloadableFiles(table, baseContext());
    expect(
      files.map((file) => ({ path: file.filePath, lookup: file.workspaceLookupPath })),
    ).toEqual([
      { path: "/repo/before.png", lookup: null },
      { path: "/repo/before#dark.png", lookup: null },
      { path: "/repo/before%20dark.png", lookup: null },
    ]);
  });

  it("deduplicates Windows paths across separator and drive-letter differences and dot segments", () => {
    const windowsTable = h("table", {}, [
      h("tbody", {}, [
        h("tr", {}, [
          h("td", {}, [h("a", { href: "C:/repo/shot.png" }, [text("abs")])]),
          h("td", {}, [h("a", { href: "./shot.png" }, [text("rel")])]),
          h("td", {}, [h("a", { href: "c:\\repo\\shot.png" }, [text("lower")])]),
        ]),
      ]),
    ]);
    expect(
      extractTableDownloadableFiles(
        windowsTable,
        baseContext({ cwd: "C:\\repo", windowsDrivePaths: true }),
      ),
    ).toHaveLength(1);

    const posixTable = h("table", {}, [
      h("tbody", {}, [
        h("tr", {}, [
          h("td", {}, [h("img", { src: "./shot.png", alt: "img" })]),
          h("td", {}, [h("a", { href: "./shot.png" }, [text("link")])]),
          h("td", {}, [h("a", { href: "/repo/assets/../shot.png" }, [text("parent")])]),
        ]),
      ]),
    ]);
    expect(extractTableDownloadableFiles(posixTable, baseContext())).toHaveLength(1);

    expect(canonicalTableFileKey("\\\\host\\share\\..\\shot.png")).toBe(
      "\\\\host\\share\\shot.png",
    );
    expect(canonicalTableFileKey("\\\\host\\share\\..\\shot.png")).toBe(
      canonicalTableFileKey("\\\\host\\share\\shot.png"),
    );
  });

  it("returns empty when cwd is unavailable", () => {
    const table = h("table", {}, [
      h("tbody", {}, [h("tr", {}, [h("td", {}, [h("a", { href: "/tmp/a.png" }, [text("a")])])])]),
    ]);
    expect(extractTableDownloadableFiles(table, baseContext({ cwd: undefined }))).toEqual([]);
  });
});

describe("planArchiveEntries", () => {
  it("names the archive after the shared parent directory and flattens entries", () => {
    const planned = planArchiveEntries([
      "/tmp/screenshots/desktop-before.png",
      "/tmp/screenshots/desktop-after.png",
    ]);
    expect(planned).toEqual({
      archiveName: "screenshots.zip",
      entries: [
        { path: "/tmp/screenshots/desktop-before.png", entryName: "desktop-before.png" },
        { path: "/tmp/screenshots/desktop-after.png", entryName: "desktop-after.png" },
      ],
    });
  });

  it("preserves relative paths when basenames repeat across subdirectories", () => {
    const planned = planArchiveEntries([
      "/tmp/run-1/before/desktop.png",
      "/tmp/run-1/after/desktop.png",
    ]);
    expect(planned).toEqual({
      archiveName: "run-1.zip",
      entries: [
        { path: "/tmp/run-1/before/desktop.png", entryName: "before/desktop.png" },
        { path: "/tmp/run-1/after/desktop.png", entryName: "after/desktop.png" },
      ],
    });
  });

  it("disambiguates case-insensitive entry collisions and falls back for unrelated roots", () => {
    const planned = planArchiveEntries(["/tmp/shots/Shot.png", "/tmp/shots/shot.png"]);
    expect(planned.entries.map((entry) => entry.entryName)).toEqual(["Shot.png", "shot-2.png"]);

    const unrelated = planArchiveEntries(["C:/a/one.png", "D:/b/two.png"]);
    expect(unrelated.archiveName).toBe("files.zip");
    expect(unrelated.entries.map((entry) => entry.entryName)).toEqual(["a/one.png", "b/two.png"]);
  });

  it("preserves literal backslashes in POSIX filenames", () => {
    const planned = planArchiveEntries(["/tmp/shots/before\\after.png", "/tmp/shots/ok.png"]);
    expect(planned).toEqual({
      archiveName: "shots.zip",
      entries: [
        { path: "/tmp/shots/before\\after.png", entryName: "before\\after.png" },
        { path: "/tmp/shots/ok.png", entryName: "ok.png" },
      ],
    });
  });
});

describe("buildFilesZip", () => {
  it("packs fetched blobs into a zip archive", async () => {
    const result = await buildFilesZip({
      paths: ["/tmp/screenshots/before.png", "/tmp/screenshots/after.png"],
      readBlob: async (filePath) => new Blob([`content:${filePath}`], { type: "image/png" }),
    });

    expect(result.archiveName).toBe("screenshots.zip");
    expect(result.downloaded).toBe(2);
    expect(result.failed).toEqual([]);
    const zip = await JSZip.loadAsync(await result.blob.arrayBuffer());
    expect(Object.keys(zip.files).sort()).toEqual(["after.png", "before.png"]);
    expect(await zip.file("before.png")?.async("string")).toBe(
      "content:/tmp/screenshots/before.png",
    );
    expect(await zip.file("after.png")?.async("string")).toBe("content:/tmp/screenshots/after.png");
  });

  it("keeps successful files when another file fails to load", async () => {
    const result = await buildFilesZip({
      paths: ["/tmp/screenshots/ok.png", "/tmp/screenshots/missing.png"],
      readBlob: async (filePath) => {
        if (filePath.includes("missing")) throw new Error("Not found");
        return new Blob(["ok"], { type: "image/png" });
      },
    });

    expect(result.downloaded).toBe(1);
    expect(result.failed).toHaveLength(1);
    expect(result.failed[0]?.path).toBe("/tmp/screenshots/missing.png");
    const zip = await JSZip.loadAsync(await result.blob.arrayBuffer());
    expect(Object.keys(zip.files)).toEqual(["ok.png"]);
  });

  it("throws when every file fails", async () => {
    await expect(
      buildFilesZip({
        paths: ["/tmp/screenshots/missing.png"],
        readBlob: async () => {
          throw new Error("Boom");
        },
      }),
    ).rejects.toThrow("Boom");
  });
});
