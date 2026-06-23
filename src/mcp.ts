import path from "node:path"

export type McpServerSummary = {
  name: string
  command: string
  status: "connecting" | "connected" | "disabled" | "error"
  toolCount: number
  resourceCount?: number
  promptCount?: number
  error?: string
  protocol?: string
}
