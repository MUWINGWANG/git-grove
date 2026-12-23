'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

test('the Mac desktop bundle uses its own Git, even if system Git is present', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'grove-test-bundle-'))
  t.after(() => fs.rmSync(tmp, {recursive:true, force:true}))
  const contents = path.join(fs.realpathSync(tmp), 'Git Grove.app', 'Contents')
  const moduleFile = path.join(contents, 'Resources', 'git.js')
  fs.mkdirSync(path.dirname(moduleFile), {recursive:true})
  fs.copyFileSync(path.resolve(__dirname, '../git.js'), moduleFile)
  const executable = path.join(contents, 'MacOS', 'git')
  fs.mkdirSync(path.dirname(executable), {recursive:true})
  fs.writeFileSync(executable, '', {mode:0o755})
  assert.equal(require(moduleFile).GIT, executable)
})
