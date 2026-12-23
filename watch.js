'use strict'
const fs=require('node:fs'),path=require('node:path')
const {git}=require('./git')

// A stream carries invalidations only. History remains the source of truth.
// Share subscriptions between windows and cap both streams and directory handles.
const groups=new Map()
let streams=0
const maxStreams=8,maxDirectories=512
const line=event=>JSON.stringify({event})+'\n'
function watch(dir,res){
  if(res.destroyed)return
  res.writeHead(200,{'Content-Type':'application/x-ndjson; charset=utf-8'})
  if(streams>=maxStreams)return res.end(line('fallback'))
  let group=groups.get(dir)
  if(!group){
    group=createGroup(dir)
    groups.set(dir,group)
  }
  streams++
  group.clients.add(res)
  res.once('close',()=>{
    streams--
    group.clients.delete(res)
    if(!group.clients.size)group.close()
  })
  if(group.ready)res.write(line('ready'))
}

function createGroup(dir){
  const group={clients:new Set(),ready:false,close}
  const handles=new Map()
  let stopped=false,busy=true,timer,dirty=false
  let pending=new Map(),privateRoot
  function write(value){
    for(const client of group.clients){
      if(!client.destroyed&&!client.write(value))client.destroy()
    }
  }
  const heartbeat=setInterval(()=>write('\n'),20000)
  heartbeat.unref()
  function close(){
    if(stopped)return
    stopped=true
    clearInterval(heartbeat)
    clearTimeout(timer)
    groups.delete(dir)
    for(const {watcher} of handles.values())watcher.close()
    handles.clear()
  }
  function fail(){
    if(stopped)return
    close()
    for(const client of group.clients)client.end(line('fallback'))
  }
  function forget(base){
    for(const [p,{watcher}] of handles){
      if(p!==base&&!p.startsWith(base+path.sep))continue
      handles.delete(p)
      watcher.close()
    }
  }
  // Watch directories, not files. Git replaces HEAD and loose refs by rename.
  // Only descend into ref namespaces; never recursively watch .git or a worktree.
  async function attach(base,kind){
    if(stopped)return
    const st=await fs.promises.lstat(base).catch(e=>{if(e.code!=='ENOENT')throw e})
    if(stopped)return
    const prev=handles.get(base)
    if(!st?.isDirectory()){
      if(kind==='root')throw Error('Missing Git metadata')
      if(prev)forget(base)
      return
    }
    if(prev?.ino===st.ino&&prev.dev===st.dev)return
    if(prev)forget(base)
    if(handles.size>=maxDirectories)throw Error('Watch limit')
    const watcher=fs.watch(base,{persistent:false},(event,name)=>{
      if(stopped||handles.get(base)?.watcher!==watcher)return
      if(!name||name!==path.basename(name)||name==='.'||name==='..')return fail()
      if(name.endsWith('.lock'))return
      let child=''
      if(kind==='root'){
        if(name==='HEAD'&&base!==privateRoot)return
        if(name==='refs'||name==='reftable')child=name
        else if(name==='commondir'||name===path.basename(base))return fail()
        else if(!['HEAD','packed-refs','config','config.worktree','shallow'].includes(name))return
      }else if(kind==='refs'){
        if(!['heads','remotes','tags'].includes(name))return
        child='tree'
      }else if(kind==='reftable'){
        if(name!=='tables.list')return
      }else if(event==='rename')child='tree'
      if(child){
        if(pending.size>=2048)return fail()
        pending.set(path.join(base,name),child)
      }
      dirty=true
      schedule()
    })
    handles.set(base,{watcher,ino:st.ino,dev:st.dev})
    watcher.on('error',()=>{if(handles.get(base)?.watcher===watcher)fail()})
    if(kind==='root'){
      await attach(path.join(base,'refs'),'refs')
      await attach(path.join(base,'reftable'),'reftable')
    }else if(kind==='refs'){
      for(const ref of ['heads','remotes','tags'])await attach(path.join(base,ref),'tree')
    }else if(kind==='tree'){
      const entries=await fs.promises.readdir(base,{withFileTypes:true})
      for(const entry of entries){
        if(entry.isDirectory()&&!entry.name.startsWith('.'))await attach(path.join(base,entry.name),'tree')
      }
    }
  }
  // Coalesce a Git transaction. Keep the first deadline even under a continuous
  // stream of updates. Reconcile only affected paths, not every ref at each push.
  function schedule(){
    if(!stopped&&!busy&&!timer&&dirty)timer=setTimeout(()=>flush().catch(fail),55)
  }
  async function flush(){
    timer=null
    busy=true
    dirty=false
    const queue=pending
    pending=new Map()
    for(const [base,kind] of queue)await attach(base,kind)
    if(!stopped)write(line('change'))
    busy=false
    schedule()
  }
  async function start(){
    const raw=await git(dir,['rev-parse','--absolute-git-dir','--path-format=absolute','--git-common-dir'])
    const roots=raw.trimEnd().split(/\r?\n/)
    if(roots.length!==2||!roots.every(p=>path.isAbsolute(p)))return fail()
    privateRoot=path.normalize(roots[0])
    for(const p of new Set([privateRoot,path.normalize(roots[1])]))await attach(p,'root')
    if(stopped)return
    group.ready=true
    write(line('ready'))
    busy=false
    schedule()
  }
  start().catch(fail)
  return group
}
module.exports={watch}
