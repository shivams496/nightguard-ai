import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execute = promisify(execFile);

export async function fetchOpenIssues(
  repository,
  { run = execute } = {}
) {
  if (
    typeof repository !== "string" ||
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository)
  ) {
    throw new Error("Invalid repository identifier");
  }

  const { stdout } = await run("gh", [
    "issue", "list",
    "--repo", repository,
    "--state", "open",
    "--limit", "100",
    "--json",
    "number,title,labels,url,updatedAt"
  ], {
    timeout: 30000,
    maxBuffer: 2 * 1024 * 1024
  });

  const issues = JSON.parse(stdout);

  if (!Array.isArray(issues)) {
    throw new Error("Invalid GitHub response");
  }

  return issues;
}
