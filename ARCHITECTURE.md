# MiniCode Architecture

## Overview

MiniCode is a terminal coding assistant built on a **Model → Tool → Model** loop. The system consists of three core layers:

```
User Input → Agent Loop → Response
                │
    ┌───────────┴───────────┐
    │    Model → Tools →    │
    │    Model (loop)       │
    └───────────────────────┘
```

## Core Components

### 1. Model Adapters

MiniCode uses a **Strategy Pattern** for LLM providers. Each adapter implements the `ModelAdapter` interface:

```typescript
interface ModelAdapter {
  next(messages: ChatMessage[]): Promise<AgentStep>
  nextStream?(messages: ChatMessage[], callbacks?: StreamCallbacks): Promise<AgentStep>
}
```

**Implemented adapters:**

| Adapter | API Format | Features |
|---------|-----------|----------|
| DeepSeekModelAdapter | OpenAI-compatible (v1/chat/completions) | SSE streaming, tool calls, 60s timeout |
| AnthropicModelAdapter | Anthropic Messages API | Thinking blocks, tool calls, retry logic |
| MockModelAdapter | - | Returns static responses for testing |

Each adapter handles:
- Message format conversion (internal → provider format)
- Authentication (API key / auth token)
- Retry logic (429 rate limits, 5xx errors with exponential backoff)
- Response parsing (text, tool calls, thinking blocks, streaming deltas)

### 2. Tool System

Tools are registered in a `ToolRegistry` and follow a strict schema:

```typescript
type ToolDefinition<TInput> = {
  name: string
  description: string               // Sent to the LLM
  inputSchema: Record<string, unknown>  // JSON Schema
  schema: z.ZodType<TInput>          // Runtime validation
  run(input: TInput, context: ToolContext): Promise<ToolResult>
}
```

**Built-in tools (12):**

| Tool | Description |
|------|-------------|
| read_file | Read file contents with offset/limit |
| write_file | Write content to files |
| list_files | List directory contents |
| grep_files | Search text patterns in files |
| modify_file | Replace file with diff preview |
| edit_file | Exact string replacement |
| patch_file | Multiple search/replace in one op |
| run_command | Execute terminal commands |
| ask_user | Request user clarification |
| web_fetch | Fetch web page content |
| web_search | Search the web |
| load_skill | Load a SKILL.md workflow |

### 3. Agent Loop (`src/agent-loop.ts`)

The core loop follows a model → tool → model cycle:

1. **Context Management**: Apply snip-compact, microcompact, and context collapse
2. **Model Call**: Send messages to the LLM (uses `nextStream` when streaming is available)
3. **Response Handling**:
   - **Text response**: Return as assistant message
   - **Tool calls**: Execute each tool via the registry
   - **Streaming**: Real-time token forwarding via `onToken` callback
4. **Continuation**: Push tool results back with scenario-specific prompts
5. **Budget Management**: Truncate large tool results (>100KB), enforce total budget (500KB)

### 4. SSE Streaming

Real-time token streaming flow:

```
User → POST /api/chat → Agent Loop → DeepSeek API (stream: true)
                                         |
                                    SSE events
                                         |
                                    delta.content
                                         |
                                    onToken(token)
                                         |
                              Server → event: token\\ndata: {...}
                                         |
                              Frontend appends to message bubble
```

### 5. Permission System

A tiered permission model for safety:

- **Path permissions**: Controls access outside working directory
- **Command permissions**: Flags dangerous ops (git reset, npm publish, arbitrary code execution)
- **Edit permissions**: Requires approval for file modifications
- **Persistence**: Allow/deny rules saved to permissions.json
- **Session scoping**: allow_once, allow_turn, allow_always, deny_always

### 6. Configuration

Config loaded from (in priority order):

1. `~/.mini-code/settings.json` — MiniCode-specific settings
2. `~/.claude/settings.json` — Claude Desktop compatibility
3. `.mcp.json` — Project-level MCP configuration
4. Environment variables — `DEEPSEEK_API_KEY`, `MINI_CODE_PORT`, etc.

## API Reference

### `POST /api/chat`
Send a message to the assistant. Returns SSE stream.

**Request:** `{ message: string, sessionId?: string }`

**SSE Events:**

| Event | Data | Description |
|-------|------|-------------|
| token | `{ token: string }` | Streaming text token |
| message | `{ role, content }` | Full assistant message |
| tool_start | `{ toolName, input }` | Tool execution started |
| tool_result | `{ toolName, output }` | Tool execution result |
| error | `{ message }` | Error occurred |
| done | `{ sessionId }` | Turn complete |

### `GET /api/sessions`
List all sessions.

### `GET /api/sessions/:id/messages`
Get message history for a session.

### `DELETE /api/sessions/:id`
Delete a session.

### `GET /api/tools`
List all registered tools.

## Project Structure

```
src/
├── index.ts              # CLI entry point
├── server.ts             # Web UI HTTP server
├── agent-loop.ts         # Core model->tool->model loop
├── types.ts              # Shared type definitions
├── tool.ts               # ToolRegistry class
├── config.ts             # Configuration loading
├── permissions.ts        # Permission manager
├── memory.ts             # Layered memory / MINI.md
├── session.ts            # Session persistence
├── prompt.ts             # System prompt builder
├── cli-commands.ts       # 27 slash commands
├── deepseek-adapter.ts   # DeepSeek (OpenAI-compat) adapter
├── anthropic-adapter.ts  # Anthropic adapter
├── mock-model.ts         # Mock model for testing
├── ui.ts                 # TUI rendering
├── tty-app.ts            # Terminal UI application
├── tools/                # 12 tool implementations
├── compact/              # Context compression subsystem
├── tui/                  # Terminal UI components
└── utils/                # Path, errors, token estimator
frontend/
└── index.html            # Single-page web UI
test/                     # 7 test files, 20+ test cases
Dockerfile                # Multi-stage Docker build
docker-compose.yml        # One-command deployment
.github/workflows/ci.yml  # CI pipeline
```