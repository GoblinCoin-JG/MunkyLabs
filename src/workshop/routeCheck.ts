import { maxFrames, maxSteps, parseCheck, totalFrames, type Key, type Step } from '../checks/model.ts'

// A route is a hypothesis about the controls. Prepare a regular, editable
// check and let the creator decide whether and when to test or save it.
export function routeCheck(path: number[], width: number, frames: number, continuous: boolean) {
  const steps: Step[] = []
  if (!Number.isInteger(width) || width < 1 || !Number.isInteger(frames) || frames < 1 || frames > 30)
    return { error: 'Use 1 to 30 frames per tile.' }
  for (let i = 1; i < path.length; i++) {
    const left = path[i - 1],
      right = path[i]
    const dx = (right % width) - (left % width),
      dy = Math.floor(right / width) - Math.floor(left / width)
    if (!Number.isInteger(dx) || !Number.isInteger(dy) || Math.max(Math.abs(dx), Math.abs(dy)) !== 1)
      return { error: 'Use a continuous path of adjacent tiles.' }
    const keys: Key[] = []
    if (dx) keys.push(dx > 0 ? 'ArrowRight' : 'ArrowLeft')
    if (dy) keys.push(dy > 0 ? 'ArrowDown' : 'ArrowUp')
    const previous = steps.at(-1)
    if (continuous && previous?.keys?.join() === keys.join() && previous.frames + frames <= 300)
      previous.frames += frames
    else steps.push({ frames, keys })
  }
  if (!steps.length) return { error: 'Choose two different tiles.' }
  if (steps.length > maxSteps)
    return {
      error:
        'Use up to ' +
        maxSteps +
        ' actions. Choose closer markers' +
        (continuous ? '.' : ' or hold keys along straight sections.'),
    }
  if (totalFrames(steps) > maxFrames)
    return { error: 'Shorten the route or use fewer frames per tile to stay under 30 seconds.' }
  const cell = (n: number) => 1 + (n % width) + ', ' + (1 + Math.floor(n / width))
  const check = parseCheck({
    name: 'Route · ' + cell(path[0]) + ' → ' + cell(path.at(-1)!),
    steps,
    expect: { kind: 'win' },
  })
  if (!check) return { error: 'Check the route and the timing.' }
  return { check }
}
