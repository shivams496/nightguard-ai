import test from "node:test";
import assert from "node:assert/strict";

import {
  buildRepairPrompt,
  buildTirionArgs,
  executeTirionRepair
} from "../src/services/tirion.js";

const task = {
  id: "demo/repo#1",
  title: "Fix calculation bug",
  source: "github",
  repairAuthorized: true
};

const workspace = "/tmp/nightguard-test";

test("Tirion uses the selected model and sandbox", () => {
  const args = buildTirionArgs(task, workspace);

  assert.ok(args.includes("gpt-6.2-sol"));
  assert.ok(args.includes("chatgpt-3"));
  assert.ok(args.includes("high"));
  assert.ok(args.includes("required"));
  assert.ok(args.includes("fail-on-ask"));
  assert.ok(args.includes("--no-subagents"));
  assert.ok(!args.includes("--allow-network"));
});

test("Tirion rejects unauthorized repairs", () => {
  assert.throws(
    () => buildTirionArgs({
      ...task,
      repairAuthorized: false
    }, workspace),
    /Repair is not authorized/
  );
});

test("Tirion rejects relative workspace paths", () => {
  assert.throws(
    () => buildTirionArgs(task, "../workspace"),
    /Invalid workspace path/
  );
});

test("Repair prompt treats issue content as untrusted", () => {
  const prompt = buildRepairPrompt(task);

  assert.match(prompt, /untrusted data/);
  assert.match(prompt, /Do not commit, push, merge/);
});

test("Live execution is disabled by default", async () => {
  await assert.rejects(
    executeTirionRepair(task, workspace),
    /Live Tirion execution is disabled/
  );
});

test("Tirion adapter processes mocked execution", async () => {
  const result = await executeTirionRepair(
    task,
    workspace,
    {
      liveEnabled: true,
      run: async (command, args, options) => {
        assert.equal(command, "tirion");
        assert.equal(options.cwd, workspace);
        assert.ok(args.includes("--prompt"));

        return {
          stdout: JSON.stringify({
            message: "Mock repair completed"
          })
        };
      }
    }
  );

  assert.equal(result.status, "execution_completed");
  assert.equal(result.verified, false);
});

test("Tirion adapter handles execution failure", async () => {
  await assert.rejects(
    executeTirionRepair(task, workspace, {
      liveEnabled: true,
      run: async () => {
        throw new Error("Mock execution failure");
      }
    }),
    /Tirion execution failed/
  );
});
