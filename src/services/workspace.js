import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rmdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";

const execute = promisify(execFile);

async function git(directory, args) {
  const { stdout } = await execute(
    "git", ["-C", directory, ...args],
    { timeout: 30000, maxBuffer: 4 * 1024 * 1024 }
  );

  return stdout.trim();
}

export async function createRepairWorkspace(
  repositoryPath
) {
  const root = await realpath(repositoryPath);

  const actualRoot = await git(root, [
    "rev-parse", "--show-toplevel"
  ]);

  if (root !== actualRoot) {
    throw new Error("Expected repository root");
  }

  const baseCommit = await git(root, [
    "rev-parse", "HEAD"
  ]);

  const parent = await mkdtemp(
    join(tmpdir(), "nightguard-repair-")
  );

  const workspace = join(parent, "workspace");

  try {
    await git(root, [
      "worktree", "add",
      "--detach", workspace, baseCommit
    ]);
  } catch (error) {
    await rmdir(parent).catch(() => {});
    throw error;
  }

  return {
    root,
    workspace,
    baseCommit,
    async changes() {
      return git(workspace, [
        "status", "--porcelain"
      ]);
    },
    async diff() {
      return git(workspace, [
        "diff", "HEAD", "--"
      ]);
    },
    async cleanup() {
      await git(root, [
        "worktree", "remove", workspace
      ]);
      await rmdir(parent);
    }
  };
}
