import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'
import { resolvePath, resolveOptionalPath } from '../utils/path.js'

export const modifyFileTool: ToolDefinition<{ path: string; content: string }> = {
  name: 'modify_file',
  description: 'Replace a file with new content, showing a diff preview.',
  inputSchema: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] },
  schema: z.object({ path: z.string(), content: z.string() }),
  async run(input, context) {
    const targetPath = resolvePath(input.path, context.cwd)
    try {
      const { readFile, writeFile } = await import('node:fs/promises')
      let oldContent = ''
      try { oldContent = await readFile(targetPath, 'utf8') } catch {}
      const { createPatch } = await import('diff')
      const patch = createPatch(targetPath, oldContent, input.content)
      if (context.permissions) await context.permissions.ensureEdit(targetPath, patch)
      await writeFile(targetPath, input.content, 'utf8')
      return { ok: true, output: 'Applied changes to ' + targetPath + '\n' + patch }
    } catch (e) {
      return { ok: false, output: e instanceof Error ? e.message : String(e) }
    }
  },
}
