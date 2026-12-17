#!/usr/bin/env node
// Gathers the facts a sync changelog needs: upstream commits in a range, which
// downstream features they touch, security candidates and new URL hosts.
// Usage: node changelog-data.mjs [--from <rev>] [--to <rev>] [--downstream DOWNSTREAM.md] [--out file.json]
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeUtil from "node:util";

const { values: args } = NodeUtil.parseArgs({
  options: {
    from: { type: "string" },
    to: { type: "string", default: "upstream/main" },
    downstream: { type: "string", default: "DOWNSTREAM.md" },
    out: { type: "string" },
  },
});

const git = (...a) =>
  NodeChildProcess.execFileSync("git", a, { encoding: "utf8", maxBuffer: 1 << 30 }).trim();
const to = git("rev-parse", args.to);
const from = git("rev-parse", args.from ?? git("merge-base", "origin/main", args.to));

// Files every PR touches; they never decide whether a feature is affected.
const NOISE = /(^|\/)pnpm-lock\.yaml$|\/i18n\/translations\/|^\.repos\//;

// Level 0 candidates by path; the agent confirms each by reading the diff.
const SECURITY = {
  network: /(^|[/_-])(relay|tunnel|tailscale|ssh|connection|webhook)s?([/_.-]|$)/i,
  telemetry: /telemetry|analytics|posthog|sentry/i,
  auth: /(^|[/_-])(auth|authorization|pairing|secrets?|secret-provider[^/]*|guest|tokens?|oauth|keychain)([/_.-]|$)/i,
  data: /\/persistence\/|migrations?|(^|\/)log(ger|ging)?[/.]|\/attachments?\//i,
  supplyChain:
    /(^|\/)package\.json$|pnpm-workspace\.yaml$|\.npmrc$|^\.github\/|(^|\/)(updates?|desktopUpdate)\/|electron-builder|postinstall/i,
};

const SUBJECT = /^(\w+)(?:\(([^)]+)\))?!?:\s*(.*?)(?:\s*\(#(\d+)\))?$/;

const commits = [];
for (const block of git(
  "log",
  "--no-merges",
  "--no-renames",
  "--name-only",
  "--format=%x1e%H%x1f%s",
  `${from}..${to}`,
).split("\x1e")) {
  if (!block.trim()) continue;
  const [head, ...files] = block.trim().split("\n");
  const [sha, subject] = head.split("\x1f");
  const [, type = "other", scope = "", title = subject, pr] = subject.match(SUBJECT) ?? [];
  commits.push({
    sha: sha.slice(0, 10),
    type,
    scope,
    title,
    pr: pr ? Number(pr) : null,
    files: files.filter(Boolean),
  });
}

// "## Name" sections with a "- **Files:**" line of backticked paths; "## Retired" holds no live features.
const features = NodeFS.readFileSync(args.downstream, "utf8")
  .split(/^## /m)
  .slice(1)
  .map((section) => {
    const name = section.split("\n", 1)[0].trim();
    const filesLine = section.match(/^- \*\*Files:\*\*(.*)$/m)?.[1] ?? "";
    return { name, files: new Set([...filesLine.matchAll(/`([^`]+)`/g)].map((m) => m[1])) };
  })
  .filter((f) => f.name !== "Retired" && f.files.size > 0);

const ref = ({ sha, pr, type, scope, title }) => ({
  sha,
  pr,
  subject: `${type}${scope ? `(${scope})` : ""}: ${title}`,
});

const overlaps = features
  .map((feature) => ({
    feature: feature.name,
    prs: commits
      .map((c) => ({
        ...ref(c),
        files: c.files.filter((f) => !NOISE.test(f) && feature.files.has(f)),
      }))
      .filter((c) => c.files.length > 0),
  }))
  .filter((o) => o.prs.length > 0);

const security = Object.fromEntries(
  Object.entries(SECURITY).map(([category, pattern]) => [
    category,
    commits
      .map((c) => ({ ...ref(c), files: c.files.filter((f) => pattern.test(f)) }))
      .filter((c) => c.files.length > 0),
  ]),
);

// Hosts in added lines that the old tree never mentions: candidate new outbound endpoints.
const addedHosts = new Set(
  [
    ...git(
      "diff",
      "--no-renames",
      "-U0",
      from,
      to,
      "--",
      ".",
      ":!*.test.*",
      ":!**/fixtures/**",
      ":!pnpm-lock.yaml",
      ":!.repos",
    )
      .split("\n")
      .filter((l) => l.startsWith("+") && !l.startsWith("+++"))
      .join("\n")
      .matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})/gi),
  ].map((m) => m[1].toLowerCase()),
);
// Reserved test names (RFC 2606) are fixtures, not endpoints.
const RESERVED = /(^|\.)(test|example|invalid|localhost)$|(^|\.)example\.(com|net|org)$/;
const newHosts = [...addedHosts].filter((host) => {
  if (RESERVED.test(host)) return false;
  try {
    git("grep", "-q", "-F", host, from);
    return false;
  } catch {
    return true;
  }
});

const counts = {};
for (const { type, scope } of commits) {
  const key = `${type}${scope ? `(${scope})` : ""}`;
  counts[key] = (counts[key] ?? 0) + 1;
}

const repo = git("remote", "get-url", "upstream")
  .replace(/^git@github\.com:|^https:\/\/github\.com\//, "")
  .replace(/\.git$/, "");
const result = {
  from,
  to,
  compare: `https://github.com/${repo}/compare/${from.slice(0, 10)}...${to.slice(0, 10)}`,
  commitCount: commits.length,
  overlaps,
  security,
  newHosts,
  features: commits.filter((c) => c.type === "feat").map(ref),
  counts: Object.fromEntries(Object.entries(counts).sort((a, b) => b[1] - a[1])),
};

const json = JSON.stringify(result, null, 2);
if (args.out) NodeFS.writeFileSync(args.out, json);
else process.stdout.write(json + "\n");
