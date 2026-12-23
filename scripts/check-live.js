'use strict'
// End-to-end regression against a temporary repository and the real /rail UI.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {chromium} = require('playwright-core')
const {configure,start,server} = require('../server')
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'grove-live-'))
const dir = path.join(root,'Example')
fs.mkdirSync(dir)
const env = {HOME:root,PATH:process.env.PATH,GIT_CONFIG_NOSYSTEM:'1',GIT_CONFIG_GLOBAL:'/dev/null',
  GIT_AUTHOR_NAME:'Demo',GIT_AUTHOR_EMAIL:'dev@example.invalid',
  GIT_COMMITTER_NAME:'Demo',GIT_COMMITTER_EMAIL:'dev@example.invalid'}
const git = (...args) => execFileSync('git', args, {cwd:dir,env,encoding:'utf8'}).trim()
function commit(label) {
  const trailer = 'Co-authored-by: Codex <codex@openai.com>'
  git('commit','--allow-empty','-qm',label,'-m',trailer)
  const saved = Date.now()
  assert.equal(git('log','-1','--format=%B'),label+'\n\n'+trailer)
  return saved
}
async function verify() {
  git('init','-q','-b','main','--template=')
  if(process.argv.includes('--large')){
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
  commit('First revision')
  fs.writeFileSync(path.join(root,'projects.json'),JSON.stringify([dir]))
  configure({folder:root,manualOnly:true})
  const url = (await start()).replace('/#','/rail#')
  const browser = await chromium.launch({channel:'chrome',headless:true})
  try {
    const page = await browser.newPage({locale:'en-US',viewport:{width:650,height:650}})
    const errors=[]
    page.on('pageerror',e=>errors.push(e.message))
    page.setDefaultTimeout(15000)
    await page.goto(url)
    const head = page.locator('#rows .row.head')
    await head.filter({hasText:'First revision'}).waitFor()
    const saved = commit('Refresh this now')
    await head.filter({hasText:'Refresh this now'}).waitFor({timeout:6500})
    console.log('Commit to visible head:',Date.now()-saved,'ms')
    await page.evaluate(()=>window.railActive(false))
    commit('When visible again')
    await page.waitForTimeout(450)
    assert.match(await head.getAttribute('aria-label'),/Refresh this now/)
    await page.evaluate(()=>window.railActive(true))
    await page.locator('.row.head[aria-label*="When visible again"]').waitFor()
    await page.click('#lift')
    await page.evaluate(()=>document.getElementById('live').click())
    commit('Paused revision')
    await page.waitForTimeout(450)
    assert.match(await head.getAttribute('aria-label'),/When visible again/)
    await page.evaluate(()=>document.getElementById('live').click())
    await head.filter({hasText:'Paused revision'}).waitFor()
    await page.evaluate(()=>document.getElementById('info').showModal())
    commit('After the dialog')
    await page.waitForTimeout(300)
    await page.evaluate(()=>document.getElementById('info').close())
    await head.filter({hasText:'After the dialog'}).waitFor({timeout:6500})
    git('switch','-q','-c','demo/live')
    await page.locator('.head .rail-tag').filter({hasText:'demo/live'}).waitFor({timeout:6500})
    // One read fails, then multiple changes land during recovery.
    await page.evaluate(()=>{
      const send=window.fetch
      window.fetch=(url,opts)=>{
        if(url==='/api'&&JSON.parse(opts.body).op==='history'){
          window.fetch=send
          return Promise.resolve(new Response(JSON.stringify({error:'Timeout'}),{status:400}))
        }
        return send(url,opts)
      }
    })
    commit('Retry after a timeout')
    await page.waitForFunction(()=>document.querySelector('#live').classList.contains('error'))
    assert.match(await head.getAttribute('aria-label'),/After the dialog/)
    await head.filter({hasText:'Retry after a timeout'}).waitFor({timeout:6500})
    await page.evaluate(()=>{
      const send=window.fetch
      window.fetch=async (url,opts)=>{
        const r=await send(url,opts)
        if(url==='/api'&&JSON.parse(opts.body).op==='history'){
          window.fetch=send
          await new Promise(resolve=>{window.letThrough=resolve})
        }
        return r
      }
    })
    commit('Earlier update')
    await page.waitForFunction(()=>!!window.letThrough)
    commit('Newest update')
    await page.waitForTimeout(140)
    await page.evaluate(()=>window.letThrough())
    await head.filter({hasText:'Newest update'}).waitFor({timeout:6500})
    assert.deepEqual(errors,[])
    console.log('PASS · live head, hide, pause, resume, dialog, branch change, retry and in-flight changes')
  } finally { await browser.close() }
}
verify().catch(err=>{console.error(String(err).replace(/[a-f0-9]{64}/g,'[redacted]'));process.exitCode=1})
  .finally(()=>{server.close(); server.closeAllConnections(); fs.rmSync(root,{recursive:true,force:true})})
