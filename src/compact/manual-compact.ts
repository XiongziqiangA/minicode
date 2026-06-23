import type { ChatMessage, CompressionResult } from '../types.js'
import type { ModelAdapter } from '../types.js'

export async function manualCompact(
  messages: ChatMessage[],
  _modelName: string,
  _model: ModelAdapter,
): Promise<CompressionResult | null> {
  return null
}
