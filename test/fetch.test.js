'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),{EventEmitter}=require('node:events')
const {demo}=require('../scripts/fixture')
const {createFetcher,fetchMain,findFetchGit}=require('../fetch')
const delay=ms=>new Promise(r=>setTimeout(r,ms))
async function until(check){for(let i=0;i<150;i++){if(await check())return;await delay(20)}assert.fail('fetch state did not settle')}
function remote(f){const dir=path.join(f.root,'remote.git');f.git('clone','--bare','-q',f.dir,dir);f.git('remote','add','origin',dir);return dir}

test('fetch is opt-in, persists per common repository, and never changes dirty files, index, HEAD, local refs or FETCH_HEAD',async t=>{
 const f=demo('en');t.after(f.clean);const upstream=remote(f)
 f.save('dirty.txt','keep this uncommitted file')
 fs.appendFileSync(path.join(f.dir,'README.md'),'\nworking copy')
 f.git('add','README.md')
 const snapshot=()=>[f.git('rev-parse','HEAD'),f.git('for-each-ref','--format=%(refname) %(objectname)','refs/heads','refs/tags'),f.git('status','--porcelain'),f.git('diff','--cached'),fs.readFileSync(path.join(f.dir,'README.md'),'utf8')]
 fs.writeFileSync(path.join(f.dir,'.git','FETCH_HEAD'),'keep prior fetch head\n')
 const before=snapshot(),target=f.git('rev-parse','HEAD')
 f.git('--git-dir='+upstream,'update-ref','refs/heads/main',target)
 // Even hostile default refspecs must not move a local branch.
 f.git('config','remote.origin.fetch','+refs/heads/*:refs/heads/*')
 const manager=createFetcher({folder:f.root,interval:50});t.after(()=>manager.close())
 const stream=new EventEmitter();await manager.subscribe(f.dir,stream)
 assert.equal((await manager.status(f.dir)).enabled,false)
 await delay(80);assert.notEqual(f.git('rev-parse','origin/main'),target)
 await manager.set(f.dir,true)
 await until(async()=>!!(await manager.status(f.dir)).lastFetched)
 assert.equal(f.git('rev-parse','origin/main'),target)
 assert.deepEqual(snapshot(),before)
 assert.equal(fs.readFileSync(path.join(f.dir,'.git','FETCH_HEAD'),'utf8'),'keep prior fetch head\n')
 stream.emit('close');manager.close()
 const next=createFetcher({folder:f.root});t.after(()=>next.close())
 const linked=path.join(f.root,'linked');f.git('worktree','add','-q','-b','linked',linked)
 assert.equal((await next.status(linked)).enabled,true)
 await next.set(linked,false)
 assert.equal((await next.status(f.dir)).enabled,false)
})

test('subscriptions share one job, disabling cancels it, and remote changes require enabling again',async t=>{
 const f=demo('en');t.after(f.clean);remote(f)
 let calls=0,aborted=0
 const manager=createFetcher({folder:f.root,fetchGit:async(dir,remote,signal)=>{
  calls++;await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>{aborted++;reject(signal.reason)},{once:true}))
 }});t.after(()=>manager.close())
 const a=new EventEmitter(),b=new EventEmitter()
 await manager.subscribe(f.dir,a);await manager.subscribe(f.dir,b)
 await manager.set(f.dir,true);await until(()=>calls===1)
 await manager.set(f.dir,true);await delay(30);assert.equal(calls,1)
 await manager.set(f.dir,false);await until(()=>aborted===1)
 a.emit('close');b.emit('close')
 await manager.set(f.dir,true)
 f.git('remote','set-url','origin',path.join(f.root,'different.git'))
 const state=await manager.status(f.dir)
 assert.equal(state.enabled,false);assert.equal(state.state,'remote-changed')
 assert.equal(calls,1)
})

test('fetch refuses a remote tracking ref that redirects into a local branch',async t=>{
 const f=demo('en');t.after(f.clean);const url=remote(f)
 const before=f.git('rev-parse','HEAD')
 f.git('symbolic-ref','refs/remotes/origin/main','refs/heads/main')
 await assert.rejects(fetchMain(f.dir,{url,branch:'main'},new AbortController().signal))
 assert.equal(f.git('rev-parse','HEAD'),before)
})

test('failed fetches retry, keep errors private, and stop when the last view closes',async t=>{
 const f=demo('en');t.after(f.clean);remote(f)
 let calls=0
 const manager=createFetcher({folder:f.root,interval:30,fetchGit:async()=>{
  if(++calls===1)throw Error('private credential must not be returned')
 }});t.after(()=>manager.close())
 const stream=new EventEmitter();await manager.subscribe(f.dir,stream);await manager.set(f.dir,true)
 await until(async()=>(await manager.status(f.dir)).state==='error')
 assert.ok(!JSON.stringify(await manager.status(f.dir)).includes('credential'))
 await until(async()=>!!(await manager.status(f.dir)).lastFetched)
 stream.emit('close');const stopped=calls
 await delay(100);assert.equal(calls,stopped)
 assert.ok(!fs.readFileSync(path.join(f.root,'fetch-settings.json'),'utf8').includes('remote.git'))
})

test('switching away and back respects the fetch interval',async t=>{
 const f=demo('en');t.after(f.clean);remote(f)
 let calls=0
 const manager=createFetcher({folder:f.root,interval:800,fetchGit:async()=>{calls++}});t.after(()=>manager.close())
 const a=new EventEmitter();await manager.subscribe(f.dir,a);await manager.set(f.dir,true)
 await until(()=>calls===1);a.emit('close')
 const b=new EventEmitter();await manager.subscribe(f.dir,b)
 await delay(100);assert.equal(calls,1,'refocusing must not cause a new fetch burst')
 await until(()=>calls===2);b.emit('close')
})

test('background fetch rejects a local-only Git without HTTPS transport',async t=>{
 const f=demo('en');t.after(f.clean)
 const executable=path.join(f.root,'git'),helpers=path.join(f.root,'helpers')
 fs.writeFileSync(executable,'');fs.mkdirSync(helpers)
 assert.equal(await findFetchGit([executable],async()=>helpers),'')
 fs.writeFileSync(path.join(helpers,process.platform==='win32'?'git-remote-https.exe':'git-remote-https'),'')
 assert.equal(await findFetchGit([executable],async()=>helpers),executable)
})

test('a missing network-capable Git disables fetch without disabling local history',async t=>{
 const f=demo('en');t.after(f.clean);remote(f)
 const manager=createFetcher({folder:f.root,findGit:async()=>''});t.after(()=>manager.close())
 const state=await manager.status(f.dir)
 assert.equal(state.available,false);assert.equal(state.state,'no-git')
 await assert.rejects(manager.set(f.dir,true))
 assert.ok((await require('../git').history(f.dir,{focused:true,trackMain:true})).commits.length)
})
