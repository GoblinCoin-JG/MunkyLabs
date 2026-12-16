import { readSystems } from '../../src/engine/cartridge/systems.ts'
import type { Behavior } from '../../src/engine/cartridge/behavior.ts'

export const gate = {
  kind: 'behavior',
  key: 'shop',
  title: 'Bakery hours',
  description:
    'Set the opening time and when the shop closes. Ringing the bell opens the shop. Each phase sets the price for that part of the day.',
  signals: ['Ring bell', 'Sold out', 'Pack up'],
  fields: [
    { type: 'number', key: 'price', label: 'Bun price', min: 0, max: 30, step: 1 },
    { type: 'toggle', key: 'serving', label: 'Serve customers' },
  ],
  value: [
    {
      id: 'baking',
      label: 'Baking',
      color: '#ef9e44',
      seconds: 4,
      after: 'open',
      event: 'Ring bell',
      next: 'open',
      price: 0,
      serving: false,
    },
    {
      id: 'open',
      label: 'Open for sale',
      color: '#499781',
      seconds: 12,
      after: 'sale',
      event: 'Sold out',
      next: 'closed',
      alternate: 'Pack up',
      other: 'sale',
      price: 4,
      serving: true,
    },
    {
      id: 'sale',
      label: 'Evening sale',
      color: '#b271a9',
      seconds: 6,
      after: 'closed',
      event: 'Sold out',
      next: 'closed',
      price: 2,
      serving: true,
    },
    {
      id: 'closed',
      label: 'Closed',
      color: '#515278',
      event: 'Ring bell',
      next: 'baking',
      price: 0,
      serving: false,
    },
  ],
}
export const hours = readSystems([gate])![0] as Behavior
export const bakery = {
  kind: 'game' as const,
  id: 'bakery',
  title: 'Copper Oven',
  description:
    'Open a bakery and sell fresh buns in the morning market. Ring with Space or a tap. Serve twice to sell out.',
  systems: [hours],
  controls: [],
  code: `
 let score=0,last=false,sold=0
 function frame(i){
 const a=i.behaviors.shop,r=a.row,press=i.keys.Space&&!last||i.pointer.tap
 last=i.keys.Space
 let event=''
 if(press){
   if(r.serving){score+=r.price;sold++;if(sold>=2)event='Sold out'}
   else event='Ring bell'
 }else if(i.keys.ArrowRight)event='Pack up'
 const won=score>=12&&a.id==='closed'
 const c=[['gradient','#f9deb0','#e2a860'],['rect',210,74,540,398,'#483740',30],['rect',235,110,490,328,'#fcf3d7',17],
 ['text','C O P P E R    O V E N',480,158,20,'#783933','center'],
 ['text',r.label,480,218,42,'#433343','center'],['rect',255,324,450,86,r.color,14],
 ['text',won?'Sold out':r.serving?'Sell a bun  ·  '+r.price+' coins':'Ring the bell',480,367,30,'#fff','center'],
 ['text',score+' coins',480,278,25,'#783933','center']]
 return {score,goal:12,won,hint:won?'All sold':'Tap to ring or sell a bun',signals:{shop:event},commands:c}
 }
 `,
}
