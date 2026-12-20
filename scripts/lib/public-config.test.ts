// oxlint-disable effecttsgo/node-builtin-import -- Tests exercise root env file precedence directly.
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import { afterEach, describe, expect, it } from "vite-plus/test";

import { loadRepoEnv, resolveWorktreeDevAuthToken } from "./public-config.ts";

const temporaryDirectories: string[] = [];

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    NodeFS.rmSync(directory, { recursive: true, force: true });
  }
});

describe("loadRepoEnv", () => {
  it("applies process, root local, and root precedence in that order", () => {
    const repoRoot = makeTemporaryDirectory();
    NodeFS.writeFileSync(
      NodePath.join(repoRoot, ".env"),
      "T3CODE_CLERK_PUBLISHABLE_KEY=pk_root\nT3CODE_CLERK_JWT_TEMPLATE=template_root\nT3CODE_CLERK_CLI_OAUTH_CLIENT_ID=oauth_root\nT3CODE_RELAY_URL=https://root.example.test\n",
    );
    NodeFS.writeFileSync(
      NodePath.join(repoRoot, ".env.local"),
      "T3CODE_CLERK_PUBLISHABLE_KEY=pk_local\nT3CODE_CLERK_JWT_TEMPLATE=template_local\nT3CODE_CLERK_CLI_OAUTH_CLIENT_ID=oauth_local\nT3CODE_RELAY_URL=https://local.example.test\n",
    );

    expect(loadRepoEnv({ baseEnv: {}, repoRoot }).T3CODE_RELAY_URL).toBe(
      "https://local.example.test",
    );
    expect(
      loadRepoEnv({
        baseEnv: {
          T3CODE_CLERK_PUBLISHABLE_KEY: "pk_ci",
          T3CODE_CLERK_JWT_TEMPLATE: "template_ci",
          T3CODE_CLERK_CLI_OAUTH_CLIENT_ID: "oauth_ci",
          T3CODE_RELAY_URL: "https://ci.example.test",
        },
        repoRoot,
      }),
    ).toMatchObject({
      T3CODE_CLERK_PUBLISHABLE_KEY: "pk_ci",
      T3CODE_CLERK_CLI_OAUTH_CLIENT_ID: "oauth_ci",
      VITE_CLERK_PUBLISHABLE_KEY: "pk_ci",
      EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY: "pk_ci",
      T3CODE_CLERK_JWT_TEMPLATE: "template_ci",
      VITE_CLERK_JWT_TEMPLATE: "template_ci",
      EXPO_PUBLIC_CLERK_JWT_TEMPLATE: "template_ci",
      T3CODE_RELAY_URL: "https://ci.example.test",
      VITE_T3CODE_RELAY_URL: "https://ci.example.test",
    });
  });
});

describe("resolveWorktreeDevAuthToken", () => {
  const makeLinkedWorktree = (options?: {
    envContent?: string;
    symlinkEnv?: boolean;
    commonDir?: string;
  }) => {
    const base = makeTemporaryDirectory();
    const mainCheckout = NodePath.join(base, "main");
    const commonGitDir = NodePath.join(mainCheckout, options?.commonDir ?? ".git");
    const worktreeGitDir = NodePath.join(commonGitDir, "worktrees", "wt-1");
    const worktree = NodePath.join(base, "wt-1");
    NodeFS.mkdirSync(worktreeGitDir, { recursive: true });
    NodeFS.mkdirSync(worktree, { recursive: true });
    NodeFS.writeFileSync(NodePath.join(worktree, ".git"), `gitdir: ${worktreeGitDir}\n`);
    NodeFS.writeFileSync(NodePath.join(worktreeGitDir, "commondir"), "../..\n");
    if (options?.envContent !== undefined) {
      const envPath = NodePath.join(mainCheckout, ".env");
      if (options.symlinkEnv) {
        const externalEnv = NodePath.join(base, "external.env");
        NodeFS.writeFileSync(externalEnv, options.envContent);
        NodeFS.symlinkSync(externalEnv, envPath);
      } else {
        NodeFS.writeFileSync(envPath, options.envContent);
      }
    }
    return { mainCheckout, worktree, base };
  };

  it("reads only T3CODE_DEV_AUTH_TOKEN from a linked worktree's main checkout .env", () => {
    const { worktree } = makeLinkedWorktree({
      envContent: "T3CODE_DEV_AUTH_TOKEN=dev-secret-token\nT3CODE_RELAY_URL=https://ignored\n",
    });

    expect(resolveWorktreeDevAuthToken(worktree)).toBe("dev-secret-token");
  });

  it("prefers regular local env files (including empty opt-out) and ignores worktree symlinks", () => {
    const { worktree, base } = makeLinkedWorktree({
      envContent: "T3CODE_DEV_AUTH_TOKEN=main-token\n",
    });
    const externalEnv = NodePath.join(base, "external.env");
    NodeFS.writeFileSync(externalEnv, "T3CODE_DEV_AUTH_TOKEN=from-worktree-symlink\n");
    NodeFS.symlinkSync(externalEnv, NodePath.join(worktree, ".env"));
    expect(resolveWorktreeDevAuthToken(worktree)).toBe("main-token");

    NodeFS.rmSync(NodePath.join(worktree, ".env"));
    NodeFS.writeFileSync(NodePath.join(worktree, ".env"), "T3CODE_DEV_AUTH_TOKEN=\n");
    expect(resolveWorktreeDevAuthToken(worktree)).toBe("");

    NodeFS.writeFileSync(
      NodePath.join(worktree, ".env.local"),
      "T3CODE_DEV_AUTH_TOKEN=local-override\n",
    );
    expect(resolveWorktreeDevAuthToken(worktree)).toBe("local-override");
  });

  it("ignores symlinked, blank, missing, and non-.git main-checkout .env files", () => {
    expect(
      resolveWorktreeDevAuthToken(
        makeLinkedWorktree({
          envContent: "T3CODE_DEV_AUTH_TOKEN=from-symlink\n",
          symlinkEnv: true,
        }).worktree,
      ),
    ).toBeUndefined();
    expect(
      resolveWorktreeDevAuthToken(
        makeLinkedWorktree({ envContent: "T3CODE_DEV_AUTH_TOKEN=   \n" }).worktree,
      ),
    ).toBeUndefined();
    expect(resolveWorktreeDevAuthToken(makeLinkedWorktree().worktree)).toBeUndefined();
    expect(
      resolveWorktreeDevAuthToken(
        makeLinkedWorktree({
          envContent: "T3CODE_DEV_AUTH_TOKEN=custom-dir\n",
          commonDir: "custom.git",
        }).worktree,
      ),
    ).toBeUndefined();
  });

  it("handles main checkouts and ignores submodules", () => {
    const mainCheckout = makeTemporaryDirectory();
    NodeFS.mkdirSync(NodePath.join(mainCheckout, ".git"));
    NodeFS.writeFileSync(NodePath.join(mainCheckout, ".env"), "T3CODE_DEV_AUTH_TOKEN=main-token\n");
    expect(resolveWorktreeDevAuthToken(mainCheckout)).toBe("main-token");

    const submodule = makeTemporaryDirectory();
    NodeFS.writeFileSync(NodePath.join(submodule, ".git"), "gitdir: ../.git/modules/sub\n");
    expect(resolveWorktreeDevAuthToken(submodule)).toBeUndefined();
  });
});

function makeTemporaryDirectory() {
  const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "t3code-public-config-"));
  temporaryDirectories.push(directory);
  return directory;
}
