'use strict'
const fs=require('node:fs'),path=require('node:path')
const root=path.resolve('review','git-grove-plugins')
const dst=path.join(root,'plugins','git-grove')
const meta=path.join(root,'.agents','plugins')
fs.mkdirSync(meta,{recursive:true})
const marketplace={name:'git-grove-local',interface:{displayName:'Git Grove'},plugins:[{name:'git-grove',source:{source:'local',path:'./plugins/git-grove'},policy:{installation:'AVAILABLE',authentication:'ON_INSTALL'},category:'Developer Tools'}]}
fs.writeFileSync(path.join(meta,'marketplace.json'),JSON.stringify(marketplace,null,2)+'\n')
for(const file of ['.codex-plugin/plugin.json','skills/git-grove/SKILL.md','scripts/open.js','scripts/rail-host.js','server.js','watch.js','fetch.js','agent-sources.js','follow.js','quick.js','git.js','native/Attach.swift','web/index.html','web/app.js','web/graph.js','web/grove.svg','web/style.css','web/rail.js','web/hover.js','web/follow.js','web/rail.css','LICENSE']){
 const to=path.join(dst,file)
 fs.mkdirSync(path.dirname(to),{recursive:true})
 fs.copyFileSync(path.resolve(file),to)
}
if(process.platform==='darwin'){
 const {execFileSync}=require('node:child_process')
 const binary=path.join(dst,'native','GroveRail')
 execFileSync('swiftc',['-O','-gnone','-target',process.arch==='arm64'?'arm64-apple-macosx13.0':'x86_64-apple-macosx13.0','native/Attach.swift','-o',binary])
 execFileSync('codesign',['--force','--sign','-',binary],{stdio:'ignore'})
 execFileSync(binary,['--test-placement'])
}
console.log('Prepared local plugin marketplace')
