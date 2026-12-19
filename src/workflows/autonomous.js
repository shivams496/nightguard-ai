import { discoverTasks } from "../agents/discovery.js";
import { repairTask } from "../agents/repair.js";
import { verifyRepair } from "../agents/verification.js";
import { executeOmegaAgent } from "../services/omega.js";
import { delegateToTirion } from "../services/delegation.js";
import { inspectCandidate } from "../services/evidence.js";
import {
  collectCandidateTestEvidence
} from "../services/candidate-tests.js";
import { generateMorningReport } from "../utils/report.js";
import { join } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { createStageStore } from "../services/stage-store.js";

export async function executeAutonomousCycle({
  repository,
  projectKey,
  repositoryPath,
  directory,
  policy,
  liveEnabled = false,
  maxRepairs = 1
}, {
  discover = discoverTasks,
  agent = executeOmegaAgent,
  repair = repairTask,
  delegate = delegateToTirion,
  inspect = inspectCandidate,
    testEvidence = collectCandidateTestEvidence
} = {}) {
  if (liveEnabled !== true) {
    throw new Error("Autonomous execution is disabled");
  }

  if (!Number.isInteger(maxRepairs) ||
      maxRepairs < 0 || maxRepairs > 3) {
    throw new Error("Invalid repair budget");
  }

  const discovery = await discover(
    repository, projectKey
  );

  const repairs = [];
  const verifications = [];
  const assessments = [];
  const candidateEvidence = [];

  const tasks = discovery.tasks
    .filter(task => task.repository === repository)
    .slice(0, maxRepairs);

  if (tasks.length === 0) {
    return {
      ...generateMorningReport({ discovery }),
      status: "no_actionable_tasks",
      assessments,
      mergeAllowed: false
    };
  }

  const stages = createStageStore(join(directory, "stages"));

  const scout = await stages.execute("scout", () => agent("scout", {
    repository,
    tasks: tasks.map(task => ({
      id: task.id,
      source: task.source,
      title: task.title,
      priority: task.priority
    }))
  }, { liveEnabled }));

  assessments.push(scout);

  for (const task of tasks) {
    const key = createHash("sha256")
      .update(task.id)
      .digest("hex");

    const plan = await stages.execute(
      key + "-plan", () => agent("repair", {
      task,
      scoutAssessment: scout.assessment,
      instruction: "Recommend a bounded repair plan."
    }, { liveEnabled }));

    assessments.push(plan);

    const receipt = await stages.execute(
      key + "-repair", () => repair(task, {
      policy,
      repositoryPath,
      liveEnabled,
      executeRepair: (authorized, workspace, options) =>
        delegate(authorized, workspace, {
          ...options,
          directory: join(
            directory, "delegation-" + randomUUID()
          )
        })
    }));

    repairs.push(receipt);

    let candidate = {
      accepted: false,
      changedFiles: []
    };

    if (receipt.status === "awaiting_verification") {
      candidate = await inspect(
        receipt.workspace,
        receipt.baseCommit
      );
    }

    let evidence = null;

    if (candidate.accepted) {
      try {
        evidence = await testEvidence(receipt, {
          enabled: true,
          archive: true
        });
      } catch {
        evidence = {
          passed: false,
          status: "candidate_testing_failed",
          mergeAllowed: false
        };
      }

      candidateEvidence.push({
        taskId: task.id,
        ...evidence
      });
    }

    const verification = verifyRepair(receipt, {
      changedFiles: candidate.accepted
        ? candidate.changedFiles
        : [],
      testsPassed: evidence?.passed === true
    });

    verifications.push(verification);

    const assessment = await stages.execute(
      key + "-verification", () => agent("verification", {
      taskId: task.id,
      repairStatus: receipt.status,
      candidateAccepted: candidate.accepted,
      changedFiles: candidate.changedFiles,
      verification,
      candidateTestEvidence: evidence,
      instruction: "Review evidence without authorizing merge."
    }, { liveEnabled }));

    assessments.push(assessment);
  }

  return {
    ...generateMorningReport({
      discovery,
      repairs,
      verifications
    }),
    status: "cycle_completed",
    candidateEvidence,
    assessments,
    mergeAllowed: false
  };
}
