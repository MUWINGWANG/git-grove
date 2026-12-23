'use strict'
// Stage only the files used by the desktop app. Never package the checkout.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')
const {version} = require('../package.json')
const root = path.dirname(__dirname)
const staged = path.join(__dirname, '.cache', 'bundle')
const core = path.join(staged, 'core')
assert.equal(process.arch, 'x64')
assert(['win32', 'linux'].includes(process.platform))
assert(/^\d+\.\d+\.\d+$/.test(version))
fs.mkdirSync(path.dirname(staged), {recursive:true})
fs.rmSync(staged, {recursive:true, force:true})
fs.mkdirSync(path.join(core, 'web'), {recursive:true})
for (const file of ['LICENSE', 'server.js', 'git.js', 'watch.js', 'web/index.html',
  'web/grove.svg', 'web/icon.png', 'web/app.js', 'web/style.css', 'web/graph.js',
  'web/rail.js', 'web/rail.css', 'web/hover.js']) {
  fs.copyFileSync(path.join(root, file), path.join(core, file))
}
if (process.platform === 'linux') buildGit()

function buildGit() {
  // Upstream Git 2.45+ supports --no-lazy-fetch. Some current distributions
  // still ship older versions, so include a separate local-only executable.
  const gitVersion = '2.56.1'
  const source = 'git-' + gitVersion + '.tar.xz'
  const sha = 'f0b0bf89264b9bd2e1c640363e7529643989da76281600473c50745cd34a607f'
  const dest = path.join(staged, 'git')
  const tmp = fs.mkdtempSync(path.join(__dirname, '.cache', 'git-build-'))
  const archive = path.join(tmp, source)
  const tree = path.join(tmp, 'git-' + gitVersion)
  const env = {HOME:tmp, PATH:'/usr/bin:/bin', LC_ALL:'C', GIT_CONFIG_NOSYSTEM:'1', GIT_CONFIG_GLOBAL:'/dev/null'}
  const run = (cmd, args, cwd = tmp) => execFileSync(cmd, args, {cwd, env, stdio:'inherit'})
  try {
    run('curl', ['--disable', '--fail', '--show-error', '--silent', '--location', '--proto', '=https',
      '--proto-redir', '=https', '--retry', '2', '--connect-timeout', '20', '--max-time', '150',
      '--output', archive, 'https://mirrors.edge.kernel.org/pub/software/scm/git/' + source])
    assert.equal(createHash('sha256').update(fs.readFileSync(archive)).digest('hex'), sha)
    run('tar', ['-xJf', archive])
    run('make', ['-j3', '-s', 'git', 'prefix=/usr', 'CFLAGS=-O2', 'NO_RUST=1',
      'NO_GETTEXT=1', 'NO_OPENSSL=1', 'NO_CURL=1', 'NO_EXPAT=1', 'NO_PERL=1',
      'NO_TCLTK=1', 'NO_PYTHON=1', 'NO_UNIX_SOCKETS=1'], tree)
    const git = path.join(dest, 'bin', 'git')
    fs.mkdirSync(path.dirname(git), {recursive:true})
    fs.copyFileSync(path.join(tree, 'git'), git)
    fs.chmodSync(git, 0o755)
    assert.equal(execFileSync(git, ['--no-lazy-fetch', '--version'], {env, encoding:'utf8'}).trim(), 'git version ' + gitVersion)
    fs.copyFileSync(path.join(tree, 'COPYING'), path.join(dest, 'COPYING'))
    fs.writeFileSync(path.join(dest, 'SOURCE.txt'), [
      'Git ' + gitVersion + ' is distributed as a separate program under GPL-2.0-only.',
      'https://github.com/MUWINGWANG/git-grove/releases/download/v' + version + '/' + source,
      'https://github.com/MUWINGWANG/git-grove/blob/v' + version + '/desktop/prepare.js',
      ''
    ].join('\n'))
  } finally {
    fs.rmSync(tmp, {recursive:true, force:true})
  }
}
