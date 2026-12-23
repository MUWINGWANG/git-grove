'use strict'
const {app, BrowserWindow, dialog, Menu, shell} = require('electron')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {configure, server, start} = require('./core/server')
const {GIT, git} = require('./core/git')

const testing = process.argv.includes('--self-test')
const temporary = testing ? fs.mkdtempSync(path.join(os.tmpdir(), 'grove-app-')) : ''
if (testing) {
  app.setPath('userData', temporary)
  app.setPath('sessionData', temporary)
}
app.enableSandbox()

let win
let chinese = false
const t = (english, zh) => chinese ? zh : english
const githubCommit = /^https:\/\/github\.com\/[a-z\d-]+\/[a-z\d_.-]+\/commit\/(?:[a-f\d]{40}|[a-f\d]{64})$/i

function secureWindow(contents, origin) {
  contents.session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  contents.session.setPermissionCheckHandler(() => false)
  contents.session.on('will-download', event => event.preventDefault())
  contents.session.webRequest.onBeforeRequest((details, callback) => {
    const local = details.url.startsWith(origin + '/')
    const image = details.resourceType === 'image' && details.url.startsWith('data:image/')
    callback({cancel: !(local || image)})
  })
  contents.on('will-attach-webview', event => event.preventDefault())
  contents.on('will-navigate', event => event.preventDefault())
  contents.on('will-redirect', event => event.preventDefault())
  contents.setWindowOpenHandler(({url, disposition}) => {
    if (!testing && disposition !== 'save-to-disk' && githubCommit.test(url)) {
      shell.openExternal(url).catch(() => {})
    }
    return {action:'deny'}
  })
}

async function availableGit() {
  try {
    const version = await git(app.getPath('userData'), ['--version'])
    if (process.platform === 'linux' && GIT !== path.join(process.resourcesPath, 'git', 'bin', 'git')) {
      throw new Error('Bundled Linux Git is missing')
    }
    if (!version.startsWith('git version ')) throw new Error('Invalid Git version')
    return true
  } catch (error) {
    if (testing || process.platform !== 'win32') throw error
    const result = await dialog.showMessageBox({
      type:'info', title:'Git Grove',
      message:t('Install Git for Windows to continue', '请先安装 Git for Windows'),
      detail:t('Install Git 2.45 or later in its default folder and reopen Git Grove.',
        '请将 Git 2.45 或更新版本安装到默认目录后重新打开 Git Grove。'),
      buttons:[t('Open Git website', '打开 Git 官网'), t('Quit', '退出')], cancelId:1
    })
    if (result.response === 0) await shell.openExternal('https://git-scm.com/downloads/win')
    return false
  }
}

async function run() {
  chinese = /^zh\b/i.test(app.getPreferredSystemLanguages()[0] || app.getLocale())
  if (!await availableGit()) return app.quit()
  Menu.setApplicationMenu(null)
  win = new BrowserWindow({
    title:'Git Grove', icon:path.join(__dirname, 'core/web/icon.png'),
    width:1100, height:760, minWidth:440, minHeight:420, show:false,
    webPreferences:{
      sandbox:true, nodeIntegration:false, contextIsolation:true,
      webviewTag:false, webSecurity:true, devTools:false,
      backgroundThrottling:!testing, spellcheck:false
    }
  })
  const sample = testing ? path.join(temporary, 'Sample project') : ''
  configure({
    manualOnly:true, folder:path.join(app.getPath('userData'), 'projects'),
    picker:async () => {
      if (testing) return sample
      const result = await dialog.showOpenDialog(win, {
        title:t('Choose Git project', '选择 Git 项目'), properties:['openDirectory']
      })
      return result.canceled ? '' : result.filePaths[0]
    }
  })
  const target = new URL(await start(0))
  target.searchParams.set('lang', chinese ? 'zh-CN' : 'en')
  secureWindow(win.webContents, target.origin)
  await win.loadURL(target.href)
  if (testing) {
    await require('./self-test')(win.webContents, sample, GIT)
    win.destroy()
    return app.quit()
  }
  win.show()
}

app.on('before-quit', () => {
  server.close()
  server.closeAllConnections()
})
app.on('window-all-closed', () => app.quit())
app.on('quit', () => {
  if (temporary) {
    try { fs.rmSync(temporary, {recursive:true, force:true}) } catch {}
  }
})
if (!testing && !app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (!win || win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  })
  app.whenReady().then(run).catch(error => {
    if (testing) console.error(error)
    else dialog.showErrorBox('Git Grove', t('Unable to start Git Grove. Check the installation and try again.',
      '无法启动 Git Grove。请检查安装是否完整后重试。'))
    server.close()
    server.closeAllConnections()
    app.exit(1)
  })
}
