import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  existsSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  createRepairWorkspace
} from "../src/services/workspace.js";

test("Repair workspace isolates changes from main repository", async () => {
  const root = mkdtempSync(
    join(tmpdir(), "nightguard-test-repo-")
  );

  const git = (...args) => execFileSync(
    "git", ["-C", root, ...args],
    { stdio: "pipe" }
  );

  let isolated;

  try {
    git("init", "-b", "main");
    git("config", "user.name", "NightGuard Test");
    git("config", "user.email", "test@example.invalid");
    git("config", "commit.gpgsign", "false");

    writeFileSync(
      join(root, "example.js"),
      "export const value = 1;\n"
    );

    git("add", "example.js");
    git("commit", "-m", "Test fixture");

    isolated = await createRepairWorkspace(root);

    writeFileSync(
      join(isolated.workspace, "example.js"),
      "export const value = 2;\n"
    );

    assert.equal(
      readFileSync(join(root, "example.js"), "utf8"),
      "export const value = 1;\n"
    );

    assert.match(
      await isolated.changes(),
      /example\.js/
    );

    assert.match(
      await isolated.diff(),
      /value = 2/
    );

    writeFileSync(
      join(isolated.workspace, "example.js"),
      "export const value = 1;\n"
    );

    await isolated.cleanup();

    assert.equal(
      existsSync(isolated.workspace), false
    );

    console.log("WORKSPACE ISOLATION VERIFIED");
  } finally {
    if (isolated && existsSync(isolated.workspace)) {
      await isolated.cleanup().catch(() => {});
    }

    rmSync(root, { recursive: true, force: true });
  }
});
