import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createRepairLedger
} from "../src/services/repair-ledger.js";

function fixture(t) {
  const directory = mkdtempSync(
    join(tmpdir(), "nightguard-ledger-")
  );

  t.after(() => rmSync(directory, {
    recursive: true,
    force: true
  }));

  return directory;
}

test("ledger prevents duplicate repair attempts", t => {
  const ledger = createRepairLedger(fixture(t));

  assert.equal(ledger.reserve("issue-1"), true);
  assert.equal(ledger.reserve("issue-1"), false);
});

test("repair budget is enforced", t => {
  const ledger = createRepairLedger(fixture(t), 2);

  assert.equal(ledger.reserve("issue-1"), true);
  assert.equal(ledger.reserve("issue-2"), true);
  assert.equal(ledger.reserve("issue-3"), false);
});

test("repair reservations survive restart", t => {
  const directory = fixture(t);

  createRepairLedger(directory).reserve("issue-1");

  const recovered = createRepairLedger(directory);

  assert.equal(recovered.reserve("issue-1"), false);
  assert.equal(recovered.snapshot().attempts.length, 1);
});

test("completed repairs remain protected from duplication", t => {
  const ledger = createRepairLedger(fixture(t));

  ledger.reserve("issue-1");
  ledger.complete("issue-1", "completed");

  assert.equal(ledger.reserve("issue-1"), false);
  assert.equal(
    ledger.snapshot().attempts[0].status,
    "completed"
  );
});

test("uncertain repairs are not automatically repeated", t => {
  const ledger = createRepairLedger(fixture(t));

  ledger.reserve("issue-1");
  ledger.complete("issue-1", "uncertain");

  assert.equal(ledger.reserve("issue-1"), false);
});

test("unreserved repair completion is rejected", t => {
  const ledger = createRepairLedger(fixture(t));

  assert.throws(
    () => ledger.complete("unknown", "completed"),
    /Invalid repair completion/
  );
});
