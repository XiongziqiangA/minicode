import type { RuntimeConfig } from './config.js'
import type { PermissionRequest } from './permissions.js'
import type { ContextStats } from './utils/token-estimator.js'
import type { TranscriptEntry, TranscriptSelection } from './tui/index.js'
import { renderTranscriptLines as tuiRenderTranscriptLines, getTranscriptMaxScrollOffset as tuiGetTranscriptMaxScrollOffset } from './tui/index.js'

export type { TranscriptEntry, TranscriptSelection }

type SessionStats = {
  transcriptCount: number; messageCount: number; skillCount: number
  mcpTotalCount: number; mcpConnectedCount: number; mcpConnectingCount: number; mcpErrorCount: number
  contextStats?: ContextStats | null
}

export function renderBanner(_runtime: RuntimeConfig | null, _cwd: string, _permissionSummary: string[], _stats: SessionStats): string {
  const lines = ['  mini-code v0.1.0']
  lines.push('  cwd: ' + _cwd)
  if (_runtime) lines.push('  model: ' + _runtime.model)
  lines.push('  transcript: ' + _stats.transcriptCount + ' msgs | skills: ' + _stats.skillCount)
  if (_stats.contextStats) lines.push('  context: ~' + _stats.contextStats.totalTokens + ' tokens (' + _stats.contextStats.warningLevel + ')')
  return lines.join('\n')
}

export function renderPanel(_kind: string, _body: string, _options?: { showTitle?: boolean }): string { return _body }
export function renderInputPrompt(_input: string, _cursorOffset: number, _hintFrame: number): string { return '> ' + _input }

export function renderSlashMenu(_commands: Array<{ name: string; usage: string; description: string }>, _selectedIndex: number): string {
  return _commands.map((c, i) => (i === _selectedIndex ? '> ' : '  ') + c.usage + '  ' + c.description).join('\n')
}

export function renderFooterBar(_left: string, _right: string): string { return _left }

export function renderStatusLine(_status: string | null, _frame: number): string {
  if (!_status) return 'Ready'
  return _status
}

export function renderPermissionSummaryLine(_summary: string[], _hintFrame: number): string { return _summary.join(' | ') }
export function renderToolPanel(_toolName: string | null, _recentTools: Array<{ name: string; status: 'success' | 'error' }>): string {
  return _toolName ? 'Tool: ' + _toolName : ''
}

export function renderPermissionPrompt(_request: PermissionRequest, _selectedIndex: number, _detailsExpanded: boolean, _detailsScrollOffset: number, _feedbackMode: boolean, _feedbackInput: string): string {
  const lines = ['Permission Request: ' + _request.summary]
  if (_detailsExpanded) lines.push(..._request.details)
  if (_feedbackMode) lines.push('Feedback: ' + _feedbackInput + '_')
  else _request.choices.forEach((c, i) => lines.push((i === _selectedIndex ? '> ' : '  ') + c.key + '. ' + c.label))
  return lines.join('\n')
}

export function getPermissionPromptMaxScrollOffset(_request: PermissionRequest, _options: { expanded: boolean }): number {
  return _request.details.length
}

export function renderTranscript(_entries: TranscriptEntry[], _scrollOffset: number, _bodyLines: number): string {
  const lines = tuiRenderTranscriptLines(_entries)
  const maxOffset = tuiGetTranscriptMaxScrollOffset(_entries, _bodyLines)
  const offset = Math.max(0, Math.min(_scrollOffset, maxOffset))
  const end = lines.length - offset
  const start = Math.max(0, end - _bodyLines)
  return lines.slice(start, end).join('\n')
}

// Aliases for backward compatibility
export const getTranscriptMaxScrollOffset = tuiGetTranscriptMaxScrollOffset
export const extractSelectedText = function extractSelectedText(_entries: TranscriptEntry[], _selection: TranscriptSelection): string {
  const lines = tuiRenderTranscriptLines(_entries)
  const parts: string[] = []
  for (let i = _selection.startLine; i <= _selection.endLine && i < lines.length; i++) parts.push(lines[i] ?? '')
  return parts.join('\n')
}
export const renderTranscriptLines = tuiRenderTranscriptLines

export function hideCursor(): void { process.stdout.write('\x1b[?25l') }
export function showCursor(): void { process.stdout.write('\x1b[?25h') }
export function enterAlternateScreen(): void { process.stdout.write('\x1b[?1049h') }
export function exitAlternateScreen(): void { process.stdout.write('\x1b[?1049l') }

