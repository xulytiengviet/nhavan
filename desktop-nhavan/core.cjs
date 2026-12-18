const fs = require('node:fs/promises')
const path = require('node:path')
const {randomUUID} = require('node:crypto')
const OFFICIAL = 'https://api.deepseek.com'
function config(input) {
  const model = String(input.model || '').trim(), apiKey = String(input.apiKey || '').trim()
  if (!/^[a-zA-Z0-9_.:/-]{1,128}$/.test(model)) throw Error('Mã mô hình không hợp lệ.')
  if (!/^[a-zA-Z0-9_-]{1,512}$/.test(apiKey)) throw Error('Nhập khóa API hợp lệ.')
  const window = Number(input.contextWindow)
  if (!Number.isInteger(window) || window<16000 || window>1000000) throw Error('Cửa sổ ngữ cảnh phải từ 16.000 đến 1.000.000.')
  const role = name => ({provider:'deepseek',model:name})
  const roles = {}
  for (const key of ['architect','writer','editor']) {
    const name = String(input[key] || model).trim()
    if (!/^[a-zA-Z0-9_.:/-]{1,128}$/.test(name)) throw Error('Mã mô hình theo vai trò không hợp lệ.')
    roles[key]=role(name)
  }
  return {provider:'deepseek',model,language:'vi',style:'default',context_window:window,reasoning_effort:'off',
    providers:{deepseek:{api_key:apiKey,base_url:OFFICIAL,extra_body:{thinking:{type:'disabled'}},models:[...new Set([model,...Object.values(roles).map(r=>r.model)])].map(name=>({name,context_window:window}))}},roles,notify:{enabled:false}}
}
function projectPath(root,id) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id)) throw Error('Mã tác phẩm không hợp lệ.')
  return path.join(root,id)
}
async function atomicJSON(file,data) {
  const tmp=file+'.'+randomUUID()+'.tmp'
  try { await fs.writeFile(tmp,JSON.stringify(data,null,2),{mode:0o600,flag:'wx'});await fs.rename(tmp,file) }
  finally {await fs.rm(tmp,{force:true})}
}
async function createProject(root,title,prompt) {
  title=String(title||'').trim(); prompt=String(prompt||'').trim()
  if (!title || title.length>150 || !prompt || prompt.length>50000) throw Error('Nhập tên và ý tưởng (tối đa 50.000 ký tự).')
  const id=randomUUID(), dir=projectPath(root,id)
  await fs.mkdir(dir,{recursive:true}); const data={id,title,prompt,created:new Date().toISOString()}
  await atomicJSON(path.join(dir,'project.json'),data); return data
}
async function projects(root) {
  await fs.mkdir(root,{recursive:true});const result=[]
  for (const entry of await fs.readdir(root,{withFileTypes:true})) {
    if (!entry.isDirectory()) continue
    try {const data=JSON.parse(await fs.readFile(path.join(projectPath(root,entry.name),'project.json'),'utf8'));if(data.id===entry.name)result.push(data)}catch{}
  }
  return result.sort((a,b)=>b.created.localeCompare(a.created))
}
async function chapters(dir) {
  try {const files=await fs.readdir(path.join(dir,'chapters'),{withFileTypes:true})
    return files.filter(f=>f.isFile()&&/^\d+\.md$/.test(f.name)).map(f=>f.name).sort((a,b)=>parseInt(a)-parseInt(b))
  }catch(e){if(e.code==='ENOENT')return [];throw e}
}
async function chapter(dir,name) {
  if (!/^\d+\.md$/.test(name))throw Error('Chương không hợp lệ.')
  const file=path.join(dir,'chapters',name), stat=await fs.lstat(file)
  if (!stat.isFile()||stat.size>16*1024*1024)throw Error('Tệp chương không hợp lệ.')
  return fs.readFile(file,'utf8')
}
async function hasProgress(dir) {
  try { const data=JSON.parse(await fs.readFile(path.join(dir,'meta','progress.json'),'utf8'));return !!data }
  catch(e){ if(e.code==='ENOENT')return false;return true }
}
module.exports={hasProgress,OFFICIAL,config,projectPath,atomicJSON,createProject,projects,chapters,chapter}
