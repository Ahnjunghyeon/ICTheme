// Portable, offline design preview. Render the same components as the Electron app.
const fs=require('node:fs')
const path=require('node:path')
const {transformSync}=require('next/dist/compiled/babel/core')
const React=require('react')
const {renderToStaticMarkup:render}=require('react-dom/server')
const icons=require('lucide-react')
const root=path.join(__dirname,'..')
const {version}=require('../package.json')
const read=p=>fs.readFileSync(path.join(root,p),'utf8')
const data=(mime,contents)=>'data:'+mime+';base64,'+Buffer.from(contents).toString('base64')
const asset=(file,mime)=>data(mime,fs.readFileSync(path.join(root,'public',file)))
const icon=(name,color)=>data('image/svg+xml',render(React.createElement(icons[name],{color,strokeWidth:2.45})))
const demo=(label,name,color)=>({kind:'app',label,icon:icon(name,color)})
const state={appearance:{scale:100,transparency:0},profile:'10',panel:true,slots:[
  demo('브라우저','Globe','#88ecf4'),{kind:'folders',label:'빠른 폴더'},demo('코드 편집기','CodeXml','#9cd4ff'),
  demo('음악','Headphones','#adf983'),demo('대화','MessagesSquare','#ddd1ff'),demo('메모','NotebookPen','#fff0ac'),
  {kind:'settings',label:'무한성 설정'},{kind:'dir',label:'다운로드'}
]}
const temp=fs.mkdtempSync(path.join(root,'preview-build-'))
try{
  for(const name of ['sound','rooms','dock']){
    const {code}=transformSync(read('app/'+name+(name==='sound'?'.js':'.jsx')),{
      configFile:false,babelrc:false,
      presets:[[require('next/dist/compiled/babel/preset-react'),{runtime:'automatic'}]],
      plugins:[require('next/dist/compiled/babel/plugin-transform-modules-commonjs')]
    })
    fs.writeFileSync(path.join(temp,name+'.js'),code)
  }
  const {Rooms}=require(path.join(temp,'rooms.js'))
  const {Dock}=require(path.join(temp,'dock.js'))
  const html=read('scripts/preview.html')
    .replace('<!--rooms-->',()=>render(React.createElement(Rooms)))
    .replace('<!--dock-->',()=>render(React.createElement(Dock,{state})))
    .replace('/*theme*/',()=>read('app/globals.css').replace("url('/castle-night.jpg')","none")+'\n'+read('app/rooms.css'))
    .replaceAll('/biwa.svg',asset('biwa.svg','image/svg+xml'))
    .replaceAll('/rooms.webp',asset('rooms.webp','image/webp'))
    .replaceAll('/serif.otf',asset('serif.otf','font/otf'))
    .replaceAll('/castle-night.jpg',asset('castle-night.jpg','image/jpeg'))
    .replaceAll('/strings.wav',asset('strings.wav','audio/wav'))
    .replaceAll('/threshold.wav',asset('threshold.wav','audio/wav'))
    .replace('<!--notice-->',()=>'<template>'+read('NOTICE.txt').replaceAll('&','&amp;').replaceAll('<','&lt;')+'</template>')
  const out=path.join(root,'release','Muhanseong-'+version+'-Preview.html')
  fs.mkdirSync(path.dirname(out),{recursive:true})
  fs.writeFileSync(out,html)
  console.log(out)
}finally{fs.rmSync(temp,{recursive:true,force:true})}
