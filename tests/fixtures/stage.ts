import { readFileSync } from 'node:fs'
import { readSystems } from '../../src/engine/cartridge/systems.ts'
import type { Build } from '../../src/workshop/systems.ts'

const sprites = [
  {
    key: 'art1',
    title: 'Island panorama',
    image: 'data:image/webp;base64,' + readFileSync('public/art/isles.webp').toString('base64'),
  },
]
export const lights = {
  key: 'lights',
  kind: 'stage',
  title: 'Lantern layout',
  roles: ['Lantern', 'Scenery'],
  description: 'Set the start positions of the lanterns. Click each light once to collect it.',
  value: [
    { id: 'islands', label: 'Panorama', x: 480, y: 270, width: 960, height: 540, shape: 'art1', role: 'Scenery' },
    {
      id: 'dusk',
      label: 'Dusk',
      x: 480,
      y: 270,
      width: 960,
      height: 540,
      shape: 'rect',
      color: '#14264e',
      opacity: 64,
      role: 'Scenery',
    },
    {
      id: 'coral',
      label: 'Coral lantern',
      x: 180,
      y: 300,
      width: 76,
      height: 94,
      shape: 'diamond',
      color: '#ff966d',
    },
    {
      id: 'jade',
      label: 'Jade lantern',
      x: 480,
      y: 180,
      width: 76,
      height: 94,
      shape: 'diamond',
      color: '#8df3ba',
    },
    {
      id: 'gold',
      label: 'Amber lantern',
      x: 770,
      y: 340,
      width: 76,
      height: 94,
      shape: 'diamond',
      color: '#ffda78',
    },
  ],
}
export const game2d: Build = {
  id: 'lights-study',
  title: 'Last light',
  kind: 'game',
  description: 'Find all three lanterns at dusk. Tap a light to collect it.',
  systems: readSystems([lights]),
  assets: sprites,
  controls: [],
  code: `
const found=[]
function frame(i){
 const lights=i.data.lights.filter(r=>r.role==='Lantern')
 if(i.pointer.tap) {
  const lamp=lights.find(r=>!found.includes(r.id)&&Math.abs(i.pointer.x-r.x)<r.width/2&&Math.abs(i.pointer.y-r.y)<r.height/2)
  if(lamp)found.push(lamp.id)
 }
 const commands=[['gradient','#183954','#2b394c'],['stage','lights',found]]
 for(const r of lights) {
  if(found.includes(r.id))continue
  commands.push(['circle',r.x,r.y,r.width*.91,r.color+'22'],['circle',r.x,r.y,r.width*.67,r.color+'22'],['circle',r.x,r.y,9,'#fffeed'],['circle',r.x,r.y+70,2,'#fbfafe'])
  for(let k=0;k<7;k++){let t=i.t*0.38+k*12;commands.push(['circle',r.x+Math.sin(t)*76,r.y+62*Math.cos(k*6+t),1.5,r.color])}
 }
 const done=found.length===lights.length
 commands.push(['rect',328,28,304,57,'#0b213ee8',28],['text',done?'A path home':'Gather the lights',480,56,24,'#ffd796','center'])
 return {commands,score:found.length,goal:lights.length,won:done,hint:done?'All lanterns collected':'Tap the lanterns'}
}`,
}
