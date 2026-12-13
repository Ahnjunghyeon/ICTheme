let cue

export function prepareSound(){
  if(!cue){
    cue=new Audio('/biwa-click.wav')
    cue.preload='auto'
    cue.volume=.40
  }
  return cue
}

export function sound(volume=40){
  try{
    const audio=prepareSound()
    audio.volume=volume/100
    if(audio.currentTime!==0)audio.currentTime=0
    audio.play().catch(()=>{})
  }catch{}
}

// Keep a single note ringing while dragging instead of restarting on every pixel.
export function previewEffect(volume){
  const audio=prepareSound()
  audio.volume=volume/100
  if(!volume) audio.pause()
  else if(audio.paused||audio.ended) sound(volume)
}

// All action buttons respect the same effect switch and volume.
// The slider preview remains available while the switch is off.
export function clickEffect({sound:enabled,effectVolume=40}){
  if(enabled && effectVolume>0)sound(effectVolume)
}
