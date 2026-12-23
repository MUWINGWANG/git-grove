'use strict'
const {app, BrowserWindow, dialog, Menu, shell, screen} = require('electron')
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
// XWayland permits positioning relative to other X11 clients. Do not
// force the backend on desktops without an X server.
if(process.platform==='linux' && process.env.DISPLAY)app.commandLine.appendSwitch('ozone-platform','x11')

let win,panel,fixture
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

async function verifyGit() {
  const relative = process.platform==='win32' ? 'mingw64/bin/git.exe' : 'bin/git'
  if(process.platform==='win32' && fs.statSync(path.join(process.resourcesPath,'git','empty.config')).size!==0)throw Error('Invalid Git configuration')
  if(GIT!==path.join(process.resourcesPath,'git',relative))throw Error('Missing bundled Git')
  const version=await git(app.getPath('userData'),['--version'])
  if(!version.startsWith('git version '))throw Error('Invalid bundled Git')
}

async function run() {
  chinese = /^zh\b/i.test(app.getPreferredSystemLanguages()[0] || app.getLocale())
  await verifyGit()
  if(testing){
    const {x,y,width,height}=screen.getPrimaryDisplay().workArea
    const w=Math.max(318,Math.min(440,width-492))
    fixture=new BrowserWindow({title:'Git Grove Test Agent',show:false,frame:false,
      width:w,height:Math.min(650,height-72),x:x+Math.round((width-w)/2),y:y+24,
      webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}})
    fixture.setTitle('Git Grove Test Agent')
    fixture.show()
  }
  Menu.setApplicationMenu(null)
  win = new BrowserWindow({
    title:'Git Grove', icon:path.join(__dirname, 'core/web/icon.png'),
    width:38,height:520,show:false,frame:false,transparent:true,backgroundColor:'#00000000',
    hasShadow:false,alwaysOnTop:true,skipTaskbar:true,maximizable:false,fullscreenable:false,
    resizable:true,autoHideMenuBar:true,roundedCorners:false,
    webPreferences:{
      preload:path.join(__dirname,'preload.js'),
      sandbox:true, nodeIntegration:false, contextIsolation:true,
      webviewTag:false, webSecurity:true, devTools:false,
      backgroundThrottling:!testing, spellcheck:false
    }
  })
  const sample = testing ? path.join(temporary, 'Sample project') : ''
  configure({
    manualOnly:true, folder:path.join(app.getPath('userData'), 'projects'),
    picker:async () => {
      panel.setPicking(true)
      try {
        if (testing) return sample
        const result = await dialog.showOpenDialog(win, {
          title:t('Choose Git project', '选择 Git 项目'), properties:['openDirectory']
        })
        return result.canceled ? '' : result.filePaths[0]
      } finally {
        panel.setPicking(false)
      }
    }
  })
  const target = new URL(await start(0))
  target.pathname='/rail'
  target.searchParams.set('lang', chinese ? 'zh-CN' : 'en')
  secureWindow(win.webContents, target.origin)
  panel=require('./panel').attach(win,testing,t,fixture)
  await win.loadURL(target.href)
  if (testing) {
    await require('./self-test')(win, sample, GIT, panel, fixture)
    panel.shutdown()
    fixture.destroy()
    win.destroy()
    return app.quit()
  }
}

app.on('before-quit', () => {
  panel?.shutdown()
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
    panel?.show()
  })
  app.whenReady().then(run).catch(error => {
    if (testing) console.error(error)
    else dialog.showErrorBox('Git Grove', t('Unable to start Git Grove. Check the installation and try again.',
      '无法启动 Git Grove。请检查安装是否完整后重试。'))
    panel?.shutdown()
    server.close()
    server.closeAllConnections()
    app.exit(1)
  })
}
