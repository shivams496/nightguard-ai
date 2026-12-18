import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  appendFileSync,
  existsSync
} from "node:fs";
import { resolve, join } from "node:path";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const root = resolve(".");
const args = process.argv.slice(2);
const testing = args.length === 1 && args[0] === "--smoke";

if (!testing && !(args.length === 1 && args[0] === "--live")) {
  throw new Error("Explicit execution mode required");
}

const settings = JSON.parse(
  readFileSync("config/nightly.json", "utf8")
);

if (
  settings.durationHours !== 8 ||
  settings.intervalMinutes !== 15 ||
  settings.maxRepairsPerCycle !== 1 ||
  settings.maxRepairsPerRun !== 3 ||
  settings.automaticMerge !== false ||
  settings.humanApprovalRequired !== true
) {
  throw new Error("Invalid nightly configuration");
}

if (testing) {
  settings.maxRepairsPerCycle = 0;
  settings.maxRepairsPerRun = 0;
}

const durationMs = testing
  ? 60000
  : settings.durationHours * 3600000;

const intervalMs = testing
  ? 15000
  : settings.intervalMinutes * 60000;

const directory = join(
  root, "runs", "nightly-" + randomUUID()
);

mkdirSync(directory, {
  recursive: true,
  mode: 0o700
});

function save(name, value) {
  const path = join(directory, name);

  writeFileSync(
    path + ".tmp",
    JSON.stringify(value, null, 2),
    { mode: 0o600 }
  );

  renameSync(path + ".tmp", path);
}

function log(event, details = {}) {
  const record = {
    timestamp: new Date().toISOString(),
    event,
    ...details
  };

  appendFileSync(
    join(directory, "scheduler.jsonl"),
    JSON.stringify(record) + "\n",
    { mode: 0o600 }
  );

  console.log(JSON.stringify(record));
}

function runWorker(cycleDirectory) {
  return new Promise((resolveResult, reject) => {
    const child = spawn(
      process.execPath,
      ["src/nightly-worker.js", directory, cycleDirectory],
      {
        cwd: root,
        stdio: ["ignore", "inherit", "inherit"]
      }
    );

    child.once("error", reject);
    child.once("close", (code, signal) => {
      resolveResult({ code, signal });
    });
  });
}

save("nightly-config.json", settings);

const started = Date.now();
const deadline = started + durationMs;

const state = {
  project: "NightGuard AI",
  mode: testing ? "smoke" : "live",
  startedAt: new Date(started).toISOString(),
  deadline: new Date(deadline).toISOString(),
  status: "running",
  cycles: [],
  automaticMerge: false
};

save("scheduler-state.json", state);
log("RUN_STARTED", { mode: state.mode, directory });

while (Date.now() < deadline) {
  const number = state.cycles.length + 1;
  const cycleDirectory = join(directory, "cycle-" + number);

  mkdirSync(cycleDirectory, { mode: 0o700 });

  const cycle = {
    number,
    startedAt: new Date().toISOString(),
    status: "running"
  };

  state.cycles.push(cycle);
  save("scheduler-state.json", state);
  log("CYCLE_STARTED", { number });

  try {
    const result = await runWorker(cycleDirectory);
    const reportPath = join(cycleDirectory, "report.json");

    cycle.status = result.code === 0 && existsSync(reportPath)
      ? "completed"
      : "failed";

    if (cycle.status === "completed") {
      const report = JSON.parse(
        readFileSync(reportPath, "utf8")
      );

      cycle.discovered = report.totalDiscovered;
      cycle.selected = report.selectedForRepair;
      cycle.verified = report.summary?.verifiedRepairs ?? 0;
    }
  } catch {
    cycle.status = "failed";
  }

  cycle.completedAt = new Date().toISOString();
  save("scheduler-state.json", state);

  log("CYCLE_FINISHED", {
    number,
    status: cycle.status
  });

  const remaining = deadline - Date.now();

  if (remaining > 0) {
    await sleep(Math.min(intervalMs, remaining));
  }
}

state.status = "completed";
state.completedAt = new Date().toISOString();
state.elapsedSeconds = Math.floor((Date.now() - started) / 1000);

save("scheduler-state.json", state);

save("morning-report.json", {
  ...state,
  completedCycles: state.cycles.filter(
    cycle => cycle.status === "completed"
  ).length,
  failedCycles: state.cycles.filter(
    cycle => cycle.status === "failed"
  ).length,
  automaticallyMerged: 0,
  humanApprovalRequired: true
});

log("RUN_FINISHED", {
  elapsedSeconds: state.elapsedSeconds
});
