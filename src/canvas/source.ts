// Fixed source for locally assembled canvas games. All user text, artwork
// and connections live in data, never inside the generated source string.
export const journey = String.raw`
let current='', focus=0, down=false, moves=0
const visited=new Set()
function visit(i) {
  const scenes=i.data.storyScenes, links=i.data.storyChoices
  const find=id=>scenes.find(s=>s.id===id)
  const scene=find(current)||scenes[0]
  current=scene.id
  visited.add(current)
  const rows=links.map((edge,index)=>({edge,index})).filter(row=>row.edge.from===current)
  const choices=rows.slice(0,6).map(({edge,index},n)=>{
    const target=find(edge.to), need=edge.requires&&find(edge.requires)
    const label=edge.label.trim()||(target?target.title:'Missing scene')
    return {label,index,target,edge,need,x:28+edge.x*4.16,y:26+edge.y*4.88,top:223+n*48,
      open:!!target&&(!edge.requires||edge.requires==='None'||visited.has(edge.requires))}
  })
  const won=!choices.length
  return {scenes,scene,choices,won}
}
function step(i,view){
  let {choices}=view
  const k=i.keys, p=i.pointer
  const direction=k.ArrowUp||k.ArrowLeft?-1:k.ArrowDown||k.ArrowRight?1:0
  const pressed=!!(direction||k.Space)
  if(choices.length){
    if(!down&&direction)focus=(focus+direction+choices.length)%choices.length
    let selection
    if(!down&&k.Space)selection=choices[focus]
    if(p.tap){
      const hit=choices.findIndex(c=>(p.x>=474&&p.x<=930&&p.y>=c.top&&p.y<c.top+42)||
        (c.edge.mark&&Math.hypot(p.x-c.x,p.y-c.y)<21))
      if(hit>=0){focus=hit;selection=choices[focus]}
    }
    if(selection&&selection.open){
      current=selection.target.id
      focus=0
      moves++
      view=visit(i)
    }
  }
  down=pressed
  return view
}`

// Keep the exact previous modules recognizable in existing workspaces.
const classicLines = String.raw`
function lines(input,limit,max) {
  const letters=Array.from(input.trim().replace(/\s+/g,' ')),result=[]
  while(letters.length&&result.length<max){
    let end=Math.min(limit,letters.length)
    if(end<letters.length&&result.length<max-1){
      const space=letters.lastIndexOf(' ',end)
      if(space>=limit*.65)end=space+1
    }
    result.push(letters.splice(0,end).join('').trim())
  }
  if(letters.length&&result.length)result[max-1]=Array.from(result[max-1]).slice(0,limit-1).join('')+'…'
  return result
}
`
function makePicture(legacy: boolean) {
  return String.raw`${legacy ? classicLines : '\n'}function paint(i,v){
 const {scene:s,scenes,choices,won}=v
 const ink='#f8fbff', soft='#aec0cf', accent=s.tint
 const commands=[],directorTargets=[]
 const rect=(x,y,w,h,color,r=0)=>commands.push(['rect',x,y,w,h,color,r])
 const text=(t,x,y,z,color,align='left')=>commands.push(['text',t,x,y,z,color,align])
 const circle=(x,y,r,color)=>commands.push(['circle',x,y,r,color])
 const target=(id,x,y,w,h,system,row)=>directorTargets.push({id,x,y,w,h,system,row})
 const idx=scenes.indexOf(s)
 commands.push(['gradient','#152538','#112034'])
 rect(28,26,416,488,'#263d51',18)
 target('Scene '+(idx+1),28,26,416,488,'storyScenes',idx)
 if(s.art!=='none'){
   commands.push(['sprite',s.art,236,270,416,488])
 }else{
   const x=177+(idx*79)%108,y=186+(idx*41)%102
   circle(x,y,126,accent+'11')
   circle(x,y,97,accent+'18')
   circle(x,y,76+Math.sin(i.t*1.6)*2,accent)
   for(let k=0;k<26;k++){
     const px=55+(k*431)%351,py=53+(k*353)%314
     circle(px,py,1+k%3,ink+'82')
   }
   for(let row=0;row<3;row++){
     const points=[31,480]
     for(let j=0;j<=28;j++)points.push(31+410*j/28,314+row*44+32*Math.sin(idx+row+j*.132)+9*Math.cos(j*.32+row))
     points.push(441,480)
     commands.push(['poly',points,['#30546c','#213d54','#142a40'][row]])
   }
   rect(28,473,416,41,'#142a40',13)
   text(String(idx+1).padStart(2,'0')+'  /  '+String(scenes.length).padStart(2,'0'),52,491,14,ink)
 }
 text(won?'ENDING':'SCENE '+String(idx+1).padStart(2,'0'),474,44,13,soft)
${
  legacy
    ? ` lines(s.title||s.id,25,2).forEach((t,n)=>text(t,474,78+n*28,25,ink))
 lines(s.text,45,5).forEach((t,n)=>text(t,474,132+19*n,15,soft))`
    : String.raw` const heading=s.title||s.id
 const body=s.text.trim().replace(/\s+/g,' ')
 const compact=body.length>145
 commands.push(['caption',heading,474,85,heading.length>50?19:25,ink,'left',454,2])
 commands.push(['caption',body,474,body.length<=60?151:166,compact?13:15,soft,'left',454,compact?6:5])`
}
 if(won){
  rect(474,262,456,108,'#233f51',16)
  text('Path complete',498,300,26,ink)
  text(visited.size+' scenes visited · '+moves+(moves===1?' choice':' choices'),498,337,17,soft)
 }
 for(const [n,c] of choices.entries()){
   const selected=n===focus
   const face=selected&&c.open?'#efebdb':c.open?'#294158':'#1a3044'
   const color=selected&&c.open?'#19283b':c.open?ink:soft
   if(selected)rect(472,c.top-2,460,46,ink,12)
   rect(474,c.top,456,42,face,10)
   text(String(n+1),496,c.top+21,15,color,'center')
   const label=!c.target?'Missing destination':c.open?c.label:'Visit '+(c.need?.title||c.edge.requires)+' first'
${legacy ? `   text(lines(label,38,1)[0]||'Continue',524,c.top+21,16,color)` : `   commands.push(['caption',label.trim()||'Continue',524,c.top+21,15,color,'left',388,2])`}
   target('Choice '+(c.index+1),474,c.top,456,42,'storyChoices',c.index)
   if(c.edge.mark){
     circle(c.x,c.y,19,c.open?'#fffafa':'#647588')
     circle(c.x,c.y,16,c.open?'#102338':'#23364a')
     text(String(n+1),c.x,c.y,16,ink,'center')
     target('Marker '+(c.index+1),c.x-19,c.y-19,38,38,'storyChoices',c.index)
   }
 }
 return {commands,directorTargets,won,score:won?1:0,goal:1,hint:won?'Ending '+s.id+' · Restart to try another route':choices.some(c=>c.open)?'Choose a path · Tap or use arrows and Space':'All choices are locked · Restart to try a different path',
 measurements:{'Scenes visited':visited.size,'Choices made':moves,'Open choices':choices.filter(c=>c.open).length}}
}`
}
export const picture = makePicture(false)
export const classicPicture = makePicture(true)
// Workspaces may still have the original plural-only completion line.
export const previousPicture = classicPicture.replace("moves+(moves===1?' choice':' choices')", "moves+' choices'")
export const previousStory = 'function frame(i){ return paint(i,step(i,visit(i))) }'
export const runStory = String.raw`function frame(i){
  if(i.resume){
    const r=i.resume
    const known=id=>i.data.storyScenes.some(s=>s.id===id)
    if(!known(r.current)||!Array.isArray(r.visited)||!r.visited.every(known)||
      !Number.isSafeInteger(r.moves)||r.moves<0||!Number.isInteger(r.focus)||r.focus<0)throw Error('Invalid scene')
    current=r.current
    moves=r.moves
    focus=r.focus
    for (const id of r.visited) visited.add(id)
  }
  const view=step(i,visit(i))
  if(focus>=Math.max(1,view.choices.length))throw Error('Invalid choice')
  return {...paint(i,view),checkpoint:{current,moves,focus,visited:[...visited]}}
}`
