export function validateChangedFiles(files) {
  if (!Array.isArray(files) || files.length === 0) {
    return false;
  }

  return files.every(file =>
    typeof file === "string" &&
    /^src\/[A-Za-z0-9_./-]+\.(js|mjs|cjs)$/.test(file) &&
    !file.split("/").some(part =>
      part === ".." ||
      part === "." ||
      part.startsWith(".")
    )
  );
}

export function verifyRepair(
  receipt,
  {
    changedFiles = [],
    testsPassed = false,
    candidateRevision,
    analysisRevision,
    qualityGate,
    prEvidence
  } = {}
) {
  const prVerified =
    prEvidence?.evidenceSource === "github-sonarcloud-check" &&
    prEvidence?.repository === receipt?.repository &&
    prEvidence?.candidateRevision === candidateRevision &&
    prEvidence?.checkRevision === candidateRevision &&
    prEvidence?.stableRevision === true &&
    prEvidence?.passed === true &&
    prEvidence?.status === "OK" &&
    prEvidence?.mergeAllowed === false;

  const checks = {
    candidateReady:
      receipt?.status === "awaiting_verification",

    permittedChanges:
      validateChangedFiles(changedFiles),

    automatedTests:
      testsPassed === true,

    matchingRevision:
      typeof candidateRevision === "string" &&
      /^[a-f0-9]{40}$/.test(candidateRevision) &&
      (prEvidence ? prVerified : candidateRevision === analysisRevision),

    qualityGate:
      prEvidence
        ? prVerified
        : qualityGate?.status === "OK" &&
          qualityGate?.passed === true
  };

  const verified = Object.values(checks).every(Boolean);

  return {
    agent: "verification",
    taskId: receipt?.taskId ?? null,
    timestamp: new Date().toISOString(),
    candidateRevision: candidateRevision ?? null,
    evidenceSource: prEvidence
      ? "github-sonarcloud-check"
      : "sonarqube-analysis",
    checks,
    verified,
    status: verified
      ? "ready_for_human_review"
      : "verification_failed",
    mergeAllowed: false,
    failedChecks: Object.keys(checks).filter(
      key => !checks[key]
    )
  };
}
