'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const os=require('node:os'),path=require('node:path'),fs=require('node:fs')
const {DatabaseSync}=require('node:sqlite')
const {demo}=require('../scripts/fixture')
const {digest}=require('../git')
const {pathToFileURL}=require('node:url')
const {createLookup,matchWorkspace,normalizeBranch}=require('../agent-sources')
const {createFollower}=require('../follow')
const {configure,agentProject,act}=require('../server')
function setup(t){
  const f=demo('en')
  t.after(f.clean)
  const home=fs.realpathSync(f.root),dir=fs.realpathSync(f.dir)
  const second=path.join(home,'other')
  f.git('worktree','add','-q',second,'main')
  fs.mkdirSync(path.join(home,'.codex'))
  const db=new DatabaseSync(path.join(home,'.codex','state_5.sqlite'))
  db.exec('CREATE TABLE threads(id TEXT, name TEXT, cwd TEXT, git_branch TEXT, archived INTEGER)')
  const add=db.prepare('INSERT INTO threads VALUES(?,?,?,?,0)')
  add.run('thread-a','Streak counter',dir,'feature/streak')
  add.run('thread-b','Guide update',second,'obsolete')
  add.run('thread-c','Search UI',dir,'feature/search')
  add.run('thread-d','Same title',dir,'main')
  add.run('thread-e','Same title',second,'main')
  db.close()
  const folder=path.join(home,'.grove')
  fs.mkdirSync(folder)
  configure({folder,manualOnly:true})
  fs.writeFileSync(path.join(folder,'projects.json'),JSON.stringify([dir]))
  const lookup=createLookup({home,userData:home})
  const host={app:'codex',window:'w1',pid:101,title:'Streak counter'}
  return {f,home,folder,dir,second,lookup,host}
}

test('Codex resolves a unique visible name without reading a message or guessing the busiest thread',async t=>{
  const {dir,second,lookup,host}=setup(t)
  const a=await lookup.resolve(host)
  assert.equal(a.cwd,dir)
  assert.equal(a.branch,'refs/heads/feature/streak')
  const b=await lookup.resolve({...host,title:'Guide update'})
  assert.equal(b.cwd,second)
  assert.notEqual(a.scope,b.scope)
  assert.equal((await lookup.resolve({...host,title:'Same title'})).reason,'ambiguous')
  assert.equal((await lookup.resolve({...host,title:'Unknown'})).cwd,undefined)
  assert.equal((await lookup.resolve({...host,title:'',permission:false})).reason,'permission')
  assert.equal(normalizeBranch('--upload-pack'), '')
  assert.equal(normalizeBranch('refs/tags/bad'),'')
  assert.equal(normalizeBranch('../bad'),'')
  assert.equal(normalizeBranch('release/修复'),'refs/heads/release/修复')
  assert.equal(matchWorkspace('notes.js — garden — Cursor',['/a/garden','/b/garden']),'')
  assert.equal(matchWorkspace('garden2 — VS Code',['/a/garden']),'')
})

test('Cursor reads the selected composer and its registered Git metadata only',async t=>{
  const {dir,home,second,lookup}=setup(t)
  const store=path.join(home,'Cursor','User')
  const work=path.join(store,'workspaceStorage','sample')
  fs.mkdirSync(work,{recursive:true})
  fs.mkdirSync(path.join(store,'globalStorage'))
  fs.writeFileSync(path.join(work,'workspace.json'),JSON.stringify({folder:pathToFileURL(dir).href}))
  const state=new DatabaseSync(path.join(work,'state.vscdb'))
  state.exec('CREATE TABLE ItemTable(key TEXT, value TEXT)')
  const set=ids=>state.prepare('INSERT OR REPLACE INTO ItemTable(rowid,key,value) VALUES(1,?,?)')
    .run('composer.composerData',JSON.stringify({lastFocusedComposerIds:ids,selectedComposerIds:ids}))
  const db=new DatabaseSync(path.join(store,'globalStorage','state.vscdb'))
  db.exec('CREATE TABLE composerHeaders(composerId TEXT, workspaceId TEXT, value TEXT)')
  const add=db.prepare('INSERT INTO composerHeaders VALUES(?,?,?)')
  add.run('code-1','sample',JSON.stringify({trackedGitRepos:[{repoPath:dir,branches:[{branchName:'feature/streak'}]}]}))
  add.run('code-2','sample',JSON.stringify({agentLocation:{worktreePath:second}}))
  db.close()
  t.after(()=>state.close())
  const win={app:'cursor',title:'calendar.js — spring-garden — Cursor',window:'123'}
  set(['code-1','code-2'])
  const a=await lookup.resolve(win)
  assert.deepEqual([a.kind,a.cwd,a.branch],['chat',dir,'refs/heads/feature/streak'])
  set(['code-2','code-1'])
  const b=await lookup.resolve(win)
  assert.equal(b.cwd,second)
  assert.notEqual(a.scope,b.scope)
  assert.ok(!JSON.stringify(b).includes('code-2'))
})

test('Claude Code uses live session metadata, matching the terminal name, never a transcript',async t=>{
  const {home,dir,lookup}=setup(t)
  const sessions=path.join(home,'.claude','sessions')
  fs.mkdirSync(sessions,{recursive:true})
  fs.writeFileSync(path.join(sessions,process.pid+'.json'),JSON.stringify({pid:process.pid,cwd:dir,
    sessionId:'private-session',name:'Fix the counter'}))
  const context=await lookup.resolve({app:'terminal',title:'✳ Fix the counter',pid:100,window:'31'})
  assert.deepEqual([context.kind,context.source,context.cwd],['chat','claude-code',dir])
  assert.ok(!JSON.stringify(context).includes('private-session'))
  for(const title of ['garden — ✻ Fix the counter — claude — 100×30','✢ Fix the counter — Claude Code']){
    assert.deepEqual((await lookup.resolve({app:'terminal',title,pid:100,window:'31'})).scope,context.scope)
  }
  assert.ok(!(await lookup.resolve({app:'terminal',title:'✳ Fix the counter twice',pid:100,window:'31'})).cwd)
  assert.ok(!(await lookup.resolve({app:'terminal',title:'Other tab',pid:100,window:'31'})).cwd)
})

test('active chats change the worktree, a manual link survives a restart, and the host never sees private names',async t=>{
  const {dir,folder,second,lookup,host,f}=setup(t)
  const seen=[]
  const create=()=>createFollower({lookup,folder,project:agentProject,emit:value=>seen.push(value),watch:false})
  const follower=create()
  t.after(()=>follower.close())
  await follower.focus(host)
  const a=seen.at(-1)
  assert.deepEqual([a.project.id,a.branch],[digest(dir),'refs/heads/feature/streak'])
  await follower.focus({...host,title:'Guide update'})
  const b=seen.at(-1)
  assert.deepEqual([b.project.id,b.branch],[digest(second),''])
  assert.equal((await act({op:'history',repo:b.project.id,focused:true})).left.ref,'refs/heads/main')
  await follower.focus({...host,title:'Search UI'})
  const c=seen.at(-1)
  assert.equal(c.project.id,a.project.id)
  assert.notEqual(c.branch,a.branch)
  await follower.command({follow:'bind',scope:c.scope,repo:b.project.id,branch:'refs/heads/main'})
  assert.ok(seen.at(-1).bound)
  await follower.focus(host)
  assert.equal(seen.at(-1).project.id,a.project.id)
  await follower.command({follow:'bind',scope:c.scope,repo:b.project.id,branch:'refs/heads/main'})
  assert.equal(seen.at(-1).scope,a.scope)
  follower.close()
  const fresh=create()
  t.after(()=>fresh.close())
  await fresh.focus({...host,title:'Search UI',window:'w2'})
  assert.equal(seen.at(-1).project.id,digest(second))
  await fresh.command({follow:'unbind',scope:c.scope})
  assert.equal(seen.at(-1).project.id,a.project.id)
  assert.equal(f.git('branch','--show-current'),'feature/streak')
  const records=fs.readFileSync(path.join(folder,'follow.json'),'utf8')+JSON.stringify(seen)
  assert.doesNotMatch(records,/Guide update|Search UI|Streak counter|thread-[abc]/)
  assert.ok(!JSON.stringify(JSON.parse(fs.readFileSync(path.join(folder,'follow.json')))).includes(homeString(dir)))
})
function homeString(dir){return path.dirname(dir)}

test('out-of-order lookups, background notifications and paused follow cannot replace foreground work',async t=>{
  const {dir,folder,second,host}=setup(t)
  let release
  const slow=new Promise(resolve=>{release=resolve})
  const seen=[]
  const lookup={resolve:async frame=>{
    if(frame.title==='A')await slow
    return {scope:digest(frame.title),source:'codex',kind:'chat',cwd:frame.title==='A'?dir:second}
  }}
  const f=createFollower({lookup,folder,project:agentProject,emit:value=>seen.push(value),watch:false})
  t.after(()=>f.close())
  const pending=f.focus({...host,title:'A'})
  await f.focus({...host,title:'B'})
  release()
  await pending
  assert.equal(seen.at(-1).project.id,digest(second))
  await f.focus({...host,title:'A',active:false})
  assert.equal(seen.at(-1).project.id,digest(second))
  await f.command({follow:'off'})
  await f.focus({...host,title:'A'})
  assert.equal(seen.at(-1).enabled,false)
  await f.command({follow:'on'})
  assert.equal(seen.at(-1).project.id,digest(dir))
})

test('same-window editor updates follow the selected composer without a title change',async t=>{
  const {dir,home,folder,host}=setup(t)
  const file=path.join(home,'active-editor.json')
  fs.writeFileSync(file,'one')
  const seen=[]
  const lookup={resolve:async()=>({source:'cursor',kind:'chat',scope:digest(fs.readFileSync(file,'utf8')),cwd:dir,files:[file]})}
  const listener=createFollower({lookup,folder,project:agentProject,emit:value=>seen.push(value)})
  t.after(()=>listener.close())
  await listener.focus({...host,app:'cursor'})
  assert.equal(seen.at(-1).scope,digest('one'))
  for(const value of ['two','three']){
    fs.writeFileSync(file+'.tmp',value)
    fs.renameSync(file+'.tmp',file)
    for(let i=0;i<60&&seen.at(-1).scope!==digest(value);i++)await new Promise(resolve=>setTimeout(resolve,20))
    assert.equal(seen.at(-1).scope,digest(value))
  }
  listener.close()
})

// Real Codex sessions can stay rooted in the project while their work
// happens in a separate, Git-registered checkout of the same repository.
function executionIndex(home){
  const file=path.join(home,'.codex','thread_history_1.sqlite')
  const db=new DatabaseSync(file)
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE thread_items(thread_id TEXT, rollout_ordinal INTEGER, item_type TEXT, item_json TEXT); CREATE INDEX item_page ON thread_items(thread_id,rollout_ordinal)')
  const insert=db.prepare('INSERT INTO thread_items VALUES(?,?,?,?)')
  let ordinal=0
  return {file,close:()=>db.close(),put(id,cwd,type='commandExecution'){
    insert.run(id,++ordinal,type,JSON.stringify({cwd,command:'not a path',aggregatedOutput:'never exposed'}))
  }}
}
test('Codex follows the selected thread’s worktree through an incidental visit to another project',async t=>{
  const {home,dir,second,f,lookup,folder,host}=setup(t)
  const idx=executionIndex(home)
  t.after(idx.close)
  f.git('branch','feature/search','HEAD~1')
  const foreign=demo('en')
  t.after(foreign.clean)
  const others=fs.realpathSync(foreign.dir)
  fs.writeFileSync(path.join(folder,'projects.json'),JSON.stringify([dir,others]))
  idx.put('thread-a',dir)
  idx.put('thread-a',path.join(second,'src'))
  idx.put('thread-a',others)
  idx.put('thread-a',dir,'userMessage')
  idx.put('thread-c',dir)
  const seen=[]
  const tracker=createFollower({folder,project:agentProject,lookup,emit:c=>seen.push(c),watch:false})
  t.after(()=>tracker.close())
  const branch=async title=>{
    await tracker.focus({...host,title},true)
    const value=seen.at(-1)
    const history=await act({op:'history',repo:value.project.id,left:value.branch,focused:true})
    assert.equal(value.kind,'chat')
    assert(!JSON.stringify(value).includes('never exposed'))
    return [value.project.id,history.left.ref,history.commits[0].id]
  }
  const primary=[digest(dir),'refs/heads/feature/streak',f.git('rev-parse','feature/streak')]
  const linked=[digest(second),'refs/heads/main',f.git('rev-parse','main')]
  assert.deepEqual(await branch(host.title),linked)
  assert.equal(seen.at(-1).workspace,path.basename(dir))
  assert.equal(seen.at(-1).project.name,path.basename(second))
  assert.deepEqual(await branch('Search UI'),[digest(dir),'refs/heads/feature/search',f.git('rev-parse','feature/search')])
  assert.deepEqual(await branch(host.title),linked)
  await tracker.command({follow:'bind',scope:seen.at(-1).scope,repo:digest(dir),branch:primary[1]})
  assert.deepEqual(await branch(host.title),primary)
  await tracker.command({follow:'unbind',scope:seen.at(-1).scope})
  assert.deepEqual(await branch(host.title),linked)
  idx.put('thread-a',path.join(dir,'src'))
  assert.deepEqual(await branch(host.title),primary)
  idx.put('thread-b',dir)
  assert.deepEqual(await branch('Guide update'),linked,'explicit linked thread paths stay authoritative')
  assert.equal(f.git('branch','--show-current'),'feature/streak')
})
test('Codex worktree changes on the same open chat update without a window title change',async t=>{
  const {home,folder,dir,second,host,lookup}=setup(t)
  const idx=executionIndex(home)
  t.after(idx.close)
  const seen=[]
  const tracker=createFollower({folder,project:agentProject,lookup,emit:c=>seen.push(c)})
  t.after(()=>tracker.close())
  await tracker.focus(host)
  assert.equal(seen.at(-1).project.id,digest(dir))
  for(const cwd of [second,dir,second]){
    idx.put('thread-a',cwd)
    for(let n=0;n<70&&seen.at(-1).project?.id!==digest(cwd);n++)await new Promise(r=>setTimeout(r,20))
    assert.equal(seen.at(-1).project?.id,digest(cwd))
  }
})
test('A stale worktree, a lookalike path or an unrelated project cannot redirect a chat',async t=>{
  const {home,folder,dir,second,f,host,lookup}=setup(t)
  const idx=executionIndex(home)
  t.after(idx.close)
  const seen=[]
  const tracker=createFollower({folder,project:agentProject,lookup,emit:c=>seen.push(c),watch:false})
  t.after(()=>tracker.close())
  idx.put('thread-a',second+'-backup')
  await tracker.focus(host)
  assert.equal(seen.at(-1).project.id,digest(dir))
  idx.put('thread-a',second)
  await tracker.focus(host,true)
  assert.equal(seen.at(-1).project.id,digest(second))
  f.git('worktree','remove',second)
  await tracker.focus(host,true)
  assert.equal(seen.at(-1).project.id,digest(dir))
})

test('Codex resolves an attached copy of a visible title through its exact parent only',async t=>{
  const {home,lookup,host,dir,second}=setup(t)
  const db=new DatabaseSync(path.join(home,'.codex','state_5.sqlite'))
  t.after(()=>db.close())
  db.exec('ALTER TABLE threads ADD COLUMN attached_thread_parent_id TEXT')
  const append=db.prepare('INSERT INTO threads(id,name,cwd,git_branch,archived,attached_thread_parent_id) VALUES (?,?,?,?,0,?)')
  append.run('copy-1',host.title,dir,'feature/old','thread-a')
  append.run('copy-2',host.title,dir,'feature/work','thread-a')
  append.run('named','Other conversation',second,'feature/sub','thread-a')
  const main=await lookup.resolve(host)
  assert.equal(main.scope,digest('codex\0thread-a'))
  assert.equal(main.branch,'refs/heads/feature/streak')
  assert.equal((await lookup.resolve({...host,title:'Other conversation'})).scope,digest('codex\0named'))
  // Even two identically named conversations in the same directory
  // can point to different branches. Recency is never a tie-breaker.
  append.run('another',host.title,dir,'main',null)
  assert.equal((await lookup.resolve(host)).reason,'ambiguous')
  db.exec("UPDATE threads SET archived=1 WHERE id IN ('thread-a','another')")
  assert.equal((await lookup.resolve(host)).reason,'ambiguous')
  assert.equal((await lookup.resolve({...host,title:'Same title'})).reason,'ambiguous')
})

test('Codex refreshes the same visible chat on a branch-only WAL edit and ignores a busier chat',async t=>{
  const {home,folder,dir,host,lookup,f}=setup(t)
  const file=path.join(home,'.codex','state_5.sqlite')
  const db=new DatabaseSync(file)
  db.exec('PRAGMA journal_mode=WAL')
  t.after(()=>db.close())
  const put=db.prepare('UPDATE threads SET git_branch=? WHERE id=?')
  const seen=[]
  const tracker=createFollower({folder,project:agentProject,lookup,emit:c=>seen.push(c)})
  t.after(()=>tracker.close())
  await tracker.focus(host)
  for(const branch of ['main','feature/streak','main']){
    put.run(branch,'thread-a')
    put.run('feature/another-chat','thread-c')
    const ref='refs/heads/'+branch
    for(let n=0;n<65&&seen.at(-1).branch!==ref;n++)await new Promise(r=>setTimeout(r,20))
    const value=seen.at(-1)
    assert.equal(value.scope,digest('codex\0thread-a'))
    assert.equal(value.project.id,digest(dir))
    assert.equal(value.branch,ref)
    const history=await act({op:'history',repo:value.project.id,left:value.branch,focused:true,quick:true})
    assert.equal(history.commits[0].id,f.git('rev-parse',branch))
  }
  assert.equal(seen.length,4)
  assert.equal(f.git('branch','--show-current'),'feature/streak')
})

test('returning to the same chat reasserts its selection without resending on every sample',async t=>{
  const {folder,host,lookup}=setup(t)
  const events=[]
  const tracker=createFollower({folder,project:agentProject,lookup,watch:false,emit:v=>events.push(v)})
  t.after(()=>tracker.close())
  await tracker.focus(host)
  await tracker.focus(host)
  await tracker.refresh()
  assert.equal(events.length,1)
  await tracker.focus(null)
  await tracker.focus(host)
  assert.equal(events.length,2)
  assert.deepEqual(events[0],events[1])
  await tracker.focus(host)
  assert.equal(events.length,2)
})

test('a chat opened in one repo follows sustained work in a second saved repo and its own HEAD',async t=>{
  const {home,dir,second,folder,lookup,host,f}=setup(t)
  const idx=executionIndex(home)
  const work=demo('en')
  t.after(work.clean)
  t.after(idx.close)
  const repo=fs.realpathSync(work.dir)
  work.git('switch','-q','-c','preview/project')
  work.save('resources/message.txt','Visible in the selected repository.\n')
  const commit=work.commit('Correct project')
  fs.writeFileSync(path.join(folder,'projects.json'),JSON.stringify([dir,repo]))
  const contexts=[]
  const tracker=createFollower({folder,project:agentProject,lookup,watch:false,emit:c=>contexts.push(c)})
  t.after(()=>tracker.close())
  const select=async(title=host.title)=>{
    await tracker.focus({...host,title},true)
    const c=contexts.at(-1)
    const graph=await act({op:'history',repo:c.project.id,left:c.branch,focused:true,quick:true})
    return [c.project.id,c.workspace||c.project.name,graph.left.ref,graph.commits[0]?.id]
  }
  const origin=[digest(dir),path.basename(dir),'refs/heads/feature/streak',f.git('rev-parse','HEAD')]
  const target=[digest(repo),path.basename(repo),'refs/heads/preview/project',commit]
  idx.put('thread-a',dir)
  idx.put('thread-a',repo)
  idx.put('thread-c',repo)
  assert.deepEqual(await select(),origin,'one incidental visit is not a workspace change')
  idx.put('thread-a',repo)
  assert.deepEqual(await select(),target)
  assert.equal(contexts.at(-1).branch,'','the previous project’s branch cannot leak into the new project')
  assert.equal(contexts.at(-1).bound,false)
  assert.equal((await select('Guide update'))[0],digest(second))
  assert.deepEqual(await select(),target)
  idx.put('thread-a',path.join(repo,'resources'))
  assert.deepEqual(await select(),target)
  await tracker.command({follow:'bind',scope:contexts.at(-1).scope,repo:digest(dir),branch:origin[2]})
  assert.deepEqual(await select(),origin)
  await tracker.command({follow:'unbind',scope:contexts.at(-1).scope})
  assert.deepEqual(await select(),target)
  work.git('switch','-q','main')
  assert.deepEqual(await select(),[digest(repo),path.basename(repo),'refs/heads/main',work.git('rev-parse','main')])
  idx.put('thread-a',dir)
  idx.put('thread-a',dir)
  assert.deepEqual(await select(),origin)
  assert.equal(f.git('branch','--show-current'),'feature/streak')
})
test('work in an unsaved repository or a path lookalike cannot take over a conversation',async t=>{
  const {home,dir,folder,lookup,host}=setup(t)
  const idx=executionIndex(home)
  t.after(idx.close)
  const other=demo('en')
  t.after(other.clean)
  const repo=fs.realpathSync(other.dir)
  const contexts=[]
  const tracker=createFollower({folder,project:agentProject,lookup,watch:false,emit:c=>contexts.push(c)})
  t.after(()=>tracker.close())
  for(const root of [repo,repo+'-other']){
    idx.put('thread-a',root)
    idx.put('thread-a',root)
    await tracker.focus(host,true)
    assert.equal(contexts.at(-1).project.id,digest(dir))
    fs.writeFileSync(path.join(folder,'projects.json'),JSON.stringify([dir,repo]))
  }
})

test('the visible conversation can change repositories without a title change or a linked worktree',async t=>{
  const {home,folder,f,second,dir,lookup,host}=setup(t)
  f.git('worktree','remove',second)
  const idx=executionIndex(home)
  t.after(idx.close)
  const work=demo('en')
  t.after(work.clean)
  const repo=fs.realpathSync(work.dir)
  fs.writeFileSync(path.join(folder,'projects.json'),JSON.stringify([dir,repo]))
  const events=[]
  const tracker=createFollower({folder,project:agentProject,lookup,emit:c=>events.push(c)})
  t.after(()=>tracker.close())
  const waitFor=async target=>{
    for(let i=0;i<65&&events.at(-1)?.project?.id!==digest(target);i++)await new Promise(r=>setTimeout(r,20))
    assert.equal(events.at(-1).project.id,digest(target))
    assert.equal(events.at(-1).scope,digest('codex\0thread-a'))
  }
  await tracker.focus(host)
  await waitFor(dir)
  idx.put('thread-a',repo)
  idx.put('thread-a',repo)
  await waitFor(repo)
  idx.put('thread-a',dir)
  idx.put('thread-a',dir)
  await waitFor(dir)
  assert.equal(events.length,3)
})

test('a saved worktree of the original project keeps the workspace name after repeated commands',async t=>{
  const {home,folder,dir,second,lookup,host}=setup(t)
  const idx=executionIndex(home)
  t.after(idx.close)
  fs.writeFileSync(path.join(folder,'projects.json'),JSON.stringify([dir,second]))
  let current
  const tracker=createFollower({folder,project:agentProject,lookup,watch:false,emit:c=>current=c})
  t.after(()=>tracker.close())
  for(let i=0;i<3;i++){
    idx.put('thread-a',second)
    await tracker.focus(host,true)
    assert.equal(current.project.id,digest(second))
    assert.equal(current.workspace,path.basename(dir))
    assert.equal(current.branch,'')
  }
})

test('a Codex fork ignores inherited command directories until work actually starts in this chat',async t=>{
  const {home,folder,dir,second,lookup,host,f}=setup(t)
  const state=new DatabaseSync(path.join(home,'.codex','state_5.sqlite'))
  const born=1797850623000
  state.exec('ALTER TABLE threads ADD COLUMN created_at_ms INTEGER')
  state.prepare('UPDATE threads SET created_at_ms=? WHERE id=?').run(born,'thread-a')
  state.close()
  const idx=executionIndex(home)
  const db=new DatabaseSync(idx.file)
  t.after(()=>{db.close();idx.close()})
  db.exec('ALTER TABLE thread_items ADD COLUMN created_at_ms INTEGER')
  const put=db.prepare("INSERT INTO thread_items VALUES ('thread-a',?,'commandExecution',?,?)")
  const foreign=demo('en')
  t.after(foreign.clean)
  const other=fs.realpathSync(foreign.dir)
  fs.writeFileSync(path.join(folder,'projects.json'),JSON.stringify([dir,other]))
  let current
  const tracker=createFollower({folder,project:agentProject,lookup,watch:false,emit:c=>current=c})
  t.after(()=>tracker.close())
  async function expect(root,branch){
    await tracker.focus(host,true)
    assert.equal(current.project.id,digest(root))
    const data=await act({op:'history',repo:current.project.id,left:current.branch,focused:true,quick:true})
    assert.equal(data.left.ref,'refs/heads/'+branch)
    assert.equal(data.commits[0].id,(root===other?foreign:f).git('rev-parse',branch))
  }
  // Indexed entries can be older than the chat containing them, including
  // the last recorded command and a full run in another saved project.
  put.run(1,JSON.stringify({cwd:second}),born-2245308)
  await expect(dir,'feature/streak')
  put.run(2,JSON.stringify({cwd:other}),born-100)
  put.run(3,JSON.stringify({cwd:other}),born-1)
  await expect(dir,'feature/streak')
  put.run(4,JSON.stringify({cwd:other}),born)
  await expect(dir,'feature/streak')
  put.run(5,JSON.stringify({cwd:other}),born+1)
  await expect(other,'feature/streak')
  put.run(6,JSON.stringify({cwd:second}),born+2)
  await expect(second,'main')
  put.run(7,JSON.stringify({cwd:dir}),born+3)
  await expect(dir,'feature/streak')
})

test('unnamed Codex chats match the visible title including both display truncations, never a shared prefix',async t=>{
  const home=fs.mkdtempSync(path.join(os.tmpdir(),'grove-title-'))
  t.after(()=>fs.rmSync(home,{recursive:true,force:true}))
  fs.mkdirSync(path.join(home,'.codex'))
  const db=new DatabaseSync(path.join(home,'.codex','state_5.sqlite'))
  t.after(()=>db.close())
  db.exec('CREATE TABLE threads(id TEXT, name TEXT, title TEXT, cwd TEXT, archived INTEGER)')
  const add=db.prepare('INSERT INTO threads VALUES(?,?,?,?,0)')
  const prefix='12345678901234567890',suffix='解读源码里的关键接口和项目结构以及调用'.slice(0,19)
  assert.equal(suffix.length,19)
  const long=prefix+'a'.repeat(20)+suffix+'之后的内容'
  const visible=prefix+'…'+suffix+'…'
  add.run('first',null,long,home)
  add.run('short',null,'An unnamed chat',home)
  add.run('medium',null,prefix+'12345'+suffix+'X',home)
  add.run('renamed','New label',long,home)
  const lookup=createLookup({home})
  const resolve=title=>lookup.resolve({app:'codex',window:'17',pid:102,title})
  assert.equal((await resolve('An unnamed chat')).scope,digest('codex\0short'))
  assert.equal((await resolve(visible)).scope,digest('codex\0first'))
  assert.equal((await resolve(prefix+'…'+suffix+'X')).scope,digest('codex\0medium'))
  assert.equal((await resolve(prefix+'…')).cwd,undefined)
  assert.equal((await resolve(prefix+'…'+suffix+'!')).cwd,undefined)
  add.run('duplicate',null,prefix+'b'.repeat(20)+suffix+'1234',home)
  assert.equal((await resolve(visible)).reason,'ambiguous')
  db.exec("UPDATE threads SET archived=1 WHERE id='duplicate'")
  assert.equal((await resolve(visible)).scope,digest('codex\0first'))
})
