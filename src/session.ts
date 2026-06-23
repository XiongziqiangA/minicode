import { appendFile, mkdir, readFile, readdir, rm, stat, unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
import { MINI_CODE_PROJECTS_DIR } from './config.js'
import type { ChatMessage } from './types.js'

const MAX_TITLE_LENGTH = 60
type EventType = 'system' | 'user' | 'assistant' | 'thinking' | 'progress' | 'tool_call' | 'tool_result' | 'summary' | 'compact_boundary' | 'snip_boundary' | 'context_collapse' | 'rename'

export type SnipBoundaryMetadata = {
  type: 'snip_boundary'
  removedMessageIds: string[]
  removedCount: number
  tokensFreed: number
  timestamp: string
  createdAt: string
}

type SessionEvent = {
  type: EventType
  message?: ChatMessage
  uuid: string
  timestamp: string
  sessionId: string
  cwd: string
  parentUuid: string | null
  logicalParentUuid?: string | null
  subtype?: string
  compactMetadata?: { trigger: string; preTokens: number; postTokens: number }
  snipMetadata?: SnipBoundaryMetadata
  contextCollapseSpan?: { id: string; status: string }
  title?: string
}

function projectDirName(cwd: string): string {
  return cwd.replace(/[/\\:]+/g, '-').replace(/^-+/, '')
}

function projectDir(cwd: string): string {
  return path.join(MINI_CODE_PROJECTS_DIR, projectDirName(cwd))
}

function sessionFilePath(cwd: string, sessionId: string): string {
  return path.join(projectDir(cwd), sessionId + '.jsonl')
}

function roleToType(role: string): EventType {
  switch (role) {
    case 'system': return 'system'
    case 'user': return 'user'
    case 'assistant': return 'assistant'
    case 'assistant_thinking': return 'thinking'
    case 'assistant_progress': return 'progress'
    case 'assistant_tool_call': return 'tool_call'
    case 'tool_result': return 'tool_result'
    case 'context_summary': return 'summary'
    case 'snip_boundary': return 'snip_boundary'
    default: return 'user'
  }
}

function ensureMessageId(message: ChatMessage): string {
  if (message.id) return message.id
  message.id = randomUUID()
  return message.id
}

function wrapEvent(message: ChatMessage, sessionId: string, cwd: string, parentUuid: string | null): string {
  const uuid = ensureMessageId(message)
  const event: SessionEvent = {
    type: roleToType(message.role), message, uuid,
    timestamp: new Date().toISOString(), sessionId, cwd, parentUuid,
  }
  return JSON.stringify(event)
}

function parseEvent(line: string): SessionEvent | null {
  try { return JSON.parse(line) as SessionEvent } catch { return null }
}

function unwrapMessage(event: SessionEvent): ChatMessage | null {
  if (event.message) return { ...event.message, id: event.uuid } as ChatMessage
  return null
}

async function readLastEventUuid(filePath: string): Promise<string | null> {
  try {
    const content = await readFile(filePath, 'utf8')
    const lines = content.trim().split('\n').filter(Boolean)
    if (lines.length === 0) return null
    const event = parseEvent(lines[lines.length - 1]!)
    return event?.uuid ?? null
  } catch { return null }
}

async function readExistingEventUuids(filePath: string): Promise<Set<string>> {
  try {
    const content = await readFile(filePath, 'utf8')
    const ids = new Set<string>()
    for (const line of content.trim().split('\n').filter(Boolean)) {
      const event = parseEvent(line)
      if (event?.uuid) ids.add(event.uuid)
    }
    return ids
  } catch { return new Set() }
}

export async function saveSession(
  cwd: string, sessionId: string, messages: ChatMessage[], alreadySavedCount = 0,
): Promise<void> {
  const dir = projectDir(cwd)
  const filePath = sessionFilePath(cwd, sessionId)
  await mkdir(dir, { recursive: true })
  const existingIds = await readExistingEventUuids(filePath)
  const toSave = messages.slice(1).filter((m, i) => {
    if (m.id && existingIds.has(m.id)) return false
    return i >= alreadySavedCount
  })
  if (toSave.length === 0) return
  let parentUuid = await readLastEventUuid(filePath)
  const lines: string[] = []
  for (const m of toSave) {
    const line = wrapEvent(m, sessionId, cwd, parentUuid)
    parentUuid = (JSON.parse(line) as SessionEvent).uuid
    lines.push(line)
  }
  await appendFile(filePath, lines.join('\n') + '\n', 'utf8')
}

export async function loadSession(cwd: string, sessionId: string): Promise<ChatMessage[] | null> {
  try {
    const content = await readFile(sessionFilePath(cwd, sessionId), 'utf8')
    const lines = content.trim().split('\n').filter(Boolean)
    let lastBoundaryIndex = -1
    for (let i = lines.length - 1; i >= 0; i--) {
      if (parseEvent(lines[i]!)?.type === 'compact_boundary') { lastBoundaryIndex = i; break }
    }
    const startLine = lastBoundaryIndex >= 0 ? lastBoundaryIndex + 1 : 0
    const messages: ChatMessage[] = []
    for (let i = startLine; i < lines.length; i++) {
      const event = parseEvent(lines[i]!)
      const msg = event ? unwrapMessage(event) : null
      if (msg) messages.push(msg)
    }
    return messages.length > 0 ? messages : null
  } catch { return null }
}

export async function clearSession(cwd: string, sessionId: string): Promise<void> {
  try { await unlink(sessionFilePath(cwd, sessionId)) } catch {}
  try {
    const files = await readdir(projectDir(cwd))
    if (files.length === 0) await rm(projectDir(cwd), { recursive: true, force: true })
  } catch {}
}

export type SessionMeta = { id: string; title: string | undefined; messageCount: number; updatedAt: number }

export async function listSessions(cwd: string): Promise<SessionMeta[]> {
  let entries: string[]
  try { entries = await readdir(projectDir(cwd)) } catch { return [] }
  const results: SessionMeta[] = []
  for (const name of entries.filter(e => e.endsWith('.jsonl'))) {
    const id = name.slice(0, -'.jsonl'.length)
    try {
      const stats = await stat(path.join(projectDir(cwd), name))
      const content = await readFile(sessionFilePath(cwd, id), 'utf8')
      const lines = content.trim().split('\n').filter(Boolean)
      let title: string | undefined
      for (const line of lines) {
        const event = parseEvent(line)
        if (event?.type === 'user') {
          const body = (event.message as { content?: string } | undefined)?.content
          if (body?.trim()) { title = body.trim().length > MAX_TITLE_LENGTH ? body.trim().slice(0, MAX_TITLE_LENGTH) + '...' : body.trim(); break }
        }
      }
      results.push({ id, title, messageCount: lines.length, updatedAt: stats.mtime.getTime() })
    } catch {}
  }
  results.sort((a, b) => b.updatedAt - a.updatedAt)
  return results
}

export async function renameSession(cwd: string, sessionId: string, newTitle: string): Promise<boolean> {
  try { await readFile(sessionFilePath(cwd, sessionId)) } catch { return false }
  const event = JSON.stringify({ type: 'rename', title: newTitle, uuid: randomUUID(), timestamp: new Date().toISOString(), sessionId, cwd })
  await mkdir(projectDir(cwd), { recursive: true })
  await appendFile(sessionFilePath(cwd, sessionId), event + '\n', 'utf8')
  return true
}

export async function forkSession(cwd: string, sessionId: string): Promise<string | null> {
  const loaded = await loadSession(cwd, sessionId)
  if (!loaded || loaded.length === 0) return null
  const newId = randomUUID().slice(0, 8)
  await saveSession(cwd, newId, [{ role: 'system', content: '' }, ...loaded])
  return newId
}

export async function cleanupExpiredSessions(cwd: string, maxAgeMs: number): Promise<number> {
  let entries: string[]
  try { entries = await readdir(projectDir(cwd)) } catch { return 0 }
  const now = Date.now()
  let removed = 0
  for (const name of entries.filter(e => e.endsWith('.jsonl'))) {
    try {
      const stats = await stat(path.join(projectDir(cwd), name))
      if (now - stats.mtime.getTime() > maxAgeMs) { await unlink(path.join(projectDir(cwd), name)); removed++ }
    } catch {}
  }
  return removed
}

export type ProjectMeta = { dir: string; sessionCount: number; latestUpdatedAt: number }

export async function listAllProjects(): Promise<ProjectMeta[]> {
  let entries: string[]
  try { entries = await readdir(MINI_CODE_PROJECTS_DIR) } catch { return [] }
  const results: ProjectMeta[] = []
  for (const name of entries) {
    try {
      const files = await readdir(path.join(MINI_CODE_PROJECTS_DIR, name))
      const jsonlFiles = files.filter(f => f.endsWith('.jsonl'))
      if (jsonlFiles.length === 0) continue
      let latestUpdatedAt = 0
      for (const f of jsonlFiles) {
        const fstats = await stat(path.join(MINI_CODE_PROJECTS_DIR, name, f))
        if (fstats.mtime.getTime() > latestUpdatedAt) latestUpdatedAt = fstats.mtime.getTime()
      }
      results.push({ dir: name, sessionCount: jsonlFiles.length, latestUpdatedAt })
    } catch {}
  }
  results.sort((a, b) => b.latestUpdatedAt - a.latestUpdatedAt)
  return results
}

export type PersistedTranscriptEntry =
  | { kind: 'user' | 'assistant' | 'progress'; body: string }
  | { kind: 'tool'; body: string; toolName: string; status: 'running' | 'success' | 'error' }

export async function loadTranscript(cwd: string, sessionId: string): Promise<PersistedTranscriptEntry[] | null> {
  try {
    const content = await readFile(sessionFilePath(cwd, sessionId), 'utf8')
    const lines = content.trim().split('\n').filter(Boolean)
    const entries: PersistedTranscriptEntry[] = []
    for (const line of lines) {
      const event = parseEvent(line)
      if (!event) continue
      const msg = (event.message ?? {}) as Record<string, unknown>
      switch (event.type) {
        case 'user': entries.push({ kind: 'user', body: typeof msg.content === 'string' ? msg.content : '' }); break
        case 'assistant': entries.push({ kind: 'assistant', body: typeof msg.content === 'string' ? msg.content : '' }); break
        case 'progress': entries.push({ kind: 'progress', body: typeof msg.content === 'string' ? msg.content : '' }); break
        case 'tool_call': entries.push({ kind: 'tool', toolName: typeof msg.toolName === 'string' ? msg.toolName : 'unknown', status: 'success', body: JSON.stringify(msg.input ?? '') }); break
        case 'summary': entries.push({ kind: 'assistant', body: '[Context summary: messages compressed]' }); break
        case 'compact_boundary': entries.push({ kind: 'assistant', body: '[Context compacted: tokens]' }); break
        case 'snip_boundary': entries.push({ kind: 'assistant', body: '[Snipped earlier context]' }); break
      }
    }
    return entries.length > 0 ? entries : null
  } catch { return null }
}

export async function appendCompactBoundary(
  cwd: string, sessionId: string, summaryText: string, trigger: 'auto' | 'manual', preTokens: number, postTokens: number,
): Promise<void> {}

export async function appendSnipBoundary(
  cwd: string, sessionId: string, boundaryMessage: Extract<ChatMessage, { role: 'snip_boundary' }>,
): Promise<void> {
  const filePath = sessionFilePath(cwd, sessionId)
  await mkdir(projectDir(cwd), { recursive: true })
  const event: SessionEvent = {
    type: 'snip_boundary', subtype: 'snip_boundary', message: boundaryMessage,
    uuid: ensureMessageId(boundaryMessage), timestamp: new Date().toISOString(),
    sessionId, cwd, parentUuid: null,
    snipMetadata: { type: 'snip_boundary', removedMessageIds: boundaryMessage.removedMessageIds, removedCount: boundaryMessage.removedCount, tokensFreed: boundaryMessage.tokensFreed, timestamp: new Date().toISOString(), createdAt: new Date().toISOString() },
  }
  await appendFile(filePath, JSON.stringify(event) + '\n', 'utf8')
}

export async function appendContextCollapseSpan(cwd: string, sessionId: string, span: { id: string; status: string }): Promise<void> {}

export async function loadContextCollapseState(_cwd: string, _sessionId: string): Promise<null> { return null }
