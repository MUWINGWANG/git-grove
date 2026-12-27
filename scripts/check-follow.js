'use strict'
// Exercise the actual rail and Git server with a disposable host transport.
// Force one hung request so a passing run cannot depend on a fast machine.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const {demo}=require('./fixture')
const {configure,start,server,agentProject}=require('../server')
const {digest}=require('../git')
const f=demo('en')
// The focused graph also walks origin/main. Keep its divergent tip
// below the viewport so we can exercise both offscreen jump buttons.
for(let i=0;i<26;i++){
  f.save('viewport.txt',i+'\n')
  f.commit('List position '+i)
}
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
        if(q.op==='history'&&window.block){
          const block=window.block
          block.reads++
          if(block.reads<=2)return new Promise((resolve,reject)=>{
            block.resume=()=>resolve(original(url,options))
            options.signal.addEventListener('abort',()=>{
              block.interrupts++
              reject(new DOMException('Aborted','AbortError'))
            },{once:true})
          })
        }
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
    const resizeList=async width=>{
      await page.setViewportSize({width,height:600})
      // The timeline redraws from ResizeObserver after the viewport event.
      await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))))
    }
    const a=ctx('one','feature/streak'),b=ctx('two','main')
    await send(a)
    await ready('feature/streak')
    assert.equal(await page.evaluate(()=>ui.data.base.id),f.git('rev-parse','origin/main'))
    const previous=await first()
    // The local main is outside the graph and the remote is below the fold.
    await page.evaluate(()=>window.railDock('free'))
    await page.setViewportSize({width:209,height:600})
    await page.evaluate(()=>window.railPreviewSide('right',0))
    const localMain=f.git('rev-parse','main'),remoteMain=f.git('rev-parse','origin/main')
    const jumps=()=>page.locator('#mainRefs button').evaluateAll(list=>list.map(b=>b.dataset.tip))
    assert.deepEqual(await jumps(),[localMain,remoteMain])
    const previewTip=async (locator,id)=>{
      await locator.hover()
      await page.waitForFunction(short=>document.querySelector('#commitPreview button [role=status]')?.innerText===short,id.slice(0,7),{timeout:2500})
      assert.equal(await page.evaluate(()=>ui.data.left.ref),a.branch)
      assert.equal(await page.locator('#git-row-0 [data-node]').getAttribute('data-node'),f.git('rev-parse','HEAD'))
      assert.ok(await page.evaluate(()=>$('commitPreview').getBoundingClientRect().bottom<=
        document.querySelector('.status').getBoundingClientRect().top))
    }
    await page.locator('#branchBar').focus()
    await page.keyboard.press('Tab')
    await page.waitForSelector('#commitPreview button')
    await page.keyboard.press('Tab')
    assert.ok(await page.evaluate(()=>$('commitPreview').contains(document.activeElement)))
    await page.keyboard.press('Escape')
    assert.ok(await page.evaluate(()=>$('mainRefs').firstElementChild===document.activeElement))
    assert.ok(await page.locator('#commitPreview').isHidden())
    await previewTip(page.locator('#mainRefs button').last(),remoteMain)
    // The pointer is still on the remote button when the remote advances.
    const adjacent=f.git('rev-parse','origin/main~1')
    for(const id of [adjacent,remoteMain]){
      f.git('update-ref','refs/remotes/origin/main',id)
      await page.waitForFunction(short=>document.querySelector('#commitPreview button [role=status]')?.innerText===short,id.slice(0,7),{timeout:2500})
    }
    await previewTip(page.locator('#mainRefs button').first(),localMain)
    await page.locator('#mainRefs button').first().click()
    await page.waitForFunction(id=>ui.detail?.id===id,localMain)
    assert.equal(await page.evaluate(()=>ui.data.left.ref),a.branch)
    await page.click('#back')
    // When both main refs name the same commit, keep the cloud on the
    // one real tip. This includes a focused chat with a divergent history.
    const upstream='refs/remotes/origin/main'
    const cloud=async locator=>{
      assert.equal(await locator.getAttribute('data-ref'),upstream)
      assert.equal(await locator.innerText(),'origin/main')
      assert.ok(await locator.evaluate(el=>{
        const text=el.querySelector(':scope > span')
        return text.clientWidth>=text.scrollWidth&&el.querySelector('.icon')?.getBoundingClientRect().width>0
      }),'the cloud name and icon fit beside the branch')
    }
    await page.setViewportSize({width:195,height:600})
    f.git('update-ref',upstream,localMain)
    await page.waitForFunction(()=>document.querySelectorAll('#mainRefs button').length===1)
    assert.deepEqual(await jumps(),[localMain])
    await cloud(page.locator('#mainRefs button'))
    assert.ok(await page.evaluate(id=>ui.data.commits.some(c=>c.id===id),localMain))
    await send(b)
    await ready('main')
    const current=page.locator('#git-row-0')
    assert.equal(await current.locator('[data-node]').count(),1)
    assert.equal(await current.locator('.rail-tag.head').innerText(),'main')
    for(const width of [195,160,209]){
      await resizeList(width)
      await cloud(current.locator('.rail-tag.base'))
      assert.ok(await current.locator('.rail-tag.head>span').evaluate(el=>el.clientWidth>=el.scrollWidth))
    }
    await send(a)
    await ready('feature/streak')
    f.git('update-ref',upstream,remoteMain)
    await page.waitForFunction(()=>document.querySelectorAll('#mainRefs button').length===2)
    // Move main along the displayed graph, then onto the current commit.
    const ref='refs/heads/main',tip=f.git('rev-parse','HEAD'),parent=f.git('rev-parse','HEAD~1')
    const marked=id=>page.waitForFunction(value=>Array.from(document.querySelectorAll('#rows .row')).some(r=>
      r.querySelector('[data-node]')?.getAttribute('data-node')===value&&r.querySelector('.rail-tag.base')?.textContent==='main'),id)
    f.git('update-ref',ref,parent)
    await marked(parent)
    assert.deepEqual(await jumps(),[remoteMain])
    f.git('update-ref',ref,tip)
    await marked(tip)
    assert.equal(await page.locator('#git-row-0 [data-node]').count(),1)
    assert.equal(await page.locator('#git-row-0 .rail-tag').count(),2)
    assert.equal(await page.locator('#git-row-0 .rail-tag.base').innerText(),'main')
    assert.equal(await page.locator('#git-row-0 .rail-tag.head').innerText(),'feature/streak')
    await resizeList(96)
    assert.ok(await page.locator('#git-row-0 .rail-tag.base').evaluate(el=>{
      const text=el.lastElementChild
      return text.clientWidth>=text.scrollWidth&&text.clientWidth>0
    }),'main must remain readable in the narrowest list')
    await page.setViewportSize({width:209,height:600})
    f.git('update-ref','refs/remotes/origin/main',parent)
    await page.waitForFunction(()=>document.querySelectorAll('#mainRefs button').length===0)
    assert.equal(await page.locator('#git-row-1 .rail-tag.base').innerText(),'origin/main')
    f.git('update-ref',ref,parent)
    await page.waitForFunction(()=>ui.mainTips.get(ui.data.commits[1].id)?.refs.length===2)
    await cloud(page.locator('#git-row-1 .rail-tag[data-ref="'+upstream+'"]'))
    assert.equal(await page.locator('#git-row-1 [data-node]').count(),1)
    assert.deepEqual(await page.locator('#git-row-1 .rail-tag').allTextContents(),['origin/main','main'])
    // A tall inset preview must leave its anchor and the footer accessible.
    // If it hides the main row, expose that same tip until the row is visible.
    await page.setViewportSize({width:195,height:300})
    await current.hover()
    await page.waitForSelector('#commitPreview button')
    assert.ok(await page.evaluate(()=>{
      const card=$('commitPreview').getBoundingClientRect()
      return card.top>=$('git-row-0').getBoundingClientRect().bottom&&
        card.bottom<=document.querySelector('.status').getBoundingClientRect().top
    }),'the preview stays between the row and branch bar')
    assert.deepEqual(await jumps(),[parent])
    const covered=page.locator('#mainRefs button')
    await cloud(covered)
    await previewTip(covered,parent)
    await page.waitForSelector('#commitPreview [data-ref="refs/remotes/origin/main"]')
    await page.waitForSelector('#commitPreview [data-ref="refs/heads/main"]')
    await covered.click()
    await page.waitForFunction(id=>ui.detail?.id===id,parent)
    assert.equal(await page.evaluate(()=>ui.data.left.ref),a.branch)
    await page.click('#back')
    await page.mouse.move(10,10)
    await page.waitForFunction(()=>document.querySelectorAll('#mainRefs button').length===0)
    // A reachable tip below the first screen scrolls to its real row.
    const older=f.git('rev-parse','HEAD~5')
    await page.setViewportSize({width:591,height:194})
    await page.evaluate(()=>window.railPreviewSide('right',382))
    f.git('update-ref',ref,older)
    const location=page.locator('#mainRefs button[data-tip="'+older+'"]')
    await location.click()
    await page.waitForFunction(id=>ui.detail?.id===id,older)
    assert.equal(await page.locator('#rows .selected [data-node]').getAttribute('data-node'),older)
    assert.ok(await page.evaluate(()=>$('timeline').scrollTop>0))
    await page.click('#back')
    await page.setViewportSize({width:209,height:600})
    await page.evaluate(()=>window.railPreviewSide('right',0))
    f.git('update-ref','refs/remotes/origin/main',remoteMain)
    f.git('update-ref',ref,localMain)
    await page.waitForFunction(()=>document.querySelectorAll('#mainRefs button').length===2)
    await ready('feature/streak')
    // An unlinked manual comparison lasts until the next activation.
    await page.evaluate(()=>switchRefs('refs/heads/main','refs/heads/feature/streak'))
    await ready('main')
    await send(a)
    await page.waitForFunction(()=>!ui.loading&&ui.data)
    assert.equal(await page.evaluate(()=>ui.data.left.ref),a.branch)
    assert.equal(await first(),previous)
    // A tool can be working in a linked checkout under a different folder
    // name. Show the original chat workspace without renaming the checkout.
    await send({...a,workspace:'Parent project'})
    await ready('feature/streak')
    assert.equal(await page.locator('#repoName').textContent(),'Parent project')
    assert.ok((await page.locator('#sprig').getAttribute('title')).includes('Parent project'))
    await send(a)
    await ready('feature/streak')
    assert.equal(await page.locator('#repoName').textContent(),project.name)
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
    // A quick provisional append is valid only after the tracked main
    // becomes an ancestor of the followed branch.
    f.git('update-ref',upstream,parent)
    await page.waitForFunction(id=>ui.data.base.id===id&&ui.data.common===id&&!ui.loading,parent)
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
    // The same chat can receive a commit while an older refresh is stuck.
    // Exercise both the delayed full verification and an ordinary live read.
    for(const verify of [true,false]){
      await page.evaluate(full=>{
        window.stall=true
        window.cancelled=false
        void refresh(false,false,full)
      },verify)
      await page.waitForFunction(()=>window.stalled)
      const subject=verify?'Update during verification':'Update during refresh'
      f.save('fresh.txt',subject+'\n')
      const nextId=f.commit(subject,'Sam','Show the latest commit immediately.')
      const saved=Date.now()
      await page.waitForFunction(id=>ui.data?.left.id===id&&!ui.loading,nextId,{timeout:2500})
      console.log('New commit during a stalled '+(verify?'verification':'refresh'),Date.now()-saved,'ms')
      assert.ok(await page.evaluate(()=>window.cancelled))
      assert.equal(await page.locator('#rows .row').count(),await page.locator('#rows [data-node]').count())
      assert.ok((await first()).includes(subject))
      assert.equal(await page.locator('#sprig[data-retrying]').count(),0)
      await page.waitForFunction(()=>!ui.data.provisional&&!ui.loading)
    }
    // A second write during the replacement must queue, not start a third
    // competing read. Releasing the replacement should reveal the latest tip.
    await page.evaluate(()=>{
      window.block={reads:0,interrupts:0}
      void refresh()
    })
    await page.waitForFunction(()=>window.block.reads===1)
    f.save('batch.txt','One\n')
    f.commit('First of a batch')
    await page.waitForFunction(()=>window.block.reads===2)
    f.save('batch.txt','One\nTwo\n')
    const newest=f.commit('Second of a batch')
    await page.waitForTimeout(320)
    assert.deepEqual(await page.evaluate(()=>[window.block.reads,window.block.interrupts]),[2,1])
    await page.evaluate(()=>{window.block.resume();window.block=null})
    await page.waitForFunction(id=>ui.data?.left.id===id&&!ui.loading,newest)
    // Going off screen must also free a blocked read before the next resume.
    await page.evaluate(()=>{window.cancelled=false;window.stall=true;void refresh()})
    await page.waitForFunction(()=>window.stalled)
    await page.evaluate(()=>window.railActive(false))
    assert.ok(await page.evaluate(()=>window.cancelled&&!ui.loading&&!document.getElementById('more').disabled))
    f.save('batch.txt','One\nTwo\nThree\n')
    const hidden=f.commit('Written while hidden')
    await page.evaluate(()=>window.railActive(true))
    await page.waitForFunction(id=>ui.data?.left.id===id&&!ui.loading,hidden)
    // A single foreground chat can move to an unsaved repo, change branch
    // at the very same commit without a host message, then return.
    const other=path.join(f.root,'second-project')
    f.git('init','-q','--template=','-b','atlas',other)
    const git=(...args)=>f.git('-C',other,...args)
    const credit='Co-authored-by: Codex <codex@openai.com>'
    git('commit','-q','--allow-empty','-m','Second project','-m',credit)
    assert.equal(git('log','-1','--format=%B'),'Second project\n\n'+credit)
    const follow=async cwd=>{
      configure({manualOnly:false})
      try{
        const selected=await agentProject({cwd:f.dir,executionFolders:()=>[cwd]})
        assert.ok(selected.useHead)
        await send({...a,project:selected.project,branch:''})
      }finally{configure({manualOnly:true})}
    }
    const check=async (dir,branch,head)=>{
      await ready(branch)
      assert.equal(await page.locator('#repoName').textContent(),path.basename(dir))
      assert.equal(await page.locator('#branchBar span').textContent(),branch)
      assert.equal(await page.locator('#git-row-0 [data-node]').getAttribute('data-node'),head)
    }
    await follow(other)
    const secondHead=git('rev-parse','HEAD')
    await check(other,'atlas',secondHead)
    git('switch','-q','-c','atlas-next')
    await check(other,'atlas-next',secondHead)
    await follow(f.dir)
    await check(f.dir,'feature/streak',hidden)
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(f.root,'projects.json'),'utf8')),[f.dir])
    console.log('PASS · automatic cross-project follow, live branch switch and return')
    assert.deepEqual(errors,[])
    console.log('PASS · same project, different chats, rapid switching, stalled reads, burst coalescing, resume, quiet retry, binding, float and stationary hover through verification')
  }finally{await browser.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{server.close();server.closeAllConnections();f.clean()})
