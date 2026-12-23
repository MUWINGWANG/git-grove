'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const child=require('node:child_process')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {promisify}=require('node:util')

// Count actual commands, rather than asserting timing on a shared test runner.
test('a no-op refresh takes one ref snapshot, including detached HEAD',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'grove-ref-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const env={HOME:root,PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
    GIT_AUTHOR_NAME:'Example',GIT_AUTHOR_EMAIL:'test@example.invalid',
    GIT_COMMITTER_NAME:'Example',GIT_COMMITTER_EMAIL:'test@example.invalid'}
  const run=(...args)=>child.execFileSync('git',args,{cwd:root,env,encoding:'utf8'}).trim()
  const exec=promisify(child.execFile)
  let calls=0
  const instrumented=(...args)=>{calls++;return exec(...args)}
  const fn=child.execFile
  const {history,details,fileDiff,digest}=(()=>{
    child.execFile=Object.assign(function(){},{[promisify.custom]:instrumented})
    try{return require('../git')}finally{child.execFile=fn}
  })()
  run('init','--template=','-q','-b','main')
  assert.equal((await history(root,{})).head.ref,'refs/heads/main')
  const credit='Co-authored-by: Codex <codex@openai.com>'
  run('commit','--allow-empty','-qm','Test snapshot','-m',credit)
  assert.equal(run('log','-1','--format=%B'),'Test snapshot\n\n'+credit)
  run('branch','second')
  const a=await history(root,{})
  assert.equal(a.head.ref,'refs/heads/main')
  assert.equal(a.head.id,a.common)
  calls=0
  assert.equal((await history(root,{known:a.version})).unchanged,true)
  assert.equal(calls,1)
  run('switch','-q','--detach')
  const b=await history(root,{known:a.version})
  assert.equal(b.head.ref,'HEAD')
  assert.equal(b.head.id,a.head.id)
  assert.equal(b.commits.length,1)
  calls=0
  const [c,d]=await Promise.all([details(root,{id:b.head.id}),details(root,{id:b.head.id})])
  assert.deepEqual(c,d)
  assert.ok(calls<=3,'concurrent clicks must share one detail load')
  fs.writeFileSync(path.join(root,'sample'),'Updated\n')
  run('add','sample')
  run('commit','-qm','Next snapshot','-m',credit)
  assert.equal(run('log','-1','--format=%B'),'Next snapshot\n\n'+credit)
  calls=0
  const h=await history(root,{})
  assert.deepEqual([h.ahead,h.behind,h.common],[1,0,a.head.id])
  assert.equal(calls,2,'the graph already identifies the unique common ancestor')
  const id=h.head.id
  calls=0
  const preview=await details(root,{id,preview:true})
  assert.equal(preview.files[0].name,'sample')
  assert.ok(calls<=2,'a hover should not walk branch ancestry')
  calls=0
  const patch=await fileDiff(root,{id,parent:preview.parent,index:0})
  assert.match(patch.patch,/Updated/)
  assert.equal(calls,1,'opening a diff should reuse the file list from hover')
  run('branch','-f','main',id)
  calls=0
  const current=await details(root,{id})
  assert.ok(current.contains.includes('refs/heads/main'))
  assert.deepEqual(current.files,preview.files)
  assert.ok(calls<=2,'only origin and branch membership are mutable')
  run('branch','-f','main',a.head.id)
  assert.ok(!(await details(root,{id})).contains.includes('refs/heads/main'))
  await assert.rejects(details(root,{id,parent:id}))
  calls=0
  const {watch}=require('../watch')
  const stream=new (require('node:events').EventEmitter)()
  stream.writeHead=()=>{}
  await new Promise((resolve,reject)=>{
    stream.write=value=>{if(value.trim())resolve();return true}
    stream.end=()=>reject(Error('unable to watch local repository'))
    watch(fs.realpathSync(root),stream)
  })
  stream.emit('close')
  assert.equal(calls,0,'watching an ordinary .git directory needs no Git subprocess')
  const {configure,act}=require('../server')
  const dir=fs.realpathSync(root)
  fs.writeFileSync(path.join(root,'projects.json'),JSON.stringify([dir]))
  configure({folder:root,manualOnly:true})
  const repo=digest(dir)
  assert.equal((await act({op:'project',repo})).project.id,repo)
  await assert.rejects(act({op:'project',repo:digest(path.dirname(dir))}))
  assert.equal(calls,0,'restoring a saved project needs no Git subprocess')

  // Changing history boundaries must invalidate both the graph and file list
  // even if the branch tip stayed put.
  const clone=fs.mkdtempSync(path.join(os.tmpdir(),'grove-shallow-'))
  t.after(()=>fs.rmSync(clone,{recursive:true,force:true}))
  run('branch','-f','main',id)
  run('clone','-q','--no-local','--depth=1','--branch=main',root,clone)
  const shallow=await history(clone,{})
  assert.deepEqual(shallow.commits[0].parents,[])
  assert.deepEqual((await details(clone,{id})).parents,[])
  run('-C',clone,'fetch','-q','--unshallow')
  const deeper=await history(clone,{known:shallow.version})
  assert.deepEqual(deeper.commits[0].parents,[a.head.id])
  assert.deepEqual((await details(clone,{id})).parents,[a.head.id])

  const linked=path.join(root,'linked')
  run('worktree','add','-q','-b','linked',linked)
  const last=await history(linked,{})
  calls=0
  assert.equal((await history(linked,{known:last.version})).unchanged,true)
  assert.equal(calls,1,'stable linked worktrees should also use just one ref snapshot')
})
