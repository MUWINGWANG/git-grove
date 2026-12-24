'use strict'
const {test,before,after}=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {execFileSync}=require('node:child_process')
const {setTimeout:delay}=require('node:timers/promises')
const {GIT}=require('../git')
const {configure,start,server}=require('../server')

let folder,origin,token
before(async()=>{
  folder=fs.mkdtempSync(path.join(os.tmpdir(),'grove-watch-'))
  configure({folder,manualOnly:true})
  const url=new URL(await start())
  origin=url.origin
  token=url.hash.slice(1)
})
after(()=>{
  server.close()
  server.closeAllConnections()
  fs.rmSync(folder,{recursive:true,force:true})
})

function fixture(...flags){
  const cwd=fs.mkdtempSync(path.join(folder,'repo-'))
  const env={...process.env,HOME:folder,GIT_CONFIG_NOSYSTEM:'1',
    GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',
    GIT_AUTHOR_NAME:'Grove Test',GIT_AUTHOR_EMAIL:'grove@example.invalid',
    GIT_COMMITTER_NAME:'Grove Test',GIT_COMMITTER_EMAIL:'grove@example.invalid'}
  const git=(...args)=>execFileSync(GIT,args,{cwd,env,encoding:'utf8',windowsHide:true,stdio:'pipe'}).trim()
  git('init','--template=','-q','-b','main',...flags)
  const commit=()=>{
    const credit='Co-authored-by: Codex <codex@openai.com>'
    git('-c','maintenance.auto=false','commit','--allow-empty','-q','-m','Test change','-m',credit)
    assert.equal(git('log','-1','--format=%B'),'Test change\n\n'+credit)
  }
  return {cwd,git,commit}
}
const post=(body,auth=token,signal)=>fetch(origin+'/api',{method:'POST',signal,
  headers:{origin,'Content-Type':'application/json','X-Grove':auth},body:JSON.stringify(body)})
async function add(dir){
  const r=await post({op:'add',path:dir})
  assert.equal(r.status,200)
  return (await r.json()).id
}
async function until(predicate,message){
  const end=Date.now()+4500
  while(!predicate()){
    assert.ok(Date.now()<end,message)
    await delay(20)
  }
}
async function subscribe(t,repo,first='ready',ref){
  const controller=new AbortController()
  t.after(()=>controller.abort())
  const r=await post({op:'watch',repo,ref},token,controller.signal)
  assert.equal(r.status,200)
  assert.match(r.headers.get('content-type'),/^application\/x-ndjson/)
  assert.equal(r.headers.get('cache-control'),'no-store')
  const events=[]
  const reader=r.body.pipeThrough(new TextDecoderStream()).getReader()
  const drain=(async()=>{
    let pending=''
    try{
      for(;;){
        const {value,done}=await reader.read()
        if(done)break
        const lines=(pending+value).split('\n')
        pending=lines.pop()
        for(const line of lines)if(line)events.push(JSON.parse(line))
      }
    }catch(e){if(!controller.signal.aborted)throw e}
  })()
  await until(()=>events.length,'no initial watch response')
  assert.deepEqual(events,[{event:first}])
  async function change(action){
    const n=events.length
    action()
    const start=Date.now()
    await until(()=>events.length>n,'reference change was not delivered')
    assert.deepEqual(events[n],{event:'change'})
    return Date.now()-start
  }
  return {events,change,drain,close:async()=>{controller.abort();await drain}}
}

test('watch uses the existing authenticated project list and cannot subscribe by path',async()=>{
  const repo=await add(fixture().cwd)
  assert.equal((await post({op:'watch',repo},'')).status,403)
  assert.equal((await post({op:'watch',repo:'../unknown'})).status,400)
  assert.equal((await post({op:'watch',path:folder})).status,400)
})

test('a live subscription follows unborn HEAD, nested branches, packed refs and directory replacement',async t=>{
  const {cwd,git,commit}=fixture()
  const stream=await subscribe(t,await add(cwd))
  t.diagnostic('first commit to notification: '+await stream.change(commit)+' ms')
  await stream.change(()=>git('switch','-q','-c','feature/a/b'))
  await stream.change(commit)
  await stream.change(()=>git('switch','-q','main'))
  await stream.change(()=>git('pack-refs','--all','--prune'))
  await stream.change(()=>git('branch','scratch/new'))
  const dir=path.join(cwd,'.git','refs','heads','scratch')
  await stream.change(()=>{
    fs.renameSync(dir,dir+'-old')
    fs.mkdirSync(dir)
  })
  await delay(200)
  await stream.change(()=>git('branch','scratch/replaced'))
  await stream.close()
})

test('linked worktrees follow both private HEAD and common references',async t=>{
  const {cwd,git,commit}=fixture()
  commit()
  const linked=cwd+'-linked'
  git('worktree','add','-q','-b','topic',linked)
  const stream=await subscribe(t,await add(linked))
  await stream.change(commit)
  const previous=stream.events.length
  git('switch','-q','--detach')
  await delay(350)
  assert.equal(stream.events.length,previous,'changing another worktree HEAD must not wake this viewer')
  await stream.change(()=>git('-C',linked,'switch','-q','--detach'))
  await stream.change(()=>git('update-ref','refs/remotes/origin/feature/new','HEAD'))
  await stream.close()
})

test('worktree edits, objects and lock files are quiet, and closing the last viewer frees all watchers',async t=>{
  const {cwd,git,commit}=fixture()
  commit()
  const repo=await add(cwd)
  const original=fs.watch,handles=new Set()
  t.mock.method(fs,'watch',(...args)=>{
    const w=original(...args)
    handles.add(w)
    w.once('close',()=>handles.delete(w))
    return w
  })
  const first=await subscribe(t,repo),count=handles.size
  assert.ok(count>0)
  if(process.platform==='darwin'||process.platform==='win32'){
    assert.ok(count<=2,'native recursive ref watchers avoid one handle per namespace')
  }
  const second=await subscribe(t,repo)
  assert.equal(handles.size,count)
  await first.close()
  await delay(100)
  assert.equal(handles.size,count)
  fs.writeFileSync(path.join(cwd,'test.txt'),'new data')
  git('add','test.txt')
  for(const name of ['index.lock','HEAD.lock','refs/heads/main.lock']){
    const file=path.join(cwd,'.git',name)
    fs.writeFileSync(file,'')
    fs.unlinkSync(file)
  }
  await delay(350)
  assert.deepEqual(second.events,[{event:'ready'}])
  await second.change(commit)
  await second.close()
  await until(()=>handles.size===0,'watchers leaked after closing the last client')
})

test('watch failures close the stream cleanly without leaking paths and a new subscription can recover',async t=>{
  const repo=await add(fixture().cwd)
  const fault=t.mock.method(fs,'watch',()=>{throw Error('private path')})
  const stream=await subscribe(t,repo,'fallback')
  await stream.drain
  fault.mock.restore()
  const retry=await subscribe(t,repo)
  await retry.close()
})

test('reftable commits update the graph when supported by the platform Git',async t=>{
  let f
  try{f=fixture('--ref-format=reftable')}catch{t.skip('Git lacks reftable support');return}
  const stream=await subscribe(t,await add(f.cwd))
  await stream.change(f.commit)
  await stream.change(f.commit)
  await stream.close()
})

test('streams have a hard limit, and disconnecting releases the capacity',async t=>{
  const repo=await add(fixture().cwd)
  const subscribers=[]
  for(let i=0;i<8;i++)subscribers.push(await subscribe(t,repo))
  const overflow=await subscribe(t,repo,'fallback')
  await overflow.drain
  await Promise.all(subscribers.map(sub=>sub.close()))
  await delay(150)
  const retry=await subscribe(t,repo)
  await retry.close()
})

// Stall one directory lookup to force the timing of otherwise racy operations.
function holdPath(t,dir){
  const realpath=fs.promises.realpath
  let release,blocked=false
  const wait=new Promise(resolve=>{release=resolve})
  t.mock.method(fs.promises,'realpath',async(p,...args)=>{
    if(!blocked&&p===dir){blocked=true;await wait}
    return realpath(p,...args)
  })
  t.after(release)
  return {release,started:()=>until(()=>blocked,'expected the directory lookup to start')}
}

test('focus can register a new repo while discovery is blocked, without forgetting previous projects',async t=>{
  const other=fixture(),next=fixture()
  const existing=await add(other.cwd)
  const deferred=holdPath(t,fs.realpathSync(other.cwd))
  const scan=post({op:'projects'}).then(r=>r.json())
  await deferred.started()
  let selected
  const focus=post({op:'focus',path:next.cwd}).then(r=>r.json()).then(r=>selected=r)
  try{
    await until(()=>selected,'focus was blocked by project discovery')
    assert.ok(selected.projects.some(p=>p.id===existing))
    const project=selected.projects.find(p=>p.id===selected.id)
    assert.ok(project)
    assert.deepEqual(await (await post({op:'project',repo:selected.id})).json(),{project})
    assert.equal((await post({op:'project',repo:'unknown'})).status,400)
  }finally{deferred.release()}
  await focus
  assert.ok((await scan).projects.some(p=>p.id===selected.id))
})

test('slow older focus requests cannot override a newer selection or cross repository streams',async t=>{
  const older=fixture(),newer=fixture()
  const deferred=holdPath(t,older.cwd)
  const focused=[]
  configure({focus:id=>focused.push(id)})
  t.after(()=>configure({focus:null}))
  const oldRequest=post({op:'focus',path:older.cwd}).then(r=>r.json())
  await deferred.started()
  const current=await (await post({op:'focus',path:newer.cwd})).json()
  deferred.release()
  const first=await oldRequest
  assert.deepEqual(focused,[current.id])
  assert.notEqual(first.id,current.id)
  const stream=await subscribe(t,current.id)
  older.commit()
  await delay(350)
  assert.deepEqual(stream.events,[{event:'ready'}])
  await stream.change(newer.commit)
  await stream.close()
})

test('an active ref survives lost filesystem notifications and stops checking when closed',async t=>{
  const {cwd,git,commit}=fixture()
  commit()
  const repo=await add(cwd)
  const {EventEmitter}=require('node:events')
  // Simulate a kernel stream that remains open but drops all its events.
  t.mock.method(fs,'watch',()=>Object.assign(new EventEmitter(),{close(){}}))
  const stream=await subscribe(t,repo,'ready','refs/heads/main')
  await delay(120)
  await stream.change(commit)
  await stream.change(commit)
  await stream.change(()=>git('pack-refs','--all','--prune'))
  await stream.change(commit)
  await stream.close()
  await delay(120)
  const n=stream.events.length
  commit()
  await delay(200)
  assert.equal(n,stream.events.length)
})

test('a focused worktree notices main and origin/main moving even with no directory events',async t=>{
  const {cwd,git,commit}=fixture()
  commit()
  const upstream='refs/remotes/origin/main',main='refs/heads/main'
  git('update-ref',upstream,'HEAD')
  const linked=cwd+'-topic'
  git('worktree','add','-q','-b','topic',linked)
  commit()
  const repo=await add(linked)
  const {EventEmitter}=require('node:events')
  const handles=new Set()
  t.mock.method(fs,'watch',()=>{
    const w=new EventEmitter()
    w.close=()=>handles.delete(w)
    handles.add(w)
    return w
  })
  const stream=await subscribe(t,repo,'ready','refs/heads/topic')
  await delay(120)
  const head=git('-C',linked,'rev-parse','HEAD')
  await stream.change(()=>git('update-ref',upstream,'HEAD'))
  await stream.change(()=>git('update-ref',main,head))
  await stream.change(()=>git('update-ref','-d',upstream))
  await stream.change(()=>git('update-ref',upstream,head))
  assert.equal(git('-C',linked,'rev-parse','HEAD'),head)
  await stream.close()
  await until(()=>handles.size===0,'an inactive chat kept branch handles open')
})
