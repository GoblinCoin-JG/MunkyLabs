import { axes, view } from '../engine/cartridge/scene.ts'
import type { Vec3, SceneObject, CartridgeScene } from '../engine/cartridge/guide.ts'
import type { Row } from '../engine/cartridge/systems.ts'

export type Lens = { center: Vec3; distance: number; yaw: number; elevation: number }
export type Camera = CartridgeScene['camera']
export function fitScene(rows: Row[]): Lens {
  const bounds = [
    ['x', 'width'],
    ['y', 'height'],
    ['z', 'depth'],
  ].map(([k, d]) => {
    const start = Math.min(...rows.map((r) => Number(r[k]) - Number(r[d]) / 2))
    const end = Math.max(...rows.map((r) => Number(r[k]) + Number(r[d]) / 2))
    return { center: (start + end) / 2, span: end - start }
  })
  return {
    center: bounds.map((a) => a.center) as Vec3,
    distance: Math.min(2000, Math.max(7, Math.hypot(...bounds.map((a) => a.span)) * 1.26)),
    yaw: 0.48,
    elevation: 0.57,
  }
}
export function cameraOf({ center, distance, yaw, elevation }: Lens): Camera {
  const plane = distance * Math.cos(elevation)
  const [x, y, z] = center
  return {
    eye: [x + Math.sin(yaw) * plane, y + distance * Math.sin(elevation), z + Math.cos(yaw) * plane],
    target: center,
    fov: 53,
  }
}
export function projectPoint(camera: Camera, world: Vec3) {
  const { right, up, forward, focal } = view(camera)
  const rel = world.map((v, i) => v - camera.eye[i])
  const component = (axis: Vec3) => axis[0] * rel[0] + axis[1] * rel[1] + axis[2] * rel[2]
  const depth = component(forward)
  if (depth < 0.05) return
  const factor = (270 * focal) / depth
  return { x: 480 + component(right) * factor, y: 270 - component(up) * factor }
}
// Intersect a ray from a canvas point with the horizontal plane through the
// selected object. Preserve the original hand offset when dragging off center.
export function floorPoint(camera: Camera, x: number, y: number, height: number) {
  const { right, up, forward, focal } = view(camera)
  const ray = forward.map((n, i) => n + ((x - 480) * right[i] + (270 - y) * up[i]) / (270 * focal))
  if (Math.abs(ray[1]) < 0.0001) return
  const t = (height - camera.eye[1]) / ray[1]
  if (t < 0 || t > 4096) return
  return { x: camera.eye[0] + t * ray[0], z: camera.eye[2] + t * ray[2] }
}
export function snapped(position: number, snap: number) {
  return Math.min(512, Math.max(-512, Number((Math.round(position / snap) * snap).toFixed(2))))
}
function segment(g: CanvasRenderingContext2D, camera: Camera, a: Vec3, b: Vec3) {
  const start = projectPoint(camera, a),
    end = projectPoint(camera, b)
  if (!start || !end) return
  g.moveTo(start.x, start.y)
  g.lineTo(end.x, end.y)
}
export function drawGrid(g: CanvasRenderingContext2D, camera: Camera, lens: Lens) {
  const gradient = g.createLinearGradient(0, 0, 0, 540)
  gradient.addColorStop(0, '#203444')
  gradient.addColorStop(1, '#516e73')
  g.fillStyle = gradient
  g.fillRect(0, 0, 960, 540)
  const scale = 10 ** Math.round(Math.log10(lens.distance / 12))
  const x = Math.round(lens.center[0] / scale) * scale
  const z = Math.round(lens.center[2] / scale) * scale
  const r = scale * 22
  g.lineWidth = 1
  for (let i = -22; i <= 22; i++) {
    const n = i * scale
    g.beginPath()
    g.strokeStyle = i % 5 === 0 ? '#d5ecf83b' : '#d5ecf81d'
    // Split lines near the eye to clip the side behind the camera.
    for (let j = -22; j < 22; j += 2) {
      segment(g, camera, [x + n, 0, z + j * scale], [x + n, 0, z + (j + 2) * scale])
      segment(g, camera, [x + j * scale, 0, z + n], [x + (j + 2) * scale, 0, z + n])
    }
    g.stroke()
  }
  if (Math.abs(x) < r && Math.abs(z) < r) {
    g.lineWidth = 2
    for (const [axis, color] of [
      [0, '#f2a483'],
      [2, '#85dccd'],
    ] as const) {
      const end: Vec3 = [0, 0, 0]
      end[axis] = scale * 3
      g.beginPath()
      g.strokeStyle = color
      segment(g, camera, [0, 0, 0], end)
      g.stroke()
    }
  }
}
export function selection(g: CanvasRenderingContext2D, camera: Camera, object: SceneObject) {
  const basis = axes(object.rotation)
  const corners = Array.from(
    { length: 8 },
    (_, i) =>
      object.position.map((p, j) => {
        let coordinate = p
        for (let k = 0; k < 3; k++) coordinate += basis[k][j] * object.size[k] * (i & (1 << k) ? 0.51 : -0.51)
        return coordinate
      }) as Vec3,
  )
  g.beginPath()
  for (let i = 0; i < 8; i++)
    for (let j = 0; j < 3; j++) if (!(i & (1 << j))) segment(g, camera, corners[i], corners[i | (1 << j)])
  g.strokeStyle = '#fff2b4'
  g.lineWidth = 2
  g.stroke()
  const anchor = projectPoint(camera, object.position)
  if (anchor) {
    g.beginPath()
    g.arc(anchor.x, anchor.y, 5, 0, Math.PI * 2)
    g.fillStyle = '#fff2b4'
    g.fill()
    g.strokeStyle = '#243242'
    g.stroke()
  }
}
