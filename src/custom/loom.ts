import type { Cartridge } from '../engine/cartridge/guide'

// This built-in example uses exactly the same drawing vocabulary available to
// generated tools. Its only state is a moving focal point and a rotation angle.
export const loom: Cartridge = {
  id: 'aurora-loom',
  title: 'Aurora loom',
  description:
    'Design a luminous animated emblem with overlapping threads. Drag to move it and save your favorite frame to the storyboard.',
  controls: [
    { key: 'petals', label: 'Petals', min: 3, max: 15, step: 1, value: 7 },
    { key: 'depth', label: 'Weave depth', min: 0, max: 1, step: 0.05, value: 0.65 },
    { key: 'radius', label: 'Diameter', min: 80, max: 500, step: 5, value: 390 },
    { key: 'weight', label: 'Thread width', min: 0.5, max: 10, step: 0.5, value: 3 },
    { key: 'spin', label: 'Rotation', min: -1, max: 1, step: 0.05, value: 0.15 },
  ],
  code: `
let x=480,y=270,rotation=0
function frame(i){
  const p=i.settings
  if(i.pointer.down || i.pointer.tap){ x=i.pointer.x; y=i.pointer.y }
  rotation+=i.dt*p.spin
  const commands=[['gradient','#081935','#162644']]
  for(let a=30;a<960;a+=60){
    for(let b=18;b<540;b+=60)commands.push(['circle',a,b,1,'#adcedc26'])
  }
  const size=p.radius/2, arms=Math.round(p.petals)
  for(let r=0;r<3;r++){
    const width=size*(1-.105*r)
    let last=null
    for(let j=0;j<=128;j++){
      const a=Math.PI*2*j/128
      const u=a+rotation+r*.069
      const v=(arms+1)*a+rotation-r*.35
      const reach=width/(1+p.depth)
      const X=x+reach*(Math.cos(u)+p.depth*Math.cos(v))
      const Y=y+reach*(Math.sin(u)+p.depth*Math.sin(v))
      if(last) commands.push(['line',last[0],last[1],X,Y,['#63effa','#ffe99b','#f99ca1'][r],p.weight])
      last=[X,Y]
    }
  }
  for(let j=0;j<arms;j++){
    const a=Math.PI*2*j/arms+rotation
    const X=x+size*Math.cos(a),Y=y+size*Math.sin(a)
    commands.push(['circle',X,Y,p.weight+6,'#6ce5f43d'],['circle',X,Y,p.weight+1,'#fff7d5'])
  }
  return {score:0,goal:0,won:false,hint:'Drag to move the center. Set rotation to zero for a still design.',commands}
}`,
}
