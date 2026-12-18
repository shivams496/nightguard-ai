import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  existsSync,
  readFileSync,
  rmSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  createDurableAutonomousWorkflow
} from "../src/workflows/durable-autonomous.js";

test("Durable autonomous workflow persists evidence", async () => {
  const directory = mkdtempSync(
    join(tmpdir(), "nightguard-durable-")
  );

  let discoveries = 0;
  let executions = 0;

  try {
    const workflow = createDurableAutonomousWorkflow(
      directory,
      {
        repository: "nightguard/demo",
        projectKey: "nightguard_demo",
        liveEnabled: true
      },
      {
        discover: async () => {
          discoveries++;

          return {
            repository: "nightguard/demo",
            tasks: []
          };
        },

        executeCycle: async (config, dependencies) => {
          executions++;

          const discovery = await dependencies.discover();

          assert.equal(
            discovery.repository,
            config.repository
          );

          return {
            status: "cycle_completed",
            mergeAllowed: false
          };
        }
      }
    );

    const report = await workflow.run();

    assert.equal(report.status, "cycle_completed");
    assert.equal(report.mergeAllowed, false);

    for (const file of [
      "checkpoint.json",
      "discovery.json",
      "journal.json",
      "events.jsonl",
      "report.json",
      "run-id",
      "config.json"
    ]) {
      assert.equal(
        existsSync(join(directory, file)),
        true,
        file
      );
    }

    const resumed = await workflow.resume();

    assert.deepEqual(resumed, report);
    assert.equal(discoveries, 1);
    assert.equal(executions, 1);

    const events = readFileSync(
      join(directory, "events.jsonl"),
      "utf8"
    );

    assert.ok(events.includes("discover"));
    assert.ok(events.includes("execute"));
  } finally {
    rmSync(directory, {
      recursive: true,
      force: true
    });
  }
});
