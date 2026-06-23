import type { ToolRegistry } from './tool.js'
import type { ChatMessage, CompressionResult, ModelAdapter } from './types.js'
import type { PermissionManager } from './permissions.js'
import { microcompact } from './compact/microcompact.js'
import { applyContextCollapseIfNeeded, createContextCollapseState, type ContextCollapseResult, type ContextCollapseState } from './compact/context-collapse.js'
import { snipCompactConversation, type SnipCompactResult } from './compact/snipCompact.js'
import { computeContextStats } from './utils/token-estimator.js'
import { applyToolResultBudget, createContentReplacementState, replaceLargeToolResult, type ContentReplacementState, type PendingToolResult } from './utils/tool-result-storage.js'

function isEmptyAssistantResponse(content: string): boolean {
  return content.trim().length === 0
}

export async function runAgentTurn(args: {
  model: ModelAdapter
  tools: ToolRegistry
  messages: ChatMessage[]
  cwd: string
  permissions?: PermissionManager
  maxSteps?: number
  modelName?: string
  onToolStart?: (toolName: string, input: unknown) => void
  onToolResult?: (toolName: string, output: string, isError: boolean) => void
  onAssistantMessage?: (content: string, metadata?: { final?: boolean }) => void
  onProgressMessage?: (content: string) => void
  onToken?: (token: string) => void
  onAutoCompact?: (result: CompressionResult) => void | Promise<void>
  onSnipCompact?: (result: SnipCompactResult) => void | Promise<void>
  onContextCollapse?: (result: ContextCollapseResult) => void | Promise<void>
  onContextStats?: (stats: import('./utils/token-estimator.js').ContextStats) => void
  contentReplacementState?: ContentReplacementState
  contextCollapseState?: ContextCollapseState
}): Promise<ChatMessage[]> {
  const maxSteps = args.maxSteps ?? 50
  const modelName = args.modelName ?? ''
  let messages = args.messages
  let sawToolResultThisTurn = false
  let toolErrorCount = 0
  let emptyResponseRetryCount = 0
  const contentReplacementState = args.contentReplacementState ?? createContentReplacementState()
  let contextCollapseState = args.contextCollapseState ?? createContextCollapseState()

  const pushContinuationPrompt = (content: string) => {
    messages = [...messages, { role: 'user' as const, content }]
  }

  for (let step = 0; step < maxSteps; step++) {
    let modelMessages = messages

    if (modelName) {
      const snipResult = await snipCompactConversation({ messages, contextStats: null as any, modelContextWindow: 100000 })
      if (snipResult.didSnip) {
        messages = snipResult.messages
        await args.onSnipCompact?.(snipResult)
      }
      messages = microcompact(messages, modelName)
      const collapseResult = await applyContextCollapseIfNeeded(messages, modelName, args.model, contextCollapseState)
      modelMessages = collapseResult.messages
      if (collapseResult.collapsed) {
        contextCollapseState = collapseResult.state
        await args.onContextCollapse?.(collapseResult)
      }
    }

    if (step === 0 && modelName) {
      const stats = computeContextStats(modelMessages, modelName)
      args.onContextStats?.(stats)
      if (stats.warningLevel === 'critical' || stats.warningLevel === 'blocked') {
        const { autoCompact } = await import('./compact/auto-compact.js')
        const result = await autoCompact(modelMessages, modelName, args.model)
        if (result) {
          messages = result.messages
          modelMessages = messages
          contextCollapseState = createContextCollapseState()
          await args.onAutoCompact?.(result)
        }
      }
    }

    const next = args.onToken && args.model.nextStream
      ? await args.model.nextStream(modelMessages, { onToken: args.onToken })
      : await args.model.next(modelMessages)

    if (next.type === 'assistant') {
      const isEmpty = isEmptyAssistantResponse(next.content)
      if (!isEmpty && next.kind === 'progress') {
        args.onProgressMessage?.(next.content)
        messages = [...messages, { role: 'assistant_progress' as const, content: next.content }]
        const continuation = sawToolResultThisTurn
          ? toolErrorCount > 0
            ? 'Some tools returned errors. Try alternative approaches, check file paths, verify the command syntax, or read relevant files before retrying. Respond with the next concrete action.'
            : 'Tools executed successfully. Continue with the next logical step: more tool calls, code changes, or an explicit <final> answer if the task is complete.'
          : 'Continue immediately from your progress update with concrete tool calls or an explicit <final> answer only if the task is complete.'
        pushContinuationPrompt(continuation)
        continue
      }

      if (isEmpty && emptyResponseRetryCount < 2) {
        emptyResponseRetryCount++
        pushContinuationPrompt(sawToolResultThisTurn
          ? 'Your last response was empty after tools returned errors. Try a different approach, use simpler commands, or check file paths. Continue.'
          : 'Your last response was empty. Try a different approach: use simpler commands, read relevant files first, or check paths. Continue with concrete tool calls or an explicit <final> answer.')
        continue
      }

      if (isEmpty) {
        const fallback = sawToolResultThisTurn
          ? 'Tool execution completed but model returned empty response. Stopping turn.'
          : 'Model returned empty response. Stopping turn.'
        args.onAssistantMessage?.(fallback, { final: true })
        return [...messages, { role: 'assistant' as const, content: fallback }]
      }

      args.onAssistantMessage?.(next.content, { final: true })
      return [...messages, { role: 'assistant' as const, content: next.content, providerUsage: next.usage }]
    }

    if (next.content) {
      if (next.contentKind === 'progress') {
        args.onProgressMessage?.(next.content)
        messages = [...messages, { role: 'assistant_progress' as const, content: next.content }]
        pushContinuationPrompt('Continue immediately from your <progress> update with concrete tool calls.')
      } else {
        args.onAssistantMessage?.(next.content)
        messages = [...messages, { role: 'assistant' as const, content: next.content }]
      }
    }

    if (!next.calls || next.calls.length === 0) {
      if (next.content && next.contentKind !== 'progress') return messages
      continue
    }

    const executedResults: Array<{
      call: (typeof next.calls)[number]
      result: Awaited<ReturnType<ToolRegistry['execute']>>
    }> = []

    for (const call of next.calls) {
      args.onToolStart?.(call.toolName, call.input)
      const result = await args.tools.execute(call.toolName, call.input, { cwd: args.cwd, permissions: args.permissions })
      sawToolResultThisTurn = true
      if (!result.ok) toolErrorCount++
      args.onToolResult?.(call.toolName, result.output, !result.ok)
      executedResults.push({ call, result })
    }

    messages = [...messages]
    for (const er of executedResults) {
      messages.push({
        role: 'assistant_tool_call' as const, toolUseId: er.call.id, toolName: er.call.toolName, input: er.call.input,
      })
    }
    for (const er of executedResults) {
      messages.push({
        role: 'tool_result' as const, toolUseId: er.call.id, toolName: er.call.toolName,
        content: er.result.output, isError: !er.result.ok,
      })
    }

    const awaitUserEntry = executedResults.find(er => er.result.awaitUser)
    if (awaitUserEntry) {
      const question = awaitUserEntry.result.output.trim()
      if (question) {
        args.onAssistantMessage?.(question)
        return [...messages, { role: 'assistant' as const, content: question }]
      }
      return messages
    }
  }

  const maxStepContent = 'Reached maximum tool step limit, stopping current turn.'
  args.onAssistantMessage?.(maxStepContent, { final: true })
  return [...messages, { role: 'assistant' as const, content: maxStepContent }]
}
