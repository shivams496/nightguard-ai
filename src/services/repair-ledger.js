import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync
} from "node:fs";
import { join } from "node:path";

export function createRepairLedger(directory, maxRepairs = 3) {
  if (!Number.isInteger(maxRepairs) || maxRepairs < 0) {
    throw new Error("Invalid repair budget");
  }

  mkdirSync(directory, {
    recursive: true,
    mode: 0o700
  });

  const path = join(directory, "repair-ledger.json");

  function load() {
    if (!existsSync(path)) {
      return { attempts: [] };
    }

    return JSON.parse(readFileSync(path, "utf8"));
  }

  function save(state) {
    writeFileSync(
      path + ".tmp",
      JSON.stringify(state, null, 2),
      { mode: 0o600 }
    );

    renameSync(path + ".tmp", path);
  }

  return {
    reserve(taskId, cycleId = null) {
      if (typeof taskId !== "string" || !taskId.trim()) {
        throw new Error("Invalid task identifier");
      }

      const state = load();

      if (state.attempts.some(item => item.taskId === taskId)) {
        return false;
      }

      if (state.attempts.length >= maxRepairs) {
        return false;
      }

      state.attempts.push({
        taskId,
        cycleId,
        status: "reserved",
        reservedAt: new Date().toISOString()
      });

      save(state);
      return true;
    },

    owns(taskId, cycleId) {
      if (typeof cycleId !== "string" || !cycleId) {
        return false;
      }

      return load().attempts.some(item =>
        item.taskId === taskId &&
        item.cycleId === cycleId &&
        ["reserved", "completed", "failed"].includes(item.status)
      );
    },

    complete(taskId, status) {
      const state = load();
      const attempt = state.attempts.find(
        item => item.taskId === taskId
      );

      if (!attempt || attempt.status !== "reserved") {
        throw new Error("Invalid repair completion");
      }

      if (!["completed", "failed", "uncertain"].includes(status)) {
        throw new Error("Invalid repair status");
      }

      attempt.status = status;
      attempt.completedAt = new Date().toISOString();

      save(state);
    },

    snapshot() {
      return load();
    }
  };
}
