export type ParsedInputEvent = 
  | { kind: 'text'; text: string; ctrl: boolean; meta: boolean }
  | { kind: 'key'; name: string; meta?: boolean; ctrl?: boolean }
  | { kind: 'wheel'; direction: 'up' | 'down' }
  | { kind: 'mouse'; action: 'press' | 'release' | 'drag'; button: 'left' | 'right'; x: number; y: number }

export function parseInputChunk(remainder: string, chunk: Buffer | string): { events: ParsedInputEvent[]; rest: string } {
  const text = typeof chunk === 'string' ? chunk : chunk.toString('utf8')
  const events: ParsedInputEvent[] = []
  for (const char of text) {
    if (char === '\r' || char === '\n') events.push({ kind: 'key', name: 'return' })
    else if (char === '\x7f') events.push({ kind: 'key', name: 'backspace' })
    else if (char === '\t') events.push({ kind: 'key', name: 'tab' })
    else if (char === '\x1b') events.push({ kind: 'key', name: 'escape' })
    else if (char === '\x03') events.push({ kind: 'text', text: 'c', ctrl: true, meta: false })
    else events.push({ kind: 'text', text: char, ctrl: false, meta: false })
  }
  return { events, rest: '' }
}
