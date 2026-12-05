// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ensureCargoOnPath } from "./cargo-path.mjs";

const cargoName = process.platform === "win32" ? "cargo.exe" : "cargo";
const pathSeparator = process.platform === "win32" ? ";" : ":";

let sandbox;

function makeCargoDir(...parts) {
  const dir = join(sandbox, ...parts);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, cargoName), "");
  return dir;
}

beforeEach(() => {
  sandbox = mkdtempSync(join(tmpdir(), "cargo-path-"));
});

afterEach(() => {
  rmSync(sandbox, { recursive: true, force: true });
});

describe("ensureCargoOnPath", () => {
  it("keeps PATH unchanged when cargo is already on it", () => {
    const bin = makeCargoDir("on-path");
    const env = { PATH: bin };

    expect(ensureCargoOnPath(env)).toBe(true);
    expect(env.PATH).toBe(bin);
  });

  it("prepends ~/.cargo/bin when cargo is missing from PATH", () => {
    const home = join(sandbox, "home");
    const bin = makeCargoDir("home", ".cargo", "bin");
    const env = { PATH: join(sandbox, "empty"), USERPROFILE: home };

    expect(ensureCargoOnPath(env)).toBe(true);
    expect(env.PATH.split(pathSeparator)[0]).toBe(bin);
  });

  it("prefers CARGO_HOME over the user profile", () => {
    const cargoHome = join(sandbox, "cargo-home");
    const bin = makeCargoDir("cargo-home", "bin");
    const env = {
      PATH: "",
      CARGO_HOME: cargoHome,
      USERPROFILE: join(sandbox, "home"),
    };

    expect(ensureCargoOnPath(env)).toBe(true);
    expect(env.PATH.split(pathSeparator)[0]).toBe(bin);
  });

  it("falls back to HOME when USERPROFILE is empty", () => {
    const home = join(sandbox, "home");
    const bin = makeCargoDir("home", ".cargo", "bin");
    const env = { PATH: "", USERPROFILE: "", HOME: home };

    expect(ensureCargoOnPath(env)).toBe(true);
    expect(env.PATH.split(pathSeparator)[0]).toBe(bin);
  });

  it("does not invent a relative path when no home directory is set", () => {
    const env = { PATH: "", USERPROFILE: "", HOME: "" };

    expect(ensureCargoOnPath(env)).toBe(false);
    expect(env.PATH).toBe("");
  });

  it("returns false when cargo is nowhere to be found", () => {
    const env = {
      PATH: join(sandbox, "empty"),
      USERPROFILE: join(sandbox, "home"),
    };

    expect(ensureCargoOnPath(env)).toBe(false);
    expect(env.PATH).toBe(join(sandbox, "empty"));
  });
});
