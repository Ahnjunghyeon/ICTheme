const {spawn}=require('node:child_process')
const net=require('node:net')
const electron=require('electron')
const host='127.0.0.1'
let next,desktop,closing=false
const running=child=>child&&child.exitCode===null&&child.signalCode===null
function stopNext(){
  if(running(next))next.kill()
}
const stop=(code=0)=>{
  if(closing) return
  closing=true
  process.exitCode=code
  if(running(desktop)){
    // Wait for Electron's before-quit handler instead of terminating it mid-restore.
    if(desktop.stdin.writable) desktop.stdin.end('quit\n')
  }else stopNext()
}
process.on('SIGINT',()=>stop())
process.on('SIGTERM',()=>stop())
async function start() {
  const server=net.createServer()
  const port=await new Promise((ok,fail)=>server.on('error',fail).listen(0,host,()=>{
    const port=server.address().port
    server.close(()=>ok(port))
  }))
  if(closing)return
  const url='http://'+host+':'+port
  next=spawn(process.execPath,[require.resolve('next/dist/bin/next'),'dev','--webpack','--hostname',host,'--port',String(port)],{stdio:'inherit',env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'}})
  next.on('exit',n=>stop(n??1))
  next.on('error',e=>{console.error(e);stop(1)})
  for(let i=0;i<160&&!closing;i++){
    let res
    try {res=await fetch(url,{signal:AbortSignal.timeout(60000)})}catch{}
    if(res) {
      await res.text()
      if(closing)return
      if(!res.ok) throw Error('Next.js '+res.status)
      const env={...process.env,MUHAN_DEV_URL:url,MUHAN_DEV_QUIT_STDIN:'1',MUHAN_DEV_NODE:process.execPath}
      const args=['.']
      if(process.argv?.includes('--muhan-login'))args.push('--muhan-login')
      delete env.ELECTRON_RUN_AS_NODE
      desktop=spawn(electron,args,{stdio:['pipe','inherit','inherit'],env})
      desktop.stdin.on('error',error=>{if(error.code!=='EPIPE')console.error(error)})
      desktop.on('error',e=>{console.error(e);desktop=null;stop(1);stopNext()})
      desktop.on('exit',n=>{desktop=null;stop(n??0);stopNext()})
      return
    }
    await new Promise(r=>setTimeout(r,250))
  }
  if(!closing) throw Error('Next.js startup timeout')
}
start().catch(e=>{console.error(e);stop(1)})
