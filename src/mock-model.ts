import type { ChatMessage, ModelAdapter, AgentStep } from './types.js'

export class MockModelAdapter implements ModelAdapter {
  async next(_messages: ChatMessage[]): Promise<AgentStep> {
    return { type: 'assistant', content: 'Mock model: ready.' }
  }
}
