'use strict'
// Only primitive window commands cross the isolated renderer boundary. Git
// requests stay on the authenticated loopback connection used by the Mac app.
const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('groveRail',{
  postMessage:value=>ipcRenderer.send('grove:panel',value),
  listen(fn){
    ipcRenderer.on('grove:placement',(_event,data)=>fn(data))
    ipcRenderer.send('grove:panel',{ready:true})
  }
})
