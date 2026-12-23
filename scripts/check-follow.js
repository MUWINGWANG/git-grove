'use strict'
// Exercise the actual rail and Git server with a disposable host transport.
// Force one hung request so a passing run cannot depend on a fast machine.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const {demo}=require('./fixture')
const {configure,start,server}=require('../server')
const {digest}=require('../git')
const f=demo('en')
fs.writeFileSync(path.join(f.root,'projects.json'),JSON.stringify([f.dir]))
configure({folder:f.root,manualOnly:true})
async function run(){
  const url=(await start()).replace('/#','/rail#')
  const browser=await chromium.launch({channel:'chrome',headless:true})
  try{
    const page=await browser.newPage({locale:'en-US',viewport:{width:38,height:600}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(10000)
    await page.addInitScript(()=>{
      window.hostMessages=[]
      window.groveRail={postMessage:o=>hostMessages.push(o),listen:fn=>{window.fromHost=fn}}
      const original=window.fetch
      window.fetch=(url,options)=>{
        const q=JSON.parse(options?.body||'{}')
        if(q.op==='history'&&window.stall){
          window.stall=false
          window.stalled=true
          return new Promise((_,reject)=>options.signal?.addEventListener('abort',()=>{
            window.stalled=false
            window.cancelled=true
            reject(new DOMException('Aborted','AbortError'))
          }))
        }
        if(q.op==='history'&&window.slow){
          window.slow=false
          return Promise.resolve(new Response(JSON.stringify({error:'读取超时，请缩小分支范围后再试。'}),{status:400}))
        }
        return original(url,options)
      }
    })
    await page.goto(url)
    await page.waitForSelector('#rows .row')
    const project=await page.evaluate(()=>ui.projects[0])
    const first=()=>page.locator('#rows .row').first().getAttribute('aria-label')
    const ctx=(chat,branch)=>({enabled:true,source:'codex',scope:digest(chat),project,branch:'refs/heads/'+branch,kind:'chat'})
    const send=m=>page.evaluate(context=>window.fromHost({context}),m)
    const ready=branch=>page.waitForFunction(ref=>ui.data?.left.ref===ref&&!ui.loading,'refs/heads/'+branch)
    const a=ctx('one','feature/streak'),b=ctx('two','main')
    await send(a)
    await ready('feature/streak')
    assert.equal(await page.evaluate(()=>ui.data.base.id),'')
    const previous=await first()
    await send(b)
    await ready('main')
    assert.notEqual(await first(),previous)
    assert.equal(await page.evaluate(()=>ui.data.commits[0].id),f.git('rev-parse','main'))
    await page.evaluate(()=>{window.stall=true})
    await send(a)
    await page.waitForFunction(()=>window.stalled)
    await page.waitForFunction(()=>ui.data?.partial===true&&ui.loading,null,{timeout:5000})
    assert.equal(await first(),previous)
    assert.equal(await page.locator('#rows .row').count(),await page.locator('#rows [data-node]').count())
    await send(b)
    await ready('main')
    assert.ok(await page.evaluate(()=>window.cancelled))
    const last=await first()
    await page.evaluate(()=>{window.slow=true;document.getElementById('refresh').click()})
    await page.waitForFunction(()=>ui.liveError)
    assert.equal(await first(),last)
    assert.ok(await page.locator('#notice').isHidden())
    assert.ok(await page.locator('#sprig[data-retrying]').count())
    await page.waitForFunction(()=>!ui.liveError&&!ui.loading)
    assert.equal(await first(),last)
    await page.evaluate(()=>{window.railDock('free');window.railExit()})
    await page.setViewportSize({width:209,height:600})
    await send(a)
    await ready('feature/streak')
    assert.equal(await page.evaluate(()=>document.documentElement.dataset.grove),'list')
    await page.click('#railMenu')
    await page.click('#bindContext')
    const bind=await page.evaluate(()=>hostMessages.find(x=>x.follow==='bind'))
    assert.deepEqual([bind.scope,bind.repo,bind.branch],[a.scope,project.id,a.branch])
    await send({enabled:true,scope:digest('unknown'),source:'codex',kind:'unknown',reason:'ambiguous'})
    assert.equal(await page.locator('#rows .row').count(),0)
    assert.equal(await page.locator('#branchBar').innerText(),'')
    await send(b)
    await ready('main')
    await send({enabled:true,scope:digest('window'),source:'codex',kind:'window',reason:'permission'})
    await page.waitForSelector('#manualContext',{timeout:2500})
    await page.waitForFunction(()=>ui.data&&!ui.loading)
    assert.equal(await page.evaluate(()=>ui.data.left.ref),'refs/heads/feature/streak')
    assert.equal(await page.locator('#manualContext').innerText(),'Manual')
    assert.equal(await page.evaluate(()=>hostMessages.some(x=>x.follow==='access')),false)
    await page.click('#manualContext')
    await page.click('#titleAccess')
    assert.equal(await page.evaluate(()=>hostMessages.some(x=>x.follow==='access')),true)
    await send(b)
    await ready('main')
    assert.ok(await page.locator('#manualContext').isHidden())
    for(let i=0;i<20;i++)await send(i%2?b:a)
    await ready('main')
    assert.equal(await first(),last)
    assert.equal(await page.locator('#rows .row').count(),await page.locator('#rows [data-node]').count())
    await send(a)
    await ready('feature/streak')
    await page.setViewportSize({width:591,height:600})
    await page.evaluate(()=>window.railPreviewSide('right',382))
    f.save('fresh.txt','First line\n')
    const newId=f.commit('A verified update','Sam','Keep the card open.')
    await page.waitForFunction(id=>ui.data?.left.id===id&&ui.data.provisional,newId)
    await page.locator('#rows .row').first().hover()
    await page.locator('#commitPreview button').waitFor()
    await page.evaluate(()=>{window.stationaryRow=document.querySelector('#rows .row')})
    await page.waitForFunction(()=>!ui.data.provisional&&!ui.loading)
    assert.equal(await page.evaluate(()=>window.stationaryRow.isConnected),true,'verification replaced the hovered row')
    assert.ok(await page.locator('#commitPreview').isVisible())
    assert.ok((await page.locator('#commitPreview').innerText()).includes('A verified update'))
    assert.deepEqual(errors,[])
    console.log('PASS · same project, different chats, rapid switching, cancellation, quiet retry, binding, float and stationary hover through verification')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.close();server.closeAllConnections();f.clean()})
