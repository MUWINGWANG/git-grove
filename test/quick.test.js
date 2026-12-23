'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {promisify}=require('node:util')
const child=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
const {demo}=require('../scripts/fixture')
const original=child.execFile,exec=promisify(original)
let calls=0
child.execFile=Object.assign(function(){},{[promisify.custom]:(...args)=>{calls++;return exec(...args)}})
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
