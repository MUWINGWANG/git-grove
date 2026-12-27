'use strict'
const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const fsp=fs.promises
const {randomBytes}=require('node:crypto')
const {promisify}=require('node:util')
const exec=promisify(require('node:child_process').execFile)
const home=require('node:os').homedir()
const config={folder:path.join(home,'.git-grove'),roots:['Projects','Code','Dev','Developer','Source','Work','Repos','workspace','GitHub','source/repos','go/src'],manualOnly:false,preferred:'',picker:null}
let fetcher
function backgroundFetch(){return fetcher||(fetcher=require('./fetch').createFetcher({folder:config.folder}))}
function configure(options){
  if(options.folder&&options.folder!==config.folder){fetcher?.close();fetcher=null}
  Object.assign(config,options)
}
function extra(){return path.join(config.folder,'projects.json')}
const {git,metadata,ensure,UserError,resolvePath,digest,history,details,fileDiff}=require('./git')
const host='127.0.0.1'
let address,origin,started
const token=randomBytes(32).toString('hex')
const ignored=new Set(['node_modules','vendor','build','coverage','out','dist','tmp','target','venv','Pods','DerivedData','__pycache__','Library','Applications','Desktop','Downloads','Pictures','Public','Music','Movies','Documents','Zotero','sdk','go'])
const entries=async p=>(await fsp.readdir(p,{withFileTypes:true}).catch(()=>[]))
  .filter(x=>x.isDirectory()&&!x.name.startsWith('.')&&!ignored.has(x.name)).map(x=>path.join(p,x.name))
function extras(){
  try{const e=JSON.parse(fs.readFileSync(extra(),'utf8'));if(Array.isArray(e))return e}catch{}
  return []
}
const active=new Map()
let scan=null,focusSequence=0,scannedAt=0
function remember(dir,root){
  const id=digest(dir),group=root&&root!==dir?digest(root):''
  const shown=dir.startsWith(home+path.sep)?'~'+dir.slice(home.length):dir
  active.set(id,{dir,project:{id,name:path.basename(dir),path:shown,group}})
  return id
}
function projectInfo(id){
  const {project}=active.get(id)
  return project.group&&!active.has(project.group)?{...project,group:''}:project
}
function projectList(){
  return [...active.keys()].map(projectInfo).sort((a,b)=>
    Number(b.name===config.preferred)-Number(a.name===config.preferred)||a.path.localeCompare(b.path,'zh-CN'))
}
async function pool(items,work){
  const queue=Array.from(items)
  async function next(){while(queue.length)await work(queue.shift())}
  await Promise.all(Array.from({length:Math.min(4,queue.length)},next))
}
async function discover(){
  const before=new Map(active)
  const found=new Set()
  let remaining=1600
  async function walk(dir,depth){
    if(remaining--<=0)return
    const isRepo=fs.existsSync(path.join(dir,'.git'))
    if(isRepo)found.add(dir)
    if(depth>0)for(const child of await entries(dir))await walk(child,isRepo?0:depth-1)
  }
  if(!config.manualOnly){
    for(const name of config.roots)await walk(path.join(home,name),3)
    for(const root of await entries(home))if(fs.existsSync(path.join(root,'.git')))found.add(root)
  }
  for(const p of extras())found.add(p)
  const clean=new Set(),mapping=new Map(),linked=new Set()
  await pool(found,async p=>{
    const dir=await resolvePath(p).catch(()=>null)
    if(!dir)return
    clean.add(dir)
    if(fs.lstatSync(path.join(dir,'.git'),{throwIfNoEntry:false})?.isFile())linked.add(dir)
  })
  // Ask a common repository once, instead of spawning rev-parse for every
  // sibling worktree in the picker. Bound the remaining background work.
  const scanned=new Set()
  async function include(root){
    if(scanned.has(root)||!fs.existsSync(path.join(root,'.git','worktrees')))return
    scanned.add(root)
    const data=await git(root,['worktree','list','--porcelain','-z'],{timeout:3500}).catch(()=>'')
    for(const item of data.split('\0')){
      if(!item.startsWith('worktree '))continue
      const dir=await resolvePath(path.normalize(item.slice(9))).catch(()=>null)
      if(!dir)continue
      clean.add(dir)
      if(dir!==root)mapping.set(dir,root)
    }
  }
  await pool([...clean].filter(dir=>!linked.has(dir)),include)
  await pool(linked,async dir=>{
    if(mapping.has(dir))return
    const roots=await metadata(dir).catch(()=>null)
    if(!roots||path.basename(roots.common)!=='.git')return
    const root=path.dirname(roots.common)
    mapping.set(dir,root)
    if(!scanned.has(root)&&await resolvePath(root).catch(()=>null))await include(root)
  })
  // Keep projects activated while this scan was awaiting filesystem or Git I/O.
  for(const [id,item] of before)if(active.get(id)===item&&!item.agent)active.delete(id)
  for(const dir of clean)remember(dir,mapping.get(dir))
  scannedAt=Date.now()
  return projectList()
}
async function projects(){
  if(!scan&&Date.now()-scannedAt<1000)return projectList()
  if(!scan)scan=discover().finally(()=>{scan=null})
  return await scan
}
// Native-only. A title is never treated as a file path or a Git argument.
// A transient Codex match must not expand discovery for other sources.
function known(dir){
  const item=active.get(digest(dir))
  if((item&&!item.transient)||extras().includes(dir))return true
  return !config.manualOnly&&config.roots.some(root=>{
    const rel=path.relative(path.resolve(home,root),dir)
    return rel!=='..'&&!rel.startsWith('..'+path.sep)&&!path.isAbsolute(rel)
  })
}
async function agentRoots(){
  if(!active.size||!scannedAt||Date.now()-scannedAt>60000)await projects()
  return [...active.values()].filter(item=>!item.transient).map(item=>item.dir)
}
function containsDir(root,cwd){
  if(!cwd)return false
  const rel=path.relative(root,cwd)
  return !path.isAbsolute(rel)&&rel!=='..'&&!rel.startsWith('..'+path.sep)
}
// Manual-only hosts require two observations in an explicitly saved project.
async function savedProjectForWork(dir,used){
  if(!used[0]||!used[1]||containsDir(dir,used[0])||containsDir(dir,used[1]))return
  const {local}=require('./agent-sources')
  const saved=extras().filter(local).sort((a,b)=>b.length-a.length)
  const root=saved.find(p=>containsDir(p,used[0]))
  if(!root||root!==saved.find(p=>containsDir(p,used[1]))||containsDir(root,dir))return
  if(await resolvePath(root)!==root)return
  // A symlink or nested checkout is not evidence about the parent repo.
  for(const cwd of new Set(used.slice(0,2))){
    if(cwd===root)continue
    const rel=path.relative(root,cwd).split(path.sep)
    if(rel.length>24)return
    let current=root
    for(const part of rel){
      if(part==='.git')return
      current=path.join(current,part)
      // A checkout can remove a directory used by the previous command.
      const stat=await fsp.lstat(current).catch(e=>{if(e.code!=='ENOENT')throw e})
      if(!stat)break
      if(!stat.isDirectory()||fs.existsSync(path.join(current,'.git')))return
    }
  }
  return root
}
// Paths outside the saved projects can be used only if Git confirms
// membership of the original repository in both directions.
const families=new Map()
async function registeredWorktree(dir,common,used){
  if(!used.length||used[0]===dir)return
  const registry=path.join(common,'worktrees')
  const stat=await fsp.lstat(registry).catch(()=>null)
  if(!stat?.isDirectory())return
  const version=[stat.dev,stat.ino,stat.mtimeMs,stat.ctimeMs].join(':')
  let entry=families.get(dir)
  if(entry?.version!==version||Date.now()-entry.time>30000){
    // Share a cold lookup across rapid switches in the same project.
    const list=git(dir,['worktree','list','--porcelain','-z'],{timeout:1800,maxBuffer:1024*1024})
      .then(raw=>raw.split('\0').filter(row=>row.startsWith('worktree ')).map(row=>row.slice(9))
        .filter(require('./agent-sources').local).map(root=>path.resolve(root)).sort((a,b)=>b.length-a.length))
    if(families.size>=24)families.delete(families.keys().next().value)
    entry={version,time:Date.now(),list}
    families.set(dir,entry)
    list.catch(()=>{if(families.get(dir)===entry)families.delete(dir)})
  }
  const roots=await entry.list
  for(const cwd of new Set(used)){
    const match=roots.find(root=>containsDir(root,cwd))
    if(!match)continue
    if(match===dir)return
    // A directory may have moved, been replaced or ceased to be a worktree
    // since the list was cached. Check both sides of the registration.
    const real=await resolvePath(match)
    if(real!==match)return
    const peer=await metadata(real)
    if(peer.common!==common||path.dirname(peer.worktree)!==registry)return
    const back=await fsp.readFile(path.join(peer.worktree,'gitdir'),'utf8')
    const reverse=await fsp.realpath(path.resolve(peer.worktree,back.trimEnd()))
    if(reverse===path.join(real,'.git'))return real
    return
  }
}
// Only the local, uniquely matched Codex thread supplies executionFolders.
// Find its nearest checkout without adding directories to projects.json.
async function codexCheckout(cwd){
  const {local}=require('./agent-sources')
  if(!local(cwd))return
  let dir=await fsp.realpath(cwd)
  if(!local(dir)||dir.split(path.sep).includes('.git')||!(await fsp.stat(dir)).isDirectory())return
  for(let depth=0;depth<=24&&dir!==home&&dir!==path.dirname(dir);depth++,dir=path.dirname(dir)){
    const dot=path.join(dir,'.git')
    const entry=await fsp.lstat(dot).catch(e=>{if(e.code!=='ENOENT')throw e})
    if(!entry)continue
    // Stop at the first marker, including a broken or redirected one.
    if(!entry.isDirectory()&&!entry.isFile())return
    // WAL writes also arrive for unrelated chats. Reuse a recent ordinary
    // checkout validation, never a branch name or a worktree backlink.
    const prior=active.get(digest(dir))
    const stamp=entry.isDirectory()?[entry.dev,entry.ino,entry.ctimeMs].join(':'):''
    if(stamp&&prior?.validated===stamp&&Date.now()-prior.checkedAt<5000)
      return {project:projectInfo(prior.project.id),linked:false}
    const output=await git(dir,['rev-parse','--path-format=absolute','--show-toplevel',
      '--absolute-git-dir','--git-common-dir'],{timeout:1800,maxBuffer:16384})
    const paths=output.trimEnd().split(/\r?\n/)
    if(paths.length!==3||!paths.every(local))return
    const [top,worktree,common]=paths.map(p=>path.normalize(p))
    if(top!==dir||path.basename(common)!=='.git')return
    const root=path.dirname(common),linked=worktree!==common
    if(linked){
      if(!entry.isFile()||path.dirname(worktree)!==path.join(common,'worktrees'))return
      const back=await fsp.readFile(path.join(worktree,'gitdir'),'utf8')
      if(await fsp.realpath(path.resolve(worktree,back.trimEnd()))!==dot)return
    }else if(!entry.isDirectory()||common!==dot)return
    const transient=!known(dir)
    const id=remember(dir,root)
    Object.assign(active.get(id),{agent:true,transient,validated:stamp,checkedAt:Date.now()})
    return {project:projectInfo(id),linked,workspace:linked?path.basename(root):undefined}
  }
}
async function agentProject({repo,cwd,executionFolders}){
  if(!repo&&!config.manualOnly&&typeof executionFolders==='function'){
    const [latest]=executionFolders()
    const target=await codexCheckout(latest).catch(()=>null)
    if(target)return {...target,useHead:true}
    return await codexCheckout(cwd).catch(()=>null)
  }
  let dir
  if(repo){
    if(!active.has(repo))await projects()
    dir=await projectDir(repo)
  }else{
    ensure(require('./agent-sources').local(cwd))
    dir=path.resolve(cwd)
    ensure((await fsp.stat(dir)).isDirectory())
    for(let depth=0;depth<24&&!fs.existsSync(path.join(dir,'.git'));depth++){
      if(dir===home||dir===path.dirname(dir))return null
      dir=path.dirname(dir)
    }
    dir=await resolvePath(dir)
  }
  const {common,worktree}=await metadata(dir)
  const root=path.basename(common)==='.git'?path.dirname(common):''
  const linked=common!==worktree&&!!root
  if(!known(dir)){
    if(!linked||!known(root))return null
    // Do not trust an arbitrary .git file that points into a known checkout.
    const back=await fsp.readFile(path.join(worktree,'gitdir'),'utf8')
    ensure(await fsp.realpath(back.trimEnd())===path.join(dir,'.git'))
  }
  const id=remember(dir,root)
  active.get(id).agent=true
  if(!repo&&!linked&&root===dir&&typeof executionFolders==='function'){
    const used=executionFolders()
    const other=await savedProjectForWork(dir,used).catch(()=>null)
    if(other){
      const target=await agentProject({cwd:other}).catch(()=>null)
      if(target&&target.project.group!==id)return {...target,useHead:true}
    }
    const peer=await registeredWorktree(dir,common,used).catch(()=>null)
    if(peer){
      const selected=remember(peer,dir)
      active.get(selected).agent=true
      return {project:projectInfo(selected),linked:true,workspace:projectInfo(id).name}
    }
  }
  return {project:projectInfo(id),linked}
}
let choosing=false
async function pick(){
  if(config.picker){const picked=await config.picker();ensure(picked,"已取消选择。");return picked}
  ensure(process.platform==='darwin','请使用粘贴项目路径功能。')
  ensure(!choosing,'请先完成已经打开的文件夹选择。')
  choosing=true
  try{
    const {stdout}=await exec('/usr/bin/osascript',['-e','POSIX path of (choose folder with prompt "选择 Git 项目根目录")'],{timeout:120000})
    return stdout.trim()
  }catch{throw new UserError('已取消选择，或 macOS 无法显示选择框。也可以粘贴路径。')}
  finally{choosing=false}
}
async function projectDir(repo){
  const dir=active.get(repo)?.dir
  ensure(dir,'项目列表已更新，请重新打开看板。')
  ensure(await resolvePath(dir)===dir,'项目已移动，请重新选择。')
  return dir
}
async function act(q,signal){
  ensure(q && typeof q==='object')
  if(q.op==='runtime')return {apiVersion:2}
  if(q.op==='followStatus'&&config.followStatus)return config.followStatus()
  if(q.op==='projects')return {projects:await projects()}
  if(q.op==='add'||q.op==='focus'){
    const sequence=q.op==='focus'?++focusSequence:0
    const dir=await resolvePath(q.pick===true?await pick():q.path)
    const check=await git(dir,['rev-parse','--path-format=absolute','--show-toplevel','--git-common-dir']).catch(()=>'')
    const [top,common]=check.trimEnd().split(/\r?\n/)
    ensure(common&&path.normalize(top)===dir,'无法读取此 Git 仓库，请检查目录及访问权限。')
    const list=extras()
    if(!list.includes(dir)){
      fs.mkdirSync(config.folder,{recursive:true,mode:0o700})
      fs.writeFileSync(extra()+'.tmp',JSON.stringify([...list,dir],null,2)+'\n',{mode:0o600})
      fs.renameSync(extra()+'.tmp',extra())
    }
    // Never walk unrelated repositories on the critical path of selecting one.
    // Opening the project menu requests a fresh inventory, including worktrees.
    const id=remember(dir,path.basename(common)==='.git'?path.dirname(path.normalize(common)):'')
    if(sequence&&sequence===focusSequence&&config.focus)config.focus(id)
    return {projects:projectList(),id}
  }
  // A cold launch can restore an explicitly saved project without scanning
  // other repositories first. Never accept a path from a project-id request.
  if(q.op==='project'&&!active.has(q.repo)){
    const saved=extras().find(p=>typeof p==='string'&&digest(p)===q.repo)
    if(saved&&await resolvePath(saved)===saved){
      if(!active.has(q.repo))remember(saved)
      return {project:projectInfo(q.repo)}
    }
  }
  const dir=await projectDir(q.repo)
  if(q.op==='fetchSettings')return Object.hasOwn(q,'enabled')?backgroundFetch().set(dir,q.enabled):backgroundFetch().status(dir)
  if(q.op==='project')return {project:projectInfo(q.repo)}
  if(q.op==='path')return require('./git').byPath(dir,q)
  if(q.op==='history')return history(dir,q,signal)
  if(q.op==='prefix')return require('./git').prefix(dir,q,signal)
  if(q.op==='details')return details(dir,q)
  if(q.op==='file')return fileDiff(dir,q)
  throw new UserError('未知请求。')
}
let bridge
function enableBridge(folder,report){
  const key=randomBytes(32).toString('hex')
  const file=path.join(folder,'bridge.json')
  fs.mkdirSync(folder,{recursive:true,mode:0o700})
  fs.writeFileSync(file+'.new',JSON.stringify({port:server.address().port,key}),{mode:0o600})
  fs.renameSync(file+'.new',file)
  bridge={key,report}
  return ()=>{
    if(bridge?.key===key)bridge=null
    try{if(JSON.parse(fs.readFileSync(file,'utf8')).key===key)fs.unlinkSync(file)}catch{}
  }
}
function reportAgent(data){
  const {editors,local}=require('./agent-sources')
  ensure(local(data?.cwd))
  const {source,cwd,scope}=data
  if(data.editor===true){
    ensure(editors.has(source))
    return bridge.report({source,cwd,editor:true})
  }
  ensure(['cursor','codex','claude-code'].includes(source)&&typeof scope==='string'&&/^[a-f0-9]{24}$/.test(scope))
  return bridge.report({source,cwd,scope})
}
const assets=new Map([['/rail','index.html'],['/rail.css','rail.css'],['/rail.js','rail.js'],['/hover.js','hover.js'],['/follow.js','follow.js'],['/','index.html'],['/app.js','app.js'],['/graph.js','graph.js'],['/style.css','style.css'],['/grove.svg','grove.svg']])
const types={html:'text/html',css:'text/css',js:'text/javascript',svg:'image/svg+xml'}
const server=http.createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Cross-Origin-Resource-Policy','same-origin')
  const json=(code,obj)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(obj))}
  const deny=()=>json(403,{error:'仅限本机的 Git Grove 页面访问。'})
  try{
    if(req.headers.host!==address||req.headers.origin&&req.headers.origin!==origin)return deny()
    const pathname=req.url.split('?')[0]
    if(req.method==='GET'&&assets.has(pathname)){
      const name=assets.get(pathname)
      let content=await fsp.readFile(path.join(__dirname,'web',name),'utf8')
      if(name==='index.html')content=content.replaceAll('__SESSION__',config.simpleLocal?token:'')
      res.writeHead(200,{'Content-Type':types[name.split('.').at(-1)]+'; charset=utf-8'})
      return res.end(content)
    }
    if(req.method==='POST'&&req.url==='/agent'){
      // A separate one-way key cannot read the graph, run commands or be
      // used by a page. Accept only a local, non-browser metadata report.
      if(!bridge||req.headers.origin!==undefined||req.headers['sec-fetch-site']||
        req.headers['x-grove-bridge']!==bridge.key||req.headers['content-type']!=='application/json')return deny()
      let body=''
      req.setEncoding('utf8')
      for await(const chunk of req){body+=chunk;if(body.length>8192)return json(413,{error:'Request too large'})}
      if(!bridge||req.headers['x-grove-bridge']!==bridge.key)return deny()
      const event=reportAgent(JSON.parse(body))
      Promise.resolve(event).catch(()=>{})
      res.writeHead(204)
      return res.end()
    }
    if(req.method!=='POST'||req.url!=='/api')return json(404,{error:'地址无效。'})
    if(req.headers.origin!==origin || req.headers['x-grove']!==token || req.headers['content-type']!=='application/json')return deny()
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req){body+=chunk;if(body.length>24576)return json(413,{error:'请求过长。'})}
    const q=JSON.parse(body)
    if(q?.op==='watch'){
      const dir=await projectDir(q.repo)
      await backgroundFetch().subscribe(dir,res)
      return require('./watch').watch(dir,res,q.ref)
    }
    const controller=new AbortController()
    res.once('close',()=>{if(!res.writableEnded)controller.abort()})
    if(res.destroyed)return
    const result=await act(q,controller.signal)
    if(!res.destroyed)json(200,result)
  }catch(e){
    const msg=errorText(e)
    if(!res.destroyed&&!res.headersSent)json(400,{error:msg})
  }
})
server.headersTimeout=6000
server.on('close',()=>fetcher?.close())
server.requestTimeout=15000
function errorText(e){return e instanceof UserError?e.message:e.killed?'读取超时，请缩小分支范围后再试。':
      e.code==='ERR_CHILD_PROCESS_STDIO_MAXBUFFER'?'单次结果过大，请切换到较小的分支范围。':
      '无法读取本地 Git 数据，请检查仓库是否可用，或刷新重试。'}
function start(port=0){
  if(started)return started
  started=new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(port,host,()=>{
      address=host+':'+server.address().port
      origin='http://'+address
      resolve(origin+'/'+(config.simpleLocal?'':'#'+token))
    })
  })
  return started
}
if(require.main===module){
  start(17643).then(url=>console.log(url)).catch(()=>{console.error('Git Grove could not start. Port 17643 may already be in use.');process.exitCode=1})
}
module.exports={configure,act,errorText,start,server,token,agentRoots,agentProject,enableBridge}
