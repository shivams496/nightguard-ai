import {
  createStageStore
} from "../../src/services/stage-store.js";

import { appendFileSync } from "node:fs";
import { join } from "node:path";

const [directory, mode] = process.argv.slice(2);

const store = createStageStore(
  join(directory, "stages")
);

function record(stage) {
  appendFileSync(
    join(directory, "effects.jsonl"),
    JSON.stringify({
      stage,
      timestamp: new Date().toISOString()
    }) + "\n"
  );
}

await store.execute("scout", async () => {
  record("scout");
  return { discovered: 1 };
});

await store.execute("repair", async () => {
  record("repair");
  return { repaired: true };
});

if (mode === "crash") {
  process.kill(process.pid, "SIGKILL");
}

await store.execute("verification", async () => {
  record("verification");
  return { testsPassed: true };
});

console.log("STAGE_RECOVERY_COMPLETE");
