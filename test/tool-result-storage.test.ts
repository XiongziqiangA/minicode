import { test } from "node:test"
import assert from "node:assert/strict"

test("createContentReplacementState returns fresh state", async () => {
  const { createContentReplacementState } = await import("../src/utils/tool-result-storage.js")
  const state = createContentReplacementState()
  assert.ok(state.pendingReplacements instanceof Map)
  assert.ok(state.largeToolResultIds instanceof Set)
  assert.ok(state.budgetExceededIds instanceof Set)
  assert.equal(state.pendingReplacements.size, 0)
})

test("replaceLargeToolResult truncates large outputs", async () => {
  const { replaceLargeToolResult, createContentReplacementState } = await import("../src/utils/tool-result-storage.js")
  const state = createContentReplacementState()
  const large = "x".repeat(200_000)
  const result = await replaceLargeToolResult(
    { role: "tool_result", toolUseId: "t1", toolName: "test", content: large, isError: false },
    state,
  )
  assert.ok(result.content.includes("truncated"))
  assert.ok(result.content.length < large.length)
  assert.ok(state.largeToolResultIds.has("t1"))
})

test("replaceLargeToolResult passes through small outputs", async () => {
  const { replaceLargeToolResult, createContentReplacementState } = await import("../src/utils/tool-result-storage.js")
  const state = createContentReplacementState()
  const small = "small output"
  const result = await replaceLargeToolResult(
    { role: "tool_result", toolUseId: "t2", toolName: "test", content: small, isError: false },
    state,
  )
  assert.equal(result.content, small)
})

test("applyToolResultBudget enforces total limit", async () => {
  const { applyToolResultBudget, createContentReplacementState } = await import("../src/utils/tool-result-storage.js")
  const state = createContentReplacementState()
  const results = Array.from({ length: 10 }, (_, i) => ({
    role: "tool_result" as const, toolUseId: "t" + i, toolName: "test",
    content: "x".repeat(90_000), isError: false,
  }))
  const budgeted = await applyToolResultBudget(results, state)
  // Should truncate to fit within ~500K budget
  assert.ok(budgeted.results.length < results.length)
  assert.ok(state.budgetExceededIds.size > 0)
})
