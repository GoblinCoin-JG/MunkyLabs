import { arch, ping } from './media.ts'
import { importGeometry } from '../../src/custom/importModel.ts'
import { readSystems } from '../../src/engine/cartridge/systems.ts'
import type { Cartridge } from '../../src/engine/cartridge/guide.ts'
export const layout = {
  key: 'coast',
  title: 'Harbor layout',
  kind: 'scene',
  roles: ['Scenery', 'Destination'],
  value: [
    {
      id: 'arch',
      label: 'Coral arch',
      role: 'Destination',
      shape: 'model1',
      x: -2,
      y: 1,
      z: 0,
      width: 2,
      height: 2,
      depth: 2,
      color: '#eea465',
    },
    {
      id: 'beacon',
      label: 'Lighthouse',
      shape: 'cylinder',
      x: 3,
      y: 1.5,
      z: -1,
      width: 1,
      height: 3,
      depth: 1,
      color: '#da6554',
    },
    {
      id: 'palm',
      label: 'Palm',
      shape: 'cone',
      x: 1,
      y: 0.9,
      z: 2,
      width: 1,
      height: 1.8,
      depth: 1,
      color: '#95d860',
    },
  ],
}
export const harbor: Cartridge & { kind: 'game' } = {
  id: 'harbor',
  title: 'Coral pier',
  kind: 'game',
  description: 'Find the arch and complete the delivery.',
  models: [
    {
      key: 'model1',
      title: 'Limestone arch',
      geometry: importGeometry(new TextEncoder().encode(arch).buffer, 'arch.obj'),
      color: '#eea465',
    },
  ],
  sounds: [{ key: 'sound1', title: 'Whistle', audio: ping, gain: 0.5 }],
  controls: [],
  systems: readSystems([layout])!,
  code: `let x=-5, held=false
 function frame(i){
  const dest=i.data.coast.find(o=>o.role==='Destination')
  const press=i.pointer.tap||i.keys.Space&&!held
  held=i.keys.Space
  if(press)x++
  const won=!!dest&&x>=dest.x
  return {score:x+5,goal:dest?dest.x+5:0,won,hint:dest?'Pier at '+dest.x+', '+dest.z+' · '+i.data.coast.length+' objects':'No pier',
   audio:won?[['sound','sound1']]:[],commands:[
    ['gradient','#204869','#e7cda1'],['camera',1,6,12,0,0,0,50],
    ['box',0,-.2,0,48,.3,48,'#469899','ocean'],
    ['box',0,-.1,0,13,.2,1,'#cc9963','pier'],
    ['layout','coast'],
    ['sphere',x,.4,0,.4,'#fff5aa','traveler'],
    ['text','Reach the coral arch',480,64,32,'#ffffff','center']
   ]}
 }`,
}
