'use strict'
// CLI bridge. No shell or remote Git operations.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const home=os.homedir()
const {spawn}=require('node:child_process')
const wait=ms=>new Promise(done=>setTimeout(done,ms))
async function verifyCompanion(info,origin='http://127.0.0.1:17643'){
  const r=await fetch(origin+'/api',{method:'POST',redirect:'error',
    headers:{'Content-Type':'application/json',Origin:origin,'X-Grove':info.token},
    body:JSON.stringify({op:'runtime'}),signal:AbortSignal.timeout(1500)})
  const value=await r.json().catch(()=>null)
  if(!r.ok||value?.apiVersion!==2){
    const error=new Error('The running Git Grove needs an update. Quit the old companion, then open this plugin again. Your working tree has not been changed.')
    error.code='GROVE_UPDATE_REQUIRED';throw error
  }
}
async function connect(){
  const files=[...(process.platform==='darwin'?[path.join(home,'Library','Application Support','Git Grove')]:[]),path.join(home,'.git-grove')].map(p=>path.join(p,'connection.json'))
  async function find(){
    for(const file of files){
      try{
        const info=JSON.parse(fs.readFileSync(file,'utf8'))
        if(info.port!==17643||!/^[0-9a-f]{64}$/.test(info.token))continue
        const r=await fetch('http://127.0.0.1:17643/rail',{redirect:'error',signal:AbortSignal.timeout(800)})
        if(r.ok&&(await r.text()).includes('<title>Git Grove')){await verifyCompanion(info);return info}
      }catch(e){if(e.code==='GROVE_UPDATE_REQUIRED')throw e}
    }
  }
  let info=await find()
  if(info)return info
  const host=path.join(__dirname,'rail-host.js')
  if(!fs.existsSync(host))throw Error('Start Git Grove first.')
  const child=spawn(process.execPath,[host],{cwd:path.dirname(host),stdio:'ignore',detached:true,windowsHide:true})
  child.unref()
  for(let n=0;n<20;n++){
    await wait(200)
    info=await find()
    if(info)return info
    if(child.exitCode!=null)break
  }
  throw Error('Git Grove is unavailable. Check port 17643.')
}
async function open(){
  let root=fs.realpathSync(process.argv[2]||process.cwd())
  while(!fs.existsSync(path.join(root,'.git'))){
    const next=path.dirname(root)
    if(root===next)throw Error('Choose a local Git working tree.')
    root=next
  }
  const {token,attached}=await connect()
  const origin='http://127.0.0.1:17643'
  const r=await fetch(origin+'/api',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json',Origin:origin,'X-Grove':token},
    body:JSON.stringify({op:'focus',path:root}),signal:AbortSignal.timeout(15000)})
  const result=await r.json()
  if(!r.ok||!/^[0-9a-f]{24}$/.test(result.id))throw Error('Could not open this project. Check Git Grove and the repository path.')
  console.log(attached?'Project selected. Look for Git Grove beside your agent.':origin+'/rail?repo='+result.id+'#'+token)
}
module.exports={verifyCompanion}
if(require.main===module)open().catch(e=>{console.error(e.message);process.exitCode=1})
