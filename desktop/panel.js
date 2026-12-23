'use strict'
const {BrowserWindow,Menu,Tray,app,screen,ipcMain,nativeImage,Notification}=require('electron')
const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const fs=require('node:fs')
const path=require('node:path')
const {fit,floating,drop,layout,shape,overlaps}=require('./space')
const {agentProject,agentRoots,enableBridge}=require('./core/server')
const {createFollower}=require('./core/follow')
const {createLookup}=require('./core/agent-sources')
const states=['auto','left','right','free']
const rect=r=>[r.x,r.y,r.width,r.height].every(Number.isFinite)&&r.width>0&&r.height>0
function logical(r){
  if(!r||!rect(r))return null
  const p=screen.screenToDipPoint({x:r.x,y:r.y})
  const q=screen.screenToDipPoint({x:r.x+r.width-1,y:r.y+r.height-1})
  return {x:p.x,y:p.y,width:q.x-p.x+1,height:q.y-p.y+1,active:r.active===true}
}
function attach(win,testing,t,fixture){
  const file=path.join(app.getPath('userData'),'position.json')
  let preference={}
  if(!testing)try{preference=JSON.parse(fs.readFileSync(file,'utf8'))||{}}catch{}
  let dock=states.includes(preference.dock)?preference.dock:'auto'
  let origin=preference.origin
  if(!origin||![origin.x,origin.y].every(Number.isFinite))origin=null
  let helper,watchdog,tray,guide,drag,host=null,space,position,closed=false
  let mode='line',preview=null,regions=[],lastState='',lastShape='',hidden=true
  let ready=false,measured=false,hasAgent=false,noRoom=false,closePreview
  let picking=false,initial=true,blurTimer,settleTimer,corrected='',clip=[]
  const screens=()=>screen.getAllDisplays().map(d=>d.workArea)
  const send=data=>{if(ready&&!closed)win.webContents.send('grove:placement',data)}
  let context,terminal=false,terminalSelected=false
  const home=app.getPath('userData')
  const folder=path.join(home,'projects')
  const follower=createFollower({folder,project:agentProject,
    lookup:createLookup({...(testing?{home,userData:home}:{}),projects:agentRoots}),
    emit(value){
      context=value
      terminalSelected=value.kind==='chat'&&['codex','claude-code'].includes(value.source)
      send({context})
      if(terminal)draw()
    }})
  const stopBridge=testing?()=>{}:enableBridge(folder,event=>follower.report(event))
  const explain=()=>t('Leave space beside the agent window.','请在 Agent 窗口旁留出空间。')
  function hide(){
    if(!hidden) {hidden=true;send({active:false});win.hide()}
    lastState=''
  }
  function draw(){
    if(closed||!ready||!measured||drag)return
    if(terminal&&!terminalSelected&&dock!=='free'&&!picking&&!win.isFocused())return hide()
    // Keep a first launch usable even before an agent starts. This temporary
    // float never overwrites an explicit docking preference.
    const first=!host&&!hasAgent
    const welcome=initial&&mode==='dialog'
    if(dock!=='free'&&!first&&!welcome&&!picking&&!blurTimer&&!win.isFocused()&&!host?.active)return hide()
    const float=dock==='free'||!host
    const displays=screens()
    space=float?floating(host,displays,origin):fit(host,displays,dock)||fit(host,displays)
    if(!space){
      if(!noRoom&&!testing&&Notification.isSupported()){
        new Notification({title:'Git Grove',body:explain(),silent:true}).show()
      }
      noRoom=true
      return hide()
    }
    noRoom=false
    position=layout(space,mode,!!preview)
    const {frame,edge,extra,side}=position
    if(overlaps(frame,host))return hide()
    const state={active:true,dock:float?'free':dock,side,edge,extra}
    const key=JSON.stringify(state)
    if(key!==lastState){lastState=key;send(state)}
    const old=win.getBounds()
    const resized=old.width!==frame.width||old.height!==frame.height
    if(resized||old.x!==frame.x||old.y!==frame.y)win.setBounds(frame,false)
    const hits=mode==='details'?regions:preview?[preview]:[]
    const mask=JSON.stringify([position.mode,frame.width,frame.height,edge,hits])
    if(resized||mask!==lastShape){
      clip=shape(position,hits)
      win.setShape(clip)
      lastShape=mask
    }
    if(hidden){
      hidden=false
      if(welcome&&host&&!host.active)win.show()
      else win.showInactive()
    }
    initial=false
  }
  // The native tracker may report the newly focused agent one sample after
  // Electron reports blur. Keep the current preview alive across that handoff.
  function cancelBlur(){
    clearTimeout(blurTimer)
    blurTimer=null
  }
  function checkFocus(){
    cancelBlur()
    if(!closed&&!picking)blurTimer=setTimeout(()=>{blurTimer=null;draw()},110)
  }
  function setPicking(value){
    picking=value
    if(value)cancelBlur()
    else checkFocus()
  }
  // Some window managers allow native dragging/resizing even on frameless
  // windows. Correct once per target if the WM clamps or rejects our request.
  function settle(){
    clearTimeout(settleTimer)
    if(closed||hidden||drag)return
    settleTimer=setTimeout(()=>{
      if(closed||hidden||drag||!position)return
      const target=position.frame,actual=win.getBounds()
      if(['x','y','width','height'].every(k=>Math.abs(target[k]-actual[k])<=1)){
        corrected=''
        return
      }
      const key=JSON.stringify(target)
      if(corrected===key)return
      corrected=key
      draw()
    },60)
  }
  function save(){
    if(!testing)fs.writeFileSync(file,JSON.stringify({dock,origin}),{mode:0o600})
  }
  function choose(value,point){
    if(!states.includes(value))return
    if(host&&(value==='left'||value==='right')&&!fit(host,screens(),value)){
      send({error:explain()})
      return
    }
    if(value==='free')origin=point||space?.anchor||origin
    dock=value
    if(dock==='free'&&mode==='line')mode='list'
    lastState=''
    try{save()}catch{}
    draw()
  }
  function outline(target){
    if(!target){guide?.hide();return}
    if(!guide){
      guide=new BrowserWindow({frame:false,show:false,focusable:false,skipTaskbar:true,
        alwaysOnTop:true,hasShadow:false,backgroundColor:'#1985ff',webPreferences:{sandbox:true}})
      guide.setIgnoreMouseEvents(true)
    }
    const {width:w,height:h}=target
    guide.setBounds(target)
    guide.setShape([{x:0,y:0,width:w,height:2},{x:0,y:h-2,width:w,height:2},
      {x:0,y:2,width:2,height:h-4},{x:w-2,y:2,width:2,height:h-4}])
    if(!guide.isVisible())guide.showInactive()
  }
  function gesture(point){
    if(!position||![point.x,point.y].every(Number.isFinite))return
    if(point.drag==='start'){
      drag={x:point.x,y:point.y,anchor:space.anchor,mode:space.side==='free'?'free':dock}
      return
    }
    if(!drag)return
    const x=point.x-drag.x,y=point.y-drag.y
    const target=drop(host,screens(),drag.mode,{x:drag.anchor.x+x,y:drag.anchor.y+y},point)
    if(point.drag==='move'){outline(target?.anchor);return}
    drag=null
    outline(null)
    if(point.drag==='drop'&&target&&Math.hypot(x,y)>=4)choose(target.side,target.anchor)
    else{
      if(!target)send({error:explain()})
      draw()
    }
  }
  function receive(event,msg){
    if(closed||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame)return
    if(['line','list','details','dialog','diff'].includes(msg)){
      clearTimeout(closePreview)
      mode=msg
      if(mode!=='list')preview=null
      // A modal temporarily replaces the details mask. Unchanged regions
      // are deduplicated by the renderer and will not be sent again on close.
      if(mode==='line'||mode==='list')regions=[]
    }else if(msg?.ready===true){ready=true;lastState='';if(context)send({context})}
    else if(msg?.follow){follower.command(msg).catch(()=>{});return}
    else if(msg?.dock)return choose(msg.dock)
    else if(msg?.drag)return gesture(msg)
    else if(Array.isArray(msg?.detailsRegions)){
      regions=msg.detailsRegions.slice(0,2).filter(r=>Array.isArray(r)&&r.length===2&&r.every(Number.isFinite)&&r[1]>0)
    }else if(mode==='list'&&typeof msg?.preview==='boolean'){
      clearTimeout(closePreview)
      if(!msg.preview){
        closePreview=setTimeout(()=>{preview=null;draw()},35)
        return
      }
      if(!Number.isFinite(msg.top)||!Number.isFinite(msg.height)||msg.height<=0)return
      preview=[msg.top,msg.height]
    }else return
    draw()
  }
  function watch(){
    if(closed)return
    const exe=path.join(process.resourcesPath,'host',process.platform==='win32'?'grove-host.exe':'grove-host')
    const args=testing?['--test-pid',String(process.pid)]:[]
    if(testing&&process.platform==='win32'){
      args.push(fixture.getNativeWindowHandle().readBigUInt64LE().toString())
      console.log('Fixture visibility',fixture.isVisible(),fixture.isMinimized())
    }
    const child=helper=spawn(exe,args,
      {stdio:['ignore','pipe',testing?'inherit':'ignore'],windowsHide:true})
    child.on('error',error=>{if(testing)console.error('Host tracker error',error.code)})
    createInterface({input:child.stdout}).on('line',line=>{
      if(closed||child!==helper)return
      let frame
      try{frame=JSON.parse(line);host=logical(frame)}catch{return}
      const title=Buffer.from(frame?.label||'','hex').toString('utf8')
      terminal=frame?.app==='terminal'
      // A click on our own menu must not discard its current binding.
      if((host?.active||!win.isFocused())&&(!testing||title.startsWith('Git Grove Test Agent · '))){
        Promise.resolve(follower.focus(host?.active?{app:frame.app,window:frame.window,pid:frame.pid,title}:null)).catch(()=>{})
      }
      if(host)hasAgent=true
      if(host?.active)cancelBlur()
      measured=true
      draw()
    })
    child.on('close',(code,signal)=>{
      if(closed||child!==helper)return
      if(testing)console.error('Host tracker stopped',code,signal)
      measured=true;host=null;follower.focus(null)
      draw()
      watchdog=setTimeout(watch,4000)
    })
  }
  function show(){
    if(closed)return
    if(!host)hasAgent=false
    if(!space&&host&&!fit(host,screens()))return
    if(!win.isVisible()&&!host)draw()
    if(host&&!host.active&&!win.isVisible()){
      host={...host,active:true}
      draw()
      host.active=false
    }
    if(win.isVisible()){win.show();win.focus()}
  }
  function shutdown(){
    if(closed)return
    closed=true;stopBridge();follower.close()
    clearTimeout(watchdog);clearTimeout(closePreview);clearTimeout(settleTimer);cancelBlur()
    ipcMain.removeListener('grove:panel',receive)
    for(const event of changes)screen.removeListener(event,draw)
    helper?.kill()
    guide?.destroy();tray?.destroy()
  }
  const changes=['display-added','display-removed','display-metrics-changed']
  for(const event of changes)screen.on(event,draw)
  ipcMain.on('grove:panel',receive)
  win.on('closed',shutdown)
  win.on('focus',cancelBlur)
  win.on('blur',checkFocus)
  win.on('will-resize',event=>event.preventDefault())
  win.on('will-move',event=>event.preventDefault())
  win.on('move',settle)
  win.on('resize',settle)
  if(!testing){
    const icon=nativeImage.createFromPath(path.join(__dirname,'core/web/icon.png')).resize({width:24})
    tray=new Tray(icon)
    tray.setToolTip('Git Grove')
    tray.setContextMenu(Menu.buildFromTemplate([
      {label:t('Choose Git Project…','选择 Git 项目…'),click:()=>{show();send({openProject:true})}},
      ...states.map((value,i)=>({label:[t('Dock automatically','自动吸附'),t('Dock left','左侧吸附'),t('Dock right','右侧吸附'),t('Float','不吸附')][i],
        click:()=>{choose(value);show()}})),
      {type:'separator'},{label:t('Quit Git Grove','退出 Git Grove'),click:()=>app.quit()}
    ]))
    tray.on('click',show)
  }
  watch()
  return {show,shutdown,setPicking,get host(){return host},get position(){return position},get dock(){return dock},get clip(){return clip}}
}
module.exports={attach}
