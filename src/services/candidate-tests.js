import { fingerprintCandidate } from "./fingerprint.js";
import { runCandidateTests } from "./sandbox.js";

export async function collectCandidateTestEvidence(
  receipt,
  {
    enabled = false,
    fingerprint = fingerprintCandidate,
    testCandidate = runCandidateTests
  } = {}
) {
  if (enabled !== true) {
    throw new Error("Candidate verification is disabled");
  }

  if (receipt?.status !== "awaiting_verification") {
    throw new Error("Invalid repair receipt");
  }

  const before = await fingerprint(
    receipt.workspace,
    receipt.baseCommit
  );

  const tests = await testCandidate(
    receipt.workspace,
    { enabled: true }
  );

  const after = await fingerprint(
    receipt.workspace,
    receipt.baseCommit
  );

  const unchanged =
    before.fingerprint === after.fingerprint;

  return {
    taskId: receipt.taskId,
    timestamp: new Date().toISOString(),
    candidate: before,
    tests,
    unchanged,
    passed: unchanged && tests.passed === true,
    mergeAllowed: false
  };
}
