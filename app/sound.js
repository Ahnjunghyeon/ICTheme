const sounds=new Map()
export function sound(name){
  try{
    if(!sounds.has(name)){
      const cue=new Audio('/'+name+'.wav')
      cue.volume=name==='strings'?.33:.23
      sounds.set(name,cue)
    }
    const cue=sounds.get(name)
    cue.currentTime=0
    cue.play().catch(()=>{})
  }catch{}
}

