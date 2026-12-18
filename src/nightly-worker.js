import {
  readFileSync,
  realpathSync,
  existsSync
} from "node:fs";
import { join, basename } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  createDurableAutonomousWorkflow
} from "./workflows/durable-autonomous.js";
import {
  executeAutonomousCycle
} from "./workflows/autonomous.js";
import { discoverTasks } from "./agents/discovery.js";
import { retryDiscovery } from "./utils/retry.js";
import {
  createRepairLedger
} from "./services/repair-ledger.js";

async function main() {
  const args = process.argv.slice(2);

  if (args.length !== 2) {
    throw new Error("Expected run and cycle directories");
  }

  const root = realpathSync(".");
  const runDirectory = realpathSync(args[0]);
  const cycleDirectory = realpathSync(args[1]);

  if (
    !runDirectory.startsWith(join(root, "runs") + "/") ||
    !cycleDirectory.startsWith(runDirectory + "/")
  ) {
    throw new Error("Invalid execution directory");
  }

  const settings = JSON.parse(readFileSync(
    join(runDirectory, "nightly-config.json"),
    "utf8"
  ));

  const allowedTargets = {
    "shivams496/nightguard-ai": "shivams496_nightguard-ai",
    "shivams496/nightguard-demo": "shivams496_nightguard-demo"
  };

  if (
    !Object.hasOwn(allowedTargets, settings.repository) ||
    allowedTargets[settings.repository] !== settings.projectKey ||
    ![0, 1].includes(settings.maxRepairsPerCycle) ||
    settings.automaticMerge !== false ||
    settings.humanApprovalRequired !== true
  ) {
    throw new Error("Unsafe scheduler configuration");
  }

  let repositoryPath = root;

  if (settings.repository === "shivams496/nightguard-demo") {
    repositoryPath = realpathSync(
      readFileSync(join(root, "runs", "publish-path"), "utf8").trim()
    );

    if (!/^\/tmp\/nightguard-publish-[A-Za-z0-9]+$/.test(repositoryPath)) {
      throw new Error("Invalid demo repository path");
    }

    const remote = execFileSync(
      "/usr/bin/git",
      ["-C", repositoryPath, "remote", "get-url", "origin"],
      {
        encoding: "utf8",
        timeout: 10000,
        env: {
          PATH: "/usr/bin:/bin",
          GIT_CONFIG_NOSYSTEM: "1",
          GIT_CONFIG_GLOBAL: "/dev/null"
        }
      }
    ).trim();

    if (![
      "https://github.com/shivams496/nightguard-demo.git",
      "https://github.com/shivams496/nightguard-demo",
      "git@github.com:shivams496/nightguard-demo.git"
    ].includes(remote)) {
      throw new Error("Unexpected demo repository remote");
    }
  }

  const cycleId = basename(cycleDirectory);

  const ledger = createRepairLedger(
    runDirectory,
    settings.maxRepairsPerRun
  );

  const config = {
    repository: settings.repository,
    projectKey: settings.projectKey,
    repositoryPath,
    liveEnabled: true,
    checkpointAwareReplay: true,
    maxRepairs: settings.maxRepairsPerCycle,
    policy: {
      enabled: true,
      allowedRepositories: [settings.repository],
      repositoryPaths: {
        [settings.repository]: repositoryPath
      }
    }
  };

  const workflow = createDurableAutonomousWorkflow(
    cycleDirectory,
    config,
    {
      discover: (repository, projectKey) =>
        retryDiscovery(
          () => discoverTasks(repository, projectKey),
          {
            maxRetries: settings.maxDiscoveryRetries,
            delayMs: settings.retryDelaySeconds * 1000,
            onRetry: event => console.log(
              "NETWORK_RETRY",
              JSON.stringify(event)
            )
          }
        ),

      executeCycle: async (configuration, dependencies) => {
        const discovery = await dependencies.discover();
        const selected = [];

        const uncertain = ledger.snapshot().attempts.some(
          item => item.cycleId === cycleId &&
            item.status === "uncertain"
        );

        if (uncertain) {
          throw new Error(
            "Cycle requires manual repair reconciliation"
          );
        }

        const previousAttempts = ledger.snapshot().attempts.filter(
          item => item.cycleId === cycleId
        );

        const candidates = previousAttempts.length > 0
          ? discovery.tasks.filter(task =>
              previousAttempts.some(item => item.taskId === task.id)
            )
          : discovery.tasks;

        for (const task of candidates) {
          if (
            configuration.repository === "shivams496/nightguard-demo" &&
            task.id === "shivams496/nightguard-demo#1"
          ) {
            continue;
          }

          if (selected.length >= configuration.maxRepairs) {
            break;
          }

          if (
            task.repository === configuration.repository &&
            (
              ledger.owns(task.id, cycleId) ||
              ledger.reserve(task.id, cycleId)
            )
          ) {
            selected.push(task);
          }
        }

        const owned = ledger.snapshot().attempts.filter(
          item => item.cycleId === cycleId
        );

        if (owned.some(
          item => !selected.some(task => task.id === item.taskId)
        )) {
          throw new Error("Recovery task selection changed");
        }

        for (const task of selected) {
          const attempt = ledger.snapshot().attempts.find(
            item => item.taskId === task.id
          );

          if (["completed", "failed"].includes(attempt?.status)) {
            const key = createHash("sha256")
              .update(task.id)
              .digest("hex");

            const path = join(
              cycleDirectory, "stages", key + "-repair.json"
            );

            if (!existsSync(path)) {
              throw new Error("Missing completed repair evidence");
            }

            const stage = JSON.parse(readFileSync(path, "utf8"));

            if (
              stage.status !== "completed" ||
              stage.result?.taskId !== task.id
            ) {
              throw new Error("Invalid completed repair evidence");
            }
          }
        }

        try {
          const report = await executeAutonomousCycle(
            configuration,
            {
              discover: async () => ({
                ...discovery,
                tasks: selected,
                discovered: selected.length
              })
            }
          );

          for (const task of selected) {
            const receipt = report.repairs.find(
              item => item.taskId === task.id
            );

            const attempt = ledger.snapshot().attempts.find(
              item => item.taskId === task.id
            );

            if (attempt?.status === "reserved") {
              ledger.complete(
                task.id,
                receipt?.status === "awaiting_verification"
                  ? "completed"
                  : "failed"
              );
            }
          }

          return {
            ...report,
            totalDiscovered: discovery.discovered,
            selectedForRepair: selected.length,
            mergeAllowed: false
          };
        } catch (error) {
          for (const task of selected) {
            const attempt = ledger.snapshot().attempts.find(
              item => item.taskId === task.id
            );

            if (attempt?.status === "reserved") {
              ledger.complete(task.id, "uncertain");
            }
          }

          throw error;
        }
      }
    }
  );

  const report = existsSync(
    join(cycleDirectory, "checkpoint.json")
  )
    ? await workflow.resume()
    : await workflow.run();

  console.log("CYCLE_STATUS:", report.status);
  console.log("TOTAL_DISCOVERED:", report.totalDiscovered);
  console.log("SELECTED_FOR_REPAIR:", report.selectedForRepair);
  console.log("MERGE_ALLOWED:", report.mergeAllowed);
}

main().catch(() => {
  console.error("CYCLE_FAILED: Evidence preserved.");
  process.exitCode = 1;
});
