import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  symlinkSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  inspectCandidate
} from "../src/services/evidence.js";

async function fixture(callback) {
  const root = mkdtempSync(
    join(tmpdir(), "nightguard-evidence-")
  );

  const git = (...args) => execFileSync(
    "git", ["-C", root, ...args],
    { stdio: "pipe" }
  ).toString().trim();

  try {
    git("init", "-b", "main");
    git("config", "user.name", "NightGuard Test");
    git("config", "user.email", "test@example.invalid");
    git("config", "commit.gpgsign", "false");

    mkdirSync(join(root, "src"));

    writeFileSync(
      join(root, "src/example.js"),
      "export const value = 1;\n"
    );

    writeFileSync(
      join(root, "package.json"),
      "{}\n"
    );

    git("add", ".");
    git("commit", "-m", "Fixture");

    await callback(
      root,
      git("rev-parse", "HEAD"),
      git
    );
  } finally {
    rmSync(root, {
      recursive: true,
      force: true
    });
  }
}

test("Evidence accepts permitted source changes", async () => {
  await fixture(async (root, revision) => {
    writeFileSync(
      join(root, "src/example.js"),
      "export const value = 2;\n"
    );

    const result = await inspectCandidate(root, revision);

    assert.equal(result.accepted, true);
    assert.deepEqual(
      result.changedFiles,
      ["src/example.js"]
    );
  });
});

test("Evidence rejects protected files", async () => {
  await fixture(async (root, revision) => {
    writeFileSync(
      join(root, "package.json"),
      '{"modified":true}\n'
    );

    const result = await inspectCandidate(root, revision);

    assert.equal(result.accepted, false);
  });
});

test("Evidence detects untracked files", async () => {
  await fixture(async (root, revision) => {
    writeFileSync(
      join(root, "src/new.js"),
      "export const added = true;\n"
    );

    const result = await inspectCandidate(root, revision);

    assert.equal(result.accepted, true);
    assert.ok(
      result.changedFiles.includes("src/new.js")
    );
  });
});

test("Evidence rejects symbolic links", async () => {
  await fixture(async (root, revision) => {
    symlinkSync(
      "../package.json",
      join(root, "src/link.js")
    );

    const result = await inspectCandidate(root, revision);

    assert.equal(result.accepted, false);
  });
});

test("Evidence rejects unexpected commits", async () => {
  await fixture(async (root, revision, git) => {
    git("commit", "--allow-empty", "-m", "Unexpected");

    await assert.rejects(
      inspectCandidate(root, revision),
      /Unexpected workspace commit/
    );
  });
});

test("Evidence rejects deleted source files", async () => {
  await fixture(async (root, revision) => {
    rmSync(join(root, "src/example.js"));

    const result = await inspectCandidate(root, revision);

    assert.equal(result.accepted, false);
  });
});

test("Evidence rejects empty candidates", async () => {
  await fixture(async (root, revision) => {
    const result = await inspectCandidate(root, revision);

    assert.equal(result.accepted, false);
  });
});
