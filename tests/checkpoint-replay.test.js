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

for (const mode of ["after-repair", "during-repair"]) {
  test("Checkpoint-aware replay: " + mode, t => {
    const directory = mkdtempSync(
      join(tmpdir(), "nightguard-replay-")
    );

    t.after(() => rmSync(directory, {
      recursive: true,
      force: true
    }));

    function run(action) {
      return spawnSync(process.execPath, [
        "tests/fixtures/checkpoint-replay-worker.mjs",
        directory,
        action
      ], {
        encoding: "utf8",
        timeout: 30000
      });
    }

    assert.equal(run(mode).signal, "SIGKILL");

    const resumed = run("resume");

    if (mode === "after-repair") {
      assert.equal(resumed.status, 0, resumed.stderr);
      assert.match(
        resumed.stdout,
        /CHECKPOINT_REPLAY_COMPLETE/
      );
    } else {
      assert.equal(resumed.status, 1);
      assert.match(resumed.stderr, /RECOVERY_BLOCKED/);
    }

    const effects = readFileSync(
      join(directory, "effects.jsonl"),
      "utf8"
    ).trim().split("\n").map(
      line => JSON.parse(line).stage
    );

    assert.deepEqual(
      effects,
      mode === "after-repair"
        ? ["discovery", "repair", "verification"]
        : ["discovery", "repair"]
    );

    console.log("RECOVERY VERIFIED:", mode);
    console.log("REPAIR EXECUTIONS: 1");
  });
}
