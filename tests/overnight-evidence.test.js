import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  formatValidation,
  readEvidence,
  validateEvidence
} from "../scripts/validate-overnight-evidence.js";

const cli = fileURLToPath(new URL("../scripts/validate-overnight-evidence.js", import.meta.url));

function runChecker(path = cli) {
  return spawnSync(process.execPath, [path], { cwd: tmpdir(), encoding: "utf8" });
}

test("The four public artifacts pass all five evidence checks", () => {
  const result = validateEvidence(readEvidence());
  assert.equal(result.passed, true);
  assert.deepEqual(result.checks.map(check => check.name), [
    "Monitoring cycles", "Overnight duration", "Repair evidence", "SonarQube PR verification", "Merge policy"
  ]);
  assert.ok(result.checks.every(check => check.passed));
  const output = formatValidation(result);
  assert.match(output, /32\/32 completed/);
  assert.match(output, /8h 0m 0\.103s \(28800 recorded seconds\)/);
  assert.match(output, /1 attempt in cycle 1; 7\/7 tests passed in both runs; 268-byte patch SHA-256 matched/);
  assert.match(output, /PR #4 at c7536152ee7210b6e4b3d8ba1c09fb76951b2ff1; quality gate OK/);
  assert.match(output, /0 automatic merges; merging disallowed; human approval required/);
});

test("CLI finds public evidence from another working directory and exits zero", () => {
  const result = runChecker();
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Overall: PASS \(5\/5 checks passed\)/);
  assert.equal(result.stderr, "");
});

const cycleCheck = "Monitoring cycles";
const durationCheck = "Overnight duration";
const repairCheck = "Repair evidence";
const sonarCheck = "SonarQube PR verification";
const mergeCheck = "Merge policy";

const cases = [
  ["a missing cycle", cycleCheck, /exactly 32/, ({ cycles }) => cycles.pop()],
  ["a duplicate cycle number", cycleCheck, /consecutively numbered/, ({ cycles }) => { cycles[1].number = 1; }],
  ["an incomplete cycle", cycleCheck, /not completed/, ({ cycles }) => { cycles[4].status = "failed"; }],
  ["an inconsistent summary count", cycleCheck, /Summary cycle counts/, ({ summary }) => { summary.completedCycles = 31; }],
  ["an overlapping cycle", cycleCheck, /overlapping/, ({ cycles }) => { cycles[1].startedAt = cycles[0].startedAt; }],
  ["a cycle outside the run", cycleCheck, /outside the overnight window/, ({ cycles }) => {
    cycles[31].completedAt = "2026-12-19T06:00:00.000Z";
  }],
  ["a selected count above discoveries", cycleCheck, /invalid discovery/, ({ cycles }) => { cycles[0].discovered = 0; }],
  ["a shortened run with matching elapsed seconds", durationCheck, /at least eight hours/, ({ summary }) => {
    summary.completedAt = "2026-12-19T05:03:10.535Z";
    summary.elapsedSeconds = 28799;
  }],
  ["an incorrect elapsed-seconds claim", durationCheck, /disagree with the run timestamps/, ({ summary }) => {
    summary.elapsedSeconds = 28801;
  }],
  ["an impossible calendar date", durationCheck, /valid UTC timestamps/, ({ summary }) => {
    summary.completedAt = "2027-02-30T05:03:11.535Z";
  }],
  ["a mismatched repair count", repairCheck, /repair attempt/, ({ summary }) => { summary.repairAttempts = 2; }],
  ["a repair verified overnight", repairCheck, /must not be marked verified/, ({ cycles }) => { cycles[0].verified = 1; }],
  ["a mismatched repair task", repairCheck, /task IDs disagree/, ({ receipt }) => { receipt.taskId += "0"; }],
  ["missing fingerprint corroboration", repairCheck, /fingerprint match/, ({ receipt }) => {
    delete receipt.overnightFingerprintMatched;
  }],
  ["a truncated patch", repairCheck, /patch byte count/, evidence => { evidence.patch = evidence.patch.subarray(1); }],
  ["a same-length altered patch", repairCheck, /patch SHA-256/, ({ patch }) => { patch[0] ^= 1; }],
  ["matching file claims that disagree with the patch", repairCheck, /Archived patch file list/, ({ summary, receipt }) => {
    summary.overnightCandidate.changedFiles = ["src/another-file.js"];
    receipt.changedFiles = ["src/another-file.js"];
  }],
  ["overnight tests outside the repair cycle", repairCheck, /Outside the expected window/i, ({ summary }) => {
    summary.overnightTests.startedAt = "2026-12-18T21:03:00.000Z";
  }],
  ["a failing reproduced test run", repairCheck, /passing sandbox test results/, ({ receipt }) => {
    receipt.tests.passedTests--;
    receipt.tests.failedTests++;
  }],
  ["a stale SonarQube revision despite a passing gate", sonarCheck, /check revision does not match/, ({ receipt }) => {
    receipt.prEvidence.checkRevision = "a".repeat(40);
  }],
  ["a mismatched pull request number", sonarCheck, /recorded pull request/, ({ receipt }) => { receipt.prEvidence.pullRequest++; }],
  ["a malformed SonarQube project key", sonarCheck, /recorded pull request/, ({ receipt }) => {
    receipt.prEvidence.projectKey = "not a project key";
  }],
  ["an unstable PR revision despite matching hashes", sonarCheck, /stable revision/, ({ receipt }) => {
    receipt.prEvidence.stableRevision = false;
  }],
  ["a failed SonarQube gate at the right revision", sonarCheck, /quality gate did not pass/, ({ receipt }) => {
    receipt.prEvidence.status = "ERROR";
  }],
  ["a nonzero automatic merge count", mergeCheck, /zero automatic merges/, ({ summary }) => { summary.automaticMerges = 1; }],
  ["merge permission in the PR evidence", mergeCheck, /merging disallowed/, ({ receipt }) => { receipt.prEvidence.mergeAllowed = true; }],
  ["a missing human approval requirement", mergeCheck, /human approval required/, ({ receipt }) => { delete receipt.humanApprovalRequired; }]
];

for (const [description, name, message, change] of cases) {
  test(`Evidence validation rejects ${description}`, () => {
    const evidence = readEvidence();
    change(evidence);
    const result = validateEvidence(evidence);
    assert.equal(result.passed, false);
    const check = result.checks.find(check => check.name === name);
    assert.equal(check.passed, false);
    assert.match(check.detail, message);
    assert.match(formatValidation(result), /Overall: FAIL/);
  });
}

test("CLI exits nonzero for inconsistent and malformed evidence without changing the public artifacts", t => {
  const root = mkdtempSync(join(tmpdir(), "nightguard-overnight-evidence-"));
  t.after(() => rmSync(root, { recursive: true }));
  const directory = join(root, "docs", "evidence");
  mkdirSync(directory, { recursive: true });
  mkdirSync(join(root, "scripts"));
  const testCli = join(root, "scripts", "validate-overnight-evidence.mjs");
  copyFileSync(cli, testCli);

  const { cycles, summary, receipt, patch } = readEvidence();
  receipt.prEvidence.checkRevision = "b".repeat(40);
  writeFileSync(join(directory, "monitoring-cycles.json"), JSON.stringify(cycles));
  writeFileSync(join(directory, "overnight-summary.json"), JSON.stringify(summary));
  writeFileSync(join(directory, "reproduced-repair-verification.json"), JSON.stringify(receipt));
  writeFileSync(join(directory, "reproduced-repair.patch"), patch);

  const inconsistent = runChecker(testCli);
  assert.equal(inconsistent.status, 1);
  assert.match(inconsistent.stdout, /FAIL  SonarQube PR verification: .*revision does not match/);
  assert.match(inconsistent.stdout, /Overall: FAIL \(4\/5 checks passed\)/);
  assert.equal(inconsistent.stderr, "");

  writeFileSync(join(directory, "overnight-summary.json"), "{");
  const malformed = runChecker(testCli);
  assert.equal(malformed.status, 1);
  assert.match(malformed.stderr, /FAIL  overnight-summary\.json: invalid JSON/);
  assert.match(malformed.stderr, /Overall: FAIL/);
  assert.doesNotMatch(malformed.stderr, /SyntaxError/);
});
