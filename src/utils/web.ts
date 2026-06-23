export type WebSearchResult = {
  title: string
  url: string
  snippet: string
}

export function parseWebResults(input: unknown): WebSearchResult[] {
  if (typeof input !== 'string') return []
  try {
    const parsed = JSON.parse(input)
    if (Array.isArray(parsed)) return parsed
    return []
  } catch {
    return []
  }
}
