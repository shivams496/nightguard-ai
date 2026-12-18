import test from "node:test";
import assert from "node:assert/strict";

import {
  authorizeRepair
} from "../src/services/repair-policy.js";

const task = {
  id: "demo/repo#1",
  repository: "demo/repo",
  source: "github",
  title: "Fix calculation bug"
};

const policy = {
  enabled: true,
  allowedRepositories: ["demo/repo"]
};

test("Repair policy authorizes approved repositories", () => {
  const result = authorizeRepair(task, policy);

  assert.equal(result.repairAuthorized, true);
  assert.equal(result.restrictions.isolatedWorkspace, true);
  assert.equal(result.restrictions.allowPush, false);
  assert.equal(result.restrictions.allowMerge, false);
  assert.equal(result.restrictions.allowSecrets, false);
});

test("Repair policy rejects unauthorized repositories", () => {
  assert.throws(
    () => authorizeRepair({
      ...task,
      repository: "unknown/repo"
    }, policy),
    /Repository is not authorized/
  );
});

test("Repair policy respects disabled execution", () => {
  assert.throws(
    () => authorizeRepair(task, {
      ...policy,
      enabled: false
    }),
    /Autonomous repair is disabled/
  );
});

test("Repair policy rejects unsupported sources", () => {
  assert.throws(
    () => authorizeRepair({
      ...task,
      source: "unknown"
    }, policy),
    /Unsupported issue source/
  );
});

test("Repair policy rejects incomplete tasks", () => {
  assert.throws(
    () => authorizeRepair({
      ...task,
      title: ""
    }, policy),
    /Invalid repair task/
  );
});
