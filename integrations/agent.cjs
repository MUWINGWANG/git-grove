#!/usr/bin/env node
'use strict'
// Optional local editor / foreground-prompt bridge. It does not launch an
// application, execute Git, persist hook payloads, or send model output.
const http=require('node:http'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {createHash}=require('node:crypto')
function folders(){
  const home=os.homedir()
  const base=process.platform==='darwin'?path.join(home,'Library','Application Support'):
    process.platform==='win32'?process.env.APPDATA||path.join(home,'AppData','Roaming'):
    process.env.XDG_CONFIG_HOME||path.join(home,'.config')
  return [path.join(base,'Git Grove'),path.join(base,'Git Grove','projects'),
    path.join(base,'git-grove','projects'),path.join(home,'.git-grove')]
}
function eventFor(source,input){
  if(!input||!['cursor','claude-code','codex'].includes(source))return null
  const cursor=source==='cursor'
  if(input.hook_event_name!==(cursor?'beforeSubmitPrompt':'UserPromptSubmit'))return null
  const id=cursor?input.conversation_id:input.session_id
  const cwd=cursor?(input.workspace_roots?.length===1&&input.workspace_roots[0]):input.cwd
  if(typeof id!=='string'||!id||id.length>256||typeof cwd!=='string'||!path.isAbsolute(cwd))return null
  const scope=createHash('sha256').update(source+'\0'+id).digest('hex').slice(0,24)
  return {source,cwd,scope}
}
async function deliver(event,locations=folders()){
  if(!event)return false
  for(const dir of locations){
    try{
      const file=path.join(dir,'bridge.json')
      const stat=await fs.promises.lstat(file)
      if(!stat.isFile()||stat.size>512)continue
      const {key,port}=JSON.parse(await fs.promises.readFile(file,'utf8'))
      if(!Number.isInteger(port)||port<1||port>65535||!/^[a-f0-9]{64}$/.test(key))continue
      const accepted=await new Promise(resolve=>{
        const req=http.request({hostname:'127.0.0.1',port,path:'/agent',method:'POST',agent:false,
          headers:{'Content-Type':'application/json','X-Grove-Bridge':key}},res=>{
            res.resume()
            resolve(res.statusCode===204)
          })
        req.on('error',()=>resolve(false))
        req.setTimeout(450,()=>req.destroy())
        req.end(JSON.stringify(event))
      })
      if(accepted)return true
    }catch{}
  }
  return false
}
async function main(source){
  const chunks=[]
  let size=0
  for await(const chunk of process.stdin){
    size+=chunk.length
    if(size>1024*1024)return
    chunks.push(chunk)
  }
  const input=JSON.parse(Buffer.concat(chunks).toString('utf8'))
  await deliver(eventFor(source,input))
}
module.exports={eventFor,deliver}
if(require.main===module){
  const source=process.argv[2]
  main(source).catch(()=>{}).finally(()=>{
    if(source==='cursor')process.stdout.write('{"continue":true}\n')
  })
}
