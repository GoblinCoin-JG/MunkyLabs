import { axes, far, maxSolids, meshes, near, view, type World } from './scene'
import type { ModelBank } from './media.ts'
import type { Vec3 } from './guide'

// Batch each built-in shape or validated imported model in one draw call.
// The host owns all geometry, shaders, instance buffers and rendering state.
const vertex = `#version 300 es
layout(location=0) in vec3 point;
layout(location=1) in vec3 center;
layout(location=2) in vec3 axisX;
layout(location=3) in vec3 axisY;
layout(location=4) in vec3 axisZ;
layout(location=5) in vec3 tint;
uniform vec3 eye, right, up, forward;
uniform float focal;
out vec3 world;
out vec3 color;
void main(){
  world = center + mat3(axisX,axisY,axisZ)*point;
  vec3 offset = world-eye;
  float z = dot(offset,forward);
  gl_Position = vec4(dot(offset,right)*focal*0.5625, dot(offset,up)*focal,
    z*${(far + near) / (far - near)}-${(2 * far * near) / (far - near)}, z);
  color=tint;
}`
const fragment = `#version 300 es
precision highp float;
in vec3 world;
in vec3 color;
uniform vec3 sun, mist;
uniform float ambient;
uniform vec2 fog;
out vec4 pixel;
void main(){
  vec3 normal=normalize(cross(dFdx(world),dFdy(world)));
  float diffuse=max(0.,dot(normal,sun));
  vec3 daylight=vec3(1.0,0.945,0.83)*diffuse*(1.18-ambient);
  vec3 skylight=mix(vec3(.78,.72,.76),vec3(.90,.98,1.08),normal.y*.5+.5)*ambient;
  vec3 lit=color*(daylight+skylight);
  float haze=smoothstep(fog.x,fog.y,1./gl_FragCoord.w);
  pixel=vec4(mix(lit,mist,haze),1.);
}`

function rgb(hex: string): Vec3 {
  const expanded = hex.length < 6 ? [...hex.slice(1, 4)].map((c) => c + c).join('') : hex.slice(1, 7)
  const n = parseInt(expanded, 16)
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
}

/** Created only when a game returns its first solid. The visible canvas
 * remains 2D so captures and HUDs work identically in the studio and offline. */
export function startScene(models?: ModelBank) {
  const surface = document.createElement('canvas')
  surface.width = 960
  surface.height = 540
  const gl = surface.getContext('webgl2', { alpha: true, antialias: true })
  if (!gl) throw Error('This 3D scene needs WebGL 2. Enable graphics acceleration or try a different browser.')
  const error = 'Could not initialize the 3D renderer.'
  const program = gl.createProgram()
  if (!program) throw Error(error)
  for (const [type, code] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)
    if (!shader) throw Error(error)
    gl.shaderSource(shader, code)
    gl.compileShader(shader)
    gl.attachShader(program, shader)
    gl.deleteShader(shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(error)
  gl.useProgram(program)
  gl.enable(gl.DEPTH_TEST)
  gl.enable(gl.CULL_FACE)
  const location = (name: string) => gl.getUniformLocation(program, name)
  const u = {
    eye: location('eye'),
    right: location('right'),
    up: location('up'),
    forward: location('forward'),
    focal: location('focal'),
    sun: location('sun'),
    ambient: location('ambient'),
    mist: location('mist'),
    fog: location('fog'),
  }
  const shapes = new Map<string, Float32Array>(Object.entries(meshes))
  models?.forEach((model, key) => shapes.set(key, model.points))
  const points = gl.createBuffer()
  const instances = gl.createBuffer()
  if (!points || !instances) throw Error(error)
  gl.bindBuffer(gl.ARRAY_BUFFER, points)
  const geometry = new Float32Array(Array.from(shapes.values()).reduce((n, points) => n + points.length, 0))
  let offset = 0
  for (const shape of shapes.values()) {
    geometry.set(shape, offset)
    offset += shape.length
  }
  gl.bufferData(gl.ARRAY_BUFFER, geometry, gl.STATIC_DRAW)
  gl.enableVertexAttribArray(0)
  gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0)
  const stride = 15
  const values = new Float32Array(maxSolids * stride)
  gl.bindBuffer(gl.ARRAY_BUFFER, instances)
  gl.bufferData(gl.ARRAY_BUFFER, values.byteLength, gl.DYNAMIC_DRAW)
  for (let i = 0; i < 5; i++) {
    gl.enableVertexAttribArray(i + 1)
    gl.vertexAttribPointer(i + 1, 3, gl.FLOAT, false, stride * 4, i * 12)
    gl.vertexAttribDivisor(i + 1, 1)
  }

  return {
    draw(world: World, target: CanvasRenderingContext2D) {
      if (gl.isContextLost()) throw Error('The 3D renderer was interrupted. Restart the preview.')
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)
      const { right, up, forward, focal } = view(world.camera)
      gl.uniform3fv(u.eye, world.camera.eye)
      gl.uniform3fv(u.right, right)
      gl.uniform3fv(u.up, up)
      gl.uniform3fv(u.forward, forward)
      gl.uniform1f(u.focal, focal)
      const length = Math.hypot(...world.light)
      gl.uniform3fv(
        u.sun,
        world.light.map((n) => n / length),
      )
      gl.uniform1f(u.ambient, world.ambient)
      gl.uniform2f(u.fog, world.fog?.near ?? far, world.fog?.far ?? far + 1)
      gl.uniform3fv(u.mist, rgb(world.fog?.color ?? '#fff'))
      let start = 0
      for (const [shape, mesh] of shapes) {
        let offset = 0
        for (const obj of world.objects) {
          if ((obj.model || obj.shape) !== shape || obj.size.includes(0)) continue
          values.set(obj.position, offset)
          const basis = axes(obj.rotation)
          for (let i = 0; i < 3; i++)
            for (let j = 0; j < 3; j++) values[offset + 3 + i * 3 + j] = basis[i][j] * obj.size[i]
          values.set(rgb(obj.color), offset + 12)
          offset += stride
        }
        const count = mesh.length / 3
        if (offset) {
          if (models?.has(shape)) gl.disable(gl.CULL_FACE)
          else gl.enable(gl.CULL_FACE)
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, values, 0, offset)
          gl.drawArraysInstanced(gl.TRIANGLES, start, count, offset / stride)
        }
        start += count
      }
      target.drawImage(surface, 0, 0)
    },
    destroy() {
      gl.deleteBuffer(points)
      gl.deleteBuffer(instances)
      gl.deleteProgram(program)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
