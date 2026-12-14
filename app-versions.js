(()=>{
'use strict';
const releases={community:'公开版',management:'管理版',origins:'域名设置'};
const packages={community:'com.tianxiao',management:'com.tianxiao.admin'};
const endpoint='/api/admin/app-updates';
const domainFields=[['site','主站'],['api','主接口'],['alternate','备用接口'],['image','图床']];

// Read the binary AndroidManifest.xml from the chosen APK in the browser.
async function apkInfo(buffer){
 const dv=new DataView(buffer),u16=i=>dv.getUint16(i,true),u32=i=>dv.getUint32(i,true);
 let end=dv.byteLength-22;
 while(end>=0&&end>=dv.byteLength-65557&&u32(end)!==0x06054b50)end--;
 if(end<0||u32(end)!==0x06054b50)throw Error('安装包不是完整的 APK');
 let at=u32(end+16);
 for(let i=0;i<u16(end+10)&&u32(at)===0x02014b50;i++){
  const n=u16(at+28),path=new TextDecoder().decode(new Uint8Array(buffer,at+46,n));
  if(path==='AndroidManifest.xml'){
   const offset=u32(at+42),start=offset+30+u16(offset+26)+u16(offset+28);
   if(u32(offset)!==0x04034b50||u32(at+24)>1024*1024)throw Error('安装包清单异常');
   let bytes=buffer.slice(start,start+u32(at+20));
   if(u16(at+10)===8){
    const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const reader=stream.getReader(),chunks=[];let total=0;
    for(;;){const {value,done}=await reader.read();if(done)break;
     if((total+=value.length)>1048576){await reader.cancel();throw Error('清单过大')}chunks.push(value)}
    bytes=await new Blob(chunks).arrayBuffer();
   }
   return manifestInfo(bytes);
  }
  at+=46+n+u16(at+30)+u16(at+32);
 }
 throw Error('没有找到安装包清单');
}
function manifestInfo(bytes){
 const dv=new DataView(bytes),u16=i=>dv.getUint16(i,true),u32=i=>dv.getUint32(i,true);
 let pool=0;
 const string=i=>{
  if(i>=u32(pool+8))return '';
  let p=pool+u32(pool+20)+u32(pool+u16(pool+2)+4*i);
  if(u32(pool+16)&256){
   function len(){const b=dv.getUint8(p++);return b&128?((b&127)<<8)|dv.getUint8(p++):b}
   len();const n=len();return new TextDecoder().decode(new Uint8Array(bytes,p,n));
  }
  let n=u16(p);p+=2;if(n&32768){n=((n&32767)<<16)|u16(p);p+=2}
  return new TextDecoder('utf-16le').decode(new Uint8Array(bytes,p,n*2));
 };
 for(let p=u16(2);p+8<=bytes.byteLength;){
  const size=u32(p+4);if(size<8||p+size>bytes.byteLength)break;
  if(u16(p)===1)pool=p;
  if(u16(p)===258&&pool&&string(u32(p+20))==='manifest'){
   const info=Object.create(null);
   for(let a=p+16+u16(p+24),i=0;i<u16(p+28);i++,a+=u16(p+26)){
    const key=string(u32(a+4)),v=u32(a+16);
    info[key]=dv.getUint8(a+15)===3?string(v):v;
   }
   if(info.package&&info.versionName&&Number.isInteger(info.versionCode))return info;
  }
  p+=size;
 }
 throw Error('未能识别 APK 版本');
}
window.openAppVersions=async function(){
 if(window.adminProfile?.role!=='owner'||!window.adminToken)return;
 const existing=document.getElementById('txVersions');if(existing)return;
 const d=document.createElement('dialog');d.id='txVersions';
 d.setAttribute('aria-labelledby','txVersionsTitle');
 d.innerHTML='<header><h2 id="txVersionsTitle">APP 版本管理</h2><button type="button" aria-label="关闭">×</button></header><nav></nav><div class="tx-scroll"><div class="tx-current"></div><form></form></div><output role="status" aria-live="polite"></output><footer><button type="button" class="tx-cancel">撤销强制更新</button><button type="button" class="tx-save">保存并发布</button></footer>';
 const $=sel=>d.querySelector(sel),form=$('form'),notice=$('output'),save=$('.tx-save'),cancel=$('.tx-cancel');
 const initial=window.adminToken;
 let config,tab='community',busy=false,dirty=false,chosen=null;
 const valid=()=>d.isConnected&&window.adminProfile?.role==='owner'&&window.adminToken===initial;
 const input=key=>form.elements.namedItem(key);
 const status=(text,err=false)=>{notice.textContent=text;notice.classList.toggle('tx-error',err)};
 const lock=on=>{busy=on;d.querySelectorAll('button,input,textarea').forEach(el=>{if(!el.closest('header'))el.disabled=on});cancel.disabled=on||!config?.[tab]?.force};
 function close(){if((!dirty||confirm('关闭后请重新打开核对保存状态。确定关闭？')))d.close()}
 $('header button').onclick=close;
 d.oncancel=e=>{e.preventDefault();close()};
 d.onclose=()=>{observer.disconnect();d.remove()};
 const observer=new MutationObserver(()=>{if(!valid()||!document.getElementById('adminDashboard'))d.close()});
 document.body.appendChild(d);d.showModal();observer.observe(document.body,{subtree:true,childList:true});
 function field(key,title,value,type='text',full=false){
  const label=document.createElement('label'),caption=document.createElement('span');
  caption.textContent=title;
  const el=document.createElement(type==='textarea'?'textarea':'input');el.name=key;
  if(type!=='textarea')el.type=type;
  if(type==='checkbox'){el.checked=!!value;label.className='tx-check';label.append(el,caption)}
  else{el.value=value??'';label.append(caption,el)}
  if(type==='number'){el.min='1';el.step='1'}
  if(full)label.classList.add('tx-full');
  form.append(label);return el;
 }
 function paint(){
  dirty=false;chosen=null;form.replaceChildren();$('nav').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.key===tab));
  $('.tx-scroll').scrollTop=0;
  const rel=config[tab];cancel.hidden=tab==='origins';
  if(tab==='origins'){
   $('.tx-current').textContent='域名变更会影响两个版本。请先配置好 HTTPS、接口、图床与人机验证。';
   for(const [key,label] of domainFields)field(key,label,rel[key],'url',true).required=true;
   save.textContent='发布域名配置';
  }else{
   save.textContent='发布'+releases[tab];
   $('.tx-current').textContent=rel?'已发布 '+rel.name+'（'+rel.code+'） · '+(rel.force?'低于 '+rel.min+' 必须更新':'可选更新'):'还没有发布版本';
   const picker=field('apk','选择 APK 自动读取版本和校验值（最多 32 MiB）','','file',true);
   picker.accept='.apk';
   field('versionName','版本名称',rel?.name).required=true;
   field('code','版本代码',rel?.code,'number').required=true;
   field('min','最低允许版本代码',rel?.min??1,'number').required=true;
   const force=field('force','低于最低版本时强制更新',rel?.force,'checkbox');
   force.onchange=()=>{
    if(force.checked&&+input('min').value<=1&&+input('code').value>1)input('min').value=input('code').value;
    status(force.checked?'低于最低版本代码的用户必须更新；填最新版本代码可要求所有旧版升级。':'用户可选择稍后更新。');
   };
   field('primary','主下载地址',rel?.primary==='stored'?'':rel?.primary,'url',true).placeholder=rel?.primary==='stored'?'已托管，留空保留当前安装包':'选择 APK 可留空，或填写 HTTPS 直链';
   field('backup','备用下载地址',rel?.backup==='stored'?'':rel?.backup,'url',true).placeholder='可选，托管包自动提供备用线路';
   field('bytes','安装包大小（字节）',rel?.bytes,'number',true).required=true;
   field('sha256','SHA-256',rel?.sha256,'text',true).required=true;
   field('notes','更新日志',rel?.notes,'textarea',true).maxLength=3000;
   picker.onchange=async()=>{
    const file=picker.files[0];chosen=null;if(!file)return;
    lock(true);status('正在读取安装包…');
    try{
     if(file.size>33554432)throw Error('安装包超过 32 MiB');
     const bytes=await file.arrayBuffer(),info=await apkInfo(bytes);
     if(info.package!==packages[tab])throw Error('包名与'+releases[tab]+'不符，请检查选择的 APK');
     const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
     chosen={file,hash,info};input('versionName').value=info.versionName;input('code').value=info.versionCode;
     input('bytes').value=file.size;input('sha256').value=hash;
     if(force.checked&&+input('min').value<=1)input('min').value=info.versionCode;
     input('primary').value='';input('backup').value='';
     status('已识别 '+info.package+'。发布时上传安装包，填写主地址则以托管包为备用。');
    }catch(e){picker.value='';status(e.message,true)}
    finally{lock(false)}
   };
  }
  status(tab==='management'?'管理版仅管理员可获取。建议使用托管，外部直链需自行设置访问限制。':'强制更新按版本代码判断，名称仅用于展示。');
  if(tab==='origins')status('保存后客户端会在下一次检查时启用新域名。');
  lock(false);
 }
 for(const key of Object.keys(releases)){
  const b=document.createElement('button');b.textContent=releases[key];b.dataset.key=key;b.type='button';
  b.onclick=()=>{if(!busy&&config&&tab!==key&&(!dirty||confirm('放弃当前修改并切换？'))){tab=key;paint()}};
  $('nav').append(b);
 }
 form.oninput=()=>dirty=true;
 async function submit(action){
  if(!valid()||busy||!config)return;
  const data={revision:config.revision,edition:tab,action};
  if(action==='save'){
   if(!form.reportValidity())return;
   const get=k=>input(k).value.trim();
   if(tab==='origins')data.origins=Object.fromEntries(domainFields.map(([k])=>[k,get(k)]));
   else{
    const stored=chosen||config[tab]?.primary==='stored'||config[tab]?.backup==='stored';
    const r=data.release={name:get('versionName'),code:+get('code'),min:+get('min'),force:input('force').checked,bytes:+get('bytes'),sha256:get('sha256').toLowerCase(),notes:get('notes'),primary:get('primary')||(stored?'stored':''),backup:get('backup')};
    if(chosen&&get('primary')){if(r.backup)return status('托管包已作为备用，请清空备用地址。',true);r.backup='stored'}
    if(!chosen&&config[tab]?.backup==='stored'&&get('primary')&&!r.backup&&config[tab].sha256===r.sha256)r.backup='stored';
    if(chosen&&(r.code!==chosen.info.versionCode||r.name!==chosen.info.versionName||r.sha256!==chosen.hash||r.bytes!==chosen.file.size))return status('安装包与版本信息不符，请重新选择文件。',true);
    if(!r.primary||r.min>r.code||!r.name||!/^[a-f0-9]{64}$/.test(r.sha256))return status('请检查安装包、最低版本和校验值。',true);
    if(r.force&&r.min===1)return status('请把最低版本代码设置为需要强制升级到的版本。',true);
   }
  }
  const description=action==='cancel'?'撤销'+releases[tab]+'的强制更新，保留可选更新？':tab==='origins'?'确认切换两个版本使用的域名？':
   '发布'+releases[tab]+' '+data.release.name+'？'+(data.release.force?'低于版本代码 '+data.release.min+' 的用户将无法跳过。':'用户可选择稍后更新。');
  if(!confirm(description))return;
  lock(true);
  try{
   if(chosen&&action==='save'){
    status('正在上传并校验安装包…');
    const res=await fetch(WORKER_BASE+'/api/app-updates/apk?edition='+tab,{method:'POST',body:chosen.file,redirect:'error',headers:{Authorization:'Bearer '+initial,'Content-Type':'application/octet-stream'}});
    const receipt=await res.json();if(!res.ok||receipt.sha256!==chosen.hash||receipt.bytes!==chosen.file.size)throw Error(receipt.error||'安装包校验失败');
   }
   if(!valid())return;
   status('正在签署并保存…');
   const reply=await adminRequest(endpoint,{method:'POST',body:JSON.stringify(data)});
   config=reply.config;paint();status(action==='cancel'?'强制更新已撤销':'已发布，客户端下次检查时生效。');
  }catch(e){status(e.message+'。请重新打开面板核对结果。',true)}
  finally{lock(false)}
 }
 form.onsubmit=e=>{e.preventDefault();submit('save')};save.onclick=()=>submit('save');cancel.onclick=()=>submit('cancel');
 lock(true);status('正在读取版本…');
 try{const response=await adminRequest(endpoint);config=response.config;paint();if(!response.configured){lock(true);status('尚未配置签名密钥',true)}}
 catch(e){status(e.message,true)}
};
})();
