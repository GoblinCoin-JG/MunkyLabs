import type { Row } from './systems.ts'
import type { CartridgeScene, SceneObject, Shape, Vec3 } from './guide'

import { maxMeshDraws, type ModelBank } from './media.ts'

export const maxSolids = 384
export const near = 0.05
export const far = 4096
export type World = CartridgeScene & {
  light: Vec3
  ambient: number
  fog?: { color: string; near: number; far: number }
  first: number
}

export function validColor(value: unknown): string {
  if (typeof value !== 'string' || !/^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(value))
    throw Error('Cartridge colors must use hexadecimal values.')
  return value
}
export function coord(value: unknown, max = 4096) {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw Error('Expected a numeric drawing coordinate.')
  return Math.max(-max, Math.min(max, value))
}
function vector(args: unknown[], start: number): Vec3 {
  return [coord(args[start]), coord(args[start + 1]), coord(args[start + 2])]
}
function solid(cmd: unknown[], shape: Shape, index: number, models?: ModelBank): SceneObject {
  if (shape === 'mesh') {
    const key = cmd[1]
    const model = typeof key === 'string' ? models?.get(key) : undefined
    if (!model) throw Error('Unknown model. Choose a 3D model assigned to this game.')
    const size = coord(cmd[5])
    const result = solid(['box', ...cmd.slice(2, 5), size, size, size, model.color, ...cmd.slice(6)], 'box', index)
    if (typeof cmd.at(-1) !== 'string') result.id = key + '-' + (index + 1)
    return { ...result, shape, model: String(key) }
  }
  const position = vector(cmd, 1)
  let size: Vec3, colorIndex: number
  if (shape === 'box' || shape === 'ellipsoid') {
    size = vector(cmd, 4)
    if (shape === 'ellipsoid') size = scale(size, 2)
    colorIndex = 7
  } else {
    const d = coord(cmd[4]) * 2
    size = [d, shape === 'sphere' ? d : coord(cmd[5]), d]
    colorIndex = shape === 'sphere' ? 5 : 6
  }
  if (size.some((n) => n < 0)) throw Error('3D dimensions must be nonnegative.')
  const color = validColor(cmd[colorIndex])
  const named = cmd.length > colorIndex + 1 && typeof cmd.at(-1) === 'string'
  const rotation: Vec3 = [0, 0, 0]
  const count = cmd.length - colorIndex - 1 - Number(named)
  if (count > (shape === 'sphere' ? 0 : 3)) throw Error('Too many 3D arguments.')
  for (let i = 0; i < count; i++) rotation[i] = coord(cmd[colorIndex + 1 + i])
  const label = named ? String(cmd.at(-1)).slice(0, 80).trim() : ''
  return { id: label || shape + '-' + (index + 1), shape, position, size, rotation, color }
}

/** Extract only bounded data, never the guest's arbitrary JSON object. */
export type Layouts = Map<string, Row[]>
export function readWorld(commands: unknown[], models?: ModelBank, layouts?: Layouts): World | undefined {
  let meshBudget = maxMeshDraws
  const world: World = {
    camera: { eye: [0, 4, 8], target: [0, 0, 0], fov: 52 },
    objects: [],
    light: [-0.6, 1, 0.5],
    ambient: 0.6,
    first: -1,
  }
  function append(obj: SceneObject, index: number) {
    if (world.objects.length >= maxSolids) throw Error('Use up to ' + maxSolids + ' 3D objects per frame.')
    if (world.first < 0) world.first = index
    if (obj.model) {
      const mesh = models?.get(obj.model)
      if (!mesh) throw Error('The layout needs ' + obj.model + '. Assign the model or choose a different shape.')
      meshBudget -= mesh.points.length / 9
      if (meshBudget < 0)
        throw Error(
          'Reduce the number of models or simplify their geometry. Use up to 120,000 imported triangles per frame.',
        )
      world.models = models
    }
    world.objects.push(obj)
  }
  for (let i = 0; i < commands.length; i++) {
    const cmd = commands[i]
    if (!Array.isArray(cmd)) throw Error('Expected an array for each drawing command.')
    switch (cmd[0]) {
      case 'camera': {
        const eye = vector(cmd, 1),
          target = vector(cmd, 4)
        if (Math.hypot(...subtract(eye, target)) < 1e-5)
          throw Error('Choose different camera and target positions.')
        world.camera = { eye, target, fov: Math.max(12, coord(cmd[7] ?? 52, 120)) }
        break
      }
      case 'sun': {
        world.light = vector(cmd, 1)
        if (Math.hypot(...world.light) < 1e-5) throw Error('Choose a nonzero light direction.')
        world.ambient = Math.max(0, coord(cmd[4] ?? 0.6, 1))
        break
      }
      case 'fog': {
        const start = coord(cmd[2]),
          end = coord(cmd[3])
        if (start < 0 || end - start < 0.001) throw Error('Fog needs a positive depth range.')
        world.fog = { color: validColor(cmd[1]), near: start, far: end }
        break
      }
      case 'layout': {
        const key = cmd[1]
        const rows = layouts?.get(key)
        if (!rows) throw Error('Choose the key of a 3D scene from this game.')
        const skip = cmd[2] ?? []
        if (!Array.isArray(skip) || skip.length > 64 || skip.some((id) => typeof id !== 'string'))
          throw Error('Hide up to 64 object IDs in a scene.')
        const hidden = new Set(skip)
        for (const row of rows) {
          if (hidden.has(row.id)) continue
          const shape = String(row.shape)
          const imported = shape.startsWith('model')
          append(
            {
              id: String(row.id),
              system: key,
              shape: imported ? 'mesh' : shape === 'sphere' ? 'ellipsoid' : (shape as Shape),
              ...(imported ? { model: shape } : {}),
              position: [Number(row.x), Number(row.y), Number(row.z)],
              size: [Number(row.width), Number(row.height), Number(row.depth)],
              rotation: [(Number(row.yaw) * Math.PI) / 180, 0, 0],
              color: String(row.color),
            },
            i,
          )
        }
        break
      }
      case 'mesh':
      case 'box':
      case 'sphere':
      case 'ellipsoid':
      case 'cylinder':
      case 'cone':
        append(solid(cmd, cmd[0], world.objects.length, models), i)
        break
      default:
        continue
    }
    // Remove these commands from the flat drawing pass.
    commands[i] = null
  }
  return world.first < 0 ? undefined : world
}

type Basis = [Vec3, Vec3, Vec3]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const scale = (v: Vec3, k: number): Vec3 => [v[0] * k, v[1] * k, v[2] * k]
const unit = (v: Vec3) => scale(v, 1 / Math.hypot(...v))
const subtract = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
]

// Both the renderer and the Director use these exact transforms and meshes.
export function view(camera: CartridgeScene['camera']) {
  const forward = unit(subtract(camera.target, camera.eye))
  const right: Vec3 = Math.abs(forward[1]) > 0.999999 ? [1, 0, 0] : unit(cross(forward, [0, 1, 0]))
  const up = unit(cross(right, forward))
  return { right: cross(forward, up), up, forward, focal: 1 / Math.tan((camera.fov * Math.PI) / 360) }
}
export function axes([yaw, pitch, roll]: Vec3): Basis {
  const y = Math.cos(yaw),
    a = Math.sin(yaw),
    x = Math.cos(pitch),
    b = Math.sin(pitch),
    z = Math.cos(roll),
    c = Math.sin(roll)
  return [
    [y * z + a * b * c, x * c, y * b * c - a * z],
    [a * b * z - y * c, x * z, a * c + y * b * z],
    [a * x, -b, y * x],
  ]
}

// Unit solids occupy [-0.5,0.5] on each axis. Consecutive rings give
// consistently wound triangles, including caps collapsed to a single point.
function lathe(steps: number, rings: number[][], offset = 0) {
  const vertices: number[] = []
  const point = ([height, radius]: number[], i: number) => {
    const angle = (i * Math.PI * 2) / steps + offset
    return [Math.cos(angle) * radius, height, Math.sin(angle) * radius]
  }
  for (let j = 1; j < rings.length; j++) {
    const lo = rings[j - 1],
      hi = rings[j]
    for (let i = 0; i < steps; i++) {
      const a = point(lo, i),
        b = point(hi, i),
        c = point(lo, i + 1),
        d = point(hi, i + 1)
      if (lo[1]) vertices.push(...a, ...b, ...c)
      if (hi[1]) vertices.push(...c, ...b, ...d)
    }
  }
  return new Float32Array(vertices)
}
const radius = Math.SQRT1_2
const sphere = lathe(
  12,
  Array.from({ length: 9 }, (_, i) => [
    -0.5 * Math.cos((i * Math.PI) / 8),
    i === 8 ? 0 : 0.5 * Math.sin((i * Math.PI) / 8),
  ]),
)
export const meshes = {
  box: lathe(
    4,
    [
      [-0.5, 0],
      [-0.5, radius],
      [0.5, radius],
      [0.5, 0],
    ],
    Math.PI / 4,
  ),
  cone: lathe(12, [
    [-0.5, 0],
    [-0.5, 0.5],
    [0.5, 0],
  ]),
  cylinder: lathe(12, [
    [-0.5, 0],
    [-0.5, 0.5],
    [0.5, 0.5],
    [0.5, 0],
  ]),
  sphere,
  ellipsoid: sphere,
}

// Ray/triangle intersection in object coordinates. The ray is deliberately
// not normalized, so each distance is a depth in the camera's clipping range.
function hit(object: SceneObject, origin: Vec3, direction: Vec3, depth: number, models?: ModelBank) {
  if (object.size.includes(0)) return depth
  const offset = subtract(origin, object.position)
  const basis = axes(object.rotation)
  const local = (v: Vec3): Vec3 => [
    dot(v, basis[0]) / object.size[0],
    dot(v, basis[1]) / object.size[1],
    dot(v, basis[2]) / object.size[2],
  ]
  const ray = local(direction),
    eye = local(offset)
  // Most objects miss the pixel entirely. Reject rays that never enter
  // the unit bounding box before checking the individual triangles.
  let entry = near,
    exit = depth
  for (let j = 0; j < 3; j++) {
    if (ray[j] === 0) {
      if (Math.abs(eye[j]) > 0.5) return depth
      continue
    }
    const a = (-0.5 - eye[j]) / ray[j]
    const b = (0.5 - eye[j]) / ray[j]
    entry = Math.max(entry, Math.min(a, b))
    exit = Math.min(exit, Math.max(a, b))
    if (entry > exit) return depth
  }
  const mesh = object.shape === 'mesh' ? models?.get(object.model || '')?.points : meshes[object.shape]
  if (!mesh) return depth
  const point = (i: number): Vec3 => [mesh[i], mesh[i + 1], mesh[i + 2]]
  for (let i = 0; i < mesh.length; i += 9) {
    const a = point(i),
      e1 = subtract(point(i + 3), a),
      e2 = subtract(point(i + 6), a)
    const p = cross(ray, e2),
      det = dot(e1, p)
    if (det === 0 || (det < 0 && object.shape !== 'mesh')) continue
    // Imported geometry is visible from both sides, including mirrored nodes.
    const delta = subtract(eye, a),
      u = dot(delta, p) / det
    if (u < 0 || u > 1) continue
    const q = cross(delta, e1),
      v = dot(ray, q) / det
    if (v < 0 || u + v > 1) continue
    const t = dot(e2, q) / det
    if (t >= near && t < depth) depth = t
  }
  return depth
}

/** Hit test a 960×540 captured frame, independent of the running playtest. */
export function pickObject(scene: CartridgeScene, x: number, y: number): SceneObject | undefined {
  if (!(x >= 0 && x < 960 && y >= 0 && y < 540)) return
  const { forward, right, up, focal } = view(scene.camera)
  const direction = subtract(
    subtract(forward, scale(right, (480 - x) / (270 * focal))),
    scale(up, (y - 270) / (270 * focal)),
  )
  let result: SceneObject | undefined,
    depth = far
  for (const object of scene.objects) {
    const d = hit(object, scene.camera.eye, direction, depth, scene.models)
    if (d < depth) {
      depth = d
      result = object
    }
  }
  return result
}
