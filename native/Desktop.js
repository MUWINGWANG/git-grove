'use strict'
// Private pipe from the menu-bar app. Do not expose control actions on HTTP.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const readline = require('node:readline')
const {launch} = require('../scripts/rail-host')
const {act,token} = require('../server')
const testing = process.argv.includes('--self-test')
const send = msg => process.stdout.write(msg + '\n')

async function main() {
  const folder = testing ? fs.mkdtempSync(path.join(os.tmpdir(), 'grove-selftest-'))
    : path.join(os.homedir(), 'Library/Application Support/Git Grove')
  if (testing) {
    // This folder is newly created above. A self-test may also add projects.
    process.on('exit', () => fs.rmSync(folder, {recursive:true, force:true}))
  }
  const binary = path.join(path.dirname(process.execPath), 'GroveRail')
  fs.accessSync(binary, fs.constants.X_OK)
  const {GIT} = require('../git')
  fs.accessSync(GIT, fs.constants.X_OK)
  const {url,quit} = await launch({folder, binary: testing ? false : binary,
    manualOnly: testing, port: testing ? 0 : 17643})
  if (testing) {
    const origin = new URL(url).origin
    const assert = require('node:assert/strict')
    const page = await fetch(origin + '/rail')
    assert(page.ok && (await page.text()).includes('rail.js'))
    const projects = await fetch(origin + '/api', {
      method:'POST', headers:{'Content-Type':'application/json',Origin:origin,'X-Grove':token},
      body:JSON.stringify({op:'projects'})
    })
    assert(projects.ok)
    assert.deepEqual(await projects.json(), {projects:[]})
    const sample = path.join(folder, 'Sample project')
    fs.mkdirSync(sample)
    // Exercise the shipped binary with no Git on PATH and no user config.
    assert.equal(fs.realpathSync(GIT), fs.realpathSync(path.join(path.dirname(binary), 'git')))
    const sampleGit = (...args) => require('node:child_process').execFileSync(GIT, args, {
      cwd:sample, encoding:'utf8', env:{HOME:folder, PATH:folder,
        GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_GLOBAL:'/dev/null',
        GIT_AUTHOR_NAME:'Example', GIT_AUTHOR_EMAIL:'sample@example.invalid',
        GIT_COMMITTER_NAME:'Example', GIT_COMMITTER_EMAIL:'sample@example.invalid'}
    }).trim()
    sampleGit('init', '-q', '-b', 'main', '--template=')
    fs.writeFileSync(path.join(sample, 'demo.txt'), 'Git Grove sample\n')
    sampleGit('add', 'demo.txt')
    const credit = 'Co-authored-by: Codex <codex@openai.com>'
    sampleGit('-c', 'maintenance.auto=false', 'commit', '-q', '-m', 'A local sample', '-m', credit)
    assert.equal(sampleGit('log', '-1', '--format=%B'), 'A local sample\n\n' + credit)
    await assert.rejects(act({op:'focus', path:path.join(folder, 'missing')}))
    const selected = await act({op:'focus', path:sample})
    assert.equal(selected.projects.length, 1)
    assert.equal(selected.projects[0].id, selected.id)
    const repo = selected.id
    const history = await act({op:'history', repo})
    assert.equal(history.commits.length, 1)
    const id = history.commits[0].id
    // Exercise the packaged metadata reader and warm path with an
    // isolated chat. No real agent state or window permission is needed.
    sampleGit('branch', 'topic/demo')
    const storage = path.join(folder, '.codex')
    fs.mkdirSync(storage)
    const {DatabaseSync} = require('node:sqlite')
    const db = new DatabaseSync(path.join(storage, 'state_5.sqlite'))
    db.exec('CREATE TABLE threads(id TEXT, name TEXT, cwd TEXT, git_branch TEXT, archived INTEGER)')
    db.prepare('INSERT INTO threads VALUES(?,?,?,?,0)').run('example','Demo chat',sample,'topic/demo')
    db.close()
    let match
    const {createLookup} = require('../agent-sources')
    const listener = require('../follow').createFollower({
      folder, lookup:createLookup({home:folder}), project:require('../server').agentProject,
      emit:value=>{match=value}, watch:false
    })
    await listener.focus({app:'codex',window:'example',title:'Demo chat'})
    listener.close()
    assert.equal(match.project.id,repo)
    assert.equal(match.branch,'refs/heads/topic/demo')
    const query = {op:'history',repo,focused:true,quick:true,left:match.branch}
    assert.equal((await act(query)).commits[0].id,id)
    assert.equal((await act(query)).provisional,true)
    assert.equal(sampleGit('branch','--show-current'),'main')
    const details = await act({op:'details', repo, id})
    assert.equal(details.files[0].name, 'demo.txt')
    assert.match((await act({op:'file', repo, id, index:0})).patch, /Git Grove sample/)
    const {findFetchGit,fetchMain}=require('../fetch')
    const networkGit=await findFetchGit()
    assert(networkGit,'Build runner must provide network-capable Git for the fetch smoke test')
    assert.notEqual(fs.realpathSync(networkGit),fs.realpathSync(GIT))
    const remote=path.join(folder,'Remote repository.git')
    require('node:child_process').execFileSync(networkGit,['clone','--bare','--quiet',sample,remote],
      {env:{...process.env,HOME:folder,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null'},timeout:10000})
    fs.writeFileSync(path.join(sample,'uncommitted.txt'),'Preserve this file\n')
    await fetchMain(sample,{url:remote,branch:'main',executable:networkGit},new AbortController().signal)
    assert.equal(sampleGit('rev-parse','origin/main'),id)
    assert.equal(sampleGit('rev-parse','HEAD'),id)
    assert.equal(sampleGit('status','--porcelain'),'?? uncommitted.txt')
    console.error('PASS · packaged Mac fetch uses network Git and preserves the working tree')
  }
  const lines = readline.createInterface({input:process.stdin})
  lines.once('close', quit)
  lines.on('line', async line => {
    try {
      const p = JSON.parse(line)
      if (typeof p !== 'string' || !path.isAbsolute(p)) throw Error()
      await act({op:'focus', path:p})
      send('selected')
    } catch { send('invalid') }
  })
  send('ready')
}
main().catch(err => {
  process.exitCode = err.code === 'EADDRINUSE' ? 48 : 1
  process.stderr.write('Git Grove startup failed\n')
  process.exit(process.exitCode)
})
