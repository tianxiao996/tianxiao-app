(function(){
'use strict';

const inMainSite=window.frameElement?.id==='pollPanelFrame';
if(inMainSite){
 document.documentElement.classList.add('poll-embedded');
 const send=(type,id)=>window.parent.postMessage({type,id},location.origin);
 document.addEventListener('click',event=>{
  const link=event.target.closest?.('.brand,.back-link,#loginHint a');
  if(!link)return;
  event.preventDefault();
  if(link.closest('#loginHint'))send('tx-poll:login',active?.id);
  else send('tx-poll:close');
 });
 document.addEventListener('keydown',event=>{
  if(event.key!=='Escape'||event.defaultPrevented||document.querySelector('dialog[open]'))return;
  event.preventDefault();send('tx-poll:close');
 });
 window.pollPanelHistoryDepth=()=>history.state?.pollCandidate?1:0;
 window.pollPanelCanClose=(wholePanel=false)=>{
  if(!wholePanel&&$('candidateDetail').open){
   if(voteSession){if(!voteSession.sending)cancelVote();return false}
   if(busy){message('正在提交，请稍候。');return false}
   returnToCandidates();
   return false;
  }
  if(!busy||voteSession&&!voteSession.sending)return true;
  message('正在提交，请稍候再关闭投票页。');return false;
 };
}else{
 try{sessionStorage.setItem('TX_RETURN_FROM_POLLS','1')}catch(_){}
}

const API='https://api.tian-xiao.com',$=id=>document.getElementById(id),PHASE={submission:'征集投稿',voting:'开放投票',closed:'已结束'};
let account=null,active=null,busy=false,selection=0,previewURLs=[],deadlineTimer=null;
const token=()=>sessionStorage.getItem('ADMIN_TOKEN')||(()=>{try{return JSON.parse(localStorage.getItem('tx_user')||'{}').sessionToken||''}catch(_){return ''}})();
function message(text,error=false){
 for(const el of [$('status'),candidateDialog.querySelector('.candidate-status')]){
  if(el){el.textContent=text;el.classList.toggle('error',error)}
 }
}
function node(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
async function api(path,options={},prep=null){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),prep?9000:45000),auth=token();
 if(prep)prep.controller=controller;
 try{const r=await fetch(API+path,{...options,signal:controller.signal,cache:'no-store',headers:{...(auth?{Authorization:'Bearer '+auth}:{}),...(!(options.body instanceof FormData)?{'Content-Type':'application/json'}:{}),...options.headers}}),j=await r.json();if(auth!==token())throw Error('账号已切换，请刷新页面');if(!r.ok||j.success===false)throw Object.assign(Error(j.error||'请求失败'),{status:r.status,reset:j.reset===true});return j}catch(e){if(e.name==='AbortError')throw Error('连接超时，请刷新核对后重试');throw e}finally{clearTimeout(timer)}
}
function localDate(value){if(!value)return '';const d=new Date(value);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)}
function attachRules(form,rules={choiceMode:'single',minChoices:1,maxChoices:1,allowChange:true,resultsVisibility:'always',endsAt:null},locked=false){
 form.querySelector('.rules-slot').replaceChildren($('rulesTemplate').content.cloneNode(true));const f=form.elements;f.choiceMode.value=rules.choiceMode;f.minChoices.value=rules.minChoices;f.maxChoices.value=rules.maxChoices;f.allowChange.checked=rules.allowChange;f.resultsVisibility.value=rules.resultsVisibility;f.endsAt.value=localDate(rules.endsAt);
 f.choiceMode.onchange=()=>{const single=f.choiceMode.value==='single';form.querySelector('.choice-bounds').hidden=single;if(single){f.minChoices.value=1;f.maxChoices.value=1}else if(Number(f.maxChoices.value)<2)f.maxChoices.value=3};form.querySelector('.choice-bounds').hidden=rules.choiceMode==='single';for(const name of ['choiceMode','minChoices','maxChoices','allowChange','resultsVisibility'])f[name].disabled=locked;form.querySelector('.rules-lock').hidden=!locked;
}
function readRules(form){const f=form.elements,single=f.choiceMode.value==='single',endsAt=f.endsAt.value?new Date(f.endsAt.value).getTime():null;if(endsAt!==null&&!Number.isFinite(endsAt))throw Error('截止时间格式无效');return {choiceMode:single?'single':'multiple',minChoices:single?1:Number(f.minChoices.value),maxChoices:single?1:Number(f.maxChoices.value),allowChange:f.allowChange.checked,resultsVisibility:f.resultsVisibility.value,endsAt}}
function normalizedPollGameSize(value){
 if(typeof value!=='string'||value.length>40)return '';
 const match=/^(\d{1,12}(?:\.\d{1,6})?)\s*(B|KB|MB|GB|TB|KiB|MiB|GiB|TiB)$/i.exec(value.trim());
 if(!match||Number(match[1])<=0)return '';
 const units={KIB:'KiB',MIB:'MiB',GIB:'GiB',TIB:'TiB'};
 const unit=match[2].toUpperCase();
 return Number(match[1])+' '+(units[unit]||unit);
}
function renderEmpty(kind='none'){
 const fragment=$('emptyTemplate').content.cloneNode(true);
 if(kind==='error'){fragment.querySelector('.empty-title').textContent='暂时没能读取活动';fragment.querySelector('.empty-description').textContent='请点击“刷新活动”重试，你的投稿和选票不会因此改变。'}
 else if(kind==='choose'){fragment.querySelector('.empty-title').textContent='请选择投票活动';fragment.querySelector('.empty-description').textContent='从活动列表选择一场投票。'}
 $('detail').replaceChildren(fragment);
}
async function loadList(){
 $('reloadList').disabled=true;try{const j=await api('/api/polls');$('pollList').replaceChildren();$('pollCount').textContent=j.polls.length;document.querySelector('.workspace').classList.toggle('empty-mode',!j.polls.length);for(const p of j.polls){const b=node('button');b.type='button';b.dataset.pollId=p.id;b.dataset.phase=p.status;b.setAttribute('aria-current',String(active?.id===p.id));b.append(node('strong',p.title),node('small',PHASE[p.status]+' · '+(p.choiceMode==='multiple'?'多选':'单选')+' · '+p.entries+'/'+p.participantLimit+' 人投稿'+(p.votes===null?' · 结果未公开':' · '+p.votes+' 票')));b.onclick=()=>openPoll(p.id);$('pollList').append(b)}if(!active)renderEmpty(j.polls.length?'choose':'none');return j.polls}catch(e){message(e.message,true);if(!active)renderEmpty('error');return []}finally{$('reloadList').disabled=false}
}
function clearPreviews(){for(const url of previewURLs)URL.revokeObjectURL(url);previewURLs=[]}
let pendingPollRequest=null;
async function openPoll(id){
 if(busy)return;
 const turn=++selection;pendingPollRequest=turn;message('正在读取投票…');
 try{
  const j=await api('/api/polls/detail?id='+encodeURIComponent(id));if(turn!==selection)return;
  active=j.poll;
  const state={...history.state,pollListId:id};
  if(state.pollCandidate?.pollId!==id)delete state.pollCandidate;
  const url=new URL(location.href);if(!inMainSite)url.searchParams.set('id',id);
  history.replaceState(state,'',url);
  render();message('');
 }catch(e){if(turn===selection)message(e.message,true)}
 finally{if(pendingPollRequest===turn)pendingPollRequest=null}
}
function ruleSummary(p){const r=p.rules;return (r.choiceMode==='single'?'单选，每个账号选择一款':'多选，每个账号选择'+r.minChoices+'–'+r.maxChoices+'款')+' · '+(r.allowChange?'允许改投与撤回':'提交后不可更改')}
function startDeadline(p){
 clearInterval(deadlineTimer);
 const el=document.querySelector('#detail .deadline');
 if(!el||!p.rules.endsAt)return;
 const end=new Date(p.rules.endsAt).toLocaleString(),start=performance.now(),serverTime=p.serverNow??Date.now();
 function tick(){
  const left=p.rules.endsAt-(serverTime+performance.now()-start);
  if(p.status==='closed'){el.textContent='活动已结束 · 原截止时间 '+end;clearInterval(deadlineTimer);return}
  if(left<=0){
   el.textContent=p.status==='voting'?'截止时间已到，正在读取最终结果…':'投票截止时间已到，请管理员调整时间';
   if(p.status!=='voting')return;
   ballotView?.update();
   if(voteSession&&!voteSession.sending){expireVote(voteSession);return}
   if(!busy&&pendingPollRequest===null){clearInterval(deadlineTimer);openPoll(p.id)}
   return;
  }
  const sec=Math.ceil(left/1000),days=Math.floor(sec/86400),hours=Math.floor(sec/3600)%24,min=Math.floor(sec/60)%60;
  el.textContent='投票截止 '+end+' · 剩余 '+(days?days+'天 ':'')+String(hours).padStart(2,'0')+':'+String(min).padStart(2,'0')+':'+String(sec%60).padStart(2,'0');
 }
 if(p.status!=='closed')deadlineTimer=setInterval(tick,1000);
 tick();
}
function gallery(entry){
 return ResourceGallery.makeGallery(entry.imageUrls.map(path=>API+path),entry.title,null,{inlineNavigation:true});
}
const candidateDialog=$('candidateDetail');
let ballotView=null,candidateId=null,candidateBackPending=false;

function showCandidate(id){
 if(busy||!ballotView)return;
 history.pushState({...history.state,pollCandidate:{pollId:active.id,id}},'');
 syncCandidate();
}
function returnToCandidates(){
 if(busy||candidateBackPending)return;
 if(history.state?.pollCandidate){
  candidateBackPending=true;
  history.back();
 }else closeCandidate();
}
function closeCandidate(){
 if(!candidateDialog.open)return;
 const previous=candidateId;
 candidateDialog.close();
 candidateDialog.replaceChildren();
 candidateId=null;
 ballotView?.buttons.get(previous)?.focus({preventScroll:true});
}
function syncCandidate(){
 candidateBackPending=false;
 const target=history.state?.pollCandidate;
 const entry=target?.pollId===active?.id&&active?.entries.find(e=>e.id===target?.id);
 if(!entry||!ballotView){
  if(candidateDialog.open&&voteSession&&!voteSession.sending)cancelVote();
  closeCandidate();
  return;
 }
 candidateId=entry.id;
 ballotView.detail(entry);
 if(!candidateDialog.open)candidateDialog.showModal();
}
candidateDialog.addEventListener('cancel',event=>{event.preventDefault();returnToCandidates()});
window.addEventListener('popstate',()=>{
 if(candidateDialog.open&&busy){
  history.pushState({...history.state,pollListId:active.id,pollCandidate:{pollId:active.id,id:candidateId}},'');
  if(voteSession&&!voteSession.sending)cancelVote();
  else message('正在提交，请稍候。');
  return;
 }
 const pollId=history.state?.pollCandidate?.pollId||history.state?.pollListId||new URL(location.href).searchParams.get('id');
 if(pollId&&pollId!==active?.id){closeCandidate();openPoll(pollId);return}
 syncCandidate();
});

function entryMetadata(entry){
 const group=document.createDocumentFragment();
 if(entry.gameSize)group.append(node('span',entry.gameSize,'size-tag'));
 group.append(node('span',entry.mine?'我的投稿':entry.submitterName+' 投稿'));
 return group;
}
function moderationButton(label,question,path,p,success,entryId){
 const button=node('button',label,'poll-remove');
 button.type='button';
 button.onclick=()=>{
  if(busy||active?.id!==p.id||!window.confirm(question))return;
  mutate(()=>api(path,{method:'DELETE',body:JSON.stringify({pollId:p.id,revision:p.revision,entryId})}),success);
 };
 return button;
}
function renderBallot(p,find){
 const entries=find('.entries'),form=find('.vote-form'),submit=find('.submit-ballot');
 const withdraw=find('.withdraw-ballot'),count=find('.selection-count');
 const selected=new Set(p.myVotes),single=p.rules.choiceMode==='single';
 const cards=new Map(),buttons=new Map();
 const now=p.serverNow??Date.now(),started=performance.now();
 const expired=()=>p.rules.endsAt!=null&&now+performance.now()-started>=p.rules.endsAt;
 const locked=()=>!account||p.status!=='voting'||expired()||!p.rules.allowChange&&p.myVotes.length>0;
 const identical=()=>selected.size===p.myVotes.length&&p.myVotes.every(id=>selected.has(id));
 const canSubmit=()=>!locked()&&!identical()&&selected.size>=p.rules.minChoices&&selected.size<=p.rules.maxChoices;
 const canWithdraw=()=>!locked()&&p.rules.allowChange&&p.myVotes.length>0;
 const submitLabel=()=>identical()&&p.myVotes.length?'已提交投票':p.myVotes.length?'保存改投':'提交投票';
 const countText=()=>{
  if(p.status==='closed'||p.status==='voting'&&expired())return '投票已结束';
  if(p.status!=='voting')return '征集投稿中，尚未开放投票。';
  if(!account)return '登录后可投票。';
  if(!p.rules.allowChange&&p.myVotes.length)return '本活动不允许改投，你的选票已记录。';
  return '已选 '+selected.size+' 款 · '+(single?'请选择一款':'须选 '+p.rules.minChoices+'–'+p.rules.maxChoices+' 款');
 };
 function warmVote(){
  const auth=token();
  if(!auth||locked()||busy)return;
  window.CaptchaPreparation?.warm('poll',p.id,auth,
   item=>api('/api/polls/vote-challenge',{method:'POST',body:JSON.stringify({pollId:p.id})},item),
   ()=>active===p&&!locked()&&token()===auth&&(candidateId!=null||selected.size>0&&!identical()));
 }
 function choose(id,checked){
  if(busy||locked())return false;
  if(checked){
   if(single)selected.clear();
   if(!selected.has(id)&&selected.size>=p.rules.maxChoices){
    message('本活动最多选择'+p.rules.maxChoices+'款游戏',true);update();return false;
   }
   selected.add(id);
  }else selected.delete(id);
  if(selected.size&&!identical())warmVote();
  message('');update();return true;
 }
 function submitVotes(){
  if(!busy&&canSubmit())mutate(()=>askForVote(p.id,[...selected],p.revision),'投票已记录');
 }
 function withdrawVotes(){
  if(!busy&&canWithdraw())mutate(()=>api('/api/polls/vote',{method:'POST',body:JSON.stringify({pollId:p.id,entryIds:[],revision:p.revision})}),'投票已撤回');
 }
 function update(){
  for(const [id,card] of cards){
   const checked=selected.has(id);
   card.element.classList.toggle('selected',checked);
   if(card.input){
    card.input.disabled=locked();card.input.checked=checked;
    card.label.textContent=checked?(p.myVotes.includes(id)?'已投这款':'已选择'):'选择这款';
   }
  }
  count.textContent=countText();submit.disabled=!canSubmit();submit.textContent=submitLabel();withdraw.hidden=!canWithdraw();
  if(!candidateId||!candidateDialog.querySelector('.candidate-count'))return;
  const checked=selected.has(candidateId),detailChoice=candidateDialog.querySelector('.detail-choice');
  let summary=countText();
  if(!single&&selected.size&&p.status==='voting')summary+=' · '+p.entries.filter(e=>selected.has(e.id)).map(e=>e.title).join('、');
  candidateDialog.querySelector('.candidate-count').textContent=summary;
  if(detailChoice){
   detailChoice.disabled=locked()||single&&p.myVotes.includes(candidateId)&&identical();
   if(single){
    detailChoice.textContent=p.myVotes.includes(candidateId)?(identical()?'已投这款':'保留原选票'):p.myVotes.length?'改投这款':'投给这款';
   }else{
    detailChoice.textContent=checked?'从选票移除':'加入选票';
    detailChoice.setAttribute('aria-pressed',String(checked));
   }
  }
  const detailSubmit=candidateDialog.querySelector('.detail-submit'),detailWithdraw=candidateDialog.querySelector('.detail-withdraw');
  if(detailSubmit){detailSubmit.disabled=!canSubmit();detailSubmit.textContent=submitLabel()}
  if(detailWithdraw)detailWithdraw.hidden=!canWithdraw();
 }
 function detail(entry){
  if(single)warmVote();
  const content=$('candidateDetailTemplate').content.cloneNode(true),part=s=>content.querySelector(s);
  part('#candidateTitle').textContent=entry.title;
  part('.return-candidates').onclick=returnToCandidates;
  part('.candidate-phase').textContent=PHASE[p.status];
  part('.entry-metadata').append(entryMetadata(entry));
  if(entry.description?.trim()){
   const desc=part('.candidate-description');desc.hidden=false;desc.querySelector('p').textContent=entry.description;
  }
  part('.candidate-gallery').append(gallery(entry));
  if(p.resultsVisible)part('.candidate-result').textContent=entry.votes+' 票';
  const actions=part('.actions');
  if(p.canManage)actions.append(moderationButton('下架此投稿',
   '下架「'+entry.title+'」？将删除这款游戏的投稿、预览图和所得票数。多选票中的其他选择会保留。',
   '/api/polls/entries',p,'已下架「'+entry.title+'」',entry.id));
  if(account&&p.status==='voting'){
   const choice=node('button',undefined,'detail-choice'+(single?' primary':''));
   choice.type='button';
   choice.onclick=()=>{if(choose(entry.id,single||!selected.has(entry.id))&&single)submitVotes()};
   actions.append(choice);
   if(!single){
    const send=node('button',undefined,'detail-submit primary');send.type='button';send.onclick=submitVotes;actions.append(send);
   }
   const undo=node('button','撤回投票','detail-withdraw');undo.type='button';undo.onclick=withdrawVotes;actions.append(undo);
  }
  candidateDialog.replaceChildren(content);
  candidateDialog.scrollTop=0;update();
 }
 if(!p.entries.length){
  const empty=node('div',undefined,'candidates-empty');
  empty.append(node('span','暂无候选游戏','empty-candidate-title'),node('p',p.status==='submission'?'投稿后会显示在这里。':'当前活动还没有候选游戏。'));entries.append(empty);
 }
 for(const entry of p.entries){
  const card=$('candidateCardTemplate').content.firstElementChild.cloneNode(true);
  const open=card.querySelector('.entry-open'),row=card.querySelector('.vote-row');
  card.querySelector('.entry-title').textContent=entry.title;
  card.querySelector('.entry-metadata').append(entryMetadata(entry));
  const label='查看「'+entry.title+'」详情';
  open.setAttribute('aria-label',label);
  open.onclick=()=>showCandidate(entry.id);buttons.set(entry.id,open);
  const cover=card.querySelector('.entry-cover'),coverOpen=card.querySelector('.entry-cover-open');
  coverOpen.setAttribute('aria-label',label);
  coverOpen.onclick=open.onclick;
  const firstImage=entry.imageUrls?.[0]||entry.imageUrl;
  if(firstImage){
   ResourceGallery.bindImgEvents(cover);
   cover.src=API+firstImage;
  }else cover.hidden=true;
  if(p.resultsVisible)row.append(node('strong',entry.votes+' 票'));
  const controls={element:card};
  if(p.status==='voting'){
   const label=node('label',undefined,'vote-choice'),input=node('input'),text=node('span');
   input.type=single?'radio':'checkbox';input.name='candidate';input.value=entry.id;
   input.setAttribute('aria-label','选择「'+entry.title+'」');
   input.onchange=()=>choose(entry.id,input.checked);
   label.append(input,text);row.append(label);controls.input=input;controls.label=text;
  }
  cards.set(entry.id,controls);entries.append(card);
 }
 find('.ballot-actions').hidden=p.status!=='voting';
 withdraw.onclick=withdrawVotes;form.onsubmit=event=>{event.preventDefault();submitVotes()};
 update();
 return {buttons,detail,update,expired};
}
function render(){
 window.CaptchaPreparation?.discard("poll");
 clearPreviews();clearInterval(deadlineTimer);const p=active,fragment=$('detailTemplate').content.cloneNode(true),find=s=>fragment.querySelector(s),myEntry=p.entries.find(e=>e.mine);
 find('.poll-heading').dataset.phase=p.status;find('.entry-count').textContent=String(p.entries.length);
 find('.title').textContent=p.title;find('.phase').textContent=PHASE[p.status];find('.description').textContent=p.description;
 find('.meta').textContent=p.creatorName+' 发起';
 const stats=find('.poll-stats');
 function stat(label,value){
  const box=node('div',undefined,'poll-stat');
  box.append(node('small',label),node('strong',value));stats.append(box);
 }
 stat('已投稿',p.entries.length+' / '+p.participantLimit);
 if(p.resultsVisible){stat('投票人数',String(p.voterCount));stat('已投票数',String(p.totalSelections))}
 find('.rule-summary').textContent=ruleSummary(p);find('.reload').onclick=()=>openPoll(p.id);
 const manage=find('.manage');manage.hidden=!p.canManage;if(p.canManage){manage.elements.limit.value=p.participantLimit;manage.elements.phase.value=p.status;attachRules(manage,p.rules,p.rulesLocked);manage.onsubmit=e=>{e.preventDefault();mutate(()=>api('/api/polls/detail',{method:'PUT',body:JSON.stringify({id:p.id,revision:p.revision,status:manage.elements.phase.value,participantLimit:Number(manage.elements.limit.value),rules:readRules(manage)})}),'投票设置已保存')}}
 if(p.canManage){
  const actions=node('div',undefined,'actions');
  if(p.rulesLocked||p.voterCount>0)actions.append(moderationButton('清空本场选票',
   '清空「'+p.title+'」的全部选票？投稿和图片会保留，票数将归零。此操作无法撤销。',
   '/api/polls/ballots',p,'本场选票已清空'));
  if(p.status==='closed')actions.append(moderationButton('删除本场活动',
   '永久删除已结束的「'+p.title+'」？本场全部投稿、图片和选票会一并删除。此操作无法撤销。',
   '/api/polls/detail',p,'已删除「'+p.title+'」'));
  if(actions.childElementCount)manage.querySelector('.manage-fields').append(actions);
 }
 const form=find('.nominate');form.hidden=!account||p.status!=='submission'||!!myEntry||p.entries.length>=p.participantLimit;let files=[];
 const paintPreviews=()=>{clearPreviews();form.querySelector('.submission-previews').replaceChildren();for(const [index,file] of files.entries()){const figure=node('figure'),img=node('img');img.src=URL.createObjectURL(file);previewURLs.push(img.src);img.alt='待投稿图片'+(index+1);const remove=node('button','移除第'+(index+1)+'张');remove.type='button';remove.onclick=()=>{files.splice(index,1);paintPreviews()};figure.append(img,remove);form.querySelector('.submission-previews').append(figure)}form.querySelector('.image-count').textContent='已选'+files.length+'/4张，可分次添加'};
 function addImages(incoming,pasted=false){
  const merged=[...files];
  for(const f of incoming){
   if(!['image/jpeg','image/png','image/webp'].includes(f.type)||!f.size||f.size>12*1024*1024){
    message('请选择12MB以内的JPG、PNG或WebP图片',true);return;
   }
   if(pasted||!merged.some(x=>x.name===f.name&&x.size===f.size&&x.lastModified===f.lastModified))merged.push(f);
  }
  if(merged.length>4){message('每款游戏最多上传4张图片，请先移除不需要的图片',true);return}
  files=merged;paintPreviews();message('');
 }
 form.elements.images.onchange=()=>{
  addImages(Array.from(form.elements.images.files));
  form.elements.images.value='';
 };
 form.tabIndex=-1;
 form.addEventListener('click',event=>{
  if(!event.target.closest('button,input,textarea,label,a'))form.focus({preventScroll:true});
 });
 form.onpaste=event=>{
  if(busy||form.hidden||candidateDialog.open||voteDialog.open)return;
  if(event.target.closest?.('input,textarea')&&event.clipboardData?.getData('text/plain'))return;
  const incoming=ResourceImageTools.pastedImages(event);
  if(!incoming.length)return;
  event.preventDefault();addImages(incoming,true);
 };
 const descriptionInput=form.elements.description,descriptionLimit=form.querySelector('#entryDescriptionLimit');
 descriptionInput.oninput=()=>{
  const count=Array.from(descriptionInput.value.trim()).length;
  descriptionLimit.textContent=count+' / 1000 字';
  descriptionInput.setCustomValidity(count>1000?'游戏简介最多 1000 字':'');
 };
 form.onsubmit=e=>{e.preventDefault();mutate(async()=>{const title=form.elements.title.value.trim();if(!title||files.length<1||files.length>4)throw Error('请填写游戏名称并选择1–4张图片');const gameSize=normalizedPollGameSize(form.elements.gameSize.value);if(!gameSize)throw Error('请填写游戏大小和单位，例如 1.5 GB 或 800 MB');const description=descriptionInput.value.trim();if(Array.from(description).length>1000)throw Error('游戏简介最多 1000 字');const body=new FormData();body.append('pollId',p.id);body.append('title',title);body.append('gameSize',gameSize);if(description)body.append('description',description);for(const [i,file] of files.entries()){message('正在压缩第'+(i+1)+'/'+files.length+'张图片…');const image=await compress(file);body.append('images',image,'game-'+i+'.'+({'image/webp':'webp','image/png':'png','image/jpeg':'jpg'}[image.type]))}return api('/api/polls/entries',{method:'POST',body})},'游戏已提交，等待管理员开始投票')};
 find('.participation').textContent=myEntry?'你已投稿「'+myEntry.title+'」。':p.status==='submission'&&p.entries.length>=p.participantLimit?'投稿人数已满，等待管理员开始投票。':p.status==='voting'?(account?'选好后点击提交投票。':'登录后可投票。'):p.status==='submission'?'每人可提交一款候选游戏。':'';
 find('.result-notice').textContent=!p.resultsVisible?(p.rules.resultsVisibility==='after_vote'?'提交投票后可查看结果，活动结束后向所有人公开。':'结果在活动结束后公开。'):p.canManage&&p.status!=='closed'&&p.rules.resultsVisibility!=='always'?'管理员可查看实时结果，其他用户按公开规则查看。':'';
 ballotView=renderBallot(p,find);
 $('detail').replaceChildren(fragment);for(const b of document.querySelectorAll('#pollList button')){const current=b.dataset.pollId===p.id;b.setAttribute('aria-current',String(current));if(current){b.dataset.phase=p.status;b.querySelector('small').textContent=PHASE[p.status]+' · '+(p.rules.choiceMode==='multiple'?'多选':'单选')+' · '+p.entries.length+'/'+p.participantLimit+' 人投稿'+(p.resultsVisible?' · '+p.totalSelections+' 票':' · 结果未公开')}}const activityList=$('pollList'),currentActivity=activityList.querySelector('[aria-current=true]');if(currentActivity&&activityList.scrollWidth>activityList.clientWidth){activityList.scrollLeft+=currentActivity.getBoundingClientRect().left-activityList.getBoundingClientRect().left}syncCandidate();startDeadline(p);
}

const voteDialog=$('voteCheck'),voteGrid=$('votePictures'),votePrompt=$('votePrompt'),voteHint=$('voteHint'),voteRetry=$('voteRetry'),voteCancel=$('voteCancel');
let voteSession=null;
function askForVote(pollId,entryIds,revision){
 if(voteSession)throw Error('投票验证已打开');
 return new Promise((resolve,reject)=>{
  const session={pollId,entryIds,revision,auth:token(),resolve,reject,turn:0,sending:false,timer:null};
  voteSession=session;
  voteCancel.disabled=false;voteRetry.disabled=false;
  voteDialog.showModal();
  nextVoteQuestion(session,true);
 });
}
function finishVote(session,outcome,error){
 if(session!==voteSession)return;
 clearTimeout(session.timer);session.controller?.abort();
 voteSession=null;
 voteDialog.close();
 voteGrid.replaceChildren();
 if(error)session.reject(error);else session.resolve(outcome);
}
function lockVotePictures(){for(const b of voteGrid.children)b.disabled=true}
async function nextVoteQuestion(session,initial=false){
 if(session!==voteSession||session.sending)return;
 const turn=++session.turn;
 const current=()=>session===voteSession&&session.turn===turn;
 clearTimeout(session.timer);
 voteGrid.replaceChildren();voteRetry.disabled=true;
 votePrompt.textContent='正在读取题目…';voteHint.textContent='';
 try{
  if(session.auth!==token())throw Error('账号已切换，请取消后重新投票');
  const prepared=initial?await window.CaptchaPreparation?.take('poll',session.pollId,session.auth,session):null;
  if(!current())return;
  if(session.auth!==token())throw Error('账号已切换，请重新投票');
  const q=prepared?.data||await api('/api/polls/vote-challenge',{method:'POST',body:JSON.stringify({pollId:session.pollId})});
  if(!current())return;
  if(!q.success||q.required!==1||q.stage!==1||typeof q.id!=='string'||typeof q.question!=='string'||!Array.isArray(q.images)||q.images.length!==4||!Number.isFinite(q.expiresAt)||!Number.isFinite(q.serverNow))throw Error('题目读取失败，请换一题');
  const lifetime=prepared?.remaining??Math.max(0,Math.min(60000,q.expiresAt-q.serverNow));
  let loaded=0,unavailable=false;
  const disable=(text)=>{unavailable=true;lockVotePictures();voteHint.textContent=text};
  session.timer=setTimeout(()=>{
   if(!current()||session.sending)return;
   disable('题目已过期，请换一题。');
   if(!session.renewed&&!document.hidden){session.renewed=true;nextVoteQuestion(session)}
  },lifetime);
  votePrompt.textContent=q.question;voteHint.textContent='正在加载图片…';
  q.images.forEach((url,i)=>{
   if(url!=='/api/meme-captcha/image?id='+q.id+'&slot='+i)throw Error('题目读取失败，请换一题');
   const button=node('button'),img=prepared?.images[i]||node('img');
   button.type='button';button.disabled=true;button.setAttribute('aria-label','选择第'+(i+1)+'张图');img.alt='候选图片 '+(i+1);img.draggable=false;
   img.onload=()=>{if(!current()||unavailable)return;if(++loaded===4){for(const b of voteGrid.children)b.disabled=false;voteHint.textContent='选对图片即提交本次选票。'}};
   img.onerror=()=>{if(current())disable('图片未能加载，请换一题。')};
   button.onclick=async()=>{
    if(!current()||button.disabled||session.sending)return;
    if(ballotView.expired()){expireVote(session);return}
    if(session.auth!==token()){finishVote(session,null,Error('账号已切换，请重新投票'));return}
    session.sending=true;lockVotePictures();clearTimeout(session.timer);voteRetry.disabled=true;voteCancel.disabled=true;
    voteHint.textContent='正在提交选票…';
    try{
     const result=await api('/api/polls/vote',{method:'POST',body:JSON.stringify({pollId:session.pollId,entryIds:session.entryIds,revision:session.revision,captchaId:q.id,captchaSelection:i})});
     finishVote(session,result);
    }catch(e){
     if(!current())return;
     if(!e.reset){finishVote(session,null,e);return}
     session.sending=false;voteRetry.disabled=false;voteCancel.disabled=false;
     voteHint.textContent=e.message;voteRetry.focus();
    }
   };
   if(prepared)window.CaptchaPreparation.attach(img,button,voteGrid,url);
   else{button.append(img);voteGrid.append(button);img.src=API+url}
  });
 }catch(e){
  if(current()){clearTimeout(session.timer);voteGrid.replaceChildren();votePrompt.textContent='暂时无法验证';voteHint.textContent=e.message}
 }finally{if(current()&&!session.sending)voteRetry.disabled=false}
}
function expireVote(session){
 finishVote(session,null,Object.assign(Error('投票已截止，请查看最终结果。'),{expired:true}));
}
function cancelVote(){
 const session=voteSession;
 if(session&&!session.sending)finishVote(session,null,Object.assign(Error('已取消投票验证'),{cancelled:true}));
}
voteCancel.onclick=cancelVote;
voteDialog.addEventListener('cancel',event=>{event.preventDefault();cancelVote()});
voteRetry.onclick=()=>{if(voteSession)nextVoteQuestion(voteSession)};
async function mutate(action,success){
 if(busy)return;
 busy=true;++selection;
 const focus=document.activeElement,controls=[...document.querySelectorAll('button,input,textarea,select')].filter(n=>!voteDialog.contains(n));
 const old=controls.map(n=>n.disabled);controls.forEach(n=>n.disabled=true);
 let expired=false;
 try{
  const j=await action();active=j.poll;
  if(!active){
   closeCandidate();ballotView=null;clearInterval(deadlineTimer);clearPreviews();
   const state={...history.state},url=new URL(location.href);
   delete state.pollListId;delete state.pollCandidate;url.searchParams.delete('id');
   history.replaceState(state,'',url);
   $('pollList').replaceChildren();renderEmpty('choose');
  }else if(history.state?.pollCandidate&&!active.entries.some(e=>e.id===history.state.pollCandidate.id)){
   const state={...history.state};delete state.pollCandidate;history.replaceState(state,'');
   closeCandidate();
  }
  await loadList();busy=false;if(active)render();message(success);
 }catch(e){expired=e.expired;if(!e.cancelled)message(e.message,true)}
 finally{
  controls.forEach((n,i)=>{if(n.isConnected)n.disabled=old[i]});
  busy=false;ballotView?.update();
  if(candidateDialog.open){
   const restore=focus?.isConnected&&!focus.disabled&&candidateDialog.contains(focus)?focus:candidateDialog.querySelector('.return-candidates');
   restore?.focus({preventScroll:true});
  }
 }
 if(expired&&pendingPollRequest===null){clearInterval(deadlineTimer);await openPoll(active.id)}
}
async function compress(file,maxEdge=960){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>12*1024*1024)throw Error('请选择12MB以内的JPG、PNG或WebP图片');const image=await createImageBitmap(file);try{if(!image.width||!image.height||image.width*image.height>40000000)throw Error('图片尺寸过大');const scale=Math.min(1,maxEdge/Math.max(image.width,image.height)),canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale));canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height);for(const type of ['image/webp','image/jpeg']){if(type==='image/jpeg'){const paint=canvas.getContext('2d');paint.globalCompositeOperation='destination-over';paint.fillStyle='#fff';paint.fillRect(0,0,canvas.width,canvas.height);paint.globalCompositeOperation='source-over'}for(const quality of [.8,.65,.5]){const blob=await new Promise(r=>canvas.toBlob(r,type,quality));if(blob&&blob.size<=800000&&['image/webp','image/png','image/jpeg'].includes(blob.type))return blob;if(blob?.type!==type)break}}throw Error('图片仍过大，请选择较小的图片')}finally{image.close()}
}
let carousel={slides:[],canManage:false,maxSlides:20},carouselUploadTarget=null;
const carouselReduced=matchMedia('(prefers-reduced-motion: reduce)');
const pollBanner=SiteCarousel.create({
 section:$('pollCarousel'),track:$('carouselTrack'),
 canNavigate:()=>!busy,
 nextAutoIndex(index){
  if(busy||carouselReduced.matches||!carousel.slides[index]?.imageUrl)return null;
  return nextImageIndex(index);
 },
 onChange(index,manual){
  carouselControls();
  loadSlideImage(index,manual,true);
  const next=nextImageIndex(index);
  if(next!==index)loadSlideImage(next,false,false);
 }
});
function carouselSlide(){return carousel.slides[pollBanner.index]||null}
function nextImageIndex(index){
 const count=carousel.slides.length;
 for(let offset=1;offset<count;offset++){
  const next=(index+offset)%count;
  if(carousel.slides[next].imageUrl)return next;
 }
 return index;
}
function carouselControls(){
 const slide=carouselSlide(),count=carousel.slides.length;
 $('pollCarousel').hidden=!carousel.canManage&&!count;
 $('carouselTools').hidden=!carousel.canManage;
 $('carouselNew').disabled=busy||count>=carousel.maxSlides;
 $('carouselDelete').disabled=busy||!slide?.canEdit;
 $('carouselUpload').disabled=busy||!!slide&&!slide.canEdit;
 $('carouselPrevious').hidden=$('carouselNext').hidden=count<2;
 $('carouselPrevious').disabled=$('carouselNext').disabled=busy;
 $('carouselPosition').textContent=(count?pollBanner.index+1:0)+' / '+count;
 $('carouselPosition').hidden=count<2;
}
function makeSlide(slide,index){
 const frame=node('div',undefined,'carousel-slide');
 frame.dataset.id=slide.id;
 const hint=node('p',slide.imageUrl?'正在加载图片…':'点击左下角“上传”添加图片','carousel-hint');
 frame.append(hint);
 if(slide.imageUrl){
  const image=node('img',undefined,'carousel-picture');
  image.alt='投票轮播图，第'+(index+1)+'张';image.hidden=true;image.decoding='async';
  image.onload=()=>{
   frame.dataset.state='ready';image.hidden=false;hint.hidden=true;
   frame.setAttribute('aria-busy','false');
  };
  image.onerror=()=>{
   frame.dataset.state='error';image.hidden=true;hint.hidden=false;
   hint.textContent='图片加载失败，可切换其他图片或重新选择这张图';
   frame.setAttribute('aria-busy','false');
  };
  frame.append(image);
 }
 return frame;
}
function loadSlideImage(index,retry,selected){
 const slide=carousel.slides[index],frame=$('carouselTrack').children[index];
 if(!slide?.imageUrl||!frame)return;
 const image=frame.querySelector('img'),state=frame.dataset.state;
 if(selected)image.fetchPriority='high';
 if(state==='ready'||state==='loading'||(state==='error'&&!retry))return;
 frame.dataset.state='loading';frame.setAttribute('aria-busy','true');
 if(!selected)image.fetchPriority='low';
 frame.firstElementChild.textContent='正在加载图片…';
 image.src=API+slide.imageUrl;
}
function carouselApply(j){
 const oldIndex=pollBanner.index,selectedId=j.selectedId||carouselSlide()?.id;
 carousel=j.carousel;
 const selected=carousel.slides.findIndex(s=>s.id===selectedId);
 $('carouselTrack').replaceChildren(...carousel.slides.map(makeSlide));
 $('carouselHint').hidden=carousel.slides.length>0;
 pollBanner.select(selected>=0?selected:Math.max(0,Math.min(oldIndex,carousel.slides.length-1)),false);
}
async function loadCarousel(){
 try{carouselApply(await api('/api/polls/carousel'))}catch(e){if(account?.kind==='admin')message('轮播图加载失败：'+e.message,true)}
}
async function carouselMutate(action,success){
 if(busy)return;busy=true;pollBanner.stop();
 const controls=[...document.querySelectorAll('button,input,textarea,select')],old=controls.map(n=>n.disabled);controls.forEach(n=>n.disabled=true);
 try{const result=await action();carouselApply(result);message(result.cleanupPending?'操作已保存，但 R2 图片清理暂未完成，系统会自动重试':success,!!result.cleanupPending)}catch(e){message(e.message,true);try{carouselApply(await api('/api/polls/carousel'))}catch(_){} }
 finally{controls.forEach((n,i)=>{if(n.isConnected)n.disabled=old[i]});busy=false;carouselControls();pollBanner.start()}
}
function carouselMove(step){pollBanner.select(pollBanner.index+step)}
$('carouselNew').onclick=()=>carouselMutate(()=>api('/api/polls/carousel',{method:'POST',body:'{}'}),'已新增图片位置，请点击上传');
$('carouselDelete').onclick=()=>{const slide=carouselSlide();if(!slide?.canEdit)return;carouselMutate(()=>api('/api/polls/carousel',{method:'DELETE',body:JSON.stringify({id:slide.id,revision:slide.revision})}),'轮播图及 R2 图片已删除')};
$('carouselUpload').onclick=()=>{if(!busy){carouselUploadTarget=carouselSlide();$('carouselFile').value='';$('carouselFile').click()}};
$('carouselFile').onchange=()=>{
 const file=$('carouselFile').files[0];$('carouselFile').value='';if(!file)return;
 const target=carouselUploadTarget;carouselUploadTarget=null;
 uploadCarousel(file,target);
};
$('pollCarousel').onpaste=event=>{
 if(busy||!carousel.canManage||$('carouselUpload').disabled||candidateDialog.open||voteDialog.open)return;
 const files=ResourceImageTools.pastedImages(event);
 if(!files.length)return;
 event.preventDefault();
 if(files.length!==1)return message('轮播图每次只能粘贴一张图片',true);
 const slide=carouselSlide();
 if(slide?.imageUrl&&!confirm('用粘贴的图片替换当前轮播图？原图将被删除。'))return;
 uploadCarousel(files[0],slide);
};
function uploadCarousel(file,target){
 carouselMutate(async()=>{
  message('正在压缩并上传轮播图片…');const blob=await compress(file,1600);let slide=target;
  if(!slide){const created=await api('/api/polls/carousel',{method:'POST',body:'{}'});carouselApply(created);slide=carouselSlide()}
  const body=new FormData();body.append('id',slide.id);body.append('revision',String(slide.revision));body.append('image',blob,'carousel.'+({'image/webp':'webp','image/png':'png','image/jpeg':'jpg'}[blob.type]));
  return api('/api/polls/carousel/upload',{method:'POST',body});
 },'轮播图片已保存');
}
$('carouselPrevious').onclick=()=>carouselMove(-1);$('carouselNext').onclick=()=>carouselMove(1);
$('pollCarousel').onkeydown=e=>{if(e.key==='ArrowLeft'){e.preventDefault();carouselMove(-1)}if(e.key==='ArrowRight'){e.preventDefault();carouselMove(1)}};
attachRules($('createForm'));$('reloadList').onclick=async()=>{if(busy)return;const recover=!account&&!!token();if(recover)await refreshPollAccount();await loadList();if(recover&&account&&active)await openPoll(active.id)};$('newPoll').onclick=()=>{$('createForm').hidden=false;$('pollTitle').focus()};$('cancelCreate').onclick=()=>{$('createForm').hidden=true;$('newPoll').focus()};
$('createForm').onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;++selection;$('createSubmit').disabled=true;try{const j=await api('/api/polls',{method:'POST',body:JSON.stringify({title:$('pollTitle').value,description:$('pollDescription').value,participantLimit:Number($('pollLimit').value),rules:readRules($('createForm'))})});active=j.poll;await loadList();busy=false;render();$('createForm').hidden=true;$('createForm').reset();attachRules($('createForm'));const u=new URL(location.href);u.searchParams.set('id',active.id);if(!inMainSite)history.replaceState(null,'',u);message('投票已发起，现已开放投稿。')}catch(e){message(e.message,true)}finally{busy=false;$('createSubmit').disabled=false}};
// Match the main site's icons and TX_DARK_MODE preference.

const mainThemeIcons={light:"<svg viewBox=\"0 0 24 24\" width=\"22\" height=\"22\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><path d=\"M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z\"/></svg>",dark:"<svg viewBox=\"0 0 24 24\" width=\"22\" height=\"22\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\"><circle cx=\"12\" cy=\"12\" r=\"4\"/><line x1=\"12\" y1=\"2\" x2=\"12\" y2=\"5\"/><line x1=\"12\" y1=\"19\" x2=\"12\" y2=\"22\"/><line x1=\"2\" y1=\"12\" x2=\"5\" y2=\"12\"/><line x1=\"19\" y1=\"12\" x2=\"22\" y2=\"12\"/><line x1=\"4.22\" y1=\"4.22\" x2=\"6.34\" y2=\"6.34\"/><line x1=\"17.66\" y1=\"17.66\" x2=\"19.78\" y2=\"19.78\"/><line x1=\"4.22\" y1=\"19.78\" x2=\"6.34\" y2=\"17.66\"/><line x1=\"17.66\" y1=\"6.34\" x2=\"19.78\" y2=\"4.22\"/></svg>"};
function applyVoteTheme(dark){

 const button=$('theme');button.innerHTML=mainThemeIcons[dark?'dark':'light'];
 button.title=dark?'日间模式':'夜间模式';button.setAttribute('aria-label',dark?'切换至日间模式':'切换至夜间模式');button.setAttribute('aria-pressed',String(dark));
}
$('theme').onclick=SiteTheme.toggle;
SiteTheme.subscribe(applyVoteTheme);
async function refreshPollAccount(){if(token()){try{account=(await api('/api/account/session')).account}catch(e){message(e.message,true);if(e.status===401){sessionStorage.removeItem('ADMIN_TOKEN');localStorage.removeItem('tx_user');if(inMainSite)window.parent.postMessage({type:'tx-poll:expired'},location.origin)}}}$('accountName').textContent=account?account.username+(account.kind==='admin'?' · 管理员':''):token()?'身份待确认':'未登录';$('loginHint').hidden=!!account||!!token();$('newPoll').hidden=account?.kind!=='admin';}
(async()=>{await refreshPollAccount();const [list]=await Promise.all([loadList(),loadCarousel()]),id=new URL(location.href).searchParams.get('id');if(id)await openPoll(id);else if(list.length)await openPoll(list[0].id)})();
window.addEventListener('beforeunload',e=>{if(busy){e.preventDefault();e.returnValue=''}});window.addEventListener('pagehide',()=>{clearPreviews();clearInterval(deadlineTimer)});
})();
