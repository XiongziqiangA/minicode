import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'

export const webSearchTool: ToolDefinition<{ query: string }> = {
  name: 'web_search',
  description: 'Search the web for information.',
  inputSchema: { type: 'object', properties: { query: { type: 'string' } }, required: ['query'] },
  schema: z.object({ query: z.string() }),
  async run(input) {
    try {
      const encoded = encodeURIComponent(input.query)
      const url = 'https://html.duckduckgo.com/html/?q=' + encoded
      const response = await fetch(url, { signal: AbortSignal.timeout(10000) })
      const html = await response.text()
      return { ok: true, output: 'Search results for: ' + input.query + '\n(HTML response omitted, use web_fetch for full content)' }
    } catch (e) {
      return { ok: false, output: e instanceof Error ? e.message : String(e) }
    }
  },
}
