// Original dry, plucked string cues. No samples or score from a film.
const fs=require('node:fs')
const path=require('node:path')
const rate=44100, tau=2*Math.PI
function cue(name,pitch,length){
  const N=Math.round(rate*length),out=new Float64Array(N)
  let seed=73913
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/2147483648-1)
  // A short plectrum scrape, then the inharmonic partials of a plucked string.
  function string(hz,start,level,decay) {
    const shape=[]
    for(let n=1;n<=30;n++){
      const freq=n*hz*Math.sqrt(1+.000105*n*n)
      const body=1+.82*Math.exp(-(((freq-510)/135)**2))+.34*Math.exp(-(((freq-1250)/440)**2))
      const amp=level*body*Math.sin(n*.23*Math.PI)*Math.cos(n*.043*Math.PI)/Math.pow(n,.97)
      shape.push([tau*freq,amp,decay*(2.9+n*.61),noise()*.19])
    }
    const k=Math.round(start*rate)
    for(let i=k;i<N;i++){
      const t=(i-k)/rate
      const shifted=t+.00067*(1-Math.exp(-t*52))+.000075*Math.sin(t*28)*(1-Math.exp(-t*5))
      let v=0
      for(const [w,a,d,p] of shape)v+=a*Math.exp(-d*t)*Math.sin(w*shifted+p)
      const buzz=level*.095*Math.exp(-t*14)*noise()*Math.max(0,Math.sin(t*hz*tau)-.15)
      const attack=level*Math.exp(-t*189)*(.25*noise()+.45*Math.sin(t*tau*740))
      out[i]+=(1-Math.exp(-t*1800))*(v+buzz+attack)
    }
  }
  string(pitch,.003,1,1)
  string(pitch*1.005,.009,.23,1.3)
  string(pitch*1.498,.019,.22,1.2)
  string(pitch/2,.008,.22,1.8)
  const dry=out.slice()
  for(const [ms,amp] of [[39,.11],[79,.063],[128,.038],[192,.024],[255,.016]]){
    const offset=Math.round(rate*ms/1000)
    for(let i=offset;i<N;i++)out[i]+=amp*dry[i-offset]
  }
  const b=Buffer.alloc(44+2*N)
  b.write('RIFF');b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8)
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(1,22)
  b.writeUInt32LE(rate,24);b.writeUInt32LE(2*rate,28)
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(2*N,40)
  const peak=out.reduce((p,v)=>Math.max(p,Math.abs(v)),0)
  for(let i=0;i<N;i++)b.writeInt16LE(Math.round(22500*out[i]/peak*Math.min(1,(N-i)/3800)),44+2*i)
  fs.writeFileSync(path.resolve(__dirname,'../public/'+name+'.wav'),b)
}
cue('strings',164.814,1.18)
cue('threshold',246.94,.76)
