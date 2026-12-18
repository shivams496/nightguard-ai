import test from "node:test";
import assert from "node:assert/strict";

import {
  verifyRepair,
  validateChangedFiles
} from "../src/agents/verification.js";

const receipt = {
  taskId: "demo/repo#1",
  status: "awaiting_verification"
};

const revision = "a".repeat(40);

const evidence = {
  changedFiles: ["src/example.js"],
  testsPassed: true,
  candidateRevision: revision,
  analysisRevision: revision,
  qualityGate: {
    status: "OK",
    passed: true
  }
};

test("Verification accepts complete matching evidence", () => {
  const result = verifyRepair(receipt, evidence);

  assert.equal(result.verified, true);
  assert.equal(result.status, "ready_for_human_review");
  assert.equal(result.mergeAllowed, false);
});

test("Verification rejects failed tests", () => {
  const result = verifyRepair(receipt, {
    ...evidence,
    testsPassed: false
  });

  assert.equal(result.verified, false);
  assert.ok(result.failedChecks.includes("automatedTests"));
});

test("Verification rejects stale SonarQube analysis", () => {
  const result = verifyRepair(receipt, {
    ...evidence,
    analysisRevision: "b".repeat(40)
  });

  assert.equal(result.verified, false);
  assert.ok(result.failedChecks.includes("matchingRevision"));
});

test("Verification rejects failed quality gates", () => {
  const result = verifyRepair(receipt, {
    ...evidence,
    qualityGate: {
      status: "ERROR",
      passed: false
    }
  });

  assert.equal(result.verified, false);
});

test("Verification rejects protected file changes", () => {
  for (const file of [
    ".env",
    "package.json",
    "package-lock.json",
    ".github/workflows/build.yml",
    "tests/example.test.js",
    "src/../package.json",
    "src/.hidden.js"
  ]) {
    assert.equal(validateChangedFiles([file]), false);
  }
});

test("Verification rejects empty changes", () => {
  assert.equal(validateChangedFiles([]), false);
});

test("Verification rejects failed repair receipts", () => {
  const result = verifyRepair({
    ...receipt,
    status: "repair_failed"
  }, evidence);

  assert.equal(result.verified, false);
});

test("Verification rejects missing evidence", () => {
  const result = verifyRepair(receipt);

  assert.equal(result.verified, false);
  assert.equal(result.mergeAllowed, false);
});
