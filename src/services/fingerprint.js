import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { inspectCandidate } from "./evidence.js";

const execute = promisify(execFile);

export async function fingerprintCandidate(
  workspace,
  baseCommit
) {
  const inspection = await inspectCandidate(
    workspace, baseCommit
  );

  if (!inspection.accepted) {
    throw new Error("Candidate inspection failed");
  }

  const hash = createHash("sha256");

  hash.update(JSON.stringify({
    baseCommit,
    changedFiles: inspection.changedFiles
  }));

  for (const file of inspection.changedFiles) {
    const content = await readFile(
      join(workspace, file)
    );

    hash.update(JSON.stringify({
      file,
      size: content.length
    }));

    hash.update(content);
  }

  const { stdout } = await execute(
    "git",
    ["-C", workspace, "diff", "--binary", "HEAD", "--"],
    {
      timeout: 30000,
      maxBuffer: 8 * 1024 * 1024,
      encoding: "buffer"
    }
  );

  hash.update(stdout);

  return {
    algorithm: "sha256",
    fingerprint: hash.digest("hex"),
    baseCommit,
    changedFiles: inspection.changedFiles
  };
}
