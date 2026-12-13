const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {detect,layout,reorder,parseInspect,wallpaper}=require('./desktop/core.cjs')
const {slotsStore}=require('./desktop/slots.cjs')
function temp(t) {
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'castle-'))
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
  return home
}
function setup(t) {
  const home=temp(t)
  const photo=path.join(home,'사진 테스트.jpg')
  const image=path.join(home,'theme.jpg')
  fs.writeFileSync(photo,'original')
  fs.writeFileSync(image,'new')
  const record=path.join(home,'original.json')
  const screen={id:'DISPLAY#0',file:photo,values:'1 2 65535 4 0',details:[],fail:false,sets:[]}
  const api=async (...args)=>{
    if(args[0]==='inspect')return [screen.id,screen.file,screen.values,...screen.details,''].join('\r\n')
    assert.ok(fs.existsSync(record),'backup precedes any change')
    if(screen.fail) throw Error('display missing')
    screen.sets.push(args)
    screen.file=args[2]
  }
  return {home,screen,api,image,photo,wall:wallpaper(home,image,api)}
}
test('OS version and primary display layout at 100%, 125%, 150%',()=>{
  assert.equal(detect('10.0.19045'),'10')
  assert.equal(detect('10.0.22631'),'11')
  for(const scale of [1,1.25,1.5])for(const profile of ['10','11']) for(const origin of [0,-1280]){
    const box={width:Math.floor(1920/scale),height:Math.floor(1080/scale)-48,x:origin,y:0}
    const {settings,dock,panel}=layout(box,profile)
    assert.equal(dock.x,origin+Math.round((box.width-dock.width)/2))
    assert.ok(dock.y+dock.height<=box.height-8)
    assert.ok(settings.y+settings.height<=dock.y)
    assert.ok(panel.x>=origin&&panel.y+panel.height<=dock.y)
  }
})
test('Korean wallpaper path and empty desktop path',()=>{
  assert.equal(parseInspect('monitor\r\nD:\\우리 집\\벽지.jpg\r\n1 1 0 4 0\r\n').file,'D:\\우리 집\\벽지.jpg')
  assert.equal(parseInspect('A\n\n0 1 0 0\n').file,'')
  assert.throws(()=>parseInspect('bad value'))
})
test('reapply and restart retain the original wallpaper',async t=>{
  const {home,screen,api,image,photo,wall}=setup(t)
  await wall.apply()
  assert.equal(fs.readFileSync(screen.file,'utf8'),'new')
  await wall.apply()
  const again=wallpaper(home,image,api)
  assert.ok(again.hasBackup())
  await again.restore()
  assert.deepEqual(screen.sets[2],['set','DISPLAY#0',photo])
  assert.equal(wall.hasBackup(),false)
  await wall.restore()
  assert.equal(screen.sets.length,3)
})
test('failed restore leaves backup and uses fallback after file loss',async t=>{
  const {screen,photo,wall}=setup(t)
  await wall.apply()
  fs.unlinkSync(photo)
  screen.fail=true
  await assert.rejects(wall.restore(),/display missing/)
  assert.equal(wall.hasBackup(),true)
  screen.fail=false
  await wall.restore()
  assert.equal(fs.readFileSync(screen.file,'utf8'),'original')
})
test('primary display change will not overwrite previous backup',async t=>{
  const {screen,wall}=setup(t)
  await wall.apply()
  screen.id='DISPLAY#1'
  await assert.rejects(wall.apply(),/모니터/)
  assert.equal(screen.sets.length,1)
  await wall.restore()
  assert.equal(screen.sets.at(-1)[1],'DISPLAY#0')
})
test('blocked wallpaper modes have distinct messages and leave the current background alone',async t=>{
  const {screen,wall}=setup(t)
  const cases=[
    ['3 1 0 4',/슬라이드 쇼의 원본/,false],
    ['3 2 0 4',/슬라이드 쇼가 여러 모니터/,false],
    ['1 2 0 5 0',/걸쳐/,true],
    ['7 1 0 5 3',/원격 세션/,false],
    ['0 2 0 4',/단색 배경/,true]
  ]
  for (const [values,message,showSettings] of cases){
    screen.values=values
    if(values==='0 2 0 4')screen.file=''
    await assert.rejects(wall.apply(),err=>message.test(err.message)&&Boolean(err.openBackgroundSettings)===showSettings)
    assert.equal(wall.hasBackup(),false)
  }
  assert.equal(screen.sets.length,0)
})
test('a single-monitor slideshow is backed up before applying and restores its folder, timing, shuffle and fit',async t=>{
  const {home,screen,image,api}=setup(t)
  const folder=path.join(home,'슬라이드 쇼')
  fs.mkdirSync(folder)
  screen.file=''
  screen.values='3 1 0 4'
  screen.details=['1 60000 1',folder]
  let restoredOptions
  let savedPathList
  const originalRecord=path.join(home,'original.json')
  const invoke=async (...args)=>{
    if(args[0]==='restore-slideshow'){
      assert.ok(fs.existsSync(originalRecord))
      const [,display,list,shuffle,interval,position]=args
      assert.equal(display,screen.id)
      assert.equal(fs.readFileSync(list,'utf16le'),folder)
      savedPathList=list
      if(screen.fail)throw Error('source unavailable')
      restoredOptions={shuffle,interval,position}
      return
    }
    const result=await api(...args)
    if(args[0]==='set'){
      screen.values='1 1 0 4'
      screen.details=[]
    }
    return result
  }
  const wall=wallpaper(home,image,invoke)
  await wall.apply()
  assert.equal(path.basename(screen.file),'Muhanseong-4K.jpg')
  const expected={
    id:'DISPLAY#0',kind:'slideshow',slideshow:{options:1,interval:60000,position:4,paths:[folder]}
  }
  const readBackup=()=>JSON.parse(fs.readFileSync(originalRecord,'utf8'))
  assert.deepEqual(readBackup(),expected)
  const restarted=wallpaper(home,image,invoke)
  await restarted.apply()
  assert.deepEqual(readBackup(),expected)
  screen.fail=true
  await assert.rejects(restarted.restore(),/source unavailable/)
  assert.deepEqual(readBackup(),expected)
  assert.equal(fs.existsSync(savedPathList),false)
  screen.fail=false
  await restarted.restore()
  assert.deepEqual(restoredOptions,{shuffle:'1',interval:'60000',position:'4'})
  assert.equal(restarted.hasBackup(),false)
  assert.equal(fs.existsSync(savedPathList),false)
})
test('incomplete Windows slideshow paths are rejected before saving or setting anything',async t=>{
  const {screen,wall}=setup(t)
  screen.values='3 1 0 4'
  screen.details=['0 60000 2',screen.file]
  await assert.rejects(wall.apply(),/원본과 설정/)
  assert.equal(wall.hasBackup(),false)
  assert.equal(screen.sets.length,0)
})
test('a fixed photo applies and restores even if an old helper reports registry mode 3, 2, or 1',async t=>{
  const {screen,wall,photo}=setup(t)
  for (const mode of [3,2,1]) {
    screen.values='1 1 0 4 '+mode
    await wall.apply()
    assert.equal(path.basename(screen.file),'Muhanseong-4K.jpg')
    await wall.restore()
    assert.deepEqual(screen.sets.at(-1),['set','DISPLAY#0',photo])
  }
})
test('single-monitor span can apply and restore a fixed photo',async t=>{
  const {screen,wall,photo}=setup(t)
  screen.values='1 1 0 5 0'
  await wall.apply()
  await wall.restore()
  assert.deepEqual(screen.sets.at(-1),['set','DISPLAY#0',photo])
})
test('single display solid restoration',async t=>{
  const {wall,screen}=setup(t)
  screen.values='0 1 6633 4 1'
  screen.file=''
  await wall.apply()
  await wall.restore()
  assert.deepEqual(screen.sets.at(-1),['solid','DISPLAY#0','6633'])
})
test('slot persistence, missing destinations and protected quick panel',async t=>{
  const home=temp(t)
  const exe=path.join(home,'한글 앱.exe')
  fs.writeFileSync(exe,'test data, never launched')
  const app={getPath:()=>home,getFileIcon:async()=>{throw Error('no icon')}}
  const slots=slotsStore(home,app,{})
  const a=slots.read()
  assert.equal(a.profile,'auto')
  assert.equal(a.slots.length,8)
  assert.equal(a.slots[2],null)
  await slots.assign(2,exe)
  await slots.assign(3,home)
  await assert.rejects(slots.assign(1,home))
  await assert.rejects(slots.assign(4,path.join(home,'slots.json')))
  assert.throws(()=>reorder(a.slots,-1,3))
  slots.move(2,3);slots.save({profile:'11'})
  const newSlots=slotsStore(home,app,{})
  assert.equal(newSlots.read().profile,'11')
  assert.equal(newSlots.get(2).kind,'dir')
  assert.equal(newSlots.get(3).label,'한글 앱')
  assert.equal(await newSlots.missing(newSlots.get(3)),false)
  fs.unlinkSync(exe)
  assert.equal((await newSlots.describe())[3].missing,true)
  newSlots.clear(3)
  assert.equal(newSlots.get(3),null)
})

const openSlots=home=>slotsStore(home,{getPath:()=>home},{})
test('hidden launcher preference survives an app restart',t=>{
  const home=temp(t)
  openSlots(home).toggle()
  assert.equal(openSlots(home).read().visible,false)
})
test('0.1.0 format migrates without losing slots or manual profile',t=>{
  const home=temp(t),store=openSlots(home)
  const cfg={profile:'11',slots:store.read().slots,visible:false}
  fs.writeFileSync(path.join(home,'slots.json'),JSON.stringify(cfg))
  const next=openSlots(home)
  assert.deepEqual(next.read().slots,cfg.slots)
  assert.equal(next.read().profile,'11')
  assert.equal(next.read().visible,false)
})
test('undo replacement, move and clearing, preserving profile and visibility',async t=>{
  const home=temp(t),store=openSlots(home)
  const prev=store.read().slots
  await store.assign(6,home)
  store.move(6,2)
  store.clear(2)
  store.toggle()
  store.save({profile:'11'})
  store.undo()
  assert.equal(store.get(2).kind,'dir')
  store.undo()
  assert.equal(store.get(6).kind,'dir')
  store.undo()
  assert.equal(store.canUndo(),false)
  const next=openSlots(home).read()
  assert.deepEqual(next.slots,prev)
  assert.equal(next.profile,'11')
  assert.equal(next.visible,false)
})
test('ten edits only, no-op does not consume history',t=>{
  const s=openSlots(temp(t))
  for(let i=0;i<12;i++)s.move(1,2)
  s.move(2,2)
  for(let i=0;i<10;i++){assert.ok(s.canUndo());s.undo()}
  assert.ok(!s.canUndo())
})
test('corrupt settings are preserved separately, recovery never touches wallpaper',t=>{
  for(const contents of ['{','null','{"slots":[]}',JSON.stringify({slots:Array(8).fill(null),profile:'auto',visible:true})]){
    const home=temp(t),f=path.join(home,'slots.json')
    fs.writeFileSync(f,contents)
    fs.writeFileSync(path.join(home,'original.json'),'keep')
    const store=openSlots(home)
    assert.equal(fs.readFileSync(store.recovery,'utf8'),contents)
    assert.equal(store.read().slots.length,8)
    assert.equal(store.get(1).kind,'folders')
    assert.equal(fs.readFileSync(path.join(home,'original.json'),'utf8'),'keep')
    assert.equal(openSlots(home).recovery,null)
  }
})
test('invalid wallpaper record never gets overwritten or used to change a monitor',async t=>{
  const {home,screen,wall}=setup(t)
  const record=path.join(home,'original.json')
  for(const contents of ['null','{}','{',JSON.stringify({id:'mon',solid:false,copy:'slots.json'})]){
    fs.writeFileSync(record,contents)
    await assert.rejects(wall.apply(),/손상/)
    await assert.rejects(wall.restore(),/손상/)
    assert.equal(fs.readFileSync(record,'utf8'),contents)
    assert.equal(screen.sets.length,0)
  }
})
test('folder replaced with regular file becomes missing',async t=>{
  const home=temp(t),store=openSlots(home),dir=path.join(home,'바탕화면')
  fs.mkdirSync(dir)
  await store.assign(2,dir)
  fs.rmdirSync(dir)
  fs.writeFileSync(dir,'test')
  assert.equal(await store.missing(store.get(2)),true)
})

const {defaults,normalize,patch,panelShape}=require('./desktop/appearance.cjs')
test('0.1.1 upgrade keeps a reordered quick folder, hidden state, manual OS and user slots',t=>{
  const home=temp(t),v1=openSlots(home)
  v1.move(1,7)
  v1.toggle()
  const {appearance, ...raw}=v1.read()
  fs.writeFileSync(path.join(home,'slots.json'),JSON.stringify({...raw,profile:'11',appearance:{desktopOnly:false}}))
  const store=openSlots(home)
  assert.deepEqual(store.read().appearance,defaults)
  assert.equal(store.read().profile,'11')
  assert.equal(store.read().visible,false)
  assert.equal(store.get(7).kind,'folders')
  store.appearance('scale',70)
  store.appearance('transparency',60)
  store.appearance('sound',true)
  store.appearance('musicVolume',22)
  store.appearance('effectVolume',49)
  const again=openSlots(home)
  assert.deepEqual(again.read().appearance,{...defaults,scale:70,transparency:60,sound:true,musicVolume:22,effectVolume:49})
  assert.deepEqual(again.read().slots,raw.slots)
  again.appearance('reset')
  assert.deepEqual(openSlots(home).read().appearance,{...defaults,sound:true,musicVolume:22,effectVolume:49})
})
test('appearance rejects malformed settings and resets bad fields individually',()=>{
  const invalid=[['transparency',61],['transparency',-1],['scale',69],['scale',131],['scale',NaN],['scale','70'],['scale',98.7],['desktopOnly',1],['sound',{}],['musicVolume',101],['effectVolume',-1],['profile','10']]
  for(const [key,value] of invalid)assert.throws(()=>patch(defaults,key,value))
  assert.deepEqual(normalize({scale:120,transparency:'3',sound:true,desktopOnly:'true'}),{...defaults,scale:120,sound:true})
})
test('all eight quick folder positions point to their slot, leaving the transparent margins free',()=>{
  for (const profile of ['10','11']) for (const width of [680,912,1280,1920]) for (const scale of [70,100,130]) {
    const box={x:-width,y:-90,width,height:740}
    for(let i=0;i<8;i++){
      const b=layout(box,profile,scale,i)
      const {dock,panel,pointer}=b
      assert.ok(panel.y>=box.y && panel.y+panel.height<dock.y)
      assert.ok(panel.x>=box.x+8&&panel.x+panel.width<=box.x+width-8)
      assert.ok(dock.x>=box.x+8&&dock.x+dock.width<=box.x+width-8)
      assert.ok(Math.abs(panel.x+pointer-dock.x-dock.width*(.089+i*.108))<=.5)
      const regions=panelShape(b)
      assert.equal(regions[0].height,panel.height-14)
      assert.equal(regions.length,15)
      for(const r of regions.slice(1)){
        assert.equal(r.x+r.width/2,pointer)
        assert.ok(r.x>0 && r.x+r.width<panel.width && r.y+r.height<=panel.height)
      }
    }
  }
})
test('the trimmed cue is prepared before clicks and rapid clicks reuse the audio element',()=>{
  const vm=require('node:vm')
  const read=file=>fs.readFileSync(path.join(__dirname,file))
  assert.equal(read('public/rooms.webp').toString('ascii',8,12),'WEBP')
  assert.ok(read('public/quick-door.svg').toString().includes('<svg'))
  const audio=read('public/biwa-click.wav')
  assert.equal(audio.toString('ascii',8,12),'WAVE')
  let offset=12
  while(offset+8<audio.length&&audio.toString('ascii',offset,offset+4)!=='data'){
    const size=audio.readUInt32LE(offset+4)
    offset+=8+size+(size%2)
  }
  assert.equal(audio.toString('ascii',offset,offset+4),'data')
  const audibleSample=Array.from({length:960},(_,i)=>audio.readInt16LE(offset+8+i*2))
    .some(sample=>Math.abs(sample)>184)
  assert.equal(audibleSample,true,'the first 10 ms should contain the attack above -45 dBFS')
  const created=[]
  const playback=[]
  class AudioMock {
    constructor(src){this.src=src;created.push(this)}
    play(){playback.push([this.src,this.currentTime,this.volume]);return Promise.resolve()}
  }
  const {sound:renderCue,prepareSound,clickEffect}=vm.runInNewContext(
    read('app/sound.js').toString().replaceAll('export function','function')+'\n;({sound,prepareSound,clickEffect})',{Audio:AudioMock})
  prepareSound()
  assert.equal(created[0].preload,'auto')
  assert.deepEqual(playback,[])
  renderCue()
  created[0].currentTime=1
  renderCue()
  clickEffect({sound:false,effectVolume:80})
  clickEffect({sound:true,effectVolume:0})
  assert.equal(created.length,1)
  assert.deepEqual(playback,[['/biwa-click.wav',0,.40],['/biwa-click.wav',0,.40]])
  clickEffect({sound:true,effectVolume:27})
  assert.equal(playback.length,3)
  assert.deepEqual(playback.at(-1),['/biwa-click.wav',0,.27])
})

test('development shutdown during the Next.js readiness response never starts Electron',async()=>{
  const vm=require('node:vm')
  const {EventEmitter}=require('node:events')
  const source=fs.readFileSync(path.join(__dirname,'scripts/dev.cjs'),'utf8')
  const signals=new EventEmitter()
  signals.execPath=process.execPath
  signals.env={}
  const child=new EventEmitter()
  child.exitCode=null
  child.signalCode=null
  child.kill=()=>{child.signalCode='SIGTERM'}
  const launches=[]
  let finishBody
  let bodyStarted
  const body=new Promise(resolve=>{finishBody=resolve})
  const waitingForBody=new Promise(resolve=>{bodyStarted=resolve})
  const modules={
    'node:child_process':{spawn(executable){launches.push(executable);return child}},
    'node:net':{createServer(){return {
      on(){return this},
      listen(_port,_host,callback){callback()},
      address(){return {port:3000}},
      close(callback){callback()},
    }}},
    electron:'mock-electron',
  }
  const load=Object.assign(name=>modules[name],{resolve:name=>name})
  vm.runInNewContext(source,{
    require:load,process:signals,AbortSignal,console,setTimeout,
    fetch:async()=>({ok:true,text(){bodyStarted();return body}}),
  })
  await waitingForBody
  signals.emit('SIGINT')
  finishBody('')
  await new Promise(setImmediate)
  assert.deepEqual(launches,[process.execPath])
  assert.equal(child.signalCode,'SIGTERM')
})

test('Windows shortcuts use the specified icon path and resource index',async t=>{
  const home=temp(t)
  const shortcut=path.join(home,'League of Legends.lnk')
  const target=path.join(home,'RiotClientServices.exe')
  const icon=path.join(home,'league_of_legends.live.ico')
  for(const file of [shortcut,target,icon])fs.writeFileSync(file,'fixture')
  process.env.MUHAN_QA_ICON_DIR=home
  t.after(()=>delete process.env.MUHAN_QA_ICON_DIR)
  const image={isEmpty:()=>false,resize(){return this},toDataURL:()=>'icon:league'}
  const read=[]
  const app={getPath:()=>home,getFileIcon:async()=>{throw Error('fallback should be unused')}}
  const shell={readShortcutLink:()=>({icon:'"%MUHAN_QA_ICON_DIR%/league_of_legends.live.ico"',iconIndex:0,target})}
  const store=slotsStore(home,app,shell,{platform:'win32',resourceIcon:async(file,index)=>{
    read.push([file,index])
    return image
  }})
  await store.assign(0,shortcut)
  const [slot]=await store.describe()
  assert.equal(slot.icon,'icon:league')
  assert.deepEqual(read,[[icon,0]])
  assert.equal(store.get(0).path,shortcut)
})

test('Discord updater shortcuts fall back to the latest installed Discord executable',async t=>{
  const home=temp(t)
  const shortcut=path.join(home,'Discord.lnk')
  const updater=path.join(home,'Update.exe')
  for(const file of [shortcut,updater])fs.writeFileSync(file,'fixture')
  for(const version of ['app-1.0.9','app-1.0.10']){
    fs.mkdirSync(path.join(home,version))
    fs.writeFileSync(path.join(home,version,'Discord.exe'),'fixture')
  }
  const latest=path.join(home,'app-1.0.10','Discord.exe')
  const image={isEmpty:()=>false,resize(){return this},toDataURL:()=>latest}
  const read=[]
  const app={getPath:()=>home,getFileIcon:async file=>{read.push(file);return image}}
  const shell={readShortcutLink:()=>({icon:path.join(home,'app-1.0.8','Discord.exe'),target:updater,args:'--processStart "Discord.exe"'})}
  const store=slotsStore(home,app,shell,{platform:'win32'})
  await store.assign(0,shortcut)
  const [slot]=await store.describe()
  assert.equal(slot.icon,latest)
  assert.equal(read[0],latest)
  assert.equal(store.get(0).path,shortcut)
})

test('updating to the V2 wallpaper preserves the pre-theme Windows wallpaper',async t=>{
  const {home,screen,api,photo,wall:previousWall}=setup(t)
  const image=path.join(__dirname,'public','castle-v2.png')
  await previousWall.apply()
  const previousTheme=path.join(home,'Muhanseong-DSLR-16x9.png')
  screen.file=previousTheme
  const wall=wallpaper(home,image,api)
  await wall.apply()
  assert.equal(path.basename(screen.file),'Muhanseong-V2-16x9.png')
  assert.deepEqual(fs.readFileSync(screen.file),fs.readFileSync(image))
  const nightTheme=screen.file
  await wall.restore()
  assert.equal(screen.file,photo)
  for(const file of [previousTheme,nightTheme,path.join(home,'Muhanseong-castle-real.png')]){
    screen.file=file
    await assert.rejects(wall.apply(),/이전 배경 파일을 확인할 수 없습니다/)
    assert.equal(wall.hasBackup(),false)
  }
})

test('login startup registers the source shortcut and removes it on opt-out',t=>{
  const {startupShortcut,loginFlag}=require('./desktop/startup.cjs')
  const appData=temp(t)
  const root=path.join(appData,'source with spaces')
  fs.mkdirSync(path.join(root,'scripts'),{recursive:true})
  fs.writeFileSync(path.join(root,'scripts','dev.cjs'),'')
  let shortcut
  const shell={writeShortcutLink(file,operation,options){
    assert.equal(operation,'create')
    shortcut=options
    fs.writeFileSync(file,'shortcut')
    return true
  }}
  const startup=startupShortcut({appData,root,nodeExecutable:process.execPath,shell})
  assert.equal(startup.registered(),false)
  startup.set(true)
  assert.equal(startup.registered(),true)
  assert.equal(shortcut.target,process.execPath)
  assert.equal(shortcut.cwd,root)
  assert.equal(shortcut.args,'"'+path.join(root,'scripts','dev.cjs')+'" '+loginFlag)
  startup.set(false)
  assert.equal(startup.registered(),false)
  startup.set(false)
})

test('built source login shortcut starts Electron directly with the project path',t=>{
  const {startupShortcut,loginFlag}=require('./desktop/startup.cjs')
  const appData=temp(t)
  const root=path.join(appData,'source with spaces')
  let args
  const shell={writeShortcutLink(file,_operation,options){
    args=options.args
    fs.writeFileSync(file,'shortcut')
    return true
  }}
  const startup=startupShortcut({appData,root,appDirectory:root,executable:process.execPath,shell})
  startup.set(true)
  assert.equal(args,'"'+root+'" '+loginFlag)
  startup.set(false)
  assert.equal(startup.registered(),false)
})

test('slot descriptions share a snapshot until edited',async t=>{
  const home=temp(t)
  const store=openSlots(home)
  const first=store.describe()
  assert.equal(store.describe(),first)
  await first
  store.move(0,1)
  const second=store.describe()
  assert.notEqual(second,first)
  assert.equal((await second)[0].kind,'folders')
})

test('login keeps the user background and explicit wallpaper actions leave the dock visible',async t=>{
  const vm=require('node:vm')
  const {createRequire}=require('node:module')
  const {EventEmitter}=require('node:events')
  const source=path.join(__dirname,'desktop','main.cjs')
  const projectRequire=createRequire(source)
  const windows=[]
  const nativeCalls=[]
  const wallpaperCalls=[]
  let applied=false
  const timers=new Map()
  const app=new EventEmitter()
  const home=temp(t)
  Object.assign(app,{
    getPath:()=>home, setPath(){},setName(){},setAppUserModelId(){},
    whenReady:()=>Promise.resolve(),requestSingleInstanceLock:()=>true,
  })
  const effects=[]
  class Window extends EventEmitter{
    constructor(){
      super()
      this.webContents=Object.assign(new EventEmitter(),{mainFrame:{},setWindowOpenHandler(){},send(channel,value){if(channel==='music:effect')effects.push(value)}})
      windows.push(this)
    }
    loadFile(file){this.file=file;this.view='audio';return Promise.resolve()}
    loadURL(url){this.view=new URL(url).searchParams.get('view');this.webContents.mainFrame.url=url;return Promise.resolve()}
    show(){this.visible=true;this.emit('show')}
    showInactive(){this.show()}
    hide(){if(this.visible){this.visible=false;this.emit('hide')}}
    focus(){this.emit('focus')}
    isVisible(){return !!this.visible}
    isDestroyed(){return !!this.destroyed}
    isMinimized(){return false}
    isFocused(){return false}
    setBounds(){}
    setShape(){}
    getNativeWindowHandle(){return Buffer.alloc(8,1)}
    moveTop(){assert.fail('The dock must not be raised above other apps')}
    destroy(){this.destroyed=true;this.visible=false;this.emit('closed')}
  }
  let handler
  let tray
  class Tray extends EventEmitter{
    constructor(){super();tray=this}
    setToolTip(){}
    setContextMenu(){}
  }
  const electron={
    app,BrowserWindow:Window,Tray,Menu:{setApplicationMenu(){},buildFromTemplate(){}},
    dialog:{showErrorBox(_title,message){assert.fail(message)},showMessageBox:async()=>({response:0})},
    screen:{getCursorScreenPoint:()=>({x:0,y:0}),getPrimaryDisplay:()=>({workArea:{x:0,y:0,width:1920,height:1040}}),dipToScreenRect:(_win,bounds)=>bounds,on(){}},
    shell:{openPath:async()=>''},
    ipcMain:{on(){},handle(_name,callback){handler=callback}},
    nativeImage:{createFromPath:()=>({resize(){return this}})},
    protocol:{registerSchemesAsPrivileged(){},handle(){}},
    session:{defaultSession:{setPermissionRequestHandler(){}}},
  }
  vm.runInNewContext(fs.readFileSync(source,'utf8'),{
    __dirname:path.dirname(source), URL, console,
    process:{platform:'win32',env:{},argv:['--muhan-login'],pid:42},
    require:name=>{
      if(name==='electron')return electron
      if(name==='node:child_process')assert.fail('No foreground watcher should be started')
      const module=projectRequire(name)
      if(name==='./core.cjs')return {
        ...module,
        nativeCall:()=>async command=>{nativeCalls.push(command)},
        wallpaper:()=>({
          hasBackup:()=>applied,
          async apply(){wallpaperCalls.push('apply');applied=true},
          async restore(){wallpaperCalls.push('restore');applied=false},
        }),
      }
      return module
    },
    setInterval:()=>({unref(){}}),
    setTimeout:callback=>{const key={unref(){}};timers.set(key,callback);return key},
    clearTimeout:key=>timers.delete(key),
  })
  const request=(win,action,...args)=>handler({sender:win.webContents,senderFrame:win.webContents.mainFrame},action,...args)
  const expireHiddenWindows=()=>{for(const [key,callback] of timers){timers.delete(key);callback()}}
  await new Promise(setImmediate)
  assert.deepEqual(windows.map(win=>win.view),['dock','audio'])
  assert.deepEqual(wallpaperCalls,[])
  const [dock]=windows
  tray.emit('click')
  const settings=windows.at(-1)
  await request(dock,'ready')
  await request(settings,'ready')
  assert.equal(settings.isVisible(),true)
  assert.equal(dock.isVisible(),true)
  assert.deepEqual(nativeCalls,['place-dock'])
  const popup=windows.find(win=>win.view==='musicPanel')
  assert.ok(popup,'the dock loads the music panel in advance')
  await request(popup,'ready')
  assert.equal(popup.isVisible(),false)
  await request(dock,'musicPanel')
  assert.equal(popup.isVisible(),true)
  popup.emit('blur')
  assert.equal(popup.isVisible(),false)
  expireHiddenWindows()
  assert.equal(popup.isDestroyed(),false)
  await request(dock,'musicPanel')
  assert.equal(popup.isVisible(),true)
  assert.equal(windows.filter(win=>win.view==='musicPanel').length,1)
  const denied=await request(dock,'apply')
  assert.match(denied.error,/설정창/)
  await request(settings,'apply')
  await request(settings,'restore')
  assert.deepEqual(wallpaperCalls,['apply','restore'])
  assert.equal(dock.isVisible(),true)
  assert.equal((await request(settings,'read')).data.musicPlaying,true)
  await request(settings,'musicPlayback',true)
  assert.equal(windows.filter(win=>win.view==='audio').length,1)
  const player=windows.find(win=>win.view==='audio')
  assert.equal(player.view,'audio')
  assert.equal((await request(settings,'read')).data.musicPlaying,true)
  const initial=(await request(popup,'read')).data.appearance
  assert.equal(initial.musicVolume,5)
  assert.equal(initial.effectVolume,40)
  await request(popup,'appearance','effectVolume',33)
  await request(popup,'appearance','sound',true)
  const synced=(await request(settings,'read')).data.appearance
  assert.equal(synced.sound,true)
  assert.equal(synced.effectVolume,33)
  assert.equal(synced.musicVolume,5)
  const shortcut=path.join(home,'Demo.lnk')
  fs.writeFileSync(shortcut,'')
  assert.ok(!(await request(dock,'drop',3,shortcut,1)).error)
  assert.ok(!(await request(dock,'slot',3)).error)
  assert.deepEqual(effects,[33])
  await request(popup,'appearance','sound',false)
  assert.ok(!(await request(dock,'slot',3)).error)
  assert.deepEqual(effects,[33])
  await request(popup,'appearance','musicVolume',22)
  await request(popup,'musicPlayback',false)
  assert.equal((await request(settings,'read')).data.appearance.musicVolume,22)
  assert.equal((await request(settings,'read')).data.musicPlaying,false)
  assert.equal(player.isDestroyed(),false)
  popup.hide()
  await request(settings,'hide')
  expireHiddenWindows()
  assert.equal(settings.isDestroyed(),true)
  assert.equal(dock.isDestroyed(),false)
  await request(dock,'slot',1)
  const panel=windows.at(-1)
  assert.equal(panel.view,'panel')
  await request(panel,'ready')
  assert.equal(panel.isVisible(),true)
  assert.equal((await request(dock,'read')).data.panel,true)
  panel.emit('blur')
  expireHiddenWindows()
  assert.equal(panel.isDestroyed(),true)
  tray.emit('click')
  const reopened=windows.at(-1)
  assert.equal(reopened.view,'settings')
  await request(reopened,'ready')
  assert.equal(reopened.isVisible(),true)
  await request(reopened,'toggle')
  assert.equal(dock.isDestroyed(),true)
  assert.equal(popup.isDestroyed(),true)
  await request(reopened,'toggle')
  assert.equal(windows.at(-1).view,'dock')
  assert.notEqual(windows.at(-1),dock)
})

test('background music starts at 160 seconds, fades without changing the saved level, and resumes',()=>{
  const vm=require('node:vm')
  const file=path.join(__dirname,'public','music-player.js')
  const handlers={}
  let command
  let tick
  let seeks=0
  let time=0
  const audio={
    volume:0,paused:true,
    get currentTime(){return time},
    set currentTime(value){time=value;seeks++},
    addEventListener(name,fn){handlers[name]=fn},
    play(){this.paused=false;handlers.playing();return Promise.resolve()},
    pause(){this.paused=true;handlers.pause()},
  }
  vm.runInNewContext(fs.readFileSync(file,'utf8'),{
    document:{getElementById:()=>audio},
    window:{musicPlayer:{listen:handler=>{command=handler},listenEffect(){},fail:()=>assert.fail()}},
    requestAnimationFrame:fn=>{tick=fn;return 1},cancelAnimationFrame(){},
  })
  command({enabled:true,volume:15,revision:1})
  assert.equal(time,160)
  assert.equal(audio.volume,0)
  time=161.5;tick()
  assert.equal(audio.volume,.075)
  command({enabled:true,volume:30,revision:1})
  assert.equal(audio.volume,.15)
  command({enabled:false,volume:30,revision:2})
  command({enabled:true,volume:30,revision:3})
  assert.equal(seeks,1)
  time=163;tick()
  assert.equal(audio.volume,.3)
  time=0;handlers.playing()
  assert.equal(audio.volume,.3)
  assert.equal(seeks,1)
})

test('audio defaults migrate once and preserve customized levels',t=>{
  for(const [musicVolume,effectVolume,expected] of [[15,65,[5,40]],[12,54,[12,54]]]){
    const home=temp(t), config=openSlots(home).read()
    delete config.audioDefaultsV2
    config.appearance={...config.appearance,musicVolume,effectVolume}
    fs.writeFileSync(path.join(home,'slots.json'),JSON.stringify(config))
    const store=openSlots(home)
    const a=store.read().appearance
    assert.deepEqual([a.musicVolume,a.effectVolume],expected)
    store.appearance('musicVolume',15)
    store.appearance('effectVolume',65)
    const b=openSlots(home).read().appearance
    assert.deepEqual([b.musicVolume,b.effectVolume],[15,65])
  }
})
