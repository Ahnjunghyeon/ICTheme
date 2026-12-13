const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { promisify } = require('node:util')
const run = promisify(require('node:child_process').execFile)

function writeJson(file, data) {
  const temp=file+'.tmp'
  fs.writeFileSync(temp, JSON.stringify(data,null,2), {encoding:'utf8',flush:true})
  fs.renameSync(temp,file)
}
function readJson(file, fallback) {
  return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : fallback
}
function detect(release) {
  return Number(release.split('.')[2]) >= 22000 ? '11' : '10'
}
const {layout}=require('./appearance.cjs')
function index(i) {
  if (!Number.isInteger(i)||i<0||i>7) throw new Error('잘못된 칸입니다.')
  return i
}
function reorder(slots,a,b) {
  const next=slots.slice()
  next[index(a)]=slots[index(b)]
  next[b]=slots[a]
  return next
}
function parseInspect(raw){
  const [id,file,values,...details]=raw.replace(/\r/g,'').split('\n')
  // Older helpers also emit a registry hint. It does not describe the active wallpaper reliably.
  if(!id || !/^\d+ \d+ \d+ \d+(?: \d+)?$/.test(values??'')) throw new Error('Windows에서 원래 배경 정보를 읽지 못했습니다.')
  const [status,count,color,position]=values.split(' ').map(Number)
  if(count<1 || color>0xffffff || position>5) throw new Error('Windows에서 유효한 모니터와 배경 정보를 읽지 못했습니다.')
  const current={id,file,status,count,color,position}
  if ((status&2) && count===1 && details[0]) {
    if (!/^\d+ \d+ \d+$/.test(details[0])) throw new Error('Windows 슬라이드 쇼 설정 형식을 읽을 수 없습니다.')
    const [options,interval,length]=details[0].split(' ').map(Number)
    const paths=details.slice(1,-1)
    const slideshow={options,interval,position,paths}
    if (length!==paths.length || !validSlideshow(slideshow)) {
      throw new Error('Windows 슬라이드 쇼의 원본과 설정을 읽지 못했습니다.')
    }
    current.slideshow=slideshow
  }
  return current
}
function validSlideshow(slideshow) {
  if (!slideshow) return false
  const {options,interval,position,paths}=slideshow
  return (options===0 || options===1) && Number.isInteger(interval) && interval>=0 && interval<=0xffffffff &&
    Number.isInteger(position) && position>=0 && position<=5 && Array.isArray(paths) && paths.length>0 &&
    paths.every(file=>typeof file==='string' && path.isAbsolute(file) && !/[\x00-\x1f]/.test(file))
}
function nativeCall(binary) {
  return async (...args)=>{
    if(process.platform!=='win32') throw new Error('Windows에서만 바탕화면을 변경할 수 있습니다.')
    try {
      const result=await run(binary,args,{encoding:'utf8',windowsHide:true,timeout:20000,maxBuffer:8*1024*1024})
      return result.stdout
    } catch(err) {
      const detail=String(err.stderr||err.code||'').trim()
      const operations={inspect:'현재 배경 정보 읽기','restore-slideshow':'슬라이드 쇼 복구','place-dock':'런처의 바탕화면 연결'}
      const operation=operations[args[0]]||'Windows 배경 변경'
      const message=detail.includes('VERIFY_WALLPAPER')?'Windows에 배경 변경을 요청했지만 새 이미지가 적용됐는지 확인할 수 없습니다.':operation+'에 실패했습니다.'
      if(detail.includes('SLIDESHOW_READ'))throw new Error('Windows 슬라이드 쇼 원본을 읽을 수 없습니다. 원본 폴더나 드라이브의 연결을 확인해 주세요. ('+detail+')')
      throw new Error(message+(detail?' ('+detail+')':''))
    }
  }
}
const digest=file=>crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex')

function checkBackground(current) {
  if (current.status & 4) throw new Error('원격 세션에서 Windows가 배경 변경을 제한하고 있습니다. PC에서 직접 로그인한 뒤 적용해 주세요.')

  let message
  if (current.status & 2) {
    if (current.count>1) throw new Error('슬라이드 쇼가 여러 모니터에 연결되어 있습니다. 다른 모니터의 배경까지 바뀔 수 있어 현재 배치를 유지합니다.')
    if (!current.slideshow) throw new Error('슬라이드 쇼의 원본 정보를 읽을 수 없어 변경을 중단했습니다.')
  } else if (current.position === 5 && current.count > 1) {
    message = '배경이 여러 모니터에 걸쳐 있습니다. Windows 배경의 맞춤을 채우기로 바꾼 뒤 다시 적용해 주세요.'
  } else if (!current.file && current.count > 1) {
    message = '여러 모니터에서 단색 배경을 사용 중입니다. Windows 배경을 사진으로 선택한 뒤 다시 적용해 주세요.'
  }
  if (message) throw Object.assign(new Error(message), { openBackgroundSettings: true })
}

function wallpaper(home,image,invoke) {
  const record=path.join(home,'original.json')
  const targetName=path.basename(image)==='castle-v2.png'?'Muhanseong-V2-16x9.png':'Muhanseong-4K.jpg'
  const target=path.join(home,targetName)
  const themePaths=['Muhanseong-V2-16x9.png','Muhanseong-DSLR-16x9.png','Muhanseong-DSLR-5120.png','Muhanseong-Night-5120.png','Muhanseong-Night.jpg','Muhanseong-Night.png','Muhanseong-4K.jpg','Muhanseong-castle-real.png','Muhanseong-castle-wide.png']
    .map(file=>path.join(home,file).toLowerCase())
  function backup() {
    if(!fs.existsSync(record))return null
    const invalid=()=>new Error('이전 배경 기록이 손상되었습니다. 백업을 보존하고 변경을 중단합니다.')
    let item
    try {item=readJson(record,null)} catch {throw invalid()}
    if(!item||typeof item.id!=='string'||!item.id)throw invalid()
    if(item.kind==='slideshow'){
      if(!validSlideshow(item.slideshow))throw invalid()
      return item
    }
    if(typeof item.solid!=='boolean')throw invalid()
    if(item.solid){
      if(!Number.isInteger(item.color)||item.color<0||item.color>0xffffff)throw invalid()
    } else if(typeof item.file!=='string'||!path.isAbsolute(item.file)||
      !/^previous-[a-f0-9-]{36}\.[a-z0-9]{2,5}$/i.test(item.copy)||!/^[a-f0-9]{64}$/i.test(item.hash))throw invalid()
    return item
  }
  function hasBackup() { return fs.existsSync(record) }
  async function apply() {
    const current=parseInspect(await invoke('inspect'))
    let original=backup()
    if (original && original.id!==current.id) throw new Error('원래 모니터의 배경을 먼저 복구해 주세요.')
    checkBackground(current)
    if (current.slideshow && original && original.kind!=='slideshow') {
      throw new Error('이전 배경 복구 기록이 남아 있습니다. 기존 배경을 복구한 후 새 슬라이드 쇼에 테마를 적용해 주세요.')
    }
    if (!original && current.slideshow) {
      original={id:current.id,kind:'slideshow',slideshow:current.slideshow}
      writeJson(record,original)
    }
    if (!original) {
      const solid=!current.file
      if (!solid && themePaths.includes(path.resolve(current.file).toLowerCase())) throw new Error('이전 배경 파일을 확인할 수 없습니다. Windows에서 다른 사진을 선택해 주세요.')
      original={id:current.id,solid,file:current.file,color:current.color}
      if (!solid) {
        // Never let a later application overwrite a previous fallback used as wallpaper.
        const ext=path.extname(current.file)
        original.copy='previous-'+crypto.randomUUID()+(/^\.[a-z0-9]{2,5}$/i.test(ext)?ext:'.jpg')
        const copy=path.join(home,original.copy)
        try { fs.copyFileSync(current.file,copy); original.hash=digest(copy) }
        catch { throw new Error('현재 배경을 백업할 수 없어 적용을 중지했습니다. 원본 파일을 확인해 주세요.') }
      }
      writeJson(record,original)
    }
    if (!fs.existsSync(target)||digest(target)!==digest(image)) fs.copyFileSync(image,target)
    // Leave the complete backup in place even if Windows times out mid-change.
    await invoke('set',original.id,target)
  }
  async function restore() {
    const original=backup()
    if(!original) return
    if(original.kind==='slideshow'){
      const {options,interval,position,paths}=original.slideshow
      const list=path.join(home,'slideshow-'+crypto.randomUUID()+'.txt')
      try {
        fs.writeFileSync(list,paths.join('\n'),'utf16le')
        await invoke('restore-slideshow',original.id,list,String(options),String(interval),String(position))
      } finally {
        fs.rmSync(list,{force:true})
      }
      fs.unlinkSync(record)
      return
    }
    let fallback=false
    if(original.solid) await invoke('solid',original.id,String(original.color))
    else {
      const copy=path.join(home,path.basename(original.copy))
      try { fallback=digest(original.file)!==original.hash } catch { fallback=true }
      if(fallback && (!fs.existsSync(copy)||digest(copy)!==original.hash)) throw new Error('백업 사진을 찾을 수 없습니다. 원본 파일을 복구한 후 다시 시도해 주세요.')
      await invoke('set',original.id,fallback?copy:original.file)
    }
    fs.unlinkSync(record)
    if(!original.solid&&!fallback) {
      try { fs.unlinkSync(path.join(home,path.basename(original.copy))) } catch {}
    }
  }
  return {apply,restore,hasBackup}
}
module.exports={detect,layout,index,reorder,writeJson,readJson,nativeCall,parseInspect,wallpaper}
