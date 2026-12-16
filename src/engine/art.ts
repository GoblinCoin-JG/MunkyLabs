import * as T from 'three'
import { seeded } from './types'
import type { GameConfig } from './types'

type P = [number, number, number]
const tau = Math.PI * 2
export type Art = ReturnType<typeof art>

// Batch the hand-built forms into a few meshes. Per-face color variation keeps
// the cliff, canopy, and cloud silhouettes distinct without texture downloads.
export function art() {
  const pos: number[] = [],
    colors: number[] = []
  const color = new T.Color()
  function face(c: string, a: P, b: P, d: P, e?: P) {
    color.set(c)
    pos.push(...a, ...b, ...d)
    for (let i = 0; i < (e ? 6 : 3); i++) colors.push(color.r, color.g, color.b)
    if (e) pos.push(...a, ...d, ...e)
  }
  function join(c: string, a: P[], b: P[]) {
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      face(c, a[i], a[j], b[j], b[i])
    }
  }
  function tube(c: string, x: number, y: number, z: number, r: number, r2: number, h: number, n = 8) {
    const ring = (rad: number, dy: number): P[] =>
      Array.from({ length: n }, (_, i) => [
        x + rad * Math.cos((i * tau) / n + Math.PI / n),
        y + dy,
        z + rad * Math.sin((i * tau) / n + Math.PI / n),
      ])
    const a = ring(r, 0),
      b = ring(r2, h)
    join(c, a, b)
    for (let i = 1; i < n - 1; i++) {
      if (r) face(c, a[0], a[i], a[i + 1])
      if (r2) face(c, b[0], b[i], b[i + 1])
    }
  }
  function box(c: string, x: number, y: number, z: number, w: number, h: number, d: number) {
    const a: P[] = [
      [x - w / 2, y - h / 2, z - d / 2],
      [x + w / 2, y - h / 2, z - d / 2],
      [x + w / 2, y - h / 2, z + d / 2],
      [x - w / 2, y - h / 2, z + d / 2],
    ]
    const b: P[] = a.map(([x, y, z]) => [x, y + h, z])
    join(c, a, b)
    face(c, a[0], a[1], a[2], a[3])
    face(c, b[0], b[1], b[2], b[3])
  }
  function puff(c: string, x: number, y: number, z: number, w: number, h: number, d: number) {
    const ring = (dy: number, r: number, phase: number): P[] =>
      Array.from({ length: 7 }, (_, i) => [
        x + w * r * Math.cos((i * tau) / 7 + phase),
        y + dy * h,
        z + d * r * Math.sin((i * tau) / 7 + phase),
      ])
    const a = ring(-0.48, 0.84, 0),
      b = ring(0.35, 0.95, 0.33)
    for (let i = 0; i < a.length; i++) {
      const j = (i + 1) % a.length
      face(c, [x, y - h, z], a[i], a[j])
      face(c, a[i], a[j], b[i])
      face(c, b[i], b[j], a[j])
      face(c, [x, y + h, z], b[i], b[j])
    }
  }
  function rod(c: string, a: P, b: P, w: number) {
    const vec = new T.Vector3(...b).sub(new T.Vector3(...a)).normalize()
    const n = vec
      .clone()
      .cross(new T.Vector3(0, 0, 1))
      .normalize()
      .multiplyScalar(w)
    const m = n.clone().cross(vec)
    const ring = ([x, y, z]: P): P[] =>
      [n, m, n.clone().negate(), m.clone().negate()].map((v) => [x + v.x, y + v.y, z + v.z])
    join(c, ring(a), ring(b))
  }
  function mesh(unlit = false) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
    geometry.computeVertexNormals()
    const attrs = { vertexColors: true, side: T.DoubleSide }
    return new T.Mesh(
      geometry,
      unlit ? new T.MeshBasicMaterial(attrs) : new T.MeshLambertMaterial({ ...attrs, flatShading: true }),
    )
  }
  return { face, tube, box, puff, rod, mesh }
}

function cottage(a: Art, x: number, y: number, z: number, size: number, roof: string) {
  const wood = '#6b4641'
  const w = size,
    h = size * 0.86,
    d = size * 0.85
  a.box('#ffecbd', x, y + h * 0.5, z, w, h, d)
  for (const side of [-1, 1]) {
    const wall = x + side * w * 0.5
    a.face('#f6d79f', [wall, y + h, z - d * 0.5], [wall, y + h, z + d * 0.5], [wall, y + h * 1.53, z])
    a.face(
      roof,
      [x - w * 0.62, y + h * 1.54, z],
      [x + w * 0.62, y + h * 1.54, z],
      [x + w * 0.62, y + h * 0.86, z + side * d * 0.68],
      [x - w * 0.62, y + h * 0.86, z + side * d * 0.68],
    )
    a.box(wood, x, y + h * 0.32, z + side * d * 0.5, w * 0.19, h * 0.64, d * 0.08)
    a.box('#392e39', x + side * w * 0.31, y + h * 0.55, z, w * 0.15, h * 0.22, d * 1.04)
    a.box('#f7bd5b', x, y + h * 0.55, z + side * d * 0.24, w * 1.04, h * 0.22, d * 0.16)
  }
  a.box('#795051', x + w * 0.3, y + h * 1.42, z - d * 0.23, w * 0.13, h * 0.68, d * 0.18)
}
function lighthouse(a: Art, x: number, y: number, z: number, r: number) {
  const red = '#e75134',
    cream = '#fff3d4',
    wood = '#563946'
  a.tube(wood, x, y, z, r * 1.35, r * 1.25, r * 0.4)
  for (let i = 0; i < 5; i++) {
    a.tube(i % 2 ? red : cream, x, y + i * r + r * 0.4, z, r * (1 - 0.08 * i), r * (0.92 - 0.08 * i), r)
    if (i % 2 === 0) a.box(wood, x, y + i * r + r * 0.89, z, r * 0.22, r * 0.4, r * (2 - 0.16 * i))
  }
  a.tube(wood, x, y + r * 5.4, z, r, r, r * 0.26)
  a.tube('#ffcc6a', x, y + r * 5.65, z, r * 0.65, r * 0.65, r)
  a.tube(red, x, y + r * 6.65, z, r * 0.99, 0, r * 1.1)
  a.tube(wood, x, y + r * 7.5, z, r * 0.048, r * 0.048, r * 1.6, 4)
  a.face(red, [x, y + r * 9, z], [x - r * 1.6, y + r * 8.69, z + 0.08], [x, y + r * 8.3, z])
}
function fir(a: Art, x: number, y: number, z: number, h: number, leaf: string) {
  a.tube('#643d3a', x, y, z, h * 0.044, h * 0.035, h * 0.5, 4)
  a.tube('#3c8558', x, y + h * 0.16, z, h * 0.25, 0, h * 0.58, 6)
  a.tube(leaf, x, y + h * 0.39, z, h * 0.23, 0, h * 0.61, 6)
  a.tube('#669643', x, y + 0.012, z, h * 0.27, h * 0.27, 0, 7)
}

export function island(
  a: Art,
  seed: number,
  x: number,
  y: number,
  z: number,
  r: number,
  detail: boolean,
  lamp: boolean,
) {
  const rnd = seeded(seed)
  const grass = ['#acd94f', '#9dcc48', '#abcf5b', '#91c140']
  const cliff = ['#786359', '#846859', '#9f7a62', '#635666', '#75615c']
  const base = ['#635565', '#4c4a59', '#554960', '#544960']
  const pick = (list: string[]) => list[Math.floor(rnd() * list.length)]
  const n = detail ? 20 : 10
  const vs = Array.from({ length: n }, (_, i) => {
    const angle = (tau * (i + rnd() * 0.35)) / n,
      radius = 0.86 + rnd() * 0.26
    return [Math.cos(angle) * r * radius, Math.sin(angle) * r * radius]
  })
  const ring = (rs: number, dy: number, j: number, dx = 0): P[] =>
    vs.map(([u, v]) => [x + u * rs + r * dx, y + r * (dy + (rnd() - 0.5) * j), z + v * rs])
  const top = ring(0.92, 0, 0),
    edge = ring(1, -0.065, 0.09),
    moss = ring(0.994, -0.15, 0.1),
    mid = ring(0.83, -0.61, 0.26, 0.08),
    bot = ring(0.4, -1.04, 0.38, -0.08)
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    a.face(pick(grass), [x, y, z], top[i], top[j])
    a.face(pick(grass), top[i], top[j], edge[j], edge[i])
    a.face('#78a03e', edge[i], edge[j], moss[j], moss[i])
    a.face(pick(cliff), moss[i], moss[j], mid[j])
    a.face(pick(cliff), moss[i], mid[i], mid[j])
    a.face(pick(base), mid[i], mid[j], bot[j], bot[i])
    a.face(pick(base), bot[i], bot[j], [x - r * 0.05, y - r * 1.58, z + r * 0.05])
  }
  // Distant islands only need a broad silhouette and a handful of tree peaks.
  if (!detail) {
    if (lamp) a.tube('#d95229', x, y, z, r * 0.11, 0, r * 0.91, 5)
    for (let i = 0; i < 5; i++) {
      a.tube(
        '#27744b',
        x + r * 0.51 * Math.sin(i * 1.25),
        y,
        z + r * 0.51 * Math.cos(i * 1.25),
        r * 0.12,
        0,
        r * (0.2 + rnd() * 0.3),
        4,
      )
    }
    return
  }
  if (lamp) lighthouse(a, x, y, z, r * 0.12)
  else cottage(a, x, y, z, r * 0.38, '#ef673f')
  for (let i = 0; i < 27; i++) {
    const theta = (tau * (i + rnd())) / 27
    const spread = r * (0.39 + rnd() * 0.38)
    const tx = x + Math.cos(theta) * spread,
      tz = z + Math.sin(theta) * spread
    if (i % 6 === 3) cottage(a, tx, y, tz, r * (0.13 + rnd() * 0.08), pick(['#e4572c', '#d33928', '#ee7343']))
    else if (rnd() > 0.2)
      fir(a, tx, y, tz, r * (0.14 + rnd() * 0.33), pick(['#135348', '#429153', '#206e4b', '#397e41']))
    else a.puff('#c1d954', tx, y + r * 0.06, tz, r * 0.17, r * 0.125, r * 0.14)
  }
  if (detail) {
    const [u, v] = vs[Math.floor(n * 0.28)]
    const wx = x + u,
      wz = z + v
    for (let i = 0; i < 4; i++) {
      const ox = wx + i * r * 0.046
      const h = r * (1.82 + rnd() * 0.88)
      a.face(
        i % 2 ? '#b0f0f3' : '#65d5ed',
        [ox, y - r * 0.06, wz],
        [ox + r * 0.06, y - r * 0.06, wz],
        [ox + r * 0.013, y - h, wz + 0.22],
        [ox - r * 0.012, y - h, wz + 0.22],
      )
    }
  }
}
export function glider(c: GameConfig) {
  const a = art(),
    accent = c.accent,
    cloth = '#fff0bf',
    wood = '#50343b'
  for (const s of [1, -1]) {
    const p: P = [0, 0.43, -1.05]
    const q: P = [s * 2.84, -0.05, 0.68]
    const r: P = [s * 2.53, -0.04, 0.89]
    const t: P = [s * 1.34, 0.1, 0.84]
    const u: P = [0, 0.35, 0.92]
    const v: P = [s * 1.55, 0.13, -0.105]
    a.face(accent, p, v, t, u)
    a.face(accent, v, q, r, t)
    a.face(
      cloth,
      [s * 1.59, 0.152, -0.08],
      [s * 1.92, 0.103, 0.13],
      [s * 1.85, 0.053, 0.86],
      [s * 1.51, 0.096, 0.85],
    )
    a.face(
      cloth,
      [s * 2, 0.082, 0.174],
      [s * 2.11, 0.062, 0.24],
      [s * 2.06, 0.038, 0.875],
      [s * 1.95, 0.044, 0.87],
    )
    a.face('#ffc566', [s * 0.15, 0.441, -0.9], [s * 1.35, 0.185, -0.092], [s * 0.4, 0.31, 0.3])
    a.rod(wood, p, q, 0.04)
    a.rod(wood, u, r, 0.028)
    a.rod(wood, [0, -0.47, 0.35], v, 0.027)
    a.rod('#ddad65', [0, -0.42, -0.4], [s * 0.96, 0.14, 0.62], 0.017)
    a.rod(wood, [0, -0.46, -0.11], [s * 0.36, -0.16, -0.18], 0.067)
    a.rod(wood, [s * 0.1, -0.7, 0.23], [s * 0.15, -0.82, 0.58], 0.075)
    a.puff('#51343d', s * 0.14, -0.82, 0.61, 0.1, 0.11, 0.14)
  }
  a.rod('#a65b33', [0, 0.46, -1.07], [0, 0.4, 0.91], 0.066)
  a.box('#eeb06d', 0, 0.405, 0.62, 0.13, 0.13, 0.26)
  a.puff('#344e62', 0, -0.48, 0.11, 0.26, 0.3, 0.36)
  a.puff('#693822', 0, -0.084, 0.014, 0.245, 0.274, 0.246)
  a.tube('#42272a', 0, -0.126, 0, 0.273, 0.27, 0.08, 10)
  a.tube('#f05331', 0, -0.26, 0.092, 0.24, 0.22, 0.105)
  a.box('#bb673c', 0, -0.473, 0.423, 0.37, 0.31, 0.18)
  a.box('#e69756', 0, -0.4, 0.527, 0.42, 0.156, 0.08)
  a.box('#ffe092', 0, -0.439, 0.573, 0.079, 0.098, 0.025)
  return a.mesh()
}
export function parcel(c: GameConfig) {
  const a = art()
  if (c.collectible === 'gem') {
    a.tube('#41dfef', 0, -1, 0, 0, 0.9, 1.27, 6)
    a.tube('#a2ffff', 0, 0.27, 0, 0.9, 0.53, 0.55, 6)
  } else if (c.collectible === 'star') {
    for (let i = 0; i < 10; i++) {
      const edge = (i: number): P => [
        Math.sin((i * tau) / 10) * (i % 2 ? 0.55 : 1),
        Math.cos((i * tau) / 10) * (i % 2 ? 0.55 : 1),
        0,
      ]
      a.face(i % 2 ? '#ffce38' : '#fff688', [0, 0, 0.35], edge(i), edge(i + 1))
    }
  } else {
    a.box('#ffffdf', 0, 0, 0, 1.94, 1.24, 0.14)
    a.face('#da8258', [-1, 0.56, 0.08], [1, 0.56, 0.08], [0, -0.19, 0.08])
    a.face('#ffedaf', [-1, 0.624, 0.1], [1, 0.624, 0.1], [0, -0.046, 0.1])
    a.puff('#ed4b29', 0, -0.04, 0.1, 0.227, 0.227, 0.125)
  }
  return a.mesh(true)
}
