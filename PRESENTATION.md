# MiniCode — 面试讲解文档

> 轻量级 AI 编码助手 · 支持 CLI 和 Web 双界面 · 接入 DeepSeek / Anthropic 大模型

---

## 一、项目概况

### 一句话

> MiniCode 是一个轻量级 AI 编码助手，采用 **Model → Tool → Model** 自主决策循环架构，支持终端 CLI 和 Web 双界面，通过策略模式适配 DeepSeek、Anthropic 等多个大语言模型，内置 12 种编码工具完成文件操作、代码搜索、命令执行等开发任务。

### 技术栈

| 维度 | 选型 |
|------|------|
| 语言 | TypeScript 5.9（strict 模式） |
| 运行时 | Node.js 22+ |
| CLI 交互 | Readline + 原始 TTY 模式 |
| Web 前端 | 纯 HTML/CSS/JS（无框架 SPA） |
| 流式通信 | Server-Sent Events（SSE） |
| 参数校验 | Zod 4 |
| 差异对比 | diff 8（unified diff） |
| 容器化 | Docker + docker-compose |
| CI/CD | GitHub Actions |
| 测试 | Node.js 内置 test runner |

### 项目规模

- 27 个 TypeScript 源文件，~4000 行代码
- 6 个测试文件，21 个测试用例，100% 通过
- 12 个内置工具 + 27 个斜杠命令
- 2 个模型适配器 + 1 个 Mock 适配器
- Docker 多阶段构建 + CI/CD 流水线

---

## 二、架构设计

### 整体架构图

```
┌──────────────────────────────────────────────────────────┐
│                      Agent Loop                           │
│  ┌────────────┐     ┌──────────────┐    ┌────────────┐  │
│  │   Model    │────▶│    Tools     │───▶│   Model    │  │
│  │  Adapter   │     │   Registry   │    │  Adapter   │  │
│  └────────────┘     └──────────────┘    └────────────┘  │
│       │                    │                  │           │
│  ┌────┴────┐         ┌────┴────┐        ┌────┴────┐     │
│  │  SSE    │         │ 12 个   │        │ 系统    │     │
│  │ Stream  │         │  工具   │        │ 提示词  │     │
│  └─────────┘         └─────────┘        └─────────┘     │
└──────────────────────────────────────────────────────────┘
        │                          │
   ┌────┴────┐               ┌─────┴──────┐
   │  Web UI │  or  │ TUI CLI │
   └─────────┘       └────────────┘
```

### 核心设计模式

#### 1. 策略模式 — Model Adapter

```typescript
interface ModelAdapter {
  // 非流式：完整响应
  next(messages: ChatMessage[]): Promise<AgentStep>
  // 流式：逐 token 回调
  nextStream?(messages: ChatMessage[], callbacks?: StreamCallbacks): Promise<AgentStep>
}
```

三个实现：

| 适配器 | API 格式 | 特性 |
|--------|----------|------|
| DeepSeekModelAdapter | OpenAI compatible | SSE 流式、工具调用、60s 超时 |
| AnthropicModelAdapter | Anthropic Messages | Thinking 块、工具调用、指数退避重试 |
| MockModelAdapter | - | 固定响应，用于测试 |

**优点**：新增模型只需实现接口，无需修改 agent loop。

#### 2. 命令模式 — Tool System

每个工具是一个独立定义：

```typescript
type ToolDefinition<TInput> = {
  name: string                    // 模型调用的名称
  description: string             // 告诉模型这个工具做什么
  inputSchema: Record<string, unknown>  // JSON Schema（发给 LLM）
  schema: z.ZodType<TInput>       // Zod 运行时校验（服务端）
  run(input: TInput, context: ToolContext): Promise<ToolResult>
}
```

**12 个内置工具**：

| 工具 | 功能 | 典型场景 |
|------|------|----------|
| read_file | 读取文件（支持 offset/limit） | 查看代码 |
| write_file | 写入文件 | 生成代码 |
| list_files | 列出目录 | 探索项目结构 |
| grep_files | 搜索文件内容 | 查找引用 |
| modify_file | 替换文件（带 diff 预览） | 修改代码 |
| edit_file | 精确字符串替换 | 小改动 |
| patch_file | 批量替换 | 重构 |
| run_command | 执行终端命令 | 构建/测试 |
| ask_user | 向用户提问 | 澄清需求 |
| web_fetch | 抓取网页 | 查文档 |
| web_search | 搜索网页 | 信息检索 |
| load_skill | 加载 Skill 工作流 | 扩展能力 |

#### 3. 循环架构 — Agent Loop

核心流程：

```
用户输入
  ↓
1. 上下文管理
   - Snip compact：移除安全中间段
   - Micro compact：压缩工具结果
   - Context collapse：总结旧上下文
   - Budget control：截断 >100KB，总量 <500KB
  ↓
2. 模型调用
   - 有 onToken → nextStream（流式）
   - 无 onToken → next（非流式）
  ↓
3. 响应处理
   ┌─ 文本响应 → 返回给用户
   └─ 工具调用 → 执行工具 → 结果注入 → 回到步骤 2
  ↓
4. 完成或达到最大步数
```

#### 4. SSE 流式响应

```
Client                    Server                  DeepSeek API
  │                         │                         │
  │── POST /api/chat ──────▶│                         │
  │                         │── stream: true ────────▶│
  │                         │                         │── δ.content
  │◀── event: token ────────│─────────────────────────│
  │                         │                         │── δ.content
  │◀── event: token ────────│─────────────────────────│
  │                         │                         │── finish_reason
  │◀── event: done ─────────│─────────────────────────│
```

---

## 三、关键技术决策

### 1. 为什么用 Node.js 而非 Python？

Python 的 AI 生态更成熟，但 MiniCode 是 **编码助手**，核心场景是文件操作和命令执行。Node.js 在这些场景有优势：
- 事件驱动 + 非阻塞 I/O 适合 SSE 流式
- TypeScript 类型系统对工具接口的约束更好
- 前后端统一语言，降低维护成本

### 2. 为什么用 SSE 而非 WebSocket？

SSE 是单向（服务端→客户端）推流协议，**正好匹配 AI 聊天场景**：用户发消息（POST），服务端流式推回 token。WebSocket 是双向的，对单方向场景过于复杂。SSE 还天然支持 HTTP/2 多路复用。

### 3. 为什么用 Zod 做参数校验？

LLM 生成的工具调用参数不可信。Zod 提供：
- 运行时类型检查（TypeScript 只在编译期）
- 清晰的错误信息（"expected string, got number"）
- 支持复杂嵌套结构（工具参数往往深度嵌套）

### 4. 为什么要做 Tool Result Budget？

一个工具可能返回几百 KB 的编译输出，全部发回模型会撑爆上下文窗口。策略：
- **单结果截断**：>100KB 自动截断
- **总量控制**：5MB 预算上限，超出部分丢弃
- **可恢复**：截断内容保存在内存中，需要时可展开

### 5. 为什么选 DeepSeek 作为默认模型？

- **性价比**：DeepSeek API 比同类便宜 10-20 倍
- **兼容性**：完全兼容 OpenAI API 格式
- **中文支持**：中文理解能力强
- **工具调用**：完善的 function calling 支持

---

## 四、代码质量

### 测试覆盖

```
6 个测试文件，21 个测试用例，100% 通过

test/
├── path-utils.test.ts          # 路径解析（4 用例）
├── tool.test.ts                 # 工具注册（3 用例）
├── tool-registry.test.ts        # 工具注册表（4 用例）
├── tool-result-storage.test.ts  # 预算管理（4 用例）
├── token-estimator.test.ts      # Token 估算（3 用例）
├── cli-commands.test.ts         # 斜杠命令（3 用例）
```

### TypeScript 配置

严格模式已启用：`strict: true`、`noUnusedLocals`、`esModuleInterop`

### 代码规范

ESLint + typescript-eslint 已配置，CI 中自动检查。

---

## 五、演示场景

### 场景 1：基本对话（30 秒）

```
输入：帮我看看这个项目的结构
预期：调用 list_files → 列出目录 → 模型分析项目结构
```

### 场景 2：文件修改（1 分钟）

```
输入：在 README.md 末尾加一行 "Hello World"
预期：read_file → 读取内容 → edit_file → 修改 → 返回结果
```

### 场景 3：流式效果（30 秒）

```
打开 Web UI → 输入任意问题 → 观察逐 token 出现
说明：这是 SSE 流式效果，每个 token 到达立即渲染
```

---

## 六、面试常见问题

### Q: 这个项目是独立完成的吗？

> 是的。我从零开始设计架构、实现代码、编写测试、配置 Docker 和 CI/CD。项目参考了 Claude Code 的工作模式（model→tool→model），但所有代码都是自己写的。

### Q: 最大的技术挑战是什么？

> **流式工具调用**。DeepSeek 的流式 API 中，工具调用参数是分多个 SSE 事件逐步到达的（每个 token 一个 event）。我需要在客户端按 index 分组累积参数片段，等 finish_reason 为 "tool_calls" 时再合并成完整参数。

### Q: 为什么选择自己实现而不是用 LangChain？

> LangChain 太重型，抽象层次太多，调试困难。MiniCode 的核心逻辑只有 200 行（agent-loop.ts），读完就能理解整个流程。自己做能完全控制每一层的行为。

### Q: 如何保证代码质量？

> 1. TypeScript strict 模式，编译期拦截类型错误
> 2. Zod 运行时校验工具参数
> 3. 21 个测试用例覆盖核心模块
> 4. ESLint 代码风格检查
> 5. CI/CD 流水线自动执行上述所有步骤

### Q: 如果模型返回恶意指令怎么办？

> MiniCode 有三级权限系统：
> 1. 命令级别：git reset --hard、rm -rf 等危险命令需要用户确认
> 2. 路径级别：写入 cwd 之外需要授权
> 3. 编辑级别：每次文件修改展示 diff 预览，用户确认后才执行

### Q: 有什么可以改进的地方？

> 1. **持久化**：当前会话存储在内存中，重启丢失。可以用 SQLite 做持久化。
> 2. **文件上传**：Web UI 不支持上传文件，可以拖拽文件自动读取。
> 3. **多模态**：支持图片输入，模型可以分析截图。
> 4. **插件系统**：允许用户自定义工具。

---

## 七、简历描述建议

### 中文版

> **MiniCode** — 全栈 AI 编码助手（TypeScript, Node.js, DeepSeek）
> 
> 独立设计并实现了一款轻量级 AI 编码助手，采用 Model→Tool→Model 自主决策循环架构，支持 CLI 和 Web 双界面。核心设计使用策略模式实现 DeepSeek / Anthropic 多模型切换，逻辑与模型解耦。内置 12 种编码工具，通过 Zod 运行时校验保障工具调用安全。实现 SSE 流式响应，前端逐 token 实时渲染。项目 Docker 容器化部署，CI/CD 流水线自动化测试，21 个测试用例覆盖核心模块，TypeScript strict 模式零编译错误。

### English Version

> **MiniCode** — Full-stack AI Coding Assistant (TypeScript, Node.js, DeepSeek)
> 
> Independently designed and built a lightweight AI coding assistant with a Model→Tool→Model autonomous decision loop, supporting both CLI and Web interfaces. The architecture uses the Strategy pattern to support multiple LLM providers (DeepSeek, Anthropic), decoupling model logic from the agent loop. Built 12 coding tools with Zod runtime validation for safe tool execution. Implemented SSE streaming for real-time token-by-token response rendering. Docker containerized with CI/CD pipeline, 21 test cases covering core modules, zero TypeScript strict mode compilation errors.

---

## 八、项目链接

- **源码**：`C:\Users\Administrator\Documents\Codex\2026-06-23\minicode-1-minicode-model-tool-model`
- **压缩包**：`C:\Users\Administrator\Desktop\MiniCode-Project.zip`
- **核心文档**：`README.md`（项目概述）、`ARCHITECTURE.md`（架构详解）
- **启动方式**：`npm install && npm run webui`