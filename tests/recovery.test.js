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

test("Crash recovery does not repeat completed work", () => {
  const dir = mkdtempSync(
    join(tmpdir(), "nightguard-crash-")
  );

  const worker = "tests/fixtures/crash-worker.mjs";

  try {
    const crash = spawnSync(
      process.execPath,
      [worker, dir, "crash"],
      { encoding: "utf8", timeout: 30000 }
    );

    assert.equal(
      crash.signal, "SIGKILL", crash.stderr
    );

    const resumed = spawnSync(
      process.execPath,
      [worker, dir, "resume"],
      { encoding: "utf8", timeout: 30000 }
    );

    assert.equal(
      resumed.status, 0, resumed.stderr
    );

    const output = JSON.parse(resumed.stdout);
    assert.equal(output.verified, true);

    const effects = readFileSync(
      join(dir, "effects.jsonl"), "utf8"
    ).trim().split("\n").map(JSON.parse);

    assert.deepEqual(
      effects.map(e => e.stage),
      ["discover", "repair", "verify"]
    );

    console.log(
      "RECOVERY VERIFIED: no duplicate completed work"
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
