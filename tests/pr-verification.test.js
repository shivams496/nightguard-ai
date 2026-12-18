import test from "node:test";
import assert from "node:assert/strict";
import { verifyRepair } from "../src/agents/verification.js";

const revision = "a".repeat(40);

const receipt = {
  taskId: "owner/demo#1",
  repository: "owner/demo",
  status: "awaiting_verification"
};

const evidence = {
  repository: "owner/demo",
  evidenceSource: "github-sonarcloud-check",
  candidateRevision: revision,
  checkRevision: revision,
  stableRevision: true,
  status: "OK",
  passed: true,
  mergeAllowed: false
};

function verify(overrides = {}, options = {}) {
  return verifyRepair(receipt, {
    changedFiles: ["src/calculator.js"],
    testsPassed: true,
    candidateRevision: revision,
    prEvidence: { ...evidence, ...overrides },
    ...options
  });
}

test("Verification accepts matching PR evidence", () => {
  const result = verify();
  assert.equal(result.verified, true);
  assert.equal(result.status, "ready_for_human_review");
  assert.equal(result.mergeAllowed, false);
});

const invalid = [
  ["stale check", { checkRevision: "b".repeat(40) }],
  ["failed gate", { status: "ERROR", passed: false }],
  ["unstable revision", { stableRevision: false }],
  ["wrong repository", { repository: "other/demo" }],
  ["wrong source", { evidenceSource: "unknown" }],
  ["merge authorization", { mergeAllowed: true }]
];

for (const [name, overrides] of invalid) {
  test(`Verification rejects PR ${name}`, () => {
    assert.equal(verify(overrides).verified, false);
  });
}

test("PR evidence cannot override failed tests", () => {
  assert.equal(
    verify({}, { testsPassed: false }).verified,
    false
  );
});

test("PR evidence cannot authorize protected changes", () => {
  assert.equal(
    verify({}, { changedFiles: ["package.json"] }).verified,
    false
  );
});
