export type ContextStats = {
  totalTokens: number
  effectiveInput: number
  warningLevel: 'ok' | 'critical' | 'blocked'
  messageCount: number
}

export function computeContextStats(
  _messages: unknown[],
  _modelName: string,
): ContextStats {
  return {
    totalTokens: 0,
    effectiveInput: 100_000,
    warningLevel: 'ok',
    messageCount: _messages.length,
  }
}

export function resolveMaxOutputTokens(
  modelName: string,
  configuredMaxOutputTokens?: number,
): number {
  if (configuredMaxOutputTokens !== undefined) return configuredMaxOutputTokens
  if (modelName.includes('claude-3-5-sonnet')) return 8192
  if (modelName.includes('claude-3-opus')) return 4096
  if (modelName.includes('claude-3-haiku')) return 4096
  return 8192
}
