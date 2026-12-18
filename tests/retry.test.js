import test from "node:test";
import assert from "node:assert/strict";
import { retryDiscovery } from "../src/utils/retry.js";

test("successful discovery does not retry", async () => {
  let calls = 0;

  const result = await retryDiscovery(async () => {
    calls++;
    return "connected";
  });

  assert.equal(result, "connected");
  assert.equal(calls, 1);
});

test("discovery recovers after temporary network failure", async () => {
  let calls = 0;
  const events = [];

  const result = await retryDiscovery(async () => {
    calls++;

    if (calls < 3) {
      throw new Error("Network unavailable");
    }

    return "reconnected";
  }, {
    maxRetries: 3,
    wait: async () => {},
    onRetry: event => events.push(event)
  });

  assert.equal(result, "reconnected");
  assert.equal(calls, 3);
  assert.equal(events.length, 2);
});

test("persistent failure respects retry budget", async () => {
  let calls = 0;

  await assert.rejects(
    retryDiscovery(async () => {
      calls++;
      throw new Error("Network unavailable");
    }, {
      maxRetries: 3,
      wait: async () => {}
    }),
    /Network unavailable/
  );

  assert.equal(calls, 4);
});

test("invalid retry configuration is rejected", async () => {
  await assert.rejects(
    retryDiscovery(async () => {}, {
      maxRetries: -1
    }),
    /Invalid retry configuration/
  );
});
