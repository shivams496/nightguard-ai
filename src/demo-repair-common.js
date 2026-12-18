import { delegateToTirion } from "./services/delegation.js";
import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { realpath } from "node:fs/promises";
import { repairTask } from "./agents/repair.js";
import { inspectCandidate } from "./services/evidence.js";

export async function runDemoRepair(useOmega = false) {
try {
  const repositoryPath = await realpath(
    readFileSync("runs/demo-path", "utf8").trim()
  );

  if (!/^\/tmp\/nightguard-demo-[A-Za-z0-9]+$/.test(repositoryPath)) {
    throw new Error("Invalid demo repository");
  }

  const repository = "nightguard/demo";

  const task = {
    id: "DEMO-001",
    repository,
    source: "github",
    title: "Calculator returns incorrect purchase totals. Fix the implementation without changing tests.",
    component: "src/calculator.js",
    line: 2,
    priority: 80
  };

  const policy = {
    enabled: true,
    allowedRepositories: [repository],
    repositoryPaths: {
      [repository]: repositoryPath
    }
  };

  console.log(useOmega
    ? "Starting Omega-supervised Tirion repair..."
    : "Starting isolated Tirion repair...");
  console.log("MODEL: GPT-6.2 Sol High");

  const receipt = await repairTask(task, {
    policy,
    repositoryPath,
    liveEnabled: true,
    executeRepair: useOmega ? async (task, workspace, options) => {
      const delegated = await delegateToTirion(
        task,
        workspace,
        {
          ...options,
          directory: "runs/delegation-" + randomUUID()
        }
      );

      console.log("OMEGA SESSION:", delegated.sessionId);
      console.log("SUPERVISOR:", delegated.supervisor);
      console.log("ENGINE:", delegated.engine);

      return delegated;
    } : undefined
  });

  writeFileSync(
    useOmega
      ? "runs/delegated-repair-receipt.json"
      : "runs/demo-repair-receipt.json",
    JSON.stringify(receipt, null, 2),
    { mode: 0o600 }
  );

  console.log("REPAIR STATUS:", receipt.status);
  console.log("WORKSPACE:", receipt.workspace);

  if (receipt.status !== "awaiting_verification") {
    throw new Error("Repair did not produce a candidate");
  }

  const evidence = await inspectCandidate(
    receipt.workspace,
    receipt.baseCommit
  );

  console.log("CANDIDATE ACCEPTED:", evidence.accepted);
  console.log("CHANGED FILES:", evidence.changedFiles);

  if (!evidence.accepted) {
    throw new Error("Candidate inspection failed");
  }

  console.log("Independent verification pending.");
} catch {
  console.error("Demo repair failed or requires review.");
  process.exitCode = 1;
}
}
