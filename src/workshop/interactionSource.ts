// The generated project owns ordinary, editable game source. Only checked
// system keys enter the header. User-facing content stays in typed game data.
export function interactionSource(
  layout: string,
  actions: string,
  style: string,
  spatial: boolean,
  legacy = false,
) {
  return 'const project = ' + JSON.stringify({ layout, actions, style, spatial }) + '\n' + source(legacy)
}
const source = (legacy: boolean) => `// Interact with the current layout using taps, or arrows and Space.
let finished = [], focus = '', tip = '', until = 0, turn = 0, keyboard = false
function shorten(s,n){
  const chars=Array.from(String(s).trim())
  return chars.length>n?chars.slice(0,n-1).join('')+'…':chars.join('')
}
function frame(i) {
  const items=i.data[project.layout]
  const rules=i.data[project.actions]
  const look=i.data[project.style]
  const rule=o=>rules.find(r=>r.id===o.role)
  const goal=o=>['Collect','Visit'].includes(rule(o).action)
  const objectives=items.filter(goal)
  if(i.resume){
    const saved=Array.isArray(i.resume.finished)?i.resume.finished:[]
    finished=objectives.map(o=>o.id).filter(id=>saved.includes(id))
    focus=typeof i.resume.focus==='string'?i.resume.focus:''
    turn=Number.isInteger(i.resume.turn)?i.resume.turn%8:0
  }
  const complete=o=>finished.includes(o.id)
  const ready=o=>!objectives.some(x=>x.role===rule(o).needs&&!complete(x))
  const available=()=>items.filter(o=>rule(o).action!=='Scenery'&&!complete(o))
  const next=()=>objectives.find(o=>!complete(o)&&ready(o))
  const active=available()
  if(!active.some(o=>o.id===focus))focus=next()?.id||active[0]?.id||''
  const press=k=>i.pressed[k]
  const step=Number(press('ArrowRight'))-Number(press('ArrowLeft'))
  if(step||press('Space'))keyboard=true
  if(i.pointer.tap)keyboard=false
  if(step&&active.length)focus=active[(active.findIndex(o=>o.id===focus)+step+active.length)%active.length].id
  if(project.spatial)turn=(turn+Number(press('ArrowUp'))-Number(press('ArrowDown'))+8)%8
  const hit=i.hit?.system===project.layout?i.hit.id:''
  const target=items.find(o=>o.id===(i.pointer.tap?hit:press('Space')?focus:''))
  let tone=0
  if(target&&rule(target).action!=='Scenery'){
    const r=rule(target)
    const report=r.message||target.label
    until=i.t+1.6
    if(complete(target))tip=target.label+' · Done'
    else if(!ready(target)){
      tip='Finish '+r.needs+' first'
      tone=155
    }else if(r.action==='Reset'){
      finished=[]
      tip=report
      tone=220
    }else if(goal(target)){
      finished.push(target.id)
      tip=report+'  +'+r.points
      tone=440+30*(finished.length%8)
    }else{
      tip=report
      tone=330
    }
    focus=next()?.id||available()[0]?.id||''
  }
  const score=objectives.reduce((n,o)=>n+(complete(o)?rule(o).points:0),0)
  const total=objectives.reduce((n,o)=>n+rule(o).points,0)
  const won=total>0&&score===total
  const selected=items.find(o=>o.id===focus)
  const hidden=objectives.filter(o=>complete(o)&&rule(o).action==='Collect').map(o=>o.id)
  const commands=[['gradient',look.sky,look.horizon]]
  let x=selected?.x||0, y=selected?.y||0
  if(project.spatial){
    const b=i.bounds[project.layout]
    const a=(look.angle+turn*45)*Math.PI/180, lift=look.tilt*Math.PI/180
    const sa=Math.sin(a), ca=Math.cos(a), sl=Math.sin(lift), cl=Math.cos(lift)
    // Project every corner to keep the framing steady over the entire path.
    let distance=.25
    for(const u of [-.5,.5])for(const v of [-.5,.5])for(const w of [-.5,.5]){
      const dx=u*b.width,dy=v*b.height,dz=w*b.depth
      const z=dx*sa+dz*ca
      const near=z*cl+dy*sl
      const side=Math.abs(dx*ca-dz*sa)*1.26
      const height=Math.abs(dy*cl-z*sl)*2.28
      distance=Math.max(distance,near+Math.max(side,height))
    }
    const d=Math.max(.25,Math.min(2300,distance*100/look.zoom))
    commands.push(['camera',b.x+d*sa*cl,b.y+d*sl,b.z+d*ca*cl,b.x,b.y,b.z,53],
      ['sun',-4,9,5,.56],['layout',project.layout,hidden])
    if(selected){
      const dx=x-b.x,dy=y-b.y,dz=selected.z-b.z
      const away=dx*sa+dz*ca
      const f=270/Math.tan(53*Math.PI/360)/Math.max(.05,d-away*cl-dy*sl)
      x=480+f*(dx*ca-dz*sa)
      y=270-f*(dy*cl-away*sl)
    }
  }else commands.push(['stage',project.layout,hidden])
  if(!won&&selected&&(look.guide||keyboard)&&x>=0&&x<=960&&y>=0&&y<=540){
    const mark=ready(selected)?'#ffe192':'#ffbaa8'
    for(let j=0;j<4;j++){
      const a=j*Math.PI/2+i.t*.6
      const dx=Math.cos(a),dy=Math.sin(a)
      commands.push(['line',x+dx*14,y+dy*14,x+dx*22,y+dy*22,'#13283d',6],
        ['line',x+dx*14,y+dy*14,x+dx*22,y+dy*22,mark,3])
    }
  }
  const focusLabel=selected?selected.label:''
  const text=won?(look.ending||'Complete'):i.t<until?tip:(look.guide||keyboard)&&selected?
    (ready(selected)?rule(selected).action+' · '+focusLabel:'First finish '+rule(selected).needs):look.prompt
  if(text){
${
  legacy
    ? `    const cy=won?255:(selected&&y>414?47:493)
    const size=Array.from(text).length>26?18:won?28:23
    commands.push(['rect',186,cy-29,588,58,'#112234e8',20],
      ['text',shorten(text,29),480,cy,size,'#fff7dd','center'])`
    : `    const cy=won?242:(selected&&y>398?58:482)
    const size=text.length>68?18:won&&text.length<29?28:22
    const height=text.length>68?82:66
    commands.push(['rect',148,cy-height/2,664,height,'#112234e8',20],
      ['caption',text,480,cy,size,'#fff7dd','center',620,text.length>68?3:2])`
}
  }
  if(won)commands.push(['rect',386,294,188,44,'#112234df',20],['text',score+' / '+total,480,316,21,'#ffffff','center'])
  const hint=won?(look.ending||'Complete'):'Tap an object or use ← → and Space'+(project.spatial?' · ↑ ↓ orbit':'')+(selected?' · '+focusLabel:'')
  return {score,goal:total,won,hint:shorten(hint,112),commands,measurements:{Completed:finished.length,Remaining:objectives.length-finished.length},
    checkpoint:{finished,focus,turn},audio:tone&&look.chimes?[['tone',tone,.13,.24,'sine']]:[]}
}`
