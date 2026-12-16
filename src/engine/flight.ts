import * as T from 'three'
import { art, glider, island, parcel } from './art'
import type { GameConfig, GameStatus, Place, World } from './types'
import { chosenLevel, coursePlaces } from './levels'
import { clamp, seeded, targetName } from './types'

function environment(scene: T.Scene, c: GameConfig, route: T.Vector3[]) {
  const night = c.timeOfDay === 'night',
    dusk = c.timeOfDay === 'sunset'
  const rnd = seeded(c.seed)
  const horizon = night ? '#536497' : dusk ? '#ffc78e' : '#eafaff'
  const top = new T.Color(c.sky)
  if (night) top.multiplyScalar(0.025)
  else if (dusk) top.lerp(new T.Color('#b25483'), 0.74)
  else top.multiplyScalar(0.7)
  const dome = new T.Mesh(
    new T.SphereGeometry(475, 36, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: top },
        horizon: { value: new T.Color(horizon) },
        sunlight: { value: new T.Color(night ? '#b8dbff' : '#fff7c8') },
      },
      vertexShader: `
      varying vec3 ray;
      void main(){
        ray=position;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
      fragmentShader: `
      varying vec3 ray;
      uniform vec3 horizon,zenith,sunlight;
      void main(){
        vec3 d=normalize(ray);
        vec3 base=mix(horizon,zenith,smoothstep(-.14,.37,d.y));
        float sun=max(0.,dot(d,normalize(vec3(-.44,.2,-1.))));
        gl_FragColor=vec4(base+sunlight*(.6*pow(sun,30.)+1.2*smoothstep(.997,.9973,sun)),1.);
        #include <colorspace_fragment>
      }`,
    }),
  )
  dome.renderOrder = -1
  scene.fog = new T.FogExp2(horizon, 0.0088)
  scene.background = new T.Color(horizon)
  scene.add(
    dome,
    new T.HemisphereLight(night ? '#bbccff' : '#fffcef', night ? '#7c70bb' : '#c1b7dc', night ? 0.81 : 1.88),
  )
  const sun = new T.DirectionalLight(night ? '#acb4ff' : dusk ? '#ff8955' : '#ffecd3', night ? 0.9 : 2.1)
  sun.position.set(-1, 1.5, -0.52)
  scene.add(sun)

  // Distinct silhouettes flank the first leg. Keep the center of the route open.
  const land = art()
  island(land, c.seed + 20, 22, -3, -29, 12, true, true)
  island(land, c.seed + 119, -32, 2, -54, 15, true, false)
  island(land, c.seed + 30, -11, -7, -10, 5.5, true, false)
  island(land, c.seed + 8, 6, -9, -64, 8, true, false)
  scene.add(land.mesh())
  const density = c.density || 1
  const routeDepth = route[route.length - 1]?.z ?? -120
  const first = Math.max(-18, Math.floor(Math.min(routeDepth, -100) / 90) - 2)
  for (let row = first; row < 2; row++) {
    const piece = art()
    for (let i = 0; i < 14 * density; i++) {
      const x = (i % 2 === 0 ? -1 : 1) * (26 + rnd() * 128),
        z = (row + rnd()) * 90
      if (Math.abs(x) < 48 && z > -85 && z < 10) continue
      if (route.some((pt) => Math.abs(x - pt.x) < 25 && Math.abs(z - pt.z) < 25)) continue
      const r = 3 + rnd() * 12
      island(piece, c.seed + row * 101 + i, x, rnd() * 32 - 15, z, r, Math.abs(x) < 55 && i < 15, rnd() > 0.45)
    }
    scene.add(piece.mesh())
  }
  const vapour = art()
  for (let i = 0; i < 110 * density; i++) {
    const t = rnd() * Math.PI * 2,
      r = 40 + rnd() * 137
    const x = r * Math.cos(t),
      z = r * Math.sin(t)
    const y = i % 4 === 1 ? 59 + rnd() * 24 : -34 - rnd() * 15
    const w = rnd() * 10 + 7
    for (let j = -1; j <= 1; j++) vapour.puff('#fffef5', x + w * j * 0.66, y, z, w, w * (j ? 0.4 : 0.71), w * 0.78)
  }
  const clouds = vapour.mesh()
  scene.add(clouds)
  return { clouds, dome }
}

export function flight(canvas: HTMLCanvasElement, c: GameConfig, s: GameStatus): World {
  const gl = canvas.getContext('webgl2', { antialias: true, alpha: false, preserveDrawingBuffer: true })
  if (!gl) throw new Error('This flight needs WebGL 2. Enable graphics acceleration or choose 2D flight.')
  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true, preserveDrawingBuffer: true })
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(54, 1, 0.1, 600)
  const course = chosenLevel(c)
  if (course.kind !== 'flight3d') throw Error('Choose a 3D flight path.')
  const route = (c.waypoints?.length ? c.waypoints : coursePlaces(course)).map(
    ({ x, y, z }) => new T.Vector3(x, y, z),
  )
  const { dome, clouds } = environment(scene, c, route)
  const plane = glider(c)
  plane.scale.setScalar(0.83)
  const ring = new T.Group()
  const hoop = new T.Mesh(new T.TorusGeometry(3.7, 0.116, 8, 62), new T.MeshBasicMaterial({ color: 0xffd352 }))
  const glow = new T.Mesh(
    new T.TorusGeometry(3.7, 0.31, 6, 52),
    new T.MeshBasicMaterial({ color: 0xffed94, opacity: 0.28, transparent: true, depthWrite: false }),
  )
  const mail = parcel(c)
  ring.add(mail, hoop, glow)
  const sparkle = new T.Mesh(new T.OctahedronGeometry(0.105), new T.MeshBasicMaterial({ color: 0xfffde3 }))
  for (let i = 0; i < 11; i++) {
    const p = sparkle.clone()
    const angle = (i * Math.PI * 2) / 11
    p.position.set(3.7 * Math.cos(angle), 3.7 * Math.sin(angle), 0.15)
    p.scale.set(1, 2, 1)
    hoop.add(p)
  }
  const dash = art()
  dash.face('#fff7cb', [-0.18, -0.14, 0], [0, 0.16, 0], [0.18, -0.14, 0], [0, -0.05, 0])
  const arrow = dash.mesh(true)
  arrow.material.depthTest = false
  arrow.renderOrder = 10
  const particles = new T.Group()
  for (let i = 0; i < 26; i++) {
    const p = sparkle.clone()
    p.scale.set(1, 3, 1)
    particles.add(p)
  }
  scene.add(plane, ring, particles, arrow, camera)
  let t = 0,
    bank = 0,
    pitch = 0,
    move = false,
    launch = 0,
    burst = -1,
    turn = 0,
    steer = 0,
    zoom = 0
  const pos = new T.Vector3(),
    forward = new T.Vector3(),
    target = new T.Vector3()
  const cam = new T.Vector3(),
    up = new T.Vector3(0, 1, 0)

  function teleport({ x, y, z, yaw }: Place) {
    pos.set(x, y, z)
    s.yaw = yaw || 0
    move = false
    t = bank = pitch = launch = turn = steer = zoom = 0
    burst = -1
  }
  return {
    reset() {
      s.hint = '← → turn · ↑ ↓ climb or dive · Space boost'
      teleport({ x: 0, y: 0, z: 0 })
    },
    resize(w, h) {
      renderer.setSize(w, h, false)
      camera.aspect = w / h
    },
    teleport,
    key() {
      move = true
    },
    step(dt, keys) {
      t += dt
      burst -= dt
      if (!move) return
      const horizontal = Number(keys.has('ArrowLeft')) - Number(keys.has('ArrowRight'))
      const vertical = Number(keys.has('ArrowUp')) - Number(keys.has('ArrowDown'))
      zoom += ((keys.has('Space') ? 1 : 0) - zoom) * dt * 6
      launch = Math.min(1, launch + dt * 2.5)
      const speed = 13 * c.speed * (1 + zoom * 0.97 * (c.boost || 1)) * launch
      turn += (horizontal - turn) * dt * 9
      steer += (vertical - steer) * dt * (vertical < 0 ? 10 * c.gravity : 8)
      s.yaw += turn * dt * 1.75 * (c.turning || 1) * Math.max(1, Math.sqrt(c.speed))
      pitch += (steer * 0.38 - pitch) * dt * 7
      bank += (-turn * 0.83 - bank) * dt * 6
      pos.x -= speed * Math.sin(s.yaw) * dt
      pos.z -= speed * Math.cos(s.yaw) * dt
      pos.y = clamp(pos.y + steer * speed * 0.68 * dt * (steer < 0 ? Math.sqrt(c.gravity) : 1), -20, 29)
      const next = route[s.score]
      if (next && next.distanceTo(pos) < 4.5) {
        particles.position.copy(next)
        burst = 0.9
        s.score++
        s.won = s.score >= s.goal
      }
    },
    draw() {
      s.x = pos.x
      s.y = pos.y
      s.z = pos.z
      s.target = targetName(c, s)
      plane.position.copy(pos)
      plane.position.y += Math.sin(t * 1.65) * 0.073
      plane.rotation.set(pitch + Math.sin(t * 1.9) * 0.024, s.yaw, bank + Math.sin(t * 1.8) * 0.04, 'YXZ')
      forward.set(-Math.sin(s.yaw), 0, -Math.cos(s.yaw))
      const distance = 8.35 / Math.min(1, Math.max(0.53, camera.aspect / 1.05))
      cam
        .copy(pos)
        .addScaledVector(forward, -distance)
        .addScaledVector(up, distance * (0.35 - 0.21 * pitch))
      camera.position.copy(cam)
      camera.lookAt(
        target
          .copy(pos)
          .addScaledVector(forward, 20)
          .addScaledVector(up, -1 + pitch * 8),
      )
      camera.fov = 53 + zoom * 7
      camera.updateProjectionMatrix()
      camera.updateMatrixWorld()
      dome.position.copy(cam)
      clouds.position.set(pos.x + 2 * Math.sin(t * 0.2), 0, pos.z)
      const next = route[s.score]
      ring.visible = !!next
      arrow.visible = false
      if (next) {
        ring.position.copy(next)
        ring.quaternion.copy(camera.quaternion)
        mail.position.y = Math.sin(t * 2.5) * 0.31
        mail.rotation.z = 0.13 * Math.sin(t * 2)
        hoop.rotation.z = t * 0.35
        const ndc = target.copy(next).project(camera)
        const behind = ndc.z > 1 || ndc.z < -1
        if (behind || Math.abs(ndc.x) > 0.9 || Math.abs(ndc.y) > 0.82 || pos.distanceTo(next) > 95) {
          const x = behind ? (ndc.x < 0 ? 1 : -1) : ndc.x
          const y = behind ? 0 : ndc.y
          const scale = Math.max(0.01, Math.abs(x), Math.abs(y))
          arrow.visible = true
          arrow.position.set((0.78 * x) / scale, (0.64 * y) / scale, 0.98).unproject(camera)
          arrow.quaternion.copy(camera.quaternion)
          arrow.rotateZ(Math.atan2(y, x * camera.aspect) - Math.PI / 2)
        }
      }
      particles.visible = burst > 0
      if (particles.visible)
        particles.children.forEach((p, i) => {
          const radius = (1 - burst) * 9
          p.position.set(Math.sin(i) * radius, Math.cos(i) * radius, Math.sin(i * 1.4) * radius)
          p.rotation.z = i + t * 7
          p.scale.setScalar(burst * 2.4)
        })
      renderer.render(scene, camera)
    },
    destroy() {
      scene.traverse((node) => {
        if (node instanceof T.Mesh) {
          node.geometry.dispose()
          node.material.dispose()
        }
      })
      renderer.dispose()
    },
  }
}
