import {useEffect,useRef,useState} from 'react'
import {Pause,Play,Volume2,VolumeX} from 'lucide-react'
import {sound,previewEffect} from './sound'

function AudioCard({type,title,label,enabled,volume,onToggle,onVolume,popover=false,error}){
  const [draft,setDraft]=useState(null)
  const timer=useRef(null)
  useEffect(()=>()=>clearTimeout(timer.current),[])
  const value=draft??volume
  const music=type==='music'
  const Action=music?(enabled?Pause:Play):(enabled?Volume2:VolumeX)
  const actionLabel=music?(enabled?'배경음악 일시정지':'배경음악 재생'):'비파 효과음'
  function changeVolume(next){
    if(!music)previewEffect(next)
    setDraft(next)
    clearTimeout(timer.current)
    timer.current=setTimeout(async()=>{
      await onVolume(next)
      setDraft(current=>current===next?null:current)
    },90)
  }
  return <section className={'audioCard'+(popover?' audioPopoverCard':'')} aria-label={label}>
    <div className={'audioCover '+type} aria-hidden>{!music&&<Volume2 size={22}/>}</div>
    <div className="audioTitle"><span>{label}</span><strong>{title}</strong></div>
    <button className="audioAction" type="button" role={music?undefined:'switch'}
      aria-checked={music?undefined:enabled} aria-label={actionLabel} title={actionLabel}
      onClick={()=>onToggle(!enabled)}><Action size={18} aria-hidden/></button>
    <label className="range audioRange">
      <span>{music?'음악 볼륨':'효과음 볼륨'}</span>
      <input type="range" min="0" max="100" value={value} aria-valuetext={value+'%'}
        onChange={e=>changeVolume(Number(e.target.value))} style={{'--pct':value+'%'}}/>
      <output>{value}%</output>
    </label>
    {error&&<small className="audioError" role="status">{error}</small>}
  </section>
}

export function MusicControls({state,call,popover=false}){
  return <AudioCard type="music" label="배경음악" title="무한성" enabled={state.musicPlaying}
    volume={state.appearance.musicVolume??5} onToggle={value=>call('musicPlayback',value)}
    onVolume={value=>call('appearance','musicVolume',value)} error={state.musicError} popover={popover}/>
}

export function EffectControls({state,call,popover=false}){
  const {sound:enabled,effectVolume=40}=state.appearance
  return <AudioCard type="effect" label="효과음" title="비파" enabled={enabled}
    popover={popover} volume={effectVolume} onToggle={value=>{
      if(value)sound(effectVolume)
      return call('appearance','sound',value)
    }} onVolume={value=>call('appearance','effectVolume',value)}/>
}

export function AudioControls(props){
  return <><MusicControls {...props}/><EffectControls {...props}/></>
}
