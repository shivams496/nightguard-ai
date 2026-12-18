import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  executeAutonomousCycle
} from "../src/workflows/autonomous.js";

const repository = "nightguard/demo";

const config = {
  repository,
  projectKey: "nightguard_demo",
  repositoryPath: "/tmp/demo",
  directory: "/tmp/nightguard-test",
  liveEnabled: true,
  maxRepairs: 1
};

function discovery(tasks = []) {
  return {
    repository,
    discovered: tasks.length,
    sources: {
      github: tasks.length,
      sonarqube: 0
    },
    qualityGate: {
      status: "OK",
      passed: true
    },
    tasks
  };
}

test("Autonomous execution is disabled by default", async () => {
  await assert.rejects(
    executeAutonomousCycle({
      ...config,
      liveEnabled: false
    }),
    /disabled/
  );
});

test("Empty discovery consumes no AI requests", async () => {
  const result = await executeAutonomousCycle(config, {
    discover: async () => discovery(),
    agent: async () => {
      throw new Error("Unexpected AI request");
    }
  });

  assert.equal(result.status, "no_actionable_tasks");
  assert.equal(result.mergeAllowed, false);
  assert.equal(result.summary.repairAttempts, 0);
});

test("Autonomous cycle delegates repair and blocks unverified candidates", async t => {
  const directory = mkdtempSync(
    join(tmpdir(), "nightguard-autonomous-test-")
  );

  t.after(() => rmSync(directory, {
    recursive: true,
    force: true
  }));
  const order = [];

  const task = {
    id: "DEMO-001",
    repository,
    source: "github",
    title: "Fix calculator",
    priority: 80
  };

  const result = await executeAutonomousCycle({
    ...config,
    directory
  }, {
    discover: async () => discovery([task]),

    agent: async role => {
      order.push(role);
      return { assessment: "Advisory assessment" };
    },

    repair: async (task, options) => {
      order.push("repair_execution");

      await options.executeRepair(
        task,
        "/tmp/workspace",
        { liveEnabled: true }
      );

      return {
        taskId: task.id,
        status: "awaiting_verification",
        workspace: "/tmp/workspace",
        baseCommit: "a".repeat(40)
      };
    },

    delegate: async () => {
      order.push("tirion");
      return { engine: "tirion" };
    },

    testEvidence: async () => {
      order.push("sandbox_tests");

      return {
        passed: true,
        unchanged: true,
        mergeAllowed: false
      };
    },

    inspect: async () => ({
      accepted: true,
      changedFiles: ["src/calculator.js"]
    })
  });

  assert.deepEqual(order, [
    "scout",
    "repair",
    "repair_execution",
    "tirion",
    "sandbox_tests",
    "verification"
  ]);

  assert.equal(result.summary.repairAttempts, 1);
  assert.equal(result.candidateEvidence.length, 1);
  assert.equal(result.candidateEvidence[0].passed, true);
  assert.equal(result.summary.verifiedRepairs, 0);
  assert.equal(result.mergeAllowed, false);
});

test("Invalid repair budgets are rejected", async () => {
  await assert.rejects(
    executeAutonomousCycle({
      ...config,
      maxRepairs: 100
    }),
    /budget/
  );
});
