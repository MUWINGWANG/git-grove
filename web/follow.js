'use strict'
// The native host supplies only an opaque scope, a project already validated
// by the local service and a ref. The renderer never receives window titles.
function installFollow(native,cancelSwitch){
 const menu=$('actions'),grip=$('sprig')
 const controls=document.createElement('div')
 controls.id='followOptions'
 const status=document.createElement('div')
 status.id='contextStatus'
 status.setAttribute('role','status')
 const button=(id,action)=>{
   const b=document.createElement('button')
   b.id=id
   b.onclick=()=>{menu.hidden=true;action()}
   return b
 }
 let current=null,signature=''
 const toggle=button('followAgent',()=>native.postMessage({follow:current.enabled?'off':'on'}))
 const bind=button('bindContext',()=>{
   if(!current?.scope)return
   if(current.bound)native.postMessage({follow:'unbind',scope:current.scope})
   else if(ui.repo&&ui.data?.left.id)native.postMessage({follow:'bind',scope:current.scope,
     repo:ui.repo,branch:ui.data.left.ref==='HEAD'?'':ui.data.left.ref})
 })
 const access=button('titleAccess',()=>native.postMessage({follow:'access'}))
 access.textContent=labelFor('允许读取窗口标题…','Allow window titles…')
 const manual=document.createElement('button')
 manual.id='manualContext'
 manual.hidden=true
 manual.textContent=labelFor('手动','Manual')
 manual.title=labelFor('当前由你选择项目。点此设置对话跟随。','Manual project. Set up chat following.')
 manual.setAttribute('aria-label',manual.title)
 manual.onclick=()=>{
   if(menu.hidden)$('railMenu').click()
   access.focus()
 }
 $('branchBar').after(manual)
 controls.append(toggle,status,bind,access)
 controls.hidden=true
 $('dockOptions').after(controls)
 const names={codex:'Codex',cursor:'Cursor',vscode:'VS Code',windsurf:'Windsurf',claude:'Claude',
   'claude-code':'Claude Code',chatgpt:'ChatGPT',zed:'Zed',terminal:labelFor('终端','Terminal'),trae:'Trae',antigravity:'Antigravity'}
 function update(){
   if(!current)return
   const {enabled,source,bound,scope,kind,reason}=current
   controls.hidden=false
   toggle.textContent=labelFor('跟随当前对话','Follow active chat')
   toggle.setAttribute('aria-pressed',String(enabled))
   const state=bound?labelFor('已绑定','Linked'):kind==='chat'?labelFor('对话','Chat'):
     kind==='workspace'?labelFor('工作区','Workspace'):kind==='window'?labelFor('窗口','Window'):labelFor('手动','Manual')
   status.textContent=enabled?[names[source],state].filter(Boolean).join(' · '):labelFor('已停止跟随','Following off')
   access.hidden=manual.hidden=!enabled||reason!=='permission'
   grip.toggleAttribute('data-manual',!manual.hidden)
   if(!manual.hidden)status.textContent=labelFor('手动选择 · 无法读取标题','Manual · Titles unavailable')
   bind.hidden=!enabled||!scope||(!bound&&!ui.data?.left.id)
   bind.textContent=bound?labelFor('恢复自动识别','Remove link'):kind==='chat'?
     labelFor('为此对话记住分支','Link branch to chat'):labelFor('为此窗口记住分支','Link branch to window')
 }
 document.addEventListener('grove-data',update)
 async function restoreManual(owner){
   const id=new URLSearchParams(location.search).get('repo')||read('repo')
   if(!id)return
   let project=ui.projects.find(p=>p.id===id)
   if(!project){
     project=(await api('project',{repo:id}).catch(()=>null))?.project
     if(!project)project=(await api('projects').catch(()=>null))?.projects?.find(p=>p.id===id)
   }
   if(!project||current.scope!==owner.scope||current.reason!=='permission'||!ui.contextPending)return
   if(!ui.projects.some(p=>p.id===id))ui.projects.push({...project,group:''})
   chooseProject(id)
 }
 window.railContext=value=>{
   if(!value||typeof value.enabled!=='boolean')return
   current=value
   update()
   const key=JSON.stringify([value.enabled,value.scope,value.project?.id,value.workspace,value.branch,value.reason,value.bound])
   const following=ui.followed&&ui.focused&&ui.repo===value.project?.id&&ui.left===(value.branch||'')
   if(key===signature&&(!value.project||following))return
   signature=key
   if(!value.enabled){
     if(ui.contextPending){ui.contextPending=false;initialize()}
     return
   }
   if(!value.project&&!value.reason)return
   cancelSwitch()
   for(const d of document.querySelectorAll('dialog[open]'))d.close()
   menu.hidden=true
   const project=value.project
   if(!project){
     // Permission is app-wide, not a chat identity. Keep a manual selection
     // usable, but never relabel the previous automatic match as this chat.
     if(value.reason==='permission'&&ui.repo&&!ui.followed)return
     // Never show the previous chat's graph under an unidentified title.
     resetProject()
     ui.contextPending=true
     const hint=value.reason==='loading'?labelFor('正在匹配对话…','Finding this chat…'):
       value.reason==='permission'?labelFor('读取标题需授权，也可手动选项目。','Allow window titles or choose a project.'):
       value.reason==='ambiguous'?labelFor('多条对话同名，请手动选项目。','Several chats match. Choose a project.'):
       value.reason==='missing'?labelFor('找不到工作树，请手动选项目。','Worktree unavailable. Choose a project.'):
       labelFor('请选择当前对话的项目。','Choose a project for this chat.')
     document.title='Git Grove'
     $('repoName').textContent=labelFor('选项目','Project')
     $('repo').title=grip.title=hint
     $('rows').innerHTML=blank(hint,value.reason==='loading'?'refresh':'folder')
     $('loaded').textContent=hint
     if(value.reason==='permission')restoreManual(value)
     update()
     return
   }
   if(!ui.projects.some(p=>p.id===project.id))ui.projects.push({...project,group:''})
   const branch=value.branch||''
   const workspace=value.workspace||project.name
   if(ui.repo===project.id&&ui.focused&&ui.left===branch&&ui.data&&!ui.liveError&&$('repoName').textContent===workspace){
     // Two conversations can intentionally share one checkout.
     refresh()
     return
   }
   chooseProject(project.id,{focused:true,branch,workspace})
   update()
 }
}
