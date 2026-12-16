import type { Cartridge } from './guide'

// A modular project that uses the same guest API as creator-written games.
export const wildlifeCartridge: Cartridge = {
  id: 'pinewater',
  title: 'Pinewater Field Notes',
  description:
    'Follow a lakeside trail and photograph three woodland animals. Walk with W/S, look with A/D and press Space to take a photo. You can also tap an animal to photograph it and hold the path to walk.',
  controls: [
    { key: 'pace', label: 'Walking speed', min: 2, max: 9, step: 0.5, value: 4 },
    { key: 'lens', label: 'Field of view', min: 40, max: 70, step: 1, value: 50 },
    { key: 'haze', label: 'View distance', min: 35, max: 85, step: 1, value: 60 },
  ],
  modules: [
    {
      name: 'shore.js',
      code: `const { sin, cos, abs, min, max, PI } = Math
const clamp=(v,lo,hi)=>max(lo,min(hi,v))
const land=[]
function meadow(){
  const add=(...cmd)=>land.push(cmd)
  let seed=218
  function random(){seed=seed*16807%2147483647;return seed/2147483647}
  add('box',9,-.62,-18,24,1.24,68,'#b6cf67','meadow')
  add('box',-15,-.52,-18,28,.55,68,'#3ebec1','lake')
  for(let j=0;j<7;j++){
    const x=j*11-34, h=8+random()*11, r=11+random()*6
    add('cone',x,0,-45,r*1.35,h*2,'#7392a3','ridge-'+j)
    add('cone',x,h*.81,-45,r*.267,h*.39,'#fff6e8','snow-'+j)
  }
  for(let j=0;j<12;j++){
    add('cone',-20+j*3,0,-26-random(),2.8,7+random()*6,'#327771')
  }
  function pine(x,z,h){
    add('cylinder',x,h*.2,z,h*.036,h*.4,'#70442e')
    add('cone',x,h*.48,z,h*.25,h*.56,'#17625b')
    add('cone',x,h*.65,z,h*.21,h*.50,'#24826a')
    add('cone',x,h*.81,z,h*.155,h*.44,'#49a270')
  }
  for(let j=0;j<13;j++) pine(4+random()*5,5-j*2.65,2.5+random()*4.5)
  for(let j=0;j<6;j++){
    const z=2-j*4.5
    add('ellipsoid',-15,-.6,z,4.2,1.3,5,'#608b54')
    pine(-13-random()*4,z,5+random()*6)
  }
  for(let j=0;j<5;j++){
    const x=3.4+random(),z=1-j*5.15
    add('cylinder',x,1.58,z,.107,3.2,'#805534')
    add('ellipsoid',x,3.79,z,1.18,1.65,1.26,j%2?'#ff9254':'#e77b47')
    add('ellipsoid',x-.44,3.08,z+.21,.91,1.04,.9,'#ffbd56')
    add('ellipsoid',x+.79,2.82,z-.46,.76,1.17,.91,'#f39f45')
  }
  for(let j=0;j<13;j++){
    const z=3-j*2.4
    add('ellipsoid',-2.9,-.11,z,.42+random()*.4,.35,1.55,'#a6c963')
    add('ellipsoid',-.15+sin(j*1.4)*.33,-.022,z,1.36,.031,2.6,'#f9d892')
    add('ellipsoid',-3.15,-.1,z,.46,.26+random()*.48,.46,'#849592')
    add('ellipsoid',2.8+random(),.03,z,1.35,.72,1.37,j%3?'#73a53b':'#9cbd3c')
    add('ellipsoid',.78*cos(j*2.1),.008,z+.75,.14,.012,.09,'#ecbe77')
    add('ellipsoid',.78*cos(j*2.1)+.18,.01,z+.59,.07,.013,.055,'#ecbe77')
  }
  for(let j=0;j<20;j++){
    const x=(j%2?-1:1)*(1.45+random()*.86),z=3.72-j*1.35
    add('ellipsoid',x,.06,z,.11,.29,.072,'#548533',.3,.3,.46)
    add('ellipsoid',x+.13,.06,z,.09,.25,.08,'#67a042',-.4,-.42,-.54)
    add('sphere',x+.01,.35,z,.093,j%3?'#fffce0':'#f97557')
    add('sphere',x+.12,.29,z-.13,.064,'#ffd352')
  }
}
meadow()
function shoreline(d,t){
  d.push(...land)
  for(let j=0;j<14;j++){
    d.push(['box',-5-(j*3)%7+sin(t+j)*.43,-.235,-j*1.9,1+.5*cos(t+j),.008,.052,'#d7f9e2'])
  }
}`,
    },
    {
      name: 'animals.js',
      code: `const animals=[
  {name:'Red fox', x:-.35,y:.84,z:0, radius:1.05},
  {name:'Fallow deer', x:1.03,y:1.17,z:-10, radius:1.29},
  {name:'Tawny owl', x:-1.15,y:1.52,z:-20, radius:.79}
]
function animal(d,index,t,escape){
  const {x:home,z}=animals[index], sway=sin(t*2+index)*.023
  const x=home+(index===0?-1:1)*escape
  const prefix=['fox-','deer-','owl-'][index]
  const add=(shape,id,a,b,c,...args)=>d.push([shape,x+a,b,z+c,...args,prefix+id])
  const oval=(...args)=>add('ellipsoid',...args)
  const cone=(...args)=>add('cone',...args)
  const stem=(...args)=>add('cylinder',...args)
  const ivory='#fff0cc', dark='#322031', fox='#ff7127', chestnut='#ae5a32'
  const blink=(t+1+.7*index)%3.9<.13?.21:1
  oval('shadow',.17,.012,0,1.01,.019,.41,'#957948')
  if(index===0){
    const bob=.09*sin(t*3)
    oval('brush',.86,.62+bob,-.23,.64,.235,.21,fox,0,0,.56)
    oval('tail-tip',1.29,.91+bob,-.24,.25,.17,.17,ivory,0,0,.63)
    for(const s of [-1,1]) for(const j of [0,1]){
      stem('paw'+s+j,-.19+j*.62,.235,s*.155,.074,.43,'#4f2926')
      oval('leg'+s+j,-.19+j*.62,.419,s*.155,.116,.261,.104,fox)
    }
    oval('body',.16,.64,0,.605,.33,.28,fox)
    oval('chest',-.24,.68,.172,.245,.305,.19,ivory)
    const h=1.11+sway
    for(const s of [-1,1]){
      cone('ear'+s,-.27+s*.283,h+.312,.09,.172,.442,'#5c281e',0,0,-s*.31)
      cone('inner-ear'+s,-.27+s*.281,h+.303,.165,.11,.351,'#ffa65d',0,0,-s*.31)
    }
    oval('head',-.27,h,.163,.456,.364,.337,fox)
    for(const s of [-1,1]){
      oval('cheek'+s,-.27+s*.203,h-.123,.355,.241,.124,.119,ivory,0,0,s*.20)
      oval('eye'+s,-.27+s*.171,h+.025,.48,.041,.054*blink,.027,dark)
      if(blink===1) oval('eye-glint'+s,-.28+s*.171,h+.044,.504,.011,.012,.01,'#fff')
    }
    oval('muzzle',-.27,h-.12,.463,.145,.106,.109,ivory)
    oval('nose',-.27,h-.082,.565,.067,.045,.045,dark)
  }else if(index===1){
    for(const s of [-1,1]) for(const j of [-1,1]){
      stem('leg'+s+j,s*.46,.51,j*.194,.063,.97,chestnut)
      stem('hoof'+s+j,s*.46,.103,j*.194,.071,.192,dark)
    }
    oval('body',0,1.033,0,.826,.426,.36,chestnut)
    oval('neck',-.56,1.44,.086,.24,.62,.214,chestnut,0,0,.272)
    for(let j=0;j<5;j++) oval('spot'+j,.10+j*.11,1.162+.073*sin(j*5),.333-j*.028,.04,.034,.026,ivory)
    const h=1.914+sway
    for(const s of [-1,1]){
      stem('antler'+s,-.68+s*.217,h+.393,.136,.038,.56,'#764229',0,0,-s*.35)
      stem('tine'+s,-.68+s*.339,h+.487,.136,.029,.255,'#764229',0,0,-s*1.1)
      oval('ear'+s,-.68+s*.298,h+.124,.202,.217,.083,.077,chestnut,0,0,s*.525)
    }
    oval('head',-.68,h,.176,.27,.302,.24,chestnut)
    oval('muzzle',-.68,h-.16,.328,.166,.176,.181,ivory)
    oval('nose',-.68,h-.099,.479,.094,.071,.069,dark)
    for(const s of [-1,1]) oval('eye'+s,-.68+s*.139,h+.022,.38,.033,.044*blink,.038,dark)
  }else{
    stem('stump',0,.464,0,.373,.924,'#754736')
    stem('tree-rings',0,.937,0,.381,.045,'#ffcf7c')
    oval('body',0,1.334,0,.351,.417,.242,'#87432e')
    oval('bib',0,1.294,.172,.277,.314,.155,ivory)
    oval('head',0,1.756+sway,0,.436,.324,.306,'#a4562a')
    for(const s of [-1,1]){
      oval('foot'+s,s*.122,1,.138,.092,.052,.113,'#fbad36')
      oval('wing'+s,s*.305,1.341,0,.131,.301,.19,'#703824',0,0,s*.21)
      oval('mask'+s,s*.157,1.764+sway,.206,.21,.221,.128,ivory)
      oval('iris'+s,s*.153,1.76+sway,.325,.124,.13*blink,.046,'#ffba34')
      oval('eye'+s,s*.153,1.76+sway,.351,.088,.095*blink,.038,dark)
      if(blink===1) oval('spark'+s,s*.153-.024,1.791+sway,.381,.023,.024,.016,'#fff')
    }
    cone('beak',0,1.627+sway,.329,.074,.146,'#ff953a',0,0,PI)
  }
}`,
    },
  ],
  code: `let z=5,yaw=0,step=0,score=0,space=false,shutter=-2
function frame(i) {
  const {keys:k,pointer:p,dt,t,settings:s}=i
  const target=animals[score]
  const turn=Number(k.ArrowRight)-Number(k.ArrowLeft)
  const walk=Number(k.ArrowUp)-Number(k.ArrowDown)+(p.down&&!p.tap?1:0)
  if(turn) yaw=clamp(yaw+turn*dt,-.78,.78)
  else if(walk) yaw*=max(0,1-dt*6)
  const last=z
  z=clamp(z-dt*walk*s.pace,target.z+4.3,7)
  step+=abs(z-last)
  const y=1.29+.036*sin(step*3.24), tilt=.093
  const f=270/Math.tan(PI*s.lens/360)
  const d=[['gradient','#78cbea','#ffefc3'],['camera',0,y,z,sin(yaw),y-tilt,z-cos(yaw),s.lens],
    ['sun',-.53,1,.64,.65],['fog','#ffe7c7',8,s.haze]]
  const sunX=286-yaw*f
  d.push(['circle',sunX,80,94,'#fff8a843'],['circle',sunX,80,63,'#fff3aa77'],['circle',sunX,80,39,'#fff9d9'])
  shoreline(d,t)
  for(let j=0;j<animals.length;j++) {
    const gap=z-animals[j].z
    if(gap>0) animal(d,j,t,j<score?clamp(4.2-gap,0,2.6):0)
  }
  const dx=target.x, dz=z-target.z, dy=target.y-y
  const depth=dz*cos(yaw)+dx*sin(yaw)
  const horizontal=dx*cos(yaw)-dz*sin(yaw)
  const distance=(depth-dy*tilt)/Math.sqrt(1+tilt*tilt)
  const u=480+f*horizontal/distance,v=270-f*(dy+tilt*depth)/distance
  const r=f*target.radius/distance
  const near=dz<6.3, visible=abs(u-480)<375
  const ready=near && visible
  const button=abs(p.x-480)<146&&abs(p.y-478)<26
  const snap=(k.Space&&!space)||(p.tap&&(button||Math.hypot(p.x-u,p.y-v)<r*1.4))
  space=k.Space
  if(snap&&ready){score++;shutter=t}
  const won=score===3
  if(!won && t-shutter>.72){
    if(visible){
      const tint=ready?'#fffecc':'#ffffffbd'
      for(const sx of [-1,1]) for(const sy of [-1,1]){
        const x=u+sx*r,y=v+sy*r
        d.push(['line',x,y,x-sx*min(20,r*.44),y,tint,3],['line',x,y,x,y-sy*min(20,r*.44),tint,3])
      }
    }
  }
  if(!won&&t-shutter<.16)d.push(['rect',0,0,960,540,'#ffffffaa'])
  const prompt=won?'Field guide complete':t-shutter<.72?'Photo saved':!visible?(u<480?'Look left':'Look right'):ready?target.name+'    /    Take photo':'Walk closer    /    '+Math.ceil(dz-6)+' m'
  d.push(['rect',334,452,292,52,'#142e31df',26],['text',prompt,480,478,20,'#fffce7','center'])
  return {commands:d,score,goal:3,won,hint:won?'All three sightings recorded':'W/S to walk, A/D to look around. Tap the animal or press Space to photograph.'}
}`,
}
