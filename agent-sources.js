'use strict'
// These adapters are local, best-effort metadata readers. If a client changes
// its schema, use an explicit workspace / link. Never fall back to scanning
// messages, terminal output, notification history or the most recent thread.
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {fileURLToPath}=require('node:url')
const {digest,normalizeBranch}=require('./git')
const editors=new Set(['cursor','vscode','windsurf','trae','zed','antigravity'])
const supported=new Set([...editors,'codex','chatgpt','claude','terminal'])
const local=p=>typeof p==='string'&&p.length<4096&&path.isAbsolute(p)&&!/^[/\\]{2}|[\0\r\n]/.test(p)&&
  (process.platform!=='win32'||/^[a-z]:[\\/]/i.test(p))
const comparable=s=>s.trim().normalize('NFC').toLowerCase()
function matchWorkspace(title,dirs){
  const labels=title.split(/\s+(?:[-–—·•|]|»|::)\s+/).map(s=>comparable(s.replace(/^[●•◉]\s*/,'')))
  // Prefer the workspace component over a similarly named open file.
  for(const label of labels.reverse()){
    const matches=[...new Set(dirs.filter(p=>comparable(path.basename(p))===label))]
    if(matches.length)return matches.length===1?matches[0]:''
  }
  return ''
}
function json(file,limit=128*1024){
  try{
    const stat=fs.lstatSync(file)
    if(!stat.isFile()||stat.size>limit)return
    return JSON.parse(fs.readFileSync(file,'utf8'))
  }catch{}
}
function names(dir){
  try{return fs.readdirSync(dir).slice(0,2048)}catch{return []}
}
function readDB(file,query){
  let db
  try{
    if(!fs.lstatSync(file,{throwIfNoEntry:false})?.isFile())return
    const {DatabaseSync}=require('node:sqlite')
    db=new DatabaseSync(file,{readOnly:true,allowExtension:false})
    db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA busy_timeout=15')
    return query(db)
  }catch{return undefined}
  finally{db?.close()}
}
function labeledThread(dir,label){
  // Older clients keep display names only in a separate name index.
  const idx=path.join(dir,'session_index.jsonl')
  const found=new Map()
  try{
    const stat=fs.lstatSync(idx)
    if(!stat.isFile()||stat.size>4*1024*1024)return []
    for(const l of fs.readFileSync(idx,'utf8').split('\n')){
      if(!l)continue
      try{
        const {id,thread_name:name}=JSON.parse(l)
        if(typeof id==='string'&&typeof name==='string')found.set(id,name)
      }catch{}
    }
  }catch{}
  return [...found].filter(([,name])=>label.includes(name)).map(([id])=>id)
}
const chat=(source,id,cwd,branch='')=>({
  source,scope:digest(source+'\0'+id),kind:'chat',cwd,branch:normalizeBranch(branch)
})
// A chat can run in a linked worktree or another project while Codex
// retains its original cwd. Request only structured cwd fields for this
// thread. The caller validates the checkout and enforces host discovery rules.
function executionFolders(file,id,created){
  const rows=readDB(file,db=>{
    const table=db.prepare("SELECT type FROM sqlite_schema WHERE name='thread_items'").get()
    if(table?.type!=='table')return
    // Bound the query to a recent, indexed portion of one conversation,
    // even for a chat without commands. Unknown schema falls back to the
    // directory and branch recorded on the thread.
    const index=db.prepare("SELECT 1 FROM pragma_index_list('thread_items') AS l "+
      "JOIN pragma_index_info(l.name) AS a ON a.seqno=0 AND a.name='thread_id' "+
      "JOIN pragma_index_info(l.name) AS b ON b.seqno=1 AND b.name='rollout_ordinal' LIMIT 1").get()
    if(!index)return
    // A fork can inherit the parent's entire index. Its last command may
    // even finish at fork time. Only directories from commands started in
    // this chat can override its own checkout. Keep older schemas usable.
    const timed=Number.isSafeInteger(created)&&created>0&&
      db.prepare("PRAGMA table_info(thread_items)").all().some(c=>c.name==='created_at_ms')
    const since=timed?'created_at_ms>=? AND ':''
    return db.prepare("SELECT CASE WHEN "+since+"json_valid(item_json) THEN json_extract(item_json,'$.cwd') END AS cwd "+
      "FROM thread_items WHERE thread_id=? AND item_type='commandExecution' AND "+
      "rollout_ordinal>(SELECT max(rollout_ordinal)-128 FROM thread_items WHERE thread_id=?) "+
      "ORDER BY rollout_ordinal DESC LIMIT 12").all(...(timed?[created,id,id]:[id,id]))
  })
  // Repeated directories distinguish ongoing work from one incidental
  // check. A missing directory must break a run, not join its neighbors.
  return (rows||[]).map(row=>local(row.cwd)?path.resolve(row.cwd):'')
}
function codexThread(dir,frame,files){
  const label=frame.title.trim()
  const candidates=[...new Set([label,label.replace(/^Codex\s+[-—–]\s+|\s+[-—–]\s+Codex$/gi,'').trim()])]
  if(!label||/^codex$|^chatgpt$/i.test(label))return
  const file=names(dir).filter(s=>/^state_\d+\.sqlite$/.test(s)).sort((a,b)=>parseInt(b.slice(6))-parseInt(a.slice(6)))[0]
  if(!file)return
  const dbFile=path.join(dir,file)
  files.push(dbFile,dbFile+'-wal',path.join(dir,'session_index.jsonl'))
  const rows=readDB(dbFile,db=>{
    const columns=new Set(db.prepare('PRAGMA table_info(threads)').all().map(x=>x.name))
    const sql='SELECT id,cwd,'+(columns.has('git_branch')?'git_branch':'NULL AS git_branch')+
      (columns.has('created_at_ms')?',created_at_ms':'')+
      ' FROM threads WHERE '+(columns.has('archived')?'archived=0 AND ':'')
    if(columns.has('name')){
      // An attached side thread can reuse the parent window's exact title.
      // Collapse only that relationship in the same workspace. A distinct
      // title, an archived parent or an unrelated duplicate stays separate.
      const child=columns.has('attached_thread_parent_id')?
        ' AND NOT EXISTS (SELECT 1 FROM threads AS parent WHERE parent.id=threads.attached_thread_parent_id'+
        ' AND parent.id<>threads.id AND parent.name=threads.name AND parent.cwd=threads.cwd'+
        (columns.has('archived')?' AND parent.archived=0':'')+')':''
      const query=db.prepare(sql+'name=?'+child+' LIMIT 2')
      for(const title of candidates){
        const result=query.all(title)
        if(result.length)return result
      }
    }
    const ids=labeledThread(dir,candidates)
    if(ids.length>10)return [{},{}]
    if(ids.length)return ids.flatMap(id=>db.prepare(sql+'id=? LIMIT 1').all(id))
    if(!columns.has('title'))return
    // Unnamed desktop chats may have only a title. Compare inside SQLite
    // so the original title never leaves the index. Codex caps the display
    // at 60 characters, then keeps the first and last 20 in a narrow title.
    const unnamed=columns.has('name')?"(name IS NULL OR name='') AND ":''
    for(const label of candidates){
      const chars=Array.from(label)
      let match='title=?'
      const args=[label]
      if(chars.length===41&&chars[20]==='…'){
        match+=' OR (length(title)>41 AND substr(title,1,20)=? AND '+
          "(CASE WHEN length(title)>60 THEN substr(title,41,19)||'…' ELSE substr(title,-20) END)=?)"
        args.push(chars.slice(0,20).join(''),chars.slice(21).join(''))
      }
      const result=db.prepare(sql+unnamed+'('+match+') LIMIT 2').all(...args)
      if(result.length)return result
    }
  })
  if(rows?.length>1)return {reason:'ambiguous'}
  if(rows?.length!==1)return
  const {id,cwd,git_branch:branch,created_at_ms:created}=rows[0]
  const history=path.join(dir,'thread_history_1.sqlite')
  files.push(history,history+'-wal')
  return {...chat('codex',id,cwd,branch),executionFolders:()=>executionFolders(history,id,created)}
}
function cursorWorkspace(store){
  const result=[]
  for(const key of names(store)){
    const dir=path.join(store,key)
    const folder=json(path.join(dir,'workspace.json'))?.folder
    if(typeof folder!=='string'||!folder.startsWith('file:'))continue
    try{
      const uri=new URL(folder)
      if(uri.host||uri.protocol!=='file:')continue
      const root=path.normalize(fileURLToPath(uri))
      if(local(root))result.push({root,dir,key})
    }catch{}
  }
  return result
}
function cursorSelection(store,workspace,files){
  const state=path.join(workspace.dir,'state.vscdb')
  const global=path.join(store,'globalStorage','state.vscdb')
  files.push(state,state+'-wal',global,global+'-wal')
  const id=readDB(state,db=>{
    const row=db.prepare("SELECT json_extract(value,'$.lastFocusedComposerIds[0]') AS focused, "+
      "json_extract(value,'$.selectedComposerIds') AS selected FROM ItemTable WHERE key='composer.composerData'").get()
    const tabs=JSON.parse(row?.selected||'[]')
    if(!Array.isArray(tabs))return
    if(tabs.includes(row?.focused))return row.focused
    if(tabs.length===1)return tabs[0]
  })
  if(typeof id!=='string'||!id||id.length>256)return
  const entry=readDB(global,db=>db.prepare("SELECT json_extract(value,'$.agentLocation.worktreePath') AS worktree, "+
    "json_extract(value,'$.isWorktree') AS linked, json_extract(value,'$.trackedGitRepos') AS repos "+
    'FROM composerHeaders WHERE composerId=? AND workspaceId=? LIMIT 1').get(id,workspace.key))
  if(entry?.worktree)return chat('cursor',id,entry.worktree)
  if(entry?.linked)return {...chat('cursor',id),reason:'missing'}
  const repos=JSON.parse(entry?.repos||'[]')
  const repo=Array.isArray(repos)&&repos.find(r=>local(r.repoPath)&&path.normalize(r.repoPath)===workspace.root)
  const branches=Array.isArray(repo?.branches)?repo.branches:[]
  // Use the interaction metadata for this selected composer only. Never
  // choose a composer by comparing activity across conversations.
  const branch=branches.length===1?branches[0].branchName:
    branches.filter(b=>Number.isFinite(b.lastInteractionAt)).sort((a,b)=>b.lastInteractionAt-a.lastInteractionAt)[0]?.branchName
  return chat('cursor',id,workspace.root,branch)
}
function claudeSession(dir,frame,files){
  // Terminal.app can wrap the process title with the directory, command
  // and dimensions. Compare the entire label, never a substring of a name.
  const clean=s=>s.replace(/^[\s✳✻✽✶✢✴⠁-⣿*●\uFE0F]+/u,'').replace(/\s+[-—–]\s+Claude Code$/i,'').trim()
  const labels=new Set([clean(frame.title)])
  for(const item of frame.title.split(/\s+[—–]\s+/)){
    if(/^[\s✳✻✽✶✢✴⠁-⣿*●]*[✳✻✽✶✢✴⠁-⣿]/u.test(item))labels.add(clean(item))
  }
  labels.delete('')
  const found=[]
  files.push(dir)
  for(const file of names(dir).filter(n=>/^\d+\.json$/.test(n)).slice(0,128)){
    const full=path.join(dir,file)
    const data=json(full)
    if(!data||String(data.pid)+'.json'!==file||!Number.isSafeInteger(data.pid)||data.pid<1||
      typeof data.sessionId!=='string'||!local(data.cwd))continue
    const byProcess=frame.terminalPid>0&&data.pid===frame.terminalPid
    if(!byProcess&&(typeof data.name!=='string'||!labels.has(data.name.trim())))continue
    try{process.kill(data.pid,0)}catch{continue}
    files.push(full)
    found.push(chat('claude-code',data.sessionId,data.cwd,data.gitBranch))
  }
  if(found.length>1)return {reason:'ambiguous'}
  return found[0]
}
function dataRoot(home){
  if(process.platform==='darwin')return path.join(home,'Library','Application Support')
  if(process.platform==='win32')return process.env.APPDATA||path.join(home,'AppData','Roaming')
  return process.env.XDG_CONFIG_HOME||path.join(home,'.config')
}
function createLookup({home=os.homedir(),userData=dataRoot(home),projects=()=>[]}={}){
  const cursor=path.join(userData,'Cursor','User')
  let workspaces=[],scanned=0
  async function resolve(frame,signal){
    const {app,window,pid}=frame
    const title=typeof frame.title==='string'?frame.title.trim().slice(0,1024):''
    const files=[]
    const base={source:app,kind:'window',scope:digest([app,pid,window].join('\0')),files}
    if(!supported.has(app))return {...base,reason:'unknown'}
    let hit
    if(app==='codex'&&title)hit=codexThread(path.join(home,'.codex'),{...frame,title},files)
    if(app==='terminal'||app==='claude'||frame.terminalPid)hit=claudeSession(path.join(home,'.claude','sessions'),{...frame,title},files)
    if(hit)return {...base,...hit}
    const editorFolder=signal?.editor&&local(signal.cwd)?path.normalize(signal.cwd):''
    if(app==='cursor'){
      const store=path.join(cursor,'workspaceStorage')
      if(!scanned||Date.now()-scanned>30000){
        workspaces=cursorWorkspace(store)
        scanned=Date.now()
      }
      const match=editorFolder||matchWorkspace(title,workspaces.map(x=>x.root))
      const choices=workspaces.filter(x=>x.root===match)
      if(choices.length===1){
        let selection
        try{selection=cursorSelection(cursor,choices[0],files)}catch{}
        if(selection)return {...base,...selection}
      }
      if(match&&!signal?.scope)return {...base,kind:'workspace',cwd:match}
    }
    if(signal?.scope&&local(signal.cwd))return {...base,kind:'chat',source:signal.source,scope:signal.scope,cwd:signal.cwd,branch:normalizeBranch(signal.branch)}
    if(editors.has(app)){
      const root=editorFolder||matchWorkspace(title,await projects())
      if(root)return {...base,kind:'workspace',cwd:root}
    }
    if(!title&&frame.permission===false)return {...base,reason:'permission'}
    if(title&&!editors.has(app)){
      // Link an unmatched named view only for this window's lifetime.
      base.scope=digest(base.scope+'\0'+title)
    }
    return {...base,reason:'unknown'}
  }
  return {resolve}
}
module.exports={createLookup,matchWorkspace,normalizeBranch,supported,editors,local}
