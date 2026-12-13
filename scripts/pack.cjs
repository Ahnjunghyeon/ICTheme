const fs=require('node:fs')
const path=require('node:path')
const {spawnSync}=require('node:child_process')
const crypto=require('node:crypto')
const unzip=require('extract-zip')
const pkg=require('../package.json')
const {embedIcon}=require('./exe-icon.cjs')
const root=path.resolve(__dirname,'..')
const dist=path.join(root,'release')
const stage=path.join(dist,'win-x64')
const target=path.join(stage,'resources','app')
const cp=(a,b)=>fs.cpSync(a,b,{recursive:true})
function listDeletes() {
  const body=[]
  function visit(dir){
    for (const ent of fs.readdirSync(dir,{withFileTypes:true})) {
      const file=path.join(dir,ent.name)
      const winPath='$INSTDIR\\'+path.relative(stage,file).replaceAll('/','\\').replaceAll('$',()=> '$$')
      if(ent.isDirectory()) {visit(file);body.push('RMDir "'+winPath+'"')}
      else body.push('Delete "'+winPath+'"')
    }
  }
  visit(stage)
  fs.writeFileSync(path.join(dist,'files.nsh'),body.join('\r\n'))
}
async function run() {
  const {downloadArtifact}=await import('@electron/get')
  const version=pkg.devDependencies.electron
  const file=process.env.CASTLE_ELECTRON_ZIP||await downloadArtifact({version,artifactName:'electron',platform:'win32',arch:'x64'})
  const expected=JSON.parse(fs.readFileSync(path.join(root,'node_modules/electron/checksums.json'),'utf8'))['electron-v'+version+'-win32-x64.zip']
  if(!expected||expected!==crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex'))throw Error('Electron checksum mismatch')
  fs.rmSync(stage,{recursive:true,force:true})
  fs.mkdirSync(stage,{recursive:true})
  await unzip(file,{dir:stage})
  fs.rmSync(path.join(stage,'resources/default_app.asar'),{force:true})
  const exe=path.join(stage,'Muhanseong.exe')
  fs.renameSync(path.join(stage,'electron.exe'),exe)
  await embedIcon(exe,path.join(root,'public','mon.ico'))
  for(const filename of fs.readdirSync(path.join(stage,'locales'))) {
    if(!/^(ko|en-US)\.pak$/.test(filename))fs.unlinkSync(path.join(stage,'locales',filename))
  }
  for (const name of ['desktop','out','native/CastleHost.exe'])cp(path.join(root,name),path.join(target,name))
  const {name,productName,version:appVersion,main}=pkg
  fs.writeFileSync(path.join(target,'package.json'),JSON.stringify({name,productName,version:appVersion,main}))
  if(fs.existsSync('NOTICE.txt'))cp('NOTICE.txt',path.join(target,'NOTICE.txt'))
  console.log('Windows executable folder ready in '+stage)
  if(process.argv.includes('--portable'))return
  listDeletes()
  const nsis=process.env.MAKENSIS||'makensis'
  const prefix=process.platform==='win32'?'/':'-'
  const ex=spawnSync(nsis,[prefix+'V2',prefix+'NOCD',prefix+'DAPPVERSION='+appVersion,'scripts/setup.nsi'],{cwd:root,stdio:'inherit'})
  if(ex.error?.code==='ENOENT'){
    throw Error('NSIS의 makensis를 찾을 수 없습니다. 설치 파일은 NSIS 경로를 설정한 뒤 다시 빌드하세요. 실행 폴더는 release/win-x64에 생성되었습니다.')
  }
  if(ex.error)throw ex.error
  if(ex.status)throw Error('Installer build failed '+ex.status)
  console.log('Windows installer ready in '+dist)
}
run().catch(e=>{console.error(e);process.exitCode=1})
