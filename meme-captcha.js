(function () {
 'use strict';
 let current = null, previousFocus = null;
 const base = 'https://api.tian-xiao.com';
 // At most one unsubmitted challenge per document. Keep the actual Image nodes:
 // the image endpoint is private/no-store, so assigning their URLs twice refetches them.
 let pending=null, inputDelay=0;
 const reserve=20000;
 function discard(kind){
  if(!pending || kind && pending.kind!==kind)return;
  const old=pending;pending=null;
  clearTimeout(old.timer);old.controller?.abort();
  for(const img of old.images||[])img.removeAttribute('src');
 }
 function lifetime(data){
  return Math.max(0,Math.min(60000,data.expiresAt-(Number.isFinite(data.serverNow)?data.serverNow:Date.now())));
 }
 function left(item){
  return item.ttl-Math.max(0,performance.now()-item.start,Date.now()-item.wall);
 }
 function warm(kind,subject,owner,request,relevant,second=false){
  if(current||document.hidden||navigator.onLine===false||navigator.connection?.saveData||!relevant())return;
  if(pending?.kind===kind&&pending.subject===subject&&pending.owner===owner){
   pending.relevant=relevant;
   return;
  }
  discard();
  const item={kind,subject,owner,relevant,start:performance.now(),wall:Date.now()};
  pending=item;
  item.promise=(async()=>{
   try{
    const data=await request(item);
    if(pending!==item&&!item.claimed)return;
    if(data?.stage!==1||data.required!==(kind==='poll'?1:2)||typeof data.id!=='string'||!data.id||
       !Number.isFinite(data.expiresAt)||!Array.isArray(data.images)||data.images.length!==4||
       data.images.some((path,i)=>path!=='/api/meme-captcha/image?id='+data.id+'&slot='+i))throw Error('题目数据无效，请重试');
    item.ttl=lifetime(data);
    if(left(item)<=reserve){if(pending===item)discard();return}
    item.data=data;
    item.images=data.images.map(path=>{
     const img=new Image();
     img.crossOrigin='anonymous';img.decoding='async';img.draggable=false;
     img.onerror=()=>{if(pending===item)discard()};
     img.src=base+path;
     img.decode?.().catch(()=>{});
     return img;
    });
    if(pending===item)item.timer=setTimeout(()=>{
     if(pending!==item)return;
     discard();
     // Only one automatic renewal while the original control is still in use.
     if(!second)warm(kind,subject,owner,request,item.relevant,true);
    },left(item)-reserve);
   }catch(error){
    item.error=error;
    if(pending===item)discard();
   }
  })();
 }
 function take(kind,subject,owner,session){
  const item=pending;
  if(!item||item.kind!==kind||item.subject!==subject||item.owner!==owner){discard();return null}
  pending=null;clearTimeout(item.timer);
  item.claimed=true;session.controller=item.controller;
  return item.promise.then(()=>{
   if(item.error)throw item.error;
   if(!item.data||left(item)<=reserve)return null;
   return {data:item.data,images:item.images,remaining:left(item)};
  });
 }
 function attach(img,button,grid,path){
  const ready=img.onload, failed=img.onerror;
  let settled=false;
  function settle(callback){
   if(settled)return;
   settled=true;img.onload=img.onerror=null;callback();
  }
  img.onload=()=>settle(ready);img.onerror=()=>settle(failed);
  button.append(img);grid.append(button);
  if(!img.hasAttribute('src'))img.src=base+path;
  else if(img.complete)settle(img.naturalWidth?ready:failed);
 }
 window.CaptchaPreparation={warm,take,discard,attach};
 window.addEventListener('pagehide',()=>{clearTimeout(inputDelay);discard()});
 function prepare(kind,subject,relevant){
  warm(kind,subject,'',item=>jsonRequest('/api/meme-captcha/new',{purpose:kind,subject},item,9000),relevant);
 }
 window.prepareDownloadCaptcha=(id,panel)=>{
  if(id&&panel)prepare('download',id,()=>panel.isConnected&&!panel.hidden&&!!panel.getClientRects().length);
 };
 function watchEmail(id,buttonId){
  const field=document.getElementById(id),button=document.getElementById(buttonId);
  if(!field||!button)return;
  const value=()=>field.value.trim().toLowerCase();
  const schedule=()=>{
   clearTimeout(inputDelay);
   const email=value();
   if(pending?.kind==='email-code'&&pending.subject!==email)discard('email-code');
   if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return;
   if(id==='regEmailInput'&&!window.isQQRegistrationEmail?.(email))return;
   inputDelay=setTimeout(()=>prepare('email-code',email,()=>value()===email&&!button.disabled&&
    document.getElementById('userModal')?.classList.contains('show')&&!!field.getClientRects().length),650);
  };
  field.addEventListener('input',schedule);
  field.addEventListener('focus',schedule);
 }
 watchEmail('regEmailInput','regSendCodeBtn');
 watchEmail('emailLoginInput','sendCodeBtn');
 function cancelled() { return Object.assign(new Error('取消'), { code: 'CANCELLED' }); }
 function init() {
  if (document.getElementById('memeCaptchaModal')) return;
  const modal = document.createElement('div'); modal.id = 'memeCaptchaModal'; modal.hidden = true;
  modal.innerHTML = '<section class="meme-captcha-box" role="dialog" aria-modal="true" aria-labelledby="memeCaptchaTitle" aria-describedby="memeCaptchaQuestion"><button type="button" class="meme-captcha-close" aria-label="关闭图片验证"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16"/></svg></button><h2 id="memeCaptchaTitle">图片验证<span id="memeCaptchaExpiry" role="timer" aria-live="off" hidden></span></h2><div id="memeCaptchaQuestion"></div><div id="memeCaptchaGrid"></div><p id="memeCaptchaMessage" role="status" aria-live="polite"></p><div class="meme-captcha-actions"><button type="button" id="memeCaptchaRetry" hidden>重试加载</button><button type="button" id="memeCaptchaRefresh">换一题</button></div></section>';
  document.body.appendChild(modal);
  modal.querySelector('.meme-captcha-close').onclick = () => close(cancelled());
  // Keep backdrop clicks inside the verification dialog; only explicit cancellation closes it.
  modal.addEventListener('click', e => e.stopPropagation());
  document.getElementById('memeCaptchaRefresh').onclick = () => current && load(current);
  document.getElementById('memeCaptchaRetry').onclick = () => current && load(current);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') current?.refreshExpiry?.(); });
  document.addEventListener('keydown', e => {
   if (!current) return;
   if (e.key === 'Escape') { e.preventDefault(); close(cancelled()); }
   if (e.key !== 'Tab') return;
   const items = [...modal.querySelectorAll('button:not(:disabled):not([hidden])')];
   if (!items.length) return;
   if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items.at(-1).focus(); }
   else if (!e.shiftKey && (document.activeElement === items.at(-1) || !modal.contains(document.activeElement))) { e.preventDefault(); items[0].focus(); }
  });
 }
 function active(session, generation) { return current === session && session.generation === generation; }
 function message(text) { const el = document.getElementById('memeCaptchaMessage'); if (el.textContent !== text) el.textContent = text; }
 function expiry(text) { const el = document.getElementById('memeCaptchaExpiry'); el.hidden = !text; if (el.textContent !== text) el.textContent = text; }
 function gridBusy(value) { document.getElementById('memeCaptchaGrid').setAttribute('aria-busy', String(value)); }
 function clearTimers(session) { for (const key of ['expiryTimer', 'imageTimer', 'resetTimer', 'cooldownTimer', 'questionTimer']) clearTimeout(session[key]); session.refreshExpiry = null; }
 function disableGrid() { document.querySelectorAll('#memeCaptchaGrid button').forEach(b => { b.disabled = true; }); }
 function showCooldown(session, seconds) {
  clearTimers(session); const generation = ++session.generation;
  session.id = null; session.busy = false; gridBusy(false); disableGrid();
  document.getElementById('memeCaptchaQuestion').textContent = '图片验证已暂停';
  const until = Date.now() + seconds * 1000;
  const refresh = document.getElementById('memeCaptchaRefresh'), retry = document.getElementById('memeCaptchaRetry');
  refresh.disabled = true; retry.hidden = true; expiry('冷却中');
  function tick() {
   if (!active(session, generation)) return;
   const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
   if (!left) { expiry(''); message('等待已结束，可以换题重试'); refresh.disabled = false; retry.hidden = false; return; }
   message('连续答错，暂停验证（剩余 ' + left + ' 秒）');
   session.cooldownTimer = setTimeout(tick, 250);
  }
  tick();
 }
 function close(error, token) {
  if (!current) return;
  const session = current; current = null; session.controller?.abort(); clearTimers(session);
  document.getElementById('memeCaptchaModal').hidden = true;
  gridBusy(false); expiry(''); document.getElementById('memeCaptchaGrid').replaceChildren();
  if (previousFocus?.isConnected) previousFocus.focus();
  error ? session.reject(error) : session.resolve(token);
 }
 async function jsonRequest(path, body, session, timeout = 18000) {
  const controller = new AbortController(); session.controller = controller;
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
   const response = await fetch(base + path, { method: 'POST', credentials: 'omit', cache: 'no-store', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: controller.signal });
   let data;
   try { data = await response.json(); }
   catch (e) {
    if (response.ok && (e.name === 'TypeError' || e.name === 'AbortError')) throw e;
    throw Object.assign(Error(response.ok ? '验证服务返回的数据不完整，请重试' : '验证服务暂不可用（HTTP ' + response.status + '）'), {status:response.status});
   }
   if (!data || typeof data !== 'object') throw Object.assign(Error('验证服务返回的数据不完整，请重试'),{status:response.status});
   if (!response.ok || !data.success) throw Object.assign(Error(data.error || '验证暂不可用，请重试'), { code: data.code, status: response.status, attemptsLeft: data.attemptsLeft, cooldownSeconds: response.status === 429 && data.cooldown === true && Number.isFinite(data.retryAfter) && data.retryAfter > 0 ? data.retryAfter : null, reset: data.reset === true && (response.status === 403 || response.status === 409) });
   return data;
  } catch (e) {
   if (e.name === 'TypeError' || e.name === 'AbortError') {
    const reason = navigator.onLine === false ? '当前设备未联网' : controller.signal.aborted ? '验证请求超时' : '未能连接图片验证服务';
    throw Object.assign(Error(reason), {transport:true});
   }
   throw e;
  } finally { clearTimeout(timer); }
 }
 async function load(session,initial=false) {
  const generation = ++session.generation; session.controller?.abort(); clearTimers(session); session.id = null; session.busy = false;
  const grid = document.getElementById('memeCaptchaGrid'), refresh = document.getElementById('memeCaptchaRefresh'), retry = document.getElementById('memeCaptchaRetry');
  gridBusy(true); expiry(''); grid.replaceChildren(); document.getElementById('memeCaptchaQuestion').textContent = '正在加载题目…'; message(''); retry.hidden = true; refresh.disabled = true;
  try {
   const fetchQuestion = timeout => jsonRequest('/api/meme-captcha/new', { purpose:session.purpose, subject:session.subject }, session, timeout);
   let data,prepared;
   try {
    if(initial)prepared=await take(session.purpose,session.subject,'',session);
    if(!active(session,generation))return;
    data=prepared?.data||await fetchQuestion(10000);
   }
   catch (e) {
    if (!active(session,generation)) return;
    if (navigator.onLine === false || e.code || (!e.transport && ![502,503,504].includes(e.status))) throw e;
    message('题目暂未载入，正在重试…');
    await new Promise(resolve => setTimeout(resolve,500));
    if (!active(session,generation)) return;
    data = await fetchQuestion(7000);
   }
   if (!active(session, generation)) return;
   showChallenge(session,data,prepared);
  } catch (e) {
   if (active(session, generation)) { if(e.code==='DOWNLOAD_TURNSTILE_REQUIRED'){close(e);return;} if (e.cooldownSeconds) { showCooldown(session, e.cooldownSeconds); return; } clearTimeout(session.imageTimer); clearTimeout(session.questionTimer); expiry(''); gridBusy(false); disableGrid(); document.getElementById('memeCaptchaQuestion').textContent = '题目加载失败'; message(e.transport ? e.message+'，请检查网络后点击「重试加载」。' : e.message); retry.hidden = false; }
  } finally { if (active(session, generation)) refresh.disabled = false; }
 }
 function showChallenge(session,data,prepared){
  if(!data||data.required!==2||![1,2].includes(data.stage)||!data.id||!Array.isArray(data.images)||data.images.length!==4||!Number.isFinite(data.expiresAt)||data.images.some(u=>typeof u!=='string'||!u.startsWith('/api/meme-captcha/image?')))throw Error('题目数据无效，请重试');
  const generation=++session.generation;clearTimers(session);session.busy=false;const grid=document.getElementById('memeCaptchaGrid'),retry=document.getElementById('memeCaptchaRetry');grid.replaceChildren();gridBusy(true);retry.hidden=true;document.getElementById('memeCaptchaRefresh').disabled=false;
   const remaining=prepared?.remaining??lifetime(data);const candidate=performance.now()+remaining;session.displayDeadline=data.stage===1?candidate:Math.min(session.displayDeadline??candidate,candidate);const deadline=session.displayDeadline;
   session.id = data.id; document.getElementById('memeCaptchaQuestion').textContent = data.question+'（第 '+data.stage+'/2 题）';
   let loaded = 0, failed = false; message('正在加载图片…');
   const loadedTimer = session.imageTimer = setTimeout(() => { if (active(session, generation) && loaded < 4) { failed = true; gridBusy(false); disableGrid(); message('图片加载较慢，请重试或换一题'); retry.hidden = false; } }, 60000);
   for (let i = 0; i < 4; i++) {
    if (typeof data.images[i] !== 'string' || !data.images[i].startsWith('/api/meme-captcha/image?')) throw Error('图片地址无效');
    const button = document.createElement('button'); button.type = 'button'; button.disabled = true; button.setAttribute('aria-label', '选择第' + (i + 1) + '张图片');
    const img = prepared?.images[i] || document.createElement('img'); if(!prepared)img.crossOrigin = 'anonymous'; img.alt = '候选图片' + (i + 1); img.draggable = false;
    img.onload = () => { if (!active(session, generation)) return; loaded++; if (loaded === 4 && !failed) { clearTimeout(loadedTimer); gridBusy(false); [...grid.children].forEach(b => { b.disabled = false; }); message(data.stage===2?'已连续答对1题，请完成第2题':'请连续答对两题'); } };
    img.onerror = () => { if (active(session, generation)) { failed = true; clearTimeout(loadedTimer); gridBusy(false); disableGrid(); message('有图片加载失败，请重试或换一题'); retry.hidden = false; } };
    button.onclick = () => submit(session, generation, i, button);
    attach(img,button,grid,data.images[i]);
   }
   const expire=()=>{
    if(!active(session,generation)||session.busy)return;
    failed=true;gridBusy(false);disableGrid();expiry('已过期');
    clearTimeout(session.imageTimer);clearTimeout(session.questionTimer);
    if(document.hidden)return;
    session.refreshExpiry=null;
    if(!session.renewed){
     session.renewed=true;
     load(session);
    }else{message('题目已过期，请换一题');retry.hidden=false}
   };
   session.expiryTimer=setTimeout(expire,Math.max(0,deadline-performance.now()));
   session.refreshExpiry = () => {
    if (!active(session, generation) || session.busy) return;
    clearTimeout(session.questionTimer);
    const left = Math.max(0, Math.ceil((deadline - performance.now()) / 1000));
    if(!left){expire();return}
    expiry('剩余 ' + left + ' 秒');
    if (left) session.questionTimer = setTimeout(session.refreshExpiry, Math.min(1000, deadline - performance.now()));
   };
   session.refreshExpiry();
 }
 async function submit(session, generation, selection, button) {
  if (!active(session, generation) || session.busy || !session.id) return;
  session.busy = true; clearTimers(session); expiry('验证中'); gridBusy(true); disableGrid(); button.classList.add('selected'); message('正在验证…'); document.getElementById('memeCaptchaRefresh').disabled = true;
  try {
   const data = await jsonRequest('/api/meme-captcha/verify', { id: session.id, selection }, session);
   if (active(session, generation)) { if(data.completed===false&&data.nextChallenge){showChallenge(session,data.nextChallenge);return} if (data.completed!==true||typeof data.token !== 'string' || !/^meme\.[a-f0-9]{64}$/.test(data.token)) throw Error('验证结果无效，请换一题'); close(null, data.token); }
  } catch (e) {
   if (active(session, generation)) {
    if(e.code==='DOWNLOAD_TURNSTILE_REQUIRED'){close(e);return;}
    if (e.cooldownSeconds) { showCooldown(session, e.cooldownSeconds); return; }
    gridBusy(false); expiry(''); session.id = null;
    message(e.reset ? (e.status === 403 ? '选错了，连续正确次数已清零；' + (Number.isInteger(e.attemptsLeft) ? '再错 ' + e.attemptsLeft + ' 次将暂停验证；' : '') + '正在换一题…' : '题目已失效，正在换一题…') : (e.name === 'AbortError' ? '连接超时，请换一题重试' : e.message));
    document.getElementById('memeCaptchaRetry').hidden = !!e.reset;
    if (e.reset) session.resetTimer = setTimeout(() => { if (active(session, generation)) load(session); }, 700);
   }
  } finally { if (active(session, generation)) { gridBusy(false); session.busy = false; document.getElementById('memeCaptchaRefresh').disabled = false; } }
 }
 window.cancelMemeCaptcha = () => close(cancelled());
 window.requestMemeCaptcha = function (purpose, subject) {
  init(); if (current) close(cancelled()); previousFocus = document.activeElement;
  return new Promise((resolve, reject) => {
   const session = { purpose, subject, resolve, reject, generation: 0 }; current = session;
   document.getElementById('memeCaptchaModal').hidden = false;
   document.querySelector('#memeCaptchaModal .meme-captcha-close').focus(); load(session,true);
  });
 };
})();
