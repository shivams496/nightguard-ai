import {
  createDurableAutonomousWorkflow
} from "../../src/workflows/durable-autonomous.js";

import { appendFileSync } from "node:fs";
import { join } from "node:path";

const [directory, mode] = process.argv.slice(2);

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
    liveEnabled: true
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
      record("execution");

      if (mode === "mid-execution") {
        process.kill(process.pid, "SIGKILL");
      }

      return {
        status: "cycle_completed",
        mergeAllowed: false
      };
    },

    onCheckpoint: checkpoint => {
      if (
        mode === "after-discovery" &&
        checkpoint.completedNodeIds.includes("discover")
      ) {
        process.kill(process.pid, "SIGKILL");
      }

      if (
        mode === "after-execution" &&
        checkpoint.completedNodeIds.includes("execute")
      ) {
        process.kill(process.pid, "SIGKILL");
      }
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

  console.log(JSON.stringify(report));
} catch {
  console.error("RECOVERY_BLOCKED");
  process.exitCode = 1;
}
