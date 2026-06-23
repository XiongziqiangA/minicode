import type { McpServerSummary } from './mcp.js'
import type { SkillSummary } from './skills.js'
import { loadMemory } from './memory.js'

export async function buildSystemPrompt(
  cwd: string,
  permissionSummary: string[] = [],
  extras?: { skills?: SkillSummary[]; mcpServers?: McpServerSummary[] },
): Promise<string> {
  const parts = [
    '你是 MiniCode，一个轻量级终端编码助手。',
    '你需要查看代码仓库、使用工具、完成编码任务，清晰地解释结果。',
    '优先使用工具：读取文件、搜索代码、编辑文件、运行验证命令。',
    '当前工作目录: ' + cwd,
    '可以访问 cwd 之外的路径，但可能需要权限审批。',
    '修改代码时保持最小改动，注重实用性。',
    '如果用户明确要求构建、修改、优化或生成代码，直接执行而不是停留在计划阶段。',
    '如需用户澄清，使用 ask_user 工具提出一个简洁的问题，等待回复。不要以普通文本提问。',
    '不要替用户做主观审美选择（颜色、视觉风格、文案语气、命名等）。',
    '使用 read_file 时注意头部字段。如果标记 TRUNCATED: yes，继续用更大的 offset 读取。',
    '如果用户提到技能名称或明确要求某个技能对应的工作流，调用 load_skill 后再执行。',
    '结构化响应协议：',
    '- 还在工作中、将继续调用工具时，以 <progress> 开头。',
    '- 任务真正完成、准备交还控制权时，以 <final> 开头。',
    '- 需要用户澄清时使用 ask_user 工具，该工具会结束本轮等待用户输入。',
    '- 进度更新后不要停止，继续下一步。',
    '- 不带 <progress> 的纯文本视为本回合完成的助手消息。',
  ]
  if (permissionSummary.length > 0) {
    parts.push('权限上下文:\n' + permissionSummary.join('\n'))
  }
  const skills = extras?.skills ?? []
  if (skills.length > 0) {
    parts.push('可用技能:\n' + skills.map(s => '- ' + s.name + ': ' + s.description).join('\n'))
  } else {
    parts.push('可用技能:\n- 未发现')
  }
  const mcpServers = extras?.mcpServers ?? []
  if (mcpServers.length > 0) {
    parts.push('配置的 MCP 服务器:\n' + mcpServers.map(s => '- ' + s.name + ': ' + s.status + ', tools=' + s.toolCount).join('\n'))
  }
  const memorySection = await loadMemory(cwd)
  if (memorySection) parts.push(memorySection)
  return parts.join('\n\n')
}
