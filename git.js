'use strict'
const {execFile}=require('node:child_process')
const {AsyncLocalStorage}=require('node:async_hooks')
const reads=new AsyncLocalStorage()
const {promisify}=require('node:util')
const exec=promisify(execFile)
const os=require('node:os'),path=require('node:path'),fs=require('node:fs')
const {createHash}=require('node:crypto')
const home=os.homedir()
const windows=process.platform==='win32'
const runtime=process.versions.electron && process.resourcesPath
const bundled=runtime?path.join(runtime,'git'):path.join(__dirname,'node_modules','dugite','git')
// The MinGW build rejects NUL for config-file access. Use an empty,
// absolute file from the app's resources, outside Electron's asar.
const nullFile=windows?path.join(bundled,'empty.config'):'/dev/null'
const candidates=windows?['mingw64/bin/git.exe','mingw32/bin/git.exe','cmd/git.exe','bin/git.exe']:['bin/git']
const embedded=[bundled,path.join(__dirname,'node_modules','dugite','git')].flatMap(root=>candidates.map(p=>path.join(root,p))).find(p=>fs.existsSync(p))
const readEnv={HOME:home,PATH:windows?process.env.SystemRoot+'\\System32':'/usr/bin:/bin'}
if(windows)for(const k of ['SystemRoot','WINDIR','TEMP','TMP','USERPROFILE','LOCALAPPDATA','PATHEXT'])if(process.env[k])readEnv[k]=process.env[k]
const nativeGit=windows?[path.join(process.env.ProgramFiles||'C:\\Program Files','Git','cmd','git.exe'),path.join(process.env.LOCALAPPDATA||home,'Programs','Git','cmd','git.exe')]:['/opt/homebrew/bin/git','/usr/local/bin/git','/usr/bin/git']
// Packaged builds use the separate, bundled Git executable exclusively.
const desktopBundle=path.basename(__dirname)==='Resources' &&
  path.basename(path.dirname(__dirname))==='Contents' &&
  path.basename(path.resolve(__dirname,'../..')).endsWith('.app')
const GIT=desktopBundle ? path.resolve(__dirname,'../MacOS/git') :
  embedded || nativeGit.find(p=>fs.existsSync(p)) || nativeGit[0]
class UserError extends Error {}
function ensure(condition,message='请求格式不正确。') {if(!condition)throw new UserError(message)}
function digest(s){return createHash('sha256').update(s).digest('hex').slice(0,24)}
function normalizeBranch(value){
  if(typeof value!=='string'||!value||value.length>1024||value==='HEAD')return ''
  const b=value.replace(/^refs\/(heads|remotes)\//,'')
  if(!b||b.startsWith('-')||b.startsWith('refs/')||b==='@'||/[\x00-\x20\x7f~^:?*\[\\]/.test(b)||
    b.includes('..')||b.includes('@{')||b.endsWith('.')||b.split('/').some(p=>!p||p.startsWith('.')||p.endsWith('.lock')))return ''
  return (value.startsWith('refs/remotes/')?'refs/remotes/':'refs/heads/')+b
}
async function resolvePath(input){
  ensure(typeof input==='string' && input.length<4096 && !input.includes('\0'))
  let dir=input.trim().replace(/^~\//,home+'/')
  ensure(path.isAbsolute(dir)&&!dir.startsWith('//')&&(!windows||/^[a-z]:[\\/]/i.test(dir)),'请粘贴本机仓库的绝对路径，例如 ~/Projects/my-blog。')
  const allowed=p=>p!==path.parse(p).root && p!==home
  dir=path.resolve(dir)
  ensure(allowed(dir),'请选择项目本身的目录。')
  dir=await fs.promises.realpath(dir).catch(()=>null)
  ensure(dir && allowed(dir),'找不到此目录，或当前用户没有权限。')
  ensure(fs.existsSync(path.join(dir,'.git')),'请选择包含 .git 的项目根目录。')
  return dir
}
async function git(dir,args,extra={}){
  const signal=reads.getStore()
  signal?.throwIfAborted()
  const options={
    signal,cwd:dir,timeout:16000,maxBuffer:32*1024*1024,
    windowsHide:true,env:{...readEnv,LC_ALL:'en_US.UTF-8',
      GIT_OPTIONAL_LOCKS:'0',GIT_TERMINAL_PROMPT:'0',GIT_NO_LAZY_FETCH:'1',GIT_ALLOW_PROTOCOL:'',
      GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:nullFile,GIT_PAGER:'cat',GIT_NO_REPLACE_OBJECTS:'1'},
    ...extra
  }
  const {stdout}=await exec(GIT,['--no-pager','--no-optional-locks','--no-lazy-fetch','--literal-pathspecs',
    '-c','core.fsmonitor=false','-c','core.hooksPath='+nullFile,'-c','core.quotePath=false',
    '-c','log.showSignature=false','-c','color.ui=false','-c','diff.submodule=short',
    '-c','log.mailmap=false','-c','core.attributesFile='+nullFile,...args],options)
  return stdout
}
// Ordinary checkouts need no subprocess to start watching. Let Git resolve
// linked worktrees, submodules and alternate common directories itself.
async function stat(file){
  return fs.promises.lstat(file).catch(e=>{if(e.code!=='ENOENT'&&e.code!=='ENOTDIR')throw e})
}
const worktrees=new Map()
async function metadata(dir){
  const dot=path.join(dir,'.git')
  const [entry,alternate]=await Promise.all([stat(dot),stat(path.join(dot,'commondir'))])
  if(entry?.isDirectory()&&!alternate)return {worktree:dot,common:dot}
  const fingerprint=entry?.isFile()?statKey(entry):''
  const prior=worktrees.get(dir)
  if(fingerprint&&prior?.fingerprint===fingerprint&&
    prior.pointer===await stamp([path.join(prior.roots.worktree,'commondir')]))return prior.roots
  const paths=(await git(dir,['rev-parse','--absolute-git-dir','--path-format=absolute','--git-common-dir'])).trimEnd().split(/\r?\n/)
  ensure(paths.length===2&&paths.every(p=>path.isAbsolute(p)))
  const roots={worktree:path.normalize(paths[0]),common:path.normalize(paths[1])}
  if(fingerprint){
    const pointer=await stamp([path.join(roots.worktree,'commondir')])
    if(worktrees.size>=64)worktrees.delete(worktrees.keys().next().value)
    worktrees.set(dir,{fingerprint,pointer,roots})
  }
  return roots
}
function statKey(s){return s?[s.dev,s.ino,s.mtimeMs,s.ctimeMs,s.size].join(':'):''}
async function stamp(files){
  return (await Promise.all(files.map(stat))).map(statKey).join('|')
}
// Shallow boundaries and main pointers can change the displayed ancestry.
// Sample these paths alongside the other boundary files, without a Git
// process or a recursive directory scan on warm chat switches.
const mainFiles=['refs/heads/main','refs/remotes/origin/main','refs/heads/master',
  'refs/remotes/origin/master','refs/remotes/origin/HEAD','packed-refs']
async function cacheState(dir,focused,roots){
  const {common}=roots||await metadata(dir)
  const [limits,markers]=await Promise.all([
    stamp([path.join(common,'shallow'),path.join(common,'info','grafts')]),
    focused?Promise.all(mainFiles.map(async ref=>[ref,statKey(await stat(path.join(common,ref)))])).catch(()=>null):null
  ])
  return {limits,markers}
}
const isID=s=>typeof s==='string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(s)
async function optional(dir,args){
  try{return (await git(dir,args)).trim()} catch(e){if(e.code===1)return '';throw e}
}
function chooseBase(list,head,sym=''){
  return ['refs/remotes/origin/main','refs/heads/main',sym,'refs/remotes/origin/master',
    'refs/heads/master',...list.filter(x=>x.endsWith('/main')||x.endsWith('/master')),...list]
    .find(x=>x && x!==head && list.includes(x))||''
}
function split(s){return s?s.split(' '):[]}
// Include HEAD in the same snapshot. A separate symbolic-ref is only needed
// for an unborn branch or older versions of Git without root ref support.
let supportsRootRefs=true
async function refsFor(dir,focused=false){
  const args=['for-each-ref','--sort=-committerdate','--format=%(refname)%00%(objectname)%00%(symref)%00%(*objectname)%00%(upstream)']
  // An agent switch needs branch tips, not the commit dates or subjects of
  // hundreds of unrelated branches. Keep annotated-tag peeling for Compare.
  if(focused)args.splice(1,2,'--format=%(refname)%00%(objectname)%00%(symref)%00%00%(upstream)')
  const namespaces=['refs/heads','refs/remotes','refs/tags']
  let refText,headRef='',headID='',tip
  if(supportsRootRefs){
    // The tip metadata and ref names must describe the same read of HEAD.
    const tipFormat='%(if:equals=HEAD)%(refname)%(then)%00%(parent)%00%(authorname)%00%(authordate:unix)%00%(subject)%00%(end)'
    const fields=focused?args:[args[0],args[1],args[2]+tipFormat]
    try{refText=await git(dir,[...fields,'--include-root-refs','HEAD',...namespaces])}
    catch(e){if(e.code!==129)throw e;supportsRootRefs=false}
  }
  if(refText===undefined)refText=await git(dir,[...args,...namespaces])
  let sym=''
  const branches=[], tags=[]
  for(const row of refText.trimEnd().split('\n')){
    const [ref,id,link,peeled,upstream,parent,a,time,s]=row.split('\0')
    if(!ref)continue
    if(ref==='HEAD'){
      headRef=link||'HEAD'
      headID=id
      if(isID(parent)&&a&&time&&s&&!row.includes('\ufffd')&&Number.isSafeInteger(+time))
        tip={id,parents:[parent],a,t:+time,s}
      continue
    }
    if(link){if(ref==='refs/remotes/origin/HEAD')sym=link;continue}
    if(ref.startsWith('refs/tags/'))tags.push({ref,id:peeled||id})
    else branches.push({ref,id,upstream})
  }
  if(!headID){
    headRef=await optional(dir,['symbolic-ref','-q','HEAD'])
    headID=branches.find(b=>b.ref===headRef)?.id||''
    if(!headRef||!supportsRootRefs)headID=await optional(dir,['rev-parse','--verify','-q','HEAD'])
  }
  const head={ref:headRef||'HEAD',id:headID,upstream:branches.find(b=>b.ref===headRef)?.upstream||''}
  return {branches,tags,sym,head,tip,signature:digest(refText+'|'+headRef+'|'+headID)}
}
// The page is in child-before-parent order. Mark both ancestries in one pass,
// using bit 4 for paths that already went through the common ancestor.
// If a path leaves the page before convergence or Git can choose between
// multiple merge bases, defer to Git rather than approximating the result.
function comparePage(commits,left,right){
  const marks=new Map([[left,1],[right,2]])
  let ahead=0,behind=0,common=''
  for(const {id,parents} of commits){
    let mark=marks.get(id)
    if(!mark)continue
    marks.delete(id)
    if(mark===1)ahead++
    if(mark===2)behind++
    if(mark===3){
      if(common)return null
      common=id
      mark=7
    }
    for(const p of parents)marks.set(p,(marks.get(p)||0)|mark)
  }
  for(const value of marks.values())if(value!==7)return null
  return {ahead,behind,common}
}
const batch=1500
// A single new child of the loaded tip can be prepended in topo order if
// every other displayed tip is already its ancestor. Keep only cursors,
// never the page itself. A cache miss always falls back to Git.
const cursors=new Map()
function recordPage(out,dir,limits){
  if(!out.all&&out.left.id===out.head.id&&out.left.ref===out.head.ref&&
      (!out.base.id||out.common===out.base.id)){
    if(cursors.size>=64)cursors.delete(cursors.keys().next().value)
    cursors.set(out.version,{dir,limits,ref:out.left.ref,id:out.left.id,base:out.base.id,ahead:out.ahead})
  }
  return out
}
// Revalidate refs and shallow boundaries before reusing any page. A quick
// switch back to the same immutable tip does not need a second revision walk.
const firstPages=new Map()
const firstBatch=128
const logArgs=['log','--no-decorate','--no-notes','--no-show-signature',
  '--format=%H%x00%P%x00%an%x00%at%x00%s','-z']
function parseLog(raw,limit,stopAtMerge=false){
  const bits=raw.split('\0'),commits=[]
  for(let i=0;i+4<bits.length;i+=5){
    if(commits.length===limit)return {commits,more:true}
    const [id,p,a,t,s]=bits.slice(i,i+5)
    const parents=split(p)
    commits.push({id,parents,a,t:+t,s})
    if(stopAtMerge&&parents.length!==1)break
  }
  return {commits,more:false}
}
// When ordering a large DAG is slow, show the unquestionably ordered prefix
// from the requested tip. The first merge is the last safe entry. Do not
// represent older first-parent history as the complete branch graph.
function prefix(dir,q,signal){
  return reads.run(signal,async()=>{
    const ref=q.left||'HEAD'
    ensure(ref==='HEAD'||normalizeBranch(ref)===ref)
    const raw=await git(dir,[...logArgs,'--first-parent','--max-count=32','--end-of-options',ref,'--'],
      {timeout:3500,maxBuffer:2*1024*1024})
    const {commits}=parseLog(raw,32,true)
    ensure(isID(commits[0]?.id))
    const left={ref,id:commits[0].id}
    const empty={ref:'',id:''}
    return {partial:true,version:'',left,head:ref==='HEAD'?left:empty,base:empty,
      all:false,branches:[],tags:[],ahead:0,behind:0,common:'',commits,more:false}
  })
}
function history(dir,q,signal){
  return reads.run(signal,()=>readHistory(dir,q))
}
async function readHistory(dir,q){
  if(q.quick===true&&q.focused===true&&!q.offset&&!q.all&&require('./quick').available(dir,q)){
    const roots=await metadata(dir)
    const state=await cacheState(dir,true,roots)
    const preview=await require('./quick').fastPage(dir,q,roots,state).catch(()=>null)
    reads.getStore()?.throwIfAborted()
    if(preview)return preview
  }
  const focused=q.focused===true&&q.all!==true
  // An uncached chat does not need to wait for all ref names before
  // walking its own branch. Only accept a walk that starts at the exact
  // ID from the independent refs snapshot, including during a checkout.
  const target=q.left||'HEAD'
  const cold=focused&&q.trackMain!==true&&q.quick===true&&!q.offset&&!q.known&&!require('./quick').available(dir,q)&&
    (target==='HEAD'||normalizeBranch(target)===target)
  const early=cold&&git(dir,[...logArgs,'--topo-order','--max-count='+(firstBatch+1),
    '--end-of-options',target,'--']).catch(error=>({error}))
  const [{branches,tags,sym,head,tip,signature},state]=await Promise.all([refsFor(dir,focused),cacheState(dir,focused)])
  const {limits}=state
  const keys=branches.map(x=>x.ref)
  const requested=q.left&&q.left!=='HEAD'
  const exact=requested&&branches.find(x=>x.ref===q.left)
  const missing=!!(focused&&requested&&!exact&&head.ref!==q.left)
  if(missing)ensure(typeof q.left==='string'&&q.left.length<=1024&&/^refs\/(heads|remotes)\//.test(q.left))
  const left=missing?{ref:q.left,id:''}:exact||(focused||head.id?head:branches[0])||head
  const def=focused?'':chooseBase(keys,left.ref,sym)
  const tracked=focused&&q.trackMain===true&&
    (branches.find(x=>x.ref==='refs/remotes/origin/main')||branches.find(x=>x.ref==='refs/remotes/origin/master'))
  const base=(tracked?.ref!==left.ref&&tracked)||(!focused&&(branches.find(x=>x.ref===q.base)||branches.find(x=>x.ref===def)))||{ref:'',id:''}
  const all=q.all===true
  const version=digest(signature+JSON.stringify([left.ref,base.ref,all,limits,focused,q.trackMain===true]))
  if(version===q.known){
    if(focused)require('./quick').confirm(dir,q,state,version)
    return {version,unchanged:true}
  }
  const out={version,left,base,all,head,branches,tags,defaultRef:sym,ahead:0,behind:0,common:'',commits:[],more:false}
  if(!left.id)return missing?{...out,missing}:out
  const offset=Number.isSafeInteger(q.offset)&&q.offset>0&&q.offset<=2147483647?q.offset:0
  if(offset && q.version!==version)return {reload:true}
  const pageKey=focused&&!offset&&JSON.stringify([dir,limits,left.id])
  const pageSize=pageKey?firstBatch:batch
  const saved=!base.id&&pageKey&&firstPages.get(pageKey)
  if(saved){
    const page={...out,...saved}
    require('./quick').remember(dir,q,state,page)
    return page
  }
  const prev=q.incremental===true&&q.known&&cursors.get(q.known)
  if(!offset&&!all&&prev&&tip&&prev.dir===dir&&prev.limits===limits&&prev.base===base.id&&
     left.ref===head.ref&&left.id===tip.id&&prev.ref===left.ref&&tip.parents[0]===prev.id){
    out.prepend=prev.id
    out.commits=[tip]
    if(base.id){out.ahead=prev.ahead+1;out.common=base.id}
    return recordPage(out,dir,limits)
  }
  const tips=[left.id]
  if(base.id && left.id!==base.id)tips.push(base.id)
  if(all)tips.push('--branches','--remotes')
  let raw=early&&await early
  if(raw?.error?.killed||raw?.error?.name==='AbortError')throw raw.error
  if(typeof raw!=='string'||!raw.startsWith(left.id+'\0')){
    raw=await git(dir,[...logArgs,'--topo-order','--max-count='+(pageSize+1),'--skip='+offset,...tips,'--'])
  }
  Object.assign(out,parseLog(raw,pageSize))
  if(offset)return {version,commits:out.commits,more:out.more}
  if(!base.id&&pageKey&&raw.length<=192*1024){
    if(firstPages.size>=12)firstPages.delete(firstPages.keys().next().value)
    firstPages.set(pageKey,{commits:out.commits,more:out.more})
    require('./quick').remember(dir,q,state,out)
  }
  if(base.id===left.id)out.common=left.id
  else if(base.id){
    const comparison=comparePage(out.commits,left.id,base.id)
    if(comparison)Object.assign(out,comparison)
    else{
      const [counts,common]=await Promise.all([
        git(dir,['rev-list','--left-right','--count',left.id+'...'+base.id,'--']),
        optional(dir,['merge-base',left.id,base.id])
      ])
      ;[out.ahead,out.behind]=counts.trim().split(/\s+/).map(Number)
      out.common=common
    }
  }
  if(focused&&base.id)require('./quick').remember(dir,q,state,out)
  return recordPage(out,dir,limits)
}
function filesFromRaw(data){
  const items=data.split('\0'), files=[]
  let n=0
  while(items[n]?.startsWith(':')){
    const [from,to,prior,current,status]=items[n++].slice(1).split(' ')
    const old=items[n++],name=/^[RC]/.test(status)?items[n++]:old
    files.push({old,name,from,to,prior,current,status:status[0]})
  }
  for(const file of files){
    const row=items[n++]
    ensure(typeof row==='string','无法读取文件统计。')
    const [a,d,...name]=row.split('\t')
    if(name.join('\t')==='') n+=2
    file.binary=a==='-'||d==='-'
    file.add=parseInt(a,10)||0
    file.del=parseInt(d,10)||0
  }
  return files
}
const diffArgs=['diff-tree','--no-commit-id','--root','-r','-M','-l300','--no-ext-diff','--no-textconv','--ignore-submodules=none']
async function readComparison(dir,q){
  // Have Git produce the first-parent diff in the same process as the
  // message. A custom parent or branch range needs independent validation.
  const combined=!q.parent&&q.range!==true
  const raw=await git(dir,['log','-1','--no-notes','--no-show-signature','--no-decorate',
    '--format=%H%x00%P%x00%an%x00%at%x00%s%x00%b',
    ...(combined?[...diffArgs.slice(2),'--diff-merges=first-parent','--raw','--no-abbrev','--numstat','-z']:[]),
    q.id,'--'])
  const [id,p,author,t,subject,body]=raw.split('\0',6)
  ensure(id===q.id,'无法找到该提交。')
  const parents=split(p)
  const parent=q.parent||parents[0]||''
  if(q.range===true){
    ensure(isID(parent) && (await git(dir,['cat-file','-t',parent])).trim()==='commit','请选择对比分支。')
  }else if(parent)ensure(parents.includes(parent),'请选择该提交的父节点。')
  const co=[],coAuthors=[]
  const rest=(body||'').split(/\r?\n/).filter(line=>{
    const m=line.match(/^Co-authored-by:\s*(.+?)\s*<([^<>]*)>\s*$/i)
    if(!m)return true
    const name=m[1],email=m[2].trim()
    if(!co.includes(name))co.push(name)
    if(!coAuthors.some(a=>a.name===name && a.email===email))coAuthors.push({name,email})
    return false
  })
  const metadataLength=id.length+p.length+author.length+t.length+subject.length+body.length+6
  const diff=combined?raw.slice(metadataLength).replace(/^\r?\n/,''):
    await git(dir,[...diffArgs,'--raw','--no-abbrev','--numstat','-z',...[parent,id].filter(Boolean),'--'])
  return {id,parents,parent,author,time:+t,subject,co,coAuthors,body:rest.join('\n').trim(),range:q.range===true,
    files:filesFromRaw(diff)}
}
// Reuse a recently hovered commit when inspecting it or opening a file.
// Never retain branch membership, remote URLs or failed requests.
const recent=new Map(),reading=new Map()
function comparison(dir,q){
  ensure(isID(q.id)&&(!q.parent||isID(q.parent)))
  const key=JSON.stringify([dir,q.id,q.parent||'',q.range===true])
  if(!reading.has(key))reading.set(key,loadComparison(dir,q).finally(()=>reading.delete(key)))
  return reading.get(key)
}
async function loadComparison(dir,q){
  const {worktree,common}=await metadata(dir)
  const state=await stamp([path.join(common,'config'),path.join(worktree,'config.worktree'),
    path.join(common,'shallow'),path.join(common,'info','grafts'),path.join(common,'info','attributes'),path.join(dir,'.gitattributes')])
  const key=JSON.stringify([dir,common,state,q.id,q.range===true])
  const prior=recent.get(key)
  if(prior&&Date.now()-prior.time<15000 &&
    (q.parent?prior.value.parent===q.parent:!q.range&&prior.value.parent===(prior.value.parents[0]||'')))return prior.value
  const value=await readComparison(dir,q)
  if(value.files.length<=512&&value.body.length<65536&&JSON.stringify(value).length<=256*1024){
    if(recent.size>=32)recent.delete(recent.keys().next().value)
    recent.set(key,{value,time:Date.now()})
  }
  return value
}
async function byPath(dir,q){
  ensure(typeof q.path==='string'&&q.path.length>0&&q.path.length<2048&&!q.path.includes('\0')&&!q.path.includes('..')&&!path.isAbsolute(q.path),'请输入仓库内的相对路径。')
  ensure(isID(q.id)&&(!q.other||isID(q.other)))
  const raw=await git(dir,['log','--full-history','--format=%H','--no-decorate','--no-notes','--no-show-signature',q.id,...(q.other?[q.other]:[]),...(q.all?['--branches','--remotes']:[]),'--',q.path])
  return {ids:raw.trim().split('\n').filter(Boolean)}
}
async function githubCommitUrl(dir,id){
  // get-url reads the fetch URL locally. Never pass the raw remote to the renderer.
  const origin=await git(dir,['remote','get-url','origin']).catch(()=>'')
  const parts=origin.trim().match(/^(?:https:\/\/github\.com(?::443)?\/|git@github\.com:|ssh:\/\/git@github\.com(?::22)?\/)([a-z0-9][a-z0-9-]*)\/([a-z0-9_.-]+)\/?$/i)
  if(!parts)return ''
  const owner=parts[1],repo=parts[2].replace(/\.git$/i,'')
  if(owner.endsWith('-')||!repo||repo==='.'||repo==='..')return ''
  return 'https://github.com/'+owner+'/'+repo+'/commit/'+id
}
// A click shortly after hover can ask for the same files before Git finishes.
// Don't keep a completed answer: branch containment can change at any time.
const inspecting=new Map()
async function details(dir,q){
  ensure(isID(q.id)&&(!q.parent||isID(q.parent)))
  const key=JSON.stringify([dir,q.id,q.parent||'',q.range===true,q.preview===true])
  if(!inspecting.has(key)){
    inspecting.set(key,readDetails(dir,q).finally(()=>inspecting.delete(key)))
  }
  return inspecting.get(key)
}
async function readDetails(dir,q){
  const [commit,contains,githubUrl]=await Promise.all([
    comparison(dir,q),
    q.preview===true?'':git(dir,['for-each-ref','--contains='+q.id,'--format=%(refname)','refs/heads/main','refs/remotes/origin/main','refs/heads/master','refs/remotes/origin/master']),
    githubCommitUrl(dir,q.id)
  ])
  return {...commit,contains:contains.trim().split('\n').filter(Boolean),githubUrl}
}
async function imageAt(dir,id,mode){
  if(!isID(id)||!mode.startsWith('100'))return null
  const size=+(await git(dir,['cat-file','-s',id]))
  if(!size || size>6*1024*1024)return null
  const buf=await git(dir,['cat-file','blob',id],{encoding:'buffer',maxBuffer:6*1024*1024+64})
  const header=buf.subarray(0,12).toString('hex')
  const type=header.startsWith('89504e470d0a1a0a')?'png':header.startsWith('ffd8ff')?'jpeg':
    header.startsWith('47494638')?'gif':/^52494646.{8}57454250/.test(header)?'webp':''
  return type?'data:image/'+type+';base64,'+buf.toString('base64'):null
}
async function fileDiff(dir,q){
  ensure(Number.isSafeInteger(q.index)&&q.index>=0)
  const commit=await comparison(dir,q)
  const f=commit.files[q.index]
  ensure(f,'变更文件不存在，请重新选择提交。')
  if(f.binary){
    if(/\.(png|webp|jpg|jpeg|gif)$/i.test(f.name)){
      const [before,after]=await Promise.all([imageAt(dir,f.prior,f.from),imageAt(dir,f.current,f.to)])
      return {binary:true,before,after}
    }
    return {binary:true}
  }
  const args=[...diffArgs,'-p','--unified=4',...[commit.parent,commit.id].filter(Boolean),'--',...new Set([f.old,f.name])]
  try{
    const patch=await git(dir,args,{maxBuffer:2*1024*1024})
    if(patch.split('\n').length>14000)return {message:'差异超过 14,000 行，请在编辑器中查看该文件。'}
    return {patch,message:patch?'':'此文件没有文本差异。'}
  }catch(err){
    if(err.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER')return {message:'差异超过 2 MB，请在编辑器中查看该文件。'}
    throw err
  }
}
module.exports={GIT,git,metadata,normalizeBranch,byPath,ensure,UserError,resolvePath,history,prefix,details,fileDiff,digest,filesFromRaw,chooseBase}
