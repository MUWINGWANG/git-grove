'use strict'
// Build on an Apple Silicon Mac with Apple's command-line tools and the
// official Node.js tarball (actions/setup-node). No npm install is necessary.
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const assert = require('node:assert/strict')
const {version} = require('../package.json')
const root = path.resolve(__dirname, '..')
const run = (tool, ...args) => execFileSync(tool, args, {cwd: root, stdio: 'inherit'})
const read = (tool, ...args) => execFileSync(tool, args, {cwd: root, encoding: 'utf8'}).trim()
const mkdir = dir => fs.mkdirSync(dir, {recursive: true})
assert.equal(process.platform, 'darwin', 'Use a macOS build runner')
assert.equal(process.arch, 'arm64', 'Use an Apple Silicon build runner')
const [major, minor] = process.versions.node.split('.').map(Number)
assert(major > 22 || major === 22 && minor >= 12, 'Node.js 22.12 or newer required')
assert(/^\d+\.\d+\.\d+$/.test(version))
const node = fs.realpathSync(process.execPath)
const license = path.resolve(path.dirname(node), '..', 'LICENSE')
assert(fs.existsSync(license) && fs.readFileSync(license, 'utf8').includes('Node.js'),
  'Use the official Node.js macOS arm64 distribution with its LICENSE')
for (const line of read('otool', '-L', node).split('\n').slice(1)) {
  assert(/^\s*\/(?:usr\/lib|System\/Library)\//.test(line), 'Node must not require external shared libraries')
}
const dist = path.join(root, 'dist')
mkdir(dist)
const git = path.join(dist, 'git-runtime', 'git')
const gitVersion = read(git, '--version').match(/^git version (\d+\.\d+\.\d+)$/)?.[1]
assert(gitVersion, 'Expected a release build of Git')
const source = 'git-' + gitVersion + '.tar.xz'
fs.accessSync(path.join(dist, source), fs.constants.R_OK)
const tmp = fs.mkdtempSync(path.join(dist, '.mac-build-'))
const app = path.join(tmp, 'Git Grove.app')
const mac = path.join(app, 'Contents/MacOS')
const res = path.join(app, 'Contents/Resources')
const archive = 'Git-Grove-macOS-arm64.zip'
const sign = file => run('codesign', '--force', '--sign', '-', '--timestamp=none', file)
const compile = (source, bin) => run('swiftc', '-O', '-target', 'arm64-apple-macosx13.0',
  source, '-o', path.join(mac, bin))
try {
  mkdir(mac)
  mkdir(res)
  // The bundle must never contain a project list, local server state,
  // a private screenshot, test repositories, or the build user's settings.
  for (const file of ['LICENSE', 'git.js', 'server.js','watch.js','fetch.js','agent-sources.js','follow.js','quick.js', 'scripts/rail-host.js', 'native/Desktop.js',
    'web/index.html', 'web/app.js', 'web/graph.js', 'web/grove.svg', 'web/style.css',
    'web/hover.js','web/follow.js', 'web/rail.js', 'web/rail.css']) {
    mkdir(path.dirname(path.join(res, file)))
    fs.copyFileSync(path.join(root, file), path.join(res, file))
  }
  fs.copyFileSync(license, path.join(res, 'LICENSE-Node.txt'))
  fs.copyFileSync(path.join(dist, 'git-runtime', 'COPYING'), path.join(res, 'COPYING-Git.txt'))
  fs.copyFileSync(git, path.join(mac, 'git'))
  fs.chmodSync(path.join(mac, 'git'), 0o755)
  fs.writeFileSync(path.join(res, 'Git-source.txt'), [
    'Git ' + gitVersion + ' is a separate program distributed under GPL-2.0-only.',
    'Source archive: https://github.com/MUWINGWANG/git-grove/releases/download/v' + version + '/' + source,
    'Build instructions: https://github.com/MUWINGWANG/git-grove/blob/v' + version + '/scripts/build-git.js',
    ''
  ].join('\n'))
  fs.copyFileSync(node, path.join(mac, 'node'))
  fs.chmodSync(path.join(mac, 'node'), 0o755)
  const icons = path.join(tmp, 'Grove.iconset')
  mkdir(icons)
  for (const size of [16, 32, 128, 256, 512]) {
    for (const scale of [1, 2]) {
      const filename = 'icon_' + size + 'x' + size + (scale === 2 ? '@2x' : '') + '.png'
      const px = String(size * scale)
      read('sips', '-z', px, px, 'web/icon.png', '--out', path.join(icons, filename))
    }
  }
  run('iconutil', '-c', 'icns', icons, '-o', path.join(res, 'Grove.icns'))
  const info = path.join(app, 'Contents/Info.plist')
  fs.writeFileSync(info, JSON.stringify({
    CFBundleName: 'Git Grove', CFBundleDisplayName: 'Git Grove', CFBundleExecutable: 'GitGrove',
    CFBundleIdentifier: 'com.muwingwang.gitgrove', CFBundleIconFile: 'Grove.icns',
    CFBundlePackageType: 'APPL', CFBundleInfoDictionaryVersion: '6.0',
    CFBundleVersion: version, CFBundleShortVersionString: version, LSMinimumSystemVersion: '13.0',
    LSUIElement: true, NSHighResolutionCapable: true, NSPrincipalClass: 'NSApplication'
  }))
  run('plutil', '-convert', 'xml1', info)
  compile('native/Attach.swift', 'GroveRail')
  compile('native/Desktop.swift', 'GitGrove')
  // Sign each executable first so unpacking preserves the outer code seal.
  sign(path.join(mac, 'git'))
  sign(path.join(mac, 'node'))
  sign(path.join(mac, 'GroveRail'))
  sign(app)
  const zip = path.join(tmp, archive)
  run('ditto', '-c', '-k', '--norsrc', '--keepParent', app, zip)
  // Verify exactly what will be downloaded, including executable bits.
  const unpacked = path.join(tmp, 'unpacked')
  run('ditto', '-x', '-k', zip, unpacked)
  const check = path.join(unpacked, 'Git Grove.app')
  run('codesign', '--verify', '--deep', '--strict', check)
  const bin = path.join(check, 'Contents/MacOS')
  assert.equal(read(path.join(bin, 'node'), '--version'), process.version)
  assert.equal(read(path.join(bin, 'git'), '--version'), 'git version ' + gitVersion)
  run(path.join(bin, 'GroveRail'), '--test-placement')
  const home = path.join(tmp, 'test-home')
  mkdir(home)
  execFileSync(path.join(bin, 'GitGrove'), ['--self-test'], {
    cwd: home, timeout: 30000, stdio: 'inherit',
    env: {HOME: home, PATH: '/usr/bin:/bin', TMPDIR: home}
  })
  fs.renameSync(zip, path.join(dist, archive))
  run(process.execPath, 'scripts/build-dmg.js')
  const files = [archive.replace(/\.zip$/, '.dmg'), archive, source]
  const checksums = files.map(file => {
    const hash = read('shasum', '-a', '256', path.join(dist, file)).split(' ')[0]
    assert(/^[a-f0-9]{64}$/.test(hash))
    return hash + '  ' + file + '\n'
  }).join('')
  fs.writeFileSync(path.join(dist, 'SHA256SUMS.txt'), checksums)
  console.log('Verified macOS arm64 app · Node ' + process.version + ' · Git ' + gitVersion)
} finally {
  fs.rmSync(tmp, {recursive: true, force: true})
}
