'use strict'
const test=require('node:test'),assert=require('node:assert/strict'),http=require('node:http')
const {verifyCompanion}=require('../scripts/open')
test('the updated plugin refuses an old running companion instead of silently reusing its old behavior',async t=>{
 let ready=false
 const server=http.createServer((req,res)=>{
  assert.equal(req.headers['x-grove'],'test-only')
  res.writeHead(ready?200:400,{'Content-Type':'application/json'})
  res.end(JSON.stringify(ready?{apiVersion:2}:{error:'Unknown operation'}))
 })
 await new Promise(r=>server.listen(0,'127.0.0.1',r));t.after(()=>new Promise(r=>server.close(r)))
 const origin='http://127.0.0.1:'+server.address().port
 await assert.rejects(verifyCompanion({token:'test-only'},origin),{code:'GROVE_UPDATE_REQUIRED'})
 ready=true
 await verifyCompanion({token:'test-only'},origin)
})
