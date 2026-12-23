'use strict'
// The same dimensions as native/Attach.swift. All measurements below are
// screen-space DIPs with a top-left origin, including negative display origins.
const list=209, card=382, minimum=96
const right=b=>b.x+b.width
const bottom=b=>b.y+b.height
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi))
const overlaps=(a,b)=>!!a&&!!b&&a.x<right(b)&&right(a)>b.x&&a.y<bottom(b)&&bottom(a)>b.y
function exact(host,screens,side,min){
  const left=side==='left'
  const candidates=[]
  for(const screen of screens){
    const y=Math.max(screen.y,host.y)
    const height=Math.min(bottom(screen),bottom(host))-y
    const lo=left?screen.x:Math.max(screen.x,right(host))
    const hi=left?Math.min(right(screen),host.x):right(screen)
    const span=hi-lo
    if(span<min||height<220)continue
    const gap=left?host.x-hi:lo-right(host)
    const keep=span>=list+card?list+card:span>=list+200?list+200:Math.min(list,Math.max(min,span-5))
    const inset=clamp(5-gap,0,span-keep)
    const area={x:left?lo:lo+inset,y,width:span-inset,height}
    const width=Math.min(list,area.width)
    const anchor={x:left?right(area)-width:area.x,y,width,height}
    candidates.push({area,anchor,side,gap:gap+inset})
  }
  return candidates.sort((a,b)=>a.gap-b.gap||b.anchor.height-a.anchor.height)[0]||null
}

function fit(host,screens,side='auto'){
  if(!host)return null
  for(const min of [list,minimum]){
    const slots=(side==='auto'?['left','right']:[side]).map(s=>exact(host,screens,s,min)).filter(Boolean)
    slots.sort((a,b)=>Math.max(5,a.gap)-Math.max(5,b.gap)||b.anchor.height-a.anchor.height||b.area.width-a.area.width)
    if(slots.length)return slots[0]
  }
  return null
}

function floating(host,screens,origin){
  const target=origin||fit(host,screens)?.anchor||{x:screens[0].x+14,y:screens[0].y+14}
  const options=[]
  for(const s of screens){
    const areas=overlaps(host,s)?[
      {...s,width:host.x-s.x},
      {...s,x:right(host),width:right(s)-right(host)},
      {...s,height:host.y-s.y},
      {...s,y:bottom(host),height:bottom(s)-bottom(host)}
    ]:[s]
    for(const area of areas){
      if(area.width<list||area.height<220)continue
      const height=Math.min(area.height,680)
      const x=clamp(Math.round(target.x),area.x,right(area)-list)
      const y=clamp(Math.round(target.y),area.y,bottom(area)-height)
      options.push({area,anchor:{x,y,width:list,height},side:'free',distance:Math.hypot(target.x-x,target.y-y)})
    }
  }
  if(options.length)return options.sort((a,b)=>a.distance-b.distance||b.anchor.height-a.anchor.height)[0]
  const narrow=fit(host,screens)
  return narrow?{...narrow,side:'free'}:null
}

function layout(slot,mode,preview=false){
  const {area,side,anchor}=slot
  if(side==='free'&&mode==='line')mode='list'
  const width=Math.min(area.width,({line:38,dialog:404,diff:690})[mode]||list)
  const x=clamp(side==='left'?right(anchor)-width:anchor.x,area.x,right(area)-width)
  const rail={...anchor,x,width}
  const near=anchor.x-area.x,far=right(area)-right(anchor)
  const left=side==='left'||(side==='free'&&far<card&&near>far)
  const room=left?near:far
  const extra=room>=200?Math.min(room,card):0
  const expand=mode==='details'||(mode==='list'&&preview)
  const frame=expand?{...rail,x:rail.x-(left?extra:0),width:width+extra}:rail
  return {rail,frame,mode,extra,edge:left?'left':'right',side}
}

function drop(host,screens,dock,anchor,point){
  if(dock==='free'||!host)return floating(host,screens,anchor)
  return fit(host,screens,point.x<host.x+host.width/2?'left':'right')
}

// Transparent Electron windows would otherwise intercept clicks in the
// empty column above/below a preview. Clip both drawing and native input.
function shape({rail,frame,mode,edge},regions){
  const rects=[]
  const round=(x,y,w,h,r)=>{
    r=Math.min(r,Math.floor(h/2),Math.floor(w/2))
    if(w<=0||h<=0)return
    if(h>2*r)rects.push({x,y:y+r,width:w,height:h-2*r})
    for(let i=0;i<r;i++){
      const inset=Math.floor(r-Math.sqrt(r*r-(r-i-.5)**2))
      for(const row of [y+i,y+h-i-1])rects.push({x:x+inset,y:row,width:w-2*inset,height:1})
    }
  }
  if(mode==='dialog'||mode==='diff')return []
  round(rail.x-frame.x,0,rail.width,rail.height,mode==='line'?18:14)
  const w=frame.width-rail.width
  if(w)for(const [top,height] of regions){
    const y=Math.max(0,Math.floor(top)-4)
    const h=Math.min(frame.height,Math.ceil(top+height)+4)-y
    if(h>0)round(edge==='left'?0:rail.width,y,w,h,10)
  }
  return rects
}
module.exports={fit,floating,layout,overlaps,drop,shape}
