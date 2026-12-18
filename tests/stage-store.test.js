import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  writeFileSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  createStageStore
} from "../src/services/stage-store.js";

function setup(t) {
  const directory = mkdtempSync(
    join(tmpdir(), "nightguard-stage-")
  );

  t.after(() => rmSync(directory, {
    recursive: true,
    force: true
  }));

  return directory;
}

test("Completed stage is not repeated", async t => {
  const directory = setup(t);
  let executions = 0;

  const operation = async () => ({
    executions: ++executions
  });

  const first = await createStageStore(directory)
    .execute("repair", operation);

  const resumed = await createStageStore(directory)
    .execute("repair", operation);

  assert.deepEqual(first, resumed);
  assert.equal(executions, 1);
});

test("Interrupted repair is not repeated", async t => {
  const directory = setup(t);

  writeFileSync(
    join(directory, "repair.json"),
    JSON.stringify({ status: "running" })
  );

  await assert.rejects(
    createStageStore(directory).execute(
      "repair",
      async () => {
        assert.fail("Repair must not repeat");
      }
    ),
    /requires reconciliation/
  );
});

test("Repeatable stage resumes safely", async t => {
  const directory = setup(t);

  writeFileSync(
    join(directory, "discovery.json"),
    JSON.stringify({ status: "running" })
  );

  const result = await createStageStore(directory)
    .execute(
      "discovery",
      async () => ({ discovered: 2 }),
      { repeatable: true }
    );

  assert.equal(result.discovered, 2);
});

test("Failed repair remains blocked", async t => {
  const store = createStageStore(setup(t));

  await assert.rejects(
    store.execute("repair", async () => {
      throw new Error("Repair failed");
    })
  );

  await assert.rejects(
    store.execute("repair", async () => true),
    /requires reconciliation/
  );
});

test("Invalid stage paths are rejected", async t => {
  const store = createStageStore(setup(t));

  await assert.rejects(
    store.execute("../outside", async () => true)
  );
});
