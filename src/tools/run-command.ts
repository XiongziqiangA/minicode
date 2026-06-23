import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'

export const runCommandTool: ToolDefinition<{ command: string; args?: string[]; cwd?: string }> = {
  name: 'run_command',
  description: 'Execute a terminal command.',
  inputSchema: { type: 'object', properties: { command: { type: 'string' }, args: { type: 'array', items: { type: 'string' } }, cwd: { type: 'string' } }, required: ['command'] },
  schema: z.object({ command: z.string(), args: z.array(z.string()).optional(), cwd: z.string().optional() }),
  async run(input, context) {
    const cmdCwd = input.cwd ?? context.cwd
    try {
      if (context.permissions) await context.permissions.ensureCommand(input.command, input.args ?? [], cmdCwd)
      const { execSync } = await import('node:child_process')
      const fullCmd = input.args?.length ? input.command + ' ' + input.args.join(' ') : input.command
      const result = execSync(fullCmd, { cwd: cmdCwd, encoding: 'utf8', timeout: 30000 })
      return { ok: true, output: result.trim() || '(command completed with no output)' }
    } catch (e) {
      const err = e as { stderr?: string; stdout?: string; message?: string }
      const output = err.stderr || err.stdout || err.message || String(e)
      return { ok: false, output: String(output).trim() }
    }
  },
}
