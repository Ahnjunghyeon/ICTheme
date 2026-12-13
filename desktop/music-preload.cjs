const {contextBridge,ipcRenderer}=require('electron')

contextBridge.exposeInMainWorld('musicPlayer',{
  listen:handler=>ipcRenderer.on('music:command',(_event,command)=>handler(command)),
  listenEffect:handler=>ipcRenderer.on('music:effect',(_event,volume)=>handler(volume)),
  fail:revision=>ipcRenderer.send('music:failed',revision),
})
