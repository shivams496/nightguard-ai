import {
  executeOmegaAgent
} from "../services/omega.js";

export async function runAgentTeam(
  evidence,
  {
    liveEnabled = false,
    executeAgent = executeOmegaAgent
  } = {}
) {
  if (liveEnabled !== true) {
    throw new Error("Live agent team is disabled");
  }

  const startedAt = new Date().toISOString();

  const scout = await executeAgent(
    "scout",
    evidence,
    { liveEnabled }
  );

  const repair = await executeAgent(
    "repair",
    {
      evidence,
      scoutAssessment: scout.assessment,
      repairExecution: "not_started",
      instruction: "Recommend a repair plan only."
    },
    { liveEnabled }
  );

  const verification = await executeAgent(
    "verification",
    {
      evidence,
      scoutAssessment: scout.assessment,
      repairAssessment: repair.assessment,
      repairExecution: "not_started",
      candidateVerified: false
    },
    { liveEnabled }
  );

  return {
    project: "NightGuard AI",
    startedAt,
    completedAt: new Date().toISOString(),
    status: "assessment_completed",
    agents: [scout, repair, verification],
    repairExecuted: false,
    verified: false,
    mergeAllowed: false,
    humanApprovalRequired: true
  };
}
