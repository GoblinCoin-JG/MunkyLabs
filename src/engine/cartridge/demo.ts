import type { Cartridge } from './guide'

/** Example source runs under exactly the same limits as a generated cartridge. */
export const demoCartridge: Cartridge = {
  id: 'pondlight',
  title: 'Pondlight',
  description: 'Guide a silk koi through a quiet lily pond. Gather golden lights to bloom a floating garden.',
  controls: [
    { key: 'pace', label: 'Swim speed', min: 90, max: 380, step: 10, value: 210 },
    { key: 'size', label: 'Koi size', min: 0.6, max: 1.6, step: 0.1, value: 1 },
    { key: 'pads', label: 'Lily clusters', min: 0, max: 10, step: 1, value: 7 },
    { key: 'lights', label: 'Lantern seeds', min: 3, max: 14, step: 1, value: 7 },
  ],
  code: `let x=440, y=290, dx=x, dy=y, heading=-.32, wave=0
let seeds=[[625,206],[293,110],[172,372],[805,362],[789,118],[410,433],[484,84],
  [141,170],[701,465],[483,323],[112,287],[693,312],[322,249],[886,227]]
let found=[], ripples=[]
function frame(i){
  const {settings:s, pointer:p, keys:k, t, dt}=i
  const {cos,sin,PI}=Math, tau=2*PI
  const d=[]
  const circle=(x,y,r,c)=>d.push(['circle',x,y,r,c])
  const line=(x,y,u,v,c,w)=>d.push(['line',x,y,u,v,c,w])
  const poly=(pts,c)=>d.push(['poly',pts,c])
  const clamp=(a,lo,hi)=>Math.max(lo,Math.min(hi,a))
  function oval(x,y,w,h,a,c){
    let points=[]
    for(let j=0;j<14;j++){
      let u=cos(j*tau/14)*w,v=sin(j*tau/14)*h
      points.push(Math.round(x+u*cos(a)-v*sin(a)),Math.round(y+u*sin(a)+v*cos(a)))
    }
    poly(points,c)
  }
  const h=Number(k.ArrowRight)-Number(k.ArrowLeft), v=Number(k.ArrowDown)-Number(k.ArrowUp)
  if(p.down||p.tap){
    dx=p.x;dy=p.y
    if(p.tap)ripples.push([p.x,p.y,t])
  }else if(h||v){dx=x+h*60;dy=y+v*60}
  dx=clamp(dx,30,930);dy=clamp(dy,24,516)
  const distance=Math.hypot(dx-x,dy-y)
  const step=Math.min(distance,dt*s.pace)
  if(distance>.3){
    const turn=Math.atan2(dy-y,dx-x)-heading
    heading+=clamp(Math.atan2(sin(turn),cos(turn)),-dt*8,dt*8)
    if(Math.cos(turn)>0){ x+=step*cos(heading);y+=step*sin(heading) }
  }
  wave+=dt*3.8+step*.026

  d.push(['gradient','#082f47','#137c79'])
  // Moving reflected light.
  for(let j=0;j<7;j++)circle(730+j*34,90,80+j*34,'#56e5cf08')
  for(let j=0;j<53;j++){
    let u=(41+j*151)%990+15*cos(t*.6+j),v=(160+j*37)%555+3*sin(t+j*2)
    line(u,v,u+12+11*sin(t+j),v-2,'#93e1c92e',2)
    if(j%3===0)circle(u-8,v+7,1.75+sin(t+j),'#a1e1d960')
  }
  function flower(x,y,r){
    for(let a=0;a<8;a++){
      let u=a*PI/4
      oval(x+r*cos(u)*.6,y+r*sin(u)*.6,r*.72,r*.32,u,a%2?'#ff9d8b':'#ffbfaf')
    }
    for(let a=0;a<5;a++){
      let u=a*tau/5
      oval(x+r*cos(u)*.36,y+r*sin(u)*.36,r*.5,r*.29,u,'#fff1d7')
    }
    circle(x,y,r*.23,'#ffb450')
  }
  function pad(x,y,r,a,light){
    circle(x+4,y+10,r,'#09293d55')
    const col=light?'#6bb377':'#30856e'
    let points=[x,y]
    for(let j=0;j<20;j++){
      let b=a+j*.299
      points.push(x+cos(b)*r,y+sin(b)*r)
      if(j%4===0)line(x,y,x+r*cos(b)*.9,y+r*sin(b)*.9,'#8fc28b',1)
    }
    poly(points,col)
    for(let j=0;j<5;j++){
      let b=a+j*1.12+.3
      line(x,y,x+r*cos(b)*.8,y+r*sin(b)*.8,'#b1de833b',2)
    }
    circle(x-r*.4,y-r*.4,r*.09,'#d4ffbb88')
    circle(x-r*.29,y-r*.54,r*.039,'#e4ffc1')
  }
  const pads=[[62,70,84],[848,511,76],[924,67,65],[67,501,66],[574,552,52],
    [587,5,59],[3,286,46],[280,526,43],[275,-8,49],[960,325,45]]
  for(let j=0;j<s.pads;j++){
    let [u,v,r]=pads[j]
    const a=j*1.6+.39,w=t*.27+j
    u+=4*sin(w);v+=3*cos(w)
    pad(u+cos(a)*r,v+sin(a)*r,r*.48,a+1,false)
    pad(u,v,r,a,j%2===0)
    if(j<4)flower(u+8,v-18,r*.32)
  }
  ripples=ripples.filter(q=>t-q[2]<1.25).slice(-3)
  for(const [u,v,when] of ripples){
    let r=(t-when)*60
    for(let j=0;j<18;j++){
      let a=tau*j/18
      line(u+cos(a)*r,v+sin(a)*r,u+cos(a+.26)*r,v+sin(a+.26)*r,'#c5fff566',1)
    }
  }
  let score=0
  for(let j=0;j<s.lights;j++){
    let [u,v]=seeds[j]
    let a=t*2+j
    u+=cos(a*.6)*7;v+=sin(a*.6)*7
    if(!found[j]&&Math.hypot(u-x,v-y)<30*s.size+9){
      found[j]=true;ripples.push([u,v,t])
    }
    if(found[j]){score++;flower(u,v,13);continue}
    circle(u,v,27+3*cos(a),'#ffd3551e')
    circle(u,v,19+3*cos(a),'#ffbb3b45')
    circle(u,v,10,'#ffb336')
    circle(u-1,v-2,7,'#ffe98c')
    const r=14+2*sin(a)
    poly([u,v-r,u+3,v-3,u+r*.8,v,u+3,v+3,u,v+r,u-3,v+3,u-r*.8,v,u-3,v-3],'#fffcd3')
    circle(u+13,v-11,2+sin(a),'#ffe491')
    circle(u-12,v+14,1.6,'#fffcb2')
  }

  // Silk koi. The body follows a traveling wave, including its paired fins.
  function body(u,v){
    const curve=sin(wave+u*.039)*(Math.max(0,u+8)**1.38)*.042
    return [x+(-u*cos(heading)-(v+curve)*sin(heading))*s.size,
            y+(-u*sin(heading)+(v+curve)*cos(heading))*s.size]
  }
  const dot=(u,v,r,c)=>circle(...body(u,v),r*s.size,c)
  const fin=(points,c)=>poly(points.flatMap(([u,v])=>body(u,v)),c)
  for(let j=0;j<12;j++)circle(body(j*8,0)[0]+5,body(j*8,0)[1]+14,(23-j*1.25)*s.size,'#06293460')
  for(const side of [-1,1]){
    fin([[78,0],[107,side*17],[136,side*22],[117,side*8],[111,0]],'#ffd8ba')
    fin([[74,0],[100,side*9],[118,side*13],[99,0]],'#f87737')
    fin([[12,side*8],[20,side*30],[49,side*41],[41,side*23],[32,side*8]],'#fff4d9')
    fin([[18,side*13],[26,side*28],[41,side*35],[31,side*18]],'#fa7b40')
  }
  for(let j=17;j>=0;j--)dot(j*5,0,6+15*(1-(j/17)**1.4),'#fff0cf')
  dot(1,0,21,'#fff6de');dot(8,-4,13,'#fc632b')
  dot(22,6,11,'#ee5137');dot(37,3,7,'#f58a3d')
  dot(53,-3,11,'#ee5137');dot(63,-5,5,'#a03138');dot(73,3,6,'#ff7a2b')
  fin([[25,1],[48,-4],[68,-1],[60,3],[32,5]],'#ffc987af')
  for(const side of [-1,1]){
    dot(-8,side*15,3.3,'#20303d')
    dot(-9,side*15,1,'#ffffff')
    line(...body(-15,side*7),...body(-27,side*17),'#fff6de',1.5)
  }
  return {commands:d,score,goal:s.lights,won:score>=s.lights,
    hint:score>=s.lights?'The garden is in bloom':'Tap the water or steer with arrow keys to gather the golden lights'}
}`,
}
