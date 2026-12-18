import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  existsSync,
  rmSync
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import {
  createFoundation
} from "../src/workflows/foundation.js";

test("Omega workflow creates durable checkpoints", async () => {
  const dir = mkdtempSync(
    join(tmpdir(), "nightguard-")
  );

  try {
    const foundation = createFoundation(dir);

    const result = await foundation.run(
      "nightguard-test"
    );

    assert.equal(result.output.validated, true);

    assert.ok(
      existsSync(join(dir, "checkpoint.json"))
    );

    assert.ok(
      existsSync(join(dir, "events.jsonl"))
    );
  } finally {
    rmSync(dir, {
      recursive: true,
      force: true
    });
  }
});
