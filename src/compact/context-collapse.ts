import type { ChatMessage } from '../types.js'
import type { ModelAdapter } from '../types.js'

export type CollapseSpan = { id: string; status: string; tokensBefore: number; tokensAfter: number }

export type ContextCollapseState = {
  spans: CollapseSpan[]
  enabled: boolean
  consecutiveFailures: number
}

export type ContextCollapseResult = {
  messages: ChatMessage[]
  collapsed: boolean
  spans: CollapseSpan[]
  state: ContextCollapseState
}

export function createContextCollapseState(): ContextCollapseState {
  return { spans: [], enabled: true, consecutiveFailures: 0 }
}

export async function applyContextCollapseIfNeeded(
  messages: ChatMessage[],
  _modelName: string,
  _model: ModelAdapter,
  state: ContextCollapseState,
  options?: { utilizationThreshold?: number; reason?: string },
): Promise<ContextCollapseResult> {
  return { messages, collapsed: false, spans: state.spans, state }
}
