import {
  createNightGuardWorkflow
} from "./workflows/nightguard.js";

import {
  existsSync,
  readFileSync,
  realpathSync
} from "node:fs";

import {
  resolve,
  dirname,
  basename
} from "node:path";

import { randomUUID } from "node:crypto";

const repository = "shivams496/nightguard-ai";
const projectKey = "shivams496_nightguard-ai";
const runsRoot = resolve("runs");

try {
  const args = process.argv.slice(2);
  let directory;
  let report;

  if (args[0] === "--resume") {
    if (args.length !== 2) {
      throw new Error("Expected a run directory");
    }

    directory = realpathSync(args[1]);

    if (
      dirname(directory) !== realpathSync(runsRoot) ||
      !/^discovery-[a-f0-9-]{36}$/.test(
        basename(directory)
      )
    ) {
      throw new Error("Invalid run directory");
    }

    const reportPath = resolve(
      directory, "report.json"
    );

    if (existsSync(reportPath)) {
      report = JSON.parse(
        readFileSync(reportPath, "utf8")
      );

      console.log(
        "COMPLETED RUN: Existing report reused"
      );
    } else {
      const workflow =
        createNightGuardWorkflow(directory);

      report = await workflow.resume();

      console.log("WORKFLOW RESUMED");
    }
  } else {
    if (args.length !== 0) {
      throw new Error("Unsupported arguments");
    }

    directory = resolve(
      runsRoot,
      `discovery-${randomUUID()}`
    );

    const workflow =
      createNightGuardWorkflow(directory);

    report = await workflow.run(
      repository,
      projectKey
    );
  }

  console.log(JSON.stringify(report, null, 2));

  console.log(
    `Report saved: ${directory}/report.json`
  );
} catch {
  console.error("NightGuard workflow failed.");
  process.exitCode = 1;
}
