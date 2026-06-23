import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'
import { resolvePath, resolveOptionalPath } from '../utils/path.js'

export const patchFileTool: ToolDefinition<{ path: string; replacements: Array<{ search: string; replace: string }> }> = {
  name: 'patch_file',
  description: 'Apply multiple search/replace replacements to one file.',
  inputSchema: { type: 'object', properties: { path: { type: 'string' }, replacements: { type: 'array', items: { type: 'object', properties: { search: { type: 'string' }, replace: { type: 'string' } }, required: ['search', 'replace'] } } }, required: ['path', 'replacements'] },
  schema: z.object({ path: z.string(), replacements: z.array(z.object({ search: z.string(), replace: z.string() })) }),
  async run(input, context) {
    const targetPath = resolvePath(input.path, context.cwd)
    try {
      const { readFile, writeFile } = await import('node:fs/promises')
      let content = await readFile(targetPath, 'utf8')
      const oldContent = content
      for (const r of input.replacements) {
        const idx = content.indexOf(r.search)
        if (idx === -1) return { ok: false, output: 'Search string not found: ' + r.search.slice(0, 50) }
        content = content.slice(0, idx) + r.replace + content.slice(idx + r.search.length)
      }
      const { createPatch } = await import('diff')
      const patch = createPatch(targetPath, oldContent, content)
      if (context.permissions) await context.permissions.ensureEdit(targetPath, patch)
      await writeFile(targetPath, content, 'utf8')
      return { ok: true, output: 'Applied ' + input.replacements.length + ' replacement(s) to ' + targetPath + '\n' + patch }
    } catch (e) {
      return { ok: false, output: e instanceof Error ? e.message : String(e) }
    }
  },
}
