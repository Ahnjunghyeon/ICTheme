const fs=require('node:fs')
const path=require('node:path')

const loginFlag='--muhan-login'

function startupShortcut({appData,root,executable,appDirectory,nodeExecutable,shell,icon}){
  const directory=path.join(appData,'Microsoft','Windows','Start Menu','Programs','Startup')
  const file=path.join(directory,'Muhanseong.lnk')
  const script=path.join(root,'scripts','dev.cjs')
  const registered=()=>fs.existsSync(file)
  function set(enabled){
    if(!enabled){
      fs.rmSync(file,{force:true})
      return
    }
    const target=executable||nodeExecutable
    if(!target||!path.isAbsolute(target)||!fs.existsSync(target)||(!executable&&!fs.existsSync(script))){
      throw Error('자동 실행 경로를 확인할 수 없습니다. 프로젝트 폴더에서 앱을 다시 실행해 주세요.')
    }
    fs.mkdirSync(directory,{recursive:true})
    let args=loginFlag
    if(appDirectory)args='"'+appDirectory+'" '+args
    if(!executable)args='"'+script+'" '+args
    const options={target,args,cwd:root,description:'무한성 창호 런처'}
    if(icon&&fs.existsSync(icon))Object.assign(options,{icon,iconIndex:0})
    if(!shell.writeShortcutLink(file,'create',options)||!registered()){
      throw Error('Windows 시작 폴더에 무한성 바로가기를 등록하지 못했습니다.')
    }
  }
  return {registered,set}
}

module.exports={loginFlag,startupShortcut}
