'use client'
import {useEffect,useState,useCallback} from 'react'
import dynamic from 'next/dynamic'
import {Dock} from './dock'
import {AudioControls} from './audio-controls'
import {prepareSound} from './sound'

const SettingsView=dynamic(()=>import('./settings-view'))
const RoomPanel=dynamic(()=>import('./room-panel').then(module=>module.RoomPanel))

export default function Page(){
  const [view,setView]=useState(null)
  const [state,setState]=useState(null)
  const [error,setError]=useState(null)
  const call=useCallback(async (name,...values)=>{
    try{
      if(name!=='backgroundSettings')setError(null)
      const reply=await window.castle[name](...values)
      if(reply?.error){setError({text:reply.error,openBackgroundSettings:reply.openBackgroundSettings});return}
      return reply?.data??true
    }catch(e){setError({text:e.message})}
  },[])
  useEffect(()=>{
    const name=new URLSearchParams(location.search).get('view')||'settings'
    setView(name)
    if(!window.castle)return
    let live=true, notified=false
    const cleanup=window.castle.listen(data=>{notified=true;setState(data)})
    call('read').then(s=>{if(live && s && !notified)setState(s)})
    const guard=e=>e.preventDefault()
    window.addEventListener('dragover',guard)
    window.addEventListener('drop',guard)
    return ()=>{live=false;cleanup();window.removeEventListener('dragover',guard);window.removeEventListener('drop',guard)}
  },[call])
  useEffect(()=>{
    if(!state?.canUndo)return
    const undo=e=>{
      if(e.ctrlKey&&!e.shiftKey&&!e.altKey&&!e.repeat&&e.code==='KeyZ'){
        e.preventDefault()
        call('undo')
      }
    }
    window.addEventListener('keydown',undo)
    return ()=>window.removeEventListener('keydown',undo)
  },[call,state?.canUndo])
  const closePanel=useCallback(()=>call('hide'),[call])
  const loaded=!!state
  const soundEnabled=state?.appearance.sound
  useEffect(()=>{
    if(soundEnabled)prepareSound()
  },[soundEnabled])
  useEffect(()=>{if(loaded)call('ready')},[loaded,call])
  if(!view)return null
  if(!state)return <p className="boot">{error?.text||(!window.castle?'무한성 앱에서 설정을 열어 주세요.':'')}</p>
  if(view==='dock')return <Dock state={state} call={call}/>
  if(view==='musicPanel')return <div className="musicPopup" style={{'--music-pin':(state.musicPointer*100)+'%'}}>
    <AudioControls state={state} call={call} popover/>
  </div>
  if(view==='panel')return <RoomPanel state={state} call={call} close={closePanel}/>
  return <SettingsView state={state} call={call} error={error}/>
}
