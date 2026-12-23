'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const child=require('node:child_process')
const fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {promisify}=require('node:util')

test('append one verified HEAD without replaying history, and fall back on graph changes',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'grove-increment-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const env={HOME:dir,PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
    GIT_AUTHOR_NAME:'Demo',GIT_AUTHOR_EMAIL:'test@example.invalid',
    GIT_COMMITTER_NAME:'Demo',GIT_COMMITTER_EMAIL:'test@example.invalid'}
  const run=(...args)=>child.execFileSync('git',args,{cwd:dir,env,encoding:'utf8'}).trim()
  const commit=(subject,...extra)=>{
    const trailer='Co-authored-by: Codex <codex@openai.com>'
    run('commit',...extra,'--allow-empty','-qm',subject,'-m',trailer)
    assert.equal(run('log','-1','--format=%B'),subject+'\n\n'+trailer)
  }
  const fn=child.execFile,exec=promisify(fn)
  let calls=0
  child.execFile=Object.assign(function(){},{[promisify.custom]:(...args)=>{calls++;return exec(...args)}})
  const {history}=require('../git')
  child.execFile=fn
  run('init','--template=','-q','-b','main')
  const read=known=>history(dir,{known,incremental:true})
  commit('First')
  let prior=await read()
  for(const label of ['Next · 新增','Update','New tip']){
    commit(label)
    calls=0
    const d=await read(prior.version)
    assert.equal(calls,1)
    assert.equal(d.prepend,prior.head.id)
    assert.deepEqual(d.commits.map(c=>c.s),[label])
    const full=await history(dir,{})
    assert.deepEqual([...d.commits,...prior.commits],full.commits)
    assert.equal(d.ahead,full.ahead)
    assert.equal(d.common,full.common)
    prior=full
    if(label==='Next · 新增'){
      run('branch','baseline')
      prior=await read(prior.version)
      assert.equal(prior.prepend,undefined)
    }
  }
  commit('Rewritten','--amend')
  const rewritten=await read(prior.version)
  assert.equal(rewritten.prepend,undefined)
  assert.equal(rewritten.commits.length,4)
  run('switch','-q','baseline')
  commit('Side')
  const side=await read(rewritten.version)
  assert.equal(side.prepend,undefined)
  commit('Diverged')
  assert.equal((await read(side.version)).prepend,undefined)
  run('switch','-q','main')
  const main=await read()
  const trailer='Co-authored-by: Codex <codex@openai.com>'
  run('merge','-q','--no-ff','baseline','-m','Merge\n\n'+trailer)
  assert.equal(run('log','-1','--format=%B'),'Merge\n\n'+trailer)
  const merged=await read(main.version)
  assert.equal(merged.prepend,undefined)
  assert.equal(merged.commits[0].parents.length,2)
  commit('Catch up 1')
  commit('Catch up 2')
  assert.equal((await read(merged.version)).prepend,undefined)
})
