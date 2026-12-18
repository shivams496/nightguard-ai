import test from "node:test";
import assert from "node:assert/strict";

import {
  executeOmegaAgent
} from "../src/services/omega.js";

test("Omega adapter supports all three agents", async () => {
  for (const role of [
    "scout", "repair", "verification"
  ]) {
    const result = await executeOmegaAgent(
      role,
      { issues: [] },
      {
        liveEnabled: true,
        run: async (command, args) => {
          assert.equal(command, "omega");
          assert.ok(args.includes("gpt-5.6-terra"));
          assert.ok(args.includes("--no-mcp"));
          return { stdout: "Fixture assessment" };
        }
      }
    );

    assert.equal(result.agent, "nightguard-" + role);
    assert.equal(result.advisoryOnly, true);
    assert.equal(result.mergeAllowed, false);
  }
});

test("Omega rejects unknown agents", async () => {
  await assert.rejects(
    executeOmegaAgent("unknown", {}),
    /Unknown Omega agent/
  );
});

test("Live Omega execution is disabled by default", async () => {
  await assert.rejects(
    executeOmegaAgent("scout", {}),
    /Live Omega execution is disabled/
  );
});

test("Omega rejects empty responses", async () => {
  await assert.rejects(
    executeOmegaAgent("scout", {}, {
      liveEnabled: true,
      run: async () => ({ stdout: "" })
    }),
    /Empty Omega response/
  );
});

test("Omega rejects oversized evidence", async () => {
  await assert.rejects(
    executeOmegaAgent("scout", {
      data: "x".repeat(25000)
    }, {
      liveEnabled: true
    }),
    /Invalid agent evidence/
  );
});
