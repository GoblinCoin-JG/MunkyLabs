import type { Build } from '../../src/workshop/systems.ts'

export const crossing: Build = {
  id: 'crossing',
  kind: 'game',
  title: 'Tern Crossing',
  description: 'Find a path from the home pier to the lighthouse.',
  controls: [],
  systems: [
    {
      kind: 'grid',
      key: 'coast',
      title: 'Coast survey',
      tiles: [
        { key: '.', label: 'Beach', color: '#f2d5a0' },
        { key: '#', label: 'Water', color: '#267b96' },
        { key: 'S', label: 'Pier', color: '#264539' },
        { key: 'L', label: 'Lighthouse', color: '#ec6247' },
        { key: 'P', label: 'Pine', color: '#378065' },
      ],
      value: [
        '###############',
        '#S...##########',
        '#....#####P####',
        '#####P#########',
        '###############',
        '##########....#',
        '##########....#',
        '##########...L#',
        '###############',
      ],
    },
  ],
  code: `
let x=1,y=1,pressed=false,moves=0
function frame(i){
  const board=i.data.coast
  let dx=Number(!!i.keys.ArrowRight)-Number(!!i.keys.ArrowLeft),dy=Number(!!i.keys.ArrowDown)-Number(!!i.keys.ArrowUp)
  const moving=!!(dx||dy)
  if(moving&&!pressed&&!(dx&&dy)&&['.','S','L'].includes((board[y+dy]||'')[x+dx])){
    x+=dx;y+=dy;moves++
  }
  pressed=moving
  const won=board[y][x]==='L'
  const commands=[['gradient','#092e46','#195e78'],['text','T E R N   C R O S S I N G',480,41,25,'#fff2d9','center']]
  const directorTargets=[]
  for(let j=0;j<9;j++)for(let k=0;k<15;k++){
    const a=165+k*42,b=78+j*42,c=board[j][k]
    const water=c==='#'
    commands.push(['rect',a,b,41,41,water?'#267b96':'#f2d5a0',6])
    if(water)commands.push(['line',a+10,b+18,a+18,b+18,'#4393aa',2],['line',a+18,b+23,a+28,b+23,'#4393aa',2])
    if(c==='S'||c==='L')commands.push(['circle',a+20,b+20,16,c==='S'?'#264539':'#ec6247'],['text',c==='S'?'A':'B',a+20,b+20,17,'#ffffff','center'])
    if(c==='P')commands.push(['circle',a+20,b+21,15,'#245f4a'],['circle',a+19,b+15,12,'#378065'])
    directorTargets.push({id:'Coast '+k+' '+j,system:'coast',row:j,column:k,x:a,y:b,w:41,h:41})
  }
  commands.push(['circle',185+x*42,98+y*42,12,'#ffffff'],['circle',185+x*42,98+y*42,8,'#0b2338'],
    ['text',won?'Lighthouse reached':'Arrow keys to cross the beach',480,495,20,'#fff2d9','center'])
  return {commands,directorTargets,hint:'Shore '+x+','+y,score:won?1:0,goal:1,won,measurements:{Moves:moves}}
}`,
}
