'use strict'
// Keep the pointer still across the transition from the compact rail to the list.
// Use a disposable repository on an ephemeral loopback port, never the installed rail.
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {chromium}=require('playwright-core')
const {demo}=require('./fixture')
const {configure,start,server}=require('../server')
const f=demo()
fs.writeFileSync(path.join(f.root,'projects.json'),JSON.stringify([f.dir]))
configure({folder:f.root,manualOnly:true})
const title='图鉴加入夏季花草'
const radius=locator=>locator.evaluate(el=>parseFloat(getComputedStyle(el).borderTopLeftRadius))
const locationOf=locator=>locator.evaluate(el=>{
  const {x,y,width}=el.getBoundingClientRect()
  return {x,y,width,scroll:document.getElementById('timeline').scrollTop}
})
async function check(browser,url,compact){
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:591,height:355}})
  p.setDefaultTimeout(8000)
  const errors=[]
  p.on('pageerror',e=>errors.push(e.message))
  try{
    if(compact)await p.addInitScript(()=>{
      // Reproduce one native entry with one y coordinate. No further event is
      // delivered when the application replaces the compact SVG rows.
      window.webkit={messageHandlers:{gitGrove:{postMessage(){}}}}
      window.addEventListener('pointermove',e=>{
        window.railEnter()
        // RailPointer sends null over a detail panel, even at the same y.
        const r=document.querySelector('.history').getBoundingClientRect()
        window.railPointer?.(e.clientX>=r.left&&e.clientX<r.right?e.clientY:null)
      })
    })
    await p.goto(url,{timeout:60000})
    const row=p.locator('#rows [data-entry="2"]'),history=p.locator('.history')
    const card=p.locator('#commitPreview'),details=p.locator('.details'),timeline=p.locator('#timeline')
    await row.waitFor()
    assert.match(await row.getAttribute('aria-label'),/图鉴加入夏季花草/)
    if(compact){
      await p.locator('[data-grove=line]').waitFor()
      await p.mouse.move(15,12)
      await p.waitForTimeout(350)
      assert.equal(await p.locator('html').getAttribute('data-grove'),'line','the grip must not jump when approached')
      await p.evaluate(()=>{window.railDrag(true);window.railEnter();window.railPointer(68)})
      await p.waitForTimeout(350)
      assert.equal(await p.locator('html').getAttribute('data-grove'),'line','a drag must not open the list')
      await p.evaluate(()=>{window.railDrag(false);window.railExit()})
    }else{
      await timeline.evaluate(el=>{el.scrollTop=24})
      await p.waitForFunction(()=>document.getElementById('timeline').scrollTop===24)
    }
    // Resolve the current virtual row after the scroll frame has rendered.
    await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))))
    const point=await row.evaluate(el=>el.getBoundingClientRect().toJSON())
    await p.mouse.move(point.x+14,point.y+point.height/2)
    await p.locator('[data-grove=list]').waitFor()
    await card.filter({hasText:title}).waitFor()
    await p.waitForTimeout(350)
    assert((await card.innerText()).includes(title),'stationary pointer must still show the original commit')
    assert(await details.isHidden(),'preview must open before any click')
    const before=await locationOf(history)
    assert.equal(before.width,209)
    await row.click()
    await p.locator('#details .file').first().waitFor()
    assert(await history.isVisible(),'click hid the existing list')
    assert(await card.isVisible(),'click hid the commit metadata')
    assert((await card.innerText()).includes(title))
    assert.deepEqual(await locationOf(history),before)
    const side=await details.boundingBox()
    assert(side.x>=before.x+before.width,'details covered the history')
    await p.mouse.move(630,360)
    if(compact)await p.evaluate(()=>{window.railPointer?.(null);window.railExit()})
    await p.waitForTimeout(1650)
    assert(await details.isVisible()&&await history.isVisible()&&await card.isVisible(),'pointer exit collapsed a clicked commit')
    assert.deepEqual(await locationOf(history),before)
    await p.locator('#rows [data-entry="1"]').click()
    await card.filter({hasText:'同一天的多次打卡只算一次'}).waitFor()
    await p.locator('#details .file').filter({hasText:'calendar.js'}).first().waitFor()
    assert.deepEqual(await locationOf(history),before)
    await p.locator('#back').click()
    await details.waitFor({state:'hidden'})
    assert.deepEqual(await locationOf(history),before)
    await row.hover()
    await card.filter({hasText:title}).waitFor()
    assert(await radius(p.locator('body'))>0||await radius(history)>0,'the expanded rail should have rounded corners')
    assert(await radius(card)>0,'the preview should have rounded corners')
    assert.deepEqual(errors,[])
  }finally{await p.close()}
}
// Hold Git replies and advance only the renderer clock. An overloaded machine
// must still show commit text immediately and discard obsolete selections.
async function checkRapidHover(browser,url){
  const p=await browser.newPage({viewport:{width:591,height:520}})
  try{
    await p.addInitScript(()=>{window.webkit={messageHandlers:{gitGrove:{postMessage(){}}}}})
    const start=new Date('2026-06-15T00:00:00Z')
    await p.clock.install({time:start})
    await p.goto(url,{timeout:60000})
    await p.locator('#git-row-0').waitFor()
    await p.clock.pauseAt(new Date(+start+120000))
    await p.evaluate(()=>{
      window.requests=[]
      window.grove={request:q=>new Promise(resolve=>requests.push({id:q.id,resolve}))}
      window.point=i=>{
        const row=document.getElementById('git-row-'+i).getBoundingClientRect()
        window.railPointer(row.top+row.height/2)
      }
      window.railEnter()
      point(0)
    })
    await p.clock.runFor(100)
    const shown=i=>p.evaluate(i=>!document.getElementById('commitPreview').hidden &&
      document.getElementById('commitPreview').textContent.includes(ui.data.commits[ui.view[i]].s),i)
    assert(await shown(0),'show the local subject within 100 ms, before any Git reply')
    await p.clock.runFor(100)
    for(const i of [1,2,3,4]){
      await p.evaluate(i=>point(i),i)
      assert(await shown(i),'reflect the current row before the next Git reply')
      await p.clock.runFor(100)
    }
    assert.equal(await p.evaluate(()=>requests.length),2,'bound outstanding hover work')
    await p.evaluate(()=>requests[0].resolve({error:'obsolete'}))
    await p.clock.runFor(10)
    assert(await p.evaluate(()=>requests.length===3&&requests[2].id===ui.data.commits[ui.view[4]].id))
    assert(await shown(4),'a stale reply must not replace the current row')
    assert(!await p.locator('#commitPreview').getByText('obsolete').count())
    const visibility=await p.evaluate(()=>{
      const events=[]
      window.groveVisibilityChanged=()=>events.push(window.groveHidden)
      window.railActive(false)
      window.railActive(true)
      return events
    })
    assert.deepEqual(visibility,[true,false])
    const switched=await p.evaluate(async()=>{
      const original=ui.repo
      const project={id:'e'.repeat(24),name:'New',group:'d'.repeat(24),path:'/sample'}
      const calls=[]
      let respond
      window.grove.request=q=>{
        if(q.op==='history')return new Promise(()=>{})
        calls.push(q.op)
        if(q.op==='project')return new Promise(resolve=>{respond=resolve})
        return {projects:ui.projects}
      }
      const slow=window.switchGroveProject(project.id)
      await window.switchGroveProject(original)
      respond?.({project})
      await slow
      const kept=ui.repo===original
      const current=window.switchGroveProject(project.id)
      respond?.({project})
      await current
      return {calls,kept,changed:ui.repo===project.id,group:ui.projects.find(p=>p.id===project.id)?.group}
    })
    assert.deepEqual(switched,{calls:['project','fetchSettings','project','fetchSettings'],kept:true,changed:true,group:''})
    console.log('PASS · immediate preview, bounded requests, latest hover wins, hide and resume, fast project switching')
  }finally{await p.close()}
}
;(async()=>{
  const url=(await start()).replace('/#','/rail#')
  const browser=await chromium.launch({channel:'chrome',headless:true})
  const failures=[]
  try{
    await checkRapidHover(browser,url)
    for(const compact of [true,false]){
      const label=compact?'compact':'list'
      try{
        await check(browser,url,compact)
        console.log('PASS · '+label+' · one movement, preview, sticky details, switch, return, rounding')
      }catch(e){failures.push(label+' · '+String(e.stack||e))}
    }
  }finally{await browser.close()}
  if(failures.length)throw Error(failures.join('\n'))
})().catch(e=>{console.error(String(e).replace(/[a-f0-9]{64}/g,'[redacted]'));process.exitCode=1}).finally(()=>{server.close();f.clean()})
