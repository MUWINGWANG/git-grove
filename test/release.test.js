'use strict'
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const load = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8')

test('desktop, extensions and lockfiles agree on the application version', () => {
  const {version} = require('../package.json')
  for (const file of ['desktop/package.json', 'integrations/editor/package.json', '.codex-plugin/plugin.json']) {
    assert.equal(JSON.parse(load(file)).version, version, file)
  }
  for (const file of ['package-lock.json', 'desktop/package-lock.json']) {
    const lock = JSON.parse(load(file))
    assert.equal(lock.version, version)
    assert.equal(lock.packages[''].version, version)
  }
  assert.ok(load('docs/releases/v' + version + '.md').trim())
})

test('both README headers link directly to all three latest installers', () => {
  for (const file of ['README.md', 'README.zh-CN.md']) {
    const header = load(file).split('\n').slice(0, 5).join('\n')
    for (const target of ['macOS-arm64.dmg', 'Windows-x64.exe', 'Linux-amd64.deb', 'macOS-arm64.zip']) {
      assert.ok(header.includes('](https://github.com/MUWINGWANG/git-grove/releases/latest/download/Git-Grove-' + target + ')'), target)
    }
  }
})
