import { existsSync } from "node:fs";
import { join } from "node:path";

// Tauri shells out to `cargo`. A terminal opened before Rust was installed
// still has the old PATH, so any script that starts Tauri must add rustup's
// default bin directory first.
const pathKey =
  Object.keys(process.env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
const separator = process.platform === "win32" ? ";" : ":";
const cargoName = process.platform === "win32" ? "cargo.exe" : "cargo";

/**
 * Adds `~/.cargo/bin` to this process's PATH when cargo is not already there.
 * Returns false when rustup's bin directory cannot be found either.
 */
export function ensureCargoOnPath() {
  const entries = (process.env[pathKey] ?? "").split(separator).filter(Boolean);
  if (entries.some((entry) => existsSync(join(entry, cargoName)))) {
    return true;
  }

  const cargoBin = join(
    process.env.USERPROFILE ?? process.env.HOME ?? "",
    ".cargo",
    "bin",
  );
  if (!existsSync(join(cargoBin, cargoName))) {
    return false;
  }

  process.env[pathKey] = [cargoBin, ...entries].join(separator);
  return true;
}

export const cargoMissingMessage =
  "cargo not found. Install Rust from https://rustup.rs or add its bin directory to PATH.";
