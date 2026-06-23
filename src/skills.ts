import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'

export type SkillSummary = { name: string; description: string; source: string }

const SKILL_DIR_CANDIDATES = [path.join(os.homedir(), '.mini-code', 'skills'), path.join(os.homedir(), '.claude', 'skills')]

export async function discoverSkills(cwd: string): Promise<SkillSummary[]> {
  const allDirs = [...SKILL_DIR_CANDIDATES, path.join(cwd, '.mini-code', 'skills')]
  const results: SkillSummary[] = []
  const seen = new Set<string>()
  for (const dir of allDirs) {
    try {
      const entries = await readdir(dir, { withFileTypes: true })
      for (const entry of entries) {
        if (!entry.isDirectory()) continue
        const skillDir = path.join(dir, entry.name)
        try {
          const content = await readFile(path.join(skillDir, 'SKILL.md'), 'utf8')
          const firstLine = content.trim().split('\n')[0] ?? ''
          const description = firstLine.replace(/^#\s*/, '').trim() || entry.name
          const key = entry.name.toLowerCase()
          if (seen.has(key)) continue
          seen.add(key)
          results.push({ name: entry.name, description, source: skillDir })
        } catch { continue }
      }
    } catch { continue }
  }
  return results
}
