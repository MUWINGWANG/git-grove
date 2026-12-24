'use strict'
const $=id=>document.getElementById(id)
// Select interface strings only. Commit text, paths, refs and authors are always literal.
const uiLanguage=new URLSearchParams(location.search).get('lang')||navigator.language
const uiLocale=/^zh(?:-|$)/i.test(uiLanguage)?'zh-CN':'en-US'
const labelFor=(zh,en)=>uiLocale==='zh-CN'?zh:en
document.documentElement.lang=uiLocale
if(uiLocale==='en-US'){
 document.title='Git Grove · Commit graph'
 for(const attr of ['title','aria-label','placeholder']){
   const key='data-en-'+attr
   for(const el of document.querySelectorAll('['+key+']'))el.setAttribute(attr,el.getAttribute(key))
 }
 for(const el of document.querySelectorAll('[data-en]'))el.textContent=el.dataset.en
}
const ui={projects:[],repo:'',focused:false,contextPending:false,data:null,mode:'both',left:'',base:'',selected:'',detail:null,
  view:[],layout:[],mainTips:new Map(),labels:new Map(),lookup:new Map(),page:0,request:0,picked:0,preview:0,
  choice:'',currentFile:0,openGroups:new Set(),paused:false,liveError:false,loading:false}
const main=document.querySelector('main')
let fetchSettings=null,fetchTimer,fetchRequest=0
function resetFetchSettings(){
 clearTimeout(fetchTimer);fetchRequest++;fetchSettings=null
 $('backgroundFetch').disabled=true
 $('backgroundFetch').setAttribute('aria-checked','false')
 $('backgroundFetch').textContent=labelFor('后台 fetch：关','Background fetch: off')
 $('fetchStatus').textContent='';$('mainStatus').textContent=''
}
async function refreshFetchSettings(enabled){
 clearTimeout(fetchTimer)
 if(!ui.repo)return
 const request=++fetchRequest
 $('backgroundFetch').disabled=true
 try{
  const settings=await api('fetchSettings',typeof enabled==='boolean'?{enabled}:{})
  if(request!==fetchRequest)return
  fetchSettings=settings
  $('backgroundFetch').disabled=!settings.available
  $('backgroundFetch').setAttribute('aria-checked',String(settings.enabled))
  $('backgroundFetch').textContent=settings.enabled?labelFor('后台 fetch：开','Background fetch: on'):labelFor('后台 fetch：关','Background fetch: off')
  $('backgroundFetch').title=labelFor('仅此仓库；查看时每 2 分钟获取 origin 主线，不合并、不切分支、不修改文件。','This repository only. Fetch origin main every 2 minutes while viewing; no merge, checkout or file changes.')
  const messages={off:labelFor('关闭时只显示本机已有记录','Off: use locally available refs'),
   'no-remote':labelFor('这个仓库没有 origin 远端','This repository has no origin remote'),
   'no-git':labelFor('后台 fetch 需要系统 Git；本地历史仍可查看','Background fetch needs system Git; local history remains available'),
   'remote-changed':labelFor('远端地址已改变，请重新开启','Remote changed; enable again to allow fetching'),
   fetching:labelFor('正在获取远端主线…','Fetching remote main…'),
   error:labelFor('获取失败，将自动重试；本地历史仍可查看','Fetch failed; will retry. Local history remains available.')}
  $('fetchStatus').textContent=messages[settings.state]||(settings.lastFetched?
    labelFor('上次获取 ','Last fetched ')+new Date(settings.lastFetched).toLocaleTimeString():labelFor('查看时每 2 分钟检查远端','Check remote every 2 minutes while viewing'))
 }catch{
  if(request!==fetchRequest)return
  $('backgroundFetch').disabled=false
  $('fetchStatus').textContent=labelFor('无法读取获取设置，点击重试','Cannot read fetch settings; click to retry')
 }finally{
  if(request===fetchRequest&&fetchSettings?.enabled&&!document.hidden&&!window.groveHidden)
   fetchTimer=setTimeout(()=>refreshFetchSettings(),enabled===true?1000:fetchSettings.state==='fetching'?2000:15000)
 }
}
window.refreshFetchSettings=refreshFetchSettings
$('backgroundFetch').onclick=()=>refreshFetchSettings(fetchSettings?!fetchSettings.enabled:undefined)
const narrow=matchMedia('(max-width: 870px)')
const mac=/Mac|iPhone|iPad/.test(navigator.platform)
const key=mac?'⌘':'Ctrl'
const colors=['var(--g0)','var(--g1)','var(--g2)','var(--g3)','var(--g4)','var(--g5)','var(--g6)','var(--g7)','var(--g8)']
const icons={
 browser:'M3 5h18v14H3ZM3 10h18M6 7.5h.1m2.5 0h.1',
 folder:'M3 6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2ZM3 10h18',
 chevron:'m6 9 6 6 6-6',refresh:'M20 10a8 8 0 0 0-14-4L3 9m0-6v6h6m-5 5a8 8 0 0 0 14 4l3-3m0 6v-6h-6',
 moon:'M20.8 13.4A9 9 0 1 1 10.6 3.2a7 7 0 0 0 10.2 10.2Z',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
 help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM9.4 9a2.7 2.7 0 1 1 4.5 2c-1 .8-1.9 1.2-1.9 2.5M12 17h.01',
 branch:'M6 3v12m3 3a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM21 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM6 15c0-5 12 0 12-6',
 cloud:'M6.7 18.5a5 5 0 0 1-.7-10 6.3 6.3 0 0 1 12 1.9 4.1 4.1 0 0 1-.3 8.1Z',
 swap:'M4 8h16l-4-4m4 12H4l4 4',x:'M6 6l12 12M6 18 18 6',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
 ancestor:'M15 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0ZM6 8v1c0 2 6 2 6 6m6-7v1c0 2-6 2-6 6M8.5 5a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Zm12 0a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
 copy:'M9 10a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H10a1 1 0 0 1-1-1ZM5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1',
 diff:'M3 4h18v16H3ZM7 9h4m-2-2v4m4 4h4',plus:'M5 12h14M12 5v14',
 back:'M15 6l-6 6 6 6',forward:'M9 6l6 6-6 6',check:'M4 12l5 5L20 6',tag:'M3 3h9l9 9-9 9-9-9ZM8 8h.1',
 up:'M12 20V4l-6 6m6-6 6 6',down:'M12 4v16l-6-6m6 6 6-6',
 commit:'M2 12h5m10 0h5M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0Z',
 photo:'M3 4h18v16H3ZM3 18l7-7 4 4 3-3 4 4M16 8h.1',
 tree:'M5 3v10q0 3 3 3h11m-4-4 4 4-4 4',equal:'M4 9h16M4 15h16'
}
function icon(k){return '<svg aria-hidden="true" class="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[k]+'"/></svg>'}
document.querySelectorAll('[data-icon]').forEach(el=>el.outerHTML=icon(el.dataset.icon))
if(!mac)document.querySelectorAll('dd, [title]').forEach(el=>{
 if(el.tagName==='DD')el.textContent=el.textContent.replace('⌘',key)
 if(el.title)el.title=el.title.replace('⌘',key)
})
const escapeChars={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>escapeChars[c])
const short=x=>(x||'').slice(0,8)
const remote=x=>x?.startsWith('refs/remotes/')
const name=x=>(x||'').replace(/^refs\/(heads|remotes|tags)\//,'')
const blank=(s,k='commit')=>'<div class="empty">'+icon(k)+'<span>'+esc(s)+'</span></div>'
const fmt=n=>n.toLocaleString(uiLocale)
const pad=x=>String(x).padStart(2,'0')
function clock(d){return pad(d.getHours())+':'+pad(d.getMinutes())}
function date(t,full=false){
 const d=new Date(t*1000),now=new Date()
 const md=pad(d.getMonth()+1)+'-'+pad(d.getDate())
 if(full)return d.getFullYear()+'-'+md+' '+clock(d)
 if(d.toDateString()===now.toDateString())return labelFor('今天 ','Today ')+clock(d)
 now.setDate(now.getDate()-1)
 if(d.toDateString()===now.toDateString())return labelFor('昨天 ','Yesterday ')+clock(d)
 return d.getFullYear()===new Date().getFullYear()?md:d.getFullYear()%100+'-'+md
}
let toastTimer
function toast(text){$('notice').hidden=false;$('notice').textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('notice').hidden=true,3200)}
function read(k){try{return localStorage.getItem('grove:'+k)}catch{return null}}
function save(k,v){try{localStorage.setItem('grove:'+k,v)}catch{}}
function theme(v){document.documentElement.dataset.theme=v;$('theme').innerHTML=icon(v==='dark'?'sun':'moon')+(document.documentElement.dataset.grove?labelFor('切换主题','Switch theme'):'')}
theme(read('theme')||(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'))
$('theme').onclick=()=>{const v=document.documentElement.dataset.theme==='dark'?'light':'dark';theme(v);save('theme',v)}
let browserToken=document.querySelector('meta[name=grove]').content
if(!window.grove&&!browserToken){
 const frag=location.hash.slice(1)
 if(/^[a-f0-9]{64}$/.test(frag)){sessionStorage.setItem('grove-session',frag);history.replaceState(null,'',location.pathname+location.search)}
 browserToken=sessionStorage.getItem('grove-session')||''
}
// Only translate service diagnostics. Git may contain a matching literal.
const diagnostics=new Map([
 ['已取消选择。','Selection canceled.'],
 ['请使用粘贴项目路径功能。','Paste the project path instead.'],
 ['请先完成已经打开的文件夹选择。','Finish choosing a folder in the open dialog.'],
 ['已取消选择，或 macOS 无法显示选择框。也可以粘贴路径。','Folder selection canceled or unavailable. You can also paste a path.'],
 ['无法读取此 Git 仓库，请检查目录及访问权限。','Check the repository folder and read permissions.'],
 ['项目列表已更新，请重新打开看板。','Project list changed. Reopen Git Grove.'],
 ['项目已移动，请重新选择。','Project moved. Select it again.'],
 ['未知请求。','Unknown request.'],
 ['仅限本机的 Git Grove 页面访问。','Open Git Grove on this computer.'],
 ['地址无效。','Invalid address.'],
 ['请求过长。','Request too large.'],
 ['读取超时，请缩小分支范围后再试。','Request timed out. Try a smaller branch range.'],
 ['单次结果过大，请切换到较小的分支范围。','Too much data. Try a smaller branch range.'],
 ['无法读取本地 Git 数据，请检查仓库是否可用，或刷新重试。','Unable to read local Git data. Check the repository or refresh.'],
 ['请求格式不正确。','Invalid request.'],
 ['请粘贴本机仓库的绝对路径，例如 ~/Projects/my-blog。','Paste an absolute path such as ~/Projects/my-blog.'],
 ['请选择项目本身的目录。','Choose the project folder.'],
 ['找不到此目录，或当前用户没有权限。','Folder unavailable. Check the path and permissions.'],
 ['请选择包含 .git 的项目根目录。','Choose the repository folder containing .git.'],
 ['无法读取文件统计。','File statistics unavailable.'],
 ['无法找到该提交。','Commit unavailable.'],
 ['请选择对比分支。','Select a branch to compare.'],
 ['请选择该提交的父节点。','Select a parent of this commit.'],
 ['请输入仓库内的相对路径。','Enter a path relative to the repository root.'],
 ['变更文件不存在，请重新选择提交。','File unavailable. Select the commit again.'],
 ['差异超过 14,000 行，请在编辑器中查看该文件。','Diff exceeds 14,000 lines. Open the file in an editor.'],
 ['此文件没有文本差异。','No text changes in this file.'],
 ['差异超过 2 MB，请在编辑器中查看该文件。','Diff exceeds 2 MB. Open the file in an editor.']
])
const diagnostic=message=>uiLocale==='en-US'?(diagnostics.get(message)||message):message
async function api(op,args={},signal){
 if(window.grove){const r=await window.grove.request({op,repo:ui.repo,...args});if(r.error)throw Error(diagnostic(r.error));return r}
 let res
 try{
   res=await fetch('/api',{method:'POST',signal,headers:{'Content-Type':'application/json','X-Grove':browserToken},
      body:JSON.stringify({op,repo:ui.repo,...args})})
 }catch{throw Error(labelFor('本地服务暂未连接，稍后将自动重试。','Local server unavailable. Retrying shortly.'))}
 if(res.status===403){if(document.querySelector('meta[name=grove]').content)location.reload();throw Error(labelFor('请在 Git Grove 中重新复制本机链接打开。','Copy a fresh local link from Git Grove and open it again.'))}
 const result=await res.json()
 if(!res.ok||result.error)throw Error(diagnostic(result.error)||labelFor('读取失败，请刷新重试。','Unable to read data. Refresh to try again.'))
 return result
}
function syncLamp(){
 $('sprig')?.toggleAttribute('data-retrying',ui.liveError)
 $('sprig')?.setAttribute('aria-busy',String(ui.liveError))
 $('live').className='bare'+(ui.liveError?' error':ui.paused?' off':'')
 $('liveText').textContent=ui.liveError?labelFor('等待重连','Reconnecting'):ui.paused?labelFor('已暂停','Paused'):labelFor('自动刷新','Auto-refresh')
 $('live').title=(ui.paused?labelFor('恢复','Resume '):labelFor('暂停','Pause '))+labelFor('自动刷新 · 只检查本地记录，不连接远端','automatic refresh · local history only')
}
function updated(){
 ui.liveError=false
 $('stamp').textContent=labelFor('本机记录 · ','Local history · ')+clock(new Date())
 $('stamp').title=labelFor('最后检查时间。远端分支显示上次 fetch 或 pull 的本地记录。','Last checked. Remote branches reflect your last fetch or pull.')
 syncLamp()
}
function setLabels(){
 document.dispatchEvent(new CustomEvent('grove-data'))
 ui.labels=new Map()
 const {left,base,branches,tags}=ui.data
 for(const r of [left,base,...tags,...branches]){
   if(!r.id)continue
   const a=ui.labels.get(r.id)||[]
   if(!a.some(x=>x.ref===r.ref))a.push(r)
   ui.labels.set(r.id,a)
 }
}
function branchButton(el,obj){
 const n=name(obj.ref)||labelFor('无对比分支','No comparison')
 $(el).innerHTML=icon(remote(obj.ref)?'cloud':'branch')+'<b>'+esc(n)+'</b>'+icon('chevron')
 $(el).title=(el==='left'?labelFor('查看分支','Viewing'):labelFor('对比分支','Comparing'))+' · '+n+(obj.ref===ui.data.head.ref?labelFor('（当前工作区）',' (current worktree)'):'')+' '+short(obj.id)
}
function renderTabs(){
 const d=ui.data
 branchButton('left',d.left);branchButton('base',d.base)
 $('swap').disabled=!d.base.id
 $('range').hidden=!d.base.id||!d.left.id
 $('common').hidden=!d.base.id
 $('common').disabled=!d.common
 $('common').innerHTML=icon('ancestor')+'<span>'+(d.common?labelFor('共同祖先','Merge base'):labelFor('无共同祖先','No merge base'))+'</span><code>'+short(d.common)+'</code>'
 $('common').title=d.common?labelFor('查看共同祖先 ','View merge base ')+short(d.common):labelFor('当前可用历史没有共同祖先','No common ancestor in the available history')
 const lr=!remote(d.left.ref)&&remote(d.base.ref),both=d.base.id && d.left.ref!==d.base.ref
 const tracking=lr && (d.left.upstream===d.base.ref||'origin/'+name(d.left.ref)===name(d.base.ref))
 $('mainStatus').textContent=tracking&&d.behind?labelFor('本地分支落后远端 '+fmt(d.behind)+' 条提交','Local branch is '+fmt(d.behind)+' commits behind remote'):''
 const tabs=[['both',d.base.id?labelFor('对比历史','Both'):labelFor('当前分支','Branch'),null,
   d.base.id?labelFor('当前两条分支及其全部祖先','Both branches and their ancestors'):labelFor('仅查看此分支的提交','Show this branch and its ancestors')]]
 if(both){
   tabs.push(['left',tracking?labelFor('仅本地','Local'):labelFor('仅左侧','Left'),d.ahead,labelFor('仅在 '+name(d.left.ref)+' 中的提交'+(tracking?'，对比分支尚未包含这些提交':''),'Commits unique to '+name(d.left.ref))])
   tabs.push(['right',tracking?labelFor('仅远端','Remote'):labelFor('仅右侧','Right'),d.behind,labelFor('仅在 '+name(d.base.ref)+' 中的提交','Commits unique to '+name(d.base.ref))])
 }else tabs[0][1]=labelFor('提交历史','History')
 tabs.push(['all',labelFor('全部分支','All'),null,labelFor('包括其他本地和远端分支的提交','Include all local and remote branches')])
 $('tabs').innerHTML=tabs.map(([id,label,count,title])=>'<button data-tab="'+id+'" class="'+(ui.mode===id?'on':'')+'" aria-pressed="'+(ui.mode===id)+'" title="'+esc(title)+'">'+(count!==null?icon(id==='left'?'up':'down'):'')+label+(count!==null?'<span class="count '+id+'">'+fmt(count)+'</span>':'')+'</button>').join('')
}
function requireDetail(){return (!narrow.matches&&!document.documentElement.dataset.grove) || main.classList.contains('inspect')}
function resetDetail(){++ui.picked;ui.selected='';ui.detail=null;$('copyID').hidden=true;$('details').innerHTML=blank(labelFor('选择一条提交查看详情','Select a commit to see details'))}
// The authenticated stream only invalidates history. Always read the actual
// refs, even on reconnect. Coalesce invalidations while a read or dialog is open.
const liveHistory=(()=>{
 let stream=null,checkTimer,reconnectTimer,readTimer,queued=false,failures=0
 let interruptTimer,grace=null,interrupted=false
 function active(){return ui.repo&&!ui.paused&&!document.hidden&&!window.groveHidden}
 function flush(){
   if(queued&&active()&&!ui.loading&&!document.querySelector('dialog[open]')){
     queued=false
     refresh()
   }
 }
 function clearInterrupt(){
   clearTimeout(interruptTimer)
   interruptTimer=null
   grace=null
 }
 function changed(fromGit=false){
   queued=true
   // A commit should never sit behind a stalled verification. Give an
   // ordinary read a short chance to finish, then replace it once. Further
   // events coalesce until the replacement settles, even during a ref flood.
   if(fromGit&&ui.loading&&grace!==null&&!interrupted&&!interruptTimer){
     interruptTimer=setTimeout(()=>{
       interruptTimer=null
       if(!queued||!ui.loading||!active()||document.querySelector('dialog[open]'))return
       interrupted=true
       cancelRead()
       flush()
     },grace)
   }
   flush()
 }
 function readStarted(force,append,verify){
   clearInterrupt()
   clearTimeout(readTimer)
   queued=false
   // Preserve explicit refreshes, pagination and comparison commands.
   if(!force&&!append)grace=verify?0:96
 }
 function readFinished(failed){
   clearInterrupt()
   interrupted=false
   if(!failed){failures=0;return flush()}
   if(!active())return
   // Keep the last successful graph visible and avoid hammering a busy drive.
   readTimer=setTimeout(changed,Math.min(10000,600*2**Math.min(failures++,5)))
 }
 function schedule(ms){
   clearTimeout(checkTimer)
   checkTimer=setTimeout(()=>{if(active()){changed();schedule(ms)}},ms)
 }
 function stop(){
   if(grace!==null&&ui.loading)cancelRead()
   clearInterrupt()
   interrupted=false
   stream?.abort()
   stream=null
   clearTimeout(checkTimer);clearTimeout(reconnectTimer);clearTimeout(readTimer)
   reconnectTimer=null;queued=false;failures=0
 }
 async function connect(){
   const session=new AbortController()
   stream=session
   let watchdog
   function heartbeat(){
     clearTimeout(watchdog)
     watchdog=setTimeout(()=>session.abort(),50000)
   }
   try{
     heartbeat()
     const res=await fetch('/api',{method:'POST',signal:session.signal,
       headers:{'Content-Type':'application/json','X-Grove':browserToken},
       body:JSON.stringify({op:'watch',repo:ui.repo,ref:ui.focused?ui.left:undefined})})
     if(!res.ok||!res.body){changed();return}
     const reader=res.body.getReader(),decoder=new TextDecoder()
     let text=''
     while(stream===session){
       const {done,value}=await reader.read()
       if(done||stream!==session)break
       heartbeat()
       text+=decoder.decode(value,{stream:true})
       const lines=text.split('\n')
       text=lines.pop()
       for(const line of lines){
         if(!line)continue
         const {event}=JSON.parse(line)
         if(event==='fallback'){changed();return}
         if(event==='ready')schedule(45000)
         if(event==='change'||event==='ready')changed(event==='change')
       }
     }
   }catch{
     // A repository can be moved or the service restarted while we are watching.
   }finally{
     clearTimeout(watchdog)
     session.abort()
     if(stream===session&&active()){
       stream=null
       if(!ui.data&&!ui.loading&&!ui.liveError)changed()
       schedule(3000)
       reconnectTimer=setTimeout(()=>{reconnectTimer=null;connect()},10000)
     }
   }
 }
 function resume(){
   if(!active()){stop();return}
   if(stream||reconnectTimer)return
   if(window.grove||!browserToken){changed();schedule(3000);return}
   // A slow watch setup must never block opening a repository.
   checkTimer=setTimeout(()=>{changed();schedule(3000)},ui.focused?65:250)
   connect()
 }
 function select(){
   stop()
   if(active())resume()
   else refresh(true)
 }
 return {stop,resume,select,readStarted,readFinished,flush}
})()
let readingHistory,verifyTimer
function cancelRead(){
 clearTimeout(verifyTimer)
 ++ui.request
 readingHistory?.abort()
 readingHistory=null
 ui.loading=false
 $('refresh').classList.remove('busy')
 $('more').disabled=false
}
function verifiedSamePage(old,data){
 if(!old?.provisional||data.provisional||!ui.focused||data.all||data.more!==old.more)return false
 if(old.left.id!==data.left.id||old.left.ref!==data.left.ref||old.commits.length!==data.commits.length)return false
 // The long tail is shared by identity when retained across a refresh.
 if(old.commits!==data.commits&&!data.commits.every((c,i)=>{
   const p=old.commits[i]
   return p.id===c.id&&p.t===c.t&&p.a===c.a&&p.s===c.s&&String(p.parents)===String(c.parents)
 }))return false
 return ['head','left','base','branches','tags','defaultRef'].every(key=>JSON.stringify(old[key])===JSON.stringify(data[key]))
}
function presentHistory(d,first,append=false){
   ui.data=d
   ui.mainTips=new Map()
   for(const r of mainReferences(d)){
     const tip=ui.mainTips.get(r.id)||{id:r.id,refs:[]}
     tip.refs.push(r)
     ui.mainTips.set(r.id,tip)
   }
   ui.layout=displayGraph(d.commits,d.left.id,d.base.id,!!(d.ahead&&d.behind),ui.mainTips)
   ui.lookup=new Map(d.commits.map((c,i)=>[c.id,i]))
   setLabels();renderTabs()
   if(first)$('timeline').scrollTop=0
   filterRows(first,append)
   window.grovePreview?.resume()
}
async function refresh(force=false,append=false,verify=false){
 if(!ui.repo)return ui.contextPending?openChoices('projects'):initialize()
 if(!force && (window.groveHidden||ui.loading||ui.paused||document.hidden||document.querySelector('dialog[open]')))return
 liveHistory.readStarted(force,append,verify)
 const request=++ui.request
 readingHistory?.abort()
 const controller=readingHistory=new AbortController()
 // Bound the wait for both response headers and the body. A cold first
 // traversal can need longer on the second try. Never pile reads up.
 const deadline=setTimeout(()=>controller.abort(),ui.liveError||append?32000:12000)
 ui.loading=true
 $('refresh').classList.add('busy');$('more').disabled=true
 const previous=ui.data
 // Do not delay normal reads or cancel the authoritative request. On slow
 // opens only, make a short, verifiable prefix available while Git orders
 // the full graph. A subsequent chat switch aborts both requests.
 const preview=!previous&&ui.focused&&!append&&ui.mode!=='all'?setTimeout(async()=>{
   try{
     const d=await api('prefix',{left:ui.left},controller.signal)
     if(request!==ui.request||controller.signal.aborted||!ui.loading||ui.data||!d.partial)return
     presentHistory(d,true)
   }catch{} // A missing or unborn branch is handled by the complete read.
 },380):null
 try{
   let d=await api('history',{left:ui.left,base:ui.base,all:ui.mode==='all',focused:ui.focused,trackMain:ui.focused,quick:!force&&!verify&&!ui.liveError,
     incremental:!force&&!append,known:!force?previous?.version:'',offset:append?previous.commits.length:0,version:previous?.version},controller.signal)
   if(request!==ui.request)return
   if(d.reload)return refresh(true)
   updated()
   clearTimeout(verifyTimer)
   // A ref event with no new commit on the selected branch can be main
   // moving. Recheck the other labels promptly, even on a cached page.
   if(d.provisional)verifyTimer=setTimeout(()=>refresh(false,false,true),d.unchanged?60:650)
   if(d.unchanged){
     if(previous&&!d.provisional)previous.provisional=false
     return
   }
   if(previous&&previous.version!==d.version&&ui.pathIDs)clearPath()
   if(d.prepend){
     if(previous?.commits[0]?.id!==d.prepend)return refresh(true)
     const keep=previous.more?previous.commits.length:Math.max(1500,previous.commits.length)
     d.more=previous.more||previous.commits.length>=keep
     d.commits=d.commits.concat(previous.commits.slice(0,keep-1))
   }else if(previous?.provisional&&d.left.id===previous.left.id&&d.left.ref===previous.left.ref&&
      d.commits.length&&previous.commits.length>d.commits.length&&
      d.commits.every((c,i)=>c.id===previous.commits[i].id&&String(c.parents)===String(previous.commits[i].parents))){
     d.commits=previous.commits;d.more=previous.more
   }else if(append)d={...previous,more:d.more,commits:previous.commits.concat(d.commits)}
   else if(d.version===previous?.version && previous.commits.length>d.commits.length)d=previous
   // A successful verification usually just changes the version token.
   // Preserve the existing DOM, hover target, focus and any selected text.
   if(!append&&verifiedSamePage(previous,d)){ui.data=d;return}
   if(ui.left && d.left.ref!==ui.left&&!ui.focused)ui.left=''
   if(ui.base && d.base.ref!==ui.base)ui.base=''
   if(!d.base.id||d.base.ref===d.left.ref)if(ui.mode!=='all')ui.mode='both'
   presentHistory(d,!append&&!previous&&!ui.data?.partial,append)
   if(!append&&ui.selected&&requireDetail()&&ui.detail?.id===ui.selected&&previous?.version!==d.version)showDetail(ui.selected,ui.detail.parent,ui.detail.range)
 }catch(e){
   if(request!==ui.request)return
   ui.liveError=true;syncLamp()
   const rail=!!document.documentElement.dataset.grove
   if(!ui.data){
     $('rows').style.height='auto'
     $('rows').innerHTML=blank(rail?labelFor('正在重试…','Retrying…'):e.message,'refresh')
     $('loaded').textContent=labelFor('读取失败，点击顶部刷新重试','Unable to load. Refresh to try again.')
   }else if(!rail)toast(e.message)
 }finally{
   clearTimeout(deadline);clearTimeout(preview)
   if(preview)controller.abort()
   if(request===ui.request){
     readingHistory=null
     ui.loading=false;$('refresh').classList.remove('busy');$('more').disabled=false
     liveHistory.readFinished(ui.liveError)
   }
 }
}
function resetProject(){
 resetFetchSettings()
 liveHistory.stop()
 cancelRead()
 window.grovePreview?.unpin()
 window.grovePreview?.cancelReads()
 ui.preview++;ui.liveError=false;syncLamp()
 ui.repo='';ui.followed=false;ui.data=null;ui.view=[];ui.mode='both';ui.left='';ui.base='';ui.focused=false
 ui.layout=[];ui.lookup.clear();ui.labels.clear();ui.mainTips.clear()
 window.railMarkers?.()
 main.classList.remove('inspect');resetDetail()
 $('query').value='';$('queryBar').hidden=true;clearPath()
 $('tabs').innerHTML='';$('common').hidden=true;$('base').innerHTML='';$('left').innerHTML=''
 $('range').hidden=true;$('more').hidden=true;$('notice').hidden=true
 $('rows').style.height='auto';$('timeline').scrollTop=0
 $('timeline').removeAttribute('aria-activedescendant')
 $('branchBar')?.replaceChildren()
 const counts=document.querySelector('.rail-counts')
 if(counts)counts.hidden=true
}
function chooseProject(id,{focused=false,branch='',workspace=''}={}){
 const p=ui.projects.find(x=>x.id===id)
 if(!p)return
 resetProject()
 ui.contextPending=false
 ui.repo=id;ui.followed=focused;ui.left=branch
 ui.focused=focused||$('manualContext')?.hidden===false
 const label=workspace||p.name
 $('repoName').textContent=label
 if($('sprig'))$('sprig').title=label
 $('repo').title=p.path+labelFor(' · 切换项目 (',' · Switch project (')+key+' K)'
 document.title=label+' · Git Grove'
 if(!focused)save('repo',id)
 $('rows').innerHTML=blank(labelFor('正在读取提交历史…','Loading commit history…'),'refresh')
 $('loaded').textContent=labelFor('正在读取…','Loading…')
 liveHistory.select()
 refreshFetchSettings()
}
async function initialize(){
 try{
  const requested=new URLSearchParams(location.search).get('repo')||read('repo')
  if(requested){
    const result=await api('project',{repo:requested}).catch(()=>null)
    if(ui.repo||ui.contextPending)return
    if(result?.project){ui.projects=[{...result.project,group:''}];chooseProject(requested);return}
  }
  const projects=await api('projects')
  if(ui.repo||ui.contextPending)return
  ui.projects=projects.projects
  const pick=ui.projects.find(p=>p.id===requested)||ui.projects.find(p=>p.id===read('repo'))||ui.projects.find(p=>!p.group)
  if(pick)chooseProject(pick.id)
  else{$('loaded').textContent=labelFor('没有已添加的项目','No projects');$('rows').innerHTML=blank(labelFor('从左上角添加本地 Git 仓库','Add a local Git repository using the project menu'),'folder');openChoices('projects')}
 }catch(e){if(ui.repo||ui.contextPending)return;$('loaded').textContent=labelFor('读取项目失败','Unable to load projects');$('rows').innerHTML=blank(e.message);ui.liveError=true;syncLamp()}
}

let height=43
function filterRows(first=false,append=false) {
 window.grovePreview?.close()
 $('timeline').removeAttribute('aria-activedescendant')
 const d=ui.data
 if(!d)return
 const mask=ui.mode==='left'?1:ui.mode==='right'?2:0
 const query=$('query').value.trim().toLowerCase()
 ui.view=[]
 for(let i=0;i<d.commits.length;i++){
   const c=d.commits[i]
   if(mask && !(ui.layout[i].mask===mask))continue
   if(ui.pathIDs&&!ui.pathIDs.has(c.id))continue
   if(query && ![c.id,c.s,c.a,date(c.t,true),...(ui.labels.get(c.id)||[]).map(x=>name(x.ref))].join(' ').toLowerCase().includes(query))continue
   ui.view.push(i)
 }
 ui.subGraph=null
 if(mask){
   const ids=new Set(ui.view.map(i=>d.commits[i].id))
   ui.subGraph=displayGraph(ui.view.map(i=>({id:d.commits[i].id,parents:d.commits[i].parents.filter(p=>ids.has(p))})),d.left.id,d.base.id,false)
 }
 if(first)$('timeline').scrollTop=0
 const size=ui.view.length
 for(const tip of ui.mainTips.values())tip.position=ui.view.indexOf(ui.lookup.get(tip.id))
 if(!size)window.railMarkers?.()
 $('rows').style.height=size?size*height+'px':'auto'
 $('loaded').textContent=(query||mask?labelFor('匹配 ','Matches ')+fmt(size)+labelFor(' 条 · ',' · '):'')+labelFor('已载入 ','Loaded ')+fmt(d.commits.length)+labelFor(' 条提交',d.commits.length===1?' commit':' commits')
 $('more').hidden=!d.more
 if(!size){
   $('rows').innerHTML=blank(d.missing?labelFor('此分支已不存在，请重新选择。','Branch unavailable. Choose another branch.'):!d.commits.length?labelFor('这个仓库还没有提交','This repository has no commits'):d.more?labelFor('已载入的历史中没有匹配项，可继续加载','No matches yet. Load older commits to search further.'):labelFor('没有符合条件的提交','No matching commits'),query?'search':'commit')
   if(window.grovePreview&&main.classList.contains('inspect'))$('back').click()
   resetDetail();return
 }
 if(first || !ui.selected || (!append&&!ui.view.includes(ui.lookup.get(ui.selected)))) {
   ui.selected=d.commits[ui.view[0]].id
   if(requireDetail())showDetail(ui.selected)
 }
 draw()
}
function draw(){
 if(!ui.data||!ui.view.length)return
 const pane=$('timeline')
 if(document.documentElement.dataset.grove==='list')pane.style.setProperty('--gutter',(pane.offsetWidth-pane.clientWidth)+'px')
 const start=Math.max(0,Math.floor(pane.scrollTop/height)-7)
 const end=Math.min(ui.view.length,start+Math.ceil(pane.clientHeight/height)+15)
 const list=ui.view.slice(start,end)
 const rows=list.map((i,j)=>ui.subGraph?.[start+j]||ui.layout[i])
 const compact=document.documentElement.dataset.grove==='line'
 const thin=document.documentElement.dataset.grove==='list'
 const rail=compact||thin
 if(rail)window.railMarkers?.(Math.ceil(pane.scrollTop/height),Math.floor((pane.scrollTop+pane.clientHeight)/height))
 const hideLines=$('query').value.trim()!==''||!!ui.pathIDs
 const depths=rows.map(g=>hideLines?0:Math.max(g.lane,...g.lines.map(l=>Math.max(l[1],l[2]))))
 const max=Math.max(1,...depths)
 const width=compact?pane.clientWidth:thin?Math.min(91,25+max*11):Math.min(pane.clientWidth<555?82:162,Math.max(pane.clientWidth<555?56:76,max*16+36))
 const gap=compact?Math.min(10,(width-16)/max):thin?Math.min(11,(width-25)/max):Math.min(16,(width-27)/max)
 const pos=i=>compact?(width-gap*max)/2+i*gap:(thin?14:15)+i*gap
 document.querySelector('.history').style.setProperty('--track',width+'px')
 const d=ui.data,mid=height/2
 let html=''
 for(let j=0;j<list.length;j++){
   const idx=list[j],c=d.commits[idx],g=rows[j],sel=c.id===ui.selected
   let path=''
   if(!hideLines)for(const [part,from,to,col] of g.lines){
     const x=pos(from),y=pos(to),a=part?mid:0,b=a+mid
     // Each half meets the adjacent row at the shared lane, in either direction.
     const p=from===to?'M'+x+' '+a+'V'+b:
       part && from!==g.lane?'M'+x+' '+mid+'C'+x+' '+(mid*1.5)+' '+y+' '+(mid*1.5)+' '+y+' '+height:
       part?'M'+x+' '+mid+'Q'+y+' '+mid+' '+y+' '+height:'M'+x+' 0Q'+x+' '+mid+' '+y+' '+mid
     path+='<path d="'+p+'" stroke="'+colors[col]+'" fill="none" stroke-width="'+(rail?1:2.1)+'"/>'
   }
   const color=colors[g.color],cx=pos(hideLines?0:g.lane)
   const merge=c.parents.length>1,head=c.id===(ui.focused&&!d.all?d.left.id:d.head.id)
   if(rail){
     const circle=(r,fill,stroke='none',weight=0)=>'<circle cx="'+cx+'" cy="'+mid+'" r="'+r+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+weight+'"/>'
     const paper='var(--row-bg)'
     path+='<g data-node="'+c.id+'">'+circle(head?8:6,paper)
     if(head)path+=circle(5.5,paper,color,3)
     else if(merge)path+=circle(4.5,paper,color,1)
     if(!head||merge)path+=circle(merge?2:4,color)
     path+='</g>'
   }else{
     if(sel)path+='<circle cx="'+cx+'" cy="'+mid+'" r="9" fill="'+color+'" opacity=".17"/>'
     path+='<circle cx="'+cx+'" cy="'+mid+'" r="'+(sel?5.5:4.6)+'" fill="'+(merge?'var(--paper)':color)+'" stroke="'+(merge?color:'var(--paper)')+'" stroke-width="'+(merge?2:1.1)+'"/>'
     if(merge)path+='<circle cx="'+cx+'" cy="'+mid+'" r="1.6" fill="'+color+'"/>'
   }
   const refs=ui.labels.get(c.id)||[],ref=refs[0]?.ref,marker=ui.mainTips.get(c.id)
   const hint=[c.s,c.a+'  '+date(c.t,true),...refs.map(x=>name(x.ref))].join('\n')
   const entry=start+j
   const track=thin?'--track:'+Math.ceil(25+gap*depths[j])+'px;':''
   const desc=rail?(marker?'data-main-tip="true" ':'')+'aria-label="'+esc((head?labelFor('当前提交，','Current commit, '):'')+(merge?labelFor('合并提交，','Merge commit, '):'')+hint)+'"':'title="'+esc(hint)+'"'
   html+='<div id="git-row-'+entry+'" data-entry="'+entry+'" role="option" aria-selected="'+sel+'" aria-posinset="'+(entry+1)+'" aria-setsize="'+ui.view.length+'" class="grid row'+(sel?' selected':'')+(head?' head':'')+'" style="'+track+'top:'+entry*height+'px" '+desc+'>'+
     '<svg class="glyph" aria-hidden="true">'+path+'</svg>'
   if(thin){
     const tip=refs.find(r=>r.ref===d.left.ref)||refs.find(r=>r.ref===d.base.ref||(!ui.focused&&r.ref===d.head.ref))||
       (d.all&&!marker?refs[0]:null)
     const badges=railBadges(tip,marker)
     html+='<div class="rail-copy"><span dir="auto" class="rail-title">'+esc(c.s||labelFor('无标题','Untitled'))+'</span>'+badges+'</div>'
   }else if(!compact){
     const label=ref===d.left.ref?'left':ref===d.base.ref?'right':ref?.startsWith('refs/tags/')?'tag':''
     const badge=ref?'<span class="badge '+label+'">'+icon(label==='tag'?'tag':remote(ref)?'cloud':'branch')+'<span>'+esc(name(ref))+'</span></span>':''
     html+='<span class="subject">'+badge+'<span class="ellipsis">'+esc(c.s||labelFor('（无标题）','(Untitled)'))+'</span></span><span class="author">'+esc(c.a)+'</span><span class="when">'+date(c.t)+'</span><span class="sha">'+short(c.id)+'</span>'
   }
   html+='</div>'
 }
 $('rows').innerHTML=html
 if(rail){
   const selected=$('rows').querySelector('[aria-selected=true]')
   if(selected)pane.setAttribute('aria-activedescendant',selected.id)
   else pane.removeAttribute('aria-activedescendant')
   window.grovePreview?.reposition()
 }
}
let frame
function redraw(){cancelAnimationFrame(frame);frame=requestAnimationFrame(draw)}
$('timeline').onscroll=()=>{
 redraw()
 const el=$('timeline')
 if(ui.focused&&ui.data?.more&&!ui.loading&&!ui.liveError&&el.scrollTop>0&&
    el.scrollHeight-el.scrollTop-el.clientHeight<height*15&&!$('query').value&&!ui.pathIDs)refresh(true,true)
}
new ResizeObserver(redraw).observe($('timeline'))
function select(id){
 if(!id)return
 ui.selected=id
 const index=ui.view.indexOf(ui.lookup.get(id))
 if(index>=0){
   const y=index*height,pane=$('timeline')
   if(y<pane.scrollTop||y+height>pane.scrollTop+pane.clientHeight)pane.scrollTop=Math.max(0,y-pane.clientHeight*.35)
 }
 draw()
 if(narrow.matches||document.documentElement.dataset.grove)main.classList.add('inspect')
 showDetail(id)
}
$('rows').onclick=e=>{const row=e.target.closest('[data-entry]');if(row)select(ui.data.commits[ui.view[+row.dataset.entry]]?.id)}
$('back').onclick=()=>{
 main.classList.remove('inspect')
 window.grovePreview?.unpin()
 redraw()
}
narrow.onchange=()=>{if(document.documentElement.dataset.grove){redraw();return}main.classList.remove('inspect');if(!narrow.matches&&!document.documentElement.dataset.grove&&ui.selected)showDetail(ui.selected);redraw()}
$('common').onclick=()=>select(ui.data?.common)
$('tabs').onclick=e=>{
 const mode=e.target.closest('[data-tab]')?.dataset.tab
 if(!mode||mode===ui.mode)return
 const reset=mode==='all'||ui.mode==='all'
 ui.mode=mode
 if(reset){clearPath();refresh(true)}
 else{renderTabs();filterRows(true)}
}
let pathVersion=0
function clearPath(){
 pathVersion++;ui.pathIDs=null;$('pathQuery').value='';$('pathSearch').hidden=$('queryBar').hidden;$('pathSearch').classList.remove('applied')
}
$('pathSearch').onsubmit=async e=>{
 e.preventDefault()
 const path=$('pathQuery').value.trim(),d=ui.data,version=++pathVersion
 if(!path){clearPath();filterRows(true);return}
 if(!d?.left.id)return
 try{
   const r=await api('path',{path,id:d.left.id,other:d.base.id,all:d.all})
   if(version!==pathVersion)return
   ui.pathIDs=new Set(r.ids);$('pathSearch').classList.add('applied');filterRows(true)
 }catch(e){toast(e.message)}
}
$('pathQuery').oninput=()=>{pathVersion++;if(ui.pathIDs){ui.pathIDs=null;$('pathSearch').classList.remove('applied');filterRows(true)}}
$('range').onclick=()=>{
 const d=ui.data
 if(!d?.base.id)return
 ui.selected=d.left.id
 if(narrow.matches||document.documentElement.dataset.grove)main.classList.add('inspect')
 draw();showDetail(d.left.id,d.common||d.base.id,true)
}
function search(open){
 $('queryBar').hidden=!open;$('pathSearch').hidden=!open
 if(open){$('query').focus();$('query').select()}
 else{clearPath();$('query').value='';filterRows(true);$('timeline').focus()}
}
$('searchBtn').onclick=()=>search($('queryBar').hidden)
$('query').oninput=()=>filterRows(true)
$('stopSearch').onclick=()=>search(false)
$('more').onclick=()=>refresh(true,true)
$('refresh').onclick=()=>refresh(true)
$('live').onclick=()=>{ui.paused=!ui.paused;syncLamp();liveHistory.resume()}
$('help').onclick=()=>$('info').showModal()
document.querySelectorAll('[data-close]').forEach(btn=>btn.onclick=()=>btn.closest('dialog').close())
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{
 if(e.target!==d)return
 const r=d.getBoundingClientRect()
 if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close()
}))
$('handle').onpointerdown=e=>{
 const h=$('handle')
 h.setPointerCapture(e.pointerId);h.classList.add('drag')
 h.onpointermove=ev=>{const width=Math.max(310,Math.min(main.clientWidth-563,document.documentElement.clientWidth-ev.clientX-22));main.style.setProperty('--detail',width+'px')}
 h.onlostpointercapture=()=>{h.onpointermove=null;h.classList.remove('drag')}
}
function switchRefs(l,r){
 if(window.grovePreview&&main.classList.contains('inspect'))$('back').click()
 window.grovePreview?.close()
 ui.focused=false;ui.left=l;ui.base=r
 ui.mode='both';ui.data=null;ui.view=[]
 $('query').value='';$('queryBar').hidden=true;clearPath()
 $('rows').style.height='auto';$('rows').innerHTML=blank(labelFor('正在比较分支…','Comparing branches…'),'branch')
 resetDetail();refresh(true)
}
$('swap').onclick=()=>{if(ui.data?.base.id)switchRefs(ui.data.base.ref,ui.data.left.ref)}
$('left').onclick=()=>ui.data&&openChoices('left')
$('base').onclick=()=>ui.data&&openChoices('base')
$('repo').onclick=()=>openChoices('projects')
function projectRow(p,sub=false){
 const chosen=p.id===ui.repo
 return '<button class="choice'+(chosen?' selected':'')+(sub?' sub':'')+'" data-project="'+p.id+'" title="'+esc(p.path)+'">'+icon(sub?'tree':'folder')+'<div class="pathInfo"><div class="choiceName">'+esc(p.name)+'</div><div class="repoPath">'+esc(p.path)+'</div></div>'+(chosen?icon('check'):'')+'</button>'
}
function options(){
 const query=$('choiceSearch').value.trim().toLowerCase()
 let out=''
 if(ui.choice==='projects'){
   const roots=ui.projects.filter(p=>!p.group)
   roots.sort((p,q)=>Number(q.id===ui.repo)-Number(p.id===ui.repo))
   for(const p of roots){
     const match=p.path.toLowerCase().includes(query)
     const subs=ui.projects.filter(s=>s.group===p.id&&(match||s.path.toLowerCase().includes(query)))
     if(!match&&!subs.length)continue
     const show=ui.openGroups.has(p.id)||!!query
     out+='<div class="treeGroup">'+projectRow(p)+(subs.length?'<button class="groupWork" data-group="'+p.id+'" aria-expanded="'+show+'">'+subs.length+labelFor(' 工作区 ',subs.length===1?' worktree ':' worktrees ')+icon(show?'chevron':'forward')+'</button>':'')+'</div>'
     if(show)out+=subs.map(s=>projectRow(s,true)).join('')
   }
 }else{
   const d=ui.data
   const current=d[ui.choice].ref
   const refs=d.branches.filter(b=>name(b.ref).toLowerCase().includes(query))
   if(d.head.id&&d.head.ref==='HEAD'&&'head'.includes(query))refs.unshift(d.head)
   for(const remoteOnly of [false,true]){
     const a=refs.filter(b=>!!remote(b.ref)===remoteOnly)
     if(!a.length)continue
     out+='<div class="optionTitle">'+(remoteOnly?labelFor('远端分支 · 本机记录','Remote branches · last sync'):labelFor('本地分支','Local branches'))+' ('+a.length+')</div>'
     const rank=ref=>ref===d.head.ref?0:['refs/heads/main','refs/remotes/origin/main'].includes(ref)?1:ref===current?2:3
     a.sort((x,y)=>rank(x.ref)-rank(y.ref))
     for(const b of a)out+='<button class="choice'+(b.ref===current?' selected':'')+'" data-ref="'+esc(b.ref)+'" title="'+esc(name(b.ref))+'">'+icon(remoteOnly?'cloud':'branch')+'<span class="choiceName">'+esc(name(b.ref))+'</span>'+(b.ref===d.head.ref?'<span class="badge left">'+labelFor('当前','Current')+'</span>':'')+'<span class="spacer"></span><code>'+short(b.id)+'</code>'+(b.ref===current?icon('check'):'')+'</button>'
   }
 }
 $('options').innerHTML=out||blank(labelFor('没有匹配项','No matches'),'search')
}
async function openChoices(kind){
 ui.choice=kind
 const project=kind==='projects'
 $('choiceTitle').textContent=project?labelFor('切换项目','Switch project'):kind==='left'?labelFor('选择查看分支','Select a branch'):labelFor('选择对比分支','Compare with')
 $('choiceSearch').value='';$('choiceSearch').placeholder=project?labelFor('搜索项目名、路径或工作区','Search projects, paths or worktrees'):labelFor('搜索本地或远端分支','Search local or remote branches')
 $('addRow').hidden=!project;$('choiceError').hidden=true;$('pathRow').hidden=true
 $('options').scrollTop=0
 if(project){const group=ui.projects.find(p=>p.id===ui.repo)?.group;if(group)ui.openGroups.add(group)}
 options()
 $('choices').showModal();$('choiceSearch').focus()
 if(project)try{
   const {projects}=await api('projects')
   if($('choices').open&&ui.choice===kind){ui.projects=projects;options()}
 }catch(e){if($('choices').open&&ui.choice===kind)choiceError(e.message)}
}
$('choiceSearch').oninput=options
$('choiceSearch').onkeydown=e=>{if(e.key==='Enter')$('options').querySelector('.choice')?.click()}
$('options').onclick=e=>{
 const btn=e.target.closest('button')?.dataset
 if(!btn)return
 if(btn.group){if(ui.openGroups.has(btn.group))ui.openGroups.delete(btn.group);else ui.openGroups.add(btn.group);options();return}
 $('choices').close()
 if(btn.project){chooseProject(btn.project);return}
 const d=ui.data
 if(!btn.ref||!d)return
 if(ui.choice==='left')switchRefs(btn.ref,btn.ref===d.base.ref?d.left.ref:d.base.ref)
 else switchRefs(btn.ref===d.left.ref?d.base.ref:d.left.ref,btn.ref)
}
function choiceError(s){$('choiceError').hidden=false;$('choiceError').textContent=s}
async function addProject(pick){
 $('pick').disabled=true;$('choiceError').hidden=true
 try{
  const r=await api('add',{pick,path:$('path').value})
  ui.projects=r.projects;$('choices').close();chooseProject(r.id)
 }catch(e){choiceError(e.message)}
 finally{$('pick').disabled=false}
}
$('pick').onclick=()=>addProject(true)
$('add').onclick=()=>{$('pathRow').hidden=false;$('path').focus()}
$('pathRow').onsubmit=e=>{e.preventDefault();addProject(false)}

function stats(add,del){
 return '<span class="stats"><span class="add">+'+fmt(add)+'</span><span class="del">−'+fmt(del)+'</span></span>'
}
function fileRow(f,i){
 const status={M:labelFor('修改','Modified'),A:labelFor('新增','Added'),D:labelFor('删除','Deleted'),R:labelFor('重命名','Renamed'),C:labelFor('复制','Copied'),T:labelFor('类型变更','Type changed')}[f.status]||labelFor('变更','Changed')
 const cut=f.name.lastIndexOf('/')+1
 const dir=f.old!==f.name?labelFor('原路径 ','Previously ')+f.old:f.name.slice(0,cut)
 return '<button class="file" data-file="'+i+'" title="'+esc(status+' · '+f.name)+'"><span class="letter '+esc(f.status)+'">'+esc(f.status)+'</span><div class="pathInfo"><div class="fileName">'+esc(f.name.slice(cut))+'</div>'+(dir?'<div class="dir">'+esc(dir)+'</div>':'')+'</div>'+(f.binary?icon('photo'):stats(f.add,f.del))+'</button>'
}
function relation(c){
 const d=ui.data,idx=ui.lookup.get(c.id)
 const mask=ui.layout[idx]?.mask
 const has=new Set(c.contains)
 const known=new Set(d.branches.map(b=>b.ref))
 const refs=[...new Set([d.left.ref,d.base.ref,'refs/heads/main','refs/remotes/origin/main','refs/heads/master','refs/remotes/origin/master'].filter(x=>x&&known.has(x)))]
 let result=''
 for(const ref of refs){
   const local=ref===d.left.ref
   const other=ref===d.base.ref
   if((!local&&!other||!mask)&&!/^refs\/(?:heads|remotes\/origin)\/(?:main|master)$/.test(ref))continue
   const included=has.has(ref)||!!((local||other)&&mask&(local?1:2))
   result+='<span class="flag '+(included?(local?'left':'right'):'absent')+'">'+icon(included?'check':'commit')+esc(name(ref))+(included?labelFor(' 已包含',' · Included'):labelFor(' 未包含',' · Not included'))+'</span>'
 }
 return result?'<div class="flagline" title="'+labelFor('按 Git 提交的祖先关系判断，远端分支使用本机记录','Based on Git ancestry and locally cached remote branches')+'">'+result+'</div>':''
}
async function showDetail(id,parent='',range=false){
 const token=++ui.picked
 if(main.classList.contains('inspect'))window.grovePreview?.pin(id,range)
 ui.detail=null;$('copyID').hidden=true
 $('details').innerHTML=blank(labelFor('正在读取提交…','Loading commit…'),'commit')
 try{
   const c=await api('details',{id,parent,range})
   if(token!==ui.picked)return
   ui.detail=c
   window.grovePreview?.updatePinned(c)
   const initials=(c.author.trim().split(/\s+/).map(s=>Array.from(s)[0]||'').slice(0,2).join('')||'?').toUpperCase()
   const adds=c.files.reduce((s,x)=>s+x.add,0),dels=c.files.reduce((s,x)=>s+x.del,0)
   const parents=c.parents.map(p=>'<button class="hash" data-parent="'+p+'" title="'+labelFor('查看父提交 ','View parent ')+p+'">'+short(p)+icon('forward')+'</button>').join('')
   const pick=c.parents.length>1?'<label class="compareParent">'+labelFor('对比基准','Compare with')+'<select id="parentPick">'+c.parents.map((p,i)=>'<option value="'+p+'"'+(p===c.parent?' selected':'')+'>'+labelFor('父提交 ','Parent ')+(i+1)+' · '+short(p)+'</option>').join('')+'</select></label>':''
   $('copyID').hidden=false;$('copyID').title=labelFor('复制完整提交 ID · ','Copy full commit ID · ')+id
   $('copyID').innerHTML=short(id)+icon('copy')
   $('details').innerHTML='<div class="intro"><h2>'+esc(c.subject||labelFor('（无标题）','(Untitled)'))+'</h2><div class="by"><div class="avatar">'+esc(initials)+'</div><div class="pathInfo"><b>'+esc(c.author)+'</b><time>'+date(c.time,true)+'</time></div></div>'+
      (c.co.length?'<div class="smallText">'+labelFor('共同作者　','Co-authors ')+esc(c.co.join(' · '))+'</div>':'')+
      (c.body?'<div class="msg">'+esc(c.body)+'</div>':'')+relation(c)+
      (parents?'<div class="parents">' + labelFor('父提交 ',c.parents.length===1?'Parent ':'Parents ') + parents+'</div>':'')+'</div>'+
      '<div class="sectionTitle"><b>'+labelFor('变更文件','Files changed')+' <span>'+c.files.length+'</span></b><span class="spacer"></span>'+stats(adds,dels)+'</div>'+
      pick+(c.files.length?c.files.map(fileRow).join(''):blank(labelFor('这条提交没有文件改动','No files changed in this commit')))
   if(range){
     const d=ui.data
     const from=parent===d.common?labelFor('共同祖先','Merge base'):name(d.base.ref)
     const title=from+' → '+name(d.left.ref)
     c.subject=title
     $('details').querySelector('.intro').innerHTML='<h2>'+esc(title)+'</h2><p class="smallText">'+labelFor('累计文件变化\u3000','Cumulative changes ')+short(parent)+' → '+short(id)+'</p>'
     $('details').querySelector('.compareParent')?.remove()
     if(d.common && d.common!==d.base.id){
       $('details').querySelector('.intro').insertAdjacentHTML('beforeend','<label class="smallText">'+labelFor('比较起点\u3000','Compare from ')+'<select id="rangeFrom"><option value="'+d.common+'">'+labelFor('共同祖先','Merge base')+'</option><option value="'+d.base.id+'">'+esc(name(d.base.ref))+'</option></select></label>')
       $('rangeFrom').value=parent
       $('rangeFrom').onchange=e=>showDetail(id,e.target.value,true)
     }
   }
   if($('parentPick'))$('parentPick').onchange=e=>showDetail(id,e.target.value)
   $('details').scrollTop=0
 }catch(e){if(token===ui.picked)$('details').innerHTML=blank(e.message,'refresh')}
}
$('copyID').onclick=async()=>{
 try{await navigator.clipboard.writeText(ui.selected);toast(labelFor('已复制完整提交 ID','Full commit ID copied'))}catch{toast(ui.selected)}
}
function clickFile(e){
 const btn=e.target.closest('button')?.dataset
 if(!btn)return
 if(btn.parent)select(btn.parent)
 if(btn.file!=null)preview(+btn.file)
}
$('details').onclick=clickFile;$('fileNav').onclick=clickFile
function unified(patch){
 let before=0,after=0,inHunk=false,out=''
 for(const line of patch.trimEnd().split('\n')){
   let a='',b='',css=''
   const match=/^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line)
   if(match){inHunk=true;before=+match[1];after=+match[2];css='chunk'}
   else if(!inHunk)continue
   else if(line.startsWith('-')){a=before++;css='minus'}
   else if(line.startsWith('+')){b=after++;css='plus'}
   else if(line.startsWith(' ')){a=before++;b=after++}
   out+='<div class="patchLine '+css+'"><span class="ln">'+a+'</span><span class="ln">'+b+'</span><span class="source">'+esc(line)+'</span></div>'
 }
 return out?'<div class="code">'+out+'</div>':'<pre class="msg">'+esc(patch)+'</pre>'
}
async function preview(index) {
 const c=ui.detail
 if(!c||!c.files[index])return
 const token=++ui.preview,f=c.files[index]
 if(!$('diff').open){
   $('fileNav').innerHTML=c.files.map(fileRow).join('')
   $('diff').showModal()
 }
 ui.currentFile=index
 $('diffTitle').textContent=short(c.id)+'  ·  '+c.subject
 $('fileHead').innerHTML='<span>'+esc((f.old!==f.name?f.old+' → ':'')+f.name)+'</span><span class="spacer"></span>'+(f.binary?'':stats(f.add,f.del))
 $('fileNumber').textContent=index+1+' / '+c.files.length
 $('prev').disabled=index===0;$('next').disabled=index===c.files.length-1
 $('fileNav').querySelector('.selected')?.classList.remove('selected')
 const active=$('fileNav').children[index]
 active.classList.add('selected');active.scrollIntoView({block:'nearest'})
 $('patch').innerHTML=blank(labelFor('正在读取差异…','Loading diff…'),'diff')
 try{
   const r=await api('file',{id:c.id,parent:c.parent,index,range:c.range})
   if(token!==ui.preview)return
   let html=''
   if(r.before||r.after){
     const one=(title,src,missing)=>'<figure><figcaption>'+title+'</figcaption>'+(src?'<img alt="'+title+'" src="'+esc(src)+'">':blank(missing,'photo'))+'</figure>'
     html='<div class="imgpair">'+one(labelFor('修改前','Before'),r.before,f.status==='A'?labelFor('新增图片','New image'):labelFor('未能预览','Preview unavailable'))+one(labelFor('修改后','After'),r.after,f.status==='D'?labelFor('已删除','Deleted'):labelFor('未能预览','Preview unavailable'))+'</div>'
   }else if(r.binary)html=blank(labelFor('二进制文件。支持预览 6 MB 以内的 PNG、JPEG、GIF 和 WebP。','Binary file. Previews are available for PNG, JPEG, GIF and WebP up to 6 MB.'),'photo')
   else html=r.message?blank(diagnostic(r.message),'diff'):unified(r.patch)
   $('patch').innerHTML=html;$('patch').scrollTop=0;$('patch').scrollLeft=0
 }catch(e){if(token===ui.preview)$('patch').innerHTML=blank(e.message)}
}
$('prev').onclick=()=>preview(ui.currentFile-1)
$('next').onclick=()=>preview(ui.currentFile+1)
$('diff').onclose=()=>{ui.preview++;$('patch').replaceChildren();$('fileNav').replaceChildren()}
document.addEventListener('keydown',e=>{
 if($('diff').open){
   if(e.key==='ArrowRight')preview(ui.currentFile+1)
   if(e.key==='ArrowLeft')preview(ui.currentFile-1)
   return
 }
 if(document.querySelector('dialog[open]'))return
 if(e.metaKey||e.ctrlKey){
   if(e.key.toLowerCase()==='k'){e.preventDefault();openChoices('projects')}
   if(e.key.toLowerCase()==='f'){e.preventDefault();search(true)}
   return
 }
 if(e.key==='Escape'){
   if(main.classList.contains('inspect'))$('back').click()
   else if(!$('queryBar').hidden)search(false)
   return
 }
 if(/INPUT|SELECT|TEXTAREA/.test(e.target.tagName))return
 if(e.key==='Enter' && !e.target.closest('button,a') && ui.selected){
   if(!requireDetail())select(ui.selected)
   else preview(0)
 }
 if((e.key==='ArrowUp'||e.key==='ArrowDown')&&ui.view.length){
   e.preventDefault()
   const last=ui.view.indexOf(ui.lookup.get(ui.selected))
   const index=Math.min(ui.view.length-1,Math.max(0,last+(e.key==='ArrowDown'?1:-1)))
   select(ui.data.commits[ui.view[index]].id)
 }
})
window.groveVisibilityChanged=liveHistory.resume
document.addEventListener('visibilitychange',liveHistory.resume)
document.addEventListener('close',liveHistory.flush,true)
window.addEventListener('pagehide',()=>{liveHistory.stop();cancelRead();window.grovePreview?.cancelReads()})
window.addEventListener('pageshow',liveHistory.resume)
if(window.grove){
 $('browser').hidden=false;$('browser').innerHTML=icon('browser')
 $('browser').onclick=async()=>{
  try{await window.grove.share();toast(labelFor('已复制本机链接，在 Codex 新标签页粘贴。退出应用后链接失效。','Paste the copied link into a new Codex tab. It expires when Git Grove quits.'))}
  catch(e){toast(labelFor('启动本地浏览器模式失败','Could not open browser mode.'))}
 }
}
// Give the native foreground match one frame before opening the saved
// project. Waiting for a full inventory would delay the first useful graph.
if(window.groveRail||window.webkit?.messageHandlers?.gitGrove){
 setTimeout(()=>{if(!ui.repo&&!ui.contextPending)initialize()},140)
}else initialize()
