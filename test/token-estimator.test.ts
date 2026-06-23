import { test } from "node:test"
import assert from "node:assert/strict"

test("resolveMaxOutputTokens returns default for known models", async () => {
  const { resolveMaxOutputTokens } = await import("../src/utils/token-estimator.js")
  assert.equal(resolveMaxOutputTokens("claude-3-5-sonnet-20241022"), 8192)
  assert.equal(resolveMaxOutputTokens("deepseek-chat"), 8192)
  assert.equal(resolveMaxOutputTokens("unknown-model"), 8192)
})

test("resolveMaxOutputTokens uses configured value", async () => {
  const { resolveMaxOutputTokens } = await import("../src/utils/token-estimator.js")
  assert.equal(resolveMaxOutputTokens("any-model", 4096), 4096)
})

test("computeContextStats returns stats", async () => {
  const { computeContextStats } = await import("../src/utils/token-estimator.js")
  const stats = computeContextStats([], "test")
  assert.ok(typeof stats.totalTokens === "number")
  assert.equal(stats.messageCount, 0)
  assert.ok(["ok", "critical", "blocked"].includes(stats.warningLevel))
})
