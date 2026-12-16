import { clamp, seeded, targetName } from './types'
import type { GameConfig, GameStatus, World, Place } from './types'
import { puzzle } from './puzzle'

type Post = { x: number; y: number; w: number; kind: number }
const tau = 2 * Math.PI
const dims = { h: 560, floor: 410 }
export function flatGame(canvas: HTMLCanvasElement, c: GameConfig, s: GameStatus): World {
  if (c.kind === 'puzzle') return puzzle(canvas, c, s)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This scene needs a new 2D canvas.')
  const g = ctx,
    platform = c.kind === 'platformer'
  const night = c.timeOfDay === 'night',
    dusk = c.timeOfDay === 'sunset'
  const sea = night ? '#182343' : dusk ? '#ffd098' : '#ffeecc'
  const earth = night ? '#282a45' : dusk ? '#884246' : '#625466'
  const leaf = night ? '#256562' : dusk ? '#b17d49' : '#51925c'
  const grass = night ? '#4d9388' : dusk ? '#f3b345' : '#b0d651'
  const rand = seeded(c.seed)
  // Platforms have a fixed cadence with small, reachable elevation changes.
  const posts: Post[] = Array.from({ length: Math.max(6, c.goal + 4) }, (_, i) => ({
    x: i * 193,
    y: dims.floor + ((i % 4 < 2 ? 0 : -45) + Math.round(rand() * 10)),
    w: 145,
    kind: i % 4,
  }))
  const route = c.waypoints?.length
    ? c.waypoints
    : Array.from({ length: c.goal }, (_, i) => ({
        x: platform ? posts[i + 1].x : (i + 1) * 418,
        y: platform ? posts[i + 1].y - 46 : i ? 128 + rand() * 290 : 270,
      }))
  let t = 0,
    alive = false,
    width = 900,
    height = 560,
    viewX = 0,
    viewY = 0,
    scale = 1,
    burst = 0
  let dx = 0,
    dy = 0,
    ground = false,
    coyote = 0,
    jump = 0,
    lastPost = 0,
    dir = 1
  function poly(color: string, ...pts: number[]) {
    g.fillStyle = color
    g.beginPath()
    for (let i = 0; i < pts.length; i += 2) g.lineTo(pts[i], pts[i + 1])
    g.closePath()
    g.fill()
  }
  function rect(color: string, x: number, y: number, w: number, h: number, r = 0) {
    g.beginPath()
    g.fillStyle = color
    g.roundRect(x, y, w, h, r)
    g.fill()
  }
  function oval(color: string, x: number, y: number, r: number, h = r) {
    g.fillStyle = color
    g.beginPath()
    g.ellipse(x, y, r, h, 0, 0, tau)
    g.fill()
  }
  function column(x: number, y: number, w: number, k: number) {
    g.save()
    g.translate(x, y)
    g.scale(w / 145, w / 145)
    poly(earth, -70, 0, 70, 0, 43, 85, 3, 114, -44, 80)
    poly('#17183450', -70, 0, -37, 8, -10, 92, -43, 80)
    poly('#19193755', 71, 0, 40, 12, 14, 61, 9, 108, 42, 86)
    poly('#ffe8be36', -37, 9, 8, 42, -10, 92)
    rect(leaf, -73, -3, 146, 23, 8)
    rect(grass, -74, -6, 148, 13, 6)
    for (let i = 0; i < 12; i++) {
      const j = -67 + i * 12
      poly(grass, j, -4, j - 2, -6 - (1 + (i % 3)) * 2, j + 5, -4)
    }
    if (k === 2) {
      rect('#fff4d1', -55, -56, 40, 50)
      poly('#ed703d', -63, -50, -33, -80, -7, -50)
      rect(earth, -45, -28, 15, 22)
      rect('#ffbd53', -39, -45, 11, 12)
    }
    const tree = (x: number, h: number) => {
      rect(earth, x - 3, -h, 6, h - 5)
      poly('#1e6964', x - h * 0.38, -16, x, -h, x + h * 0.38, -16)
      poly(leaf, x - h * 0.31, -h * 0.54, x, -h * 1.17, x + h * 0.31, -h * 0.54)
    }
    tree(48, 43 + 11 * k)
    if (!k) tree(-59, 58)
    g.restore()
  }
  function sky() {
    const bg = g.createLinearGradient(0, 0, 0, height)
    bg.addColorStop(0, c.sky)
    bg.addColorStop(0.97, sea)
    g.fillStyle = bg
    g.fillRect(0, 0, width, height)
    if (night) rect('#0e153aaf', 0, 0, width, height)
    else if (dusk) rect('#fa774640', 0, 0, width, height)
    const sunX = width * 0.71,
      sunY = height * 0.3
    oval('#fff9b322', sunX, sunY, 93)
    oval('#fff9b32a', sunX, sunY, 72)
    oval('#fffae4', sunX, sunY, 54)
    const random = seeded(c.seed)
    g.fillStyle = '#ffffff50'
    for (let i = 0; i < 95; i++) oval('#ffffff70', random() * width, random() * height, random() * 1.7)
    // Two slow parallax layers, then cloud wisps and the closer scenery.
    for (let k = 0; k < 2; k++) {
      const offset = viewX * (0.09 + k * 0.12)
      for (let j = Math.floor(offset / 147) - 1; j < (offset + width) / 147 + 1; j++) {
        const x = j * 147 - offset
        const y = height * (0.57 + k * 0.195) + 55 * Math.sin(j * 234 + k * 4)
        const tint = night
          ? k
            ? '#384c72'
            : '#566288'
          : dusk
            ? k
              ? '#b16664'
              : '#d68a77'
            : k
              ? '#85b6ba'
              : '#adced0'
        poly(
          tint,
          x - 135,
          height,
          x - 84,
          y + 17,
          x - 43,
          y - 20,
          x - 26,
          y - 65,
          x + 14,
          y - 74,
          x + 25,
          y - 55,
          x + 30,
          y,
          x + 45,
          y + 24,
          x + 61,
          y + 5,
          x + 150,
          height,
        )
        poly('#ffffff28', x - 84, y + 17, x - 43, y - 20, x - 26, y - 65, x - 5, y - 70, x - 48, y + 80)
      }
    }
    g.globalAlpha = night ? 0.28 : 0.7
    const spacing = 275 / Math.sqrt(c.density || 1)
    for (
      let i = Math.floor((viewX * 0.3 + t * 9) / spacing) - 1;
      i < (width + viewX * 0.3 + t * 9) / spacing + 1;
      i++
    ) {
      const x = i * spacing - viewX * 0.3 - t * 9
      const y = height * (0.5 + 0.36 * Math.sin(i * 9 + c.seed))
      oval('#fffbed', x, y, 81, 12)
      oval('#fffbed', x - 28, y - 22, 31, 26)
      oval('#fffbed', x + 17, y - 7, 37, 28)
    }
    g.globalAlpha = 1
    if (!platform) {
      for (let i = Math.floor((viewX * 0.51) / 420) - 1; i < (width + viewX * 0.51) / 420 + 1; i++) {
        column(
          i * 420 - viewX * 0.51,
          height * (0.72 + 0.12 * Math.sin(i * 13)),
          107 + 33 * Math.sin(i * 19),
          Math.abs(i % 4),
        )
      }
    }
  }
  function courier() {
    g.save()
    g.translate(s.x, s.y)
    g.scale(dir, 1)
    if (!platform) {
      g.rotate(Math.atan2(dy, Math.abs(dx) + 160) * 0.66)
      const wobble = Math.sin(t * 6) * 4
      poly(c.accent, -4, -5, -48, -21 + wobble, -34, -10 + wobble, -55, 0 + wobble, -6, 5)
      poly('#593642', 0, 0, 9, -35, -23, -20)
      poly(c.accent, 37, -16, -20, -43, -68, -28, -37, -9)
      poly('#ffeab4', -30, -40, -42, -36, -8, -12, 9, -14)
      poly('#4d3946', 37, -16, -37, -9, -25, -6)
    }
    const stride = platform && ground && Math.abs(dx) > 2 ? Math.sin(t * 21) * 6 : 0
    rect('#2b3149', -9 - stride, 5, 8, 14, 3)
    rect('#2b3149', 2 + stride, 5, 8, 14, 3)
    rect('#455677', -10, -8, 21, 20, 4)
    oval('#ffcb94', 1, -14, 12, 11)
    oval('#472938', 7, -15, 2)
    rect('#8f442e', -14, -30, 28, 14, 8)
    rect('#653143', -15, -21, 34, 4, 2)
    rect('#dc8a50', -16, -7, 11, 15, 3)
    rect('#8b5037', -16, -2, 11, 4)
    rect(c.accent, -13, -9, 27, 6, 3)
    if (platform) poly(c.accent, -8, -7, -30, -12 + Math.sin(t * 7) * 4, -22, -6, -31, 1, -5, -5)
    g.restore()
  }
  function marker(x: number, y: number) {
    g.save()
    g.translate(x, y + Math.sin(t * 3.7) * 4)
    const glow = g.createRadialGradient(0, 0, 4, 0, 0, 55)
    glow.addColorStop(0, '#fffcb6ff')
    glow.addColorStop(1, '#ffff9600')
    g.fillStyle = glow
    g.fillRect(-55, -55, 110, 110)
    g.strokeStyle = '#ffeb8e'
    g.lineWidth = 3
    g.beginPath()
    g.arc(0, 0, 29 + Math.sin(t * 4), 0, tau)
    g.stroke()
    if (c.collectible === 'star') {
      const points = Array.from({ length: 10 }, (_, i) => [
        Math.sin((i * tau) / 10) * (i % 2 ? 10 : 21),
        -Math.cos((i * tau) / 10) * (i % 2 ? 10 : 21),
      ])
      poly('#ee8b2a', ...points.flat())
    } else if (c.collectible === 'gem') {
      poly('#13afde', 0, -22, 15, -2, 0, 22, -15, -2)
      poly('#9cfcff', 0, -22, 0, 4, -15, -2)
    } else {
      rect('#ba6644', -19, -13, 38, 27, 3)
      rect('#ffffed', -17, -11, 34, 23, 2)
      poly('#e89d5e', -18, -11, 0, 5, 18, -11)
      poly('#fff6d4', -17, -12, 0, 1, 17, -12)
      oval('#ea5335', 0, 2, 4)
    }
    g.restore()
  }
  function teleport({ x, y, yaw }: Place) {
    s.x = x
    s.y = y
    s.z = 0
    dir = yaw ? -1 : 1
    dx = dy = jump = coyote = burst = 0
    alive = false
    ground = false
    lastPost = 0
  }
  function stepRunner(dt: number, horizontal: number) {
    // Scale the vertical velocity with gravity to keep jump height stable.
    // Limit minimum lateral speed so even the slowest custom preset can clear a gap.
    const mass = Math.sqrt(c.gravity)
    const desired = horizontal * Math.max(153 * mass, 232 * c.speed)
    dx += (desired - dx) * dt * 13
    if (horizontal) dir = Math.sign(horizontal)
    if (jump > 0 && coyote > 0) {
      dy = -503 * mass
      jump = coyote = 0
    }
    jump -= dt
    coyote -= dt
    const old = s.y
    dy += 1190 * c.gravity * dt
    s.x = clamp(s.x + dx * dt, -66, posts[posts.length - 1].x + 66)
    s.y += dy * dt
    ground = false
    if (dy >= 0)
      for (const [i, post] of posts.entries()) {
        if (Math.abs(s.x - post.x) <= post.w / 2 + 6 && old + 19 <= post.y && s.y + 19 >= post.y) {
          s.y = post.y - 19
          dy = 0
          lastPost = i
          ground = true
          coyote = 0.115
        }
      }
    if (s.y > dims.h + 90) {
      s.x = posts[lastPost].x
      s.y = posts[lastPost].y - 19
      dx = dy = 0
    }
  }
  return {
    reset() {
      t = 0
      teleport({ x: 0, y: platform ? posts[0].y - 19 : 270, z: 0 })
      s.hint = platform ? '← → move · Space jump' : '← → fly · ↑ ↓ steer · Space boost'
    },
    teleport,
    key(code) {
      alive = true
      if (code === 'Space' || code === 'ArrowUp') jump = 0.14
    },
    step(dt, keys) {
      t += dt
      burst -= dt
      if (!alive) return
      const h = Number(keys.has('ArrowRight')) - Number(keys.has('ArrowLeft'))
      const v = Number(keys.has('ArrowDown')) - Number(keys.has('ArrowUp'))
      if (platform) stepRunner(dt, h)
      else {
        const speed = c.speed * 202 * (keys.has('Space') ? 1 + 0.88 * (c.boost || 1) : 1)
        const response = Math.min(1, dt * 8 * (c.turning || 1))
        if (h) dir = Math.sign(h)
        dx += (speed * dir * (h ? 1 : 0.59) - dx) * response
        dy += (v * speed * (v > 0 ? Math.sqrt(c.gravity) : 1) - dy) * response
        s.x += dx * dt
        s.y = clamp(s.y + dy * dt, 58, 498)
      }
      const goal = route[s.score]
      if (goal && Math.hypot(goal.x - s.x, goal.y - s.y) < 43) {
        s.score++
        burst = 0.62
        s.won = s.score >= s.goal
      }
    },
    resize(w, h) {
      canvas.width = w
      canvas.height = h
      scale = Math.min(h / dims.h, w / 430)
      width = w / scale
      height = h / scale
    },
    draw() {
      s.target = targetName(c, s)
      s.yaw = dir < 0 ? Math.PI : 0
      viewX = s.x - width * 0.42
      viewY = (dims.h - height) / 2
      g.setTransform(scale, 0, 0, scale, 0, 0)
      sky()
      g.translate(-viewX, -viewY)
      if (platform) for (const post of posts) column(post.x, post.y, post.w, post.kind)
      if (!s.won) {
        const next = route[s.score]
        const gx = clamp(next.x, viewX + 45, viewX + width - 45)
        const gy = clamp(next.y, viewY + 67, viewY + height - 71)
        marker(gx, gy)
        if (gx !== next.x || gy !== next.y) {
          const d = next.x < gx ? -1 : 1
          poly('#fffdec', gx + 31 * d, gy - 10, gx + 43 * d, gy, gx + 31 * d, gy + 10)
        }
      }
      if (burst > 0 && s.score) {
        const pt = route[s.score - 1],
          r = (0.7 - burst) * 150
        for (let i = 0; i < 16; i++)
          oval('#fff5a0', pt.x + r * Math.cos(i * 3.45), pt.y + r * Math.sin(i * 3.45), burst * 8)
      }
      courier()
    },
  }
}
