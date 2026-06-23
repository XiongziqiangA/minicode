export function summarizeMcpServers(
  servers: import("./mcp.js").McpServerSummary[],
): { total: number; connected: number; connecting: number; disabled: number; error: number } {
  let total = 0; let connected = 0; let connecting = 0; let disabled = 0; let error = 0
  for (const s of servers) {
    total++
    if (s.status === "connected") connected++
    else if (s.status === "connecting") connecting++
    else if (s.status === "disabled") disabled++
    else if (s.status === "error") error++
  }
  return { total, connected, connecting, disabled, error }
}

export type McpHydrationResult = {
  tools: import("./tool.js").ToolDefinition<unknown>[]
  servers: import("./mcp.js").McpServerSummary[]
  dispose: () => Promise<void>
}

export async function createMcpBackedTools(_args: {
  cwd: string
  mcpServers: Record<string, import("./config.js").McpServerConfig>
}): Promise<McpHydrationResult> {
  return { tools: [], servers: [], dispose: async () => {} }
}
