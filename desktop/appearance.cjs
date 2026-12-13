// Logical (DIP) coordinates throughout. Keep the physical slide-out attached
// to the special slot, even after the user reorders the dock or changes DPI.
const defaults=Object.freeze({scale:100,transparency:0,sound:false,musicVolume:5,effectVolume:40})
const clamp=(x,min,max)=>Math.min(max,Math.max(min,x))
function valid(k,v){
  if(k==='scale')return Number.isInteger(v)&&v>=70&&v<=130
  if(k==='transparency')return Number.isInteger(v)&&v>=0&&v<=60
  if(k==='musicVolume'||k==='effectVolume')return Number.isInteger(v)&&v>=0&&v<=100
  return k==='sound'&&typeof v==='boolean'
}
function normalize(src){
  const result={...defaults}
  for(const k of Object.keys(defaults)) if(valid(k,src?.[k]))result[k]=src[k]
  return result
}
function patch(previous,key,value){
  if(key==='reset')return {...previous,scale:defaults.scale,transparency:defaults.transparency}
  if(!valid(key,value))throw new Error('런처 설정 범위를 확인해 주세요.')
  return {...previous,[key]:value}
}
function layout(box,mode,scale=100,folder=1){
  const area=(n,limit)=>Math.max(1,Math.min(Math.round(n),limit))
  const width=area((mode==='11'?840:808)*clamp(scale,70,130)/100,box.width-16)
  const height=Math.round(width*.119)
  const gap=mode==='11'?14:8
  const dock={width,height,x:box.x+Math.round((box.width-width)/2),y:box.y+box.height-gap-height}
  const anchor=dock.x+Math.round(width*(.089+.108*clamp(folder,0,7)))
  const w=area(clamp(width*.715,446,710),box.width-16)
  const h=area(w*.286+14,dock.y-box.y-12)
  const x=clamp(Math.round(anchor-w*(folder<=3?.375:.625)),box.x+8,box.x+box.width-w-8)
  const panel={x,y:dock.y-h-5,width:w,height:h}
  const musicWidth=area(352,box.width-16)
  const musicHeight=area(224,dock.y-box.y-12)
  const musicAnchor=dock.x+width-Math.max(16,Math.round(width*.056))
  const musicX=clamp(musicAnchor-musicWidth+40,box.x+8,box.x+box.width-musicWidth-8)
  const musicPanel={x:musicX,y:dock.y-musicHeight-6,width:musicWidth,height:musicHeight}
  const sw=area(924,box.width-12)
  // Reserve space for the largest dock so resizing never covers the Apply button.
  const reserve=area(840*1.3,box.width-16)*.119+34
  const sh=area(clamp(box.height-reserve,420,710),box.height-12)
  const settings={width:sw,height:sh,x:box.x+Math.round((box.width-sw)/2),
    y:box.y+Math.max(4,Math.round((box.height-sh-reserve+14)/2))}
  return {settings,dock,panel,musicPanel,musicPointer:musicAnchor-musicX,pointer:anchor-x}
}
function panelShape({panel,pointer}){
  const top=panel.height-14
  const shape=[{x:0,y:0,width:panel.width,height:top}]
  for(let i=0;i<14;i++){
    const half=16-i
    shape.push({x:pointer-half,y:top+i,width:half*2,height:1})
  }
  return shape
}
module.exports={defaults,normalize,patch,layout,panelShape}
