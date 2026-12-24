'use strict'
// Only accelerate a previously verified single-branch page. Any uncertainty
// (a packed ref, merge, checkout, unusual encoding, shallow clone, symlink or
// a concurrent write) drops through to the ordinary Git implementation.
const fs=require('node:fs'),path=require('node:path')
const {promisify}=require('node:util')
const inflate=promisify(require('node:zlib').inflate)
const {createHash}=require('node:crypto')
const store=new Map()
const oid=/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/
const key=(dir,q)=>JSON.stringify([dir,q.left||'HEAD',q.trackMain===true])
const now=()=>Date.now()
// The selected tip is read separately so its new loose child can still
// take the direct path. Other pointers can move while that tip is idle.
const markerKey=(markers,ref)=>markers.filter(([name])=>name!==ref).map(([,value])=>value).join('|')
function confirm(dir,q,{markers},version){
  const saved=store.get(key(dir,q))
  if(markers&&saved?.page.version===version)saved.markers=markerKey(markers,saved.page.left.ref)
}
function remember(dir,q,{limits,markers},page){
  if(!markers||!q.focused||q.all||q.offset||!page.commits?.length||!page.left.id||
     page.commits[0].id!==page.left.id||page.base.id&&page.common!==page.base.id||limits!=='|'||page.branches.length+page.tags.length>2048||
     JSON.stringify(page).length>384*1024)return
  if(store.size>=12)store.delete(store.keys().next().value)
  store.set(key(dir,q),{page,time:now(),markers:markerKey(markers,page.left.ref)})
}
async function read(root,relative,max){
  const base=await fs.promises.realpath(root)
  const file=path.resolve(base,relative)
  if(!file.startsWith(base+path.sep)||await fs.promises.realpath(file)!==file)throw Error()
  const c=fs.constants
  const fd=await fs.promises.open(file,c.O_RDONLY|(c.O_NOFOLLOW||0)|(c.O_NONBLOCK||0))
  try{
    const stat=await fd.stat()
    if(!stat.isFile()||stat.size>max||!stat.size)throw Error()
    const data=Buffer.alloc(stat.size+1)
    const {bytesRead}=await fd.read(data,0,data.length,0)
    if(bytesRead!==stat.size)throw Error()
    return data.subarray(0,stat.size)
  }finally{await fd.close()}
}
async function tip(common,ref){
  if(!/^refs\/(heads|remotes)\//.test(ref)||/[\\:\0]|(?:^|\/)\.{1,2}(?:\/|$)/.test(ref))return
  const value=(await read(common,ref,96)).toString('ascii').trim()
  return oid.test(value)?value:undefined
}
async function looseChild(common,id,previous){
  const compressed=await read(common,'objects/'+id.slice(0,2)+'/'+id.slice(2),65536)
  const raw=await inflate(compressed,{maxOutputLength:131072})
  if(createHash(id.length===40?'sha1':'sha256').update(raw).digest('hex')!==id)return
  const zero=raw.indexOf(0)
  if(zero<0||raw.subarray(0,zero).toString()!=='commit '+(raw.length-zero-1))return
  const text=new TextDecoder('utf-8',{fatal:true}).decode(raw.subarray(zero+1))
  const sep=text.indexOf('\n\n')
  if(sep<0||text.includes('\0'))return
  const headers=text.slice(0,sep).split('\n')
  if(headers.some(h=>h.startsWith('encoding '))||headers.filter(h=>h.startsWith('parent ')).length!==1||
    headers[1]!=='parent '+previous)return
  const author=headers[2]?.match(/^author (.+) <[^>]*> (\d+) [+-]\d{4}$/)
  // Leave multiline subjects and Git's encoding conversions to Git itself.
  const message=text.slice(sep+2)
  const [subject,next]=message.split('\n',2)
  if(!author||!Number.isSafeInteger(+author[2])||!subject||next||subject!==subject.trim())return
  return {id,parents:[previous],a:author[1],t:+author[2],s:subject}
}
async function fastPage(dir,q,{common,worktree},state){
  const {limits,markers}=state
  if(limits!=='|'||q.offset||q.all||q.base||!q.focused)return
  const saved=store.get(key(dir,q))
  if(!saved||now()-saved.time>300000)return
  const old=saved.page,ref=old.left.ref
  if(!markers||markerKey(markers,ref)!==saved.markers)return
  if(old.head.ref==='HEAD'||(q.known&&q.known!==old.version))return
  const [head,id,checkout]=await Promise.all([
    read(worktree,'HEAD',2048),tip(common,ref),ref===old.head.ref?null:tip(common,old.head.ref)
  ])
  if(!id||head.toString().trim()!=='ref: '+old.head.ref||ref!==old.head.ref&&checkout!==old.head.id)return
  if(id===old.left.id)return q.known?{version:old.version,unchanged:true,provisional:true}:{...old,provisional:true}
  const child=await looseChild(common,id,old.left.id)
  if(!child)return
  const update=r=>r.ref===ref?{...r,id}:r
  const next={...old,head:update(old.head),left:update(old.left),branches:old.branches.map(update),
    version:createHash('sha256').update(old.version+id).digest('hex').slice(0,24),
    ahead:old.base.id?old.ahead+1:old.ahead,
    commits:[child,...old.commits.slice(0,127)],more:old.more||old.commits.length>=128}
  remember(dir,q,state,next)
  return q.known&&q.incremental?{...next,commits:[child],prepend:old.left.id,provisional:true}:{...next,provisional:true}
}
function available(dir,q){return store.has(key(dir,q))}
module.exports={fastPage,remember,available,confirm}
