import path from 'node:path'

/**
 * Resolve a file path against a working directory.
 * Handles both absolute paths (Unix /... and Windows C:\...) and relative paths.
 */
export function resolvePath(inputPath: string, cwd: string): string {
  if (path.isAbsolute(inputPath)) return inputPath
  return path.resolve(cwd, inputPath)
}

/**
 * Resolve an optional path, falling back to cwd when not provided.
 */
export function resolveOptionalPath(inputPath: string | undefined, cwd: string): string {
  if (!inputPath) return cwd
  return resolvePath(inputPath, cwd)
}
