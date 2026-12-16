import type { GameSystem } from '../../src/engine/cartridge/systems.ts'
import type { Build } from '../../src/workshop/systems.ts'

// These are isolated fixtures, never entries in the creator's library.
export const crops: GameSystem = {
  key: 'crops',
  title: 'Crop catalog',
  kind: 'table',
  description: 'Balance the market by changing what grows and how much each bundle is worth.',
  fields: [
    { type: 'text', key: 'name', label: 'Crop' },
    { type: 'number', key: 'price', label: 'Sale price', min: 1, max: 30, step: 1 },
    { type: 'choice', key: 'season', label: 'Season', options: ['Spring', 'Summer', 'Autumn'] },
    { type: 'color', key: 'color', label: 'Color' },
    { type: 'toggle', key: 'sell', label: 'Available' },
  ],
  value: [
    { name: 'Mint', price: 4, season: 'Spring', color: '#82d2a0', sell: true },
    { name: 'Plum', price: 8, season: 'Summer', color: '#9c88fd', sell: true },
    { name: 'Squash', price: 6, season: 'Autumn', color: '#ffac48', sell: false },
  ],
}
export const route: GameSystem = {
  key: 'road',
  kind: 'path',
  title: 'Market route',
  fields: [
    { type: 'number', key: 'x', label: 'Position X', min: 0, max: 100, step: 1 },
    { type: 'number', key: 'y', label: 'Position Y', min: 0, max: 100, step: 1 },
    { type: 'text', key: 'name', label: 'Stop name' },
  ],
  value: [
    { x: 12, y: 80, name: 'Barn' },
    { x: 26, y: 28, name: 'River' },
    { x: 50, y: 40, name: 'Quarry' },
    { x: 68, y: 22, name: 'Bridge' },
    { x: 82, y: 65, name: 'Market' },
  ],
}
export const weather: GameSystem = {
  key: 'rules',
  kind: 'fields',
  title: 'Festival rules',
  fields: [
    { type: 'choice', key: 'mode', label: 'Event', options: ['Market day', 'Harvest fair', 'New moon'] },
    { type: 'toggle', key: 'double', label: 'Double earnings' },
    { type: 'color', key: 'banner', label: 'Banner' },
    { type: 'text', key: 'message', label: 'Welcome sign' },
  ],
  value: { mode: 'Harvest fair', double: false, banner: '#ffe5a8', message: 'The Orchard' },
}
export const board: GameSystem = {
  key: 'board',
  title: 'Mosaic painter',
  kind: 'grid',
  tiles: [
    { key: '.', label: 'Sand', color: '#f9d9a5' },
    { key: 'B', label: 'Bay', color: '#357e9b' },
    { key: 'G', label: 'Grove', color: '#258563' },
    { key: 'P', label: 'Petal', color: '#e1786e' },
  ],
  value: ['BBBBB....B', 'BBB....G..', 'B..G.GG...', 'B..GG...PB', 'B.PP..PP.B', 'B.......BB', 'BB..BBBBBB'],
}

export const farm: Build = {
  id: 'farm',
  kind: 'game',
  title: 'Juniper Market',
  description: 'Sell bundles of herbs and follow the country road. Tap or press Space.',
  controls: [],
  systems: [crops, route, weather],
  code: `
let total=0,was=false
function frame(i){
 const {crops,road,rules}=i.data
 const crop=crops.find(c=>c.sell)||crops[0],price=crop.price*(rules.double?2:1)
 const pressed=i.keys.Space||i.pointer.tap
 if(pressed&&!was)total+=price
 was=pressed
 let cmds=[['gradient','#163c3a','#24594b'],['circle',490,215,378,'#2c5d4a'],['circle',450,186,335,'#2f6a53']]
 const p=road.map(a=>[100+a.x*7.6,130+a.y*2.6])
 for(let j=0;j<85;j++){
   const x=42+j*113%884, y=126+j*227%280
   cmds.push(['circle',x,y,6+j%8,'#215443'],['circle',x,y-5,6+j%7,'#498058'])
 }
 for(let j=1;j<p.length;j++)cmds.push(['line',...p[j-1],...p[j],'#e4ba89',13])
 p.forEach(([x,y],j)=>cmds.push(['circle',x,y,17,'#103d35'],['circle',x,y,12,crop.color],['text',road[j].name,x,y-31,17,'#ffffff','center']))
 cmds.push(['text',rules.message,480,48,39,rules.banner,'center'],['text',rules.mode+'   /   '+crop.season,480,93,20,'#deefe2','center'],['rect',205,424,550,86,'#153e35',26],['circle',247,467,16,crop.color],['text',crop.name+'  ·  '+price+' coins per bundle',281,466,21,'#f8f5d2','left'],['text',total+' / 24',709,466,24,'#f5cc88','right'])
 return {score:total,goal:24,won:total>=24,hint:crop.name+' · '+price+' coins · '+rules.mode+' · '+road[0].x+','+road[0].y,commands:cmds}
}`,
}
export const puzzle: Build = {
  id: 'mosaic',
  kind: 'game',
  title: 'Tidepool',
  description: 'Complete a tile puzzle.',
  systems: [board],
  controls: [],
  code: `
function frame(i){
 const colors={'.':'#f9d9a5',B:'#357e9b',G:'#258563',P:'#e1786e'}
 const commands=[['gradient','#112f39','#1f5360'],['text','Tidepool',480,50,33,'#ffffff','center']]
 let score=0
 i.data.board.forEach((row,y)=>[...row].forEach((tile,x)=>{
   if(tile==='P')score++
   commands.push(['rect',207+x*55,92+y*55,51,51,colors[tile],9])
 }))
 return {score,goal:70,won:false,hint:'Petals '+score,commands}
}`,
}
export const visual: Build = {
  id: 'editor',
  kind: 'tool',
  title: 'Market bar chart',
  description: 'Tap a crop to increase its price.',
  controls: [],
  code: `
function frame(i){
 const crops=i.data.crops
 const c=[['gradient','#fff5dd','#fdf0c8'],['text','Market prices',480,66,36,'#20413a','center']]
 const idx=Math.floor((i.pointer.x-150)/220)
 for(let j=0;j<crops.length;j++){
   const item=crops[j],x=160+j*220
   c.push(['rect',x,420-item.price*10,194,item.price*10,item.color,12],['text',item.name,x+97,455,23,'#20413a','center'],['text',String(item.price),x+97,398-item.price*10,24,'#20413a','center'])
 }
 const edit=i.pointer.tap&&crops[idx]?{key:'crops',value:crops.map((v,j)=>j===idx?{...v,price:Math.min(30,v.price+1)}:v)}:undefined
 return {hint:'Price '+crops[0].price,commands:c,edit}
}`,
}
