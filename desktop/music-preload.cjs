const {contextBridge,ipcRenderer}=require('electron')

contextBridge.exposeInMainWorld('musicPlayer',{
  listen:handler=>ipcRenderer.on('music:command',(_event,command)=>handler(command)),
  fail:revision=>ipcRenderer.send('music:failed',revision),
})
