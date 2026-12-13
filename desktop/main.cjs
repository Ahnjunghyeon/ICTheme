const {app,BrowserWindow,Tray,Menu,dialog,screen,shell,ipcMain,nativeImage,protocol,net,session}=require('electron')
const path=require('node:path')
const os=require('node:os')
const fs=require('node:fs')
const {pathToFileURL}=require('node:url')
const {createInterface}=require('node:readline')
const {layout,detect,index,wallpaper,nativeCall}=require('./core.cjs')
const {slotsStore}=require('./slots.cjs')
const {panelShape}=require('./appearance.cjs')
const {loginFlag,startupShortcut}=require('./startup.cjs')
const root=path.join(__dirname,'..')
const home=path.join(app.getPath('appData'),'Muhanseong')
app.setPath('userData',home)
app.setName('Muhanseong')
const dev=!app.isPackaged && /^http:\/\/127\.0\.0\.1:\d+$/.test(process.env.MUHAN_DEV_URL||'') ? process.env.MUHAN_DEV_URL : null
const assets=path.join(root,dev?'public':'out')
const binary=path.join(root,'native','CastleHost.exe')
const detected=process.platform==='win32'?detect(os.release()):'10'
const windows=process.platform==='win32'
const loginLaunch=windows&&process.argv.includes(loginFlag)
const startup=windows?startupShortcut({
  appData:app.getPath('appData'),root,shell,
  executable:dev?null:process.execPath,
  appDirectory:!app.isPackaged&&!dev?root:null,
  nodeExecutable:dev?process.env.MUHAN_DEV_NODE:null,
}):null
const runNative=nativeCall(binary)
const background=wallpaper(home,path.join(assets,'castle-dslr.png'),runNative)
async function resourceIcon(file,index){
  if(path.extname(file).toLowerCase()==='.ico'){
    const icon=nativeImage.createFromPath(file)
    if(!icon.isEmpty())return icon
  }
  const raw=(await runNative('icon',file,String(Number.isSafeInteger(index)?index:0))).trim()
  if(!raw.startsWith('89504e470d0a1a0a')||raw.length%2)return null
  return nativeImage.createFromBuffer(Buffer.from(raw,'hex'))
}
const wins={},ready=new Set()
const base=dev||'castle://ui'
let store,tray,quitting=false,changing=false,version=0
let lastState=null, trayState=null, initialSettings=!loginLaunch, panelRequested=false, panelSession=0
let backgroundTask=null, quitPending=false
let dockAttached=false,dockPlacement=null,dockBoundsKey='',dockAttachError=''
const profile=()=>store.read().profile==='auto'?detected:store.read().profile
function positions(){
  const {slots,appearance}=store.read()
  return layout(screen.getPrimaryDisplay().workArea,profile(),appearance.scale,slots.findIndex(s=>s?.kind==='folders'))
}
const knownFolders=['desktop','documents','pictures','downloads']
function folderPaths(){
  const paths={}
  if(windows)for(const key of knownFolders){
    try{paths[key]=app.getPath(key)}catch{ /* An unavailable drive should not disable the rest of the panel. */ }
  }
  return paths
}
const settings=()=>{
  if(quitting)return
  if(!ready.has('settings')){
    initialSettings=true
    if(store&&!wins.settings)windowFor('settings')
    return
  }
  const win=wins.settings
  if(win.isMinimized())win.restore()
  win.show()
  win.focus()
}
protocol.registerSchemesAsPrivileged([{scheme:'castle',privileges:{standard:true,secure:true,supportFetchAPI:true,corsEnabled:true}}])
function registerStatic(){
  protocol.handle('castle',request=>{
    const url=new URL(request.url)
    const rel=decodeURIComponent(url.pathname).replace(/^\/+/,'')||'index.html'
    const dest=path.resolve(assets,rel)
    if(url.hostname!=='ui'||!dest.startsWith(assets+path.sep)||rel.includes('\\')||rel.includes(':')) return new Response(null,{status:403})
    return net.fetch(pathToFileURL(dest).href)
  })
}
function windowFor(view) {
  const main=view==='settings'
  const options=positions()[view]
  const win=new BrowserWindow({...options,show:false,frame:false,autoHideMenuBar:true,
    title:main?'무한성 설정':view==='dock'?'창호 런처':'빠른 폴더',
    resizable:false,maximizable:false,fullscreenable:false,hasShadow:main,
    movable:main,minimizable:main,skipTaskbar:!main,focusable:view!=='dock',alwaysOnTop:false,
    transparent:!main,backgroundColor:main?'#1d120e':'#00000000',
    icon:path.join(assets,'mon.png'),webPreferences:{
      preload:path.join(__dirname,'preload.cjs'),nodeIntegration:false,contextIsolation:true,sandbox:true,
      backgroundThrottling:true,webviewTag:false,devTools:!app.isPackaged
    }})
  wins[view]=win
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',(e,url)=>{if(!url.startsWith(base+'/'))e.preventDefault()})
  win.webContents.on('will-attach-webview',e=>e.preventDefault())
  win.webContents.on('before-input-event',(_,input)=>{
    if(input.type==='keyDown'&&(input.key==='Escape'||input.code==='Escape')&&view==='panel') win.hide()
  })
  win.on('close',e=>{if(!quitting){e.preventDefault(); if(view!=='dock')win.hide()}})
  let releaseTimer
  win.on('closed',()=>{
    clearTimeout(releaseTimer)
    ready.delete(view)
    if(wins[view]===win)delete wins[view]
    if(view==='dock'){
      dockAttached=false
      dockBoundsKey=''
      if(!quitting&&store.read().visible)setTimeout(sync,750).unref()
    }
  })
  if(view!=='dock'){
    win.on('show',()=>clearTimeout(releaseTimer))
    win.on('hide',()=>{
      if(quitting)return
      if(view==='panel')publish().catch(console.warn)
      // Keep the closing sound and pending slider writes alive briefly.
      clearTimeout(releaseTimer)
      releaseTimer=setTimeout(()=>{
        if(!quitting&&!win.isDestroyed()&&!win.isVisible())win.destroy()
      },1000)
    })
  }
  if(main){
    for(const e of ['show','hide','restore','minimize'])win.on(e,sync)
    win.on('focus',()=>publish(false).catch(console.warn))
  }else if(view==='panel'){
    win.on('blur',()=>{if(!quitting)win.hide()})
  }
  win.webContents.on('render-process-gone',()=>{if(!quitting){ready.delete(view);if(main&&win.isVisible())initialSettings=true;win.reload()}})
  win.loadURL(base+'/?view='+view).catch(err=>{if(!quitting)dialog.showErrorBox('무한성',err.message)})
  return win
}
function nativeWindowId(win){
  const handle=win.getNativeWindowHandle()
  return (handle.length>=8?handle.readBigUInt64LE():BigInt(handle.readUInt32LE())).toString(16)
}
function placeDesktopDock(bounds){
  const dock=wins.dock
  if(!dock||dock.isDestroyed()||dockPlacement||quitting)return
  const {x,y,width,height}=screen.dipToScreenRect(null,bounds)
  const rect=[x,y,x+width,y+height]
  const key=rect.join(',')
  if(dockAttached&&key===dockBoundsKey)return
  let success=false
  dockPlacement=runNative('place-dock',String(process.pid),nativeWindowId(dock),...rect.map(String)).then(()=>{
    if(dock.isDestroyed())return
    dockAttached=true
    dockBoundsKey=key
    dockAttachError=''
    success=true
  }).catch(error=>{
    if(dock.isDestroyed())return
    if(!dockAttached)dock.setBounds(positions().dock)
    dockAttachError=error.message
    console.warn('창호 런처 바탕화면 연결',error.message)
  }).finally(()=>{
    dockPlacement=null
    if(quitting)return
    // Settings or display metrics can change while the helper is running.
    if(success||dock.isDestroyed())placeDesktopDock(positions().dock)
    sync()
    publish(false).catch(console.warn)
  })
}
function place(displaysChanged=false) {
  const boxes=positions()
  if(displaysChanged&&wins.settings)wins.settings.setBounds(boxes.settings)
  for(const key of ['dock','panel']){
    const win=wins[key]
    if(!win||win.isDestroyed())continue
    if(windows&&key==='dock')placeDesktopDock(boxes.dock)
    else win.setBounds(boxes[key])
    if(windows&&key==='panel'){
      // Only the narrow brass tip is interactive beneath the cabinet.
      try{win.setShape(panelShape(boxes))}catch(err){console.warn('panel shape',err.message)}
    }
  }
  sync()
}
function sync(){
  if(quitting||!store)return
  const {dock,settings,panel}=wins
  if(!store.read().visible){
    panelRequested=false
    if(panel?.isVisible())panel.hide()
    dock?.destroy()
    return
  }
  if(!dock){
    windowFor('dock')
    if(windows)placeDesktopDock(positions().dock)
    return
  }
  // Explorer owns the dock's z-order. Never lift a detached window above other apps.
  if(windows&&!dockAttached)return
  if(ready.has('dock')&&!dock.isVisible())dock.showInactive()
}

function toggleFolders() {
  if(wins.panel?.isVisible()){wins.panel.hide();return}
  if(!store.read().visible)return
  if(!ready.has('panel')){
    panelRequested=!panelRequested
    if(panelRequested&&!wins.panel){
      windowFor('panel')
      place()
    }
    return
  }
  openPanel()
}
function openPanel(){
  panelRequested=false
  if(!store.read().visible){wins.panel.destroy();return}
  panelSession++
  place()
  wins.panel.show()
  wins.panel.focus()
}
function notice(message){
  if(quitting)return
  dialog.showMessageBox({type:'warning',title:'무한성',message,buttons:['확인']})
}
function updateTray(){
  if(!tray || quitting)return
  const visible=store.read().visible
  const restorable=background.hasBackup()&&!changing
  const nextState=String(visible)+String(restorable)
  if(trayState===nextState)return
  trayState=nextState
  tray.setContextMenu(Menu.buildFromTemplate([
    {label:'무한성 설정 열기',click:settings},
    {label:visible?'런처 숨기기':'런처 표시',click:()=>safe('toggle')},
    {label:'이전 배경으로 복구',enabled:restorable,click:()=>safe('restore')},
    {type:'separator'},
    {label:'무한성 종료',click:()=>app.quit()}
  ]))
}
async function state(){
  const {profile,visible,appearance}=store.read()
  const {pointer,panel}=positions()
  return {profile,visible,appearance,detected,windows,loginStartup:startup?.registered()??false,
    panelSession,paths:folderPaths(),pointer:pointer/panel.width,restorable:background.hasBackup(),changing,dockAttachError,
    canUndo:store.canUndo(),panel:!!wins.panel?.isVisible(),slots:await store.describe()}
}
async function publish(force=true){
  if(quitting||!store)return
  const n=++version
  const data=await state()
  if(n!==version || quitting) return
  const hash=JSON.stringify(data)
  if(!force&&hash===lastState)return
  lastState=hash
  updateTray()
  for(const win of Object.values(wins))if(!win.isDestroyed())win.webContents.send('update',data)
}
async function pick(i,dir=false) {
  const opts=dir?{title:'폴더 선택',properties:['openDirectory']}:
    {title:'앱 또는 바로가기 선택',properties:['openFile','noResolveAliases'],filters:[{name:'실행 파일 또는 바로가기',extensions:['exe','lnk']}]}
  const result=await dialog.showOpenDialog(opts)
  if(!result.canceled&&result.filePaths[0])await store.assign(i,result.filePaths[0])
}
async function launch(dest) {
  const result=await shell.openPath(dest)
  if(result)throw Error('열지 못했습니다. 위치를 확인해 주세요.\n'+result)
}
async function edit(action,i) {
  try{
    if(action==='clear')store.clear(i)
    else await pick(i,action==='directory')
    await publish()
  }catch(e){notice(e.message)}
}
function context(i,source) {
  const entry=store.get(i)
  const items=[{label:'무한성 설정',click:settings},{label:'슬롯 편집 취소',enabled:store.canUndo(),click:()=>safe('undo')}]
  if(entry?.kind!=='folders'){
    items.push({type:'separator'},{label:'앱 또는 바로가기 선택…',click:()=>edit('app',i)},
      {label:'폴더 선택…',click:()=>edit('directory',i)})
    if(entry) items.push({label:'이 칸 비우기',click:()=>edit('clear',i)})
  }
  items.push({type:'separator'},{label:store.read().visible?'런처 숨기기':'런처 표시',click:()=>safe('toggle')})
  Menu.buildFromTemplate(items).popup({window:source})
}
async function action(source,name,...args){
  const [value,b]=args
  if(name==='read') return state()
  if(name==='ready'){
    ready.add(source)
    if(initialSettings&&source==='settings'){initialSettings=false;settings()}
    if(source==='panel'){
      if(panelRequested){openPanel();await publish()}
      else wins.panel.destroy()
    }
    sync()
    return
  }
  if(name==='hide'){if(source!=='dock') wins[source].hide();return}
  if(name==='minimize'){if(source==='settings')wins.settings.minimize();return}
  if(name==='settings'){settings();return}
  if(name==='backgroundSettings'){
    if(!windows||source!=='settings')throw Error('Windows의 무한성 설정창에서 열어 주세요.')
    await shell.openExternal('ms-settings:personalization-background')
    return
  }
  if(name==='open'){
    if(!knownFolders.includes(value))throw Error('알 수 없는 폴더입니다.')
    await launch(app.getPath(value))
    wins.panel?.hide()
    return
  }
  if(name==='menu'){context(index(value),wins[source]);return}
  if(name==='apply'||name==='restore'){
    if(!windows||source!=='settings')throw Error('Windows의 무한성 설정창에서 변경해 주세요.')
    if(changing||quitPending)throw Error('배경 변경 또는 종료 처리가 진행 중입니다.')
    changing=true
    backgroundTask=(async()=>{
      await publish()
      await background[name]()
      if(name==='apply')wins.settings?.hide()
    })()
    try{
      await backgroundTask
    }finally{backgroundTask=null;changing=false;await publish()}
    return
  }
  switch(name) {
    case 'loginStartup':
      if(!startup||source!=='settings'||typeof value!=='boolean')throw Error('Windows의 무한성 설정창에서 변경해 주세요.')
      startup.set(value)
      break
    case 'profile':
      if(!['auto','10','11'].includes(value))throw Error('지원하지 않는 버전입니다.')
      store.save({profile:value});place();break
    case 'appearance':
      if(source!=='settings')throw Error('설정창에서 변경해 주세요.')
      store.appearance(value,b)
      if(value==='scale'||value==='reset')place()
      else sync()
      break
    case 'undo':store.undo();place();break
    case 'toggle':if(!changing)store.toggle();sync();break
    case 'move':store.move(value,b);place();break
    case 'drop':if(args[2]!==1)throw Error('한 칸에 하나씩 놓아 주세요. 기존 배치는 유지됩니다.');await store.assign(value,b);break
    case 'slot': {
      const slot=store.get(value)
      if(!slot || await store.missing(slot)) await pick(value,slot?.kind==='dir')
      else if(slot.kind==='folders')toggleFolders()
      else if(slot.kind==='settings') settings()
      else await launch(slot.path)
      break
    }
    default: throw Error('지원하지 않는 작업입니다.')
  }
  await publish()
}
function safe(...args){action('settings',...args).catch(e=>notice(e.message))}
async function init(){
  app.setAppUserModelId('Hyeonbit.Muhanseong')
  fs.mkdirSync(home,{recursive:true})
  if(!dev)registerStatic()
  session.defaultSession.setPermissionRequestHandler((_c,_p,cb)=>cb(false))
  store=slotsStore(home,app,shell,{resourceIcon})
  if(store.recovery)notice('런처 설정을 읽을 수 없어 기본 배치로 시작합니다. 기존 파일을 별도로 보존했습니다.\n'+store.recovery)
  Menu.setApplicationMenu(null)
  ipcMain.handle('muhan',async(e,name,...args)=>{
    const source=Object.keys(wins).find(k=>wins[k].webContents===e.sender)
    const url=e.senderFrame?.url||''
    if(!source||e.senderFrame!==e.sender.mainFrame||!url.startsWith(base+'/'))return {error:'창을 확인할 수 없습니다.'}
    try{return {data:await action(source,name,...args)}}
    catch(err){
      if(source!=='settings')notice(err.message)
      await publish()
      return {error:err.message,openBackgroundSettings:err.openBackgroundSettings===true}
    }
  })
  if(initialSettings)settings()
  place()
  const icon=nativeImage.createFromPath(path.join(assets,'mon.png')).resize({width:32,height:32})
  tray=new Tray(icon)
  tray.setToolTip('무한성 설정')
  tray.on('click',settings)
  updateTray()
  for(const event of ['display-added','display-removed','display-metrics-changed']){
    screen.on(event,()=>{if(!quitting){place(true);publish()}})
  }
  let checking=false
  setInterval(()=>{
    if(quitting||checking)return
    if(windows&&wins.dock&&(!dockAttached||dockAttachError))placeDesktopDock(positions().dock)
    if(!wins.settings?.isVisible()&&!wins.dock?.isVisible())return
    checking=true
    publish(false).catch(console.warn).finally(()=>{checking=false})
  },15000).unref()
}
const uninstall=windows&&app.isPackaged&&process.argv.includes('--restore-for-uninstall')
if(windows&&!app.requestSingleInstanceLock()) app.exit(uninstall?2:0)
else {
  app.on('second-instance',(_event,args)=>{
    if(!args.includes(loginFlag))settings()
  })
  app.on('activate',settings)
  app.on('window-all-closed',()=>{}) // The tray stays available without renderer windows.
  app.on('before-quit',event=>{
    if(quitting)return
    if(!windows||(!backgroundTask&&!background.hasBackup())){
      quitting=true
      return
    }
    event.preventDefault()
    if(quitPending)return
    quitPending=true
    restoreOnQuit().catch(error=>{
      quitPending=false
      dialog.showErrorBox('무한성 종료',error.message)
    })
  })
  async function restoreOnQuit(){
    // If Apply has already started, finish it before reading/restoring the backup.
    await backgroundTask?.catch(()=>{})
    try {
      await background.restore()
    } catch (error) {
      const {response}=await dialog.showMessageBox({
        type:'error',title:'무한성 종료',message:'이전 배경을 복구하지 못했습니다.',
        detail:error.message+'\n복구 기록은 다음 실행에서도 사용할 수 있습니다.',
        buttons:['앱으로 돌아가기','복구 없이 종료'],defaultId:0,cancelId:0,
      })
      if(response!==1){quitPending=false;return}
    }
    quitting=true
    app.quit()
  }
  if(dev&&process.env.MUHAN_DEV_QUIT_STDIN==='1'){
    const commands=createInterface({input:process.stdin})
    commands.on('line',line=>{if(line==='quit')app.quit()})
    process.on('SIGINT',()=>app.quit())
    process.on('SIGTERM',()=>app.quit())
  }
  app.whenReady().then(async()=>{
    if(uninstall){
      try{await background.restore();app.exit(0)}catch{app.exit(3)}
      return
    }
    await init()
  }).catch(e=>{dialog.showErrorBox('무한성',e.message);app.quit()})
}
