'use strict'
const {version} = require('../package.json')
const {devDependencies} = require('./package.json')
module.exports = {
  appId: 'com.muwingwang.gitgrove',
  productName: 'Git Grove',
  electronVersion: devDependencies.electron,
  extraMetadata: {version},
  npmRebuild: false,
  asar: true,
  files: [
    'main.js', 'self-test.js',
    {from: '.cache/bundle/core', to: 'core', filter: ['**/*']}
  ],
  publish: null,
  win: {
    icon: '../web/icon.png',
    target: ['nsis'],
    executableName: 'Git Grove'
  },
  nsis: {
    artifactName: 'Git-Grove-Windows-x64.exe',
    oneClick: false,
    allowToChangeInstallationDirectory: true,
    runAfterFinish: false,
    perMachine: false
  },
  linux: {
    icon: '../web/icon.png',
    target: ['deb'],
    category: 'Development',
    executableName: 'git-grove',
    extraResources: [{from: '.cache/bundle/git', to: 'git', filter: ['**/*']}]
  },
  deb: {
    artifactName: 'Git-Grove-Linux-amd64.deb',
    depends: ['libgtk-3-0', 'libnotify4', 'libnss3', 'libxss1', 'libxtst6', 'xdg-utils',
      'libatspi2.0-0', 'libuuid1', 'libsecret-1-0', 'libgbm1', 'libasound2', 'zlib1g']
  }
}
