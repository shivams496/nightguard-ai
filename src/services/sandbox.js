import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { realpath, stat } from "node:fs/promises";
import { isAbsolute } from "node:path";

const execute = promisify(execFile);

export function buildSandboxArgs(workspace, nodeBinary) {
  if (!isAbsolute(workspace) ||
      !isAbsolute(nodeBinary) ||
      workspace === "/") {
    throw new Error("Invalid sandbox paths");
  }

  return [
    "--unshare-all",
    "--unshare-user",
    "--disable-userns",
    "--die-with-parent",
    "--new-session",
    "--ro-bind", "/usr", "/usr",
    "--ro-bind", "/lib", "/lib",
    "--ro-bind", "/lib64", "/lib64",
    "--dir", "/runtime",
    "--ro-bind", nodeBinary, "/runtime/node",
    "--ro-bind", workspace, "/workspace",
    "--proc", "/proc",
    "--dev", "/dev",
    "--tmpfs", "/tmp",
    "--tmpfs", "/home",
    "--clearenv",
    "--setenv", "PATH", "/runtime:/usr/bin:/bin",
    "--setenv", "HOME", "/tmp",
    "--chdir", "/workspace",
    "/usr/bin/prlimit",
    "--cpu=60:60",
    "--as=4294967296:4294967296",
    "--fsize=16777216:16777216",
    "--nofile=256:256",
    "--",
    "/runtime/node",
    "--test",
    "--test-concurrency=1",
    "--test-reporter=tap"
  ];
}

export async function runCandidateTests(
  workspace,
  {
    enabled = false,
    run = execute
  } = {}
) {
  if (enabled !== true) {
    throw new Error("Sandbox testing is disabled");
  }

  const root = await realpath(workspace);

  if (
    !/^\/tmp\/nightguard-repair-[A-Za-z0-9]+\/workspace$/
      .test(root)
  ) {
    throw new Error("Unauthorized candidate workspace");
  }

  if (!(await stat(root)).isDirectory()) {
    throw new Error("Invalid workspace");
  }

  const nodeBinary = await realpath(process.execPath);
  const args = buildSandboxArgs(root, nodeBinary);
  const startedAt = new Date().toISOString();

  try {
    const { stdout } = await run("/usr/bin/bwrap", args, {
      cwd: "/tmp",
      env: { PATH: "/usr/bin:/bin" },
      timeout: 120000,
      maxBuffer: 2 * 1024 * 1024
    });

    const count = name => {
      const matches = [...stdout.matchAll(
        new RegExp("^# " + name + " (\\d+)\\s*$", "gm")
      )];

      return matches.length === 1
        ? Number(matches[0][1])
        : null;
    };

    const total = count("tests");
    const passed = count("pass");
    const failed = count("fail");
    const skipped = count("skipped");
    const cancelled = count("cancelled");
    const todo = count("todo");

    if (
      !Number.isSafeInteger(total) ||
      total < 1 ||
      passed !== total ||
      failed !== 0 ||
      skipped !== 0 ||
      cancelled !== 0 ||
      todo !== 0
    ) {
      throw new Error("Incomplete test evidence");
    }

    return {
      engine: "bubblewrap",
      totalTests: total,
      passedTests: passed,
      failedTests: failed,
      status: "tests_passed",
      passed: true,
      startedAt,
      completedAt: new Date().toISOString()
    };
  } catch {
    return {
      engine: "bubblewrap",
      status: "tests_or_sandbox_failed",
      passed: false,
      startedAt,
      completedAt: new Date().toISOString()
    };
  }
}
