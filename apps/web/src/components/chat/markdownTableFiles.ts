import { chatMarkdownImageSource } from "@t3tools/shared/markdownHast";
import {
  fileBasename,
  isUncPath,
  isWindowsDrivePath,
  normalizeProjectPathForComparison,
  workspaceRelativeFilePath,
} from "@t3tools/shared/path";
import type { Element as HastElement } from "hast";

import { formatWorkspaceRelativePath } from "../../filePathDisplay";
import { classifyMarkdownImageSource } from "@t3tools/client-runtime/markdown-images";
import {
  normalizeMarkdownLinkHrefKey,
  resolveInlineCodeFileLinkMeta,
  resolveMarkdownFileLinkMeta,
  type MarkdownFileLinkMeta,
} from "../../markdown-links";
import { saveBlob } from "../media/mediaContent";
import { hastPlainTextDeep } from "./markdownHast.logic";

const DOWNLOAD_CONCURRENCY = 4;
const DEFAULT_ARCHIVE_NAME = "files.zip";
const INVALID_FILENAME_CHARS = /[<>:"/\\|?*\u0000-\u001F]/g;

export interface ExtractTableFilesContext {
  readonly cwd: string | undefined;
  readonly imageBaseDir: string | undefined;
  readonly homeDirectory: string | undefined;
  readonly isMacOS: boolean;
  readonly resolvedTheme: "light" | "dark";
  readonly windowsDrivePaths: boolean | undefined;
  readonly markdownFileLinkMetaByHref: ReadonlyMap<string, MarkdownFileLinkMeta>;
  readonly inlineCodeFileLinkMetaByText: ReadonlyMap<string, MarkdownFileLinkMeta>;
}

function isWindowsPath(filePath: string): boolean {
  return isWindowsDrivePath(filePath) || isUncPath(filePath);
}

export function canonicalTableFileKey(filePath: string): string {
  const normalized = normalizeProjectPathForComparison(filePath);
  const windows = isWindowsPath(normalized);
  const separator = windows ? "\\" : "/";
  const drive = /^[a-z]:/.exec(normalized)?.[0] ?? "";
  const isUnc = normalized.startsWith("\\\\");
  const isRooted = !drive && !isUnc && normalized.startsWith(separator);
  const rest = drive ? normalized.slice(drive.length) : normalized;
  const rawSegments = rest.split(windows ? /\\+/ : /\/+/).filter(Boolean);
  const uncRootCount = isUnc ? Math.min(2, rawSegments.length) : 0;
  const segments: string[] = [];
  for (const segment of rawSegments.slice(uncRootCount)) {
    if (segment === ".") continue;
    if (segment === "..") {
      if (segments.length > 0 && segments.at(-1) !== "..") {
        segments.pop();
      } else if (!isRooted && !drive && !isUnc) {
        segments.push("..");
      }
      continue;
    }
    segments.push(segment);
  }
  const prefix = drive
    ? `${drive}\\`
    : isUnc
      ? `\\\\${rawSegments.slice(0, uncRootCount).join("\\")}`
      : isRooted
        ? "/"
        : "";
  const suffix = segments.join(separator);
  return isUnc && suffix ? `${prefix}\\${suffix}` : `${prefix}${suffix}`;
}

function isDownloadableFileMeta(meta: MarkdownFileLinkMeta, isMacOS: boolean): boolean {
  if (isMacOS && meta.filePath.endsWith(".app")) return false;
  const isDir = (value: string) =>
    value.endsWith("/") || (isWindowsPath(value) && value.endsWith("\\"));
  if (isDir(meta.filePath) || isDir(meta.targetPath)) return false;
  return meta.basename.length > 0 && meta.basename !== "." && meta.basename !== "..";
}

function splitPathParts(filePath: string): { prefix: string; segments: string[] } {
  const windows = isWindowsPath(filePath);
  const drive = /^[A-Za-z]:/.exec(filePath)?.[0];
  const rest = drive ? filePath.slice(drive.length) : filePath;
  const segments = rest
    .split(windows ? /[/\\]+/ : /\/+/)
    .filter((segment) => segment.length > 0 && segment !== ".");
  return { prefix: drive ? drive.toLowerCase() : "", segments };
}

function sanitizeArchiveName(name: string): string {
  const cleaned = name
    .replace(INVALID_FILENAME_CHARS, "_")
    .replace(/[. ]+$/g, "")
    .trim();
  if (!cleaned || cleaned === "." || cleaned === "..") return DEFAULT_ARCHIVE_NAME;
  return `${cleaned}.zip`;
}

function disambiguateEntryName(entryName: string, usedLower: Set<string>): string {
  if (!usedLower.has(entryName.toLowerCase())) {
    usedLower.add(entryName.toLowerCase());
    return entryName;
  }
  const slashIndex = entryName.lastIndexOf("/");
  const dir = slashIndex >= 0 ? entryName.slice(0, slashIndex + 1) : "";
  const fileName = slashIndex >= 0 ? entryName.slice(slashIndex + 1) : entryName;
  const dotIndex = fileName.lastIndexOf(".");
  const stem = dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName;
  const extension = dotIndex > 0 ? fileName.slice(dotIndex) : "";
  let suffix = 2;
  while (true) {
    const candidate = `${dir}${stem}-${suffix}${extension}`;
    if (!usedLower.has(candidate.toLowerCase())) {
      usedLower.add(candidate.toLowerCase());
      return candidate;
    }
    suffix += 1;
  }
}

export function extractTableDownloadableFiles(
  tableNode: HastElement | undefined,
  context: ExtractTableFilesContext,
): MarkdownFileLinkMeta[] {
  if (!tableNode || !context.cwd) return [];
  const baseDir = context.imageBaseDir ?? context.cwd;
  const seen = new Set<string>();
  const files: MarkdownFileLinkMeta[] = [];

  const add = (meta: MarkdownFileLinkMeta | null | undefined) => {
    if (!meta || !isDownloadableFileMeta(meta, context.isMacOS)) return;
    if (context.windowsDrivePaths === false && isWindowsDrivePath(meta.filePath)) return;
    const key = canonicalTableFileKey(meta.filePath);
    if (seen.has(key)) return;
    seen.add(key);
    files.push(meta);
  };

  const visit = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    const candidate = node as {
      type?: unknown;
      tagName?: unknown;
      properties?: Record<string, unknown>;
      children?: unknown[];
    };
    if (candidate.type === "element") {
      const properties = candidate.properties ?? {};
      if (candidate.tagName === "a" && typeof properties.href === "string") {
        if (context.windowsDrivePaths === false && "data-bare-drive-path" in properties) {
          return;
        }
        const normalizedHref = normalizeMarkdownLinkHrefKey(properties.href);
        add(
          context.markdownFileLinkMetaByHref.get(normalizedHref) ??
            resolveMarkdownFileLinkMeta(
              normalizedHref,
              context.cwd,
              baseDir,
              context.homeDirectory,
            ),
        );
      } else if (candidate.tagName === "code" && properties.dataInlineCode != null) {
        const codeText = hastPlainTextDeep(candidate);
        add(
          context.inlineCodeFileLinkMetaByText.get(codeText.trim()) ??
            resolveInlineCodeFileLinkMeta(codeText, context.cwd, baseDir, context.homeDirectory),
        );
        return;
      } else if (candidate.tagName === "img") {
        const { authoredSrc = "", classifiedSrc = "" } =
          chatMarkdownImageSource(properties, context.resolvedTheme) ?? {};
        if (authoredSrc && classifiedSrc) {
          const imageSource = classifyMarkdownImageSource(classifiedSrc, baseDir);
          if (imageSource._tag === "WorkspaceFile") {
            const filePath = imageSource.path;
            // imageSource.path is already decoded; avoid re-parsing percent escapes as a markdown link.
            add({
              filePath,
              workspaceLookupPath: null,
              targetPath: filePath,
              displayPath: formatWorkspaceRelativePath(filePath, context.cwd),
              workspaceRelativePath: workspaceRelativeFilePath(filePath, context.cwd),
              basename: fileBasename(filePath),
            });
          }
        }
        return;
      }
    }
    if (Array.isArray(candidate.children)) {
      for (const child of candidate.children) visit(child);
    }
  };

  visit(tableNode);
  return files;
}

export interface PlannedArchive {
  readonly archiveName: string;
  readonly entries: ReadonlyArray<{ readonly path: string; readonly entryName: string }>;
}

export function planArchiveEntries(paths: readonly string[]): PlannedArchive {
  const split = paths.map(splitPathParts);
  const first = split[0];
  if (!first) return { archiveName: DEFAULT_ARCHIVE_NAME, entries: [] };

  const samePrefix = split.every((item) => item.prefix === first.prefix);
  let commonDirLength = 0;
  if (samePrefix) {
    const maxDirLength = Math.min(...split.map((item) => Math.max(0, item.segments.length - 1)));
    while (commonDirLength < maxDirLength) {
      const segment = first.segments[commonDirLength];
      if (split.every((item) => item.segments[commonDirLength] === segment)) {
        commonDirLength += 1;
      } else {
        break;
      }
    }
  }

  const commonDirName = commonDirLength > 0 ? (first.segments[commonDirLength - 1] ?? "") : "";
  const archiveName = commonDirName ? sanitizeArchiveName(commonDirName) : DEFAULT_ARCHIVE_NAME;
  const usedLower = new Set<string>();
  const entries = paths.map((filePath, index) => {
    const segments = split[index]!.segments;
    const relativeSegments = (samePrefix ? segments.slice(commonDirLength) : segments).filter(
      (segment) => segment !== "..",
    );
    const fallbackName = segments.at(-1) ?? `file-${index + 1}`;
    const rawEntryName = relativeSegments.length > 0 ? relativeSegments.join("/") : fallbackName;
    return {
      path: filePath,
      entryName: disambiguateEntryName(rawEntryName, usedLower),
    };
  });

  return { archiveName, entries };
}

export interface DownloadFilesAsZipFailure {
  readonly path: string;
  readonly error: unknown;
}

export interface DownloadFilesAsZipResult {
  readonly archiveName: string;
  readonly downloaded: number;
  readonly failed: ReadonlyArray<DownloadFilesAsZipFailure>;
}

export interface BuiltFilesZip extends DownloadFilesAsZipResult {
  readonly blob: Blob;
}

export async function buildFilesZip(input: {
  readonly paths: readonly string[];
  readonly readBlob: (path: string) => Promise<Blob>;
}): Promise<BuiltFilesZip> {
  const succeeded: Array<{ path: string; data: ArrayBuffer }> = [];
  const failed: DownloadFilesAsZipFailure[] = [];

  let nextIndex = 0;
  const workerCount = Math.min(DOWNLOAD_CONCURRENCY, input.paths.length);
  const runWorker = async () => {
    while (nextIndex < input.paths.length) {
      const current = nextIndex;
      nextIndex += 1;
      const filePath = input.paths[current]!;
      try {
        const blob = await input.readBlob(filePath);
        succeeded.push({ path: filePath, data: await blob.arrayBuffer() });
      } catch (error) {
        failed.push({ path: filePath, error });
      }
    }
  };
  await Promise.all(Array.from({ length: workerCount }, runWorker));

  if (succeeded.length === 0) {
    throw failed[0]?.error ?? new Error("No files could be downloaded.");
  }

  // Preserve caller order regardless of which fetch finished first.
  const orderByPath = new Map(input.paths.map((filePath, index) => [filePath, index]));
  succeeded.sort((a, b) => (orderByPath.get(a.path) ?? 0) - (orderByPath.get(b.path) ?? 0));

  const { archiveName, entries } = planArchiveEntries(succeeded.map((item) => item.path));
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  for (let i = 0; i < succeeded.length; i += 1) {
    // Pass ArrayBuffer rather than Blob: JSZip's instanceof check fails across realms (e.g. Node/jsdom).
    zip.file(entries[i]!.entryName, succeeded[i]!.data);
  }
  const archive = await zip.generateAsync({ type: "arraybuffer" });

  return {
    archiveName,
    blob: new Blob([archive], { type: "application/zip" }),
    downloaded: succeeded.length,
    failed,
  };
}

export async function downloadFilesAsZip(input: {
  readonly paths: readonly string[];
  readonly readBlob: (path: string) => Promise<Blob>;
}): Promise<DownloadFilesAsZipResult> {
  const { blob, archiveName, downloaded, failed } = await buildFilesZip(input);
  saveBlob(blob, archiveName);
  return { archiveName, downloaded, failed };
}
