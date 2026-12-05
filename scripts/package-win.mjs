import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  statSync,
  utimesSync,
} from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { cargoMissingMessage, ensureCargoOnPath } from "./cargo-path.mjs";

const root = fileURLToPath(new URL("..", import.meta.url));

if (!ensureCargoOnPath()) {
  console.error(cargoMissingMessage);
  process.exit(1);
}

// tauri-build compiles icons into a Windows resource file but does not emit
// rerun-if-changed for them. Replacing an icon without touching Rust code would
// leave the previous icon embedded, so bump the build script to force a rerun.
const buildScript = join(root, "src-tauri", "build.rs");
if (existsSync(buildScript)) {
  const now = new Date();
  utimesSync(buildScript, now, now);
}

const result = spawnSync(
  process.execPath,
  [
    "x",
    "--package",
    "@tauri-apps/cli",
    "tauri",
    "build",
    "--bundles",
    "nsis",
  ],
  {
    cwd: root,
    stdio: "inherit",
  },
);

if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

// Copy the finished installer into dist/ for easy access. This must run after
// Tauri finishes: dist/ is also the frontend input, and packaging it earlier
// would embed the installer into the app.
const bundleDir = join(
  root,
  "src-tauri",
  "target",
  "release",
  "bundle",
  "nsis",
);
const installers = readdirSync(bundleDir)
  .filter((name) => name.endsWith("-setup.exe"))
  .map((name) => ({
    name,
    path: join(bundleDir, name),
    mtime: statSync(join(bundleDir, name)).mtimeMs,
  }))
  .sort((a, b) => b.mtime - a.mtime);

if (installers.length === 0) {
  console.error(`No installer found in ${bundleDir}`);
  process.exit(1);
}

const outDir = join(root, "dist");
mkdirSync(outDir, { recursive: true });
const installer = installers[0];
copyFileSync(installer.path, join(outDir, installer.name));
console.log(`Installer copied to dist/${installer.name}`);
