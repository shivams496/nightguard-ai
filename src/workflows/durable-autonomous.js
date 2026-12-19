import {
  AgentWorkflowRunner,
  OmegaRuntime,
  ProviderRegistry,
  ToolRegistry,
  FileOmegaDurableTaskJournalStore,
  setDefaultToolJournal,
  defineWorkflow,
  inputStep,
  outputStep,
  tool,
  toolStep
} from "@future-agi/omega-core";

import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  renameSync,
  appendFileSync,
  existsSync
} from "node:fs";

import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { discoverTasks } from "../agents/discovery.js";
import { executeAutonomousCycle } from "./autonomous.js";

export function createDurableAutonomousWorkflow(
  directory,
  config,
  {
    discover = discoverTasks,
    executeCycle = executeAutonomousCycle,
    onCheckpoint = () => {}
  } = {}
) {
  if (config.liveEnabled !== true) {
    throw new Error("Durable execution is disabled");
  }

  mkdirSync(directory, {
    recursive: true,
    mode: 0o700
  });

  const runIdPath = join(directory, "run-id");
  const checkpointPath = join(directory, "checkpoint.json");
  const reportPath = join(directory, "report.json");
  const configPath = join(directory, "config.json");

  function save(path, value) {
    writeFileSync(
      path + ".tmp",
      JSON.stringify(value, null, 2),
      { mode: 0o600 }
    );

    renameSync(path + ".tmp", path);
  }

  const configuration = {
    ...config,
    directory
  };

  if (existsSync(configPath)) {
    const previous = JSON.parse(
      readFileSync(configPath, "utf8")
    );

    if (
      JSON.stringify(previous) !==
      JSON.stringify(configuration)
    ) {
      throw new Error("Run configuration changed");
    }
  } else {
    save(configPath, configuration);
  }

  if (!existsSync(runIdPath)) {
    writeFileSync(runIdPath, randomUUID(), {
      mode: 0o600,
      flag: "wx"
    });
  }

  const runId = readFileSync(
    runIdPath, "utf8"
  ).trim();

  setDefaultToolJournal({
    store: new FileOmegaDurableTaskJournalStore(
      join(directory, "journal.json")
    ),
    runId
  });

  const tools = new ToolRegistry();

  tools.register(tool({
    name: "autonomous_discovery",
    description: "Discover repository issues.",
    inputSchema: {
      repository: "string",
      projectKey: "string"
    },
    execute: async ({ repository, projectKey }) => {
      const discovery = await discover(
        repository, projectKey
      );

      save(
        join(directory, "discovery.json"),
        discovery
      );

      return discovery;
    }
  }));

  tools.register(tool({
    name: "autonomous_execution",
    description: "Execute bounded repair cycle.",
    annotations: {
      readOnly: false,
      idempotent: config.checkpointAwareReplay === true
    },
    inputSchema: {
      repository: "string"
    },
    execute: async ({ repository }) => {
      if (repository !== config.repository) {
        throw new Error("Repository mismatch");
      }

      const discovery = JSON.parse(
        readFileSync(
          join(directory, "discovery.json"),
          "utf8"
        )
      );

      return executeCycle(configuration, {
        discover: async () => discovery
      });
    }
  }));

  const workflow = defineWorkflow({
    id: "nightguard-autonomous-v1",
    name: "NightGuard Durable Autonomous Workflow",
    steps: [
      inputStep(),

      toolStep("discover", "autonomous_discovery", {
        arguments: {
          repository: "{{input.repository}}",
          projectKey: "{{input.projectKey}}"
        }
      }),

      toolStep("execute", "autonomous_execution", {
        arguments: {
          repository: "{{input.repository}}"
        }
      }),

      outputStep("final", {
        inputFrom: "nodes.execute.content"
      })
    ]
  }).workflow;

  const runner = new AgentWorkflowRunner({
    runtime: new OmegaRuntime({
      tools,
      providers: new ProviderRegistry()
    }),
    agents: [],

    onEvent: async event => {
      if (event.kind !== "workflow.checkpointed") {
        return;
      }

      const checkpoint = event.checkpoint;

      save(checkpointPath, checkpoint);

      appendFileSync(
        join(directory, "events.jsonl"),
        JSON.stringify({
          timestamp: new Date().toISOString(),
          runId,
          completed: checkpoint.completedNodeIds,
          next: checkpoint.nextNodeIds
        }) + "\n",
        { mode: 0o600 }
      );

      await onCheckpoint(checkpoint);
    }
  });

  return {
    async run() {
      if (existsSync(checkpointPath)) {
        throw new Error("Existing run must be resumed");
      }

      const result = await runner.run(workflow, {
        input: {
          repository: config.repository,
          projectKey: config.projectKey
        }
      });

      if (
        !result.output ||
        result.output.error ||
        typeof result.output.status !== "string"
      ) {
        throw new Error("Autonomous workflow failed; evidence preserved");
      }

      save(reportPath, result.output);

      return result.output;
    },

    async resume() {
      if (existsSync(reportPath)) {
        return JSON.parse(
          readFileSync(reportPath, "utf8")
        );
      }

      const checkpoint = JSON.parse(
        readFileSync(checkpointPath, "utf8")
      );

      const result = await runner.resume(
        workflow,
        { input: checkpoint.state.input },
        { checkpoint }
      );

      if (
        !result.output ||
        result.output.error ||
        typeof result.output.status !== "string"
      ) {
        throw new Error("Autonomous workflow failed; evidence preserved");
      }

      save(reportPath, result.output);

      return result.output;
    }
  };
}
