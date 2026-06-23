import { test } from "node:test"
import assert from "node:assert/strict"

test("SLASH_COMMANDS has expected commands", async () => {
  const { SLASH_COMMANDS } = await import("../src/cli-commands.js")
  const names = SLASH_COMMANDS.map(c => c.name)
  assert.ok(names.includes("/help"))
  assert.ok(names.includes("/tools"))
  assert.ok(names.includes("/exit"))
  assert.ok(names.includes("/init"))
  assert.ok(names.includes("/memory"))
})

test("findMatchingSlashCommands returns matches", async () => {
  const { findMatchingSlashCommands } = await import("../src/cli-commands.js")
  const matches = findMatchingSlashCommands("/he")
  assert.ok(matches.includes("/help"))
})

test("findMatchingSlashCommands returns empty for no match", async () => {
  const { findMatchingSlashCommands } = await import("../src/cli-commands.js")
  assert.equal(findMatchingSlashCommands("/zzzz").length, 0)
})
