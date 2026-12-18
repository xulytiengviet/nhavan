const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('nhavan',{
  invoke:(name,value)=>ipcRenderer.invoke('nv:invoke',name,value),
  subscribe:callback=>{const listener=(_event,msg)=>callback(msg);ipcRenderer.on('nv:event',listener);return()=>ipcRenderer.removeListener('nv:event',listener)}
})
