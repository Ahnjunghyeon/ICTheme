const audio=document.getElementById('track')
const start=160
const fadeEnd=163
let initial=true
let fading=true
let volume=0
let revision=0
let wanted=false
let fadeFrame=0

function updateVolume(){
  if(fading&&audio.currentTime>=fadeEnd)fading=false
  const gain=fading?Math.max(0,Math.min(1,(audio.currentTime-start)/(fadeEnd-start))):1
  audio.volume=volume*gain
}

function fade(){
  cancelAnimationFrame(fadeFrame)
  updateVolume()
  if(fading&&!audio.paused)fadeFrame=requestAnimationFrame(fade)
}
audio.addEventListener('playing',fade)
audio.addEventListener('pause',()=>cancelAnimationFrame(fadeFrame))
audio.addEventListener('error',()=>window.musicPlayer.fail(revision))

window.musicPlayer.listen(command=>{
  const {enabled,volume:level,revision:id}=command
  volume=level/100
  if(id===revision){
    updateVolume()
    return
  }
  revision=id
  wanted=enabled
  if(!wanted){audio.pause();return}
  if(initial){
    audio.currentTime=start
    initial=false
  }
  updateVolume()
  audio.play().catch(()=>{
    if(wanted&&id===revision)window.musicPlayer.fail(id)
  })
})

const effect=document.getElementById('effect')
window.musicPlayer.listenEffect(level=>{
  effect.volume=level/100
  effect.currentTime=0
  effect.play().catch(error=>console.warn('비파음 재생 실패',error.message))
})
