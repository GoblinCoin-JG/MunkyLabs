export const categories = {
  project: 'Premise and art direction',
  design: 'Design decisions',
  tasks: 'Production plan',
  world: 'World guide',
  discussion: 'Previous chat messages',
  history: 'Change log',
  cards: 'Canvas notes and art references',
  storyboard: 'Storyboard notes',
  tools: 'Tool directory',
  checks: 'Playtest summaries',
  samples: 'Game data samples',
}
export type Category = keyof typeof categories
export const categoryKeys = Object.keys(categories) as Category[]
const key = (projectId: string) => 'munkylabs/brief-settings/1/' + projectId
const fallback = new Map<string, Category[]>()
export const sharingChange = 'munkylabs:brief-settings'
export function readExclusions(projectId: string): Category[] {
  const cached = fallback.get(projectId)
  if (cached) return cached
  try {
    const value = JSON.parse(sessionStorage.getItem(key(projectId)) || '[]')
    if (Array.isArray(value)) return categoryKeys.filter((k) => value.includes(k))
  } catch {}
  return []
}
export function rememberExclusions(projectId: string, omit: Category[]) {
  const choices = categoryKeys.filter((k) => omit.includes(k))
  fallback.set(projectId, choices)
  let kept = true
  try {
    sessionStorage.setItem(key(projectId), JSON.stringify(choices))
  } catch {
    kept = false
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(sharingChange))
  return kept
}
