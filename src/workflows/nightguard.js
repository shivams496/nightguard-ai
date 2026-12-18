import {
  AgentWorkflowRunner,
  FileOmegaDurableTaskJournalStore,
  setDefaultToolJournal,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep
} from "@future-agi/omega-core";

import {
  mkdirSync,
  writeFileSync,
  renameSync,
  appendFileSync,
  readFileSync
} from "node:fs";

import { join } from "node:path";
import { randomUUID } from "node:crypto";

import {
  discoverTasks
} from "../agents/discovery.js";

import {
  generateMorningReport
} from "../utils/report.js";

export function createNightGuardWorkflow(
  directory,
  { discover = discoverTasks } = {}
) {
  mkdirSync(directory, {
    recursive: true,
    mode: 0o700
  });

  const checkpointPath = join(
    directory, "checkpoint.json"
  );

  const runIdPath = join(directory, "run-id");

  let runId;

  try {
    runId = readFileSync(runIdPath, "utf8").trim();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;

    runId = randomUUID();

    writeFileSync(runIdPath, runId, {
      mode: 0o600,
      flag: "wx"
    });
  }

  setDefaultToolJournal({
    store: new FileOmegaDurableTaskJournalStore(
      join(directory, "journal.json")
    ),
    runId
  });

  const tools = new ToolRegistry();

  tools.register(tool({
    name: "discover_issues",
    description: "Discover GitHub and SonarQube issues.",
    inputSchema: {
      repository: "string",
      projectKey: "string"
    },
    execute: ({ repository, projectKey }) =>
      discover(repository, projectKey)
  }));

  tools.register(tool({
    name: "generate_report",
    description: "Generate a factual discovery report.",
    inputSchema: {
      discoveryJson: "string"
    },
    execute: ({ discoveryJson }) => {
      const discovery =
        typeof discoveryJson === "string"
          ? JSON.parse(discoveryJson)
          : discoveryJson;

      return generateMorningReport({ discovery });
    }
  }));

  const runtime = new OmegaRuntime({
    tools,
    providers: new ProviderRegistry()
  });

  const workflow = defineWorkflow({
    id: "nightguard-discovery",
    name: "NightGuard Discovery Workflow",
    steps: [
      inputStep(),

      toolStep("discover", "discover_issues", {
        arguments: {
          repository: "{{input.repository}}",
          projectKey: "{{input.projectKey}}"
        }
      }),

      outputStep("final", {
        inputFrom: "nodes.discover.content"
      })
    ]
  }).workflow;

  const runner = new AgentWorkflowRunner({
    runtime,
    agents: [],
    onEvent: event => {
      if (event.kind !== "workflow.checkpointed") {
        return;
      }

      writeFileSync(
        checkpointPath + ".tmp",
        JSON.stringify({
          workflowRunId: event.workflowRunId,
          checkpoint: event.checkpoint
        }, null, 2),
        { mode: 0o600 }
      );

      renameSync(
        checkpointPath + ".tmp",
        checkpointPath
      );

      appendFileSync(
        join(directory, "events.jsonl"),
        JSON.stringify({
          timestamp: new Date().toISOString(),
          event: event.kind,
          runId,
          completed: event.checkpoint.completedNodeIds,
          next: event.checkpoint.nextNodeIds
        }) + "\n",
        { mode: 0o600 }
      );
    }
  });

  function saveReport(result) {
    const report = generateMorningReport({
      discovery: result.output
    });

    const path = join(directory, "report.json");

    writeFileSync(
      path + ".tmp",
      JSON.stringify(report, null, 2),
      { mode: 0o600 }
    );

    renameSync(path + ".tmp", path);

    return report;
  }

  return {
    async run(repository, projectKey) {
      const result = await runner.run(workflow, {
        input: { repository, projectKey }
      });

      return saveReport(result);
    },

    async resume() {
      const { checkpoint } = JSON.parse(
        readFileSync(checkpointPath, "utf8")
      );

      const result = await runner.resume(
        workflow,
        { input: checkpoint.state.input },
        { checkpoint }
      );

      return saveReport(result);
    }
  };
}
