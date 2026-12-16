import { openPlayer, actionLabel } from './openPlayer'
import type { GameConfig } from './types'
import { mountGame } from './runtime'
export function start(config: GameConfig) {
  return openPlayer(() => play(config))
}
function play(config: GameConfig) {
  const canvas = document.querySelector('canvas')!
  const score = document.getElementById('score')!,
    hint = document.getElementById('hint')!
  const controller = mountGame(canvas, config, (s) => {
    score.textContent = [config.title, s.target, s.score + ' / ' + s.goal].join('   ·   ')
    hint.textContent = s.won ? 'Complete! Press R to restart.' : s.hint
  })
  canvas.focus()
  document.getElementById('reset')!.onclick = () => {
    controller.reset()
    canvas.focus()
  }
  if (config.kind === 'puzzle') return
  const labels: Record<string, string> = {
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Space: actionLabel(config.kind === 'platformer' ? 'Jump' : 'Boost'),
  }
  for (const [code, label] of Object.entries(labels)) {
    if (config.kind === 'platformer' && ['ArrowUp', 'ArrowDown'].includes(code)) continue
    const b = document.createElement('button')
    b.textContent = label
    b.setAttribute('aria-label', code === 'Space' ? label : code.slice(5))
    b.onpointerdown = (e) => {
      e.preventDefault()
      b.setPointerCapture(e.pointerId)
      controller.input(code, true)
    }
    b.onlostpointercapture = () => controller.input(code, false)
    document.querySelector('nav')!.appendChild(b)
  }
}
