// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- Local post-build step: a plain script with no Effect runtime.
// Points ~/Applications/T3-Code-latest.AppImage at the newest AppImage in release/ and
// installs a "T3 Code (latest build)" launcher, so every local Linux build is one click away.
import * as NodeFS from "node:fs";
import * as NodeFSP from "node:fs/promises";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";
import * as NodeURL from "node:url";

import { BRAND_ASSET_PATHS } from "./lib/brand-assets.ts";

const repoRoot = NodePath.resolve(NodePath.dirname(NodeURL.fileURLToPath(import.meta.url)), "..");
const releaseDir = NodePath.resolve(repoRoot, process.env.T3CODE_DESKTOP_OUTPUT_DIR ?? "release");
const home = NodeOS.homedir();
const symlinkPath = NodePath.join(home, "Applications", "T3-Code-latest.AppImage");
const iconPath = NodePath.join(home, ".local/share/icons/t3code-latest.png");
const desktopPath = NodePath.join(home, ".local/share/applications/t3code-latest.desktop");

const candidates = (await NodeFSP.readdir(releaseDir))
  .filter((name) => name.endsWith(".AppImage"))
  .map((name) => NodePath.join(releaseDir, name));
const newest = candidates
  .map((file) => ({ file, mtimeMs: NodeFS.statSync(file).mtimeMs }))
  .sort((a, b) => b.mtimeMs - a.mtimeMs)[0];
if (!newest) throw new Error(`No .AppImage found in ${releaseDir}`);

await NodeFSP.mkdir(NodePath.dirname(symlinkPath), { recursive: true });
await NodeFSP.rm(symlinkPath, { force: true });
await NodeFSP.symlink(newest.file, symlinkPath);

await NodeFSP.mkdir(NodePath.dirname(iconPath), { recursive: true });
await NodeFSP.copyFile(NodePath.join(repoRoot, BRAND_ASSET_PATHS.productionLinuxIconPng), iconPath);

await NodeFSP.mkdir(NodePath.dirname(desktopPath), { recursive: true });
await NodeFSP.writeFile(
  desktopPath,
  `[Desktop Entry]
Type=Application
Name=T3 Code (latest build)
Comment=Newest local T3 Code AppImage build
Exec=${symlinkPath} %U
Icon=${iconPath}
Terminal=false
Categories=Development;
StartupWMClass=com.t3tools.T3Code
`,
);

console.log(`[latest-build] ${symlinkPath} -> ${newest.file}`);
console.log(`[latest-build] launcher: ${desktopPath}`);
