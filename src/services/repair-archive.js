import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash, randomUUID } from "node:crypto";
import {
  mkdir,
  writeFile,
  rename
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { fingerprintCandidate } from "./fingerprint.js";

const execute = promisify(execFile);

export async function archiveRepair(receipt, evidence) {
  if (
    receipt.status !== "awaiting_verification" ||
    evidence.passed !== true ||
    evidence.unchanged !== true ||
    evidence.taskId !== receipt.taskId ||
    evidence.candidate.baseCommit !== receipt.baseCommit
  ) {
    throw new Error("Invalid repair evidence");
  }

  const { stdout: patch } = await execute(
    "/usr/bin/git",
    [
      "-C", receipt.workspace,
      "diff", "--binary", "HEAD", "--"
    ],
    {
      encoding: "buffer",
      timeout: 30000,
      maxBuffer: 8 * 1024 * 1024,
      env: {
        PATH: "/usr/bin:/bin",
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_CONFIG_GLOBAL: "/dev/null"
      }
    }
  );

  if (!patch.length) {
    throw new Error("Empty repair patch");
  }

  const current = await fingerprintCandidate(
    receipt.workspace,
    receipt.baseCommit
  );

  if (
    current.fingerprint !== evidence.candidate.fingerprint
  ) {
    throw new Error("Candidate changed after testing");
  }

  const root = resolve("runs", "repair-archives");

  await mkdir(root, {
    recursive: true,
    mode: 0o700
  });

  const id = randomUUID();
  const temporary = join(root, "." + id);
  const directory = join(root, id);

  await mkdir(temporary, { mode: 0o700 });

  const patchHash = createHash("sha256")
    .update(patch)
    .digest("hex");

  const metadata = {
    archivedAt: new Date().toISOString(),
    taskId: receipt.taskId,
    repository: receipt.repository,
    baseCommit: receipt.baseCommit,
    candidate: evidence.candidate,
    tests: evidence.tests,
    patchHash,
    patchBytes: patch.length,
    humanApprovalRequired: true,
    mergeAllowed: false
  };

  await writeFile(
    join(temporary, "repair.patch"),
    patch,
    { mode: 0o600, flag: "wx" }
  );

  await writeFile(
    join(temporary, "evidence.json"),
    JSON.stringify(metadata, null, 2),
    { mode: 0o600, flag: "wx" }
  );

  await rename(temporary, directory);

  return {
    archiveId: id,
    patchHash,
    patchBytes: patch.length,
    archived: true
  };
}
