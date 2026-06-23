import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'
import { readFile } from 'node:fs/promises'
import { resolvePath, resolveOptionalPath } from '../utils/path.js'

export const readFileTool: ToolDefinition<{ path: string; offset?: number; limit?: number }> = {
  name: 'read_file',
  description: 'Read a file from the filesystem.',
  inputSchema: { type: 'object', properties: { path: { type: 'string' }, offset: { type: 'number' }, limit: { type: 'number' } }, required: ['path'] },
  schema: z.object({ path: z.string(), offset: z.number().optional(), limit: z.number().optional() }),
  async run(input, context) {
    const targetPath = resolvePath(input.path, context.cwd)
    try {
      const content = await readFile(targetPath, 'utf8')
      const offset = input.offset ?? 0
      const limit = input.limit ?? content.length
      const truncated = content.slice(offset, offset + limit)
      const header = 'File: ' + targetPath + (input.offset !== undefined ? ' (offset=' + offset + ')' : '')
      const suffix = offset + limit < content.length ? '\n---TRUNCATED: yes (continue with offset=' + (offset + limit) + ')---' : ''
      return { ok: true, output: header + '\n' + truncated + suffix }
    } catch (e) {
      return { ok: false, output: e instanceof Error ? e.message : String(e) }
    }
  },
}

