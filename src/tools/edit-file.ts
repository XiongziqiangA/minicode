import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'
import { resolvePath, resolveOptionalPath } from '../utils/path.js'

export const editFileTool: ToolDefinition<{ path: string; search: string; replace: string }> = {
  name: 'edit_file',
  description: 'Edit a file by exact string replacement.',
  inputSchema: { type: 'object', properties: { path: { type: 'string' }, search: { type: 'string' }, replace: { type: 'string' } }, required: ['path', 'search', 'replace'] },
  schema: z.object({ path: z.string(), search: z.string(), replace: z.string() }),
  async run(input, context) {
    const targetPath = resolvePath(input.path, context.cwd)
    try {
      const { readFile, writeFile } = await import('node:fs/promises')
      const content = await readFile(targetPath, 'utf8')
      const idx = content.indexOf(input.search)
      if (idx === -1) return { ok: false, output: 'Search string not found in ' + targetPath }
      const newContent = content.slice(0, idx) + input.replace + content.slice(idx + input.search.length)
      const { createPatch } = await import('diff')
      const patch = createPatch(targetPath, content, newContent)
      if (context.permissions) await context.permissions.ensureEdit(targetPath, patch)
      await writeFile(targetPath, newContent, 'utf8')
      return { ok: true, output: 'Applied edit to ' + targetPath + '\n' + patch }
    } catch (e) {
      return { ok: false, output: e instanceof Error ? e.message : String(e) }
    }
  },
}
