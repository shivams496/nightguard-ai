import test from "node:test";
import assert from "node:assert/strict";
import { repairTask } from "../src/agents/repair.js";

const task = {
  id: "demo/repo#1",
  repository: "demo/repo",
  source: "github",
  title: "Fix calculation bug"
};

const policy = {
  enabled: true,
  allowedRepositories: ["demo/repo"],
  repositoryPaths: {
    "demo/repo": "/tmp/demo-repo"
  }
};

const options = {
  policy,
  repositoryPath: "/tmp/demo-repo",
  liveEnabled: true,
  createWorkspace: async () => ({
    workspace: "/tmp/isolated-repair",
    baseCommit: "fixture-commit",
    changes: async () => " M src/example.js"
  }),
  executeRepair: async () => ({
    status: "execution_completed"
  })
};

test("Repair produces an unverified candidate", async () => {
  const result = await repairTask(task, options);

  assert.equal(result.status, "awaiting_verification");
  assert.equal(result.verified, false);
  assert.equal(result.mergeAllowed, false);
  assert.equal(result.engine, "tirion");
});

test("Repair blocks unauthorized repository paths", async () => {
  await assert.rejects(
    repairTask(task, {
      ...options,
      repositoryPath: "/tmp/other-repo"
    }),
    /Repository path is not authorized/
  );
});

test("Repair remains disabled by default", async () => {
  await assert.rejects(
    repairTask(task, {
      ...options,
      liveEnabled: false
    }),
    /Live repair is disabled/
  );
});

test("Repair preserves failed workspace for review", async () => {
  const result = await repairTask(task, {
    ...options,
    executeRepair: async () => {
      throw new Error("Mock failure");
    }
  });

  assert.equal(result.status, "repair_failed");
  assert.equal(result.requiresReview, true);
  assert.equal(result.verified, false);
  assert.equal(result.mergeAllowed, false);
});

test("Repair does not claim success without changes", async () => {
  const result = await repairTask(task, {
    ...options,
    createWorkspace: async () => ({
      workspace: "/tmp/isolated-repair",
      baseCommit: "fixture-commit",
      changes: async () => ""
    })
  });

  assert.equal(result.status, "no_changes");
  assert.equal(result.verified, false);
});
