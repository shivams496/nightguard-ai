import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  appendFileSync,
  existsSync
} from "node:fs";
import { resolve, join, dirname, basename } from "node:path";
import { realpathSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

const root = resolve(".");
const args = process.argv.slice(2);
const resuming = args.length === 2 && args[0] === "--resume";

const testing = resuming
  ? JSON.parse(readFileSync(
      join(args[1], "scheduler-state.json"), "utf8"
    )).mode === "smoke"
  : args.length === 1 && args[0] === "--smoke";

const demo = resuming
  ? JSON.parse(readFileSync(
      join(args[1], "scheduler-state.json"), "utf8"
    )).mode === "demo"
  : args.length === 1 && args[0] === "--demo";

if (!resuming && !testing && !demo &&
    !(args.length === 1 && args[0] === "--live")) {
  throw new Error("Explicit execution mode required");
}

const settings = JSON.parse(
  readFileSync(
    demo ? "config/nightly-demo.json" : "config/nightly.json",
    "utf8"
  )
);

if (
  settings.durationHours !== 8 ||
  settings.intervalMinutes !== 15 ||
  settings.maxRepairsPerCycle !== 1 ||
  settings.maxRepairsPerRun !== (demo ? 1 : 3) ||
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

const directory = resuming
  ? realpathSync(args[1])
  : join(root, "runs", "nightly-" + randomUUID());

if (
  dirname(directory) !== realpathSync(join(root, "runs")) ||
  !/^nightly-[a-f0-9-]{36}$/.test(basename(directory))
) {
  throw new Error("Invalid scheduler directory");
}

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
      "/usr/bin/flock",
      [
        "-n",
        join(cycleDirectory, "worker.lock"),
        process.execPath,
        "src/nightly-worker.js",
        directory,
        cycleDirectory
      ],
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

if (resuming) {
  const previous = JSON.parse(readFileSync(
    join(directory, "nightly-config.json"), "utf8"
  ));

  if (JSON.stringify(previous) !== JSON.stringify(settings)) {
    throw new Error("Scheduler configuration changed");
  }
} else {
  save("nightly-config.json", settings);
}

const state = resuming
  ? JSON.parse(readFileSync(
      join(directory, "scheduler-state.json"), "utf8"
    ))
  : {
      project: "NightGuard AI",
      mode: testing ? "smoke" : demo ? "demo" : "live",
      startedAt: new Date().toISOString(),
      deadline: new Date(Date.now() + durationMs).toISOString(),
      status: "running",
      cycles: [],
      automaticMerge: false
    };

if (["completed", "completed_with_errors"].includes(state.status)) {
  console.log("COMPLETED RUN: No cycles repeated");
  process.exit(0);
}

const started = Date.parse(state.startedAt);
const deadline = Date.parse(state.deadline);

if (resuming) {
  for (const cycle of state.cycles) {
    if (cycle.status === "running") {
      const reportPath = join(
        directory, "cycle-" + cycle.number, "report.json"
      );

      if (existsSync(reportPath)) {
        const report = JSON.parse(readFileSync(reportPath, "utf8"));
        cycle.status = "completed";
        cycle.discovered = report.totalDiscovered;
        cycle.selected = report.selectedForRepair;
        cycle.verified = report.summary?.verifiedRepairs ?? 0;
      } else {
        log("CYCLE_RECOVERY_STARTED", {
          number: cycle.number
        });

        try {
          const result = await runWorker(
            join(directory, "cycle-" + cycle.number)
          );

          if (result.code !== 0 || !existsSync(reportPath)) {
            throw new Error("Recovery incomplete");
          }

          const report = JSON.parse(
            readFileSync(reportPath, "utf8")
          );

          cycle.status = "completed";
          cycle.discovered = report.totalDiscovered;
          cycle.selected = report.selectedForRepair;
          cycle.verified = report.summary?.verifiedRepairs ?? 0;

          log("CYCLE_RECOVERY_COMPLETED", {
            number: cycle.number
          });
        } catch {
          cycle.status = "interrupted";
          cycle.requiresReview = true;
        }
      }

      cycle.recoveredAt = new Date().toISOString();
    }
  }
}

save("scheduler-state.json", state);
log(resuming ? "RUN_RESUMED" : "RUN_STARTED", {
  mode: state.mode,
  directory
});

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

state.status = state.cycles.some(
  cycle => cycle.status !== "completed"
) || state.cycles.length === 0
  ? "completed_with_errors"
  : "completed";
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
  interruptedCycles: state.cycles.filter(
    cycle => cycle.status === "interrupted"
  ).length,
  automaticallyMerged: 0,
  humanApprovalRequired: true
});

log("RUN_FINISHED", {
  elapsedSeconds: state.elapsedSeconds
});
