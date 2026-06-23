export function buildAnthropicSnipBoundaryText(): string {
  return '[Snipped earlier conversation context. Continue as before.]'
}

export type SnipCompactResult = {
  didSnip: boolean
  messages: import('../types.js').ChatMessage[]
  removedCount?: number
  boundaryMessage?: import('../types.js').ChatMessage & { role: 'snip_boundary' }
}

export async function snipCompactConversation(_args: {
  messages: import('../types.js').ChatMessage[]
  contextStats: any
  modelContextWindow: number
}): Promise<SnipCompactResult> {
  return { didSnip: false, messages: _args.messages }
}
