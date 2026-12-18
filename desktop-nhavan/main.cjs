const {app,BrowserWindow,ipcMain,safeStorage,dialog,Menu,screen,shell}=require('electron')
const {spawn}=require('node:child_process')
const readline=require('node:readline')
const path=require('node:path')
const fs=require('node:fs/promises')
const core=require('./core.cjs')
const {restoreWindowState,rememberWindowState}=require('./vendor/windowState.cjs')
let win, child, project, seq=0, pending=new Map(), secret='', busy=false, quitting=false
const root=()=>path.join(app.getPath('userData'),'tac-pham')
const settingsFile=()=>path.join(app.getPath('userData'),'api.json')
const directory=()=>core.projectPath(root(),project.id)
function send(message) {
  if (!win || win.isDestroyed())return
  // Never leak credentials to the renderer, including errors from the provider.
  const cleaned=secret?JSON.parse(JSON.stringify(message).split(secret).join('[đã ẩn]')):message
  win.webContents.send('nv:event',cleaned)
}
async function settings() {
  try {return JSON.parse(await fs.readFile(settingsFile(),'utf8'))}
  catch(e){if(e.code==='ENOENT')return {model:'deepseek-flash',contextWindow:1000000};throw e}
}
function decrypt(s) {
  if (!s.encrypted || !safeStorage.isEncryptionAvailable())throw Error('Chưa cấu hình khóa API hoặc kho khóa hệ điều hành không khả dụng.')
  return safeStorage.decryptString(Buffer.from(s.encrypted,'base64'))
}
function request(action,data={}) {
  if(!child || !child.stdin.writable)return Promise.reject(Error('Lõi sáng tác chưa kết nối.'))
  const id=++seq
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(Error('Lõi xử lý quá lâu. Kiểm tra hoạt động hoặc đóng phiên.'))}, 15*60*1000)
    pending.set(id,{resolve,reject,timer})
    child.stdin.write(JSON.stringify({id,action,...data})+'\n',err=>{if(err){clearTimeout(timer);pending.delete(id);reject(Error('Không gửi được lệnh.'))}})
  })
}
async function closeEngine() {
  const p=child;if(!p)return
  const exited=new Promise(resolve=>p.once('close',resolve))
  if(p.stdin.writable){request('close').catch(()=>{});p.stdin.end()}
  const timer=setTimeout(()=>p.kill(),12000)
  await exited;clearTimeout(timer)
}
async function ensureEngine() {
  if(child)return
  const s=await settings(); secret=decrypt(s)
  const config=core.config({...s,apiKey:secret})
  const exe=app.isPackaged?path.join(process.resourcesPath,'nhavan-engine.exe'):path.join(__dirname,'bin','nhavan-engine.exe')
  await fs.access(exe).catch(()=>{throw Error('Thiếu lõi NhaVan. Hãy cài lại bản phát hành hoặc chạy lệnh build Go.')})
  const p=spawn(exe,[],{windowsHide:true,stdio:['pipe','pipe','pipe'],shell:false})
  child=p
  p.stdin.on('error',()=>{})
  function ended(){
    if(child!==p)return
    child=null
    for(const {reject,timer} of pending.values()){clearTimeout(timer);reject(Error('Lõi sáng tác đã dừng.'))}
    pending.clear();send({type:'closed'})
  }
  p.once('error',ended);p.once('close',ended)
  // Logs are intentionally not forwarded: the upstream can emit credentials or Chinese diagnostics.
  p.stderr.resume()
  readline.createInterface({input:p.stdout,crlfDelay:Infinity}).on('line',line=>{
    try {const message=JSON.parse(line)
      if(message.type==='reply'){
        const entry=pending.get(message.id);if(!entry)return
        pending.delete(message.id);clearTimeout(entry.timer)
        if(message.error)entry.reject(Error(secret?String(message.error).split(secret).join('[đã ẩn]'):message.error))
        else entry.resolve(message.value)
      }else send(message)
    }catch{/* ignore non-protocol logs */}
  })
  try {const snap=await request('init',{directory:directory(),config});send({type:'snapshot',snapshot:snap})}
  catch(e){await closeEngine();throw e}
}
async function validateApi(input) {
  if(child || busy) throw Error('Đóng phiên sáng tác trước khi đổi cấu hình.')
  const old=await settings(), key=String(input.apiKey||'').trim()||decrypt(old)
  const cfg=core.config({...input,apiKey:key})
  let response
  try {response=await fetch(core.OFFICIAL+'/models',{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(25000)})}
  catch{throw Error('Không kết nối được DeepSeek. Kiểm tra Internet.')}
  if(!response.ok)throw Error('DeepSeek từ chối yêu cầu (HTTP '+response.status+').')
  const json=await response.json(), ids=(json.data||[]).map(m=>m.id)
  for(const m of [cfg.model,...Object.values(cfg.roles).map(r=>r.model)])if(!ids.includes(m))throw Error('Mô hình không có trong tài khoản: '+m+'; có thể chọn '+ids.join(', '))
  if(!safeStorage.isEncryptionAvailable())throw Error('Không có kho mã hóa hệ điều hành; không lưu khóa dạng văn bản.')
  const saved={model:cfg.model,contextWindow:cfg.context_window,architect:cfg.roles.architect.model,writer:cfg.roles.writer.model,editor:cfg.roles.editor.model,encrypted:safeStorage.encryptString(key).toString('base64')}
  await core.atomicJSON(settingsFile(),saved)
  return {models:ids}
}
const handlers={
  settings:async()=>{const {encrypted,...s}=await settings();return {...s,hasKey:!!encrypted}},
  configure:async input=>validateApi(input),
  projects:()=>core.projects(root()),
  create:input=>core.createProject(root(),input.title,input.prompt),
  open:async id=>{
    if(busy)throw Error('Đang gửi yêu cầu.');busy=true
    try {await closeEngine();project=(await core.projects(root())).find(p=>p.id===id);if(!project)throw Error('Không tìm thấy tác phẩm.')
      return {project,chapters:await core.chapters(directory()),hasProgress:await core.hasProgress(directory())}
    }finally{busy=false}
  },
  chapters:()=>project?core.chapters(directory()):[],
  chapter:name=>core.chapter(directory(),name),
  folder:()=>shell.openPath(directory()),
  disconnect:async()=>{if(busy)throw Error('Đang gửi yêu cầu.');await closeEngine()},
  action:async input=>{
    if(!project)throw Error('Chọn tác phẩm trước.')
    if(busy)throw Error('Đang gửi yêu cầu.')
    const {action}=input
    if(!['start','resume','next','pause','review','steer','sync','export'].includes(action))throw Error('Lệnh không hợp lệ.')
    busy=true
    try{
      if(action==='start' && await core.hasProgress(directory()))throw Error('Tác phẩm đã có tiến độ. Hãy dùng Viết tiếp để phục hồi.')
      await ensureEngine()
      if(action==='export'){
        const format=input.format==='epub'?'epub':'txt'
        const pick=await dialog.showSaveDialog(win,{title:'Xuất tác phẩm',defaultPath:'tac-pham.'+format,filters:[{name:format.toUpperCase(),extensions:[format]}]})
        if(pick.canceled)return null
        return await request('export',{path:pick.filePath})
      }
      const text=action==='start'?project.prompt:String(input.text||'').slice(0,50000)
      return await request(action,{text,review:input.review!==false})
    }finally{busy=false}
  }
}
if(!app.requestSingleInstanceLock())app.quit()
else {
  app.on('second-instance',()=>{if(win){if(win.isMinimized())win.restore();win.focus()}})
  app.whenReady().then(()=>{
    const file=path.join(app.getPath('userData'),'window-state.json'),state=restoreWindowState(file,screen)
    win=new BrowserWindow({...state.bounds,minWidth:900,minHeight:600,title:'Nhà Văn',backgroundColor:'#f8f6ef',webPreferences:{preload:path.join(__dirname,'preload.cjs'),contextIsolation:true,nodeIntegration:false,sandbox:true,navigateOnDragDrop:false}})
    rememberWindowState(win,file);if(state.maximized)win.maximize()
    Menu.setApplicationMenu(null)
    win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    win.webContents.on('will-navigate',e=>e.preventDefault())
    win.webContents.on('will-attach-webview',e=>e.preventDefault())
    win.webContents.session.setPermissionRequestHandler((_wc,_permission,callback)=>callback(false))
    ipcMain.handle('nv:invoke',async (event,name,input)=>{
      if(event.sender!==win.webContents || event.senderFrame!==event.sender.mainFrame || !Object.hasOwn(handlers,name))throw Error('Yêu cầu không được phép.')
      try{return await handlers[name](input)}catch(e){throw Error(secret?String(e.message).split(secret).join('[đã ẩn]'):e.message)}
    })
    win.on('close',e=>{if(child&&!quitting){e.preventDefault();quitting=true;closeEngine().finally(()=>win.close())}})
    win.loadFile(path.join(__dirname,'ui','index.html'))
  })
  app.on('window-all-closed',()=>app.quit())
}
