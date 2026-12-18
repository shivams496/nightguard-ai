import test from "node:test";
import assert from "node:assert/strict";
import { discoverTasks } from "../src/agents/discovery.js";

test("Scout combines GitHub and SonarQube issues", async () => {
  const result = await discoverTasks("demo/repo", "demo", {
    github: async () => ({
      tasks: [{
        id: "demo/repo#1",
        priority: 40,
        source: "github",
        repairAuthorized: false
      }]
    }),
    sonar: async () => ({
      issues: [{
        key: "S1",
        message: "Critical code issue",
        severity: "CRITICAL"
      }]
    }),
    qualityGate: async () => ({
      status: "ERROR",
      passed: false
    })
  });

  assert.equal(result.discovered, 2);
  assert.equal(result.tasks[0].source, "sonarqube");
  assert.equal(result.qualityGate.passed, false);

  assert.ok(result.tasks.every(
    task => task.repairAuthorized === false
  ));
});

test("Discovery fails safely when a source is unavailable", async () => {
  await assert.rejects(
    discoverTasks("demo/repo", "demo", {
      github: async () => ({ tasks: [] }),
      sonar: async () => {
        throw new Error("Sonar unavailable");
      },
      qualityGate: async () => ({ passed: true })
    }),
    /Sonar unavailable/
  );
});
