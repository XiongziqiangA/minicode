import type { ToolRegistry } from './tool.js'
import type { ChatMessage, ModelAdapter, ProviderUsage, StepDiagnostics, ToolCall, StreamCallbacks } from './types.js'

type OpenAIMessage = {
  role: 'system' | 'user' | 'assistant' | 'tool'
  content: string
  tool_calls?: Array<{
    id: string
    type: 'function'
    function: { name: string; arguments: string }
  }>
  tool_call_id?: string
}

type OpenAIChoice = {
  message: OpenAIMessage
  finish_reason: string | null
}

type OpenAIResponse = {
  id: string
  choices: OpenAIChoice[]
  usage?: { prompt_tokens: number; completion_tokens: number; total_tokens: number }
}

function toDeepSeekMessages(messages: ChatMessage[]): OpenAIMessage[] {
  const result: OpenAIMessage[] = []
  let pendingToolCalls: Array<{
    id: string
    type: 'function'
    function: { name: string; arguments: string }
  }> = []
  let pendingToolResults: OpenAIMessage[] = []

  for (const msg of messages) {
    if (msg.role === 'system') {
      result.push({ role: 'system', content: msg.content })
    } else if (msg.role === 'user') {
      // Flush any pending tool calls/results first
      if (pendingToolCalls.length > 0) {
        result.push({
          role: 'assistant',
          content: null as any,
          tool_calls: pendingToolCalls,
        })
        pendingToolCalls = []
      }
      if (pendingToolResults.length > 0) {
        result.push(...pendingToolResults)
        pendingToolResults = []
      }
      result.push({ role: 'user', content: msg.content })
    } else if (msg.role === 'assistant' || msg.role === 'assistant_progress') {
      if (pendingToolCalls.length > 0) {
        result.push({
          role: 'assistant',
          content: null as any,
          tool_calls: pendingToolCalls,
        })
        pendingToolCalls = []
      }
      if (pendingToolResults.length > 0) {
        result.push(...pendingToolResults)
        pendingToolResults = []
      }
      if (msg.content.trim()) {
        result.push({ role: 'assistant', content: msg.content })
      }
    } else if (msg.role === 'assistant_tool_call') {
      pendingToolCalls.push({
        id: msg.toolUseId,
        type: 'function',
        function: {
          name: msg.toolName,
          arguments: typeof msg.input === 'string' ? msg.input : JSON.stringify(msg.input),
        },
      })
    } else if (msg.role === 'tool_result') {
      pendingToolResults.push({
        role: 'tool',
        tool_call_id: msg.toolUseId,
        content: msg.isError ? 'Error: ' + msg.content : msg.content,
      })
    } else if (msg.role === 'assistant_thinking') {
      // Skip thinking blocks - DeepSeek doesn't support them
    } else if (msg.role === 'context_summary') {
      if (pendingToolCalls.length > 0) {
        result.push({ role: 'assistant', content: null as any, tool_calls: pendingToolCalls })
        pendingToolCalls = []
      }
      if (pendingToolResults.length > 0) {
        result.push(...pendingToolResults)
        pendingToolResults = []
      }
      result.push({ role: 'user', content: '[Context Summary from earlier conversation]\n' + msg.content })
    } else if (msg.role === 'snip_boundary') {
      result.push({ role: 'user', content: '[Snipped earlier conversation context. Continue as before.]' })
    }
  }

  // Flush remaining
  if (pendingToolCalls.length > 0) {
    result.push({ role: 'assistant', content: null as any, tool_calls: pendingToolCalls })
    pendingToolCalls = []
  }
  if (pendingToolResults.length > 0) {
    result.push(...pendingToolResults)
    pendingToolResults = []
  }

  return result
}

function parseAssistantContent(content: string): { content: string; kind?: 'final' | 'progress' } {
  const trimmed = content.trim()
  if (!trimmed) return { content: '' }
  const markers = [
    { prefix: '<final>', kind: 'final' as const },
    { prefix: '[FINAL]', kind: 'final' as const },
    { prefix: '<progress>', kind: 'progress' as const },
    { prefix: '[PROGRESS]', kind: 'progress' as const },
  ]
  for (const marker of markers) {
    if (trimmed.startsWith(marker.prefix)) {
      return {
        content: trimmed.slice(marker.prefix.length).trim().replace(/<\/(final|progress)>/gi, '').trim(),
        kind: marker.kind,
      }
    }
  }
  return { content: trimmed }
}

const DEEPSEEK_DEFAULT_MODEL = 'deepseek-chat'
const DEEPSEEK_DEFAULT_URL = 'https://api.deepseek.com/v1/chat/completions'

export class DeepSeekModelAdapter implements ModelAdapter {
  constructor(
    private readonly tools: ToolRegistry,
    private readonly apiKey: string,
    private readonly baseUrl: string = DEEPSEEK_DEFAULT_URL,
    private readonly model: string = DEEPSEEK_DEFAULT_MODEL,
  ) {}

  async next(messages: ChatMessage[]) {
    const deepseekMessages = toDeepSeekMessages(messages)
    const tools = this.tools.list().map(t => ({
      type: 'function' as const,
      function: {
        name: t.name,
        description: t.description,
        parameters: t.inputSchema as Record<string, unknown>,
      },
    }))

    const requestBody = {
      model: this.model,
      messages: deepseekMessages,
      tools: tools.length > 0 ? tools : undefined,
      tool_choice: tools.length > 0 ? 'auto' as const : undefined,
      max_tokens: 4096,
      stream: false,
    }

const timeoutSignal = AbortSignal.timeout(60000);
        const url = this.baseUrl.endsWith('/v1/chat/completions') ? this.baseUrl : this.baseUrl.replace(/\/$/, '') + '/v1/chat/completions'

    const response = await fetch(url, {
      signal: timeoutSignal,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + this.apiKey,
      },
      body: JSON.stringify(requestBody),
    })

    if (!response.ok) {
      const errText = await response.text()
      throw new Error('DeepSeek API error (' + response.status + '): ' + errText)
    }

    const data = (await response.json()) as OpenAIResponse
    const choice = data.choices?.[0]
    if (!choice) throw new Error('DeepSeek API returned empty response')

    const msg = choice.message
    const usage: ProviderUsage | undefined = data.usage ? {
      inputTokens: data.usage.prompt_tokens,
      outputTokens: data.usage.completion_tokens,
      totalTokens: data.usage.total_tokens,
      source: 'deepseek',
    } : undefined

    if (msg.tool_calls && msg.tool_calls.length > 0) {
      const calls: ToolCall[] = msg.tool_calls.map(tc => ({
        id: tc.id,
        toolName: tc.function.name,
        input: (() => {
          try { return JSON.parse(tc.function.arguments) } catch { return tc.function.arguments }
        })(),
      }))
      const parsedContent = msg.content ? parseAssistantContent(msg.content) : { content: '' }
      return {
        type: 'tool_calls' as const,
        calls,
        content: parsedContent.content || undefined,
        contentKind: parsedContent.kind === 'progress' ? 'progress' as const : undefined,
        usage,
        diagnostics: { stopReason: choice.finish_reason ?? undefined },
      }
    }

    const parsed = parseAssistantContent(msg.content ?? '')
    return {
      type: 'assistant' as const,
      content: parsed.content,
      kind: parsed.kind,
      usage,
      diagnostics: { stopReason: choice.finish_reason ?? undefined },
    }
  }

  async nextStream(messages: ChatMessage[], callbacks?: StreamCallbacks) {
    const runtime = { model: "deepseek-chat" };
    const deepseekMessages = toDeepSeekMessages(messages);
    const tools = this.tools.list().map(t => ({
      type: "function" as const,
      function: {
        name: t.name,
        description: t.description,
        parameters: t.inputSchema as Record<string, unknown>,
      },
    }));

    const requestBody = {
      model: this.model,
      messages: deepseekMessages,
      tools: tools.length > 0 ? tools : undefined,
      tool_choice: tools.length > 0 ? "auto" as const : undefined,
      max_tokens: 4096,
      stream: true,
    };

    const timeoutSignal = AbortSignal.timeout(60000);
    const url = this.baseUrl.endsWith("/v1/chat/completions")
      ? this.baseUrl
      : this.baseUrl.replace(/$/, "") + "/v1/chat/completions";

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + this.apiKey,
      },
      body: JSON.stringify(requestBody),
      signal: timeoutSignal,
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error("DeepSeek API error (" + response.status + "): " + errText);
    }

    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let textContent = "";
    let toolCallAccumulators: Map<number, { id?: string; name?: string; arguments: string }> = new Map();
    let streamUsage: ProviderUsage | undefined;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split("\n");
      buffer = lines.pop() || "";

      for (const line of lines) {
        if (!line.startsWith("data: ")) continue;
        const data = line.slice(6).trim();
        if (data === "[DONE]") continue;

        let parsed: any;
        try { parsed = JSON.parse(data); } catch { continue; }

        const choice = parsed.choices?.[0];
        if (!choice) continue;
        const delta = choice.delta || {};

        // Text content streaming
        if (delta.content) {
          textContent += delta.content;
          callbacks?.onToken?.(delta.content);
        }

        // Tool call streaming
        if (delta.tool_calls) {
          for (const tc of delta.tool_calls) {
            const idx = tc.index ?? 0;
            if (!toolCallAccumulators.has(idx)) {
              toolCallAccumulators.set(idx, { arguments: "" });
            }
            const acc = toolCallAccumulators.get(idx)!;
            if (tc.id) acc.id = tc.id;
            if (tc.function?.name) acc.name = tc.function.name;
            if (tc.function?.arguments) acc.arguments += tc.function.arguments;
          }
        }

        // Usage from last chunk
        if (parsed.usage) {
          streamUsage = {
            inputTokens: parsed.usage.prompt_tokens || 0,
            outputTokens: parsed.usage.completion_tokens || 0,
            totalTokens: parsed.usage.total_tokens || 0,
            source: "deepseek",
          };
        }

        // Finish reason
        if (choice.finish_reason === "tool_calls" && toolCallAccumulators.size > 0) {
          const calls: ToolCall[] = [];
          for (const [, acc] of toolCallAccumulators) {
            if (acc.id && acc.name) {
              let input: any = acc.arguments;
              try { input = JSON.parse(acc.arguments); } catch {}
              calls.push({ id: acc.id, toolName: acc.name, input });
            }
          }
          const parsedContent = textContent.trim()
            ? parseAssistantContent(textContent)
            : { content: "" };
          return {
            type: "tool_calls" as const,
            calls,
            content: parsedContent.content || undefined,
            contentKind: parsedContent.kind === "progress" ? "progress" as const : undefined,
            usage: streamUsage,
            diagnostics: { stopReason: "tool_calls" },
          };
        }

        if (choice.finish_reason === "stop") {
          const parsed = parseAssistantContent(textContent);
          return {
            type: "assistant" as const,
            content: parsed.content,
            kind: parsed.kind,
            usage: streamUsage,
            diagnostics: { stopReason: "stop" },
          };
        }
      }
    }

    // Fallback: if stream ended without explicit finish
    const parsed = parseAssistantContent(textContent);
    return {
      type: "assistant" as const,
      content: parsed.content,
      kind: parsed.kind,
      usage: streamUsage,
      diagnostics: { stopReason: "stop" },
    };
  }

}

