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

const worker =
  "tests/fixtures/autonomous-crash-worker.mjs";

function run(directory, mode) {
  return spawnSync(
    process.execPath,
    [worker, directory, mode],
    {
      encoding: "utf8",
      timeout: 30000
    }
  );
}

function effects(directory) {
  return readFileSync(
    join(directory, "effects.jsonl"),
    "utf8"
  ).trim().split("\n")
    .map(line => JSON.parse(line).stage);
}

for (const mode of [
  "after-discovery",
  "after-execution",
  "mid-execution"
]) {
  test("Autonomous recovery: " + mode, () => {
    const directory = mkdtempSync(
      join(tmpdir(), "nightguard-recovery-")
    );

    try {
      const crashed = run(directory, mode);

      assert.equal(crashed.signal, "SIGKILL");

      const resumed = run(directory, "resume");

      if (mode === "mid-execution") {
        assert.equal(resumed.status, 1);

        assert.match(
          resumed.stderr,
          /RECOVERY_BLOCKED/
        );
      } else {
        assert.equal(
          resumed.status, 0, resumed.stderr
        );

        const report = JSON.parse(resumed.stdout);

        assert.equal(
          report.status,
          "cycle_completed"
        );

        assert.equal(report.mergeAllowed, false);
      }

      assert.deepEqual(effects(directory), [
        "discovery",
        "execution"
      ]);

      console.log(
        "RECOVERY VERIFIED:", mode
      );
    } finally {
      rmSync(directory, {
        recursive: true,
        force: true
      });
    }
  });
}
