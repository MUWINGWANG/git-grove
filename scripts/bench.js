'use strict'
// End-to-end regression against a temporary repository and the real /rail UI.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {chromium} = require('playwright-core')
const {DatabaseSync}=require('node:sqlite')
const {createLookup}=require('../agent-sources')
const {createFollower}=require('../follow')
const {configure,start,server,agentProject}=require('../server')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'grove-live-'))
const dir = path.join(root,'Example')
fs.mkdirSync(dir)
const env = {HOME:root,PATH:process.env.PATH,USERPROFILE:root,
  GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:process.platform==='win32'?'NUL':'/dev/null',
  GIT_AUTHOR_NAME:'Demo',GIT_AUTHOR_EMAIL:'dev@example.invalid',
  GIT_COMMITTER_NAME:'Demo',GIT_COMMITTER_EMAIL:'dev@example.invalid'}
if(process.platform==='win32'){
  for(const name of ['SystemRoot','WINDIR','TEMP','TMP','PATHEXT'])env[name]=process.env[name]
}
const git = (...args) => execFileSync('git', args, {cwd:dir,env,encoding:'utf8'}).trim()
function commit(label) {
  const trailer = 'Co-authored-by: Codex <codex@openai.com>'
  git('commit','--allow-empty','-qm',label,'-m',trailer)
  const saved = Date.now()
  const verify=()=>assert.equal(git('log','-1','--format=%B'),label+'\n\n'+trailer)
  return {saved,verify}
}
async function verify() {
  git('init','-q','-b','main','--template=')
  {
    const count=5000,credit='Co-authored-by: Codex <codex@openai.com>'
    let input=''
    for(let i=0;i<count;i++){
      const body='Change '+i+'\n\n'+credit+'\n'
      input+='commit refs/heads/main\ncommitter Demo <test@example.invalid> '+(1700000000+i)+' +0000\ndata '+body.length+'\n'+body+'\n'
    }
    execFileSync('git',['fast-import','--quiet'],{cwd:dir,env,input})
    const messages=git('log','--format=%B','-z').split('\0').filter(Boolean)
    assert.equal(messages.length,count)
    messages.forEach((msg,i)=>assert.equal(msg.trim(),'Change '+(count-i-1)+'\n\n'+credit))
  }
  git('branch','topic/notes','HEAD~30')
  git('switch','-q','-c','topic/search')
  execFileSync('git',['update-ref','--stdin'],{cwd:dir,env,input:Array.from({length:334},(_,i)=>'create refs/remotes/origin/sample-'+i+' HEAD~'+i+'\n').join('')})
  commit('First revision').verify()
  fs.writeFileSync(path.join(root,'projects.json'),JSON.stringify([dir]))
  configure({folder:root,manualOnly:true})
  const metadata=path.join(root,'.codex')
  fs.mkdirSync(metadata)
  const db=new DatabaseSync(path.join(metadata,'state_5.sqlite'))
  db.exec('CREATE TABLE threads(id TEXT, name TEXT, cwd TEXT, git_branch TEXT, archived INTEGER)')
  const add=db.prepare('INSERT INTO threads VALUES(?,?,?,?,0)')
  for(const label of ['search','notes'])add.run(label,label,dir,'topic/'+label)
  db.close()
  let context
  const follower=createFollower({folder:root,project:agentProject,watch:false,
    emit:value=>{context=value},lookup:createLookup({home:root})})
  const url=(await start()).replace('/#','/rail#')
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const page=await browser.newPage({locale:'en-US',viewport:{width:591,height:650}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(20000)
    await page.addInitScript(()=>{
      window.groveRail={postMessage(){},listen:fn=>{window.fromHost=fn}}
    })
    await page.goto(url)
    await page.waitForSelector('#rows .row')
    await page.evaluate(()=>{
      window.railDock('free')
      window.railPreviewSide('right',382)
      const original=window.fetch
      window.stats={}
      window.fetch=async(url,args)=>{
        if(url!=='/api'||JSON.parse(args.body).op!=='history')return original(url,args)
        const s=window.stats
        s.sent=Date.now()
        const response=await original(url,args)
        const parse=response.json.bind(response)
        response.json=async()=>{const v=await parse();s.received=Date.now();s.fast=!!v.provisional;return v}
        return response
      }
      window.startCheck=(branch,label,context)=>{
        const r=window.stats={t:Date.now()}
        const observer=new MutationObserver(()=>{
          if(r.dom||ui.data?.left.ref!==branch||!document.querySelector('.row'))return
          if(label&&!document.querySelector('.head')?.getAttribute('aria-label')?.includes(label))return
          if(!r.received)return
          observer.disconnect()
          r.dom=Date.now()
          requestAnimationFrame(()=>requestAnimationFrame(()=>r.paint=Date.now()))
        })
        observer.observe(document.getElementById('rows'),{childList:true})
        if(!label)window.fromHost({context})
      }
    })
    const a='refs/heads/topic/search',b='refs/heads/topic/notes'
    const count=process.argv.includes('--short')?10:30
    const quantile=(list,q)=>list.slice().sort((a,b)=>a-b)[Math.ceil(q*list.length)-1]
    function percentiles(list){
      return {n:list.length,median:quantile(list,.5),p95:quantile(list,.95),max:Math.max(...list)}
    }
    function metrics(rows){
      const times=rows.map(o=>o.paint-o.t)
      return {...percentiles(times),fast:rows.filter(o=>o.fast).length,
        wait:quantile(rows.map(o=>o.sent-o.t),.5),api:quantile(rows.map(o=>o.received-o.sent),.5),dom:quantile(rows.map(o=>o.dom-o.t),.5)}
    }
    async function finished(){
      await page.waitForFunction(()=>window.stats.paint>0)
      return page.evaluate(()=>window.stats)
    }
    const cold=[],switches=[],commits=[]
    for(let i=0;i<count*2+2;i++){
      // Start at receipt of the host title. Do not count any particular
      // window manager's polling cadence or a network round trip to a model.
      const start=Date.now()
      const title=i%2?'search':'notes'
      await follower.focus({app:'codex',window:'example',pid:123,title})
      const lookupMs=Date.now()-start
      assert.equal(context.branch,i%2?a:b)
      await page.evaluate(c=>startCheck(c.branch,null,c),context)
      const row={...await finished(),lookupMs,start}
      if(i<2)cold.push(row)
      else switches.push(row)
    }
    console.log('Times in ms. 5,000 seed commits, 334 remote refs, one local checkout.')
    console.log('Cold UI',metrics(cold),'warm UI',metrics(switches))
    console.log('Title to frame (including metadata and test transport)',
      metrics(switches.map(r=>({...r,t:r.start}))))
    console.log('Metadata lookup only (ms)',percentiles(switches.map(r=>r.lookupMs)))
    for(let i=1;i<=count;i++){
      const label='Measured item '+i
      await page.evaluate(([r,l])=>startCheck(r,l),[a,label])
      // Verifying the fixture must not block the Node event loop while it
      // also serves Git Grove's filesystem watcher.
      const {saved,verify}=commit(label)
      const row=await finished()
      verify()
      commits.push({...row,t:saved})
    }
    console.log('Commit',metrics(commits),'errors',errors.length)
    const rows=page.locator('#rows .row')
    await page.evaluate(()=>{
      document.addEventListener('pointerover',e=>{
        const row=e.target.closest('[data-entry]')
        if(!row||row.contains(e.relatedTarget))return
        window.tip={start:performance.now()}
      },{capture:true})
      const el=document.getElementById('commitPreview')
      new MutationObserver(()=>{
        const tm=window.tip
        if(!tm||el.hidden||!el.innerText)return
        if(!tm.first)tm.first=performance.now()
        if(!tm.full&&el.querySelector('button'))tm.full=performance.now()
      }).observe(el,{subtree:true,childList:true,attributes:true})
    })
    for(let j=0;j<2;j++){
      const times=[]
      for(let i=0;i<10;i++){
        const r=rows.nth(i),box=await r.boundingBox()
        await page.evaluate(()=>window.tip=null)
        await page.mouse.move(box.x+14,box.y+box.height/2)
        await page.waitForFunction(()=>window.tip?.full>0)
        const {first,full,start}=await page.evaluate(()=>window.tip)
        times.push([Math.round(first-start),Math.round(full-start)])
      }
      console.log(j?'Repeat hover':'First hover','subject',percentiles(times.map(r=>r[0])),
        'full preview',percentiles(times.map(r=>r[1])))
    }
    assert.equal(git('branch','--show-current'),'topic/search')
    assert.deepEqual(errors,[])
  }finally{follower.close();await browser.close()}
}
verify().catch(e=>{console.error(e.name,e.message?.split('\n')[0].slice(0,160));process.exitCode=1})
.finally(()=>{server.close();server.closeAllConnections();fs.rmSync(root,{recursive:true,force:true})})
