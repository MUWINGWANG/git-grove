'use strict'
const {execFile}=require('node:child_process')
const {promisify}=require('node:util')
const exec=promisify(execFile)
const os=require('node:os'),path=require('node:path'),fs=require('node:fs')
const {createHash}=require('node:crypto')
const home=os.homedir()
const windows=process.platform==='win32'
const nullFile=windows?'NUL':'/dev/null'
const runtime=process.versions.electron && process.resourcesPath
const bundled=runtime?path.join(runtime,'git'):path.join(__dirname,'node_modules','dugite','git')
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
  const options={
    cwd:dir,timeout:16000,maxBuffer:32*1024*1024,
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
async function refsFor(dir){
  const args=['for-each-ref','--sort=-committerdate','--format=%(refname)%00%(objectname)%00%(symref)%00%(*objectname)%00%(upstream)']
  const namespaces=['refs/heads','refs/remotes','refs/tags']
  let refText,headRef='',headID=''
  if(supportsRootRefs){
    try{refText=await git(dir,[...args,'--include-root-refs','HEAD',...namespaces])}
    catch(e){if(e.code!==129)throw e;supportsRootRefs=false}
  }
  if(refText===undefined)refText=await git(dir,[...args,...namespaces])
  let sym=''
  const branches=[], tags=[]
  for(const row of refText.trimEnd().split('\n')){
    const [ref,id,link,peeled,upstream]=row.split('\0')
    if(!ref)continue
    if(ref==='HEAD'){headRef=link||'HEAD';headID=id;continue}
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
  return {branches,tags,sym,head,signature:digest(refText+'|'+headRef+'|'+headID)}
}
const batch=1500
async function history(dir,q){
  const {branches,tags,sym,head,signature}=await refsFor(dir)
  const keys=branches.map(x=>x.ref)
  const left=(q.left && q.left!=='HEAD' && branches.find(x=>x.ref===q.left)) || (head.id?head:branches[0]) || head
  const def=chooseBase(keys,left.ref,sym)
  const base=branches.find(x=>x.ref===q.base)||branches.find(x=>x.ref===def)||{ref:'',id:''}
  const all=q.all===true
  const version=digest(signature+JSON.stringify([left.ref,base.ref,all]))
  if(version===q.known)return {version,unchanged:true}
  const out={version,left,base,all,head,branches,tags,ahead:0,behind:0,common:'',commits:[],more:false}
  if(!left.id)return out
  const offset=Number.isSafeInteger(q.offset)&&q.offset>0&&q.offset<=2147483647?q.offset:0
  if(offset && q.version!==version)return {reload:true}
  const tips=[left.id]
  if(base.id && left.id!==base.id)tips.push(base.id)
  if(all)tips.push('--branches','--remotes')
  const compare=base.id&&left.id!==base.id&&!offset
  const [raw,counts,common]=await Promise.all([
    git(dir,['log','--topo-order','--no-decorate','--no-notes','--no-show-signature',
      '--format=%H%x00%P%x00%an%x00%at%x00%s','-z','--max-count='+(batch+1),'--skip='+offset,...tips,'--']),
    compare?git(dir,['rev-list','--left-right','--count',left.id+'...'+base.id,'--']):'',
    compare?optional(dir,['merge-base',left.id,base.id]):left.id===base.id?left.id:''
  ])
  if(counts) [out.ahead,out.behind]=counts.trim().split(/\s+/).map(Number)
  out.common=common
  const bits=raw.split('\0')
  for(let i=0;i+4<bits.length;i+=5){
    if(out.commits.length===batch){out.more=true;break}
    const [id,p,a,t,s]=bits.slice(i,i+5)
    out.commits.push({id,parents:split(p),a,t:+t,s})
  }
  if(offset)return {version,commits:out.commits,more:out.more}
  return out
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
async function commitInfo(dir,q){
  ensure(isID(q.id))
  const raw=await git(dir,['log','-1','--no-notes','--no-show-signature','--no-decorate','--format=%H%x00%P%x00%an%x00%at%x00%s%x00%b',q.id,'--'])
  const [id,p,author,t,subject,body]=raw.split('\0')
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
  return {id,parents,parent,author,time:+t,subject,co,coAuthors,body:rest.join('\n').trim(),range:q.range===true}
}
async function changes(dir,commit){
  const revs=[commit.parent,commit.id].filter(Boolean)
  return filesFromRaw(await git(dir,[...diffArgs,'--raw','--no-abbrev','--numstat','-z',...revs,'--']))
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
  const key=JSON.stringify([dir,q.id,q.parent||'',q.range===true])
  if(!inspecting.has(key)){
    inspecting.set(key,readDetails(dir,q).finally(()=>inspecting.delete(key)))
  }
  return inspecting.get(key)
}
async function readDetails(dir,q){
  const commit=await commitInfo(dir,q)
  const [files,contains,githubUrl]=await Promise.all([
    changes(dir,commit),
    git(dir,['for-each-ref','--contains='+q.id,'--format=%(refname)','refs/heads/main','refs/remotes/origin/main','refs/heads/master','refs/remotes/origin/master']),
    githubCommitUrl(dir,commit.id)
  ])
  return {...commit,files,contains:contains.trim().split('\n').filter(Boolean),githubUrl}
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
  const commit=await commitInfo(dir,q)
  const files=await changes(dir,commit)
  const f=files[q.index]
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
module.exports={GIT,git,byPath,ensure,UserError,resolvePath,history,details,fileDiff,digest,filesFromRaw,chooseBase}
