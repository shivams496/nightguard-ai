import {
  mkdirSync,
  readFileSync,
  writeFileSync
} from "node:fs";
import { resolve, join } from "node:path";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);

if (args.length !== 1 ||
    !["--discovery-only", "--repair"].includes(args[0])) {
  throw new Error("Explicit demo execution mode required");
}

const settings = JSON.parse(
  readFileSync("config/nightly-demo.json", "utf8")
);

if (
  settings.repository !== "shivams496/nightguard-demo" ||
  settings.projectKey !== "shivams496_nightguard-demo" ||
  settings.maxRepairsPerCycle !== 1 ||
  settings.maxRepairsPerRun !== 1 ||
  settings.automaticMerge !== false ||
  settings.humanApprovalRequired !== true
) {
  throw new Error("Unsafe demo configuration");
}

if (args[0] === "--discovery-only") {
  settings.maxRepairsPerCycle = 0;
  settings.maxRepairsPerRun = 0;
}

const directory = resolve(
  "runs", "demo-cycle-" + randomUUID()
);

const cycle = join(directory, "cycle-1");

mkdirSync(cycle, {
  recursive: true,
  mode: 0o700
});

writeFileSync(
  join(directory, "nightly-config.json"),
  JSON.stringify(settings, null, 2),
  { mode: 0o600 }
);

console.log("DEMO_MODE:", args[0]);
console.log("RUN_DIRECTORY:", directory);

const result = spawnSync(
  process.execPath,
  ["src/nightly-worker.js", directory, cycle],
  { stdio: "inherit" }
);

if (result.error || result.status !== 0) {
  console.error("DEMO CYCLE FAILED");
  process.exitCode = 1;
} else {
  console.log("DEMO CYCLE COMPLETED");
}
