const path=require('node:path')
const fs=require('node:fs')
const {index,reorder,readJson,writeJson}=require('./core.cjs')
const {normalize,patch}=require('./appearance.cjs')
const supported=['.lnk','.exe']
const exists=file=>fs.promises.stat(file).then(s=>s.isFile()||s.isDirectory(),()=>false)

function slotsStore(home,app,shell,{platform=process.platform,resourceIcon}={}) {
  const file=path.join(home,'slots.json')
  const system=process.env.SystemRoot || 'C:\\Windows'
  const pf=process.env.ProgramFiles || 'C:\\Program Files'
  const pf86=process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)'
  const roaming=app.getPath('appData')
  function first(name,...paths){
    const dest=paths.find(p=>fs.existsSync(p))
    return dest?{kind:'app',path:dest,label:name}:null
  }
  const defaults=()=>[
    first('Microsoft Edge',path.join(pf86,'Microsoft/Edge/Application/msedge.exe'),path.join(pf,'Microsoft/Edge/Application/msedge.exe')),
    {kind:'folders',label:'빠른 폴더'},
    null,
    first('Spotify',path.join(roaming,'Spotify/Spotify.exe')) || first('Chrome',path.join(pf,'Google/Chrome/Application/chrome.exe'),path.join(pf86,'Google/Chrome/Application/chrome.exe')),
    first('Discord',path.join(roaming,'Microsoft/Windows/Start Menu/Programs/Discord Inc/Discord.lnk')) || first('계산기',path.join(system,'System32/calc.exe')),
    first('메모장',path.join(system,'System32/notepad.exe')),
    {kind:'settings',label:'무한성 설정'},
    {kind:'dir',label:'다운로드',path:app.getPath('downloads')}
  ]
  const history=[]
  function valid(item) {
    if(item===null) return true
    if(!item||typeof item.label!=='string')return false
    if(['settings','folders'].includes(item.kind))return !item.path
    if(typeof item.path!=='string'||!path.isAbsolute(item.path))return false
    return item.kind==='dir'||(item.kind==='app'&&supported.includes(path.extname(item.path).toLowerCase()))
  }
  let config, recovery=null
  if(fs.existsSync(file)){
    try {
      config=readJson(file,null)
      if(!Array.isArray(config?.slots)||config.slots.length!==8||
        !config.slots.every(valid)||config.slots.filter(s=>s?.kind==='folders').length!==1||
        !['auto','10','11'].includes(config.profile)||typeof config.visible!=='boolean')
        throw new SyntaxError('Invalid slots')
    } catch(e) {
      if(!(e instanceof SyntaxError))throw e
      recovery=path.join(home,'slots-damaged-'+Date.now()+'.json')
      fs.copyFileSync(file,recovery,fs.constants.COPYFILE_EXCL)
      config=null
    }
  }
  if(!config)config={profile:'auto',visible:true,slots:defaults()}
  if(!config.audioDefaultsV2){
    const old=config.appearance
    config.appearance=normalize(old)
    if(old?.musicVolume===15 && old?.effectVolume===65){
      config.appearance.musicVolume=normalize().musicVolume
      config.appearance.effectVolume=normalize().effectVolume
    }
    config.audioDefaultsV2=true
    writeJson(file,config)
  }
  config.appearance=normalize(config.appearance)
  function appearance(key,value){
    const appearance=patch(config.appearance,key,value)
    if(JSON.stringify(appearance)!==JSON.stringify(config.appearance))save({appearance})
  }
  function undo(){
    if(!history.length)return
    save({slots:history.at(-1)},false)
    history.pop()
  }
  function toggle(){save({visible:!config.visible})}
  function save(change,record=true) {
    const next={...config,...change}
    writeJson(file,next)
    if(record&&change.slots&&JSON.stringify(change.slots)!==JSON.stringify(config.slots)){
      history.push(config.slots)
      if(history.length>10)history.shift()
    }
    config=next
  }
  function get(i) {return config.slots[index(i)]}
  function replace(i,v) {
    const slots=config.slots.slice()
    if(get(i)?.kind==='folders') throw Error('빠른 폴더 칸은 다른 칸으로 옮길 수 있습니다.')
    slots[i]=v
    save({slots})
  }
  async function assign(i,dest){
    if(typeof dest!=='string'||!path.isAbsolute(dest)||!(await exists(dest))) throw Error('이 파일을 찾을 수 없습니다.')
    const dir=(await fs.promises.stat(dest)).isDirectory()
    const ext=path.extname(dest)
    if(!dir&&!supported.includes(ext.toLowerCase())) throw Error('바로가기(.lnk), 실행 파일(.exe), 폴더를 등록해 주세요.')
    const label=(dir?path.basename(dest):path.basename(dest,ext))||dest
    cache.delete(dest)
    replace(i,{kind:dir?'dir':'app',path:dest,label})
  }
  async function missing(slot) {
    if(!slot?.path) return false
    const info=await fs.promises.stat(slot.path).catch(()=>null)
    if(!info || (slot.kind==='dir'?!info.isDirectory():!info.isFile())) return true
    const link=shortcut(slot.path)
    const target=shortcutPath(link?.target)
    // Let Windows handle namespace shortcuts and links without a local file target.
    if(slot.kind==='app'&&target&&/^[a-z]:[\\/]/i.test(target)&&!target.includes('%')) return !(await exists(target))
    return false
  }
  function shortcut(file){
    if(platform==='win32'&&path.extname(file).toLowerCase()==='.lnk'){
      try{return shell.readShortcutLink(file)}catch{}
    }
  }
  function shortcutPath(value){
    if(!value)return ''
    return path.normalize(value.trim().replace(/^"(.*)"$/,'$1').replace(/%([^%]+)%/g,(token,name)=>process.env[name]??token))
  }
  async function discordExecutable(link,target){
    if(!link||!target||path.basename(target).toLowerCase()!=='update.exe')return ''
    const discord=link.args?.match(/(?:^|\s)--processStart(?:\s+|=)"?(Discord(?:PTB|Canary)?\.exe)"?(?:\s|$)/i)?.[1]
    if(!discord)return ''
    const root=path.dirname(target)
    const entries=await fs.promises.readdir(root,{withFileTypes:true}).catch(()=>[])
    const versions=entries.filter(entry=>entry.isDirectory()&&/^app-\d/i.test(entry.name))
      .sort((a,b)=>b.name.localeCompare(a.name,undefined,{numeric:true}))
    for(const entry of versions){
      const file=path.join(root,entry.name,discord)
      if(await exists(file))return file
    }
    return ''
  }
  async function resolveIcon(item){
    const link=shortcut(item.path)
    const target=shortcutPath(link?.target)
    const explicit=shortcutPath(link?.icon)
    if(explicit&&path.isAbsolute(explicit)&&await exists(explicit)&&resourceIcon){
      try{
        const image=await resourceIcon(explicit,link.iconIndex??0)
        if(image&&!image.isEmpty())return image
      }catch{}
    }
    const executable=await discordExecutable(link,target)
    for(const file of new Set([executable,target,item.path])){
      if(!file||!path.isAbsolute(file)||!(await exists(file)))continue
      try{
        const image=await app.getFileIcon(file,{size:'large'})
        if(!image.isEmpty())return image
      }catch{}
    }
    return null
  }
  const cache=new Map()
  let snapshot
  function describeSlots(){
    const slots=config.slots
    if(snapshot?.slots===slots&&Date.now()<snapshot.expires)return snapshot.result
    const result=Promise.all(slots.map(describe))
    snapshot={slots,result,expires:Date.now()+30000}
    return result
  }
  async function describe(item){
    if(!item) return null
    const {kind,label}=item
    const lost=await missing(item)
    let icon=null
    if(!lost&&item.path&&kind==='app'){
      icon=cache.get(item.path)
      if(!cache.has(item.path)) {
        try{
          const img=await resolveIcon(item)
          if(img){
            icon=img.resize({width:72,height:72,quality:'best'}).toDataURL()
          }
        }catch{}
        cache.set(item.path,icon)
        if(cache.size>16)cache.delete(cache.keys().next().value)
      }
    }else if(lost){
      cache.delete(item.path)
    }
    return {kind,label,missing:lost,icon}
  }
  return {get,assign,appearance,missing,recovery,undo,toggle,canUndo:()=>history.length>0,clear:i=>replace(i,null),save,
    read:()=>config,describe:describeSlots,
    move:(a,b)=>save({slots:reorder(config.slots,a,b)})}
}
module.exports={slotsStore}
