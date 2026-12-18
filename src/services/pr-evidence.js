import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { sonarRequest } from "./sonar.js";

const execute = promisify(execFile);

async function github(args) {
  const { stdout } = await execute(
    "/usr/bin/gh", args,
    { timeout: 30000, maxBuffer: 2097152 }
  );

  return JSON.parse(stdout);
}

export async function fetchPullRequestEvidence(
  repository,
  projectKey,
  pullRequest,
  candidateRevision,
  { request = sonarRequest, gh = github } = {}
) {
  if (
    !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repository) ||
    !/^[A-Za-z0-9_.:-]+$/.test(projectKey) ||
    !Number.isSafeInteger(pullRequest) ||
    pullRequest < 1 ||
    !/^[a-f0-9]{40}$/.test(candidateRevision)
  ) {
    throw new Error("Invalid pull request evidence input");
  }

  const readPR = () => gh([
    "api", `repos/${repository}/pulls/${pullRequest}`
  ]);

  const before = await readPR();

  const checks = await gh([
    "api",
    `repos/${repository}/commits/${candidateRevision}/check-runs`
  ]);

  const expectedUrl =
    "https://sonarcloud.io/dashboard?id=" +
    encodeURIComponent(projectKey) +
    "&pullRequest=" + pullRequest;

  const matching = (checks.check_runs ?? []).filter(
    check =>
      check.app?.slug === "sonarqubecloud" &&
      check.name === "SonarCloud Code Analysis" &&
      check.head_sha === candidateRevision &&
      check.details_url === expectedUrl
  );

  const check = matching[0];

  const gate = await request(
    "/api/qualitygates/project_status",
    {
      projectKey,
      pullRequest: String(pullRequest)
    }
  );

  const after = await readPR();

  const stableRevision =
    before.head?.sha === candidateRevision &&
    after.head?.sha === candidateRevision &&
    before.base?.sha === after.base?.sha &&
    before.state === "open" &&
    after.state === "open" &&
    before.head?.repo?.full_name === repository &&
    after.head?.repo?.full_name === repository;

  const passed =
    stableRevision &&
    matching.length === 1 &&
    check?.status === "completed" &&
    check?.conclusion === "success" &&
    gate.projectStatus?.status === "OK";

  return {
    repository,
    projectKey,
    pullRequest,
    candidateRevision,
    checkRevision: check?.head_sha ?? null,
    checkId: check?.id ?? null,
    completedAt: check?.completed_at ?? null,
    evidenceSource: "github-sonarcloud-check",
    stableRevision,
    status: passed ? "OK" : "UNVERIFIED",
    passed,
    mergeAllowed: false
  };
}
