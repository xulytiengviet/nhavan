'use strict'
const $=id=>document.getElementById(id)
const api=(name,value)=>window.nhavan.invoke(name,value)
let lastChapterSignature='',project=null,snapshot={},selected='',tab='read',live='',draft='',bookChapters=[],requesting=false,sessionState='none',hasKey=false
const roleNames={coordinator:'Điều phối',architect:'Kiến trúc sư',writer:'Người viết',editor:'Biên tập viên',arbiter:'Trọng tài'}
const stateNames={running:'Đang thực hiện',idle:'Chờ',paused:'Tạm dừng',pausing:'Đang tạm dừng',completed:'Hoàn thành',done:'Đã xong'}
function toast(text){$('toast').textContent=text;$('toast').hidden=false;clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').hidden=true,7000)}
function msg(e){return String(e.message||e).replace(/^Error invoking remote method '[^']+': Error: /,'')}
function button(text,action,active){const el=document.createElement('button');el.className='item'+(active?' selected':'');el.textContent=text;el.onclick=action;return el}
function log(text){const el=document.createElement('div');el.className='log-entry';el.textContent=new Date().toLocaleTimeString('vi-VN')+' · '+text;$('log').prepend(el);while($('log').children.length>100)$('log').lastChild.remove()}
function agents(){
 const root=$('agents');root.replaceChildren()
 for(const [key,name] of Object.entries(roleNames)){const agent=(snapshot.Agents||[]).find(a=>String(a.Name).toLowerCase()===key);const el=document.createElement('div');el.className='agent'+(agent?.State==='running'?' running':'');const b=document.createElement('b');b.textContent=name;const s=document.createElement('small');s.textContent=agent?stateNames[agent.State]||'Đang xử lý':key==='coordinator'&&snapshot.IsRunning?'Đang điều phối':'Chờ';el.append(b,s);root.append(el)}
}
function update(){
 const running=snapshot.IsRunning===true, active=!!project&&!requesting
 const started=!!snapshot.RecoveryLabel||snapshot.CompletedCount>0||bookChapters.length>0||sessionState==='started'
 $('start').disabled=!(active&&hasKey&&!running&&!started)
 $('resume').disabled=!(active&&hasKey&&!running)
 $('next').disabled=!(active&&hasKey&&!running&&$('review').checked)
 $('pause').disabled=!(active&&running)
 $('steer').disabled=!(active&&hasKey&&sessionState==='started')
 for(const id of ['export','epub'])$(id).disabled=!(active&&hasKey&&bookChapters.length)
 $('folder').disabled=!project;$('newBtn').disabled=requesting
 $('doneCount').textContent=(snapshot.CompletedCount??bookChapters.length)+' chương'
 $('current').textContent=snapshot.InProgressChapter?'Chương '+snapshot.InProgressChapter:'—'
 $('tokens').textContent=snapshot.TotalInputTokens!==undefined?((snapshot.TotalInputTokens||0)+(snapshot.TotalOutputTokens||0)).toLocaleString('vi-VN'):'—'
 $('apiState').textContent=hasKey?'Đã lưu khóa API · '+(running?'Đang sáng tác':'Sẵn sàng'):'Chưa cấu hình API'
 agents()
}
function render(){const el=$('manuscript');let value=tab==='read'?draft:tab==='live'?live:(snapshot.Outline||[]).map(x=>'Chương '+x.Chapter+' — '+x.Title+'\n'+x.CoreEvent).join('\n\n');el.textContent=value||({read:'Chương truyện đã lưu sẽ xuất hiện ở đây.',live:'Luồng sáng tác sẽ xuất hiện khi tác nhân chạy.',plan:'Dàn ý sẽ xuất hiện sau khi Kiến trúc sư lập kế hoạch.'}[tab]);el.className=value?'':'empty';for(const id of ['read','plan','live'])$(id+'Tab').classList.toggle('active',id===tab)}
async function loadProjects(){const list=await api('projects');$('projects').replaceChildren(...list.map(p=>button(p.title,()=>open(p.id),project?.id===p.id)))}
async function listChapters(){if(!project)return;const id=project.id;const list=await api('chapters');if(project?.id!==id)return;bookChapters=list;const signature=project.id+'|'+selected+'|'+list.join(',');if(signature===lastChapterSignature){update();return}lastChapterSignature=signature;$('chapterCount').textContent=list.length;$('chapters').replaceChildren(...list.map(n=>button('Chương '+parseInt(n),()=>read(n),selected===n)));update()}
async function read(n){try{draft=await api('chapter',n);selected=n;tab='read';render();await listChapters()}catch(e){toast(msg(e))}}
async function open(id){
 if(requesting)return;if(snapshot.IsRunning&&!confirm('Dừng phiên hiện tại và mở tác phẩm khác?'))return
 requesting=true;update()
 try{const data=await api('open',id);project=data.project;snapshot={};sessionState=data.hasProgress?'started':'none';selected='';draft='';live='';tab='read';$('bookTitle').textContent=project.title;$('log').replaceChildren();await loadProjects();await listChapters();if(bookChapters.length)await read(bookChapters.at(-1));else render()}
 catch(e){toast(msg(e))}finally{requesting=false;update()}
}
async function act(action,extra={}){
 if(requesting)return;requesting=true;update()
 try{const value=await api('action',{action,review:$('review').checked,...extra});if(['start','resume','next'].includes(action)){sessionState='started';tab='live';render()}if(action==='export'&&value)toast('Đã xuất '+value.Chapters+' chương.');if(action==='steer')$('steerText').value='';if(action==='pause')toast('Đã gửi yêu cầu tạm dừng.');await listChapters()}
 catch(e){toast(msg(e))}finally{requesting=false;update()}
}
window.nhavan.subscribe(message=>{
 if(message.type==='snapshot'){snapshot=message.snapshot;if(snapshot.RecoveryLabel||snapshot.IsRunning||snapshot.CompletedCount)sessionState='started';if(!requesting&&typeof snapshot.AdvanceMode==='string'&&snapshot.AdvanceMode)$('review').checked=snapshot.AdvanceMode==='review';update();if(tab==='plan')render();listChapters().catch(()=>{})}
 if(message.type==='event'){const ev=message.event;const name=roleNames[String(ev.Agent).toLowerCase()]||'Hệ thống';const label={DISPATCH:'Phân công',TOOL:'Công cụ',DECISION:'Quyết định',SYSTEM:'Trạng thái',REVIEW:'Biên tập',CHECK:'Kiểm tra',ERROR:'Lỗi',CONTEXT:'Ngữ cảnh',USER:'Tác giả'}[ev.Category]||'Hoạt động';log(name+' · '+label+(ev.Failed?' · chưa thành công':'')+' — '+ev.Summary)}
 if(message.type==='clear'){live='';if(tab==='live')render()}
 if(message.type==='stream'){live=(live+message.text).slice(-120000);if(tab==='live')render()}
 if(message.type==='closed'){snapshot={};update();log('Phiên sáng tác đã đóng.')}
})
$('newBtn').onclick=()=>$('newDialog').showModal()
$('newForm').onsubmit=async e=>{e.preventDefault();try{const p=await api('create',{title:$('title').value,prompt:$('prompt').value});$('newDialog').close();e.target.reset();await loadProjects();await open(p.id)}catch(err){toast(msg(err))}}
$('settingsBtn').onclick=async()=>{try{const s=await api('settings');$('key').value='';$('key').placeholder=s.hasKey?'Đã lưu · bỏ trống để giữ nguyên':'Nhập khóa API DeepSeek';$('model').value=s.model;$('window').value=s.contextWindow;for(const id of ['architect','writer','editor'])$(id).value=s[id]||'';$('settingsHint').textContent='';$('settingsDialog').showModal()}catch(e){toast(msg(e))}}
$('settingsForm').onsubmit=async e=>{e.preventDefault();const submit=e.submitter;submit.disabled=true;$('settingsHint').textContent='Đang kiểm tra danh sách mô hình…';try{const result=await api('configure',{apiKey:$('key').value,model:$('model').value,contextWindow:$('window').value,architect:$('architect').value,writer:$('writer').value,editor:$('editor').value});hasKey=true;$('key').value='';$('settingsDialog').close();update();toast('Đã kiểm tra và lưu cấu hình. Mô hình: '+result.models.join(', '))}catch(err){$('settingsHint').textContent=msg(err)}finally{submit.disabled=false}}
$('disconnect').onclick=async()=>{try{await api('disconnect');$('settingsHint').textContent='Đã đóng phiên, có thể thay đổi cấu hình.'}catch(e){$('settingsHint').textContent=msg(e)}}
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=() => $(b.dataset.close).close())
for(const action of ['start','resume','next','pause'])$(action).onclick=()=>act(action)
$('review').onchange=()=>{if(sessionState==='started')act('review')}
$('steer').onclick=()=>{if($('steerText').value.trim())act('steer',{text:$('steerText').value})}
$('folder').onclick=()=>api('folder').catch(e=>toast(msg(e)))
$('export').onclick=()=>act('export',{format:'txt'})
$('epub').onclick=()=>act('export',{format:'epub'})
$('clearLog').onclick=()=>$('log').replaceChildren()
for(const id of ['read','plan','live'])$(id+'Tab').onclick=()=>{tab=id;render()}
;(async()=>{try{const s=await api('settings');hasKey=!!s.hasKey;await loadProjects();update();if(!hasKey)$('settingsBtn').click()}catch(e){toast(msg(e))}})()
