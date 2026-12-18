import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync
} from "node:fs";
import { join } from "node:path";

export function createStageStore(directory) {
  mkdirSync(directory, {
    recursive: true,
    mode: 0o700
  });

  function save(path, record) {
    writeFileSync(
      path + ".tmp",
      JSON.stringify(record, null, 2),
      { mode: 0o600 }
    );

    renameSync(path + ".tmp", path);
  }

  return {
    async execute(
      name,
      operation,
      { repeatable = false } = {}
    ) {
      if (!/^[a-zA-Z0-9_-]+$/.test(name)) {
        throw new Error("Invalid stage name");
      }

      const path = join(directory, name + ".json");

      if (existsSync(path)) {
        const previous = JSON.parse(
          readFileSync(path, "utf8")
        );

        if (previous.status === "completed") {
          return previous.result;
        }

        if (!repeatable) {
          throw new Error(
            "Interrupted stage requires reconciliation"
          );
        }
      }

      const startedAt = new Date().toISOString();

      save(path, {
        name,
        status: "running",
        startedAt
      });

      try {
        const result = await operation();

        if (result === undefined) {
          throw new Error("Stage returned no evidence");
        }

        save(path, {
          name,
          status: "completed",
          startedAt,
          completedAt: new Date().toISOString(),
          result
        });

        return result;
      } catch (error) {
        save(path, {
          name,
          status: "failed",
          startedAt,
          failedAt: new Date().toISOString(),
          requiresReview: !repeatable
        });

        throw error;
      }
    }
  };
}
