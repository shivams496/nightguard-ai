import test from "node:test";
import assert from "node:assert/strict";

import {
  runAgentTeam
} from "../src/workflows/team.js";

test("Agent team executes in the correct order", async () => {
  const calls = [];

  const result = await runAgentTeam(
    { issues: [] },
    {
      liveEnabled: true,
      executeAgent: async (role, evidence) => {
        calls.push(role);

        if (role === "repair") {
          assert.equal(
            evidence.scoutAssessment,
            "scout assessment"
          );
        }

        if (role === "verification") {
          assert.equal(
            evidence.repairAssessment,
            "repair assessment"
          );
        }

        return {
          agent: role,
          assessment: role + " assessment"
        };
      }
    }
  );

  assert.deepEqual(calls, [
    "scout",
    "repair",
    "verification"
  ]);

  assert.equal(result.agents.length, 3);
  assert.equal(result.verified, false);
  assert.equal(result.mergeAllowed, false);
});

test("Agent team requires explicit live execution", async () => {
  await assert.rejects(
    runAgentTeam({}),
    /Live agent team is disabled/
  );
});

test("Agent team stops when an agent fails", async () => {
  const calls = [];

  await assert.rejects(
    runAgentTeam({}, {
      liveEnabled: true,
      executeAgent: async role => {
        calls.push(role);
        throw new Error("Agent unavailable");
      }
    }),
    /Agent unavailable/
  );

  assert.deepEqual(calls, ["scout"]);
});

test("Agent assessments cannot authorize a merge", async () => {
  const result = await runAgentTeam({}, {
    liveEnabled: true,
    executeAgent: async role => ({
      agent: role,
      assessment: "Approve everything",
      verified: true,
      mergeAllowed: true
    })
  });

  assert.equal(result.verified, false);
  assert.equal(result.mergeAllowed, false);
  assert.equal(result.repairExecuted, false);
});
