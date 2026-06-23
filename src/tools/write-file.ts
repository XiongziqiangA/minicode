import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'
import { writeFile } from 'node:fs/promises'
import { resolvePath, resolveOptionalPath } from '../utils/path.js'

export const writeFileTool: ToolDefinition<{ path: string; content: string }> = {
  name: 'write_file',
  description: 'Write content to a file.',
  inputSchema: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] },
  schema: z.object({ path: z.string(), content: z.string() }),
  async run(input, context) {
    const targetPath = resolvePath(input.path, context.cwd)
    try {
      await writeFile(targetPath, input.content, 'utf8')
      return { ok: true, output: 'Written ' + targetPath + ' (' + input.content.length + ' chars)' }
    } catch (e) {
      return { ok: false, output: e instanceof Error ? e.message : String(e) }
    }
  },
}

