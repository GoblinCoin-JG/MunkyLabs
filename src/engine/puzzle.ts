import { clamp, seeded } from './types'
import type { GameConfig, GameStatus, World } from './types'

export function puzzle(canvas: HTMLCanvasElement, c: GameConfig, s: GameStatus): World {
  const ctx = canvas.getContext('2d')!
  const n = Math.max(2, Math.floor(Math.sqrt(c.goal)))
  const cells = new Array<boolean>(n * n).fill(false)
  let cell = 60,
    left = 0,
    top = 0
  function flip(x: number, y: number) {
    for (const [dx, dy] of [
      [0, 0],
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ]) {
      const u = x + dx,
        v = y + dy
      if (u >= 0 && u < n && v >= 0 && v < n) cells[v * n + u] = !cells[v * n + u]
    }
  }
  function score() {
    s.score = cells.filter((v) => !v).length
    s.won = s.score === s.goal
  }
  function select(x: number, y: number, play = false) {
    s.x = clamp(Math.floor(x), 0, n - 1)
    s.y = clamp(Math.floor(y), 0, n - 1)
    if (play) {
      flip(s.x, s.y)
      score()
    }
  }
  const ink = c.timeOfDay === 'night' ? '#1e2338' : c.timeOfDay === 'sunset' ? '#6a3545' : '#1a424f'
  function tile(x: number, y: number, size: number, fill: string, stroke?: string) {
    ctx.beginPath()
    ctx.roundRect(x, y, size, size, size * 0.22)
    ctx.fillStyle = fill
    ctx.fill()
    if (stroke) {
      ctx.strokeStyle = stroke
      ctx.lineWidth = size * 0.045
      ctx.stroke()
    }
  }
  return {
    reset() {
      s.hint = 'Flip a tile and its neighbors · Click or use arrows and Space'
      s.goal = n * n
      s.z = 0
      select(0, 0)
      const rnd = seeded(c.seed)
      // Toggling from a solved board guarantees a solution for every seed.
      cells.fill(false)
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (rnd() < 0.48) flip(x, y)
      if (!cells.includes(true)) flip(n - 1, n - 1)
      score()
    },
    teleport({ x, y }) {
      select(x, y)
    },
    resize(w, h) {
      canvas.width = w
      canvas.height = h
      cell = Math.min(w * 0.85, h * 0.65) / n
      left = (w - n * cell) * 0.5
      top = (h - n * cell) * 0.5
    },
    pointer(x, y) {
      if (x >= left && x < left + n * cell && y >= top && y < top + n * cell)
        select((x - left) / cell, (y - top) / cell, true)
    },
    key(k) {
      select(
        s.x + Number(k === 'ArrowRight') - Number(k === 'ArrowLeft'),
        s.y + Number(k === 'ArrowDown') - Number(k === 'ArrowUp'),
        k === 'Space',
      )
    },
    step() {},
    draw() {
      s.target = s.won ? 'All clear' : c.objective || 'Turn off every light'
      const { width: w, height: h } = canvas
      const gradient = ctx.createLinearGradient(0, 0, w, h)
      gradient.addColorStop(0, c.sky)
      gradient.addColorStop(1, c.timeOfDay === 'sunset' ? '#ffbe86' : ink)
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = ink + '66'
      ctx.fillRect(0, 0, w, h)
      ctx.fillStyle = '#ffffff40'
      const rnd = seeded(c.seed)
      for (let i = 0; i < 100; i++) {
        ctx.beginPath()
        ctx.arc(rnd() * w, rnd() * h, 0.6 + rnd() * 1.6, 0, 2 * Math.PI)
        ctx.fill()
      }
      ctx.shadowColor = '#0003'
      ctx.shadowBlur = 40
      ctx.shadowOffsetY = 25
      tile(left - cell * 0.12, top - cell * 0.12, cell * (n + 0.24), ink)
      ctx.shadowBlur = ctx.shadowOffsetY = 0
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const lit = cells[y * n + x]
          const dx = left + (x + 0.07) * cell,
            dy = top + (y + 0.07) * cell
          const selected = s.x === x && s.y === y
          ctx.shadowColor = c.accent
          ctx.shadowBlur = lit ? cell * 0.18 : 0
          tile(dx, dy, 0.86 * cell, lit ? c.accent : '#ffffff20', selected ? 'white' : undefined)
          ctx.shadowBlur = 0
          ctx.fillStyle = lit ? '#fffcdf' : '#ffffff40'
          ctx.beginPath()
          if (lit) {
            for (let i = 0; i < 8; i++) {
              const r = cell * (i % 2 ? 0.09 : 0.23)
              ctx.lineTo(
                dx + cell * 0.43 + r * Math.cos((i * Math.PI) / 4),
                dy + cell * 0.43 + r * Math.sin((i * Math.PI) / 4),
              )
            }
          } else ctx.arc(dx + cell * 0.43, dy + cell * 0.43, cell * 0.06, 0, Math.PI * 2)
          ctx.fill()
        }
    },
  }
}
