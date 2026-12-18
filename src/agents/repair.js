import {
  authorizeRepair
} from "../services/repair-policy.js";

import {
  createRepairWorkspace
} from "../services/workspace.js";

import {
  executeTirionRepair
} from "../services/tirion.js";

export async function repairTask(
  task,
  {
    policy,
    repositoryPath,
    liveEnabled = false,
    createWorkspace = createRepairWorkspace,
    executeRepair = executeTirionRepair
  } = {}
) {
  const authorized = authorizeRepair(task, policy);

  if (liveEnabled !== true) {
    throw new Error("Live repair is disabled");
  }

  if (
    !policy.repositoryPaths ||
    policy.repositoryPaths[task.repository] !== repositoryPath
  ) {
    throw new Error("Repository path is not authorized");
  }

  const isolated = await createWorkspace(repositoryPath);

  const receipt = {
    agent: "repair",
    engine: "tirion",
    taskId: authorized.id,
    repository: authorized.repository,
    workspace: isolated.workspace,
    baseCommit: isolated.baseCommit,
    startedAt: new Date().toISOString(),
    verified: false,
    mergeAllowed: false
  };

  try {
    await executeRepair(
      authorized,
      isolated.workspace,
      { liveEnabled }
    );

    const changes = await isolated.changes();

    return {
      ...receipt,
      status: changes.trim()
        ? "awaiting_verification"
        : "no_changes",
      changes,
      completedAt: new Date().toISOString()
    };
  } catch {
    return {
      ...receipt,
      status: "repair_failed",
      completedAt: new Date().toISOString(),
      requiresReview: true
    };
  }
}
