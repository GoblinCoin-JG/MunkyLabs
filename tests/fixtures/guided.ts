export const garden = {
  id: 'signal-garden',
  kind: 'game',
  title: 'Signal Garden',
  description: 'Keep the greenhouse lanterns glowing.',
  controls: [],
  code: `
 // synthetic-source-only
 let level=0, tick=0
 function frame(i){
   if(i.dt) tick++
   if(level===0&&i.pressed.Space)level=1
   else if(level===1&&(i.pressed.ArrowLeft||(i.pointer.tap&&Math.hypot(i.pointer.x-262,i.pointer.y-276)<95)))level=2
   const hint=['Press only Space once to reveal the next move.', 'Press ArrowLeft once to light the last lantern.', 'The garden is lit!'][level]
   const c=[['gradient','#182042','#3b7881'],['circle',723,81,46,'#fff1c3']]
   for(let j=0;j<48;j++)c.push(['circle',33+j*91%900,20+j*37%285,1.3+j%3/2,'#ecf7fe'])
   for(let j=0;j<13;j++)c.push(['circle',j*99-120,508+43*Math.sin(j*0.74),156,'#1b5254'],['circle',j*99-60,570+39*Math.cos(j*0.86),142,'#173a48'])
   c.push(['text','Signal Garden',480,68,32,'#ffefcf','center'],['text',hint,480,116,20,'#e0f6eb','center'])
   for(let j=0;j<2;j++){
    const x=262+436*j,lit=level>=2-j, light=lit?'#ffe28b':'#53697d'
    c.push(['line',x,312,x,450,'#173348',12],['circle',x,219,25,'#203448'],['circle',x,219,19,'#396575'],['circle',x,276,81,'#284957'],['circle',x,276,74,'#142f42'],['circle',x,276,65,light],['circle',x,276,48,lit?'#fff5c3':'#657b8b'],['text',lit?'Lit':j?'Space':'?',x,284,22,lit?'#603f2c':'#fbf7eb','center'])
   }
   return {commands:c,score:level,goal:2,won:level===2,hint,measurements:{frames:tick},checkpoint:{private:'hidden-save-data'}}
 }
`,
}
