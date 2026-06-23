import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'

export const askUserTool: ToolDefinition<{ question: string }> = {
  name: 'ask_user',
  description: 'Ask the user a question and wait for their response.',
  inputSchema: { type: 'object', properties: { question: { type: 'string' } }, required: ['question'] },
  schema: z.object({ question: z.string() }),
  async run(input) {
    return { ok: true, output: input.question, awaitUser: true }
  },
}
