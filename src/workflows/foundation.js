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
  readFileSync,
  appendFileSync
} from "node:fs";

import { join } from "node:path";

export function createFoundation(directory) {
  mkdirSync(directory, { recursive: true });

  setDefaultToolJournal({
    store: new FileOmegaDurableTaskJournalStore(
      join(directory, "tool-journal.json")
    ),
    runId: "nightguard-foundation"
  });

  const tools = new ToolRegistry();

  tools.register(tool({
    name: "inspect_repository",
    description: "Validate repository input.",
    inputSchema: { repository: "string" },
    execute: ({ repository }) => ({
      repository,
      validated: true,
      mode: "foundation-test"
    })
  }));

  const runtime = new OmegaRuntime({
    tools,
    providers: new ProviderRegistry()
  });

  const workflow = defineWorkflow({
    id: "nightguard-foundation",
    name: "NightGuard Foundation",
    steps: [
      inputStep(),
      toolStep("inspect", "inspect_repository", {
        arguments: {
          repository: "{{input.repository}}"
        }
      }),
      outputStep("final", {
        inputFrom: "nodes.inspect.content"
      })
    ]
  }).workflow;

  const runner = new AgentWorkflowRunner({
    runtime,
    agents: [],
    onEvent: (event) => {
      if (event.kind !== "workflow.checkpointed") {
        return;
      }

      const path = join(directory, "checkpoint.json");

      writeFileSync(
        path + ".tmp",
        JSON.stringify({
          workflowRunId: event.workflowRunId,
          checkpoint: event.checkpoint
        }, null, 2),
        { mode: 0o600 }
      );

      renameSync(path + ".tmp", path);

      appendFileSync(
        join(directory, "events.jsonl"),
        JSON.stringify({
          timestamp: new Date().toISOString(),
          event: event.kind,
          completed: event.checkpoint.completedNodeIds,
          next: event.checkpoint.nextNodeIds
        }) + "\n"
      );
    }
  });

  return {
    run: (repository) =>
      runner.run(workflow, {
        input: { repository }
      }),

    resume: () => {
      const { checkpoint } = JSON.parse(
        readFileSync(
          join(directory, "checkpoint.json"),
          "utf8"
        )
      );

      return runner.resume(
        workflow,
        { input: checkpoint.state.input },
        { checkpoint }
      );
    }
  };
}
