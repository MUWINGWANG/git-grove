'use strict'
// Capture app states with real repository data from a disposable fixture, never a user project.
const fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
const {chromium}=require('playwright-core')
const {demo}=require('./fixture')
const {configure,start,server}=require('../server')

const {execFileSync}=require('node:child_process')
const work=path.resolve('review','poster-frames')
const asImage=(b,format='png')=>'data:image/'+format+';base64,'+b.toString('base64')
const W=1280,H=736,height=586
async function capture(browser){
 const fixture=demo('en')
 fs.mkdirSync(work,{recursive:true})
 try{
  fixture.git('remote','add','origin','git@github.com:example/spring-garden.git')
  fs.writeFileSync(path.join(fixture.root,'projects.json'),JSON.stringify([fixture.dir]))
  configure({folder:fixture.root,manualOnly:true})
  const url=await start()
  const page=await browser.newPage({viewport:{width:38,height},deviceScaleFactor:2,colorScheme:'light',locale:'en-US',timezoneId:'UTC'})
  const errors=[]
  page.on('pageerror',e=>errors.push(e.name))
  page.setDefaultTimeout(18000)
  await page.route('**/*',r=>new URL(r.request().url()).origin===new URL(url).origin?r.continue():r.abort())
  const shot=async name=>{
    const text=await page.locator('body').innerText()
    assert(!/[\u3400-\u9fff]/.test(text),'Non-English UI in '+name+': '+text.match(/.{0,12}[\u3400-\u9fff].{0,12}/)?.[0])
    await page.screenshot({path:path.join(work,name+'.png'),omitBackground:true,animations:'disabled'})
  }
  await page.goto(url.replace('/#','/rail?compact&lang=en#'))
  const head=page.locator('#rows .row').first()
  await head.waitFor()
  assert.equal(await page.locator('#repoName').textContent(),'spring-garden')
  await page.evaluate(()=>document.fonts.ready)
  await shot('line')
  await page.locator('#lift').click()
  await page.setViewportSize({width:591,height})
  await page.mouse.move(560,550)
  await page.locator('#commitPreview').waitFor({state:'hidden'})
  assert.equal((await head.boundingBox()).width,209)
  assert.equal((await head.boundingBox()).height,24)
  await shot('list')
  await head.hover()
  const card=page.locator('#commitPreview')
  await card.locator('button').waitFor()
  assert.match(await card.innerText(),/4 files changed/)
  assert.equal((await card.boundingBox()).width,362)
  await shot('hover')
  await head.click()
  const file=page.locator('#details .file').filter({hasText:'calendar.js'})
  await file.waitFor()
  const flag=page.locator('.flag').filter({hasText:/^main · Not included$/})
  await flag.waitFor()
  await page.mouse.move(560,570)
  await page.locator('#otherPreview').waitFor({state:'hidden'})
  const data={file:await file.boundingBox(),flag:await flag.boundingBox(),detail:await page.locator('.details').boundingBox()}
  assert(data.file.y+data.file.height<=height,'The file must be visible')
  await shot('detail')
  await file.click()
  await page.locator('#patch .plus').first().waitFor()
  assert.match(await page.locator('#patch').innerText(),/unique/)
  await page.setViewportSize({width:591,height:348})
  const label=await page.locator('#patch .plus').filter({hasText:'function label'}).boundingBox()
  data.lines={x:55,y:label.y+119+3,width:352,height:label.height*2-6}
  await shot('diff')
  assert.deepEqual(errors,[])
  await page.close()
  fs.writeFileSync(path.join(work,'geometry.json'),JSON.stringify(data))
  console.log('Captured five states',data)
 }finally{
  server.close()
  fixture.clean()
 }
}
async function run(){
 const b=await chromium.launch({channel:'chrome',headless:true})
 try{
  if(!process.argv.includes('--reuse'))await capture(b)
  if(!process.argv.includes('--capture'))await render(b)
 }finally{await b.close()}
}
run().catch(e=>{console.error(String(e).replace(/[a-f0-9]{64}/g,'[redacted]'));process.exitCode=1})

async function render(browser){
 const data=JSON.parse(fs.readFileSync(path.join(work,'geometry.json')))
 const html=fs.readFileSync('scripts/poster-template.html','utf8')
  .replace('@logo@',asImage(fs.readFileSync('web/grove.svg'),'svg+xml'))
  .replace('@geometry@',JSON.stringify(data))
  .replace(/@(line|list|hover|detail|diff)@/g,(_,state)=>asImage(fs.readFileSync(path.join(work,state+'.png'))))
 fs.writeFileSync('review/git-grove-motion.html',html)
 const page=await browser.newPage({viewport:{width:W,height:H},reducedMotion:'reduce'})
 const errors=[]
 page.on('pageerror',err=>errors.push(err.name))
 await page.setContent(html)
 await page.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()))})
 const frame=async(t,name)=>{
  await page.evaluate(t=>frame(t),t)
  return page.screenshot({path:name,animations:'disabled'})
 }
 fs.mkdirSync('docs',{recursive:true})
 for(const t of [0,4,6,9,13.5])await frame(t,path.join(work,'sample-'+t+'.png'))
 assert.deepEqual(errors,[])
 if(process.argv.includes('--sample'))return
 await frame(0,'docs/git-grove.png')
 const pages=[page]
 for(let i=1;i<3;i++){
  const mirror=await browser.newPage({viewport:{width:W,height:H},reducedMotion:'reduce'})
  await mirror.setContent(html)
  await mirror.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode()))})
  pages.push(mirror)
 }
 await encode(pages)
}

// Animated GIF works inline in a GitHub README. The self-contained HTML
// renders the same timeline at the refresh rate of the viewer's display.
async function encode(pages){
 const fps=25
 const folder=fs.mkdtempSync(path.join(work,'frames-'))
 const pattern=path.join(folder,'%04d.png')
 try{
  await Promise.all(pages.map(async(page,index)=>{
   for(let i=index;i<16*fps;i+=pages.length){
    await page.evaluate(t=>frame(t),i/fps)
    await page.screenshot({path:path.join(folder,String(i).padStart(4,'0')+'.png'),animations:'disabled'})
   }
  }))
  const ff=(...args)=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-framerate',String(fps),'-i',pattern,...args],{stdio:'inherit'})
  const palette=path.join(folder,'palette.png')
  ff('-vf','palettegen=reserve_transparent=1:stats_mode=full','-frames:v','1',palette)
  const file=path.join(folder,'grove.gif')
  ff('-i',palette,'-lavfi','paletteuse=dither=none:diff_mode=rectangle','-loop','0',file)
  assert(fs.statSync(file).size<10*1024*1024,'README cover too large')
  fs.copyFileSync(file,'docs/git-grove.gif')
  fs.copyFileSync(file,'review/git-grove-motion.gif')
  console.log('16s loop · 400 frames ·',fs.statSync(file).size,'bytes')
 }finally{
  fs.rmSync(folder,{recursive:true,force:true})
 }
}
