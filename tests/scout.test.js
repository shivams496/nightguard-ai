import test from "node:test";
import assert from "node:assert/strict";

import {
  scoutRepository
} from "../src/agents/scout.js";

import {
  fetchOpenIssues
} from "../src/services/github.js";

test("Scout prioritizes security and bugs", async () => {
  const result = await scoutRepository("demo/repo", {
    fetchIssues: async () => [
      {
        number: 1,
        title: "Improve documentation",
        labels: []
      },
      {
        number: 2,
        title: "Fix application bug",
        labels: [{ name: "bug" }]
      },
      {
        number: 3,
        title: "Security issue",
        labels: [{ name: "security" }]
      }
    ]
  });

  assert.equal(result.discovered, 3);

  assert.deepEqual(
    result.tasks.map(task => task.issueNumber),
    [3, 2, 1]
  );

  assert.ok(result.tasks.every(
    task => task.repairAuthorized === false
  ));
});

test("Scout handles repositories without issues", async () => {
  const result = await scoutRepository("demo/repo", {
    fetchIssues: async () => []
  });

  assert.equal(result.discovered, 0);
  assert.deepEqual(result.tasks, []);
});

test("GitHub service rejects invalid repository input", async () => {
  await assert.rejects(
    fetchOpenIssues("invalid repository"),
    /Invalid repository identifier/
  );
});

test("GitHub service parses issue responses", async () => {
  const result = await fetchOpenIssues("demo/repo", {
    run: async (command, args) => {
      assert.equal(command, "gh");
      assert.ok(args.includes("demo/repo"));

      return {
        stdout: JSON.stringify([
          { number: 1, title: "Test issue" }
        ])
      };
    }
  });

  assert.equal(result.length, 1);
});
