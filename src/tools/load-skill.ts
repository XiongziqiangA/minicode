import { z } from 'zod'
import type { ToolDefinition } from '../tool.js'

export function createLoadSkillTool(_cwd: string): ToolDefinition<{ name: string }> {
  return {
    name: 'load_skill',
    description: 'Load a skill by name.',
    inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] },
    schema: z.object({ name: z.string() }),
    async run(input) {
      return { ok: true, output: 'Skill loaded: ' + input.name }
    },
  }
}
