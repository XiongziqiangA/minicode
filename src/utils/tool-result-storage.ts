export type ContentReplacementState = {
  pendingReplacements: Map<string, string>
  largeToolResultIds: Set<string>
  budgetExceededIds: Set<string>
}

export type PendingToolResult = {
  role: 'tool_result'
  toolUseId: string
  toolName: string
  content: string
  isError: boolean
  id?: string
}

const MAX_RESULT_CHARS = 100_000
const MAX_BUDGET_CHARS = 500_000

export function createContentReplacementState(): ContentReplacementState {
  return {
    pendingReplacements: new Map(),
    largeToolResultIds: new Set(),
    budgetExceededIds: new Set(),
  }
}

export async function replaceLargeToolResult(
  result: PendingToolResult,
  state: ContentReplacementState,
): Promise<PendingToolResult> {
  if (result.content.length > MAX_RESULT_CHARS) {
    state.largeToolResultIds.add(result.toolUseId)
    state.pendingReplacements.set(result.toolUseId, result.content)
    const omitted = result.content.length - MAX_RESULT_CHARS
    return {
      ...result,
      content: result.content.slice(0, MAX_RESULT_CHARS) + '\n... [truncated, ' + omitted + ' chars omitted]',
    }
  }
  return result
}

export async function applyToolResultBudget(
  results: PendingToolResult[],
  state: ContentReplacementState,
): Promise<{ results: PendingToolResult[] }> {
  let total = 0
  const budgeted: PendingToolResult[] = []
  for (const r of results) {
    if (total + r.content.length > MAX_BUDGET_CHARS) {
      const rem = MAX_BUDGET_CHARS - total
      if (rem > 0) {
        budgeted.push({ ...r, content: r.content.slice(0, rem) + '\n... [budget exceeded]' })
        state.budgetExceededIds.add(r.toolUseId)
      }
      break
    }
    budgeted.push(r)
    total += r.content.length
  }
  return { results: budgeted }
}