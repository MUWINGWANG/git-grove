'use strict'
// Shared reference styling in the list and its non-modal commit preview.
function railRefText(ref){
 const label=name(ref)
 return remote(ref)&&label.startsWith('origin/')?'<span class="origin-prefix">origin/</span>'+esc(label.slice(7)):esc(label)
}
function railTag(r){
 const ref=r.ref, d=ui.data
 const marker=ui.mainTips.get(r.id)?.refs.some(t=>t.ref===ref)
 const kind=ref===d.left.ref?(ui.focused||ref===d.head.ref?'head':'left'):
   marker||ref===d.base.ref?'base':!ui.focused&&ref===d.head.ref?'head':''
 const symbol=kind==='head'?'current':remote(ref)?'cloud':ref.startsWith('refs/tags/')?'tag':'branch'
 return '<span class="rail-tag '+kind+'" data-ref="'+esc(ref)+'">'+icon(symbol)+'<span dir="auto">'+railRefText(ref)+'</span></span>'
}
// Prefer a real remote label when local and remote tips coincide. This
// also keeps an offscreen jump and its on-row badge visually consistent.
function railMarkerRef(refs,except){
 return refs.find(r=>remote(r.ref)&&r.ref!==except)||refs.find(r=>r.ref!==except)
}
// The list has room for a branch and a second pointer, never a second
// node. Full local and remote names are also present in the preview.
function railBadges(tip,marker){
 const primary=marker&&railMarkerRef(marker.refs,tip?.ref)
 if(!tip)return primary?railTag(primary):''
 if(!primary)return railTag(tip)
 const shared=remote(primary.ref)&&name(primary.ref)==='origin/'+name(tip.ref)
 if(shared&&tip.ref!==ui.data.left.ref&&tip.ref!==ui.data.head.ref)return railTag(primary)
 const compact=shared&&!['main','master'].includes(name(tip.ref))
 return '<span class="rail-pair'+(compact?' same-name':'')+'">'+railTag(tip)+railTag(primary)+'</span>'
}

function installPreview(native,markers){
 const root=document.documentElement, timeline=$('timeline'), rows=$('rows')
 const card=document.createElement('aside')
 card.id='commitPreview'
 card.hidden=true
 card.setAttribute('role','dialog')
 card.setAttribute('aria-label',labelFor('提交预览','Commit preview'))
 document.body.append(card)
 Object.assign(icons,{
   current:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
   user:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M16 10a4 4 0 1 1-8 0 4 4 0 1 1 8 0M5 19a8 8 0 0 1 14 0',
   history:'M2 3v6h6M2.5 9a10 10 0 1 1 .8 7M12 6v6l4 3'
 })
 const github='<svg class="icon" aria-hidden="true" viewBox="0 0 16 16"><path fill="currentColor" d="M8 1a7 7 0 0 0-2.2 13.7c.4.1.5-.1.5-.4V13c-1.9.4-2.4-.7-2.4-.7-.3-.8-.8-1-1-1.2-.5-.3-.1-.5.3-.4.7.1 1.2.9 1.2.9.7 1.1 1.8.8 2 .6.1-.5.3-.8.5-1-1.7-.2-3.5-.8-3.5-3.6 0-.8.3-1.5.8-2-.1-.2-.4-1 .1-2 0 0 .6-.2 2.2.8a7.3 7.3 0 0 1 3.8 0c1.5-1 2.1-.8 2.1-.8.5 1 .3 1.8.1 2 .5.5.8 1.2.8 2 0 2.8-1.9 3.4-3.6 3.6.3.3.5.7.5 1.4v1.8c0 .3.2.5.5.4A7 7 0 0 0 8 1"/></svg>'
 const fullDate=new Intl.DateTimeFormat(uiLocale,{year:'numeric',month:'long',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
 const rel=new Intl.RelativeTimeFormat(uiLocale,{numeric:'always'})
 function ago(t){
   const delta=t-Date.now()/1000
   const [scale,unit]=[[31536000,'year'],[2592000,'month'],[86400,'day'],[3600,'hour'],[60,'minute'],[1,'second']].find(([n])=>Math.abs(delta)>=n)||[1,'second']
   const value=rel.format(Math.trunc(delta/scale),unit)
   return uiLocale==='en-US'?value:value.replace(/(\d)(?=[^\d,])/,'$1 ')
 }
 function render(c){
   const authors=c.coAuthors.map(a=>'<div lang="en">Co-authored-by: '+esc(a.name)+' <span class="mail">'+esc(a.email)+'</span></div>').join('')
   const refs=(ui.labels.get(c.id)||[]).map(railTag).join('')
   const stats=[c.count+' file'+(c.count===1?'':'s')+' changed']
   if(c.add)stats.push('<span class="add">'+c.add+' insertion'+(c.add===1?'':'s')+'(+)</span>')
   if(c.del)stats.push('<span class="del">'+c.del+' deletion'+(c.del===1?'':'s')+'(-)</span>')
   const link=c.githubUrl?'<a href="'+esc(c.githubUrl)+'" rel="noopener noreferrer"'+(native&&!window.groveRail?'':' target="_blank"')+'>'+github+labelFor('在 GitHub 上打开','Open on GitHub')+'</a>':''
   return '<div class="preview-scroll"><section><div class="preview-by">'+icon('user')+'<b>'+esc(c.author)+'</b>, '+icon('history')+
     '<time datetime="'+new Date(c.time*1000).toISOString()+'">'+ago(c.time)+' ('+fullDate.format(c.time*1000)+')</time></div>'+
     '<div dir="auto">'+esc(c.subject||labelFor('无标题','Untitled'))+'</div>'+(c.body?'<div class="preview-body" dir="auto">'+esc(c.body)+'</div>':'')+authors+'</section>'+
     '<section lang="en">'+stats.join(', ')+'</section>'+(refs?'<section class="preview-refs">'+refs+'</section>':'')+
     '<footer><button aria-label="'+labelFor('复制完整提交 ID','Copy full commit ID')+'">'+icon('copy')+'<span role="status">'+c.id.slice(0,7)+'</span></button>'+link+'</footer></div>'
 }
 const cache=new Map(), inFlight=new Map()
 let controller=new AbortController()
 function cancelReads(){
   close()
   controller.abort()
   inFlight.clear()
   controller=new AbortController()
 }
 let queued=null
 const panel=document.querySelector('.details')
 const summary=document.createElement('div')
 panel.prepend(summary)
 card.className='hover-card'
 summary.className='hover-card pinned-summary'
 summary.hidden=true
 let state=null, pending, leaving, restore=false, placement='', space=382, side='right'
 let docked='',pointerY=null, dismissed=null
 const inspecting=()=>main.classList.contains('inspect')
 const allowed=()=>root.dataset.grove==='list'&&!root.hasAttribute('data-dragging')&&!window.groveHidden&&!document.querySelector('dialog[open]')&&$('actions').hidden
 const selectedIndex=()=>ui.view.indexOf(ui.lookup.get(ui.selected))
 const currentRow=()=>state?.marker||$('git-row-'+state?.index)
 const ready=()=>!card.hidden
 function close(returnFocus=false,changingRow=false){
   clearTimeout(pending);clearTimeout(leaving)
   queued=null
   if(!state)return
   const owner=state.marker||timeline
   currentRow()?.removeAttribute('aria-controls')
   state=null
   if(returnFocus&&card.contains(document.activeElement)){
     restore=true;owner.focus({preventScroll:true});restore=false
   }
   if(ready()){
     card.hidden=true;card.replaceChildren()
     if(!changingRow)window.railMarkerCover?.()
     if(!inspecting()&&!changingRow){
       delete root.dataset.previewSide
       native?.postMessage({preview:false})
     }
     placement=''
     syncRegions()
   }
 }
 function frame(){
   const rail=document.body.getBoundingClientRect()
   if(!native){
     const left=rail.left,right=innerWidth-rail.right
     side=left>right?'left':'right'
     space=Math.max(left,right)
   }
   const overlay=space<200
   const width=overlay?Math.min(362,innerWidth-10):Math.min(362,space-20)
   root.dataset.previewSide=overlay?'inset':side
   if(!native){
     const x=overlay?Math.min(rail.left+5,innerWidth-width-5):side==='left'?rail.left-7-width:rail.right+7
     root.style.setProperty('--web-popup',x+'px')
   }
   return {overlay,width}
 }
 let lastRegions=''
 function syncRegions(){
   if(!native||!inspecting())return
   const regions=[panel,card].filter(el=>!el.hidden&&el.offsetHeight>0).map(el=>[el.offsetTop,el.offsetHeight])
   const key=JSON.stringify(regions)
   if(lastRegions===key)return
   lastRegions=key
   native.postMessage({detailsRegions:regions})
 }
 function reposition(){
   layout()
   syncRegions()
 }
 function layout(){
   if(inspecting()){
     const {width,overlay}=frame()
     panel.style.width=width+'px'
     if(!overlay){
       const anchor=$('git-row-'+selectedIndex())?.getBoundingClientRect()
       const mid=anchor?anchor.top+anchor.height/2:innerHeight/2
       const top=Math.max(5,Math.min(mid-(summary.hidden?80:summary.offsetHeight/2),innerHeight-panel.offsetHeight-5))
       panel.style.top=Math.round(top)+'px'
       panel.style.setProperty('--tip',Math.max(15,Math.min(panel.offsetHeight-15,mid-top))+'px')
       panel.classList.toggle('offscreen',!anchor||mid<0||mid>innerHeight)
     }else panel.style.removeProperty('top')
   }
   if(!ready()||!state)return
   const el=currentRow()
   if(!el?.isConnected||!allowed())return close()
   const matches=state.marker?ui.mainTips.has(state.id):ui.data?.commits[ui.view[state.index]]?.id===state.id
   if(!matches)return close()
   el.setAttribute('aria-controls',card.id)
   const row=el.getBoundingClientRect(),pane=timeline.getBoundingClientRect()
   if(!state.marker&&(row.bottom<=pane.top||row.top>=pane.bottom))return close()
   const mid=row.top+row.height/2
   const y=state.marker?mid:Math.max(pane.top,Math.min(pane.bottom,mid))
   const {width,overlay}=frame()
   card.style.width=width+'px'
   // An inset preview shares the timeline. Leave the hovered row,
   // project toolbar and branch controls outside it, even on a short rail.
   const ceiling=overlay?pane.top:0,floor=overlay?pane.bottom:innerHeight
   if(overlay){
     const above=Math.min(row.top,floor)-ceiling-7,below=floor-row.bottom-7
     card.style.setProperty('--card-cap',Math.max(24,Math.floor(Math.max(above,below))-2)+'px')
   }
   const h=card.offsetHeight
   let top=y-h/2
   if(overlay)top=row.bottom+h+7<=floor?row.bottom+3:row.top-h-3
   top=Math.round(Math.max(ceiling+4,Math.min(floor-h-4,top)))
   card.style.top=top+'px'
   // A footer preview keeps its button in place until dismissal.
   if(!state.marker){
     const start=timeline.scrollTop+top-pane.top
     if(overlay)window.railMarkerCover?.(Math.floor(start/height),Math.ceil((start+h)/height))
     else window.railMarkerCover?.()
   }
   card.style.setProperty('--tip',Math.max(14,Math.min(h-14,y-top-1))+'px')
   if(native&&!inspecting()&&placement!==top+':'+h){
     placement=top+':'+h
     native.postMessage({preview:true,top,height:h})
   }
 }
 window.railPreviewSide=(direction,width)=>{
   side=direction;space=width
   root.dataset.nativeEdge=direction
   reposition()
 }
 function remember(c){
   let add=0,del=0
   for(const f of c.files){add+=f.add;del+=f.del}
   const {id,author,subject,coAuthors,body,time,githubUrl}=c
   const item={savedAt:Date.now(),id,author,subject,coAuthors,body,time,githubUrl,count:c.files.length,add,del}
   if(!c.range&&!c.parents.slice(1).includes(c.parent)){
     if(cache.size>=40)cache.delete(cache.keys().next().value)
     cache.set(cacheKey(c.id),item)
   }
   return item
 }
 // Immutable commit details survive unrelated ref updates. Repaint labels
 // from the live graph and bound cached stats and remote links in time.
 const cacheKey=id=>ui.repo+'/'+id
 function cached(id){
   const value=cache.get(cacheKey(id))
   if(value&&Date.now()-value.savedAt<15000)return value
 }
 function fill(container,info){
   container.innerHTML=render(info)
   const copy=container.querySelector('button')
   copy.onclick=async()=>{
     const label=copy.querySelector('span')
     try{await navigator.clipboard.writeText(info.id);label.textContent=labelFor('已复制','Copied')}
     catch{label.textContent=info.id;copy.classList.add('manual-copy');reposition()}
   }
 }
 // The pinned header and the transient preview have separate lifetimes.
 // Hovering another commit must never replace a clicked file list.
 function pin(id,range){
   close()
   docked=range?'':id
   card.id='otherPreview'
   summary.id='commitPreview'
   summary.hidden=range
   panel.classList.toggle('range',range)
   if(!range){
     const saved=cached(id), c=ui.data.commits[ui.lookup.get(id)]
     if(saved)fill(summary,saved)
     else summary.innerHTML=initial(c,id)
   }
   reposition()
   if(root.dataset.previewSide==='inset'&&!range){
     const y=selectedIndex()*height
     if(y>=0&&(y<timeline.scrollTop||y+height>timeline.scrollTop+timeline.clientHeight)){
       timeline.scrollTop=Math.max(0,y+height-timeline.clientHeight)
     }
   }
 }
 function updatePinned(c){
   if(!inspecting()||c.id!==docked||c.range)return
   fill(summary,remember(c))
   reposition()
 }
 function unpin(){
   close()
   docked=''
   summary.hidden=true
   summary.replaceChildren()
   summary.removeAttribute('id')
   card.id='commitPreview'
   delete root.dataset.previewSide
   lastRegions=''
 }
 function initial(c,id){
   if(!c)return '<div class="preview-scroll"><section>'+esc(short(id))+'</section></div>'
   return '<div class="preview-scroll"><section><div class="preview-by">'+icon('user')+'<b>'+esc(c.a)+'</b> '+
     icon('history')+ago(c.t)+' ('+fullDate.format(c.t*1000)+')</div><div>'+esc(c.s||id.slice(0,7))+'</div></section></div>'
 }
 function show(index,keyboard=false,marker=null){
   const c=ui.data?.commits[marker?ui.lookup.get(marker.dataset.tip):ui.view[index]]
   const id=marker?marker.dataset.tip:c?.id
   if(!id||!allowed()||(marker&&!ui.mainTips.has(id)))return
   if(!keyboard&&dismissed===id)return
   dismissed=null
   clearTimeout(leaving)
   if(id===docked){close();return}
   if(state?.id===id&&state.marker===marker){if(keyboard)state.keyboard=true;return}
   const changingRow=ready()
   close(false,changingRow)
   const ticket=state={index,id,keyboard,marker}
   const key=cacheKey(id), saved=cached(id)
   // Show the local subject on entry. Only the expensive Git request waits
   // for a brief pause, so moving across several rows feels instantaneous.
   if(saved)fill(card,saved)
   else card.innerHTML=initial(c,id)
   card.hidden=false
   reposition()
   if(saved||state!==ticket)return
   async function load(){
     if(ticket!==state||!allowed())return
     let reply=inFlight.get(key)
     if(!reply){
       // Reuse a pending read when the pointer returns. If Git is slow,
       // retain just the latest hovered row instead of building a backlog.
       if(inFlight.size>=2){queued=load;return}
       reply=api('details',{id,preview:true},controller.signal).finally(()=>{
         if(inFlight.get(key)!==reply)return
         inFlight.delete(key)
         const next=queued
         queued=null
         next?.()
       })
       inFlight.set(key,reply)
     }
     try{
       const data=await reply
       if(ticket!==state||!allowed())return
       fill(card,remember(data))
     }catch(e){
       if(ticket!==state||!allowed())return
       card.innerHTML=initial(c,id)+'<section role="status">'+esc(e.message)+'</section>'
     }
     reposition()
     if(ticket.focusAction)card.querySelector('button')?.focus()
   }
   pending=setTimeout(load,keyboard?0:14)
 }
 function leave(){
   clearTimeout(leaving)
   if(!state)return
   leaving=setTimeout(()=>{
     if(state?.marker?.matches(':hover,:focus-visible'))return
     if(!card.matches(':hover,:focus-within')&&!(state?.keyboard&&document.activeElement===timeline))close()
   },165)
 }
 function pointer(y){
   pointerY=y
   if(y==null){dismissed=null;leave();return}
   if(!allowed()||card.contains(document.activeElement))return
   const box=timeline.getBoundingClientRect()
   const index=Math.floor((y-box.top+timeline.scrollTop)/height)
   if(y<box.top||y>=box.bottom||index>=ui.view.length){leave();return}
   show(index)
 }
 function resume(){
   if(pointerY!=null)pointer(pointerY)
 }
 // Use the row preview for offscreen and divergent tips as well. A
 // marker can name a real commit outside the current ancestry or page.
 markers.addEventListener('pointerover',e=>{
   const button=e.target.closest('button')
   if(!button||button.contains(e.relatedTarget)||e.pointerType==='touch'||card.contains(document.activeElement))return
   pointerY=null
   show(-1,false,button)
 })
 markers.addEventListener('pointerleave',()=>{dismissed=null;leave()})
 markers.addEventListener('focusin',e=>{
   if(!restore&&e.target.matches('button:focus-visible'))show(-1,true,e.target)
 })
 markers.addEventListener('focusout',leave)
 rows.addEventListener('pointerover',e=>{
   const row=e.target.closest('[data-entry]')
   if(!row||row.contains(e.relatedTarget)||e.pointerType==='touch'||card.contains(document.activeElement))return
   pointerY=e.clientY
   show(+row.dataset.entry)
 })
 rows.addEventListener('pointermove',e=>{
   if(e.pointerType!=='touch')pointer(e.clientY)
 })
 rows.addEventListener('pointerleave',()=>pointer(null))
 card.addEventListener('pointerenter',()=>clearTimeout(leaving))
 card.addEventListener('pointerleave',leave)
 card.addEventListener('focusout',leave)
 timeline.addEventListener('scroll',()=>{
   if(state?.keyboard)return
   close();dismissed=null
   requestAnimationFrame(resume)
 })
 timeline.addEventListener('focus',()=>{if(!restore&&!inspecting()&&timeline.matches(':focus-visible'))show(selectedIndex(),true)})
 timeline.addEventListener('blur',leave)
 window.addEventListener('resize',reposition)
 const observer=new ResizeObserver(reposition)
 observer.observe(card);observer.observe(panel)
 document.addEventListener('pointerdown',e=>{if(!card.contains(e.target)&&!rows.contains(e.target)&&!markers.contains(e.target))close()},true)
 document.addEventListener('focusin',e=>{if(e.target!==timeline&&!card.contains(e.target)&&!markers.contains(e.target))close()})
 document.addEventListener('keydown',e=>{
   if(!allowed())return
   const inCard=card.contains(e.target)
   if(e.key==='Escape'&&state){
     dismissed=state.id;e.stopImmediatePropagation();e.preventDefault();close(true);return
   }
   if(e.key==='Tab'&&state){
     if(e.target===(state.marker||timeline)&&!e.shiftKey){
       e.preventDefault();state.focusAction=true;card.querySelector('button')?.focus()
     }else if(inCard&&e.shiftKey&&e.target===card.querySelector('button')){
       e.preventDefault();restore=true;(state.marker||timeline).focus({preventScroll:true});restore=false
     }
     return
   }
   if(inCard){e.stopImmediatePropagation();return}
   if(inspecting())return
   if(e.target!==timeline&&e.target!==document.body)return
   const last=selectedIndex()
   const n=({ArrowDown:last+1,ArrowUp:last-1,Home:0,End:ui.view.length-1})[e.key]
   if(n==null||!ui.view.length)return
   e.preventDefault();e.stopImmediatePropagation()
   const index=Math.min(ui.view.length-1,Math.max(n,0))
   close()
   ui.selected=ui.data.commits[ui.view[index]].id
   const y=index*height
   if(y<timeline.scrollTop)timeline.scrollTop=y
   else if(y+height>timeline.scrollTop+timeline.clientHeight)timeline.scrollTop=y+height-timeline.clientHeight
   draw();timeline.focus({preventScroll:true});show(index,true)
 },true)
 return {close,cancelReads,reposition,leave,ready,pointer,resume,pin,unpin,updatePinned}
}
