import { test } from "node:test"
import assert from "node:assert/strict"

test("ToolRegistry registers and lists tools", async () => {
  const { ToolRegistry } = await import("../src/tool.js")
  const { z } = await import("zod")
  const registry = new ToolRegistry([
    { name: "a", description: "Tool A", inputSchema: {}, schema: z.object({}), async run() { return { ok: true, output: "a" } } },
    { name: "b", description: "Tool B", inputSchema: {}, schema: z.object({}), async run() { return { ok: true, output: "b" } } },
  ])
  assert.equal(registry.list().length, 2)
  assert.equal(registry.find("a")?.name, "a")
  assert.equal(registry.find("c"), undefined)
})

test("ToolRegistry executes tools with validation", async () => {
  const { ToolRegistry } = await import("../src/tool.js")
  const { z } = await import("zod")
  const registry = new ToolRegistry([
    { name: "echo", description: "Echo", inputSchema: { type: "object", properties: { msg: { type: "string" } }, required: ["msg"] }, schema: z.object({ msg: z.string() }), async run(i) { return { ok: true, output: i.msg } } },
  ])
  const ok = await registry.execute("echo", { msg: "hi" }, { cwd: "/tmp" })
  assert.ok(ok.ok)
  assert.equal(ok.output, "hi")

  const bad = await registry.execute("echo", {}, { cwd: "/tmp" })
  assert.ok(!bad.ok)

  const missing = await registry.execute("nope", {}, { cwd: "/tmp" })
  assert.ok(!missing.ok)
})

test("ToolRegistry handles metadata", async () => {
  const { ToolRegistry } = await import("../src/tool.js")
  const { z } = await import("zod")
  const registry = new ToolRegistry([], { skills: [{ name: "test", description: "t", source: "s" }] })
  assert.equal(registry.getSkills().length, 1)
  assert.equal(registry.getSkills()[0].name, "test")
  assert.equal(registry.getMcpServers().length, 0)
  registry.setMcpServers([{ name: "mcp1", command: "cmd", status: "connected", toolCount: 3 }])
  assert.equal(registry.getMcpServers().length, 1)
})

test("ToolRegistry addTools skips duplicates", async () => {
  const { ToolRegistry } = await import("../src/tool.js")
  const { z } = await import("zod")
  const t1 = { name: "x", description: "x", inputSchema: {}, schema: z.object({}), async run() { return { ok: true, output: "" } } }
  const t2 = { name: "y", description: "y", inputSchema: {}, schema: z.object({}), async run() { return { ok: true, output: "" } } }
  const registry = new ToolRegistry([t1])
  registry.addTools([t1])  // duplicate, should be skipped
  registry.addTools([t2])  // new, should be added
  assert.equal(registry.list().length, 2)
})
