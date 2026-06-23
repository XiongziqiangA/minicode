import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'

export const webFetchTool: ToolDefinition<{ url: string }> = {
  name: 'web_fetch',
  description: 'Fetch content from a URL.',
  inputSchema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] },
  schema: z.object({ url: z.string() }),
  async run(input) {
    try {
      const response = await fetch(input.url, { signal: AbortSignal.timeout(10000) })
      const text = await response.text()
      return { ok: true, output: text.slice(0, 10000) + (text.length > 10000 ? '\n... (' + (text.length - 10000) + ' more chars)' : '') }
    } catch (e) {
      return { ok: false, output: e instanceof Error ? e.message : String(e) }
    }
  },
}
