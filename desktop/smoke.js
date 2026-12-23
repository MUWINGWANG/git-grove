'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {spawnSync} = require('node:child_process')
const dist = path.join(__dirname, 'dist')
const log = path.join(dist, 'self-test.log')
fs.writeFileSync(log, 'Git Grove desktop smoke test\n')
function run(exe, args, timeout) {
  const result = spawnSync(exe, args, {encoding:'utf8', windowsHide:!args.includes('--self-test'), timeout})
  const output = [result.stdout, result.stderr, result.error?.message].filter(Boolean).join('\n')
  const report = path.basename(exe) + ' exited ' + result.status + '\n' + output + '\n'
  fs.appendFileSync(log, report)
  console.log(report)
  assert.equal(result.status, 0, path.basename(exe) + ' failed')
}

const hosted = process.env.GITHUB_ACTIONS === 'true' && process.env.RUNNER_ENVIRONMENT === 'github-hosted'
let bin
if (process.platform === 'win32') {
  if (hosted) {
    // Only install in an ephemeral hosted runner. Developer runs use the unpacked binary.
    const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'grove-install-'))
    const target = path.join(temp, 'Grove')
    run(path.join(dist, 'Git-Grove-Windows-x64.exe'), ['/S', '/currentuser', '/D=' + target], 150000)
    bin = path.join(target, 'Git Grove.exe')
  } else bin = path.join(dist, 'win-unpacked', 'Git Grove.exe')
} else {
  assert.equal(process.platform, 'linux')
  bin = hosted ? '/usr/bin/git-grove' : path.join(dist, 'linux-unpacked', 'git-grove')
}
assert(fs.existsSync(bin), 'Packaged executable missing: ' + bin)
run(bin, ['--self-test'], 60000)
