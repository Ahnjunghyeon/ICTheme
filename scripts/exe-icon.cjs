const fs=require('node:fs')

async function embedIcon(executable,ico){
  const {NtExecutable,NtExecutableResource,Data,Resource}=await import('resedit')
  const exe=NtExecutable.from(fs.readFileSync(executable),{ignoreCert:true})
  const resources=NtExecutableResource.from(exe)
  const icons=Data.IconFile.from(fs.readFileSync(ico)).icons.map(entry=>entry.data)
  const existing=Resource.IconGroupEntry.fromEntries(resources.entries)
  const groups=existing.length?existing:[{id:1,lang:1033}]
  for(const {id,lang} of groups){
    Resource.IconGroupEntry.replaceIconsForResource(resources.entries,id,lang,icons)
  }
  resources.outputResource(exe)
  fs.writeFileSync(executable,Buffer.from(exe.generate()))
}

module.exports={embedIcon}
