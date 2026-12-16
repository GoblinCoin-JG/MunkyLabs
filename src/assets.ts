// A standalone build injects its own bundled artwork and player URLs.
// The Vite edition serves them directly from public/.
declare const MUNKY_BUNDLE: Record<string, string> | undefined
export function asset(path: string) {
  return (typeof MUNKY_BUNDLE !== 'undefined' && MUNKY_BUNDLE?.[path]) || path
}
