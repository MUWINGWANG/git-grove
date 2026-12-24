'use strict'
const path=require('node:path')
const fs=require('node:fs')
const {createLookup,supported,normalizeBranch}=require('./agent-sources')

const key=value=>typeof value==='string'&&/^[0-9a-f]{24}$/.test(value)

// A single native panel follows the foreground window. Bindings are indexed by
// opaque chat IDs. Window-only links expire with this process, because the OS
// can recycle handles. Raw window titles and session IDs are never saved.
function createFollower({folder,emit,project,lookup,projects,watch=true}){
  lookup??=createLookup({projects})
  const config=path.join(folder,'follow.json')
  const links=new Map(),windows=new Map()
  let enabled=true,frame=null,selection,active=true,sequence=0,closed=false,timer,last=''
  const watched=new Map()
  let signal,pendingEditor,loading,resolving,dirty=false
  try{
    if(fs.statSync(config).size<512*1024){
      const state=JSON.parse(fs.readFileSync(config,'utf8'))
      enabled=state.enabled!==false
      for(const [scope,saved] of Object.entries(state.links||{}).slice(-256)){
        if(key(scope)&&key(saved?.repo))links.set(scope,{repo:saved.repo,branch:normalizeBranch(saved.branch)})
      }
    }
  }catch{}
  function save(){
    fs.mkdirSync(folder,{recursive:true,mode:0o700})
    const next=config+'.'+process.pid+'.tmp'
    fs.writeFileSync(next,JSON.stringify({enabled,links:Object.fromEntries(links)})+'\n',{mode:0o600})
    fs.renameSync(next,config)
  }
  function send(value,force=false){
    const data=JSON.stringify(value)
    if(closed||(!force&&data===last))return
    last=data
    emit(value)
  }
  function schedule(delay=45){
    if(closed||timer||!active||!enabled)return
    timer=setTimeout(()=>{
      timer=null
      // Metadata may be written continuously. Finish one selection before
      // rechecking it. A different foreground title still takes priority.
      if(resolving){dirty=true;return}
      refresh()
    },delay)
    timer.unref?.()
  }
  function observe(files=[]){
    if(!watch)return
    const wanted=new Set(files.slice(0,12))
    for(const [file,stop] of watched)if(!wanted.has(file)){
      stop()
      watched.delete(file)
    }
    for(const file of wanted)if(!watched.has(file)){
      // The parent survives atomic WAL replacement. Only react to the
      // selected metadata file, or to a live session appearing / closing.
      const sessions=path.basename(file)==='sessions'
      const parent=sessions?file:path.dirname(file)
      const name=path.basename(file)
      const journal=name.endsWith('-wal')
      const changed=()=>schedule(journal?16:24)
      let stream,direct,stopped=false
      // Directory events for writes to an already open WAL can be delayed
      // or merged. Watch that file on macOS and rearm on atomic replacement.
      function arm(){
        if(stopped||direct||!journal||process.platform!=='darwin')return
        try{
          if(!fs.lstatSync(file,{throwIfNoEntry:false})?.isFile())return
          const handle=direct=fs.watch(file,{persistent:false},event=>{
            if(stopped||direct!==handle)return
            if(event==='rename'){handle.close();direct=null}
            changed()
          })
          handle.on('error',()=>{handle.close();if(direct===handle)direct=null})
        }catch{}
      }
      arm()
      try{
        stream=fs.watch(parent,{persistent:false},(_,entry)=>{
          if(!entry||(sessions?/^\d+\.json$/.test(entry):entry===name)){arm();changed()}
        })
        stream.on('error',()=>{stream.close();changed()})
      }catch{}
      // Retain a slow safety check for shared drives and lost kernel events.
      const cb=(now,then)=>{
        if(now.ino!==then.ino){direct?.close();direct=null}
        if(now.mtimeMs!==then.mtimeMs||now.size!==then.size||now.ino!==then.ino){arm();changed()}
      }
      fs.watchFile(file,{persistent:false,interval:journal?180:stream?2000:340},cb)
      watched.set(file,()=>{stopped=true;direct?.close();stream?.close();fs.unwatchFile(file,cb)})
    }
  }
  async function refresh(force=false){
    const turn=resolving=++sequence
    dirty=false
    try{await resolveFrame(force,turn)}
    finally{
      if(resolving===turn){
        resolving=null
        if(dirty)schedule(0)
      }
    }
  }
  async function resolveFrame(force,turn){
    clearTimeout(loading)
    if(!enabled){observe();send({enabled:false},force);return}
    if(!frame||closed||!active)return
    if(!selection&&last){
      loading=setTimeout(()=>{
        if(turn===sequence&&!closed)send({enabled:true,source:frame.app,kind:'pending',reason:'loading'})
      },100)
      loading.unref?.()
    }
    let item
    try{item=await lookup.resolve(frame,signal)}catch{}
    if(turn!==sequence||closed)return
    if(!item){
      clearTimeout(loading)
      send({enabled:true,source:frame.app,kind:'unknown',reason:'unknown'},force)
      return
    }
    observe(item.files)
    const {scope,source,kind}=item
    const binding=(kind==='chat'?links:windows).get(scope)
    const base={enabled:true,source,kind,scope,bound:!!binding}
    let target
    if(binding||item.cwd)try{target=await project(binding||{cwd:item.cwd,executionFolders:item.executionFolders})}catch{}
    if(turn!==sequence||closed)return
    clearTimeout(loading)
    selection=base
    if(target){
      // A recorded branch belongs to the original checkout only. Let Git
      // supply the current HEAD in a linked worktree or another project.
      const branch=binding?binding.branch:(target.linked||target.useHead)?'':normalizeBranch(item.branch)
      send({...base,project:target.project,workspace:target.workspace,branch},force)
    }else{
      send({...base,reason:binding?'missing':item.reason||'missing'},force)
    }
  }
  function focus(value,force=false){
    if(closed)return
    if(!value||value.active===false||!supported.has(value.app)){
      sequence++
      clearTimeout(loading)
      active=false
      observe()
      clearTimeout(timer);timer=null
      return
    }
    const next={app:value.app,window:String(value.window??'').slice(0,64),pid:Number(value.pid)||0,
      title:typeof value.title==='string'?value.title.slice(0,1024):'',permission:value.permission!==false}
    const same=frame&&next.app===frame.app&&next.window===frame.window&&next.pid===frame.pid
    if(!force&&active&&same&&frame.title===next.title&&frame.permission===next.permission)return
    // The old selection may have scheduled an update just before a click.
    // It must not supersede a new foreground lookup.
    clearTimeout(timer);timer=null
    if(!same||frame.title!==next.title){
      selection=undefined
      if(!same||!signal?.editor)signal=undefined
    }
    // An editor focus event can precede the next native window sample.
    if(pendingEditor?.event.source===next.app&&Date.now()-pendingEditor.at<900)signal=pendingEditor.event
    pendingEditor=undefined
    // The user may have inspected a different branch manually before
    // leaving the agent. Reassert this chat once on foreground return.
    const resumed=!active
    frame=next
    active=true
    return refresh(force||resumed)
  }
  function report(event){
    if(!enabled||closed)return
    if(event?.editor)pendingEditor={at:Date.now(),event}
    if(!active||!frame)return
    const app=event?.source
    const matches=event?.editor?app===frame.app:
      app===frame.app||app==='claude-code'&&['terminal','claude','cursor','vscode','windsurf','trae','antigravity'].includes(frame.app)||
      app==='codex'&&frame.app==='terminal'
    if(!matches)return
    signal=event
    return refresh()
  }
  async function command(msg){
    if(closed||!msg)return
    if(msg.follow==='on'||msg.follow==='off'){
      enabled=msg.follow==='on'
      if(!enabled){signal=undefined;selection=undefined;pendingEditor=undefined}
      save()
      return refresh(true)
    }
    if(!enabled||!key(msg.scope)||msg.scope!==selection?.scope)return
    const store=selection.kind==='chat'?links:windows
    if(msg.follow==='bind'&&key(msg.repo)){
      const branch=normalizeBranch(msg.branch)
      if(msg.branch&&!branch)return
      const ticket=sequence
      const known=await project({repo:msg.repo}).catch(()=>null)
      if(!known||ticket!==sequence||closed)return
      if(store.size>=256)store.delete(store.keys().next().value)
      store.set(msg.scope,{repo:msg.repo,branch})
    }else if(msg.follow==='unbind')store.delete(msg.scope)
    else return
    if(store===links)save()
    return refresh(true)
  }
  function close(){
    closed=true;sequence++
    observe()
    clearTimeout(timer)
    clearTimeout(loading)
    frame=signal=selection=pendingEditor=null
  }
  function status(){
    // Diagnostics deliberately exclude paths, labels, IDs and branch names.
    const state=last?JSON.parse(last):{}
    return {enabled,active:!!(active&&frame),kind:state.kind||'idle',matched:!!state.project,reason:state.reason||''}
  }
  return {focus,command,report,close,refresh,status}
}
module.exports={createFollower}
