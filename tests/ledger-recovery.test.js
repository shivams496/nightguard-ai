import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createRepairLedger
} from "../src/services/repair-ledger.js";

function setup(t) {
  const directory = mkdtempSync(
    join(tmpdir(), "nightguard-ledger-recovery-")
  );

  t.after(() => rmSync(directory, {
    recursive: true,
    force: true
  }));

  return directory;
}

test("Original cycle retains reservation ownership", t => {
  const directory = setup(t);

  const ledger = createRepairLedger(directory, 1);
  assert.equal(ledger.reserve("task-1", "cycle-1"), true);

  const resumed = createRepairLedger(directory, 1);

  assert.equal(resumed.owns("task-1", "cycle-1"), true);
  assert.equal(resumed.owns("task-1", "cycle-2"), false);
  assert.equal(resumed.reserve("task-1", "cycle-2"), false);
  assert.equal(resumed.reserve("task-2", "cycle-1"), false);
});

test("Completed reservation retains original ownership", t => {
  const ledger = createRepairLedger(setup(t), 1);

  ledger.reserve("task-1", "cycle-1");
  ledger.complete("task-1", "completed");

  assert.equal(ledger.owns("task-1", "cycle-1"), true);
  assert.equal(ledger.owns("task-1", "cycle-2"), false);
});

test("Uncertain repair cannot be reclaimed", t => {
  const ledger = createRepairLedger(setup(t), 1);

  ledger.reserve("task-1", "cycle-1");
  ledger.complete("task-1", "uncertain");

  assert.equal(ledger.owns("task-1", "cycle-1"), false);
  assert.equal(ledger.reserve("task-1", "cycle-1"), false);
});

test("Legacy reservation cannot acquire new ownership", t => {
  const ledger = createRepairLedger(setup(t), 1);

  ledger.reserve("task-1");

  assert.equal(ledger.owns("task-1", "cycle-1"), false);
  assert.equal(ledger.owns("task-1", null), false);
});
