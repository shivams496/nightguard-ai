import assert, { AssertionError } from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const evidenceDirectory = new URL("../docs/evidence/", import.meta.url);
const expectedCycles = 32;
const overnightSeconds = 8 * 60 * 60;
const gitRevision = /^[a-f0-9]{40}$/;
const sha256 = /^[a-f0-9]{64}$/;
const repairTaskId = /^([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#[1-9]\d*$/;

function readArtifact(name) {
  try {
    return readFileSync(new URL(name, evidenceDirectory));
  } catch (error) {
    throw new Error(`${name}: could not read artifact (${error.code})`);
  }
}

function readJson(name, isArray = false) {
  const contents = readArtifact(name);
  let value;
  try {
    value = JSON.parse(contents.toString("utf8"));
  } catch {
    throw new Error(`${name}: invalid JSON`);
  }
  if (isArray ? !Array.isArray(value) : !value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${name}: expected a JSON ${isArray ? "array" : "object"}`);
  }
  return value;
}

export function readEvidence() {
  return {
    cycles: readJson("monitoring-cycles.json", true),
    summary: readJson("overnight-summary.json"),
    receipt: readJson("reproduced-repair-verification.json"),
    patch: readArtifact("reproduced-repair.patch")
  };
}

function utcTime(value) {
  if (typeof value !== "string") return Number.NaN;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return Number.NaN;
  const canonical = new Date(time).toISOString();
  return value === canonical || value === canonical.replace(/\.000Z$/, "Z") ? time : Number.NaN;
}

function verifyDuration(summary) {
  const start = utcTime(summary.startedAt);
  const end = utcTime(summary.completedAt);
  assert(Number.isFinite(start) && Number.isFinite(end), "Run timestamps must be valid UTC timestamps");
  const elapsedMs = end - start;
  const seconds = Math.floor(elapsedMs / 1000);
  assert(seconds >= overnightSeconds, "Run timestamps must span at least eight hours");
  assert.equal(summary.elapsedSeconds, seconds, "Recorded elapsed seconds disagree with the run timestamps");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const remainder = ((elapsedMs % 60_000) / 1000).toFixed(3);
  return `${hours}h ${minutes}m ${remainder}s (${seconds} recorded seconds)`;
}

function verifyCycles(cycles, summary) {
  assert.equal(cycles.length, expectedCycles, `Expected exactly ${expectedCycles} cycle records`);
  assert(summary.completedCycles === cycles.length && summary.failedCycles === 0 &&
    summary.interruptedCycles === 0, "Summary cycle counts disagree with the completed run");

  let previousEnd = utcTime(summary.startedAt);
  const runEnd = utcTime(summary.completedAt);
  for (const [index, cycle] of cycles.entries()) {
    const label = `Cycle ${index + 1}`;
    assert(cycle?.number === index + 1, `${label}: records must be consecutively numbered`);
    assert.equal(cycle.status, "completed", `${label}: status is not completed`);
    const start = utcTime(cycle.startedAt);
    const end = utcTime(cycle.completedAt);
    assert(start >= previousEnd && end > start && end <= runEnd,
      `${label}: invalid, overlapping, or outside the overnight window`);
    assert([cycle.discovered, cycle.selected, cycle.verified].every(count =>
      Number.isSafeInteger(count) && count >= 0) &&
      cycle.selected <= cycle.discovered && cycle.verified <= cycle.selected,
    `${label}: invalid discovery, selection, or verification counts`);
    previousEnd = end;
  }
  return `${cycles.length}/${expectedCycles} completed in order; 0 failed or interrupted`;
}

function verifyTestRun(tests, earliest, latest, label) {
  assert(tests?.engine === "bubblewrap" && tests.status === "tests_passed" &&
    tests.passed === true && Number.isSafeInteger(tests.totalTests) && tests.totalTests > 0 &&
    tests.passedTests === tests.totalTests && tests.failedTests === 0,
  `${label}: expected consistent passing sandbox test results`);
  const start = utcTime(tests.startedAt);
  const end = utcTime(tests.completedAt);
  assert(start >= earliest && end >= start && end <= latest,
    `${label}: test timestamps are outside the expected window`);
}

function verifyRepair(cycles, summary, receipt, patch) {
  const selected = cycles.filter(cycle => cycle?.selected > 0);
  assert(summary.repairAttempts === 1 && selected.length === 1 && selected[0].selected === 1,
    "Expected one repair attempt matching the recorded cycle selections");
  assert(summary.overnightVerificationStatus === "awaiting_verification" &&
    cycles.every(cycle => cycle?.verified === 0), "Overnight repair must not be marked verified");

  assert(typeof summary.taskId === "string" && repairTaskId.test(summary.taskId) &&
    summary.taskId === receipt.taskId, "Overnight and reproduced repair task IDs disagree");
  const candidate = summary.overnightCandidate;
  const reproduction = summary.independentReproduction;
  assert(candidate?.algorithm === "sha256" && typeof candidate.fingerprint === "string" &&
    sha256.test(candidate.fingerprint) && reproduction?.fingerprintMatched === true &&
    receipt.overnightFingerprintMatched === true, "Missing recorded candidate fingerprint match");
  assert(typeof candidate.baseCommit === "string" && gitRevision.test(candidate.baseCommit) &&
    candidate.baseCommit === receipt.baseCommit, "Candidate and reproduction base commits disagree");
  assert(Array.isArray(candidate.changedFiles) && candidate.changedFiles.length > 0 &&
    candidate.changedFiles.every(file => typeof file === "string" && file.length > 0),
  "Missing candidate changed files");
  assert.deepEqual(receipt.changedFiles, candidate.changedFiles, "Candidate and reproduction changed files disagree");

  assert(patch.length > 0 && patch.length === reproduction.archivedPatchBytes,
    "Archived patch byte count does not match the overnight summary");
  const patchHash = createHash("sha256").update(patch).digest("hex");
  assert(patchHash === reproduction.patchSha256 && patchHash === receipt.patchHash,
    "Archived patch SHA-256 does not match the summary and verification receipt");
  const patchHeaders = patch.toString("utf8").split("\n")
    .filter(line => line.startsWith("diff --git "));
  assert.deepEqual(patchHeaders, candidate.changedFiles.map(file => `diff --git a/${file} b/${file}`),
    "Archived patch file list does not match the candidate changed files");

  const cycle = selected[0];
  verifyTestRun(summary.overnightTests, utcTime(cycle.startedAt), utcTime(cycle.completedAt), "Overnight repair");
  const runEnd = utcTime(summary.completedAt);
  const verifiedAt = utcTime(receipt.timestamp);
  assert(verifiedAt > runEnd, "Reproduced repair must be verified after the overnight run");
  verifyTestRun(receipt.tests, runEnd, verifiedAt, "Reproduced repair");
  assert.equal(receipt.tests.totalTests, summary.overnightTests.totalTests,
    "Overnight and reproduced test totals disagree");
  return `1 attempt in cycle ${cycle.number}; ${receipt.tests.passedTests}/${receipt.tests.totalTests} tests passed in both runs; ${patch.length}-byte patch SHA-256 matched`;
}

function verifySonar(summary, receipt) {
  const reproduction = summary.independentReproduction;
  const pr = receipt.prEvidence;
  const task = typeof receipt.taskId === "string" && repairTaskId.exec(receipt.taskId);
  assert(pr && task && pr.repository === task[1] &&
    typeof pr.projectKey === "string" && /^[A-Za-z0-9_.:-]+$/.test(pr.projectKey) &&
    Number.isSafeInteger(pr.pullRequest) && pr.pullRequest > 0 &&
    pr.pullRequest === reproduction?.pullRequest, "SonarQube evidence does not identify the recorded pull request");

  const revision = receipt.candidateRevision;
  assert(typeof revision === "string" && gitRevision.test(revision) &&
    revision === reproduction.verifiedRevision && revision === pr.candidateRevision &&
    revision === pr.checkRevision, "SonarQube check revision does not match the recorded PR revision");
  assert(pr.evidenceSource === "github-sonarcloud-check" && pr.stableRevision === true &&
    Number.isSafeInteger(pr.checkId) && pr.checkId > 0,
  "Missing evidence of a stable revision from the SonarQube PR check");
  const checkedAt = utcTime(pr.completedAt);
  assert(checkedAt >= utcTime(summary.completedAt) && checkedAt <= utcTime(receipt.timestamp),
    "SonarQube check timestamp is outside the reproduction window");
  assert(pr.status === "OK" && pr.passed === true && reproduction.qualityGate === "OK",
    "SonarQube quality gate did not pass in both records");
  assert(receipt.verified === true && receipt.status === "ready_for_human_review" &&
    receipt.status === reproduction.verificationStatus &&
    ["candidateReady", "permittedChanges", "automatedTests", "matchingRevision", "qualityGate"]
      .every(check => receipt.checks?.[check] === true), "Verification receipt is not ready for human review");
  return `PR #${pr.pullRequest} at ${revision}; quality gate OK`;
}

function verifyMergePolicy(summary, receipt) {
  assert(summary.automaticMerges === 0 && summary.humanApprovalRequired === true &&
    summary.mergeAllowed === false && receipt.humanApprovalRequired === true &&
    receipt.mergeAllowed === false && receipt.prEvidence?.mergeAllowed === false,
  "Expected zero automatic merges, merging disallowed, and human approval required");
  return "0 automatic merges; merging disallowed; human approval required";
}

export function validateEvidence({ cycles, summary, receipt, patch }) {
  const checks = [
    ["Monitoring cycles", () => verifyCycles(cycles, summary)],
    ["Overnight duration", () => verifyDuration(summary)],
    ["Repair evidence", () => verifyRepair(cycles, summary, receipt, patch)],
    ["SonarQube PR verification", () => verifySonar(summary, receipt)],
    ["Merge policy", () => verifyMergePolicy(summary, receipt)]
  ].map(([name, verify]) => {
    try {
      return { name, passed: true, detail: verify() };
    } catch (error) {
      if (!(error instanceof AssertionError)) throw error;
      return { name, passed: false, detail: error.message };
    }
  });
  return { passed: checks.every(check => check.passed), checks };
}

export function formatValidation({ passed, checks }) {
  const passedCount = checks.filter(check => check.passed).length;
  return [
    "NightGuard AI — Overnight Evidence Validation",
    ...checks.map(check => `${check.passed ? "PASS" : "FAIL"}  ${check.name}: ${check.detail}`),
    `Overall: ${passed ? "PASS" : "FAIL"} (${passedCount}/${checks.length} checks passed)`
  ].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = validateEvidence(readEvidence());
    console.log(formatValidation(result));
    if (!result.passed) process.exitCode = 1;
  } catch (error) {
    console.error(`NightGuard AI — Overnight Evidence Validation\nFAIL  ${error.message}\nOverall: FAIL`);
    process.exitCode = 1;
  }
}
