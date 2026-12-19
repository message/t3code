import {
  projectChangeRequestUrl,
  projectCommitUrl,
  resolvePullRequestPreviewTarget,
} from "@t3tools/client-runtime/change-request-links";
import { resolveIssueLinkTarget } from "@t3tools/client-runtime/issue-links";
import { sourceControlClients } from "@t3tools/client-runtime/source-control-clients";
import {
  AuthFilesystemReadScope,
  type EnvironmentId,
  type ProjectId,
  type RepositoryIdentity,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { type ComponentProps, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import { GitCommitHorizontalIcon } from "lucide-react";

import { useDiffPanelStore } from "../../diffPanelStore";
import { cn } from "../../lib/utils";
import { rightPanelHostRef, useRightPanelStore } from "../../rightPanelStore";
import { readThreadShell } from "../../state/entities";
import { useEnvironmentQuery } from "../../state/query";
import { reviewEnvironment } from "../../state/review";
import { useEnvironmentScope } from "../../state/session";
import { ContextChip, ContextChipLabel } from "../ContextChip";
import { IssueLinkPreview, IssueLinkPreviewFallback } from "../issue/IssueLinkPreview";
import { PullRequestLinkPreview } from "../pullRequest/PullRequestLinkPreview";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

export interface GitInlineReferenceContext {
  readonly cwd: string | undefined;
  readonly environmentId: EnvironmentId | null;
  readonly threadRef: ScopedThreadRef | undefined;
  readonly getPanelRoot: (ref: ScopedThreadRef) => string | undefined;
  readonly repositoryIdentity: RepositoryIdentity | null | undefined;
  readonly changeRequest?: {
    readonly repositoryUrl: string;
    readonly autolinks: ((text: string) => ReadonlyArray<{ readonly url: string }>) | null;
  } | null;
  readonly projects: Parameters<typeof resolvePullRequestPreviewTarget>[0]["projects"];
  readonly issueProjects: Parameters<typeof resolveIssueLinkTarget>[0]["projects"];
  readonly issueTrackers: Parameters<typeof resolveIssueLinkTarget>[0]["trackers"];
  readonly pullRequestsEnabled: boolean;
  readonly issuesEnabled: boolean;
  readonly openChangeRequestLink: (
    event: {
      metaKey: boolean;
      ctrlKey: boolean;
      preventDefault: () => void;
      stopPropagation: () => void;
    },
    targetUrl: string,
    targetThreadRef?: ScopedThreadRef | undefined,
    targetEnvironmentId?: EnvironmentId | undefined,
  ) => boolean;
  readonly openIssueLink: (
    event: {
      metaKey: boolean;
      ctrlKey: boolean;
      preventDefault: () => void;
      stopPropagation: () => void;
    },
    url: string,
    environmentId: EnvironmentId | undefined,
    trackers: Parameters<typeof resolveIssueLinkTarget>[0]["trackers"],
  ) => boolean;
  readonly startDeferredLinkOpen: () => () => boolean;
  readonly openDeferredMarkdownLink: (url: string) => Promise<void>;
  readonly openExternalLink: (url: string) => Promise<unknown>;
}

function resolveGitIssueReferenceUrls(
  context: Pick<GitInlineReferenceContext, "repositoryIdentity" | "changeRequest">,
  label: string,
  repositoryQualifier: string | undefined,
  number: number,
): { readonly referenceUrl: string; readonly pullRequestUrl: string | null } | null {
  if (context.changeRequest !== undefined) {
    const autolinked = context.changeRequest?.autolinks?.(label)[0];
    if (!autolinked) return null;
    return {
      referenceUrl: autolinked.url,
      pullRequestUrl: sourceControlClients.changeRequestUrlFromReferenceAutolink(autolinked.url),
    };
  }
  const identity = context.repositoryIdentity;
  if (identity?.provider === undefined) return null;
  const [host, ...pathSegments] = identity.canonicalKey.split("/");
  if (!host || pathSegments.length === 0) return null;
  const repoName = pathSegments.at(-1);
  if (!repoName) return null;
  const qualifiedRepository = repositoryQualifier
    ? repositoryQualifier.includes("/")
      ? repositoryQualifier
      : `${repositoryQualifier}/${repoName}`
    : pathSegments.join("/");
  const baseOrigin = identity.webUrl
    ? (() => {
        try {
          return new URL(identity.webUrl).origin;
        } catch {
          return `https://${host}`;
        }
      })()
    : `https://${host}`;
  const providerClient = sourceControlClients.get(identity.provider);
  const autolinked = providerClient.referenceAutolinks?.(
    label,
    `${baseOrigin}/${pathSegments.join("/")}`,
  )?.[0];
  if (
    autolinked === undefined &&
    (providerClient.referenceAutolinks !== undefined || /^GH-/i.test(label))
  ) {
    return null;
  }
  const pullRequestUrl = autolinked
    ? sourceControlClients.changeRequestUrlFromReferenceAutolink(autolinked.url)
    : projectChangeRequestUrl(identity, qualifiedRepository, number);
  const referenceUrl = autolinked?.url ?? pullRequestUrl;
  if (!referenceUrl) return null;
  return { referenceUrl, pullRequestUrl };
}

function commitTooltipLabel(commit: { readonly sha: string; readonly subject: string }): string {
  const shortSha = commit.sha.slice(0, 10);
  return commit.subject ? `${commit.subject} (${shortSha})` : shortSha;
}

export function GitCommitRef(props: {
  readonly sha: string;
  readonly displayText: string;
  readonly copyMarkdown: string;
  readonly context: GitInlineReferenceContext;
  readonly fallback: ReactNode;
}) {
  const { cwd, environmentId, threadRef, getPanelRoot, repositoryIdentity, openExternalLink } =
    props.context;
  const canReadFiles = useEnvironmentScope(environmentId, AuthFilesystemReadScope);
  const lookup = useEnvironmentQuery(
    canReadFiles && cwd && environmentId !== null
      ? reviewEnvironment.resolveCommit({
          environmentId,
          input: { cwd, sha: props.sha },
        })
      : null,
  );
  const commit = lookup.data?.commit ?? null;
  if (commit === null) return <>{props.fallback}</>;

  const remoteUrl = projectCommitUrl(repositoryIdentity, commit.sha);
  const openCommitDiff = () => {
    if (threadRef !== undefined && cwd !== undefined) {
      const panelRef = rightPanelHostRef(threadRef);
      const panelRoot = getPanelRoot(panelRef);
      if (panelRoot !== undefined && cwd === panelRoot) {
        useDiffPanelStore.getState().selectCommit(panelRef, commit.sha, null);
        useRightPanelStore.getState().open(panelRef, "diff");
        return;
      }
    }
    if (remoteUrl !== null) {
      void openExternalLink(remoteUrl);
    }
  };
  const handleClick = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if ((event.metaKey || event.ctrlKey) && remoteUrl !== null) {
      void openExternalLink(remoteUrl);
      return;
    }
    openCommitDiff();
  };
  const canInteract = threadRef !== undefined || remoteUrl !== null;

  return (
    <SharedTooltipTrigger
      label={commitTooltipLabel(commit)}
      render={
        <ContextChip
          kind="git-commit"
          data-git-commit={commit.sha}
          data-markdown-copy={props.copyMarkdown}
          render={<button type="button" disabled={!canInteract} onClick={handleClick} />}
          className="align-baseline font-mono"
        >
          <GitCommitHorizontalIcon aria-hidden="true" />
          <ContextChipLabel>{props.displayText}</ContextChipLabel>
        </ContextChip>
      }
    />
  );
}

export function GitIssueReferenceLink(props: {
  readonly label: string;
  readonly repository: string | undefined;
  readonly number: number;
  readonly context: GitInlineReferenceContext;
  readonly className?: string | undefined;
}) {
  const {
    environmentId,
    threadRef,
    projects,
    issueProjects,
    issueTrackers,
    pullRequestsEnabled,
    issuesEnabled,
    openChangeRequestLink,
    openIssueLink,
    startDeferredLinkOpen,
    openDeferredMarkdownLink,
    openExternalLink,
  } = props.context;
  const resolvedUrls = resolveGitIssueReferenceUrls(
    props.context,
    props.label,
    props.repository,
    props.number,
  );
  if (resolvedUrls === null) return <>{props.label}</>;
  const { referenceUrl, pullRequestUrl } = resolvedUrls;
  const projectId: ProjectId | undefined = threadRef
    ? readThreadShell(threadRef)?.projectId
    : undefined;
  const pullRequestPreviewTarget = pullRequestUrl
    ? resolvePullRequestPreviewTarget({
        environmentId,
        projects,
        pullRequestsEnabled,
        url: pullRequestUrl,
        projectId,
      })
    : null;
  const issueTarget =
    issuesEnabled && environmentId !== null
      ? resolveIssueLinkTarget({
          url: referenceUrl,
          projects: issueProjects,
          trackers: issueTrackers,
        })
      : null;
  const issuePreviewTarget =
    issueTarget === null || environmentId === null
      ? null
      : { environmentId, input: issueTarget.ref };

  const link = (
    <a
      href={referenceUrl}
      target="_blank"
      rel="noopener noreferrer"
      data-git-reference={props.label}
      data-markdown-copy={props.label}
      className={cn(
        "underline decoration-foreground/28 underline-offset-[0.2em] hover:decoration-foreground",
        props.className,
      )}
      onClick={(event) => {
        if (
          openChangeRequestLink(event, referenceUrl, undefined, environmentId ?? undefined) ||
          openIssueLink(event, referenceUrl, environmentId ?? undefined, issueTrackers)
        ) {
          return;
        }
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        event.stopPropagation();
        void openExternalLink(referenceUrl);
      }}
      onAuxClick={(event) => {
        if (event.button !== 1) return;
        event.preventDefault();
        void openExternalLink(referenceUrl);
      }}
    >
      {props.label}
    </a>
  );

  if (pullRequestPreviewTarget !== null) {
    return (
      <PullRequestLinkPreview
        link={link}
        originalUrl={referenceUrl}
        target={pullRequestPreviewTarget}
        confirmBeforeOpen
        startOpen={startDeferredLinkOpen}
        onOpenPullRequest={(targetUrl) =>
          openChangeRequestLink(
            {
              metaKey: false,
              ctrlKey: false,
              preventDefault: () => undefined,
              stopPropagation: () => undefined,
            },
            targetUrl,
            undefined,
            environmentId ?? undefined,
          )
        }
        onOpenFallback={async (url) => {
          const opened = openIssueLink(
            {
              metaKey: false,
              ctrlKey: false,
              preventDefault: () => undefined,
              stopPropagation: () => undefined,
            },
            url,
            environmentId ?? undefined,
            issueTrackers,
          );
          if (!opened) await openDeferredMarkdownLink(url);
        }}
        fallback={
          issuePreviewTarget === null ? undefined : (
            <IssueLinkPreviewFallback originalUrl={referenceUrl} target={issuePreviewTarget} />
          )
        }
      />
    );
  }
  if (issuePreviewTarget !== null) {
    return <IssueLinkPreview link={link} originalUrl={referenceUrl} target={issuePreviewTarget} />;
  }
  return <SharedTooltipTrigger render={link} label={referenceUrl} />;
}

export function GitInlineCodeWithIssueReferences(props: {
  readonly codeText: string;
  readonly matches: ReadonlyArray<{
    readonly start: number;
    readonly end: number;
    readonly text: string;
    readonly repository: string | undefined;
    readonly number: number;
  }>;
  readonly context: GitInlineReferenceContext;
  readonly codeProps: ComponentProps<"code">;
  readonly className: string | undefined;
}) {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const match of props.matches) {
    if (match.start < cursor) continue;
    if (match.start > cursor) {
      nodes.push(props.codeText.slice(cursor, match.start));
    }
    nodes.push(
      <GitIssueReferenceLink
        key={`${match.start}:${match.text}`}
        label={match.text}
        repository={match.repository}
        number={match.number}
        context={props.context}
      />,
    );
    cursor = match.end;
  }
  if (cursor < props.codeText.length) {
    nodes.push(props.codeText.slice(cursor));
  }
  return (
    <code {...props.codeProps} className={props.className}>
      {nodes}
    </code>
  );
}
