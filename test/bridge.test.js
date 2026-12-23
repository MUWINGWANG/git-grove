'use strict'
const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {spawn}=require('node:child_process')
const {start,server,enableBridge,token}=require('../server')
const {eventFor,deliver}=require('../integrations/agent.cjs')

test('hooks discard inputs except the folder, source and opaque session key',()=>{
  const source={session_id:'raw-session',cwd:process.cwd(),transcript_path:'private',prompt:'never send me',
    hook_event_name:'UserPromptSubmit'}
  const e=eventFor('claude-code',source)
  assert.deepEqual(Object.keys(e).sort(),['cwd','scope','source'])
  assert.doesNotMatch(JSON.stringify(e),/raw-session|private|never send me/)
  assert.equal(eventFor('codex',{...source,hook_event_name:'PostToolUse'}),null)
  assert.equal(eventFor('cursor',{hook_event_name:'beforeSubmitPrompt',conversation_id:'one',workspace_roots:['/one','/two']}),null)
  const c=eventFor('cursor',{hook_event_name:'beforeSubmitPrompt',conversation_id:'one',workspace_roots:[process.cwd()]})
  assert.match(c.scope,/^[a-f0-9]{24}$/)
  assert.notEqual(c.scope,eventFor('codex',{...source,session_id:'one'}).scope)
})

test('local report channel is scoped, ignores web origins and cannot read Git data',async t=>{
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'grove-bridge-'))
  const addr=new URL(await start()),events=[]
  const close=enableBridge(folder,e=>events.push(e))
  t.after(()=>{close();server.close();server.closeAllConnections();fs.rmSync(folder,{recursive:true,force:true})})
  const info=JSON.parse(fs.readFileSync(path.join(folder,'bridge.json')))
  assert.notEqual(info.key,token)
  const post=(value,headers={})=>fetch(addr.origin+'/agent',{method:'POST',
    headers:{'Content-Type':'application/json','x-grove-bridge':info.key,...headers},body:JSON.stringify(value)})
  const e={cwd:process.cwd(),source:'cursor',editor:true}
  assert.equal((await post(e,{origin:addr.origin})).status,403)
  assert.equal((await post(e,{'x-grove-bridge':token})).status,403)
  assert.equal((await post({...e,cwd:'relative'})).status,400)
  assert.equal((await post({...e,source:'unknown'})).status,400)
  assert.equal((await post({op:'history'})).status,400)
  assert.equal(events.length,0)
  assert.equal(await deliver(e,[folder]),true)
  assert.deepEqual(events,[e])
  const home=path.join(folder,'profile')
  const app=path.join(home,'.git-grove')
  fs.mkdirSync(app,{recursive:true})
  fs.copyFileSync(path.join(folder,'bridge.json'),path.join(app,'bridge.json'))
  const p=spawn(process.execPath,[require.resolve('../integrations/agent.cjs'),'claude-code'],{
    env:{HOME:home,USERPROFILE:home,PATH:process.env.PATH},stdio:['pipe','pipe','pipe']})
  let output=''
  p.stdout.on('data',c=>output+=c)
  p.stderr.on('data',c=>output+=c)
  p.stdin.end(JSON.stringify({session_id:'secret',hook_event_name:'UserPromptSubmit',cwd:process.cwd(),prompt:'private question'}))
  assert.equal(await new Promise(resolve=>p.on('close',resolve)),0)
  assert.equal(output,'')
  assert.equal(events.at(-1).source,'claude-code')
  assert.ok(!JSON.stringify(events).includes('secret'))
  close()
  assert.equal(fs.existsSync(path.join(folder,'bridge.json')),false)
})
