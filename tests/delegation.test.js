import test from "node:test";
import assert from "node:assert/strict";

import {
  delegateToTirion
} from "../src/services/delegation.js";

test("Omega delegation is disabled by default", async () => {
  await assert.rejects(
    delegateToTirion({}, "/tmp/example"),
    /Live delegation is disabled/
  );
});

test("Omega delegation rejects unauthorized tasks", async () => {
  await assert.rejects(
    delegateToTirion({}, "/tmp/example", {
      liveEnabled: true
    }),
    /Repair is not authorized/
  );
});

test("Omega delegation requires valid workspace configuration", async () => {
  await assert.rejects(
    delegateToTirion(
      { repairAuthorized: true },
      "relative-path",
      { liveEnabled: true }
    ),
    /Invalid delegation configuration/
  );
});
