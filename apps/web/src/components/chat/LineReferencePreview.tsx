import { lazy, Suspense, useEffect, useEffectEvent, useState, type ReactNode } from "react";
import { useMessages } from "gt-react";
import { FileDiff } from "@pierre/diffs/react";
import type { EnvironmentId, RunId, ScopedThreadRef } from "@t3tools/contracts";

import { useRenderedAppearance } from "../../hooks/useTheme";
import {
  DIFF_SURFACE_THEME_UNSAFE_CSS,
  getRenderablePatch,
  resolveFileDiffPath,
  useDiffThemeName,
} from "../../lib/diffRendering";
import { PREFERRED_HIGHLIGHTER } from "../../lib/syntaxHighlighting";
import { buildLineReferencePatch, hasLine, type LineRange } from "../../markdown/lineReferences";
import type { MarkdownFileLinkMeta } from "../../markdown-links";
import { useThreadCheckpointSummaries } from "~/state/entities";
import { useCheckpointDiff } from "~/state/queries";
import { useProjectFileQuery } from "../files/projectFilesQueryState";

// The diff worker loads with the first block: importing it needs a browser.
const DiffWorkerPoolProvider = lazy(() =>
  import("../DiffWorkerPoolProvider").then((module) => ({
    default: module.DiffWorkerPoolProvider,
  })),
);

// "-0 +0" over lines the turn left alone reads as a diff that lost its content.
const UNCHANGED_UNSAFE_CSS = `${DIFF_SURFACE_THEME_UNSAFE_CSS}
[data-deletions-count], [data-additions-count] { display: none; }`;

/** Where the files an answer names are read from. */
export interface LineReferenceSource {
  readonly environmentId: EnvironmentId;
  readonly cwd: string;
  readonly findWorkspaceFileMatch: (meta: MarkdownFileLinkMeta) => Promise<ReferencedFile | null>;
}

/** `path` is relative to `cwd`: the server says so when a link takes it out of that folder. */
export interface ReferencedFile {
  readonly cwd: string;
  readonly path: string;
}

function useReferencedFile(meta: MarkdownFileLinkMeta, source: LineReferenceSource) {
  const lookupPath = meta.workspaceLookupPath;
  // Read unasked, so an absolute link out of the thread's folder gets no code.
  const literalPath = meta.workspaceRelativePath;
  // One search answers for one path in one folder.
  const searchKey = lookupPath === null ? null : `${source.cwd}\u0000${lookupPath}`;
  const [found, setFound] = useState<{ key: string; file: ReferencedFile | null }>();
  const findMatch = useEffectEvent(() => source.findWorkspaceFileMatch(meta));
  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- Searching the host for a bare file name is a request, not something render can derive.
  useEffect(() => {
    if (searchKey === null) return;
    let current = true;
    const literal = literalPath === null ? null : { cwd: source.cwd, path: literalPath };
    const settle = (match: ReferencedFile | null) => {
      if (current) setFound({ key: searchKey, file: match ?? literal });
    };
    void findMatch().then(settle, () => settle(null));
    return () => {
      current = false;
    };
  }, [searchKey, literalPath, source.cwd]);
  const match = found && found.key === searchKey ? found.file : null;
  const cwd = searchKey === null ? source.cwd : (match?.cwd ?? source.cwd);
  const path = searchKey === null ? literalPath : (match?.path ?? null);
  const file = useProjectFileQuery(source.environmentId, cwd, path, path !== null);
  // `readOnly`: a link takes the path out of the folder, so it is not shown unasked either.
  return { cwd, path, contents: file.data && !file.data.readOnly ? file.data.contents : null };
}

/** A chip whose line the block below shows; it names only the file once that code can be read. */
export function PreviewedFileChip({
  meta,
  source,
  children,
}: {
  meta: MarkdownFileLinkMeta;
  source: LineReferenceSource;
  children: (omitLine: boolean) => ReactNode;
}) {
  const { contents } = useReferencedFile(meta, source);
  return children(contents !== null && meta.line !== undefined && hasLine(contents, meta.line));
}

export function LineReferencePreview({
  meta,
  ranges,
  source,
  threadRef,
  runId,
}: {
  meta: MarkdownFileLinkMeta;
  ranges: ReadonlyArray<LineRange>;
  source: LineReferenceSource;
  /** The thread whose turns ran in `cwd`; without it the block shows the file, never a diff. */
  threadRef: ScopedThreadRef | null;
  runId: RunId | null;
}) {
  const m = useMessages();
  const appearance = useRenderedAppearance();
  const theme = useDiffThemeName(appearance);
  const { cwd, path, contents } = useReferencedFile(meta, source);
  const turn = useThreadCheckpointSummaries(threadRef).find((summary) => summary.runId === runId);
  // A turn that lists only some of its files can still have changed this one.
  const changed =
    turn !== undefined &&
    // The turn's paths mean nothing in another folder the agent worked in.
    cwd === source.cwd &&
    (turn.filesTotal !== undefined || turn.files.some((file) => file.path === path));
  // ponytail: the turn's own checkout only; files of a nested repository show without a diff.
  const diff = useCheckpointDiff(
    {
      environmentId: threadRef?.environmentId ?? null,
      threadId: threadRef?.threadId ?? null,
      fromTurnCount: turn ? turn.checkpointTurnCount - 1 : null,
      toTurnCount: turn?.checkpointTurnCount ?? null,
      ignoreWhitespace: false,
    },
    { enabled: changed },
  );
  // Plain code first and the diff a moment later would move the text below twice.
  if (path === null || contents === null || (changed && !diff.data && !diff.error)) return null;
  const patch = buildLineReferencePatch({
    path,
    contents,
    ranges,
    turnPatch: changed ? diff.data?.diff : undefined,
  });
  if (patch === null) return null;
  const rendered = getRenderablePatch(patch, `line-reference:${path}`, undefined, m);
  if (rendered?.kind !== "files") return null;
  const [only] = ranges.length === 1 ? ranges : [];
  const edited = rendered.files.some((fileDiff) =>
    fileDiff.hunks.some((hunk) => hunk.additionLines + hunk.deletionLines > 0),
  );
  return (
    <div
      data-thread-find-ignore
      className="my-2 max-h-120 overflow-auto rounded-lg border border-border/70"
    >
      <Suspense fallback={null}>
        <DiffWorkerPoolProvider>
          {rendered.files.map((fileDiff) => (
            <FileDiff
              key={resolveFileDiffPath(fileDiff)}
              fileDiff={fileDiff}
              selectedLines={
                only
                  ? { start: only.line, end: only.endLine ?? only.line, side: "additions" }
                  : null
              }
              options={{
                collapsed: false,
                diffStyle: "unified",
                theme,
                themeType: appearance,
                preferredHighlighter: PREFERRED_HIGHLIGHTER,
                unsafeCSS: edited ? DIFF_SURFACE_THEME_UNSAFE_CSS : UNCHANGED_UNSAFE_CSS,
              }}
            />
          ))}
        </DiffWorkerPoolProvider>
      </Suspense>
    </div>
  );
}
