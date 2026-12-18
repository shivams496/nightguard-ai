import { fetchOpenIssues } from "../services/github.js";

export function prioritizeIssue(issue) {
  const labels = (issue.labels ?? []).map(
    label => label.name.toLowerCase()
  );

  if (labels.some(label =>
    ["security", "critical", "priority: critical"].includes(label)
  )) return 100;

  if (labels.includes("bug")) return 80;
  if (labels.includes("performance")) return 60;
  if (labels.includes("enhancement")) return 40;

  return 20;
}

export async function scoutRepository(
  repository,
  { fetchIssues = fetchOpenIssues } = {}
) {
  const issues = await fetchIssues(repository);

  const tasks = issues.map(issue => ({
    id: `${repository}#${issue.number}`,
    repository,
    issueNumber: issue.number,
    title: issue.title,
    source: "github",
    url: issue.url,
    priority: prioritizeIssue(issue),
    updatedAt: issue.updatedAt,
    status: "discovered",
    repairAuthorized: false
  }));

  tasks.sort((a, b) =>
    b.priority - a.priority ||
    a.issueNumber - b.issueNumber
  );

  return {
    agent: "scout",
    repository,
    timestamp: new Date().toISOString(),
    discovered: tasks.length,
    tasks
  };
}
