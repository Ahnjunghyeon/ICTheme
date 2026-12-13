import {useEffect,useState,useCallback,useRef} from 'react'
import {X,Undo2,Minus,Monitor,RotateCcw,AlertTriangle,Check,LoaderCircle,MousePointer2,Volume2,VolumeX} from 'lucide-react'
import {RoomPanel} from './room-panel'
import {sound} from './sound'
import {Dock} from './dock'

function Toggle({label,checked,disabled,onChange}){
  return <button type="button" role="switch" aria-label={label} aria-checked={!!checked} disabled={disabled}
    onClick={()=>onChange(!checked)}><i/>{checked?'켜짐':'꺼짐'}</button>
}

function Range({label,field,min,max,settings,adjust}){
  const v=settings[field]
  return <label className="range">
    <span>{label}</span>
    <input type="range" aria-label={label} min={min} max={max} value={v} aria-valuetext={v+'%'}
      onChange={e=>adjust(field,Number(e.target.value))}
      style={{'--pct':100*(v-min)/(max-min)+'%'}}/>
    <output>{v}%</output>
  </label>
}
export default function SettingsView({state,call,error}){
  const [panel,setPanel]=useState(false)
  const [draft,setDraft]=useState({})
  const timers=useRef({})
  const active={...state.appearance,...draft}
  const mode=state.profile==='auto'?state.detected:state.profile
  const close=useCallback(()=>setPanel(false),[])
  function adjust(field,value){
    // Preview locally at pointer speed, debounce writes to the settings file.
    setDraft(d=>({...d,[field]:value}))
    clearTimeout(timers.current[field])
    timers.current[field]=setTimeout(async()=>{
      await call('appearance',field,value)
      setDraft(d=>{
        if(d[field]!==value)return d
        const next={...d}
        delete next[field]
        return next
      })
    },110)
  }
  function reset(){
    Object.values(timers.current).forEach(clearTimeout)
    setDraft({})
    call('appearance','reset')
  }
  useEffect(()=>{
    const escape=e=>{
      if(e.key==='Escape'&&!e.defaultPrevented){
        if(panel)close()
        else call('hide')
      }
    }
    function outside(e){
      if(!e.target.closest('.inlineCabinet,.cell.special'))close()
    }
    window.addEventListener('keydown',escape)
    window.addEventListener('pointerdown',outside)
    return ()=>{window.removeEventListener('keydown',escape);window.removeEventListener('pointerdown',outside)}
  },[panel,call,close])
  return <main className="settings">
    <header className="titlebar"><img alt="" src="/mon.png"/>바탕화면 설정
      <span/><button aria-label="최소화" onClick={()=>call('minimize')}><Minus size={16}/></button><button aria-label="설정창 닫기" onClick={()=>call('hide')}><X size={17}/></button>
    </header>
    <section className={'scene'+(panel?' exploring':'')}>
      {!panel&&<div className="sceneTitle">
        <h1>무한성<span className="seal">無限城</span></h1>
        <div className="subtitle"><i/>창호 런처<i/></div>
      </div>}
      {state.canUndo&&!panel&&<button type="button" className="undo" title="Ctrl+Z" onClick={()=>call('undo')}><Undo2 size={15}/>슬롯 편집 취소</button>}
      {panel&&<RoomPanel call={call} state={state} inline close={close}/>}
      <Dock state={{...state,appearance:active}} call={call} preview localPanel={panel} togglePanel={()=>setPanel(v=>!v)}/>
      <div className="tip"><MousePointer2 size={14}/>{panel?'문을 누르면 해당 폴더가 열립니다':<>비파를 눌러 빠른 폴더 열기<span/>끌어서 앱 등록·이동<span/>우클릭으로 편집</>}</div>
    </section>
    <section className="controls">
      <div className="selector">
        <div className="os">
          <h3>Windows 버전</h3>
          <div className="picker" role="group" aria-label="Windows 버전">
            {['auto','10','11'].map(p=><button key={p} aria-pressed={state.profile===p} onClick={()=>call('profile',p)}>
              {p==='auto'?'자동 감지':'Windows '+p}
            </button>)}
          </div>
        </div>
        <span className="divider"/>
        <div className="switches">
          <h3>런처 표시</h3>
          <Toggle label="런처 표시" checked={state.visible} disabled={state.changing} onChange={()=>call('toggle')}/>
        </div>
      </div>
      <div className="fine">
        <Range label="크기" field="scale" min={70} max={130} settings={active} adjust={adjust}/>
        <Range label="투명도" field="transparency" min={0} max={60} settings={active} adjust={adjust}/>
        <button className="reset" aria-label="크기와 투명도 초기화" title="크기와 투명도 초기화" onClick={reset}><RotateCcw size={15}/></button>
        <button className="option melody" aria-pressed={active.sound} onClick={()=>{
          if(!active.sound)sound('strings')
          call('appearance','sound',!active.sound)
        }} title="런처의 앱·폴더·설정과 빠른 폴더를 열 때 소리 재생">{active.sound?<Volume2 size={16}/>:<VolumeX size={16}/>}비파음</button>
      </div>
      {state.windows&&<div className="switches loginStartup">
        <span >Windows 로그인 시 자동 실행</span>
        <Toggle label="Windows 로그인 시 자동 실행" checked={state.loginStartup} onChange={value=>call('loginStartup',value)}/>
      </div>}
      <div className="actions">
        <div className="actionStatus">
          <div role="status" className={'message'+(error?' error':'')}>
            {error?<><AlertTriangle size={18}/>{error.text}</>:state.changing?<><LoaderCircle size={18} className="spin"/>배경을 변경하는 중입니다</>:<>
              <Monitor size={17}/>{!state.windows?'Windows에서 배경 적용 가능':state.dockAttachError?<span title={state.dockAttachError}>바탕화면에 런처를 연결하지 못했습니다. 다시 연결하는 중입니다.</span>:('주 모니터 · Windows '+mode+(state.profile==='auto'?' 자동':' 배치')+(state.restorable?' · 백업 저장됨':''))}
            </>}
          </div>
          {error?.openBackgroundSettings&&<button type="button" className="backgroundSettings" onClick={()=>call('backgroundSettings')}>Windows 배경 설정 열기</button>}
        </div>
        <button className="restore" disabled={!state.restorable||state.changing} onClick={()=>call('restore')}><RotateCcw size={16}/>이전 배경 복구</button>
        <button className="apply" disabled={state.changing||!state.windows} onClick={()=>call('apply')}><Check size={18}/>무한성 배경화면 적용하기</button>
      </div>
    </section>
  </main>
}
