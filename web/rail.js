'use strict'
;(()=>{
 const desktop=window.groveRail
 const native=desktop||window.webkit?.messageHandlers?.gitGrove
 const isPanel=location.pathname==='/rail'||new URLSearchParams(location.search).has('rail')
 if(!isPanel)return
 const root=document.documentElement
 const stage=()=>root.dataset.grove
 let pinned=false,enterTimer,leaveTimer,stageWidth='',hovered=false,focusTimer
 let dock='auto',dragging=false,overGrip=false
 const free=()=>dock==='free'
 const notify=mode=>{
   if(mode===stageWidth)return
   stageWidth=mode
   if(native)native.postMessage(mode)
   else if(window.grove?.mode)window.grove.mode(mode)
 }
 function sizing(){
   if($('diff').open)notify('diff')
   else if(document.querySelector('dialog[open]'))notify('dialog')
   else if(main.classList.contains('inspect'))notify('details')
   else notify(stage())
 }
 function change(mode){
   if(stage()===mode||mode==='line'&&free())return
   window.grovePreview?.close()
   const prev=$('timeline').scrollTop/height
   root.dataset.grove=mode
   height=24
   root.style.setProperty('--height',height+'px')
   if(ui.view.length)$('rows').style.height=height*ui.view.length+'px'
   $('timeline').scrollTop=Math.round(prev*height)
   if(!native)placeWeb()
   sizing();draw();redraw()
   if(mode==='list')window.grovePreview?.resume()
 }
 function cancelEnter(){
   clearTimeout(enterTimer)
   enterTimer=undefined
 }
 function fold(){
   if(free()||dragging)return
   menu.hidden=true
   cancelEnter();clearTimeout(leaveTimer)
   pinned=false;pinStyle()
   if(main.classList.contains('inspect'))$('back').click()
   change('line')
 }
 function pinStyle(){
   $('stick').setAttribute('aria-pressed',String(pinned))
   $('stick').title=pinned?labelFor('取消固定','Unpin'):labelFor('固定展开','Keep open')
 }
 function startHover(){
   hovered=true;clearTimeout(focusTimer);clearTimeout(leaveTimer)
   // AppKit and the DOM can both announce entry. Keep the first deadline.
   if(stage()==='line'&&!overGrip&&!dragging&&enterTimer===undefined){
     enterTimer=setTimeout(()=>{
       enterTimer=undefined
       if(hovered&&!overGrip&&!dragging&&!window.groveHidden)change('list')
     },0)
   }
 }
 function endHover(){
   hovered=false;cancelEnter();clearTimeout(leaveTimer)
   window.grovePreview?.leave()
   if(dragging||free()||pinned||stage()!=='list'||main.classList.contains('inspect')||document.querySelector('dialog[open]'))return
   leaveTimer=setTimeout(()=>{
     if(!pinned&&!main.classList.contains('inspect')&&!document.querySelector('dialog[open]')&&!$('commitPreview').matches(':focus-within')&&!$('timeline').matches(':focus-visible'))fold()
   },300)
 }
 const handle='<svg class="grip" aria-hidden="true" viewBox="0 0 14 20" width="14" height="20" fill="currentColor">'+[4,10,16].map(y=>'<circle cx="4" cy="'+y+'" r="1.35"/><circle cx="10" cy="'+y+'" r="1.35"/>').join('')+'</svg>'
 const brand='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke-linecap="round" stroke-width="2"><path stroke="currentColor" d="M7 5v14m0-5c0-4 10-1 10-8"/><circle fill="currentColor" cx="7" cy="5" r="2.6"/><circle cx="7" cy="18" fill="currentColor" r="2.6"/><circle cx="17" cy="6" fill="var(--g2)" r="3"/></svg>'
 const pin='<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m14 4 6 6m-5-5-6 4-3-.6-2 2L14 20l2-2-.6-3 4-6M4 20l5-5"/></svg>'
 const dots='<svg class="icon" viewBox="0 0 24 24" fill="currentColor"><circle cx="5" cy="12" r="1.65"/><circle cx="12" cy="12" r="1.65"/><circle cx="19" cy="12" r="1.65"/></svg>'
 $('repo').insertAdjacentHTML('beforebegin','<button id="sprig" aria-label="'+labelFor('拖动位置或选择吸附方式','Drag or choose docking')+'" title="'+labelFor('拖动换边，点按选择吸附方式','Drag to change sides, click to choose docking')+'" aria-controls="actions">'+brand+handle+'</button>')
 $('repo').insertAdjacentHTML('afterend','<div class="railTools"><button class="tool" id="railMenu" title="'+labelFor('更多操作','More actions')+'" aria-label="'+labelFor('更多操作','More actions')+'">'+dots+'</button><button class="tool" id="stick">'+pin+'</button><button class="tool" id="fold" title="'+labelFor('收成一条线','Collapse to graph')+'" aria-label="'+labelFor('收起','Collapse')+'">'+icon('forward')+'</button></div>')
 document.body.insertAdjacentHTML('beforeend','<div id="actions" hidden></div>')
 $('actions').append($('fetchControl'))
 for(const id of ['live','refresh','browser','theme','help']){
   const b=$(id)
   $('actions').append(b)
   const label={refresh:labelFor('立即刷新','Refresh'),theme:labelFor('切换主题','Switch theme'),browser:labelFor('复制浏览器链接','Copy link'),help:labelFor('使用说明','Help')}[id]
   if(label)b.insertAdjacentText('beforeend',label)
   b.addEventListener('click',()=>{$('actions').hidden=true})
 }
 window.railPointer=y=>{
   if(dragging)return
   const wasGrip=overGrip
   overGrip=y!=null&&y>=0&&y<32
   if(overGrip)cancelEnter()
   else if(wasGrip&&y!=null&&stage()==='line')startHover()
   window.grovePreview.pointer(y)
 }
 window.railDrag=active=>{
   dragging=active
   root.toggleAttribute('data-dragging',active)
   cancelEnter();clearTimeout(leaveTimer);clearTimeout(focusTimer)
   if(active){window.grovePreview.close();$('actions').hidden=true}
   else overGrip=false
 }
 $('timeline').addEventListener('pointerenter',e=>{
   if(e.pointerType==='touch')return
   window.railPointer(e.clientY)
   if(stage()==='line')startHover()
 })
 $('back').innerHTML=icon('x')
 $('back').title=labelFor('关闭详情','Close details')
 $('back').setAttribute('aria-label',labelFor('关闭详情','Close details'))
 $('railMenu').before($('range'),$('searchBtn'))
 $('fold').innerHTML=icon('back')
 const panel=document.querySelector('.history'), status=document.querySelector('.status')
 const branches=document.createElement('button')
 branches.id='branchBar'
 branches.setAttribute('aria-expanded','false')
 branches.title=labelFor('选择分支与筛选范围','Choose branches and filters')
 status.prepend(branches)
 const markers=document.createElement('div')
 markers.id='mainRefs'
 $('more').before(markers)
 window.grovePreview=installPreview(native,markers)
 let lastMarkers='',first=0,end=0,coveredFrom=0,coveredTo=0
 window.railMarkers=(start=0,stop=0)=>{
   first=start;end=stop
   paintMarkers()
 }
 window.railMarkerCover=(start=0,stop=0)=>{
   if(start===coveredFrom&&stop===coveredTo)return
   coveredFrom=start;coveredTo=stop
   paintMarkers()
 }
 function paintMarkers(){
   // Offscreen and divergent tips stay reachable without inserting a
   // fake graph row, changing branches or walking unrelated history.
   // Keep a jump stable under the pointer when moving from the preview
   // to the footer. Dismissing the preview must not eat the click.
   const held=markers.querySelector('button:is(:hover,:focus)')?.dataset.tip
   let html=''
   for(const {id,refs,position} of ui.mainTips.values()){
     const inside=position>=first&&position<end
     if(inside&&id!==held&&(position<coveredFrom||position>=coveredTo))continue
     const r=railMarkerRef(refs,ui.data.left.ref)
     if(!r)continue
     const label=refs.map(t=>name(t.ref)).join(' · ')+' · '+short(id)
     const action=position<0?labelFor('查看提交 ','Show commit '):labelFor('定位提交 ','Go to commit ')
     const title=esc(action+label)
     html+='<button data-tip="'+id+'" data-ref="'+esc(r.ref)+'" aria-haspopup="dialog" aria-label="'+title+'">'+
       icon(remote(r.ref)?'cloud':'branch')+'<span>'+railRefText(r.ref)+'</span>'+
       (position<0||inside?'':icon(position<first?'up':'down'))+'</button>'
   }
   if(html===lastMarkers)return
   markers.innerHTML=lastMarkers=html
 }
 markers.addEventListener('pointerleave',paintMarkers)
 markers.addEventListener('focusout',()=>queueMicrotask(paintMarkers))
 markers.onclick=e=>{
   const id=e.target.closest('button')?.dataset.tip
   if(id&&ui.mainTips.has(id))select(id)
 }
 branches.onclick=()=>{
   const open=panel.classList.toggle('show-refs')
   branches.setAttribute('aria-expanded',String(open))
 }
 // The native panel owns screen coordinates. In a browser the same grip moves
 // the rail within its viewport and the popup takes the wider side.
 const grip=$('sprig'), menu=$('actions')
 grip.addEventListener('pointerenter',()=>{overGrip=true;cancelEnter()})
 grip.addEventListener('pointerleave',()=>{overGrip=false})
 const options={auto:labelFor('自动吸附','Auto'),free:labelFor('不吸附','Float'),left:labelFor('左侧吸附','Dock left'),right:labelFor('右侧吸附','Dock right')}
 const choices=document.createElement('div')
 choices.id='dockOptions'
 choices.setAttribute('role','group')
 choices.setAttribute('aria-label',labelFor('窗口吸附方式','Docking'))
 menu.prepend(choices)
 for(const [mode,label] of Object.entries(options)){
   const b=document.createElement('button')
   b.dataset.dockOption=mode;b.textContent=label
   b.onclick=()=>{
     menu.hidden=true
     if(native)native.postMessage({dock:mode})
     else {save('dock',mode);window.railDock(mode)}
   }
   choices.append(b)
 }
 let webX=0
 function placeWeb(){
   const max=Math.max(0,innerWidth-(stage()==='line'?38:209))
   webX=dragging||free()?Math.min(max,Math.max(0,webX)):dock==='right'?max:0
   root.style.setProperty('--web-left',webX+'px')
   root.dataset.webDock=dock
   window.grovePreview.reposition()
 }
 window.railDock=(mode,actual=mode)=>{
   if(!Object.hasOwn(options,mode))return
   dock=mode
   root.dataset.dock=mode;root.dataset.actualSide=actual
   for(const b of choices.children)b.setAttribute('aria-pressed',String(b.dataset.dockOption===mode))
   if(free()){
     cancelEnter();clearTimeout(leaveTimer);clearTimeout(focusTimer)
     change('list')
   }
   $('fold').hidden=$('stick').hidden=free()
   $('fold').innerHTML=icon(actual==='left'?'forward':'back')
   grip.setAttribute('aria-label',free()?labelFor('拖动位置，当前不吸附','Drag to move · Floating'):labelFor('拖动换边，当前','Drag to switch sides · ')+options[mode])
   if(!native)placeWeb()
 }
 function toggleActions(){
   change('list')
   window.grovePreview.close()
   menu.hidden=!menu.hidden
   if(!menu.hidden)menu.scrollTop=0
   if(!menu.hidden)window.refreshFetchSettings?.()
 }
 $('railMenu').onclick=toggleActions
 $('stick').onclick=()=>{pinned=!pinned;pinStyle()}
 $('fold').onclick=fold
 let moved=false
 grip.onclick=e=>{if(!moved||!e.detail)toggleActions();moved=false}
 if(!native){
   let start=null
   grip.onpointerdown=e=>{
     if(e.button!==0)return
     moved=false
     start={x:e.clientX,y:e.clientY,left:webX}
     grip.setPointerCapture(e.pointerId)
   }
   grip.onpointermove=e=>{
     if(!start||(!moved&&Math.hypot(e.clientX-start.x,e.clientY-start.y)<4))return
     if(!moved)window.railDrag(true)
     moved=true
     webX=start.left+e.clientX-start.x
     placeWeb()
   }
   grip.onpointerup=e=>{
     if(start&&moved){
       window.railDrag(false)
       if(free())save('dockX',String(webX))
       else window.railDock(e.clientX<innerWidth/2?'left':'right')
       save('dock',dock)
     }
     start=null
   }
   grip.onpointercancel=()=>{
     if(start)webX=start.left
     start=null;moved=false;window.railDrag(false);placeWeb()
   }
   window.addEventListener('resize',placeWeb)
 }
 document.addEventListener('pointerdown',e=>{if(!e.target.closest('#actions,#railMenu,#sprig'))menu.hidden=true})
 $('timeline').insertAdjacentHTML('afterend','<div class="rail-counts"><button id="countL"></button><button id="countR"></button></div>')
 $('timeline').insertAdjacentHTML('afterend','<button id="lift" title="'+labelFor('展开提交记录','Expand history')+'" aria-label="'+labelFor('展开提交记录','Expand history')+'">'+dots+'</button>')
 $('lift').onclick=()=>change('list')
 const count=n=>n>99?'99+':String(n)
 function data(){
   const d=ui.data
   if(!d)return
   const ref=name(d.left.ref)||'HEAD'
   branches.innerHTML=icon('branch')+'<span>'+esc(ref)+'</span>'
   branches.setAttribute('aria-label',labelFor('选择分支与筛选范围，当前 ','Branches and filters · ')+ref)
   $('countL').textContent=count(d.ahead)
   $('countR').textContent=count(d.behind)
   $('countL').title=name(d.left.ref)+labelFor(' 独有 ',' · Unique commits ')+d.ahead+labelFor(' 条','')
   $('countR').title=name(d.base.ref)+labelFor(' 独有 ',' · Unique commits ')+d.behind+labelFor(' 条','')
   document.querySelector('.rail-counts').hidden=!(d.ahead||d.behind)
   grip.title=$('repoName').textContent+' · '+name(d.left.ref)+'\n'+labelFor('拖动位置，点按选择吸附方式','Drag to move, click to choose docking')
 }
 document.addEventListener('grove-data',data)
 for(const [id,val] of [['countL','left'],['countR','right']])$(id).onclick=()=>{
   change('list')
   const tab=$('tabs').querySelector('[data-tab='+val+']')
   if(tab&&ui.mode!==val)tab.click()
 }
 $('rows').addEventListener('click',()=>change('list'),true)
 $('timeline').addEventListener('click',()=>change('list'),true)
 const obs=new MutationObserver(()=>{
   if(main.classList.contains('inspect')||document.querySelector('dialog[open]')){clearTimeout(leaveTimer);window.grovePreview.close();change('list')}
   sizing()
 })
 obs.observe(main,{attributes:true,attributeFilter:['class']})
 for(const d of document.querySelectorAll('dialog'))obs.observe(d,{attributes:true,attributeFilter:['open']})
 document.addEventListener('keydown',e=>{
   if(e.key!=='Escape'||document.querySelector('dialog[open]'))return
   if(!menu.hidden){menu.hidden=true;e.stopImmediatePropagation();return}
   if(main.classList.contains('inspect'))return
   if($('queryBar').hidden)fold()
 },true)
 if(native||window.grove?.mode){
   document.documentElement.addEventListener('mouseenter',startHover)
   document.documentElement.addEventListener('mouseleave',endHover)
 }
 window.railEnter=startHover
 window.railGrip=()=>{window.railDrag(false);toggleActions()}
 window.railExit=()=>{window.railPointer(null);endHover()}
 window.railFold=fold
 window.railActive=show=>{
   window.groveHidden=!show
   if(!show){window.railPointer(null);window.grovePreview.close();hovered=false;cancelEnter();if(!pinned&&!main.classList.contains('inspect')&&!document.querySelector('dialog[open]'))fold()}
   window.groveVisibilityChanged?.()
 }
 let switchSequence=0
 if(native)installFollow(native,()=>++switchSequence)
 window.switchGroveProject=async id=>{
   const request=++switchSequence
   try{
     if(!ui.projects.some(p=>p.id===id)){
       const {project}=await api('project',{repo:id})
       if(request!==switchSequence)return
       if(!project||project.id!==id)throw Error(labelFor('无法打开项目。','Unable to open this project.'))
       if(!ui.projects.some(p=>p.id===id)){
         const group=ui.projects.some(p=>p.id===project.group)?project.group:''
         ui.projects=[...ui.projects,{...project,group}]
       }
     }
     for(const d of document.querySelectorAll('dialog[open]'))d.close()
     chooseProject(id);change('list')
     clearTimeout(focusTimer)
     focusTimer=setTimeout(()=>{if(!hovered&&!pinned&&!document.querySelector('dialog[open]')&&!main.classList.contains('inspect')&&!window.grovePreview.ready())fold()},2400)
   }catch(e){if(request===switchSequence)toast(e.message)}
 }
 pinStyle()
 change((native||window.grove?.mode||new URLSearchParams(location.search).has('compact'))?'line':'list')
 const pref=!native&&read('dock')
 if(pref==='free')webX=Number(read('dockX'))||0
 window.railDock(Object.hasOwn(options,pref)?pref:'auto')
 // Keep capture on the original grip until release. The native process shows
 // a click-through outline and moves the actual window only after the drop.
 if(desktop){
   let down
   const send=(phase,e)=>desktop.postMessage({drag:phase,x:e.screenX,y:e.screenY})
   grip.onpointerdown=e=>{
     if(e.button!==0||!e.isPrimary)return
     moved=false
     down={id:e.pointerId,x:e.screenX,y:e.screenY}
     grip.setPointerCapture(e.pointerId)
     window.railDrag(true)
     send('start',e)
   }
   grip.onpointermove=e=>{
     if(down?.id!==e.pointerId)return
     if(!moved&&Math.hypot(e.screenX-down.x,e.screenY-down.y)<4)return
     moved=true
     send('move',e)
   }
   const finish=(e,cancel)=>{
     if(down?.id!==e.pointerId)return
     if(Math.hypot(e.screenX-down.x,e.screenY-down.y)>=4)moved=true
     down=null
     send(cancel||!moved?'cancel':'drop',e)
     window.railDrag(false)
   }
   grip.onpointerup=e=>finish(e,false)
   grip.onpointercancel=grip.onlostpointercapture=e=>finish(e,true)
   desktop.listen(state=>{
     if(state.context){window.railContext(state.context);return}
     if(state.error){toast(state.error);return}
     if(state.openProject){if(!$('choices').open)openChoices('projects');return}
     if(state.active===false){window.railActive(false);return}
     window.railDock(state.dock,state.side)
     window.railPreviewSide(state.edge,state.extra)
     if(window.groveHidden)window.railActive(true)
   })
 }
 data()
})()
