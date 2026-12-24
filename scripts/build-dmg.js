'use strict'
// Reuse the tested app archive so both downloads contain the same app.
const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const {execFileSync} = require('node:child_process')

assert.equal(process.platform, 'darwin', 'Use a macOS build runner')
const dist = path.resolve(__dirname, '..', 'dist')
const name = 'Git-Grove-macOS-arm64'
const archive = path.join(dist, name + '.zip')
fs.accessSync(archive, fs.constants.R_OK)
const temp = fs.mkdtempSync(path.join(dist, '.dmg-build-'))
const mount = path.join(temp, 'mount')
const raw = path.join(temp, 'raw.dmg')
const image = path.join(temp, name + '.dmg')
const run = (tool, ...args) => execFileSync('/usr/bin/' + tool, args, {
  stdio: 'inherit', timeout: 120000
})
const {version} = require('../package.json')
const volume = 'Git Grove ' + version
const modules = path.join(temp, 'modules')
const layout = mode => execFileSync('python3', [path.join(__dirname, 'dmg-layout.py'), mode, mount, volume], {
  env: {...process.env, PYTHONPATH: modules, PYTHONNOUSERSITE: '1'}, stdio: 'inherit', timeout: 30000
})
const app = 'Git Grove.app'
const applications = path.join(mount, 'Applications')
let mounted = false

function withImage(file, mode, action) {
  // Never address the volume by name. The user may have another copy open.
  fs.mkdirSync(mount, {recursive: true})
  run('hdiutil', 'attach', '-quiet', mode, '-nobrowse', '-noautoopen',
    '-mountpoint', mount, file)
  mounted = true
  try {
    action()
  } finally {
    run('hdiutil', 'detach', '-quiet', mount)
    mounted = false
  }
}

try {
  execFileSync('python3', ['-m', 'pip', 'install', '--disable-pip-version-check',
    '--target', modules, '--only-binary=:all:', '--require-hashes', '-r',
    path.join(__dirname, 'dmg-requirements.txt')], {stdio: 'inherit', timeout: 120000})
  run('swift', path.join(__dirname, 'Installer.swift'), version, temp,
    path.join(__dirname, '..', 'assets', 'installer.png'))
  // A blank volume avoids copying Finder attributes into signed executables.
  run('hdiutil', 'create', '-quiet', '-volname', volume, '-fs', 'HFS+',
    '-size', '192m', '-nospotlight', raw)
  withImage(raw, '-readwrite', () => {
    run('ditto', '-x', '-k', '--norsrc', '--noextattr', '--noacl', archive, mount)
    assert(fs.lstatSync(path.join(mount, app)).isDirectory())
    fs.symlinkSync('/Applications', applications)
    fs.mkdirSync(path.join(mount, '.background'))
    run('tiffutil', '-cathidpicheck', path.join(temp, 'guide-1.tiff'), path.join(temp, 'guide-2.tiff'),
      '-out', path.join(mount, '.background', 'guide.tiff'))
    layout('write')
  })
  run('hdiutil', 'convert', raw, '-format', 'UDZO', '-o', image)
  run('hdiutil', 'verify', '-quiet', image)
  withImage(image, '-readonly', () => {
    layout('verify')
    const entries = fs.readdirSync(mount).filter(file => !file.startsWith('.')).sort()
    assert.deepEqual(entries, ['Applications', app])
    assert.equal(fs.readlinkSync(applications), '/Applications')
    run('codesign', '--verify', '--deep', '--strict', path.join(mount, app))
  })
  fs.renameSync(image, path.join(dist, name + '.dmg'))
  console.log('Verified disk image, app and Applications link · dist/' + name + '.dmg')
} finally {
  if (!mounted) fs.rmSync(temp, {recursive: true, force: true})
}
