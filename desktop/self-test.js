'use strict'
// Run the installed app through the normal picker, graph and file diff paths.
// Only the native folder dialog is substituted with a disposable repository.
const fs = require('node:fs')
const {execFileSync} = require('node:child_process')
const path = require('node:path')
const assert = require('node:assert/strict')
const {setTimeout:delay} = require('node:timers/promises')

module.exports = async function check(win, sample, git, panel, fixture) {
  const contents=win.webContents
  const {overlaps}=require('./space')
  fs.mkdirSync(sample)
  const env = {
    HOME:sample, PATH:path.dirname(git), GIT_CONFIG_NOSYSTEM:'1',
    GIT_CONFIG_GLOBAL:process.platform === 'win32' ? path.join(process.resourcesPath,'git','empty.config') : '/dev/null',
    GIT_AUTHOR_NAME:'Example', GIT_AUTHOR_EMAIL:'sample@example.invalid',
    GIT_COMMITTER_NAME:'Example', GIT_COMMITTER_EMAIL:'sample@example.invalid'
  }
  for (const k of ['SystemRoot', 'WINDIR', 'TEMP', 'TMP', 'PATHEXT']) {
    if (process.env[k]) env[k] = process.env[k]
  }
  const run = (...args) => execFileSync(git, args, {
    env, cwd:sample, encoding:'utf8', timeout:10000, windowsHide:true
  }).trim().replaceAll('\r\n', '\n')
  const commit = subject => {
    const credit = 'Co-authored-by: Codex <codex@openai.com>'
    fs.writeFileSync(path.join(sample, 'example.txt'), subject + '\n')
    run('add', 'example.txt')
    run('-c', 'maintenance.auto=false', 'commit', '-q', '-m', subject, '-m', credit)
    assert.equal(run('log', '-1', '--format=%B'), subject + '\n\n' + credit)
  }
  const page = script => contents.executeJavaScript(script)
  async function until(script, message, ms = 10000) {
    const deadline = Date.now() + ms
    do {
      if (await page(script)) return
      await delay(50)
    } while (Date.now() < deadline)
    console.log('Window diagnostic',win.getBounds(),panel.position,panel.host,'mask',panel.clip.length)
    console.log('Viewport',await page('({width:innerWidth,history:document.querySelector(".history")?.offsetWidth,preview:!document.getElementById("commitPreview")?.hidden})'))
    console.log('Page diagnostic',await page('({mode:document.documentElement.dataset.grove,side:document.documentElement.dataset.actualSide,pressure:document.querySelector("#choiceError")?.textContent,rows:document.querySelectorAll(".row").length})'))
    throw new Error(message)
  }
  console.log('Runtime:', process.versions.electron, run('--version'))
  run('init', '-q', '-b', 'main', '--template=')
  commit('Initial sample')
  const {findFetchGit,fetchMain}=require('./core/fetch')
  const networkGit=await findFetchGit()
  assert(networkGit,'Build runner must provide network-capable Git for the fetch smoke test')
  assert.notEqual(fs.realpathSync(networkGit),fs.realpathSync(git))
  const remote=path.join(path.dirname(sample),'Remote repository.git'),initial=run('rev-parse','HEAD')
  execFileSync(networkGit,['clone','--bare','--quiet',sample,remote],{env,cwd:sample,timeout:10000,windowsHide:true})
  fs.writeFileSync(path.join(sample,'uncommitted.txt'),'Preserve this file\n')
  await fetchMain(sample,{url:remote,branch:'main',executable:networkGit},new AbortController().signal)
  assert.equal(run('rev-parse','origin/main'),initial)
  assert.equal(run('rev-parse','HEAD'),initial)
  assert.equal(run('status','--porcelain'),'?? uncommitted.txt')
  fs.unlinkSync(path.join(sample,'uncommitted.txt'))
  run('update-ref','-d','refs/remotes/origin/main')
  console.log('PASS · packaged fetch uses network Git and preserves the working tree')
  contents.on('console-message',(_e,details)=>{
    if(details.level==='error')console.log('Renderer error',details.message?.replace(/[a-f0-9]{64}/g,'[redacted]'))
  })
  async function hostReady(check,label){
    const untilTime=Date.now()+12000
    while(Date.now()<untilTime){
      if(check())return
      await delay(40)
    }
    console.log('Expected host',fixture.getBounds(),'Detected',panel.host,'Panel',win.getBounds(),panel.position)
    throw Error(label)
  }
  const near=(a,b)=>Math.abs(a-b)<=2
  function outside(){
    const bounds=win.getBounds(),agent=fixture.getBounds()
    assert(!overlaps(bounds,agent),'The rail must stay outside the agent')
    return bounds
  }
  await hostReady(()=>panel.host&&win.isVisible(),'Native agent window was not detected')
  console.log('Agent',panel.host)
  win.focus()
  await until('document.querySelector("#choices[open] #pick") !== null', 'Project picker missing')
  assert(await page('!document.hidden && !location.hash && !window.require && !window.process'))
  await page('document.getElementById("pick").click()')
  await until('document.querySelector("#rows .row.head")?.getAttribute("aria-label")?.includes("Initial sample")',
    'First commit was not rendered')
  await until('!!document.querySelector("#rows .row.head circle")', 'Commit marker missing')
  const start = Date.now()
  commit('Updated sample')
  await until('document.querySelector("#rows .row.head")?.getAttribute("aria-label")?.includes("Updated sample")',
    'No live update after the second commit')
  console.log('Rendered update in', Date.now() - start, 'ms including the commit')
  const click=id=>page('document.getElementById('+JSON.stringify(id)+').click()')
  const menu=async value=>{
    await page('if(document.getElementById("actions").hidden)document.getElementById("railMenu").click()')
    await page('document.querySelector("[data-dock-option='+value+']").click()')
    await hostReady(()=>panel.dock===value,'Dock menu '+value)
  }
  const side=async direction=>{
    await hostReady(()=>{
      const b=win.getBounds(),a=fixture.getBounds()
      return panel.position?.side===direction&&near(b.y,a.y)&&near(a.height,b.height)&&
        near(direction==='left'?a.x-b.x-b.width:b.x-a.x-a.width,5)
    },'Wrong edge '+direction)
    outside()
  }
  await menu('left')
  await side('left')
  await click('fold')
  await hostReady(()=>win.getBounds().width===38,'Compact rail width')
  const input=(type,x,y,buttons={})=>{
    const b=win.getBounds()
    contents.sendInputEvent({type,x,y,globalX:b.x+x,globalY:b.y+y,...buttons})
  }
  input('mouseMove',17,43)
  // The renderer can populate the preview before the window manager has
  // delivered the new viewport size. Require both for the same hover.
  await until('document.documentElement.dataset.grove==="list" && document.querySelector(".history").offsetWidth===209 && !!document.querySelector("#commitPreview:not([hidden]) button")',
    'Stationary hover did not expand to 209 and display the commit')
  await side('left')
  assert.equal(await page('document.querySelector(".history").offsetWidth'),209)
  assert(await page('document.getElementById("commitPreview").textContent.includes("Updated sample")'))
  const edge=outside()
  await page('document.querySelector("#rows .row.head").click()')
  await until('document.querySelector("#details h2")?.textContent === "Updated sample" && !!document.querySelector("#details .file")',
    'File list missing')
  assert(await page('document.querySelector(".history").offsetHeight>0 && !document.getElementById("commitPreview").hidden'))
  await side('left')
  assert.equal(edge.x+edge.width,win.getBounds().x+win.getBounds().width)
  await page('document.querySelector("#details .file").click()')
  await until('document.querySelector("#patch .plus .source")?.textContent.includes("Updated sample")','File diff missing')
  outside()
  await page('document.getElementById("diff").close()')
  await hostReady(()=>{
    const p=panel.position
    if(!win.isVisible()||p?.mode!=='details'||!panel.clip.length)return false
    return !p.extra||panel.clip.some(r=>r.x<p.rail.x-p.frame.x||r.x+r.width>p.rail.x+p.rail.width-p.frame.x)
  },'Closing the diff clipped the pinned details')
  assert(await page('document.querySelector("#details .file").getBoundingClientRect().width>0'))
  await side('left')
  await click('back')
  await page('window.railExit()')
  await delay(400)
  const drag=async dx=>{
    win.focus()
    const x=await page('Math.floor(document.getElementById("sprig").getBoundingClientRect().left)+12')
    input('mouseMove',x,15)
    input('mouseDown',x,15,{button:'left',clickCount:1})
    await until('document.documentElement.hasAttribute("data-dragging")','Grip did not capture the mouse')
    input('mouseMove',x+dx,15,{button:'left',modifiers:['leftButtonDown']})
    await delay(60)
    input('mouseUp',x+dx,15,{button:'left',clickCount:1})
    await until('!document.documentElement.hasAttribute("data-dragging")','Grip retained the mouse')
  }
  await drag(fixture.getBounds().width+90)
  await side('right')
  const startBox=fixture.getBounds()
  fixture.setBounds({...startBox,x:startBox.x+14,y:startBox.y+12,height:startBox.height-48})
  await side('right')
  const attached=win.getBounds()
  win.setBounds({...attached,x:attached.x+12})
  await side('right')
  await drag(-startBox.width-150)
  await side('left')
  await menu('free')
  await hostReady(()=>panel.position?.side==='free'&&win.getBounds().width===209,'Float must stay expanded')
  const origin=win.getBounds()
  await drag(-28)
  await hostReady(()=>near(win.getBounds().x,origin.x-28),'Floating drop did not move the rail')
  await page('window.railExit();window.railFold();window.railActive(false);window.railActive(true)')
  await delay(550)
  assert.equal(outside().width,209)
  assert(await page('document.documentElement.dataset.dock==="free" && document.documentElement.dataset.grove==="list"'))
  // Drive a change of title through the installed native helper, not a
  // mocked renderer event. Both conversations share the same checkout.
  const {DatabaseSync}=require('node:sqlite')
  const storage=path.join(path.dirname(sample),'.codex')
  fs.mkdirSync(storage)
  const db=new DatabaseSync(path.join(storage,'state_5.sqlite'))
  db.exec('CREATE TABLE threads(id TEXT, name TEXT, cwd TEXT, git_branch TEXT, archived INTEGER)')
  const save=db.prepare('INSERT INTO threads VALUES(?,?,?,?,0)')
  run('branch','previous','HEAD~1')
  for(const branch of ['previous','main'])save.run(branch,'Git Grove Test Agent · '+branch,sample,branch)
  db.close()
  fixture.setTitle('Git Grove Test Agent · previous')
  await until('document.getElementById("branchBar").innerText.includes("previous") && document.querySelector("#rows .row.head")?.getAttribute("aria-label")?.includes("Initial sample")','First conversation did not select its branch')
  fixture.setTitle('Git Grove Test Agent · main')
  await until('document.getElementById("branchBar").innerText.includes("main") && document.querySelector("#rows .row.head")?.getAttribute("aria-label")?.includes("Updated sample")','Second conversation did not restore main')
  assert.equal(outside().width,209)
  assert.equal(run('symbolic-ref','--short','HEAD'),'main')
  console.log('PASS · installed native client title, two conversations, unchanged checkout and float width')
  await click('live')
  console.log('PASS: bundled Git, live graph, stationary hover, anchored details and diff, grip drags on both sides, host movement, persistent Float')
}
