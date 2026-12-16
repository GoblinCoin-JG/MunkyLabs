import { encodeSound, soundRate } from '../../src/engine/cartridge/media.ts'
export const arch = `
# low-poly gate with a large opening in the middle
mtllib ignore.mtl
v -2 -2 0
v -1 -2 0
v -1 1 0
v 1 1 0
v 1 -2 0
v 2 -2 0
v 2 2 0
v -2 2 0
f -8 -7 -6 -5 -4 -3 -2 -1
`
export const ping = encodeSound(
  Float32Array.from(
    { length: soundRate / 2 },
    (_, i) => 0.6 * Math.sin((2 * Math.PI * i * 660) / soundRate) * Math.exp(-i / 2600),
  ),
)
export function gem() {
  const vertices = [0, 1.7, 0, -1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 0, -1, 0, -1.5, 0]
  const indices = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4]
  const buffer = new Uint8Array(vertices.length * 4 + indices.length * 2)
  new Float32Array(buffer.buffer).set(vertices)
  new Uint16Array(buffer.buffer, vertices.length * 4).set(indices)
  const json = JSON.stringify({
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [
      { translation: [2, 5, -1], children: [1] },
      { mesh: 0, scale: [1.4, 1, 1.4] },
    ],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1 }] }],
    buffers: [{ byteLength: buffer.length }],
    bufferViews: [
      { buffer: 0, byteLength: vertices.length * 4 },
      { buffer: 0, byteOffset: vertices.length * 4, byteLength: indices.length * 2 },
    ],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 6, type: 'VEC3', min: [-1, -1.5, -1], max: [1, 1.7, 1] },
      { bufferView: 1, componentType: 5123, count: 24, type: 'SCALAR' },
    ],
  })
  const scene = new TextEncoder().encode(json.padEnd(Math.ceil(json.length / 4) * 4, ' '))
  const bytes = new Uint8Array(28 + scene.length + buffer.length)
  const view = new DataView(bytes.buffer)
  const write = (offset: number, n: number) => view.setUint32(offset, n, true)
  write(0, 0x46546c67)
  write(4, 2)
  write(8, bytes.length)
  write(12, scene.length)
  write(16, 0x4e4f534a)
  bytes.set(scene, 20)
  write(20 + scene.length, buffer.length)
  write(24 + scene.length, 0x004e4942)
  bytes.set(buffer, 28 + scene.length)
  return bytes.buffer
}
export const gateway = {
  id: 'celadon',
  title: 'Celadon Gate',
  description: 'Open the gate to carry a gem across the water.',
  controls: [],
  kind: 'game' as const,
  code: `function frame(i){return {hint:'Build a gate',commands:[['gradient','#102846','#41c5ae']]}}`,
}
export const withGate = {
  ...gateway,
  code: `
let score=0, held=false
function frame(i){
 const tap=i.pointer.tap||i.keys.Space&&!held; held=!!i.keys.Space
 if(tap)score++
 const commands=[['gradient','#102846','#41c5ae'],['camera',0,0,8,0,0,0,52],['sun',-1,1,1,0.45],
 ['box',0,-2.2,0,17,.3,5,'#285270','bank'],
 ['mesh','model1',0,0,0,4,0,0,0,'garden-gate'],
 ['mesh','model2',0,-.28,-1,2,score*.6+.4,.11,0,'crystal'],
 ['text','Celadon Gate',480,60,32,'#fff6c6','center'],
 ['text','Tap to turn the crystal',480,469,22,'#fff6c6','center']]
 return {score,goal:4,won:score>=4,commands,audio:tap?[['sound','sound1',.8,1],['tone',440,0.25,0.3,'sine']]:[],hint:'Turn '+score+' of 4'}
}`,
}
