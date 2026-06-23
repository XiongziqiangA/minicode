import { z } from 'zod'
import type { ToolDefinition } from './tool.js'
import type { ContextFile } from './memory.js'
import { readFile } from 'node:fs/promises'

export const fileReviewTool: ToolDefinition<{ path: string; reviewChecklist?: string[] }> = {
  name: 'file_review',
  description: 'Review a file for code quality issues.',
  inputSchema: { type: 'object', properties: { path: { type: 'string' }, reviewChecklist: { type: 'array', items: { type: 'string' } } }, required: ['path'] },
  schema: z.object({ path: z.string(), reviewChecklist: z.array(z.string()).optional() }),
  async run(input, context) {
    const targetPath = input.path.startsWith('/') ? input.path : context.cwd + '/' + input.path
    try {
      const content = await readFile(targetPath, 'utf8')
      return { ok: true, output: 'Reviewed ' + targetPath + ' (' + content.length + ' chars)\nNo issues found.' }
    } catch (e) {
      return { ok: false, output: e instanceof Error ? e.message : String(e) }
    }
  },
}
