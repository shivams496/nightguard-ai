import test from "node:test";
import assert from "node:assert/strict";

import {
  fetchRevisionEvidence
} from "../src/services/sonar-evidence.js";

const revision = "a".repeat(40);

test("Sonar evidence requires exact revision", async () => {
  const result = await fetchRevisionEvidence(
    "demo-project",
    revision,
    {
      request: async () => ({
        analyses: [{
          key: "old-analysis",
          revision: "b".repeat(40)
        }]
      })
    }
  );

  assert.equal(result.passed, false);
  assert.equal(result.status, "analysis_pending");
});

test("Sonar evidence checks the matching analysis ID", async () => {
  const result = await fetchRevisionEvidence(
    "demo-project",
    revision,
    {
      request: async (endpoint, params) => {
        if (endpoint.includes("project_analyses")) {
          return {
            analyses: [{
              key: "matching-analysis",
              revision
            }]
          };
        }

        assert.equal(
          params.analysisId,
          "matching-analysis"
        );

        return {
          projectStatus: { status: "OK" }
        };
      }
    }
  );

  assert.equal(result.passed, true);
  assert.equal(result.analysisRevision, revision);
});

test("Failed quality gate blocks candidate", async () => {
  const result = await fetchRevisionEvidence(
    "demo-project",
    revision,
    {
      request: async endpoint =>
        endpoint.includes("project_analyses")
          ? {
              analyses: [{
                key: "analysis",
                revision
              }]
            }
          : {
              projectStatus: { status: "ERROR" }
            }
    }
  );

  assert.equal(result.passed, false);
});

test("Invalid candidate revisions are rejected", async () => {
  await assert.rejects(
    fetchRevisionEvidence("demo", "invalid"),
    /Invalid candidate revision/
  );
});
