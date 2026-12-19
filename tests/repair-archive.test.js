import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  writeFile,
  readFile,
  rm
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { archiveRepair } from "../src/services/repair-archive.js";
import { fingerprintCandidate } from "../src/services/fingerprint.js";

test("Archive rejects failed evidence", async () => {
  await assert.rejects(
    archiveRepair(
      { status: "awaiting_verification" },
      { passed: false }
    ),
    /Invalid repair evidence/
  );
});

test("Archive rejects failed repair receipts", async () => {
  await assert.rejects(
    archiveRepair(
      { status: "repair_failed" },
      { passed: true }
    ),
    /Invalid repair evidence/
  );
});

test("Archive rejects changed candidates", async () => {
  await assert.rejects(
    archiveRepair(
      { status: "awaiting_verification" },
      { passed: true, unchanged: false }
    ),
    /Invalid repair evidence/
  );
});

test("Archive preserves a recoverable patch", async () => {
  const root = await mkdtemp(
    join(tmpdir(), "nightguard-archive-test-")
  );

  const previous = process.cwd();

  try {
    process.chdir(root);

    const workspace = join(root, "repository");

    await mkdir(join(workspace, "src"), {
      recursive: true
    });

    const git = (...args) => execFileSync(
      "/usr/bin/git",
      ["-C", workspace, ...args],
      { encoding: "utf8" }
    ).trim();

    git("init", "-q");
    git("config", "user.name", "NightGuard Test");
    git("config", "user.email", "test@example.invalid");
    git("config", "commit.gpgsign", "false");

    const file = join(workspace, "src", "example.js");

    await writeFile(file, "export const value = 1;\n");

    git("add", ".");
    git("commit", "-qm", "Baseline");

    const baseCommit = git("rev-parse", "HEAD");

    await writeFile(file, "export const value = 2;\n");

    const candidate = await fingerprintCandidate(
      workspace, baseCommit
    );

    const receipt = {
      status: "awaiting_verification",
      repository: "example/demo",
      taskId: "example/demo#1",
      workspace,
      baseCommit
    };

    const evidence = {
      taskId: receipt.taskId,
      candidate,
      unchanged: true,
      passed: true,
      tests: { passed: true }
    };

    const result = await archiveRepair(receipt, evidence);

    assert.equal(result.archived, true);
    assert.ok(result.patchBytes > 0);

    const directory = join(
      root, "runs", "repair-archives", result.archiveId
    );

    const patchPath = join(directory, "repair.patch");
    const patch = await readFile(patchPath);

    const metadata = JSON.parse(
      await readFile(join(directory, "evidence.json"), "utf8")
    );

    assert.equal(
      createHash("sha256").update(patch).digest("hex"),
      metadata.patchHash
    );

    assert.equal(metadata.mergeAllowed, false);
    assert.equal(metadata.humanApprovalRequired, true);

    git("restore", "src/example.js");
    git("apply", "--check", patchPath);
    git("apply", patchPath);

    const restored = await fingerprintCandidate(
      workspace, baseCommit
    );

    assert.equal(
      restored.fingerprint,
      candidate.fingerprint
    );

    console.log("ARCHIVE RECOVERY VERIFIED");
  } finally {
    process.chdir(previous);
    await rm(root, { recursive: true, force: true });
  }
});
