'use strict'
const test=require('node:test')
const assert=require('node:assert/strict')
const {fit,floating,layout,overlaps,drop,shape}=require('../desktop/space')
const screens=[{x:0,y:30,width:1700,height:950}]
const host={x:610,y:74,width:430,height:837}

test('snap to the two outside edges of the same whole window, including preview and diff',()=>{
  for(const side of ['left','right']){
    const slot=fit(host,screens,side)
    for(const mode of ['line','list','details','dialog','diff']){
      for(const preview of [false,true]){
        const {frame,rail,edge}=layout(slot,mode,preview)
        assert.equal(edge,side)
        assert.equal(frame.y,host.y)
        assert.equal(frame.height,host.height)
        assert.equal(side==='left'?rail.x+rail.width:rail.x,side==='left'?605:1045)
        assert.equal(rail.width,mode==='line'?38:mode==='dialog'?404:mode==='diff'?slot.area.width:209)
        assert(!overlaps(frame,host))
        if(mode==='details'||(preview&&mode==='list'))assert.equal(frame.width,591)
      }
    }
    assert.equal(drop(host,screens,side,{x:0,y:0},{x:host.x+220,y:80}).side,'right')
    assert.equal(drop(host,screens,side,{x:0,y:0},{x:host.x+210,y:80}).side,'left')
  }
})
test('small gaps stack content, no room does not cover a maximized agent',()=>{
  const small={...host,x:116,width:1500}
  const slot=fit(small,screens,'left')
  assert.equal(layout(slot,'details').extra,0)
  assert.equal(layout(slot,'details').rail.width,111)
  assert.equal(fit(small,screens,'right'),null)
  assert.equal(fit(screens[0],screens,'auto'),null)
  assert.equal(floating(screens[0],screens,{x:300,y:400}),null)
})
test('float never collapses and does not let an outward preview cover the host',()=>{
  for(const x of [0,38,190,350,511,700,1010,1340,1500,1800]){
    const slot=floating(host,screens,{x,y:114})
    assert.equal(layout(slot,'line').rail.width,209)
    assert.equal(layout(slot,'line').rail.height,680)
    assert.deepEqual(layout(slot,'line').rail,layout(slot,'details').rail)
    for(const mode of ['line','details','diff','dialog'])assert(!overlaps(layout(slot,mode,true).frame,host))
  }
})
test('negative monitor coordinates and transparent margins beyond the card',()=>{
  const ds=[...screens,{x:-1280,y:0,width:1280,height:900}]
  const pos=layout(fit({...host,x:0},ds,'left'),'list',true)
  assert.equal(pos.frame.x+pos.frame.width,-5)
  const mask=shape(pos,[[120,170]])
  const inside=(x,y)=>mask.some(b=>x>=b.x&&x<b.x+b.width&&y>=b.y&&y<b.y+b.height)
  assert(!inside(15,50))
  assert(inside(40,150))
  assert(inside(390,100))
  assert(!inside(590,0))
})
