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
    require('node:child_process').execFileSync('git', ['init', '-q'], {
      cwd:sample, env:{HOME:folder, PATH:'/usr/bin:/bin', GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_GLOBAL:'/dev/null'}
    })
    await assert.rejects(act({op:'focus', path:path.join(folder, 'missing')}))
    const selected = await act({op:'focus', path:sample})
    assert.equal(selected.projects.length, 1)
    assert.equal(selected.projects[0].id, selected.id)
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
