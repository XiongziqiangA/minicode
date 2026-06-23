export type TranscriptEntry = 
  | { id: number; kind: 'user'; body: string }
  | { id: number; kind: 'assistant'; body: string }
  | { id: number; kind: 'progress'; body: string }
  | { id: number; kind: 'tool'; toolName: string; status: 'running' | 'success' | 'error'; body: string; collapsed?: boolean; collapsedSummary?: string; collapsePhase?: string }

export type TranscriptSelection = { startLine: number; startCol: number; endLine: number; endCol: number }

export function renderTranscriptLines(entries: TranscriptEntry[]): string[] {
  const lines: string[] = []
  for (const entry of entries) {
    const prefix = entry.kind === 'user' ? '> ' : '  '
    const body = entry.kind === 'tool' ? '[' + entry.toolName + '] ' + entry.body : entry.body
    lines.push(prefix + body)
  }
  return lines
}

export function getTranscriptMaxScrollOffset(entries: TranscriptEntry[], bodyLines: number): number {
  return Math.max(0, renderTranscriptLines(entries).length - bodyLines)
}

export function getTranscriptWindowSize(bodyLines: number): number {
  return bodyLines
}

export function extractSelectedText(entries: TranscriptEntry[], selection: TranscriptSelection): string {
  const lines = renderTranscriptLines(entries)
  const parts: string[] = []
  for (let i = selection.startLine; i <= selection.endLine && i < lines.length; i++) {
    parts.push(lines[i] ?? '')
  }
  return parts.join('\n')
}
