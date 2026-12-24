'use strict'
const fs=require('node:fs'),path=require('node:path')
const {metadata,normalizeBranch}=require('./git')

// A stream carries invalidations only. History remains the source of truth.
// Share subscriptions between windows and cap both streams and directory handles.
const groups=new Map()
let streams=0
const maxStreams=8,maxDirectories=512
const line=event=>JSON.stringify({event})+'\n'
function watch(dir,res,ref){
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
  // On macOS, directory notifications can arrive in a later FSEvents batch.
  // Watch the selected tip and both main pointers. The directory watch stays authoritative
  // across checkout, packing, deletion and atomic file replacement.
  if(typeof ref==='string')watchTip(dir,res,ref)
  res.once('close',()=>{
    streams--
    group.clients.delete(res)
    if(!group.clients.size)group.close()
  })
  if(group.ready)res.write(line('ready'))
}

function watchTip(dir,res,initial){
  // A watcher follows an inode. Git atomically replaces refs, so a second
  // change can land between the notification and rearming the file watcher.
  // Check the selected path's metadata independently. No Git commands,
  // directory walks or object reads are needed on a quiet checkout.
  const implicit=!initial||initial==='HEAD'
  if(!implicit&&normalizeBranch(initial)!==initial)return
  const direct=new Map()
  let closed=false,busy=false,pending=false,timer,previous,common,head
  let activeUntil=Date.now()+2000,headMark='',ref=implicit?'':initial
  function detach(){
    for(const h of direct.values())h.close()
    direct.clear()
  }
  res.once('close',()=>{closed=true;clearTimeout(timer);detach()})
  function queue(delay){
    if(closed)return
    clearTimeout(timer)
    timer=setTimeout(sample,delay)
    timer.unref?.()
  }
  const stamp=async(file,maxBytes=Infinity)=>{
    const s=await fs.promises.lstat(file).catch(e=>{
      if(!['ENOENT','ENOTDIR'].includes(e.code))throw e
    })
    if(s&&(!s.isFile()||s.size>maxBytes))throw Error('Unexpected Git metadata')
    return s?[s.dev,s.ino,s.ctimeMs,s.mtimeMs,s.size].join(':'):''
  }
  async function arm(file){
    if(closed||direct.has(file)||process.platform!=='darwin')return
    try{
      if(await fs.promises.realpath(file)!==file||closed)return
      const current=fs.watch(file,{persistent:false},()=>{
        if(closed||direct.get(file)!==current)return
        release()
        if(busy)pending=true
        else queue(0)
      })
      function release(){
        if(direct.get(file)!==current)return
        direct.delete(file)
        current.close()
      }
      direct.set(file,current)
      current.once('error',release)
    }catch{} // Sampling still covers a replacement racing this watch.
  }
  async function sample(){
    if(closed||res.destroyed)return
    busy=true
    try{
      if(implicit){
        const next=await stamp(head,2048)
        if(next!==headMark){
          ref=''
          if(next){
            const text=(await fs.promises.readFile(head,'utf8')).trim()
            const name=text.startsWith('ref: ')?text.slice(5):''
            if(name&&normalizeBranch(name)===name)ref=name
          }
          headMark=next
        }
      }
      const file=ref?path.resolve(common,ref):null
      if(file&&!file.startsWith(common+path.sep))return
      // A remote update can move the cloud without touching HEAD. Check
      // only these shared files, deduplicating main when it is also active.
      const files=[...new Set([file,path.join(common,'refs/heads/main'),
        path.join(common,'refs/remotes/origin/main'),path.join(common,'refs/heads/master'),
        path.join(common,'refs/remotes/origin/master'),path.join(common,'packed-refs')].filter(Boolean))]
      const marks=await Promise.all(files.map(p=>stamp(p).catch(()=>'')))
      const next=headMark+'|'+marks.join('|')
      if(closed||res.destroyed)return
      if(next!==previous){
        detach()
        activeUntil=Date.now()+2000
        if(previous!==undefined&&!res.write(line('change')))return res.destroy()
        previous=next
      }
      if(process.platform==='darwin'){
        await Promise.all(files.map((p,i)=>marks[i]&&!direct.has(p)?arm(p):null))
      }
    }catch{
      // Directory notifications remain active for reftable, transient
      // metadata changes, unsupported filesystems and missing loose refs.
      detach()
    }finally{
      busy=false
      queue(pending?0:Date.now()<activeUntil?64:240)
      pending=false
    }
  }
  metadata(dir).then(async roots=>{
    common=await fs.promises.realpath(roots.common)
    head=path.join(roots.worktree,'HEAD')
    await sample()
  }).catch(()=>{})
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
    // macOS and Windows support native subtree notifications. Only recurse
    // into refs; the object store and working files can be much larger.
    const recursive=kind==='refs'&&(process.platform==='darwin'||process.platform==='win32')
    const watcher=fs.watch(base,{persistent:false,recursive},(event,name)=>{
      if(stopped||handles.get(base)?.watcher!==watcher)return
      if(!name||path.isAbsolute(name)||name==='.'||name==='..')return fail()
      if(!recursive&&name!==path.basename(name))return fail()
      if(name.endsWith('.lock'))return
      let child=''
      if(kind==='root'){
        if(name==='HEAD'&&base!==privateRoot)return
        if(name==='refs'||name==='reftable')child=name
        else if(name==='commondir'||name===path.basename(base))return fail()
        else if(!['HEAD','packed-refs','config','config.worktree','shallow'].includes(name))return
      }else if(kind==='refs'){
        if(!['heads','remotes','tags'].includes(name.split(path.sep,1)[0]))return
        if(!recursive)child='tree'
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
    }else if(kind==='refs'&&!recursive){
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
    if(!stopped&&!busy&&!timer&&dirty)timer=setTimeout(()=>flush().catch(fail),5)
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
    const {worktree,common}=await metadata(dir)
    privateRoot=worktree
    for(const p of new Set([worktree,common]))await attach(p,'root')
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
