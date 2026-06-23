import crypto from 'node:crypto'
import process from 'node:process'
import { spawn } from 'node:child_process'
import { runAgentTurn } from './agent-loop.js'
import { SLASH_COMMANDS, findMatchingSlashCommands, tryHandleLocalCommand } from './cli-commands.js'
import { loadHistoryEntries, saveHistoryEntries } from './history.js'
import { parseLocalToolShortcut } from './local-tool-shortcuts.js'
import { summarizeMcpServers } from './mcp-status.js'
import { PermissionManager, PermissionPromptResult, PermissionRequest } from './permissions.js'
import { buildSystemPrompt } from './prompt.js'
import { discoverInstructionFiles } from './memory.js'
import { saveSession, loadSession, clearSession, listSessions, renameSession, forkSession, cleanupExpiredSessions, listAllProjects, appendCompactBoundary, appendSnipBoundary, appendContextCollapseSpan, loadTranscript, loadContextCollapseState } from './session.js'
import type { SessionMeta, ProjectMeta } from './session.js'
import { parseInputChunk, type ParsedInputEvent } from './tui/input-parser.js'
import { hideCursor, renderBanner, renderInputPrompt, renderStatusLine, showCursor, type TranscriptEntry, type TranscriptSelection } from './ui.js'
import type { RuntimeConfig } from './config.js'
import type { ToolRegistry } from './tool.js'
import type { ChatMessage, CompressionResult, ModelAdapter } from './types.js'
import type { ContextStats } from './utils/token-estimator.js'
import { computeContextStats } from './utils/token-estimator.js'
import { manualCompact } from './compact/manual-compact.js'
import { snipCompactConversation } from './compact/snipCompact.js'
import { applyContextCollapseIfNeeded, createContextCollapseState, type ContextCollapseResult, type ContextCollapseState } from './compact/context-collapse.js'
import { createContentReplacementState, type ContentReplacementState } from './utils/tool-result-storage.js'

type TtyAppArgs = {
  runtime: RuntimeConfig | null
  tools: ToolRegistry
  model: ModelAdapter
  messages: ChatMessage[]
  cwd: string
  permissions: PermissionManager
  contentReplacementState?: ContentReplacementState
  contextCollapseState?: ContextCollapseState
  sessionId: string
  alreadySavedCount: number
  resumeTarget?: string | 'picker'
}

type PendingApproval = {
  request: PermissionRequest
  resolve: (result: PermissionPromptResult) => void
  detailsExpanded: boolean
  detailsScrollOffset: number
  selectedChoiceIndex: number
  feedbackMode: boolean
  feedbackInput: string
}

type SessionPicker = {
  sessions: SessionMeta[]
  selectedIndex: number
  resolve: (sessionId: string | null) => void
  deleteConfirmIndex: number | null
  allProjects: boolean
  projects: ProjectMeta[]
  projectSelectedIndex: number
}

type ScreenState = {
  input: string
  cursorOffset: number
  transcript: TranscriptEntry[]
  transcriptScrollOffset: number
  selectedSlashIndex: number
  status: string | null
  activeTool: string | null
  recentTools: Array<{ name: string; status: 'success' | 'error' }>
  history: string[]
  historyIndex: number
  historyDraft: string
  nextEntryId: number
  pendingApproval: PendingApproval | null
  sessionPicker: SessionPicker | null
  isBusy: boolean
  contextStats: ContextStats | null
  statusAnimationFrame: number
  inputHintFrame: number
  thinkingStartedAt: number | null
  selection: TranscriptSelection | null
  mouseDown: { x: number; y: number } | null
  transcriptBodyStartY: number
  transcriptBodyLines: number
}

type TranscriptEntryDraft = 
  | { kind: 'user'; body: string }
  | { kind: 'assistant'; body: string }
  | { kind: 'progress'; body: string }
  | { kind: 'tool'; toolName: string; status: 'running' | 'success' | 'error'; body: string; collapsed?: boolean; collapsedSummary?: string; collapsePhase?: string }

function getSessionStats(args: TtyAppArgs, state: ScreenState) {
  const mcpStatus = summarizeMcpServers(args.tools.getMcpServers())
  return {
    transcriptCount: state.transcript.length,
    messageCount: args.messages.length,
    skillCount: args.tools.getSkills().length,
    mcpTotalCount: mcpStatus.total,
    mcpConnectedCount: mcpStatus.connected,
    mcpConnectingCount: mcpStatus.connecting,
    mcpErrorCount: mcpStatus.error,
    contextStats: state.contextStats,
  }
}

function setStatus(state: ScreenState, status: string | null): void {
  state.status = status
  if (status === 'Thinking...') state.thinkingStartedAt ??= Date.now()
  else state.thinkingStartedAt = null
}

function getVisibleCommands(input: string) {
  if (!input.startsWith('/')) return []
  if (input === '/') return SLASH_COMMANDS
  return SLASH_COMMANDS.filter((c: { usage: string }) => c.usage.startsWith(input)).slice(0, 10)
}

function pushTranscriptEntry(state: ScreenState, entry: TranscriptEntryDraft): number {
  const id = state.nextEntryId++
  const tEntry: TranscriptEntry = { id, ...entry } as unknown as TranscriptEntry
  state.transcript.push(tEntry)
  return id
}

function historyUp(state: ScreenState): boolean {
  if (state.history.length === 0 || state.historyIndex <= 0) return false
  if (state.historyIndex === state.history.length) state.historyDraft = state.input
  state.historyIndex--
  state.input = state.history[state.historyIndex] ?? ''
  state.cursorOffset = state.input.length
  return true
}

function historyDown(state: ScreenState): boolean {
  if (state.historyIndex >= state.history.length) return false
  state.historyIndex++
  state.input = state.historyIndex === state.history.length ? state.historyDraft : (state.history[state.historyIndex] ?? '')
  state.cursorOffset = state.input.length
  return true
}

function copyToClipboard(text: string): void {
  try {
    const proc = process.platform === 'win32'
      ? spawn('clip', { stdio: ['pipe', 'inherit', 'inherit'] })
      : process.platform === 'darwin'
        ? spawn('pbcopy', { stdio: ['pipe', 'inherit', 'inherit'] })
        : spawn('xclip', ['-selection', 'clipboard'], { stdio: ['pipe', 'inherit', 'inherit'] })
    proc.stdin?.write(text)
    proc.stdin?.end()
  } catch {}
}

export async function runTtyApp(args: TtyAppArgs): Promise<void> {
  const state: ScreenState = {
    input: '', cursorOffset: 0, transcript: [], transcriptScrollOffset: 0,
    selectedSlashIndex: 0, status: null, activeTool: null, recentTools: [],
    history: [], historyIndex: 0, historyDraft: '', nextEntryId: 1,
    pendingApproval: null, sessionPicker: null, isBusy: false,
    contextStats: null, statusAnimationFrame: 0, inputHintFrame: 0,
    thinkingStartedAt: null, selection: null, mouseDown: null,
    transcriptBodyStartY: 0, transcriptBodyLines: 0,
  }

  let savedCount = args.alreadySavedCount
  let messages = args.messages
  let finished = false
  let submitInFlight = false

  async function saveAndRefresh(): Promise<void> {
    await saveSession(args.cwd, args.sessionId, messages, savedCount)
    savedCount = messages.length - 1
  }

  async function refreshSystemPrompt(): Promise<void> {
    messages[0] = {
      role: 'system',
      content: await buildSystemPrompt(args.cwd, args.permissions.getSummary(), {
        skills: args.tools.getSkills(),
        mcpServers: args.tools.getMcpServers(),
      }),
    }
  }

  async function handleInput(input: string): Promise<boolean> {
    if (input === '/exit') return true
    if (input === '/new') {
      await clearSession(args.cwd, args.sessionId)
      await saveAndRefresh()
      state.transcript = []
      state.history.push(input)
      state.historyIndex = state.history.length
      pushTranscriptEntry(state, { kind: 'assistant', body: 'Session cleared. Starting fresh.' })
      return false
    }
    if (input.startsWith('/rename ')) {
      const name = input.slice('/rename '.length).trim()
      if (name && await renameSession(args.cwd, args.sessionId, name)) {
        state.history.push(input); state.historyIndex = state.history.length
        pushTranscriptEntry(state, { kind: 'assistant', body: 'Session renamed to: ' + name })
      }
      return false
    }
    if (input === '/resume') {
      const sessions = await listSessions(args.cwd)
      state.sessionPicker = { sessions, selectedIndex: 0,
        resolve: async (id) => {
          if (id) {
            const loaded = await loadSession(args.cwd, id)
            if (loaded) {
              const transcript = await loadTranscript(args.cwd, id)
              state.transcript = []; state.nextEntryId = 0
              if (transcript) { for (const t of transcript) pushTranscriptEntry(state, t as unknown as TranscriptEntryDraft) }
              const newMessages = [messages[0], ...loaded]
              messages = newMessages; savedCount = messages.length - 1
              ;(args as any).sessionId = id
              pushTranscriptEntry(state, { kind: 'assistant', body: 'Resumed session ' + id })
            }
          }
          state.sessionPicker = null
        },
        deleteConfirmIndex: null, allProjects: false, projects: [], projectSelectedIndex: 0 }
      return false
    }
    if (input === '/fork') {
      const newId = await forkSession(args.cwd, args.sessionId)
      if (newId) { ;(args as any).sessionId = newId; savedCount = 0; pushTranscriptEntry(state, { kind: 'assistant', body: 'Forked to new session: ' + newId }) }
      return false
    }
    const localResult = await tryHandleLocalCommand(input, { cwd: args.cwd, tools: args.tools, permissionSummary: args.permissions.getSummary() })
    if (localResult !== null) {
      state.history.push(input); state.historyIndex = state.history.length; pushTranscriptEntry(state, { kind: 'assistant', body: localResult }); return false
    }
    if (input.length === 0) return false
    state.history.push(input); state.historyIndex = state.history.length
    pushTranscriptEntry(state, { kind: 'user', body: input })
    await refreshSystemPrompt()
    messages = [...messages, { role: 'user', content: input }]
    state.isBusy = true
    setStatus(state, 'Thinking...')
    args.permissions.beginTurn()
    try {
      messages = await runAgentTurn({
        model: args.model, tools: args.tools, messages, cwd: args.cwd,
        permissions: args.permissions, modelName: args.runtime?.model ?? '',
        contentReplacementState: args.contentReplacementState ?? createContentReplacementState(),
        contextCollapseState: args.contextCollapseState ?? createContextCollapseState(),
        onAssistantMessage: (content, metadata) => { pushTranscriptEntry(state, { kind: 'assistant', body: content }); setStatus(state, null) },
        onProgressMessage: (content) => { pushTranscriptEntry(state, { kind: 'progress', body: content }) },
        onToolStart: (toolName, _input) => {
          state.activeTool = toolName
          pushTranscriptEntry(state, { kind: 'tool', toolName, body: JSON.stringify(_input).slice(0, 200), status: 'running' as const })
          setStatus(state, 'Running ' + toolName + '...')
        },
        onToolResult: (toolName, output, isError) => {
          state.activeTool = null
          state.recentTools.push({ name: toolName, status: isError ? 'error' : 'success' })
        },
        onContextStats: (stats) => { state.contextStats = stats },
      })
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      messages = [...messages, { role: 'assistant', content: 'Request failed: ' + message }]
      pushTranscriptEntry(state, { kind: 'assistant', body: 'Error: ' + message })
    } finally {
      args.permissions.endTurn(); state.isBusy = false; await saveAndRefresh(); setStatus(state, null)
    }
    return false
  }

  // Load saved session if available
  if (args.resumeTarget === 'picker') {
    const sessions = await listSessions(args.cwd)
    if (sessions.length > 0) {
      const loaded = await loadSession(args.cwd, sessions[0].id)
      if (loaded) {
        messages = [messages[0], ...loaded]; savedCount = messages.length - 1
        ;(args as any).sessionId = sessions[0].id
        const transcript = await loadTranscript(args.cwd, sessions[0].id)
        if (transcript) { for (const t of transcript) pushTranscriptEntry(state, t as unknown as TranscriptEntryDraft) }
      }
    }
  } else if (args.resumeTarget) {
    const loaded = await loadSession(args.cwd, args.resumeTarget)
    if (loaded) {
      messages = [messages[0], ...loaded]; savedCount = messages.length - 1
      const transcript = await loadTranscript(args.cwd, args.resumeTarget)
      if (transcript) { for (const t of transcript) pushTranscriptEntry(state, t as unknown as TranscriptEntryDraft) }
    }
  }

  console.log(renderBanner(args.runtime, args.cwd, args.permissions.getSummary(), getSessionStats(args, state)))
  console.log('')

  process.stdin.setRawMode?.(true)
  process.stdin.resume()
  process.stdin.setEncoding('utf8')
  hideCursor()

  const onData = (chunk: Buffer | string) => {
    const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8')
    for (const char of text) {
      if (char === '\x03') { finished = true; return }
      if (state.pendingApproval) {
        const pending = state.pendingApproval
        if (char === '\r' || char === '\n') {
          if (pending.feedbackMode) pending.resolve({ decision: 'deny_with_feedback', feedback: pending.feedbackInput.trim() })
          else { const s = pending.request.choices[Math.min(pending.selectedChoiceIndex, pending.request.choices.length - 1)]; if (s) pending.resolve({ decision: s.decision }) }
          state.pendingApproval = null; setStatus(state, null)
        } else if (char === '\x1b') { pending.resolve({ decision: 'deny_once' }); state.pendingApproval = null; setStatus(state, null) }
        else if (char === '\x7f' && pending.feedbackMode && pending.feedbackInput.length > 0) pending.feedbackInput = pending.feedbackInput.slice(0, -1)
        else if (!pending.feedbackMode) {
          const m = pending.request.choices.find(c => c.key.toLowerCase() === char.toLowerCase())
          if (m) { if (m.decision === 'deny_with_feedback') pending.feedbackMode = true; else { pending.resolve({ decision: m.decision }); state.pendingApproval = null; setStatus(state, null) } }
        } else pending.feedbackInput += char
        continue
      }
      if (state.sessionPicker) {
        if (char === '\r' || char === '\n') { state.sessionPicker.resolve(state.sessionPicker.sessions[state.sessionPicker.selectedIndex]?.id ?? null); state.sessionPicker = null; setStatus(state, null) }
        else if (char === '\x1b') { state.sessionPicker.resolve(null); state.sessionPicker = null; setStatus(state, null) }
        else if (char === '\x1b[A' && state.sessionPicker.selectedIndex > 0) state.sessionPicker.selectedIndex--
        else if (char === '\x1b[B' && state.sessionPicker.selectedIndex < state.sessionPicker.sessions.length - 1) state.sessionPicker.selectedIndex++
        continue
      }
      if (char === '\r' || char === '\n') {
        const submittedInput = state.input; state.input = ''; state.cursorOffset = 0
        if (submittedInput && !submitInFlight) { submitInFlight = true; handleInput(submittedInput).then(s => { if (s) finished = true; submitInFlight = false }) }
      } else if (char === '\x7f') {
        if (state.cursorOffset > 0) { state.input = state.input.slice(0, state.cursorOffset - 1) + state.input.slice(state.cursorOffset); state.cursorOffset-- }
      } else if (char >= ' ') {
        state.input = state.input.slice(0, state.cursorOffset) + char + state.input.slice(state.cursorOffset); state.cursorOffset += char.length
      }
    }
  }

  process.stdin.on('data', onData)
  while (!finished) { 
    const promptText = state.pendingApproval || state.sessionPicker ? '' : renderInputPrompt(state.input, state.cursorOffset, state.inputHintFrame) + ' '
    if (!state.pendingApproval && !state.sessionPicker) {
      process.stdout.write('\r' + ' '.repeat(80) + '\r')
      process.stdout.write(promptText)
    }
    state.inputHintFrame++; state.statusAnimationFrame++
    await new Promise(resolve => setTimeout(resolve, 100))
  }

  showCursor(); process.stdin.setRawMode?.(false); process.stdin.removeListener('data', onData); process.stdin.pause()
  await saveAndRefresh(); console.log('\nSession saved. Goodbye!')
}



