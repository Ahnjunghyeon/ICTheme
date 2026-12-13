'use client'
import {useState} from 'react'
import {ArrowDownToLine,Settings,Plus,AlertTriangle,AppWindow,Music2} from 'lucide-react'
import {clickEffect} from './sound'

const key='application/x-castle-index'
const labelOf=(slot,i)=>slot ? slot.label+(slot.missing?' · 경로 다시 지정':'') : (i+1)+'번 칸 · 앱 등록'
function Lamp(){return <span aria-hidden className="lamp"/>}
function Corner({right}){return <svg className={'corner'+(right?' mirror':'')} viewBox="0 0 25 25" aria-hidden>
  <path d="M1 1H8V17H24V24H1ZM1 9H16V24M8 17V24" fill="none" stroke="currentColor" strokeWidth="2.1"/>
</svg>}
function Icon({slot}){
  if(!slot)return <Plus className="empty" strokeWidth={1.1}/>
  if(slot.missing)return <AlertTriangle className="lost"/>
  if(slot.kind==='settings')return <Settings className="gear" strokeWidth={2.25}/>
  if(slot.kind==='folders')return <img className="quickDoor" src="/quick-door.svg" alt="" draggable={false}/>
  if(slot.kind==='dir')return <span className="paper"><i/><span>{slot.label==='다운로드'?<ArrowDownToLine strokeWidth={2}/>:<b/>}</span></span>
  if(slot.icon)return <img src={slot.icon} alt="" draggable={false}/>
  return <AppWindow className="gear"/>
}
function shine(e){
  const el=e.currentTarget
  const r=el.getBoundingClientRect()
  el.style.setProperty('--mx',Math.round(100*(e.clientX-r.left)/r.width)+'%')
  el.style.setProperty('--my',Math.round(100*(e.clientY-r.top)/r.height)+'%')
}
export function Dock({state,call,preview=false,localPanel=false,togglePanel}){
  const [hover,setHover]=useState(null)
  const [target,setTarget]=useState(-1)
  const [source,setSource]=useState(-1)
  const {scale,transparency}=state.appearance
  const mode=state.profile==='auto'?state.detected:state.profile
  const opened=preview?localPanel:state.panel
  function reset(){setSource(-1);setTarget(-1);setHover(null)}
  const enter=(e,i)=>{
    e.preventDefault()
    e.dataTransfer.dropEffect=e.dataTransfer.types.includes(key)?'move':'copy'
    setTarget(i)
  }
  function drop(e,i){
    e.preventDefault()
    const from=e.dataTransfer.getData(key)
    if(/^[0-7]$/.test(from))call('move',Number(from),i)
    else if(e.dataTransfer.files.length)call('drop',i,e.dataTransfer.files[0],e.dataTransfer.files.length)
    reset()
  }
  function click(s,i){
    if(s&&!s.missing)clickEffect(state.appearance)
    if(s?.kind==='folders'){
      if(preview){togglePanel();return}
    }
    if(preview&&opened)togglePanel()
    call('slot',i)
  }
  return <div className={'dockBox win'+mode+(preview?' sample':'')} style={{'--demo':(mode==='11'?72:69)*scale/100+'%'}} onMouseLeave={()=>setHover(null)}>
    {preview && !opened && hover!==null&&<div className="hoverLabel" style={{left:(9.15+hover*11.67)+'%'}}>{labelOf(state.slots[hover],hover)}</div>}
    <div className="rail" style={{opacity:1-transparency/100}} role="group" aria-label="창호 런처">
      <Lamp/>
      {state.slots.map((s,i)=><button className={'cell '+(s?'occupied':'vacant')+(i===target?' target':'')+(i===source?' source':'')+(s?.kind==='folders'?' special'+(opened?' lit':''):'')}
        data-slot={i} key={i} aria-label={labelOf(s,i)} aria-expanded={s?.kind==='folders'?opened:undefined}
        title={preview?undefined:labelOf(s,i)} onMouseMove={shine}
        draggable={!!s} onDragStart={e=>{if(!s){e.preventDefault();return}e.dataTransfer.setData(key,String(i));e.dataTransfer.effectAllowed='move';setSource(i)}}
        onDragOver={e=>enter(e,i)} onDragLeave={()=>setTarget(-1)} onDrop={e=>drop(e,i)} onDragEnd={reset}
        onClick={()=>click(s,i)} onMouseEnter={()=>setHover(i)}
        onContextMenu={e=>{e.preventDefault();call('menu',i)}}>
          <span className="glyph"><Icon slot={s}/></span>
          <span className="film"/><Corner/><Corner right/><i className="pin"/>
      </button>)}
      {preview||!call?<Lamp/>:<button type="button" className="musicCap" aria-label="배경음악과 효과음 패널"
        aria-expanded={!!state.musicOpen} data-playing={!!state.musicPlaying} title="배경음악과 비파음 조절"
        onClick={()=>{clickEffect(state.appearance);call('musicPanel')}}>
          <span className="musicCapDial" aria-hidden><Music2 strokeWidth={1.65}/></span>
          <span className="musicCapText" aria-hidden>소리</span>
          <span className="musicCapLamp" aria-hidden/>
        </button>}
    </div>
  </div>
}
