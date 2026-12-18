import { setTimeout as sleep } from "node:timers/promises";

export async function retryDiscovery(
  operation,
  {
    maxRetries = 3,
    delayMs = 30000,
    wait = sleep,
    onRetry = () => {}
  } = {}
) {
  if (typeof operation !== "function") {
    throw new Error("Invalid discovery operation");
  }

  if (
    !Number.isInteger(maxRetries) ||
    maxRetries < 0 ||
    !Number.isFinite(delayMs) ||
    delayMs < 0
  ) {
    throw new Error("Invalid retry configuration");
  }

  for (let attempt = 0; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt >= maxRetries) {
        throw error;
      }

      await onRetry({
        timestamp: new Date().toISOString(),
        attempt: attempt + 1,
        maxRetries,
        delayMs
      });

      await wait(delayMs);
    }
  }
}
