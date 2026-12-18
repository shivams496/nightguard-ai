import { runAgentTeam } from "./workflows/team.js";
import { discoverTasks } from "./agents/discovery.js";

import {
  mkdirSync,
  writeFileSync,
  renameSync
} from "node:fs";

import { randomUUID } from "node:crypto";
import { join } from "node:path";

const directory = join(
  "runs",
  "team-" + randomUUID()
);

mkdirSync(directory, {
  recursive: true,
  mode: 0o700
});

try {
  console.log("Starting live discovery...");

  const discovery = await discoverTasks(
    "shivams496/nightguard-ai",
    "shivams496_nightguard-ai"
  );

  console.log("Starting three-agent assessment...");

  const result = await runAgentTeam(
    {
      repository: discovery.repository,
      discovered: discovery.discovered,
      tasks: discovery.tasks.slice(0, 5).map(task => ({
        id: task.id,
        source: task.source,
        priority: task.priority
      })),
      baselineQualityGate: discovery.qualityGate.status,
      repairAuthorized: false
    },
    { liveEnabled: true }
  );

  const path = join(directory, "team-report.json");

  writeFileSync(
    path + ".tmp",
    JSON.stringify(result, null, 2),
    { mode: 0o600 }
  );

  renameSync(path + ".tmp", path);

  for (const agent of result.agents) {
    console.log("COMPLETED:", agent.agent);
    console.log("MODEL:", agent.model);
  }

  console.log("TEAM STATUS:", result.status);
  console.log("REPAIR EXECUTED:", result.repairExecuted);
  console.log("MERGE ALLOWED:", result.mergeAllowed);
  console.log("REPORT:", path);
} catch {
  console.error("Agent team execution failed.");
  process.exitCode = 1;
}
