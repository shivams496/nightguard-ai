import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchPullRequestEvidence
} from "../src/services/pr-evidence.js";

const repository = "owner/demo";
const projectKey = "owner_demo";
const revision = "a".repeat(40);

function fixture({
  conclusion = "success",
  gateStatus = "OK",
  checkRevision = revision,
  headRevision = revision,
  app = "sonarqubecloud",
  state = "open",
  changedHead = false,
  duplicate = false
} = {}) {
  let reads = 0;

  const check = {
    id: 123,
    name: "SonarCloud Code Analysis",
    head_sha: checkRevision,
    status: "completed",
    conclusion,
    app: { slug: app },
    details_url:
      "https://sonarcloud.io/dashboard?id=owner_demo&pullRequest=2"
  };

  return {
    gh: async args => {
      if (args[1].endsWith("/check-runs")) {
        return {
          check_runs: duplicate
            ? [check, check]
            : [check]
        };
      }

      reads++;

      return {
        state,
        head: {
          sha: changedHead && reads > 1
            ? "b".repeat(40)
            : headRevision,
          repo: { full_name: repository }
        },
        base: { sha: "c".repeat(40) }
      };
    },

    request: async () => ({
      projectStatus: { status: gateStatus }
    })
  };
}

async function verify(options) {
  return fetchPullRequestEvidence(
    repository, projectKey, 2,
    revision, fixture(options)
  );
}

test("PR evidence accepts matching successful check", async () => {
  const result = await verify();
  assert.equal(result.passed, true);
  assert.equal(result.checkRevision, revision);
  assert.equal(result.mergeAllowed, false);
});

const rejected = [
  ["failed check", { conclusion: "failure" }],
  ["failed gate", { gateStatus: "ERROR" }],
  ["stale check", { checkRevision: "b".repeat(40) }],
  ["wrong PR revision", { headRevision: "b".repeat(40) }],
  ["untrusted app", { app: "unknown-app" }],
  ["closed PR", { state: "closed" }],
  ["changed PR head", { changedHead: true }],
  ["ambiguous checks", { duplicate: true }]
];

for (const [name, options] of rejected) {
  test(`PR evidence rejects ${name}`, async () => {
    const result = await verify(options);
    assert.equal(result.passed, false);
    assert.equal(result.mergeAllowed, false);
  });
}

test("PR evidence rejects invalid revisions", async () => {
  await assert.rejects(
    fetchPullRequestEvidence(
      repository, projectKey, 2,
      "invalid", fixture()
    )
  );
});
