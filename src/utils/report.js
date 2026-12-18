export function generateMorningReport({
  discovery,
  repairs = [],
  verifications = []
}) {
  return {
    project: "NightGuard AI",
    generatedAt: new Date().toISOString(),
    repository: discovery.repository,
    summary: {
      discovered: discovery.discovered,
      githubIssues: discovery.sources.github,
      sonarIssues: discovery.sources.sonarqube,
      repairAttempts: repairs.length,
      failedRepairs: repairs.filter(
        item => item.status === "repair_failed"
      ).length,
      verifiedRepairs: verifications.filter(
        item => item.verified === true
      ).length,
      automaticallyMerged: 0
    },
    baselineQualityGate: discovery.qualityGate,
    tasks: discovery.tasks,
    repairs,
    verifications,
    humanApprovalRequired: true
  };
}
