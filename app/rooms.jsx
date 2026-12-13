'use client'
import {useEffect, useRef} from 'react'
import {Monitor, FileText, Image as Picture, ArrowDownToLine} from 'lucide-react'

const rooms=[
  ['desktop','바탕화면','무한 회랑',Monitor],
  ['documents','문서','까마귀 문서고',FileText],
  ['pictures','사진','등꽃 화랑',Picture],
  ['downloads','다운로드','황금 보관함',ArrowDownToLine]
]
export function Rooms({onOpen,onClose,paths={},pointer=.375,inline=false,session=0}){
  const grid=useRef(null)
  useEffect(()=>{
    if(!inline){
      grid.current.querySelectorAll('button').forEach(el=>el.blur())
      const firstKey=e=>{
        if(e.defaultPrevented)return
        if(e.key==='Escape'){
          e.preventDefault()
          onClose()
          return
        }
        if(document.activeElement!==document.body)return
        if(e.key==='ArrowRight'||e.key==='ArrowLeft'){
          e.preventDefault()
          grid.current.children[e.key==='ArrowRight'?0:3].focus()
        }
      }
      document.addEventListener('keydown',firstKey)
      return ()=>document.removeEventListener('keydown',firstKey)
    }
    const menu=grid.current.closest('.cabinet')
    const stage=menu.closest('.scene')
    const sample=stage.querySelector('.sample')
    function align(){
      const box=stage.getBoundingClientRect()
      const icon=sample.querySelector('.special')?.getBoundingClientRect()
      if(!icon||!menu.clientWidth)return
      const x=icon.x+icon.width/2-box.x
      const width=menu.clientWidth
      const left=Math.min(box.width-width-6,Math.max(6,x-width*(x<box.width*.5?.375:.625)))
      menu.style.setProperty('--shift',(left-(box.width-width)/2)+'px')
      menu.style.setProperty('--pin',(x-left)+'px')
    }
    const observer=new ResizeObserver(align)
    const slots=new MutationObserver(align)
    slots.observe(sample,{subtree:true,attributes:true,attributeFilter:['class']})
    observer.observe(menu)
    observer.observe(sample)
    align()
    return ()=>{observer.disconnect();slots.disconnect()}
  },[session,inline,onClose])
  function keys(e){
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();onClose();return}
    const items=Array.from(grid.current.querySelectorAll('button'))
    const i=items.indexOf(e.target)
    const next={ArrowLeft:i<1?3:i-1,ArrowRight:(i+1)%4,Home:0,End:3}[e.key]
    if(next!=null){
      e.preventDefault()
      items[next].focus()
    }
  }
  return <section className={'cabinet'+(inline?' inlineCabinet':'')} style={{'--pin':(pointer*100)+'%'}} onKeyDown={keys} aria-label="빠른 폴더">
    <div className="case" key={session}>
      <div className="lintel" aria-hidden><i/><b/><i/></div>
      <div className="quickGrid" ref={grid}>
        {rooms.map(([key,label,room,Symbol],i)=>
          <button className={'portal door-'+key} data-room={key} aria-label={label} key={key} title={room+' · '+label+' 열기'+(paths[key]?'\n'+paths[key]:'')}
            onClick={()=>onOpen(key)}>
            <span className="opening" aria-hidden>
              <span className="depth"/>
              <span className="ink"/>
              <span className="rays"/>
              <span className="screen"><span className="lattice"/><span className="crossbar"/><span className="pull"/></span>
              <span className="sill"/>
            </span>
            <span className="plaque"><Symbol aria-hidden strokeWidth={1.8}/>{label}</span>
          </button>
        )}
      </div>
      <div className="foundation" aria-hidden/>
      <button className="finial" aria-label="폴더 패널 닫기" title="닫기 (Esc)" onClick={onClose}>
        <svg viewBox="0 0 36 26" aria-hidden>
          <path d="M1 2H35V7L30 8L18 25L6 8L1 7Z" fill="#b46925" stroke="#210c04" strokeWidth="1.5"/>
          <path d="M4 4H32L18 22Z" fill="#62260b" stroke="#ffc562"/>
          <path d="m12 8 6 7 6-7" fill="none" stroke="#ffdc88" strokeWidth="2"/>
        </svg>
      </button>
    </div>
  </section>
}
