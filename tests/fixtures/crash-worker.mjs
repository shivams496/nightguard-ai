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
  writeFileSync,
  readFileSync,
  appendFileSync,
  renameSync
} from "node:fs";

import { join } from "node:path";

const [directory, mode] = process.argv.slice(2);
const checkpointPath = join(directory, "checkpoint.json");
const effectsPath = join(directory, "effects.jsonl");

setDefaultToolJournal({
  store: new FileOmegaDurableTaskJournalStore(
    join(directory, "journal.json")
  ),
  runId: "crash-recovery-test"
});

const record = (stage) => {
  appendFileSync(effectsPath, JSON.stringify({
    stage,
    timestamp: new Date().toISOString()
  }) + "\n");
};

const tools = new ToolRegistry();

tools.register(tool({
  name: "discover",
  description: "Discover a test issue.",
  inputSchema: { repository: "string" },
  execute: ({ repository }) => {
    record("discover");
    return { repository, issue: "TEST-001" };
  }
}));

tools.register(tool({
  name: "repair_fixture",
  description: "Create a simulated repair receipt.",
  inputSchema: { issue: "string" },
  execute: ({ issue }) => {
    record("repair");
    return { issue, repaired: true };
  }
}));

tools.register(tool({
  name: "verify_fixture",
  description: "Verify the simulated repair.",
  inputSchema: { issue: "string" },
  execute: ({ issue }) => {
    record("verify");
    return { issue, verified: true };
  }
}));

const workflow = defineWorkflow({
  id: "nightguard-crash-test",
  name: "NightGuard Crash Recovery",
  steps: [
    inputStep(),
    toolStep("discover", "discover", {
      arguments: {
        repository: "{{input.repository}}"
      }
    }),
    toolStep("repair", "repair_fixture", {
      arguments: {
        issue: "{{nodes.discover.content.issue}}"
      }
    }),
    toolStep("verify", "verify_fixture", {
      arguments: {
        issue: "{{nodes.repair.content.issue}}"
      }
    }),
    outputStep("final", {
      inputFrom: "nodes.verify.content"
    })
  ]
}).workflow;

const runner = new AgentWorkflowRunner({
  runtime: new OmegaRuntime({
    tools,
    providers: new ProviderRegistry()
  }),
  agents: [],
  onEvent: async (event) => {
    if (event.kind !== "workflow.checkpointed") return;

    writeFileSync(
      checkpointPath + ".tmp",
      JSON.stringify(event.checkpoint)
    );

    renameSync(
      checkpointPath + ".tmp",
      checkpointPath
    );

    if (
      mode === "crash" &&
      event.checkpoint.completedNodeIds.includes("repair")
    ) {
      process.kill(process.pid, "SIGKILL");
    }
  }
});

let result;

if (mode === "resume") {
  const checkpoint = JSON.parse(
    readFileSync(checkpointPath, "utf8")
  );

  result = await runner.resume(
    workflow,
    { input: checkpoint.state.input },
    { checkpoint }
  );
} else {
  result = await runner.run(workflow, {
    input: { repository: "test-repository" }
  });
}

console.log(JSON.stringify(result.output));
