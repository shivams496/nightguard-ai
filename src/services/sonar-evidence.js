import { sonarRequest } from "./sonar.js";

export async function fetchRevisionEvidence(
  projectKey,
  candidateRevision,
  { request = sonarRequest } = {}
) {
  if (!/^[a-f0-9]{40}$/.test(candidateRevision)) {
    throw new Error("Invalid candidate revision");
  }

  const response = await request(
    "/api/project_analyses/search",
    {
      project: projectKey,
      ps: "100"
    }
  );

  const analysis = response.analyses?.find(
    item => item.revision === candidateRevision
  );

  if (!analysis?.key) {
    return {
      projectKey,
      candidateRevision,
      analysisRevision: null,
      status: "analysis_pending",
      passed: false
    };
  }

  const gate = await request(
    "/api/qualitygates/project_status",
    { analysisId: analysis.key }
  );

  const status = gate.projectStatus?.status;

  return {
    projectKey,
    candidateRevision,
    analysisRevision: analysis.revision,
    analysisId: analysis.key,
    analyzedAt: analysis.date,
    status: status ?? "UNKNOWN",
    passed: status === "OK"
  };
}
