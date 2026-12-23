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
  const {history,details}=(()=>{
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
  assert.equal(calls,4,'hover and click must share one in-flight detail load')
})
