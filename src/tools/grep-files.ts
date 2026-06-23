import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'
import { resolvePath, resolveOptionalPath } from '../utils/path.js'

export const grepFilesTool: ToolDefinition<{ pattern: string; path?: string }> = {
  name: 'grep_files',
  description: 'Search for a pattern in files.',
  inputSchema: { type: 'object', properties: { pattern: { type: 'string' }, path: { type: 'string' } }, required: ['pattern'] },
  schema: z.object({ pattern: z.string(), path: z.string().optional() }),
  async run(input, context) {
    const searchPath = resolveOptionalPath(input.path, context.cwd)
    try {
      const { execSync } = await import('node:child_process')
      const isWindows = process.platform === 'win32'
      const cmd = isWindows
        ? 'findstr /s /n /c:' + JSON.stringify(input.pattern) + ' ' + searchPath + '\\*.*'
        : 'grep -rn --binary-files=without-match ' + JSON.stringify(input.pattern) + ' ' + searchPath
      const result = execSync(cmd, { encoding: 'utf8', timeout: 10000 })
      const lines = result.trim().split('\n').filter(Boolean)
      if (lines.length === 0) return { ok: true, output: 'No matches found.' }
      const truncated = lines.slice(0, 200)
      const suffix = lines.length > 200 ? '\n... (' + (lines.length - 200) + ' more matches)' : ''
      return { ok: true, output: truncated.join('\n') + suffix }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (msg.includes('no results')) return { ok: true, output: 'No matches found.' }
      return { ok: false, output: msg }
    }
  },
}
