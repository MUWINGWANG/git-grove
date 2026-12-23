'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {demo}=require('../scripts/fixture')
const {history}=require('../git')

test('following a conversation shows only its ancestry, even when another branch is checked out',async t=>{
  const f=demo('en')
  t.after(f.clean)
  const before=f.git('rev-parse','HEAD')
  const ref='refs/heads/main'
  const page=await history(f.dir,{focused:true,left:ref})
  assert.equal(page.left.ref,ref)
  assert.equal(page.base.id,'')
  assert.equal(page.commits[0].id,f.git('rev-parse',ref))
  assert.deepEqual(page.commits.map(c=>c.id),f.git('log','--topo-order','--format=%H',ref).split('\n'))
  assert.ok(!page.commits.some(c=>c.id===before))
  assert.ok((await history(f.dir,{focused:true,left:ref,known:page.version})).unchanged)
  assert.notEqual((await history(f.dir,{focused:true})).version,page.version)
  assert.equal(f.git('rev-parse','HEAD'),before)
  assert.equal(f.git('status','--porcelain'),'')
})

test('a removed conversation branch cannot silently show another checkout',async t=>{
  const f=demo('en')
  t.after(f.clean)
  const branch='refs/heads/scratch'
  f.git('branch','scratch')
  const a=await history(f.dir,{focused:true,left:branch})
  f.git('branch','-D','scratch')
  const b=await history(f.dir,{focused:true,left:branch,known:a.version})
  assert.equal(b.missing,true)
  assert.equal(b.commits.length,0)
  assert.equal(b.left.ref,branch)
  assert.ok(b.branches.length)
})

test('a canceled selection cannot start another Git traversal',async t=>{
  const f=demo()
  t.after(f.clean)
  await assert.rejects(history(f.dir,{focused:true},AbortSignal.abort()),{name:'AbortError'})
})

test('a slow open can show an exact topological prefix without guessing past a merge',async t=>{
  const {prefix}=require('../git')
  const f=demo('en')
  t.after(f.clean)
  for(const left of ['','refs/heads/main','refs/heads/feature/streak']){
    const hint=await prefix(f.dir,{left})
    const full=await history(f.dir,{focused:true,left})
    assert(hint.partial&&hint.commits.length>0&&hint.commits.length<=32)
    assert.deepEqual(hint.commits,full.commits.slice(0,hint.commits.length))
    assert.equal(hint.left.id,full.left.id)
    assert.equal(hint.version,'')
    assert(!hint.commits.slice(0,-1).some(c=>c.parents.length>1))
  }
  await assert.rejects(prefix(f.dir,{left:'--all'}))
  await assert.rejects(prefix(f.dir,{left:'refs/heads/main~1'}))
  await assert.rejects(prefix(f.dir,{left:'refs/heads/absent'}))
  await assert.rejects(prefix(f.dir,{left:''},AbortSignal.abort()),{name:'AbortError'})
})
