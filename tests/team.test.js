import test from "node:test";
import assert from "node:assert/strict";
import { createAgentTeam } from "../src/agents/team.js";

test("NightGuard defines three distinct Omega agents", () => {
  const agents = createAgentTeam("fixture-model");

  assert.equal(agents.length, 3);

  assert.equal(
    new Set(agents.map(agent => agent.id)).size,
    3
  );

  assert.ok(agents.every(
    agent => agent.model === "fixture-model"
  ));
});

test("Agent specifications restrict direct tool access", () => {
  const agents = createAgentTeam("fixture-model");

  assert.ok(agents.every(
    agent => agent.tools.length === 0
  ));

  assert.match(
    agents[1].instructions,
    /delegated to Tirion/
  );
});

test("Agent team requires a model identifier", () => {
  assert.throws(
    () => createAgentTeam(""),
    /Agent model is required/
  );
});
