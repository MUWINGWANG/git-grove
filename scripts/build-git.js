'use strict'
// Build a separate Git CLI for the Mac bundle using the upstream sources.
// Ship the unmodified source archive beside the app in the same release,
// including the build instructions here and Git's GPLv2 COPYING notice.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {execFileSync} = require('node:child_process')

assert(process.platform === 'darwin' && process.arch === 'arm64', 'Use an Apple silicon Mac')
const dist = path.resolve(__dirname, '../dist')
const runtime = path.join(dist, 'git-runtime')
const version = '2.56.1'
const source = 'git-' + version + '.tar.xz'
// Pinned from https://mirrors.edge.kernel.org/pub/software/scm/git/sha256sums.asc
const digest = 'f0b0bf89264b9bd2e1c640363e7529643989da76281600473c50745cd34a607f'
const upstream = 'https://mirrors.edge.kernel.org/pub/software/scm/git/' + source
const archive = path.join(dist, source)
const sha256 = file => createHash('sha256').update(fs.readFileSync(file)).digest('hex')
fs.mkdirSync(dist, {recursive:true})
const tmp = fs.mkdtempSync(path.join(dist, '.git-build-'))
const tree = path.join(tmp, 'git-' + version)
const env = {HOME:tmp, PATH:'/usr/bin:/bin:/usr/sbin:/sbin', LC_ALL:'C',
  MACOSX_DEPLOYMENT_TARGET:'13.0', GIT_CONFIG_GLOBAL:'/dev/null', GIT_CONFIG_NOSYSTEM:'1'}
if (process.env.DEVELOPER_DIR) env.DEVELOPER_DIR = process.env.DEVELOPER_DIR
const read = (cmd, ...args) => execFileSync(cmd, args, {cwd:tmp, env, encoding:'utf8'}).trim()
try {
  console.log('Upstream Git ' + version, upstream)
  const input = fs.existsSync(archive) ? archive : path.join(tmp, source)
  if (input !== archive) {
    execFileSync('/usr/bin/curl', ['--disable', '--fail', '--show-error', '--silent',
      '--location', '--proto', '=https', '--proto-redir', '=https',
      '--retry', '2', '--connect-timeout', '20', '--max-time', '180',
      '--output', input, upstream], {stdio:'inherit'})
  }
  assert.equal(sha256(input), digest, 'Unexpected Git source checksum')
  if (input !== archive) fs.renameSync(input, archive)
  console.log(digest + '  ' + source)
  execFileSync('/usr/bin/tar', ['-xJf', archive], {cwd:tmp, env, stdio:'inherit'})
  // Only built-in commands are used. No transports or scripting runtimes
  // are installed, and our executable must only link against system libraries.
  execFileSync('/usr/bin/make', ['-s', '-j', '3', 'git', 'CC=clang',
    'CFLAGS=-O2 -arch arm64 -mmacosx-version-min=13.0', 'LDFLAGS=-arch arm64',
    'prefix=/usr', 'NO_DARWIN_PORTS=1', 'NO_HOMEBREW=1', 'USE_HOMEBREW_LIBICONV=',
    'NO_RUST=1', 'NO_CURL=1', 'NO_EXPAT=1', 'NO_GETTEXT=1', 'NO_OPENSSL=1',
    'NO_PERL=1', 'NO_TCLTK=1', 'NO_PYTHON=1', 'NO_UNIX_SOCKETS=1'],
    {cwd:tree, env, stdio:'inherit'})
  const git = path.join(tree, 'git')
  assert.equal(read(git, '--version'), 'git version ' + version)
  assert.equal(read('/usr/bin/lipo', '-archs', git), 'arm64')
  const minimum = read('/usr/bin/otool', '-l', git).match(/^\s*minos\s+(\S+)/m)
  assert(minimum && Number.parseFloat(minimum[1]) <= 13, 'Git requires a newer macOS')
  for (const line of read('/usr/bin/otool', '-L', git).split('\n').slice(1)) {
    assert(/^\s*\/(?:usr\/lib|System\/Library)\//.test(line), 'Git depends on a non-system library')
  }
  const builtins = new Set(read(git, '--list-cmds=builtins').split('\n'))
  for (const cmd of ['cat-file','config','diff','diff-tree','for-each-ref','init',
    'log','merge-base','remote','rev-list','rev-parse','symbolic-ref','worktree']) {
    assert(builtins.has(cmd), 'Missing built-in Git command ' + cmd)
  }
  fs.mkdirSync(runtime, {recursive:true})
  fs.copyFileSync(git, path.join(runtime, 'git'))
  fs.copyFileSync(path.join(tree, 'COPYING'), path.join(runtime, 'COPYING'))
  console.log('Built standalone Git ' + version + ' for macOS ' + minimum[1] + ' arm64')
} finally {
  fs.rmSync(tmp, {recursive:true, force:true})
}
