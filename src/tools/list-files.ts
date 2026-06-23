import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'
import { resolvePath, resolveOptionalPath } from '../utils/path.js'

export const listFilesTool: ToolDefinition<{ path?: string }> = {
  name: 'list_files',
  description: 'List files in a directory.',
  inputSchema: { type: 'object', properties: { path: { type: 'string' } } },
  schema: z.object({ path: z.string().optional() }),
  async run(input, context) {
    const targetPath = resolveOptionalPath(input.path, context.cwd)
    try {
      const { readdir } = await import('node:fs/promises')
      const entries = await readdir(targetPath, { withFileTypes: true })
      const lines = entries.map(e => (e.isDirectory() ? 'd ' : '- ') + e.name)
      return { ok: true, output: 'Directory: ' + targetPath + '\n' + lines.join('\n') }
    } catch (e) {
      return { ok: false, output: e instanceof Error ? e.message : String(e) }
    }
  },
}

