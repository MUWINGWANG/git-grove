'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {promisify}=require('node:util')
const child=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
const {demo}=require('../scripts/fixture')
const original=child.execFile,exec=promisify(original)
let calls=0,concurrent=0,high=0,redirect
child.execFile=Object.assign(function(){},{[promisify.custom]:async(...args)=>{
  calls++;high=Math.max(high,++concurrent)
  try{
    if(redirect&&args[1].includes('log')&&args[1].includes(redirect)){
      args[1]=args[1].map(v=>v===redirect?'HEAD':v)
      redirect=null
    }
    return await exec(...args)
  }finally{concurrent--}
}})
const {history}=require('../git')
child.execFile=original

test('reopening a validated tip and receiving a new loose child need no Git process',async t=>{
  const f=demo('en')
  t.after(f.clean)
  const current={focused:true,quick:true}
  const a=await history(f.dir,current)
  calls=0
  const b=await history(f.dir,current)
  assert.equal(calls,0)
  assert.equal(b.provisional,true)
  assert.deepEqual(b.commits,a.commits)
  f.save('fresh.txt','A\n');const id=f.commit('A fast change','Alex','Two lines of explanation.')
  calls=0
  const c=await history(f.dir,{...current,incremental:true,known:a.version})
  assert.equal(calls,0)
  assert.equal(c.prepend,a.left.id)
  assert.equal(c.left.id,id)
  assert.equal(c.head.id,id)
  assert.equal(c.provisional,true)
  const d=await history(f.dir,{focused:true})
  assert.deepEqual(c.commits,[d.commits[0]])
  assert.deepEqual(d.commits.slice(1),b.commits)
  assert.notEqual(c.version,d.version)
  f.git('switch','-q','main')
  const next=await history(f.dir,current)
  assert.equal(next.left.ref,'refs/heads/main')
  assert.equal(next.commits[0].id,f.git('rev-parse','main'))
})

test('a non-HEAD chat follows the correct loose tip and rechecks packed refs and rewrites',async t=>{
  const f=demo('en')
  t.after(f.clean)
  const ref='refs/heads/main'
  const active={focused:true,quick:true,left:ref}
  const a=await history(f.dir,active)
  const other=await history(f.dir,{focused:true,quick:true})
  const before=other.left.id
  f.git('update-ref',ref,before)
  const b=await history(f.dir,{...active,known:a.version,incremental:true})
  assert.equal(b.left.id,before)
  assert.ok(!b.prepend)
  f.git('pack-refs','--all')
  const c=await history(f.dir,active)
  assert.ok(!c.provisional)
  f.git('update-ref',ref,a.left.id)
  const d=await history(f.dir,active)
  assert.equal(d.commits[0].id,a.left.id)
  assert.equal(d.head.id,before)
  fs.writeFileSync(path.join(f.dir,'.git','shallow'),a.left.id+'\n')
  const shallow=await history(f.dir,active)
  assert.deepEqual(shallow.commits.map(c=>c.id),[a.left.id])
  assert.ok(!shallow.provisional)
})

test('cold chat opens overlap refs and graph reads without trusting mismatched tips',async t=>{
  const f=demo('en')
  t.after(f.clean)
  high=calls=0
  const a=await history(f.dir,{focused:true,left:'refs/heads/main',quick:true})
  assert.equal(a.left.id,f.git('rev-parse','main'))
  assert.equal(a.commits[0].id,a.left.id)
  assert.equal(high,2)
  // Emulate a ref that moved between the two reads. Only a walk whose
  // first ID matches the refs snapshot may reach the UI.
  const branch='refs/heads/earlier'
  f.git('branch','earlier','main~1')
  redirect=branch
  const b=await history(f.dir,{focused:true,left:branch,quick:true})
  assert.equal(redirect,null)
  assert.notEqual(b.left.id,b.head.id)
  assert.equal(b.left.id,f.git('rev-parse','main~1'))
  assert.equal(b.commits[0].id,b.left.id)
})

test('a warm chat sees main and its remote on the first read after a ref-only update',async t=>{
  const f=demo('en')
  t.after(f.clean)
  const current={focused:true,quick:true,left:'refs/heads/feature/streak'}
  const local='refs/heads/main',remote='refs/remotes/origin/main'
  const tip=f.git('rev-parse','HEAD'),parent=f.git('rev-parse','HEAD~1')
  const first=await history(f.dir,current)
  let version=first.version
  for(const [ref,id,returning] of [[remote,parent,true],[local,parent,false],[remote,'',false],
      [remote,tip,true],[local,tip,true],[remote,parent,false]]){
    if(id)f.git('update-ref',ref,id)
    else f.git('update-ref','-d',ref)
    const page=await history(f.dir,returning?current:{...current,known:version,incremental:true})
    assert.ok(!page.unchanged,'the selected branch stayed put, but another visible pointer moved')
    assert.notEqual(page.version,version)
    assert.equal(page.branches.find(r=>r.ref===ref)?.id||'',id)
    assert.equal(page.left.id,tip)
    assert.deepEqual(page.commits,first.commits)
    version=page.version
    calls=0
    const again=await history(f.dir,{...current,known:version})
    assert.equal(again.unchanged,true)
    assert.equal(calls,0,'steady-state reads still avoid a Git process')
  }
})
