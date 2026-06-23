import { loadRuntimeConfig, saveMiniCodeSettings, MINI_CODE_SETTINGS_PATH, MINI_CODE_MCP_PATH, MINI_CODE_PERMISSIONS_PATH, CLAUDE_SETTINGS_PATH } from './config.js'
import { initializeRepo, renderInitReport } from './init.js'
import { discoverInstructionFiles, renderMemoryReport } from './memory.js'
import type { ToolRegistry } from './tool.js'

export type SlashCommand = { name: string; usage: string; description: string }

export const SLASH_COMMANDS: SlashCommand[] = [
  { name: '/help', usage: '/help', description: 'Show available slash commands.' },
  { name: '/tools', usage: '/tools', description: 'List tools available to the coding agent.' },
  { name: '/status', usage: '/status', description: 'Show current model and config source.' },
  { name: '/model', usage: '/model', description: 'Show the current model.' },
  { name: '/model', usage: '/model <model-name>', description: 'Persist a model override into settings.json.' },
  { name: '/config-paths', usage: '/config-paths', description: 'Show config paths.' },
  { name: '/skills', usage: '/skills', description: 'List discovered SKILL.md workflows.' },
  { name: '/mcp', usage: '/mcp', description: 'Show configured MCP servers.' },
  { name: '/resume', usage: '/resume', description: 'Resume a saved session.' },
  { name: '/rename', usage: '/rename <name>', description: 'Rename the current session.' },
  { name: '/new', usage: '/new', description: 'Clear saved session and start fresh.' },
  { name: '/fork', usage: '/fork', description: 'Fork current session into a new independent session.' },
  { name: '/permissions', usage: '/permissions', description: 'Show permission storage path.' },
  { name: '/exit', usage: '/exit', description: 'Exit mini-code.' },
  { name: '/ls', usage: '/ls [path]', description: 'List files in a directory.' },
  { name: '/grep', usage: '/grep <pattern>::[path]', description: 'Search text in files.' },
  { name: '/read', usage: '/read <path>', description: 'Read a file directly.' },
  { name: '/write', usage: '/write <path>::<content>', description: 'Write a file directly.' },
  { name: '/modify', usage: '/modify <path>::<content>', description: 'Replace a file with reviewable diff.' },
  { name: '/edit', usage: '/edit <path>::<search>::<replace>', description: 'Edit a file by exact replacement.' },
  { name: '/patch', usage: '/patch <path>::<search1>::<replace1>::...', description: 'Apply multiple replacements.' },
  { name: '/cmd', usage: '/cmd [cwd::]<command>', description: 'Run an allowed development command.' },
  { name: '/compact', usage: '/compact', description: 'Compress conversation context.' },
  { name: '/collapse', usage: '/collapse', description: 'Project old context into summaries.' },
  { name: '/snip', usage: '/snip', description: 'Remove a safe middle segment of context.' },
  { name: '/init', usage: '/init', description: 'Create .mini-code/ and MINI.md in the project.' },
  { name: '/memory', usage: '/memory', description: 'Show instruction files loaded into the system prompt.' },
]

export function formatSlashCommands(): string {
  return SLASH_COMMANDS.map(c => c.usage + '  ' + c.description).join('\n')
}

export function findMatchingSlashCommands(input: string): string[] {
  return SLASH_COMMANDS.map(c => c.usage).filter(u => u.startsWith(input))
}

export function completeSlashCommand(line: string): [string[], string] {
  const hits = SLASH_COMMANDS.map(c => c.usage).filter(u => u.startsWith(line))
  return [hits.length > 0 ? hits : SLASH_COMMANDS.map(c => c.usage), line]
}

export async function tryHandleLocalCommand(
  input: string,
  context?: { cwd?: string; tools?: ToolRegistry; permissionSummary?: string[] },
): Promise<string | null> {
  const cwd = context?.cwd ?? process.cwd()
  if (input === '/' || input === '/help') return formatSlashCommands()
  if (input === '/config-paths') {
    return [ 'mini-code settings: ' + MINI_CODE_SETTINGS_PATH, 'mini-code permissions: ' + MINI_CODE_PERMISSIONS_PATH, 'mini-code mcp: ' + MINI_CODE_MCP_PATH, 'compat fallback: ' + CLAUDE_SETTINGS_PATH ].join('\n')
  }
  if (input === '/permissions') return 'permission store: ' + MINI_CODE_PERMISSIONS_PATH
  if (input === '/skills') {
    const skills = context?.tools?.getSkills() ?? []
    if (skills.length === 0) return 'No skills discovered.'
    return skills.map(s => s.name + '  ' + s.description + '  [' + s.source + ']').join('\n')
  }
  if (input === '/mcp') {
    const servers = context?.tools?.getMcpServers() ?? []
    if (servers.length === 0) return 'No MCP servers configured.'
    return servers.map(s => s.name + '  status=' + s.status + '  tools=' + s.toolCount).join('\n')
  }
  if (input === '/status') {
    try {
      const runtime = await loadRuntimeConfig()
      return 'model: ' + runtime.model + '\nbaseUrl: ' + runtime.baseUrl + '\n' + runtime.sourceSummary
    } catch { return 'No runtime config loaded.' }
  }
  if (input === '/init') {
    const report = await initializeRepo(cwd)
    return renderInitReport(report)
  }
  if (input === '/memory') {
    const files = await discoverInstructionFiles(cwd)
    return renderMemoryReport(files, cwd)
  }
  if (input === '/model') {
    try {
      const runtime = await loadRuntimeConfig()
      return 'current model: ' + runtime.model
    } catch { return 'No model configured.' }
  }
  if (input.startsWith('/model ')) {
    const model = input.slice('/model '.length).trim()
    if (!model) return 'Usage: /model <model-name>'
    await saveMiniCodeSettings({ model })
    return 'saved model=' + model + ' to ' + MINI_CODE_SETTINGS_PATH
  }
  return null
}
