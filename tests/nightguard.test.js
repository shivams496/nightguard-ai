import test from "node:test";
import assert from "node:assert/strict";

import {
  mkdtempSync,
  existsSync,
  readFileSync,
  rmSync
} from "node:fs";

import { join } from "node:path";
import { tmpdir } from "node:os";

import {
  createNightGuardWorkflow
} from "../src/workflows/nightguard.js";

import {
  generateMorningReport
} from "../src/utils/report.js";

const discovery = {
  repository: "demo/repo",
  discovered: 0,
  sources: {
    github: 0,
    sonarqube: 0
  },
  qualityGate: {
    status: "OK",
    passed: true
  },
  tasks: []
};

test("Native Omega workflow persists execution evidence", async () => {
  const directory = mkdtempSync(
    join(tmpdir(), "nightguard-workflow-")
  );

  try {
    let calls = 0;

    const workflow = createNightGuardWorkflow(
      directory,
      {
        discover: async () => {
          calls++;
          return discovery;
        }
      }
    );

    const report = await workflow.run(
      "demo/repo", "demo"
    );

    assert.equal(calls, 1);
    assert.equal(report.summary.discovered, 0);
    assert.equal(report.humanApprovalRequired, true);

    for (const file of [
      "checkpoint.json",
      "events.jsonl",
      "journal.json",
      "report.json",
      "run-id"
    ]) {
      assert.ok(existsSync(join(directory, file)));
    }

    const saved = JSON.parse(
      readFileSync(
        join(directory, "report.json"), "utf8"
      )
    );

    assert.deepEqual(saved, report);
  } finally {
    rmSync(directory, {
      recursive: true,
      force: true
    });
  }
});

test("Morning report distinguishes attempted and verified repairs", () => {
  const report = generateMorningReport({
    discovery,
    repairs: [
      { status: "repair_failed" },
      { status: "awaiting_verification" }
    ],
    verifications: [
      { verified: true },
      { verified: false }
    ]
  });

  assert.equal(report.summary.repairAttempts, 2);
  assert.equal(report.summary.failedRepairs, 1);
  assert.equal(report.summary.verifiedRepairs, 1);
  assert.equal(report.summary.automaticallyMerged, 0);
});

test("Morning report preserves failed quality gates", () => {
  const report = generateMorningReport({
    discovery: {
      ...discovery,
      qualityGate: {
        status: "ERROR",
        passed: false
      }
    }
  });

  assert.equal(
    report.baselineQualityGate.passed, false
  );

  assert.equal(
    report.humanApprovalRequired, true
  );
});
