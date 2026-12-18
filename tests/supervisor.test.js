import test from "node:test";
import assert from "node:assert/strict";

import {
  SubagentSupervisor,
  FileSubagentSessionStore,
  LocalSandbox,
  createShellSubagentProfile
} from "@future-agi/omega-core";

import {
  mkdtemp,
  rm
} from "node:fs/promises";

import { tmpdir } from "node:os";
import { join } from "node:path";

test("Native Omega supervisor executes and persists a session", async () => {
  const root = await mkdtemp(
    join(tmpdir(), "nightguard-supervisor-")
  );

  const storePath = join(root, "sessions.json");

  const supervisor = new SubagentSupervisor({
    store: new FileSubagentSessionStore(storePath)
  });

  try {
    const profile = createShellSubagentProfile({
      id: "nightguard-supervisor-test",
      name: "Supervisor Test",
      command: process.execPath,
      args: [
        "-e",
        "process.stdin.pipe(process.stdout)"
      ],
      timeoutMs: 10000
    });

    const sandbox = new LocalSandbox({
      mode: "local",
      root,
      inheritEnv: false
    });

    const session = await supervisor.start({
      task: "NIGHTGUARD_DELEGATION_READY",
      profile,
      sandbox
    });

    const completed = await supervisor.wait(session.id);

    const persisted =
      await new FileSubagentSessionStore(storePath).list();

    assert.ok(
      persisted.some(item => item.id === session.id)
    );

    console.log("SESSION STATUS:", completed.status);
    console.log("SESSION FIELDS:", Object.keys(completed));
    console.log(
      "RESULT FIELDS:",
      Object.keys(completed.result ?? {})
    );

    assert.ok(
      JSON.stringify(completed).includes(
        "NIGHTGUARD_DELEGATION_READY"
      )
    );

    console.log("OMEGA SUPERVISOR SESSION VERIFIED");
  } finally {
    await supervisor.dispose();
    await rm(root, {
      recursive: true,
      force: true
    });
  }
});
