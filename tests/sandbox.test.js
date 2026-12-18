import test from "node:test";
import assert from "node:assert/strict";

import {
  buildSandboxArgs,
  runCandidateTests
} from "../src/services/sandbox.js";

const workspace = "/tmp/nightguard-repair-test/workspace";
const nodeBinary = "/opt/node/bin/node";

test("Sandbox isolates user and network namespaces", () => {
  const args = buildSandboxArgs(workspace, nodeBinary);

  assert.ok(args.includes("--unshare-all"));
  assert.ok(args.includes("--unshare-user"));
  assert.ok(args.includes("--disable-userns"));
  assert.ok(args.includes("--clearenv"));
  assert.ok(args.includes("--die-with-parent"));
  assert.equal(args.includes("--share-net"), false);
});

test("Candidate workspace is mounted read-only", () => {
  const args = buildSandboxArgs(workspace, nodeBinary);
  const index = args.indexOf(workspace);

  assert.equal(args[index - 1], "--ro-bind");
  assert.equal(args[index + 1], "/workspace");
  assert.equal(args.includes("--bind"), false);
});

test("Sandbox applies execution resource limits", () => {
  const args = buildSandboxArgs(workspace, nodeBinary);

  assert.ok(args.includes("--cpu=60:60"));
  assert.ok(args.includes("--as=4294967296:4294967296"));
  assert.ok(args.includes("--nofile=256:256"));
});

test("Sandbox rejects invalid paths", () => {
  assert.throws(
    () => buildSandboxArgs("/", nodeBinary),
    /Invalid/
  );

  assert.throws(
    () => buildSandboxArgs("relative", nodeBinary),
    /Invalid/
  );
});

test("Candidate testing is disabled by default", async () => {
  await assert.rejects(
    runCandidateTests(workspace),
    /disabled/
  );
});
