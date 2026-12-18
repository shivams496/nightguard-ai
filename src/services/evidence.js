import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { lstat, realpath } from "node:fs/promises";
import { join, sep } from "node:path";
import {
  validateChangedFiles
} from "../agents/verification.js";

const execute = promisify(execFile);

export async function inspectCandidate(
  workspace,
  baseCommit
) {
  const root = await realpath(workspace);

  const git = async (...args) => {
    const { stdout } = await execute(
      "git", ["-C", root, ...args],
      {
        timeout: 30000,
        maxBuffer: 4 * 1024 * 1024
      }
    );

    return stdout;
  };

  const actualRoot = (
    await git("rev-parse", "--show-toplevel")
  ).trim();

  if (actualRoot !== root) {
    throw new Error("Invalid workspace root");
  }

  const head = (
    await git("rev-parse", "HEAD")
  ).trim();

  if (head !== baseCommit) {
    throw new Error("Unexpected workspace commit");
  }

  const tracked = await git(
    "diff", "--name-only", "--no-renames",
    "-z", "HEAD", "--"
  );

  const untracked = await git(
    "ls-files", "--others",
    "--exclude-standard", "-z"
  );

  const changedFiles = [...new Set(
    (tracked + untracked)
      .split("\0")
      .filter(Boolean)
  )].sort((a, b) => {
    if (a === b) {
      return 0;
    }
    return a < b ? -1 : 1;
  });

  if (!validateChangedFiles(changedFiles)) {
    return {
      accepted: false,
      changedFiles,
      reason: "Invalid or protected file changes"
    };
  }

  for (const file of changedFiles) {
    const path = join(root, file);

    try {
      const info = await lstat(path);
      const resolved = await realpath(path);

      if (
        !info.isFile() ||
        info.isSymbolicLink() ||
        resolved !== path ||
        !resolved.startsWith(root + sep)
      ) {
        throw new Error("Unsafe file");
      }
    } catch {
      return {
        accepted: false,
        changedFiles,
        reason: "Unsafe or missing candidate file"
      };
    }
  }

  return {
    accepted: true,
    baseCommit,
    changedFiles,
    inspectedAt: new Date().toISOString()
  };
}
