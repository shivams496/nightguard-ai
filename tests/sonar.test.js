import test from "node:test";
import assert from "node:assert/strict";

import {
  fetchSonarIssues,
  fetchQualityGate,
  sonarRequest
} from "../src/services/sonar.js";

const mockResponse = data => async () => ({
  ok: true,
  json: async () => data
});

test("Sonar service discovers code issues", async () => {
  const result = await fetchSonarIssues("demo", {
    request: mockResponse({
      total: 1,
      issues: [{ key: "ISSUE-1", severity: "MAJOR" }]
    })
  });

  assert.equal(result.total, 1);
  assert.equal(result.issues.length, 1);
});

test("Quality gate accepts passing analysis", async () => {
  const result = await fetchQualityGate("demo", {
    request: mockResponse({
      projectStatus: { status: "OK" }
    })
  });

  assert.equal(result.passed, true);
});

test("Quality gate rejects failed analysis", async () => {
  const result = await fetchQualityGate("demo", {
    request: mockResponse({
      projectStatus: { status: "ERROR" }
    })
  });

  assert.equal(result.passed, false);
});

test("Missing analysis never counts as passed", async () => {
  const result = await fetchQualityGate("demo", {
    request: mockResponse({
      projectStatus: { status: "NONE" }
    })
  });

  assert.equal(result.passed, false);
});

test("Sonar API failures are not hidden", async () => {
  await assert.rejects(
    fetchQualityGate("demo", {
      request: async () => ({
        ok: false,
        status: 401
      })
    }),
    /HTTP 401/
  );
});

test("Sonar rejects external endpoints", async () => {
  await assert.rejects(
    sonarRequest("https://example.com", {}),
    /Invalid SonarQube endpoint/
  );
});
