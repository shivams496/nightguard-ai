import {
  SubagentSupervisor,
  FileSubagentSessionStore,
  LocalSandbox,
  createShellSubagentProfile
} from "@future-agi/omega-core";

import { mkdir } from "node:fs/promises";
import { resolve, isAbsolute, join } from "node:path";
import {
  buildTirionArgs,
  buildRepairPrompt
} from "./tirion.js";

export async function delegateToTirion(
  task,
  workspace,
  {
    directory,
    liveEnabled = false
  } = {}
) {
  if (liveEnabled !== true) {
    throw new Error("Live delegation is disabled");
  }

  if (task?.repairAuthorized !== true) {
    throw new Error("Repair is not authorized");
  }

  if (!isAbsolute(workspace) || !directory) {
    throw new Error("Invalid delegation configuration");
  }

  const storePath = resolve(directory);

  await mkdir(storePath, {
    recursive: true,
    mode: 0o700
  });

  const args = buildTirionArgs(task, workspace);

  // Omega supplies the task through standard input.
  args[args.length - 1] = "-";

  const profile = createShellSubagentProfile({
    id: "nightguard-tirion",
    name: "Tirion Repair Subagent",
    command: "tirion",
    args,
    timeoutMs: 330000
  });

  const sandbox = new LocalSandbox({
    mode: "local",
    root: workspace,
    inheritEnv: false
  });

  const supervisor = new SubagentSupervisor({
    store: new FileSubagentSessionStore(join(storePath, "sessions.json"))
  });

  try {
    const session = await supervisor.start({
      task: buildRepairPrompt(task),
      profile,
      sandbox
    });

    const result = await supervisor.wait(session.id);

    if (
      result.status !== "succeeded" ||
      result.result?.status !== "succeeded" ||
      result.result?.exitCode !== 0 ||
      result.result?.timedOut ||
      result.result?.cancelled
    ) {
      throw new Error("Delegated Tirion execution failed");
    }

    return {
      engine: "tirion",
      supervisor: "omega",
      taskId: task.id,
      sessionId: session.id,
      result,
      verified: false,
      mergeAllowed: false
    };
  } finally {
    await supervisor.dispose();
  }
}
