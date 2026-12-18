export function authorizeRepair(task, policy) {
  if (!task || !policy) {
    throw new Error("Missing repair task or policy");
  }

  if (
    !Array.isArray(policy.allowedRepositories) ||
    !policy.allowedRepositories.includes(task.repository)
  ) {
    throw new Error("Repository is not authorized");
  }

  if (!["github", "sonarqube"].includes(task.source)) {
    throw new Error("Unsupported issue source");
  }

  if (
    typeof task.id !== "string" ||
    !task.id.trim() ||
    typeof task.title !== "string" ||
    !task.title.trim()
  ) {
    throw new Error("Invalid repair task");
  }

  if (policy.enabled !== true) {
    throw new Error("Autonomous repair is disabled");
  }

  return {
    ...task,
    repairAuthorized: true,
    authorizedAt: new Date().toISOString(),
    restrictions: {
      isolatedWorkspace: true,
      allowPush: false,
      allowMerge: false,
      allowSecrets: false,
      allowDependencyChanges: false
    }
  };
}
