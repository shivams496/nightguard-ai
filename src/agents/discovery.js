import { scoutRepository } from "./scout.js";
import {
  fetchSonarIssues,
  fetchQualityGate
} from "../services/sonar.js";

const priorities = {
  BLOCKER: 100,
  CRITICAL: 90,
  MAJOR: 70,
  MINOR: 40,
  INFO: 10
};

export async function discoverTasks(
  repository,
  projectKey,
  {
    github = scoutRepository,
    sonar = fetchSonarIssues,
    qualityGate = fetchQualityGate
  } = {}
) {
  const [githubResult, sonarResult, gate] =
    await Promise.all([
      github(repository),
      sonar(projectKey),
      qualityGate(projectKey)
    ]);

  const sonarTasks = sonarResult.issues.map(issue => ({
    id: `sonar:${issue.key}`,
    repository,
    projectKey,
    source: "sonarqube",
    title: issue.message,
    component: issue.component,
    line: issue.line ?? null,
    rule: issue.rule,
    severity: issue.severity,
    priority: priorities[issue.severity] ?? 20,
    status: "discovered",
    repairAuthorized: false
  }));

  const tasks = [
    ...githubResult.tasks,
    ...sonarTasks
  ].sort((a, b) =>
    b.priority - a.priority ||
    a.id.localeCompare(b.id)
  );

  return {
    agent: "scout",
    repository,
    projectKey,
    timestamp: new Date().toISOString(),
    sources: {
      github: githubResult.tasks.length,
      sonarqube: sonarTasks.length
    },
    qualityGate: gate,
    discovered: tasks.length,
    tasks
  };
}
