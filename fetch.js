'use strict'
// Explicitly opted-in network access. Viewing history never enables this.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const exec=require('node:util').promisify(require('node:child_process').execFile)
const {git,metadata,digest,ensure}=require('./git')
let detectedGit='',detectedAt=0
async function findFetchGit(candidates,probe){
 const cached=!candidates
 if(cached&&Date.now()-detectedAt<20000&&(!detectedGit||fs.existsSync(detectedGit)))return detectedGit
 if(!candidates){
  const windows=process.platform==='win32',binary=windows?'git.exe':'git'
  candidates=windows?[path.join(process.env.ProgramFiles||'C:\\Program Files','Git','cmd',binary),
    path.join(process.env.LOCALAPPDATA||os.homedir(),'Programs','Git','cmd',binary)]:['/opt/homebrew/bin/git','/usr/local/bin/git']
  if(process.platform==='darwin'){
   // Resolve Apple's real executable without invoking the install-tools shim.
   const developer=await exec('/usr/bin/xcode-select',['-p'],{timeout:2000}).then(r=>r.stdout.trim()).catch(()=>'')
   if(developer)candidates.push(path.join(developer,'usr/bin/git'))
  }
  candidates.push(...(process.env.PATH||'').split(path.delimiter).filter(p=>path.isAbsolute(p)).map(p=>path.join(p,binary)))
  if(process.platform==='darwin')candidates=candidates.filter(p=>p!=='/usr/bin/git')
 }
 const env={HOME:os.homedir(),PATH:process.env.PATH,SystemRoot:process.env.SystemRoot,WINDIR:process.env.WINDIR}
 probe=probe|| (async executable=>(await exec(executable,['--exec-path'],{env,timeout:2000,windowsHide:true})).stdout.trim())
 let found=''
 for(const executable of new Set(candidates)){
  if(!fs.existsSync(executable))continue
  try{
   const helpers=await probe(executable)
   if(path.isAbsolute(helpers)&&fs.existsSync(path.join(helpers,process.platform==='win32'?'git-remote-https.exe':'git-remote-https'))){found=executable;break}
  }catch{}
 }
 if(cached){detectedGit=found;detectedAt=Date.now()}
 return found
}
async function target(dir){
 const url=await git(dir,['remote','get-url','origin']).then(s=>s.trim()).catch(()=>'')
 const refs=await git(dir,['for-each-ref','--format=%(refname)','refs/remotes/origin/main','refs/remotes/origin/master'])
 return {url,branch:refs.includes('refs/remotes/origin/main')?'main':refs.includes('refs/remotes/origin/master')?'master':'main'}
}
async function fetchMain(dir,{url,branch,executable},signal){
 ensure(url&&!url.startsWith('-')&&!/[\r\n\0]/.test(url)&&['main','master'].includes(branch))
 executable=executable||await findFetchGit()
 ensure(executable,'后台 fetch 需要安装支持网络的 Git；本地历史仍可查看。')
 const destination='refs/remotes/origin/'+branch
 const symbolic=await git(dir,['symbolic-ref','-q',destination]).catch(e=>{if(e.code!==1)throw e;return ''})
 ensure(!symbolic,'远端主线引用异常，已停止后台获取。')
 const env={HOME:os.homedir(),PATH:process.env.PATH,LC_ALL:'en_US.UTF-8',
  GIT_TERMINAL_PROMPT:'0',GCM_INTERACTIVE:'Never',GIT_ASKPASS:'',SSH_ASKPASS:'',SSH_ASKPASS_REQUIRE:'never',
  GIT_ALLOW_PROTOCOL:'file:https:http:ssh:git',
  GIT_SSH_COMMAND:'ssh -oBatchMode=yes -oStrictHostKeyChecking=yes -oConnectTimeout=15'}
 for(const name of ['SystemRoot','WINDIR','TEMP','TMP','USERPROFILE','LOCALAPPDATA','PATHEXT','SSH_AUTH_SOCK',
   'HTTPS_PROXY','HTTP_PROXY','ALL_PROXY','NO_PROXY','https_proxy','http_proxy','all_proxy','no_proxy']){
  if(process.env[name])env[name]=process.env[name]
 }
 // A fixed destination and empty refmap ignore remote.*.fetch mappings.
 // Do not touch FETCH_HEAD, tags, submodules, the index or local branches.
 await exec(executable,['--no-pager','-c','core.hooksPath='+__filename,'-c','core.fsmonitor=false',
  '-c','maintenance.auto=false','-c','gc.auto=0','-c','fetch.writeCommitGraph=false',
  'fetch','--quiet','--no-tags','--no-prune','--no-recurse-submodules','--no-write-fetch-head',
  '--no-auto-maintenance','--refmap=',url,'+refs/heads/'+branch+':'+destination],
  {cwd:dir,env,signal,timeout:30000,maxBuffer:1024*1024,windowsHide:true})
}
function createFetcher({folder,interval=120000,fetchGit=fetchMain,findGit=findFetchGit}){
 const file=path.join(folder,'fetch-settings.json'),entries=new Map()
 let saved={},closed=false
 try{const data=JSON.parse(fs.readFileSync(file,'utf8'));if(data&&typeof data==='object'&&!Array.isArray(data))saved=data}catch{}
 function persist(){
  fs.mkdirSync(folder,{recursive:true,mode:0o700})
  fs.writeFileSync(file+'.tmp',JSON.stringify(saved)+'\n',{mode:0o600})
  fs.renameSync(file+'.tmp',file)
 }
 async function entry(dir){
  const common=await fs.promises.realpath((await metadata(dir)).common),id=digest(common)
  let e=entries.get(id)
  if(!e){e={id,dir,views:0,enabled:false,state:'off',lastFetched:null,failures:0};entries.set(id,e)}
  e.dir=dir
  const remote=await target(dir),setting=saved[id]
  remote.executable=remote.url?await findGit():''
  e.remote=remote;e.available=!!(remote.url&&remote.executable)
  e.enabled=!!(setting?.enabled&&setting.remote===digest(remote.url)&&e.available)
  if(setting?.enabled&&setting.remote!==digest(remote.url)){e.state='remote-changed';stop(e)}
  else if(remote.url&&!remote.executable){e.state='no-git';stop(e)}
  else if(!e.enabled){e.state=remote.url?'off':'no-remote';stop(e)}
  else if(['off','no-remote','remote-changed','no-git'].includes(e.state))e.state='idle'
  return e
 }
 function value(e){return {enabled:e.enabled,available:e.available,state:e.state,lastFetched:e.lastFetched,intervalMs:interval}}
 function stop(e){clearTimeout(e.timer);e.timer=null;e.controller?.abort()}
 function schedule(e,delay){
  if(closed||!e.enabled||!e.views||e.job||e.timer)return
  e.timer=setTimeout(()=>{e.timer=null;run(e)},delay);e.timer.unref?.()
 }
 function run(e){
  if(closed||!e.enabled||!e.views||e.job)return
  const controller=e.controller=new AbortController()
  e.job=(async()=>{
   try{
    await entry(e.dir)
    if(!e.enabled||!e.views||closed||controller.signal.aborted)return
    e.state='fetching';e.lastAttempt=Date.now()
    await fetchGit(e.dir,e.remote,controller.signal)
    if(!controller.signal.aborted){e.lastFetched=Date.now();e.failures=0;e.state='idle'}
   }catch{
    if(!controller.signal.aborted){e.state='error';e.failures++}
   }finally{
    e.controller=null;e.job=null
    if(e.state==='fetching')e.state=e.enabled?'idle':'off'
    schedule(e,Math.min(interval*2**e.failures,900000))
   }
  })()
 }
 return {
  async status(dir){return value(await entry(dir))},
  async set(dir,enabled){
   ensure(typeof enabled==='boolean')
   const e=await entry(dir)
   ensure(!enabled||e.available,e.state==='no-git'?'后台 fetch 需要安装支持网络的 Git；本地历史仍可查看。':'这个仓库没有 origin 远端。')
   // Bind consent to the exact remote URL as well as the shared repository.
   // This avoids silently fetching from a newly configured remote.
   saved[e.id]={enabled,remote:digest(e.remote.url)};persist()
   e.enabled=enabled;e.state=enabled?(e.job?'fetching':'idle'):'off'
   if(enabled)schedule(e,0);else stop(e)
   return value(e)
  },
  async subscribe(dir,res){
   const e=await entry(dir)
   if(res.destroyed||closed)return
   e.views++;res.once('close',()=>{e.views--;if(!e.views)stop(e)})
   const delay=e.lastAttempt?Math.max(0,e.lastAttempt+Math.min(interval*2**e.failures,900000)-Date.now()):0
   schedule(e,delay)
  },
  close(){closed=true;for(const e of entries.values())stop(e)}
 }
}
module.exports={createFetcher,fetchMain,findFetchGit}
