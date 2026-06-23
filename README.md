# MiniCode

轻量级 AI 编码助手 — 支持 CLI 和 Web 双界面，接入 DeepSeek 和 Anthropic 模型。

## Features

- **双界面支持**：全屏终端 TUI + 现代化 Web UI
- **多模型适配**：DeepSeek (OpenAI-compat) / Anthropic / Mock
- **SSE 流式响应**：逐 token 实时显示
- **12 个内置工具**：文件读写、搜索、命令执行、Web 抓取等
- **工具调用循环**：model → tool → model 自主决策
- **上下文管理**：自动压缩、截断、预算控制
- **会话管理**：多会话切换、历史缓存、删除
- **权限系统**：路径/命令/文件编辑三层审批
- **Markdown 渲染**：代码高亮、富文本展示
- **中文界面**：全中文交互

## Quick Start

### Local

```bash
# 安装依赖
npm install

# 启动 Web UI（Mock 模式，无需 API Key）
npm run webui

# 启动 Web UI（接入 DeepSeek）
set DEEPSEEK_API_KEY=sk-your-key
npm run webui

# 启动 CLI 模式
npm run dev
```

### Docker

```bash
# 构建并启动
docker compose up --build

# 或使用环境变量传入 API Key
DEEPSEEK_API_KEY=sk-your-key docker compose up --build
```

### Configuration

Create `~/.mini-code/settings.json`:

```json
{
  "model": "deepseek-chat",
  "env": {
    "DEEPSEEK_API_KEY": "sk-your-key",
    "DEEPSEEK_BASE_URL": "https://api.deepseek.com"
  }
}
```

## Architecture

```
┌─────────────────────────────────────────────────────┐
│                    Agent Loop                        │
│  ┌──────────┐     ┌────────────┐    ┌──────────┐    │
│  │   Model  │────▶│   Tools    │───▶│   Model  │    │
│  │  Adapter │     │  Registry  │    │  Adapter │    │
│  └──────────┘     └────────────┘    └──────────┘    │
│       │                                                │
│  ┌────┴────┐                                          │
│  │  SSE    │                                          │
│  │ Stream  │                                          │
│  └─────────┘                                          │
└─────────────────────────────────────────────────────┘
         │
    ┌────┴────┐
    │  Web UI │ or │  TUI CLI  │
    └─────────┘     └──────────┘
```

See [ARCHITECTURE.md](./ARCHITECTURE.md) for detailed documentation.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Language | TypeScript 5.9 (ES2022, strict mode) |
| Runtime | Node.js 22+ |
| CLI | Readline + Raw TTY mode |
| Web UI | HTML/CSS/JS (no framework) |
| Streaming | Server-Sent Events (SSE) |
| Validation | Zod 4 |
| Diff | diff 8 (unified diff format) |
| Markdown | marked (CDN) |
| Container | Docker + docker-compose |
| CI/CD | GitHub Actions |

## API

| Method | Path | Description |
|--------|------|-------------|
| POST | /api/chat | Send message (SSE stream response) |
| GET | /api/sessions | List sessions |
| GET | /api/sessions/:id/messages | Get session messages |
| DELETE | /api/sessions/:id | Delete session |
| GET | /api/tools | List registered tools |

### Stream Events

| Event | Payload | Description |
|-------|---------|-------------|
| token | `{ token }` | Streaming text token |
| message | `{ role, content }` | Full assistant message |
| tool_start | `{ toolName, input }` | Tool execution started |
| tool_result | `{ toolName, output, isError }` | Tool execution result |
| error | `{ message }` | Error occurred |
| done | `{ sessionId }` | Turn complete |

## Slash Commands (CLI)

| Command | Description |
|---------|-------------|
| /help | Show available commands |
| /tools | List available tools |
| /skills | List discovered SKILL.md workflows |
| /mcp | Show MCP connection status |
| /init | Initialize .mini-code config |
| /memory | Show loaded instruction files |
| /compact | Compress conversation context |
| /read /write /edit | File operations |
| /ls /grep | File listing and search |
| /cmd | Run development commands |

## Project Structure

```
src/                # TypeScript source
├── index.ts        # CLI entry point
├── server.ts       # Web UI server
├── agent-loop.ts   # Core agent loop
├── deepseek-adapter.ts  # DeepSeek adapter
├── tools/          # 12 tool implementations
├── compact/        # Context compression
├── tui/            # Terminal UI
└── utils/          # Shared utilities
frontend/           # Web UI (SPA)
test/               # 20+ test cases
Dockerfile          # Multi-stage build
docker-compose.yml  # One-command deployment
.github/workflows/  # CI pipeline
```

## Development

```bash
# Type check
npm run check

# Run tests
npm test

# Lint
npm run lint

# Start dev server
npm run dev
```

## License

MIT