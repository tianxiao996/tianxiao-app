(function(root){
'use strict';
function normalizeRj(value){return String(value??'')}
function fromCard(card){const result={};if(card.dataset.resourceVersion)result.gameVersion=card.dataset.resourceVersion;if(card.dataset.resourceReleaseDate)result.releaseDate=card.dataset.resourceReleaseDate;if(card.dataset.resourceOriginalTitle)result.originalTitle=card.dataset.resourceOriginalTitle;if(card.hasAttribute('data-resource-rj'))result.rjCode=card.dataset.resourceRj;if(card.hasAttribute('data-resource-company'))result.company=card.dataset.resourceCompany;if(card.hasAttribute('data-resource-translation'))result.translationTeam=card.dataset.resourceTranslation;if(card.hasAttribute('data-resource-porting-team'))result.portingTeam=card.dataset.resourcePortingTeam;if(card.hasAttribute('data-resource-official-url'))result.officialUrl=card.dataset.resourceOfficialUrl;return result}
function workIcon(kind){
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 for(const [key,value]of Object.entries({viewBox:'0 0 24 24',width:'18',height:'18',fill:'none',stroke:'currentColor','stroke-width':'1.8','stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true',focusable:'false'}))svg.setAttribute(key,value);
 const paths={
  cart:['M3 3h2l2.4 11.4a2 2 0 0 0 2 1.6H18a2 2 0 0 0 2-1.6L21 7H6','M10 21h.01','M18 21h.01'],
  external:['M14 3h7v7','M21 3l-9 9','M10 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-5'],
  intro:['M12 5c-3-2-7-2-10-1v14c3-1 7-1 10 1 3-2 7-2 10-1V4c-3-1-7-1-10 1Zm0 0v14'],
  links:['M12 3v12m-5-5 5 5 5-5','M4 16v4h16v-4'],
  saves:['M4 3h13l4 4v14H3V4a1 1 0 0 1 1-1Z','M7 3v6h9V3','M7 21v-7h10v7'],
  comments:['M21 13a4 4 0 0 1-4 4H9l-6 4V6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3z']
 }[kind];
 for(const d of paths){const path=document.createElementNS(ns,'path');path.setAttribute('d',d);svg.append(path)}
 return svg;
}
function information(card,detailView=false){
 const meta=fromCard(card),row=document.createElement('div');row.className='resource-work-meta';
 for(const [key,label]of [...(detailView?[['gameVersion','版本号'],['releaseDate','发售日']]:[]),['rjCode','DL编号'],['company','开发者'],['translationTeam','汉化'],['portingTeam','移植者']]){
  if(!meta[key]?.trim())continue;
  const item=document.createElement('div');item.className='resource-work-item resource-work-field';item.dataset.workField=key;
  const name=document.createElement('span');name.className='resource-work-label';name.textContent=label;
  const value=document.createElement('span');value.className='resource-work-value';value.textContent=meta[key];
  item.append(name,value);row.append(item);
 }
 if(row.childElementCount)row.classList.add('has-work-fields');
 if(meta.officialUrl){
  try{
   const url=new URL(meta.officialUrl);
   if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password){
    const actions=document.createElement('div');actions.className='resource-work-actions';
    const item=document.createElement('a');item.className='resource-official-link';item.href=url.href;item.target='_blank';item.rel='noopener noreferrer';
    item.setAttribute('aria-label','正版购买（在新标签页打开）');
    const label=document.createElement('span');label.textContent='正版购买';
    item.append(workIcon('cart'),label,workIcon('external'));actions.append(item);row.append(actions);
   }
  }catch(error){}
 }
 return row.childElementCount?row:null;
}

function render(){for(const card of document.querySelectorAll('#box>.card')){const info=card.querySelector('.info-box'),description=info?.querySelector('.desc-wrap');if(!info||!description)continue;info.querySelector(':scope>.resource-work-meta')?.remove();const row=information(card);if(row)description.before(row)}}
function publisherCard(card){
 const name=card.dataset.resourcePublisher?.trim();
 if(!name&&!card.dataset.resourcePublisherAvatar)return null;
 const section=document.createElement('section');section.className='resource-publisher';section.setAttribute('aria-label','发布者');
 const image=document.createElement('img');image.width=48;image.height=48;image.alt='';
 const defaultAvatar='/assets/default-avatar.jpg';
 let avatar=defaultAvatar;
 try{
  const url=new URL(card.dataset.resourcePublisherAvatar||defaultAvatar,document.baseURI);
  if(url.origin==='https://api.tian-xiao.com'&&/^\/api\/user\/avatar\/file\/[a-f0-9]{32}\.jpg$/.test(url.pathname))avatar=url.href;
 }catch{/* Use the site's default portrait if the stored URL is invalid. */}
 image.onerror=()=>{
  if(avatar!==defaultAvatar){avatar=defaultAvatar;image.src=avatar;return}
  if(!name){image.remove();return}
  const initial=document.createElement('span');initial.className='resource-publisher-initial';
  initial.setAttribute('aria-hidden','true');initial.textContent=Array.from(name)[0];image.replaceWith(initial);
 };
 image.src=avatar;
 const text=document.createElement('div'),label=document.createElement('span');
 label.textContent='发布者';text.append(label);
 if(name){const value=document.createElement('strong');value.textContent=name;text.append(value)}
 section.append(image,text);
 return section;
}
function mountDetailTabs(body,card){
 const area=document.createElement('div');area.className='detail-content';
 const nav=document.createElement('div');nav.className='detail-tablist';
 nav.setAttribute('role','tablist');nav.setAttribute('aria-label','作品详情栏目');
 area.append(nav);
 const tabs=[],panels=[];
 function select(index){
  const scrolled=area.isConnected&&area.getBoundingClientRect().top<body.getBoundingClientRect().top;
  tabs.forEach((tab,i)=>{
   const active=i===index;tab.setAttribute('aria-selected',String(active));
   tab.tabIndex=active?0:-1;panels[i].hidden=!active;
  });
  if(scrolled)body.scrollTop+=area.getBoundingClientRect().top-body.getBoundingClientRect().top-8;
  if(tabs[index].id==='detail-tab-comments')window.initCommentFold?.();
  if(tabs[index].id==='detail-tab-saves')showSaves(panels[index]);
  if(tabs[index].id==='detail-tab-links'){
   if(root.canPrepareDownload?.(card))root.prepareDownloadCaptcha?.(card.dataset.cardId,panels[index]);
  }else root.CaptchaPreparation?.discard('download');
 }
 function showSaves(panel){
  if(root.GameSaveSection){
   root.GameSaveSection.mount(panel,{id:card.dataset.cardId,title:card.querySelector('.g-name')?.textContent||'',card});
  }else if(document.readyState!=='complete'){
   panel.textContent='正在加载玩家存档…';
   root.addEventListener('load',showPendingSaves,{once:true});
  }else panel.textContent='玩家存档未能加载，请刷新页面后重试。';
 }
 function showPendingSaves(){
  const panel=area.querySelector('#detail-panel-saves');
  if(panel?.isConnected&&!panel.hidden)showSaves(panel);
 }
 for(const [key,label,selector] of [
  ['intro','游戏简介','.detail-synopsis'],['links','获取链接','.detail-actions'],
  ['saves','玩家存档',null],['comments','评论区','#commentSection']
 ]){
  const tab=document.createElement('button'),panel=document.createElement('section');
  tab.type='button';tab.id='detail-tab-'+key;tab.setAttribute('role','tab');
  panel.id='detail-panel-'+key;panel.className='detail-tab-panel';panel.setAttribute('role','tabpanel');
  panel.setAttribute('aria-labelledby',tab.id);panel.tabIndex=0;
  tab.setAttribute('aria-controls',panel.id);tab.append(workIcon(key),document.createTextNode(label));
  const index=tabs.length;tabs.push(tab);panels.push(panel);
  tab.addEventListener('click',()=>select(index));
  nav.append(tab);area.append(panel);
  if(key==='saves')continue;
  const content=body.querySelector(selector);
  if(key==='links'||!content){
   const heading=document.createElement('h2');heading.className='detail-section-title';
   heading.textContent=key==='links'?'资源下载':label;panel.append(heading);
  }
  if(content)panel.append(content);
  else{
   const empty=document.createElement('p');empty.className='detail-section-empty';
   empty.textContent=key==='intro'?'暂无游戏简介。':key==='links'?'暂无下载链接。':'暂无评论。';panel.append(empty);
  }
 }
 nav.addEventListener('keydown',event=>{
  const index=tabs.indexOf(event.target);if(index<0)return;
  const next={ArrowRight:(index+1)%tabs.length,ArrowLeft:(index+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1}[event.key];
  if(next===undefined)return;
  event.preventDefault();select(next);tabs[next].focus({preventScroll:true});
 });
 select(0);body.append(area);
}
let detailGeneration=0;
function detail(card){
 const generation=++detailGeneration;
 const body=document.getElementById('cardDetailBody');
 requestAnimationFrame(()=>{
  const heading=body?.querySelector('.detail-title-gradient');
  if(generation!==detailGeneration||!heading)return;
  body.querySelector('.resource-work-detail')?.remove();
  body.querySelector('.resource-publisher')?.remove();
  body.querySelector('.detail-original-title')?.remove();
  const original=card.dataset.resourceOriginalTitle;
  if(original?.trim()){
   const subtitle=document.createElement('p');subtitle.className='detail-original-title';subtitle.dataset.workField='originalTitle';
   const label=document.createElement('span');label.className='detail-original-label';label.textContent='游戏原名';
   const value=document.createElement('span');value.className='resource-work-value';value.textContent=original;
   subtitle.append(label,value);heading.after(subtitle);
  }
  const row=information(card,true);
  if(row){
   row.classList.add('resource-work-detail');
   const panel=body.querySelector('.quiet-detail-meta');
   if(panel)panel.append(row);
   else (body.querySelector('.detail-date')||body.querySelector('.detail-title-gradient'))?.after(row);
  }
  const publisher=publisherCard(card);
  const intro=body.querySelector('#detail-panel-intro');
  if(publisher&&intro)intro.prepend(publisher);
 });
}
root.ResourceWork={fromCard,normalizeRj,render,detail,mountDetailTabs};
if(typeof document!=='undefined'){const refresh=root.refreshUI;if(refresh)root.refreshUI=function(...args){const r=refresh.apply(this,args);render();return r};const open=root.openCardDetail;if(open)root.openCardDetail=function(card,...args){const r=open.call(this,card,...args);detail(card);return r};for(const name of ['enterAdmin','exitAdmin']){const fn=root[name];if(fn)root[name]=async function(...args){const r=await fn.apply(this,args);render();return r}}render();const box=document.getElementById('box');if(box){let queued=false;new MutationObserver(()=>{if(queued)return;queued=true;requestAnimationFrame(()=>{queued=false;render()})}).observe(box,{childList:true})}}
if(typeof module!=='undefined'&&module.exports)module.exports={normalizeRj};
})(typeof window!=='undefined'?window:globalThis);
