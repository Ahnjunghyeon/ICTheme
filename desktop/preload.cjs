const {contextBridge,ipcRenderer,webUtils}=require('electron')
const call=(name,...values)=>ipcRenderer.invoke('muhan',name,...values)
contextBridge.exposeInMainWorld('castle',{
  read:()=>call('read'),
  ready:()=>call('ready'),
  appearance:(key,value)=>call('appearance',key,value),
  profile:value=>call('profile',value),
  apply:()=>call('apply'),
  musicPanel:()=>call('musicPanel'),
  musicPlayback:value=>call('musicPlayback',value),
  loginStartup:value=>call('loginStartup',value),
  backgroundSettings:()=>call('backgroundSettings'),
  restore:()=>call('restore'),
  undo:()=>call('undo'),
  toggle:()=>call('toggle'),
  settings:()=>call('settings'),
  slot:i=>call('slot',i),
  menu:i=>call('menu',i),
  drop:(i,file,count)=>call('drop',i,webUtils.getPathForFile(file),count),
  move:(a,b)=>call('move',a,b),
  open:key=>call('open',key),
  hide:()=>call('hide'),
  minimize:()=>call('minimize'),
  listen:fn=>{
    const listener=(_,data)=>fn(data)
    ipcRenderer.on('update',listener)
    return ()=>ipcRenderer.removeListener('update',listener)
  }
})
