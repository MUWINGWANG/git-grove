'use strict'
// Run after prepare.js has reset the staging directory.
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const staged = path.resolve(__dirname, '..', '.cache', 'bundle', 'host')
fs.mkdirSync(staged, {recursive:true})
const run = (program, args, options={}) => execFileSync(program, args,
  {cwd:__dirname, stdio:'inherit', windowsHide:true, ...options})

if (process.platform === 'linux') {
  run('c++', ['-std=c++17', '-Wall', '-Wextra', '-Wpedantic', '-O2', 'x11.cpp', '-lX11',
    '-o', path.join(staged, 'grove-host')])
} else if (process.platform === 'win32') {
  const vswhere = path.join(process.env['ProgramFiles(x86)'], 'Microsoft Visual Studio', 'Installer', 'vswhere.exe')
  const vs = execFileSync(vswhere, ['-latest', '-products', '*', '-requires',
    'Microsoft.VisualStudio.Component.VC.Tools.x86.x64', '-property', 'installationPath', '-utf8'],
    {encoding:'utf8'}).trim()
  if (!vs) throw Error('Visual Studio x64 C++ build tools required')
  const vc = path.join(vs, 'VC', 'Auxiliary', 'Build', 'vcvars64.bat')
  fs.accessSync(vc)
  run('cmd.exe', ['/d', '/c', 'build.cmd'], {env:{...process.env,GROVE_VC:vc}})
} else {
  throw Error('The host tracker builds on Windows x64 or Linux amd64')
}
