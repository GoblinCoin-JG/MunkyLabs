import { Matrix4, Quaternion, ShapeUtils, Vector2, Vector3 } from 'three'
import { maxFaces, maxVertices, triangles } from '../engine/cartridge/media.ts'
type Mesh = { vertices: Vector3[]; faces: number[] }
function check(ok: unknown, reason = 'Check the file or export uncompressed OBJ or GLB geometry.'): asserts ok {
  if (!ok) throw Error(reason)
}
const large = 'Simplify the model to 20,000 vertices and 16,000 triangles or fewer.'
function validPoint(v: Vector3) {
  check(
    [v.x, v.y, v.z].every((n) => Number.isFinite(n) && Math.abs(n) < 1e12),
    'Choose a model with finite coordinates.',
  )
  return v
}
function polygon({ vertices, faces }: Mesh, indices: number[]) {
  const points = indices.map((i) => vertices[i])
  if (points.length === 3) {
    faces.push(...indices)
    return
  }
  // Drop the axis least parallel to the polygon. Triangulate concave faces in
  // that plane instead of assuming that a fan fills exactly the polygon.
  const n = new Vector3()
  for (let i = 0; i < points.length; i++)
    n.add(new Vector3().crossVectors(points[i], points[(i + 1) % points.length]))
  const axis = n.toArray().map(Math.abs)
  const drop = axis.indexOf(Math.max(...axis))
  const plane = points.map((p) => new Vector2(p.getComponent((drop + 1) % 3), p.getComponent((drop + 2) % 3)))
  for (const tri of ShapeUtils.triangulateShape(plane, [])) faces.push(...tri.map((j) => indices[j]))
}
function wavefront(text: string): Mesh {
  const mesh: Mesh = { vertices: [], faces: [] }
  const { vertices, faces } = mesh
  for (const line of text.split(/\r?\n/)) {
    const source = line.split('#', 1)[0].trim()
    if (!/^[vf]\s/.test(source)) continue
    check(source.length <= 8192, 'Export large polygons as triangles before importing.')
    const [op, ...args] = source.split(/\s+/)
    if (op === 'v') {
      check(vertices.length < maxVertices, large)
      check(args.length >= 3)
      vertices.push(validPoint(new Vector3(+args[0], +args[1], +args[2])))
    } else {
      check(args.length >= 3 && args.length <= 128, 'Use faces with 3 to 128 corners or triangulate the model.')
      const indices = args.map((part) => {
        const value = Number(part.split('/', 1)[0])
        const index = value < 0 ? vertices.length + value : value - 1
        check(
          Number.isInteger(index) && index >= 0 && index < vertices.length,
          'A face refers to a missing vertex.',
        )
        return index
      })
      polygon(mesh, indices)
      check(faces.length <= maxFaces * 3, large)
    }
  }
  return mesh
}

type Row = Record<string, unknown>
function row(value: unknown): Row {
  check(value && typeof value === 'object' && !Array.isArray(value))
  return value as Row
}
function nat(x: unknown): number {
  check(typeof x === 'number' && Number.isSafeInteger(x) && x >= 0)
  return x
}
function list(x: unknown): unknown[] {
  check(Array.isArray(x))
  return x
}
function entry(array: unknown, key: unknown): Row {
  return row(list(array)[nat(key)])
}
function vector(x: unknown, length: number): number[] {
  const items = list(x)
  check(items.length === length && items.every(Number.isFinite))
  return items as number[]
}
function localTransform(node: Row) {
  const m = new Matrix4()
  if (node.matrix !== undefined) {
    const a = vector(node.matrix, 16)
    check(a[3] === 0 && a[7] === 0 && a[11] === 0 && a[15] === 1)
    return m.fromArray(a)
  }
  const translate =
    node.translation === undefined ? new Vector3() : new Vector3().fromArray(vector(node.translation, 3))
  const rotation =
    node.rotation === undefined
      ? new Quaternion()
      : new Quaternion().fromArray(vector(node.rotation, 4)).normalize()
  const scale = node.scale === undefined ? new Vector3(1, 1, 1) : new Vector3().fromArray(vector(node.scale, 3))
  return m.compose(translate, rotation, scale)
}

// Read the GLB 2 container directly. Only triangle positions, indices and scene
// transforms are used. No URL, texture, extension decoder or script is resolved.
// https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html
function binary(buffer: ArrayBuffer): Mesh {
  const d = new DataView(buffer)
  const u = (offset: number) => d.getUint32(offset, true)
  check(
    d.byteLength >= 28 && u(0) === 0x46546c67 && u(4) === 2 && u(8) === d.byteLength && u(16) === 0x4e4f534a,
    'Choose a valid binary glTF 2.0 (.glb) file.',
  )
  const end = 20 + u(12)
  check(end % 4 === 0 && end + 8 <= d.byteLength && u(end + 4) === 0x004e4942 && end + 8 + u(end) <= d.byteLength)
  let root: Row
  try {
    root = row(JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, u(12)))))
  } catch {
    throw Error('Invalid GLB scene description.')
  }
  check(row(root.asset).version === '2.0')
  const bin = entry(root.buffers, 0)
  check(
    list(root.buffers).length === 1 && bin.uri === undefined && nat(bin.byteLength) <= u(end),
    'Embed geometry directly in the GLB.',
  )
  const data = new DataView(buffer, end + 8, nat(bin.byteLength))
  function accessor(key: unknown, indices = false) {
    const a = entry(root.accessors, key)
    check(!a.sparse && !a.normalized && a.bufferView !== undefined, 'Export standard, uncompressed GLB geometry.')
    const view = entry(root.bufferViews, a.bufferView)
    check(view.buffer === 0 && !view.extensions)
    const count = nat(a.count)
    const type = nat(a.componentType)
    const width = type === 5121 ? 1 : type === 5123 ? 2 : 4
    check(indices ? a.type === 'SCALAR' && [5121, 5123, 5125].includes(type) : a.type === 'VEC3' && type === 5126)
    const size = indices ? width : 12
    const stride = view.byteStride === undefined ? size : nat(view.byteStride)
    const length = nat(view.byteLength),
      base = nat(view.byteOffset ?? 0),
      start = nat(a.byteOffset ?? 0)
    check(count > 0 && count <= (indices ? maxFaces * 3 : maxVertices), large)
    check(
      stride >= size &&
        stride <= 252 &&
        base + length <= data.byteLength &&
        start + (count - 1) * stride + size <= length,
    )
    return {
      count,
      at: (i: number, n = 0) => {
        const pos = base + start + i * stride + n * width
        return !indices
          ? data.getFloat32(pos, true)
          : width === 1
            ? data.getUint8(pos)
            : width === 2
              ? data.getUint16(pos, true)
              : data.getUint32(pos, true)
      },
    }
  }
  const vertices: Vector3[] = [],
    faces: number[] = []
  const seen = new Set<number>()
  function visit(index: unknown, parent: Matrix4, depth: number) {
    const id = nat(index)
    check(depth < 64 && seen.size < 2048 && !seen.has(id), 'Simplify the model’s scene hierarchy.')
    seen.add(id)
    const node = entry(root.nodes, id)
    const world = parent.clone().multiply(localTransform(node))
    if (node.mesh !== undefined) {
      check(node.skin === undefined, 'Bake the model into a static pose before importing.')
      const mesh = entry(root.meshes, node.mesh)
      for (const item of list(mesh.primitives)) {
        const primitive = row(item)
        check(
          (primitive.mode ?? 4) === 4 && !primitive.targets,
          'Export a static triangle mesh without morph targets.',
        )
        const positions = accessor(row(primitive.attributes).POSITION)
        const indices = primitive.indices === undefined ? undefined : accessor(primitive.indices, true)
        const count = indices?.count ?? positions.count
        const base = vertices.length
        check(
          count % 3 === 0 && base + positions.count <= maxVertices && faces.length + count <= maxFaces * 3,
          large,
        )
        for (let i = 0; i < positions.count; i++) {
          vertices.push(
            validPoint(new Vector3(positions.at(i), positions.at(i, 1), positions.at(i, 2)).applyMatrix4(world)),
          )
        }
        for (let i = 0; i < count; i++) {
          const n = indices ? indices.at(i) : i
          check(n < positions.count)
          faces.push(base + n)
        }
      }
    }
    for (const child of list(node.children ?? [])) visit(child, world, depth + 1)
  }
  for (const id of list(entry(root.scenes, root.scene ?? 0).nodes)) visit(id, new Matrix4(), 0)
  return { vertices, faces }
}
export function importGeometry(buffer: ArrayBuffer, fileName: string) {
  check(buffer.byteLength <= 8 * 1024 * 1024, 'Choose an OBJ or GLB up to 8 MB.')
  check(/\.(glb|obj)$/i.test(fileName), 'Choose an OBJ or GLB file.')
  const { vertices, faces } = /\.glb$/i.test(fileName)
    ? binary(buffer)
    : wavefront(new TextDecoder().decode(buffer))
  const ids = [...new Set(faces)]
  check(ids.length >= 3, 'This file has no visible mesh. Export a model with triangle faces.')
  const min = new Vector3(Infinity, Infinity, Infinity),
    max = new Vector3(-Infinity, -Infinity, -Infinity)
  for (const id of ids) {
    min.min(vertices[id])
    max.max(vertices[id])
  }
  const center = min.clone().add(max).multiplyScalar(0.5)
  const extent = Math.max(...max.clone().sub(min).toArray())
  check(extent > 1e-12, 'The model is too small to display.')
  const indices = new Map<number, number>()
  const lines = ids.map((id, i) => {
    indices.set(id, i + 1)
    const pos = vertices[id].sub(center).divideScalar(extent)
    pos.fromArray(pos.toArray().map((n) => +Math.max(-0.5, Math.min(0.5, n)).toFixed(6)))
    return 'v ' + pos.toArray().join(' ')
  })
  for (let i = 0; i < faces.length; i += 3) {
    const a = vertices[faces[i]],
      b = vertices[faces[i + 1]],
      c = vertices[faces[i + 2]]
    if (!b.clone().sub(a).cross(c.clone().sub(a)).lengthSq()) continue
    lines.push(
      'f ' +
        faces
          .slice(i, i + 3)
          .map((id) => indices.get(id))
          .join(' '),
    )
  }
  check(lines.length > ids.length, 'The model contains only empty faces.')
  const obj = lines.join('\n') + '\n'
  triangles(obj)
  return obj
}
