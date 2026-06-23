import { test } from 'node:test'
import assert from 'node:assert/strict'

test('types are coherent', () => {
  const msg = { role: 'user' as const, content: 'hello' }
  assert.equal(msg.role, 'user')
  assert.equal(msg.content, 'hello')
})

test('zod schema validation works', async () => {
  const { z } = await import('zod')
  const schema = z.object({ path: z.string() })
  assert.ok(schema.safeParse({ path: '/tmp' }).success)
  assert.ok(!schema.safeParse({}).success)
})

test('ToolRegistry can register and execute tools', async () => {
  const { ToolRegistry } = await import('../src/tool.js')
  const { z } = await import('zod')
  const registry = new ToolRegistry([
    {
      name: 'test_tool',
      description: 'Test tool',
      inputSchema: { type: 'object', properties: { msg: { type: 'string' } }, required: ['msg'] },
      schema: z.object({ msg: z.string() }),
      async run(input) { return { ok: true, output: 'echo: ' + input.msg } },
    },
  ])
  const result = await registry.execute('test_tool', { msg: 'hello' }, { cwd: '/tmp' })
  assert.ok(result.ok)
  assert.equal(result.output, 'echo: hello')

  const unknownResult = await registry.execute('nonexistent', {}, { cwd: '/tmp' })
  assert.ok(!unknownResult.ok)
})
