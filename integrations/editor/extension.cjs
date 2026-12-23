'use strict'
const vscode=require('vscode')
const {deliver}=require('./agent.cjs')

function source(name){
  const client=name.toLowerCase()
  return ['cursor','windsurf','trae','antigravity'].find(key=>client.includes(key))||'vscode'
}
function activate(context){
  const {window,workspace,env,commands}=vscode
  const subscriptions=context.subscriptions
  let last='',timer
  function folderFor(uri){
    if(uri?.scheme!=='file'||uri.authority)return
    return workspace.getWorkspaceFolder(uri)
  }
  async function notify(uri,force=false){
    if(!window.state.focused||!workspace.isTrusted||env.remoteName)return false
    const folders=workspace.workspaceFolders||[]
    const folder=folderFor(uri)||folderFor(window.activeTextEditor?.document?.uri)||(folders.length===1?folders[0]:null)
    if(!folder||folder.uri.scheme!=='file'||folder.uri.authority)return false
    const cwd=folder.uri.fsPath
    if(!force&&cwd===last)return true
    last=cwd
    const ok=await deliver({editor:true,source:source(env.appName),cwd})
    if(!ok&&last===cwd)last=''
    return ok
  }
  function schedule(uri){
    clearTimeout(timer)
    timer=setTimeout(()=>notify(uri),40)
  }
  subscriptions.push(window.onDidChangeWindowState(state=>{
    last=''
    clearTimeout(timer)
    if(state.focused)schedule()
  }),window.onDidChangeActiveTextEditor(editor=>schedule(editor?.document?.uri)),
  window.onDidChangeActiveTerminal(terminal=>schedule(terminal?.shellIntegration?.cwd)),
  workspace.onDidChangeWorkspaceFolders(()=>{last='';schedule()}),
  commands.registerCommand('gitGrove.followHere',async()=>{
    if(!await notify(undefined,true))window.showWarningMessage('Open a trusted local workspace and start Git Grove first.')
  }),{dispose:()=>clearTimeout(timer)})
  schedule()
}
module.exports={activate}
