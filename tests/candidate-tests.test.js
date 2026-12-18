import test from "node:test";
import assert from "node:assert/strict";

import {
  collectCandidateTestEvidence
} from "../src/services/candidate-tests.js";

const receipt = {
  taskId: "DEMO-001",
  workspace: "/tmp/demo",
  baseCommit: "a".repeat(40),
  status: "awaiting_verification"
};

test("Candidate evidence requires explicit permission", async () => {
  await assert.rejects(
    collectCandidateTestEvidence(receipt),
    /disabled/
  );
});

test("Candidate evidence rejects failed repairs", async () => {
  await assert.rejects(
    collectCandidateTestEvidence(
      { ...receipt, status: "repair_failed" },
      { enabled: true }
    ),
    /Invalid/
  );
});

test("Unchanged candidate preserves passing test evidence", async () => {
  const result = await collectCandidateTestEvidence(
    receipt,
    {
      enabled: true,
      fingerprint: async () => ({
        fingerprint: "same"
      }),
      testCandidate: async () => ({
        passed: true
      })
    }
  );

  assert.equal(result.passed, true);
  assert.equal(result.unchanged, true);
  assert.equal(result.mergeAllowed, false);
});

test("Modified candidate invalidates test evidence", async () => {
  let calls = 0;

  const result = await collectCandidateTestEvidence(
    receipt,
    {
      enabled: true,
      fingerprint: async () => ({
        fingerprint: String(++calls)
      }),
      testCandidate: async () => ({
        passed: true
      })
    }
  );

  assert.equal(result.passed, false);
  assert.equal(result.unchanged, false);
});

test("Failed sandbox tests block candidate", async () => {
  const result = await collectCandidateTestEvidence(
    receipt,
    {
      enabled: true,
      fingerprint: async () => ({
        fingerprint: "same"
      }),
      testCandidate: async () => ({
        passed: false
      })
    }
  );

  assert.equal(result.passed, false);
});
