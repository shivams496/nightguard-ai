import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  mkdtempSync,
  readFileSync,
  rmSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("Process restart preserves completed repair stages", t => {
  const directory = mkdtempSync(
    join(tmpdir(), "nightguard-stage-crash-")
  );

  t.after(() => rmSync(directory, {
    recursive: true,
    force: true
  }));

  function run(mode) {
    return spawnSync(process.execPath, [
      "tests/fixtures/stage-crash-worker.mjs",
      directory,
      mode
    ], {
      encoding: "utf8",
      timeout: 30000
    });
  }

  const crashed = run("crash");
  assert.equal(crashed.signal, "SIGKILL");

  const resumed = run("resume");

  assert.equal(resumed.status, 0, resumed.stderr);
  assert.match(
    resumed.stdout,
    /STAGE_RECOVERY_COMPLETE/
  );

  const effects = readFileSync(
    join(directory, "effects.jsonl"),
    "utf8"
  ).trim().split("\n").map(
    line => JSON.parse(line).stage
  );

  assert.deepEqual(effects, [
    "scout",
    "repair",
    "verification"
  ]);

  console.log("PROCESS CRASH RECOVERY VERIFIED");
  console.log("REPAIR EXECUTIONS: 1");
  console.log("DUPLICATE COMPLETED STAGES: 0");
});
