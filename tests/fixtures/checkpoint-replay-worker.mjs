import {
  createDurableAutonomousWorkflow
} from "../../src/workflows/durable-autonomous.js";

import {
  createStageStore
} from "../../src/services/stage-store.js";

import { appendFileSync } from "node:fs";
import { join } from "node:path";

const [directory, mode] = process.argv.slice(2);

const stages = createStageStore(
  join(directory, "stages")
);

function record(stage) {
  appendFileSync(
    join(directory, "effects.jsonl"),
    JSON.stringify({
      stage,
      timestamp: new Date().toISOString()
    }) + "\n"
  );
}

const workflow = createDurableAutonomousWorkflow(
  directory,
  {
    repository: "nightguard/demo",
    projectKey: "nightguard_demo",
    liveEnabled: true,
    checkpointAwareReplay: true
  },
  {
    discover: async () => {
      record("discovery");
      return {
        repository: "nightguard/demo",
        tasks: []
      };
    },

    executeCycle: async () => {
      await stages.execute("repair", async () => {
        record("repair");

        if (mode === "during-repair") {
          process.kill(process.pid, "SIGKILL");
        }

        return { repaired: true };
      });

      if (mode === "after-repair") {
        process.kill(process.pid, "SIGKILL");
      }

      await stages.execute("verification", async () => {
        record("verification");
        return { passed: true };
      });

      return {
        status: "cycle_completed",
        mergeAllowed: false
      };
    }
  }
);

try {
  const report = mode === "resume"
    ? await workflow.resume()
    : await workflow.run();

  if (report?.status !== "cycle_completed") {
    throw new Error("Incomplete workflow");
  }

  console.log("CHECKPOINT_REPLAY_COMPLETE");
} catch {
  console.error("RECOVERY_BLOCKED");
  process.exitCode = 1;
}
