'use strict'
const {spawn}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {configure,start,token}=require('../server')
async function launch(opts={}){
 const folder=opts.folder||path.join(os.homedir(),'.git-grove')
 fs.mkdirSync(folder,{recursive:true,mode:0o700})
 const binary=opts.binary??path.join(__dirname,'..','native','GroveRail')
 const attached=process.platform==='darwin'&&!!binary&&fs.existsSync(binary)
 let child=null,stopping=false,last=''
 configure({...opts,folder,focus(id){last=id;if(child?.stdin.writable)child.stdin.write(id+'\n')}})
 const url=await start(opts.port??17643)
 const port=Number(new URL(url).port)
 const state=path.join(folder,'connection.json')
 fs.writeFileSync(state+'.new',JSON.stringify({token,port,attached}),{mode:0o600})
 fs.renameSync(state+'.new',state)
 function panel(){
   if(stopping||!attached)return
   const address=url.replace('127.0.0.1:'+port+'/','127.0.0.1:'+port+'/rail'+(last?'?repo='+last:''))
   child=spawn(fs.realpathSync(binary),[],{stdio:['pipe','ignore','ignore'],env:{HOME:os.homedir(),PATH:'/usr/bin:/bin',GROVE_LOCAL_URL:address}})
   child.stdin.on('error',()=>{})
   child.once('error',()=>{})
   child.once('close',()=>{child=null;if(!stopping)setTimeout(panel,6000)})
 }
 const quit=()=>{
   stopping=true;child?.stdin.end()
   try{if(JSON.parse(fs.readFileSync(state,'utf8')).token===token)fs.unlinkSync(state)}catch{}
   process.exit(0)
 }
 process.on('SIGTERM',quit);process.on('SIGINT',quit)
 panel()
 return {url,quit}
}
module.exports={launch}
if(require.main===module)launch().catch(e=>{console.error('Git Grove unavailable',e.code||'startup error');process.exitCode=1})
