export type InitReport = {
  createdDirs: string[]
  existingDirs: string[]
  createdFiles: string[]
  existingFiles: string[]
  gitignoreEntries: string[]
  errors: string[]
}

export async function initializeRepo(_cwd: string): Promise<InitReport> {
  return { createdDirs: [], existingDirs: [], createdFiles: [], existingFiles: [], gitignoreEntries: [], errors: [] }
}

export function renderInitReport(report: InitReport): string {
  const lines: string[] = []
  if (report.createdDirs.length > 0) lines.push("Created directories:")
  for (const d of report.createdDirs) lines.push("  " + d)
  if (report.createdFiles.length > 0) lines.push("Created files:")
  for (const f of report.createdFiles) lines.push("  " + f)
  if (report.existingFiles.length > 0) lines.push("Already exists:")
  for (const f of report.existingFiles) lines.push("  " + f)
  if (report.errors.length > 0) lines.push("Errors:")
  for (const e of report.errors) lines.push("  " + e)
  return lines.join("\n") || "Project already initialized."
}
