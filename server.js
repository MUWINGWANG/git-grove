'use strict'
const http=require('node:http'),fs=require('node:fs'),path=require('node:path')
const fsp=fs.promises
const {randomBytes}=require('node:crypto')
const {promisify}=require('node:util')
const exec=promisify(require('node:child_process').execFile)
const home=require('node:os').homedir()
const config={folder:path.join(home,'.git-grove'),roots:['Projects','Code','Dev','Developer','Source','Work','Repos','workspace','GitHub','source/repos','go/src'],manualOnly:false,preferred:'',picker:null}
function configure(options){Object.assign(config,options)}
function extra(){return path.join(config.folder,'projects.json')}
const {git,ensure,UserError,resolvePath,digest,history,details,fileDiff}=require('./git')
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
let scan=null,focusSequence=0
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
  const clean=new Set(),mapping=new Map()
  for(const p of found){
    const dir=await resolvePath(p).catch(()=>null)
    if(!dir||clean.has(dir))continue
    clean.add(dir)
    const dot=path.join(dir,'.git')
    if(fs.lstatSync(dot,{throwIfNoEntry:false})?.isFile()){
      const gd=await git(dir,['rev-parse','--path-format=absolute','--git-common-dir']).catch(()=>'')
      if(gd && path.basename(gd.trim())==='.git')mapping.set(dir,path.normalize(path.dirname(gd.trim())))
    }
  }
  // Include registered worktrees outside the standard development directories as well.
  for(const root of new Set([...clean,...mapping.values()])){
    if(mapping.has(root)||!await resolvePath(root).catch(()=>null))continue
    if(!fs.existsSync(path.join(root,'.git','worktrees')))continue
    const data=await git(root,['worktree','list','--porcelain','-z']).catch(()=>'')
    for(const item of data.split('\0')){
      if(!item.startsWith('worktree '))continue
      const dir=await resolvePath(path.normalize(item.slice(9))).catch(()=>null)
      if(!dir)continue
      clean.add(dir)
      if(dir!==root)mapping.set(dir,root)
    }
  }
  // Keep projects activated while this scan was awaiting filesystem or Git I/O.
  for(const [id,item] of before)if(active.get(id)===item)active.delete(id)
  for(const dir of clean)remember(dir,mapping.get(dir))
  return projectList()
}
async function projects(){
  if(!scan)scan=discover().finally(()=>{scan=null})
  return await scan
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
async function act(q){
  ensure(q && typeof q==='object')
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
  if(q.op==='project')return {project:projectInfo(q.repo)}
  if(q.op==='path')return require('./git').byPath(dir,q)
  if(q.op==='history')return history(dir,q)
  if(q.op==='details')return details(dir,q)
  if(q.op==='file')return fileDiff(dir,q)
  throw new UserError('未知请求。')
}
const assets=new Map([['/rail','index.html'],['/rail.css','rail.css'],['/rail.js','rail.js'],['/hover.js','hover.js'],['/','index.html'],['/app.js','app.js'],['/graph.js','graph.js'],['/style.css','style.css'],['/grove.svg','grove.svg']])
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
    if(req.method!=='POST'||req.url!=='/api')return json(404,{error:'地址无效。'})
    if(req.headers.origin!==origin || req.headers['x-grove']!==token || req.headers['content-type']!=='application/json')return deny()
    let body=''
    req.setEncoding('utf8')
    for await(const chunk of req){body+=chunk;if(body.length>24576)return json(413,{error:'请求过长。'})}
    const q=JSON.parse(body)
    if(q?.op==='watch')return require('./watch').watch(await projectDir(q.repo),res)
    const result=await act(q)
    json(200,result)
  }catch(e){
    const msg=errorText(e)
    if(!res.headersSent)json(400,{error:msg})
  }
})
server.headersTimeout=6000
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
module.exports={configure,act,errorText,start,server,token}
