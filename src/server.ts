import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { createDefaultToolRegistry } from './tools/index.js'
import { DeepSeekModelAdapter } from './deepseek-adapter.js'
import type { ChatMessage } from './types.js'
import type { ToolRegistry } from './tool.js'

const PORT = Number(process.env.MINI_CODE_PORT || 3042)
const FRONTEND_DIR = path.resolve(import.meta.dirname, '..', 'frontend')
const DEEPSEEK_API_KEY = process.env.DEEPSEEK_API_KEY || 'sk-2fb3f0f226674eff871c8c05d2351eb0'
const DEEPSEEK_BASE_URL = process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com'
const DEEPSEEK_MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json',
}

type Session = { id: string; messages: ChatMessage[]; createdAt: number }
const sessions = new Map<string, Session>()

function getOrCreateSession(sessionId?: string): Session {
  if (sessionId && sessions.has(sessionId)) return sessions.get(sessionId)!
  const id = sessionId || randomUUID().slice(0, 8)
  const session: Session = {
    id,
    messages: [{ role: 'system', content: 'You are MiniCode, a coding assistant powered by DeepSeek. Respond in Chinese. Cwd: ' + process.cwd() }],
    createdAt: Date.now(),
  }
  sessions.set(id, session)
  return session
}

function listSessionsList(): Array<{ id: string; messageCount: number; createdAt: number }> {
 return Array.from(sessions.values()).map(s => ({
    id: s.id, messageCount: s.messages.filter(m => m.role === 'user' || m.role === 'assistant').length, createdAt: s.createdAt,
 })).sort((a, b) => b.createdAt - a.createdAt)
}

let tools: ToolRegistry
let model: DeepSeekModelAdapter
let toolsReady: Promise<void>

async function initTools() {
  tools = await createDefaultToolRegistry({ cwd: process.cwd(), runtime: null })
  model = new DeepSeekModelAdapter(tools, DEEPSEEK_API_KEY, DEEPSEEK_BASE_URL, DEEPSEEK_MODEL)
  console.log('DeepSeek model loaded: ' + DEEPSEEK_MODEL)
}
toolsReady = initTools()

function sendSSE(res: http.ServerResponse, event: string, data: unknown) {
  res.write('event: ' + event + '\ndata: ' + JSON.stringify(data) + '\n\n')
}

async function handleChat(req: http.IncomingMessage, res: http.ServerResponse) {
  await toolsReady
  let body = ''
  req.on('data', (chunk: Buffer) => { body += chunk.toString() })
  req.on('end', async () => {
    const { message, sessionId } = JSON.parse(body) as { message: string; sessionId?: string }

    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
      'Access-Control-Allow-Origin': '*',
    })

    const session = getOrCreateSession(sessionId)
    session.messages.push({ role: 'user', content: message })

    if (message.startsWith('/')) {
      const { tryHandleLocalCommand } = await import('./cli-commands.js')
      const result = await tryHandleLocalCommand(message, { cwd: process.cwd(), tools })
      if (result !== null) {
        sendSSE(res, 'message', { role: 'assistant', content: result, sessionId: session.id })
        session.messages.push({ role: 'assistant', content: result })
        sendSSE(res, 'done', { sessionId: session.id })
        res.end()
        return
      }
    }

    const { runAgentTurn } = await import('./agent-loop.js')
    try {
      const resultMessages = await runAgentTurn({
        model, tools, messages: session.messages, cwd: process.cwd(),
        maxSteps: 30, modelName: DEEPSEEK_MODEL,
        onAssistantMessage: (content) => { sendSSE(res, 'message', { role: 'assistant', content, sessionId: session.id }) },
        onToken: (token) => { sendSSE(res, 'token', { token, sessionId: session.id }) },
    onProgressMessage: (content) => { sendSSE(res, 'message', { role: 'assistant_progress', content, sessionId: session.id }) },
        onToolStart: (toolName, input) => { sendSSE(res, 'tool_start', { toolName, input, sessionId: session.id }) },
        onToolResult: (toolName, output, isError) => { sendSSE(res, 'tool_result', { toolName, output: output.slice(0, 3000), isError, sessionId: session.id }) },
      })
      session.messages = resultMessages
    } catch (error) {
      const errMsg = error instanceof Error ? error.message : String(error)
      sendSSE(res, 'error', { message: errMsg, sessionId: session.id })
    }

    sendSSE(res, 'done', { sessionId: session.id })
    res.end()
  })
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://' + (req.headers.host || 'localhost'))
  const pathname = url.pathname
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')

  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }

  if (req.method === 'POST' && pathname === '/api/chat') return handleChat(req, res)

  if (req.method === 'GET' && pathname === '/api/sessions') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(listSessionsList()))
    return
  }

  if (req.method === 'GET' && pathname.startsWith('/api/sessions/') && pathname.endsWith('/messages')) {
    const id = pathname.split('/')[3]
    const session = sessions.get(id)
    if (!session) { res.writeHead(404, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'not found' })); return }
    const formatted = session.messages.slice(1).map(m => {
      if (m.role === 'user') return { role: 'user', content: m.content }
      if (m.role === 'assistant') return { role: 'assistant', content: m.content, toolCalls: [] }
      if (m.role === 'assistant_progress') return { role: 'assistant_progress', content: m.content }
      return null
    }).filter(Boolean)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(formatted))
    return
  }

  if (req.method === 'DELETE' && pathname.startsWith('/api/sessions/') && !pathname.endsWith('/messages')) {
    const id = pathname.split('/').pop()!
    sessions.delete(id)
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({ ok: true }))
    return
  }

  if (pathname === '/api/tools') {
    toolsReady.then(() => {
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify(tools.list().map(t => ({ name: t.name, description: t.description }))))
    })
    return
  }

  const filePath = pathname === '/' ? path.join(FRONTEND_DIR, 'index.html') : path.join(FRONTEND_DIR, pathname)
  fs.readFile(filePath, (err, data) => {
    if (err) { res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }); res.end('Not found'); return }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' })
    res.end(data)
  })
})

server.listen(PORT, () => {
  console.log('MiniCode Web UI started')
  console.log('URL: http://localhost:' + PORT)
  console.log('Model: ' + DEEPSEEK_MODEL + ' @ ' + DEEPSEEK_BASE_URL)
})
