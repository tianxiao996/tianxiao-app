/* The main grid owns one public page. Account and editor requests keep their own authorization. */
window.ResourceCatalog = (() => {
 'use strict';
 const $ = id => document.getElementById(id);
 const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
 const validId = id => typeof id === 'string' && !['__proto__','constructor','prototype'].includes(id) && /^[a-zA-Z0-9_-]{1,160}$/.test(id);
 const strings = (list, accept) => Array.isArray(list) ? [...new Set(list.filter(accept))] : [];
 const nat = n => Number.isSafeInteger(n) && n >= 0;
 let ready = false, counts = null, loadedKey = '', inFlight = null, lastQuery, lastOptions;
 let favoriteRequest, pendingUpdate;
 const sizeOrders = ['size-desc','size-asc'];
 let sizeOrder = '';
 function selectSizeOrder(value) {
  sizeOrder = sizeOrders.includes(value) ? value : '';
  const select = $('catalogSort');
  if (select) select.value = sizeOrder;
 }
 class CatalogError extends Error {
  constructor(kind, message, http=0) { super(message); this.kind = kind; this.http = http; }
 }
 const invalid = message => { throw new CatalogError('data',message); };
 const categoriesValid = list => Array.isArray(list) && list.every(row => object(row) &&
   typeof row.key === 'string' && row.key.trim() && typeof row.label === 'string');
 function checkPage(data) {
  const p = data?.pagination, site = data?.page;
  if (data?.format !== 'page-v1' || data.contractVersion !== 1 || !nat(data.siteRevision) ||
      !object(p) || !object(site) || !object(data.categoryCounts) || !nat(data.categoryCounts.all) ||
      !Object.values(data.categoryCounts).every(nat) || !Array.isArray(data.resources))
   invalid('返回的资源目录格式不完整');
  if (!nat(p.total) || p.total > data.categoryCounts.all || p.pageSize !== PAGE_SIZE ||
      p.totalPages !== Math.ceil(p.total / PAGE_SIZE) || !Number.isSafeInteger(p.page) ||
      p.page < 1 || p.page > Math.max(1,p.totalPages) ||
      data.resources.length !== Math.min(PAGE_SIZE,p.total - (p.page-1)*PAGE_SIZE))
   invalid('目录总数与当前页条数不一致');
  if (('categories' in site && !categoriesValid(site.categories)) ||
      ('banner' in site && (!Array.isArray(site.banner) || site.banner.some(row => !object(row) || typeof row.url !== 'string'))) ||
      ['notice','commentUrl','galleryContent'].some(key => key in site && typeof site[key] !== 'string'))
   invalid('站点设置格式有误');
  const ids = new Set();
  for (const m of data.resources) {
   if (!object(m) || !validId(m.id) || ids.has(m.id) || typeof m.title !== 'string' ||
       !m.title.trim() || typeof m.tags !== 'string' || !nat(m.resourceRevision) ||
       !Array.isArray(m.images) || m.images.length > 1 || m.images.some(url => typeof url !== 'string'))
    invalid('目录中有无效或重复的资源');
   ids.add(m.id);
  }
  if (data.selectedId != null && !ids.has(data.selectedId)) invalid('定位结果与返回页不一致');
  return data;
 }
 async function online(url, options, signal, validate, timeout) {
  const ctl = new AbortController(), cancel = () => ctl.abort();
  if (signal?.aborted) throw new DOMException('已取消','AbortError');
  signal?.addEventListener('abort',cancel,{once:true});
  const timer = setTimeout(cancel,timeout);
  try {
   let response;
   try { response = await fetch(url,{...options,signal:ctl.signal,credentials:'omit'}); }
   catch (error) { throw new CatalogError('network',ctl.signal.aborted ? '连接超时' : '无法连接资源服务'); }
   if (!response.ok) {
    const status = response.status;
    if(status===429)throw new CatalogError('throttled','请求过于频繁，请稍后重试',status);
    throw new CatalogError([400,401,403,404,410].includes(status) ? 'rejected' : 'network',
      status === 404 || status === 410 ? '资源不存在或已下架' : '服务返回 HTTP '+status,status);
   }
   let data;
   try { data = await response.json(); }
   catch (error) {
    if (ctl.signal.aborted || error instanceof TypeError) throw new CatalogError('network','读取响应时连接中断');
    invalid('服务返回的内容不是有效 JSON');
   }
   return validate(data);
  } finally {
   clearTimeout(timer); signal?.removeEventListener('abort',cancel);
  }
 }
 // Both names serve the same public Worker. Never send account or editor requests here.
 const alternateOrigin='https://tianxiao.2865036763.workers.dev';
 const transient=error=>error?.kind==='network' && [0,408,500,502,503,504].includes(error.http);
 let preferAlternateUntil=0;
 function liveRead(url,options,signal,validate,timeout,report=()=>{}) {
  const primary=new URL(url);
  if(primary.origin!==new URL(WORKER_BASE).origin ||
     !(primary.pathname==='/api/data' && primary.searchParams.get('format')==='page' ||
       primary.pathname==='/api/resource-detail' && !options.method))
   return Promise.reject(new Error('无效的公开资源地址'));
  const backup=new URL(alternateOrigin);
  backup.pathname=primary.pathname;backup.search=primary.search;
  const routes=Date.now()<preferAlternateUntil?[backup,primary]:[primary,backup];
  return new Promise((resolve,reject)=>{
   const ctl=new AbortController();
   let delayed,started=0,failed=0;
   function settle(done,value) {
    if(ctl.signal.aborted)return;
    clearTimeout(delayed);signal?.removeEventListener('abort',cancel);
    ctl.abort();done(value);
   }
   function cancel(){settle(reject,new DOMException('已取消','AbortError'))}
   if(signal?.aborted){cancel();return}
   signal?.addEventListener('abort',cancel,{once:true});
   async function tryRoute() {
    if(ctl.signal.aborted || started>=routes.length)return;
    const endpoint=routes[started++],label=endpoint===primary?'主接口':'第二实时接口';
    const began=performance.now();
    const note=message=>report(label,message+'（'+Math.round(performance.now()-began)+' ms）');
    report(label,'读取中');
    try {
     const data=await online(endpoint,{...options,redirect:'error'},ctl.signal,validate,timeout);
     if(ctl.signal.aborted)return;
     preferAlternateUntil=endpoint===primary?0:Date.now()+120000;
     note('成功');
     if(started===2 && !failed)report(endpoint===primary?'第二实时接口':'主接口','已取消，另一路已成功');
     settle(resolve,data);
    } catch(error) {
     if(ctl.signal.aborted)return;
     note(error.http?'HTTP '+error.http:error.message);
     // A refusal, a rate limit or an invalid result is not a reason to try another host.
     failed++;
     if(!transient(error) || failed===routes.length){settle(reject,error);return}
     if(started===1){clearTimeout(delayed);tryRoute()}
    }
   }
   // Leave healthy connections alone; a slow request can still win the race.
   delayed=setTimeout(tryRoute,2500);
   tryRoute();
  });
 }
 async function withBackup(readOnline, readBackup, signal) {
  try { return await readOnline(); }
  catch (error) {
   if (signal?.aborted || error.kind === 'rejected' || !window.ResourceCatalogFallback) throw error;
   try { return await readBackup(); }
   catch (backupError) {
    if (signal?.aborted) throw backupError;
    console.warn('备用资源读取失败',backupError.message);
    throw new CatalogError(error.kind || 'network',error.message+'；备用资料暂不可用');
   }
  }
 }
 function remember(action,...args) {
  try { Promise.resolve(window.ResourceCatalogFallback?.[action]?.(...args)).catch(()=>{}); } catch (_) {}
 }
 async function readOnlinePage(query,signal,timeout=12500,report) {
  const personal = query.ids || query.blocked || query.random || query.locate;
  const url = new URL(WORKER_API);
  url.searchParams.set('format','page');
  let options = {cache:'no-cache'};
  if (personal) options = {method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(query)};
  else for (const key of ['page','q','category','sort']) if (query[key]) url.searchParams.set(key,query[key]);
  const data = await liveRead(url,options,signal,checkPage,timeout,report);
  if ((data.sort || '') !== (query.sort || '')) invalid('返回的排序与所选顺序不一致');
  if (data.siteRevision < (window.ResourceCatalogFallback?.knownRevision?.() ?? -1))
   invalid('服务器返回了较旧的目录版本');
  return data;
 }
 async function readBackupPage(query,signal,report=()=>{}) {
  if (!query.sort && (query.page||1)===1 && (!query.category||query.category==='all') && !query.q && !query.blocked?.length &&
      query.ids===undefined && !query.random && !query.locate) {
   try {
    const data=await online('catalog-fallback/home.json',{cache:'no-cache'},signal,checkPage,4500);
    if(data.pagination.page!==1 || data.pagination.total!==data.categoryCounts.all ||
       data.siteRevision<(window.ResourceCatalogFallback?.knownRevision?.()??-1)) invalid('备用首页与当前目录不一致');
    report('备用首页','成功');
    remember('rememberPage',query,data);
    return {...data,catalogSource:'snapshot',catalogUpdated:data.page.updated||''};
   } catch(error) {
    if(signal?.aborted)throw error;
    report('备用首页',error.http?'HTTP '+error.http:error.message);
   }
  }
  try {
   if(!window.ResourceCatalogFallback)throw Error('备用脚本未加载');
   const data=checkPage(await ResourceCatalogFallback.page(query,{signal}));
   report('备用分片',data.catalogSource==='cache'?'使用缓存':'成功');
   return data;
  }catch(error){
   if(!signal?.aborted)report('备用分片',String(error.message).slice(0,100));
   throw error;
  }
 }
 function readPage(query,signal) {
  return withBackup(async()=>{
   const data=await readOnlinePage(query,signal);
   if(!signal?.aborted)remember('rememberPage',query,data);
   return data;
  },()=>readBackupPage(query,signal),signal);
 }
 function detail(id,signal,minRevision) {
  function check(data, summary = false) {
   const m = data?.metadata;
   if (!data?.success || !object(m) || m.id !== id || !nat(m.resourceRevision) ||
       typeof m.title !== 'string' || typeof m.tags !== 'string' ||
       (summary ? typeof m.hasCloud !== 'boolean' || typeof m.hasExternal !== 'boolean' : typeof m.desc !== 'string') ||
       !Array.isArray(m.images) || m.images.some(item => typeof item !== 'string'))
    invalid('详情资料格式不完整');
   if (m.resourceRevision < minRevision) invalid('现有详情早于目录版本');
   return data;
  }
  return withBackup(async()=>{
   let data;
   const url = WORKER_BASE+'/api/resource-detail?id='+encodeURIComponent(id);
   try { data=await liveRead(url,{cache:'no-cache'},signal,check,7000); }
   catch(error) { if ([401,403,404,410].includes(error.http)) remember('forgetDetail',id); throw error; }
   if (!signal?.aborted) remember('rememberDetail',id,data);
   return data;
  },async()=>{
   const data = await window.ResourceCatalogFallback.detail(id,{signal,minRevision});
   return check(data,data.catalogSource === 'summary');
  },signal);
 }
 function sourceLabel(data) {
  if (!data.catalogSource) return '';
  const label=data.catalogSource==='snapshot'?'正在显示备用目录快照':'正在显示此浏览器保存的目录';
  return label+'（版本 '+data.siteRevision+'）';
 }
 let diagnostic = {kind:'就绪',http:0,ms:0};
 function record(kind,http,start,trace={}) { diagnostic = {kind,http:http||0,ms:Math.max(0,Math.round(performance.now()-start)),trace:{...trace}}; }
 async function copyDiagnostic() {
  const versions=Array.from(navigator.userAgent.matchAll(/(Edg|Firefox|CriOS|Chrome|Version)\/([\d.]+)/g));
  const browser=versions.at(-1);
  const name=browser?.[1]==='Version'&&/Safari\//.test(navigator.userAgent)?'Safari':browser?.[1];
  const info=['资源目录诊断','类型 '+diagnostic.kind,'HTTP '+(diagnostic.http||'无'),'耗时 '+diagnostic.ms+' ms',
    ...Object.entries(diagnostic.trace||{}).map(([k,v])=>k+' '+v),
    '浏览器 '+(browser?name+' '+browser[2]:'未知')].join('\n');
  try { await navigator.clipboard.writeText(info);showToast('诊断信息已复制'); }
  catch (_) { const field=document.createElement('textarea');field.value=info;document.body.append(field);field.select();
   const done=document.execCommand('copy');field.remove();if(done)showToast('诊断信息已复制');else prompt('复制诊断信息',info); }
 }
 function status(message,retry=false) {
  const panel = $('catalogStatus');
  panel.querySelector('span').textContent = message;
  const [action,diagnostics] = panel.querySelectorAll('button');
  action.textContent = pendingUpdate ? '更新本页' : '重试连接';
  action.hidden = !retry;
  diagnostics.hidden = !retry || Boolean(pendingUpdate);
  panel.hidden = !message;
 }
 function pageLoading(page=null) {
  if(page!==null)$('catalogPageLoadingText').textContent='正在加载第 '+page+' 页…';
  $('catalogPageLoading').hidden=page===null;
  $('mainScroll').classList.toggle('catalog-paging',page!==null);
 }
 function queryFor(page) {
  const query = {page,category:currentCat,q:submittedResourceSearch};
  if (sizeOrder) query.sort = sizeOrder;
  if (currentCat === '收藏') query.ids = strings([...favorites],validId);
  else { const blocked = getBlockedTags(); if (blocked.length) query.blocked = blocked; }
  return query;
 }
 function saveBrowse(page,category,q,top,sort=sizeOrder) {
  // An overlay may own the history entry. Still allow clearing a previous search.
  if ((history.state?.page || history.state?.resourceEditorHost) && (q || !history.state?.resourceBrowse?.q)) return;
  try {
   history.replaceState({...history.state,resourceBrowse:{page,category,q,top,sort}},'');
  } catch (_) {}
 }
 function savePosition() {
  if (!ready || !loadedKey || !$('catalogPageLoading').hidden) return;
  const query = JSON.parse(loadedKey);
  saveBrowse(currentPage,query.category,query.q,$('mainScroll').scrollTop,query.sort || '');
 }
 function clearEmptySearch(event) {
  if (event.isComposing || !submittedResourceSearch || $('search').value.trim()) return;
  submittedResourceSearch='';
  go(1);
 }
 function setSettings(data) {
  const settings = data.page;
  // A later page may reflect another editor's changes. Keep the owner’s unsaved settings and base revision together.
  if (window.resourceLoadedSettings && (isEditMode || window.resourceSiteRevision === data.siteRevision)) return;
  window.resourceLoadedSettings = {banner:settings.banner||[],notice:settings.notice||'',categories:settings.categories||[],
    galleryContent:settings.galleryContent||'',commentUrl:settings.commentUrl||''};
  window.resourceSiteRevision = data.siteRevision;
  if (Array.isArray(settings.banner)) { bannerSlides = settings.banner; renderBanner(); }
  if (typeof settings.notice === 'string') noticeText = settings.notice;
  if (settings.categories) { categoryList = settings.categories; renderNav(); }
  try {
   if (Array.isArray(settings.banner)) localStorage.setItem(BANNER_KEY,JSON.stringify(settings.banner));
   if (settings.categories) persistCategories();
   for (const [field,key] of [['notice',NOTICE_KEY],['galleryContent',GALLERY_KEY],['commentUrl',COMMENT_URL_KEY]])
    if (typeof settings[field] === 'string') localStorage.setItem(key,settings[field]);
  } catch (_) {}
 }
 function render(data,query,options) {
  const box = $('box'), previous = [...box.childNodes], oldPage = currentPage, oldMax = maxPageCount;
  const fragment = document.createDocumentFragment();
  for (const m of data.resources) {
   const card = createResourceCard(m);
   card.classList.add('active-render'); fragment.append(card);
  }
  try {
   box.replaceChildren(fragment);
   for (const slider of box.querySelectorAll('.slider-box')) initSliderTrack(slider);
   initCardFavorites(); initCompactCards(); addLinkJumpButtons(); renderAllTagPills();
   window.ResourceSize?.render(); window.ResourceWork?.render(); initImagePreview();
   if (box.querySelectorAll(':scope > .card.active-render .card-preview-title').length !== data.resources.length)
    throw Error('部分卡片预览未完成');
   setSettings(data);
   selectSizeOrder(query.sort);
   currentPage = data.pagination.page; maxPageCount = data.pagination.totalPages;
   renderResourcePagination(); counts = data.categoryCounts; updateNavCounts();
  } catch (error) {
   box.replaceChildren(...previous); currentPage = oldPage; maxPageCount = oldMax; throw error;
  }
  _cloudLoadDone = true;
  loadedKey = JSON.stringify({...queryFor(currentPage)});
  box.dataset.catalogSource = data.catalogSource || 'online';
  const heading = $('catalogHeading');
  if (heading) {
   heading.textContent = query.q ? '搜索结果 · '+data.pagination.total+' 款' : '作品一览';
   heading.setAttribute('aria-live','polite');
  }
  setResourceLoadState('ready','资源已加载'); $('globalLoadingOverlay').classList.remove('show');
  $('cloudProgress').style.display = 'none'; updateResourceEmptyState();
  $('resourceEmptyState').hidden = data.resources.length > 0;
  // A cached page is a first paint. Only a completed failure offers a retry.
  status('');
  if (options.top != null) $('mainScroll').scrollTop = options.top;
  else if (options.scroll) $('mainScroll').scrollTop = 0;
  savePosition(); loadViewCounts(data.resources.map(row=>row.id));
  try {
   if (sessionStorage.getItem('TX_SHOW_NOTICE') === '1') { sessionStorage.removeItem('TX_SHOW_NOTICE'); openNoticePanel(); }
  } catch (error) { console.warn('公告暂不可用',error.message); }
 }
 function start(query,options={}) {
  const key = JSON.stringify(query);
  if (inFlight?.key === key && !options.force) return inFlight.promise;
  inFlight?.controller.abort();
  pendingUpdate=null;
  if (!query.q && (lastQuery?.q || history.state?.resourceBrowse?.q)) {
   // A reload can fire pagehide before the unfiltered page arrives.
   loadedKey='';
   currentPage=1;
   saveBrowse(1,query.category,'',0);
   $('box').replaceChildren();
   $('pagination').replaceChildren();
   const heading=$('catalogHeading');
   if (heading) heading.textContent='作品一览';
  }
  const controller = new AbortController();
  const started=performance.now();
  let firstReady;
  const request={key,controller,target:query.page,paging:Boolean(_cloudLoadDone&&options.paginate&&query.page!==currentPage),
   promise:new Promise(resolve=>{firstReady=resolve})};
  inFlight=request;lastQuery=query;lastOptions=options;
  const active=()=>inFlight===request&&!controller.signal.aborted;
  if(request.paging){
   renderResourcePagination(request.target);
   pageLoading(request.target);
   $('resourceEmptyState').hidden=true;
  }else if(!_cloudLoadDone)setResourceLoadState('loading','正在加载资源目录…');
  else{status('正在加载…');$('resourceEmptyState').hidden=true}
  $('box').setAttribute('aria-busy','true');
  let shown=null,interacted=false,networkError=null,backupError=null,backupStarted=false,timer,retryTimer;
  const trace={'页码':query.page||1,'显示':'尚未显示本次请求的目录'};
  const report=(key,value)=>{if(active())trace[key]=value};
  const backupController=new AbortController();
  const markInteraction=event=>{
   if(shown && $('mainScroll').contains(event.target))interacted=true;
  };
  const events=['pointerdown','keydown','wheel','touchmove'];
  const syncHint=setTimeout(()=>{
   if(active() && shown?.catalogSource)status(sourceLabel(shown)+'，正在自动更新…');
  },3000);
  for(const event of events)document.addEventListener(event,markInteraction,{capture:true,passive:true});
  // Keep a cached page usable during a bounded automatic recovery. A new
  // navigation aborts this request, its timers, event listeners and both routes.
  const delays=[4000,15000,45000];
  let retryCount=0,waiting=false;
  function wake(){
   if(!active()||!waiting||document.hidden||navigator.onLine===false)return;
   waiting=false;clearTimeout(retryTimer);networkError=null;
   trace['后台重连']=String(++retryCount);
   status(sourceLabel(shown)+'，正在自动更新…',true);
   live();
  }
  function onNetwork(){preferAlternateUntil=0;wake()}
  function onVisible(){if(!document.hidden)wake()}
  function onPageShow(event){if(event.persisted)wake()}
  function watchRecovery(){
   waiting=true;
   clearTimeout(syncHint);
   window.addEventListener('online',onNetwork);
   window.addEventListener('pageshow',onPageShow);
   document.addEventListener('visibilitychange',onVisible);
   if(retryCount<delays.length)retryTimer=setTimeout(wake,delays[retryCount]);
  }
  function stopRecovery(){
   waiting=false;clearTimeout(retryTimer);
   window.removeEventListener('online',onNetwork);
   window.removeEventListener('pageshow',onPageShow);
   document.removeEventListener('visibilitychange',onVisible);
  }
  const finish=()=>{
   stopRecovery();clearTimeout(syncHint);clearTimeout(timer);backupController.abort(); for(const event of events)document.removeEventListener(event,markInteraction,true);
   if(inFlight===request){
    if(request.paging){
     pageLoading();
     if(_cloudLoadDone)renderResourcePagination();
    }
    inFlight=null;$('box').setAttribute('aria-busy','false');
   }
   firstReady(null);
  };
  const showError=(error,kind)=>{
   if(!active())return;
   const name=kind||error.kind||'network';
   const label={throttled:'请稍后再试',render:'资源显示失败',data:'资源目录校验失败',rejected:'无法读取该目录',network:'资源目录连接失败'}[name]||'资源读取失败';
   const message=name==='throttled'?error.message:label+'：'+error.message;
   console.warn(message);
   if(name==='rejected'&&(shown||[401,403].includes(error.http))){
    $('box').replaceChildren();$('pagination').replaceChildren();$('resourceEmptyState').hidden=true;
    counts=null;updateNavCounts();loadedKey='';_cloudLoadDone=false;trace['显示']='目录未显示';
   }
   record(name,error.http,started,trace);
   if (_cloudLoadDone && loadedKey) selectSizeOrder(JSON.parse(loadedKey).sort);
   const restorePage=request.paging&&_cloudLoadDone;
   if(_cloudLoadDone)status(restorePage?'第 '+request.target+' 页加载失败，当前显示第 '+currentPage+' 页。'+message:message,true);
   else{setResourceLoadState('error',label,message);$('cloudProgress').style.display='none';}
   finish();
   if(restorePage)$('catalogStatus').scrollIntoView({block:'nearest'});
  };
  const publish=data=>{
   if(!active())return;
   const offline=Boolean(data.catalogSource);
   if(shown && data.siteRevision<shown.siteRevision) return;
   if(shown && (data.siteRevision===shown.siteRevision || interacted || history.state?.page || history.state?.resourceEditorHost)){
    if(!offline){
     remember('rememberPage',query,data);
     if(data.siteRevision===shown.siteRevision){
      // Thumbnail optimizations can change independently of the resource revision.
      const byId=new Map(data.resources.map(row=>[row.id,row]));
      if(!interacted&&!history.state?.page) for(const card of $('box').children){
       const src=byId.get(card.dataset.cardId)?.images?.[0];
       if(typeof src==='string'&&/^https?:\/\//i.test(src))for(const img of card.querySelectorAll('.slider-box img,.card-thumb img'))
        if(img.getAttribute('src')!==src)img.src=src;
      }
      $('box').dataset.catalogSource='online';trace['显示']='实时目录';status('');
     } else {
      // Do not reorder cards under the user's finger. Keep the response for the update button.
      pendingUpdate={query,data};
      trace['显示']='已收到新版，等待更新本页';
      status('目录有更新',true);
     }
     record('online',200,started,trace);
    }
    return;
   }
   if(request.paging)pageLoading();
   try{render(data,query,shown?{top:$('mainScroll').scrollTop}:options);}
   catch(error){showError(error,'render');return;}
   if(!offline)remember('rememberPage',query,data);
   request.paging=false;shown=data;firstReady(data);
   if(offline && performance.now()-started>=3000)status(sourceLabel(data)+'，正在自动更新…');
   $('box').setAttribute('aria-busy','false');
   trace['显示']=offline?sourceLabel(data):'实时目录';
   record(data.catalogSource||'online',offline?0:200,started,trace);
  };
  const settleOffline=()=>{
   if(!active()||!networkError)return;
   if(shown){
    record(networkError.kind,networkError.http,started,trace);
    if(transient(networkError)){
     watchRecovery();
     const plan=retryCount<delays.length?'，稍后自动重试':'，恢复联网后自动重试';
     status(sourceLabel(shown)+'；'+networkError.message+plan,true);
    } else {
     status(sourceLabel(shown)+'；'+networkError.message,true);finish();
    }
   }else if(backupError) showError(networkError);
  };
  const backup=()=>{
   if(!active()||backupStarted)return;backupStarted=true;
   readBackupPage(query,backupController.signal,report).then(data=>{if(!active())return;publish(data);settleOffline();},
    error=>{if(!active())return;backupError=error;console.warn('备用目录读取失败',error.message);settleOffline();});
  };
  controller.signal.addEventListener('abort',finish,{once:true});
  // Begin the live read immediately. A cache hit can paint before the network settles.
  function live(){
   delete trace['主接口'];delete trace['第二实时接口'];
   // Keep the selected work when recovering an offline random pick.
   const lookup=query.random && shown?.selectedId ? {...query,random:false,locate:shown.selectedId} : query;
   readOnlinePage(lookup,controller.signal,12500,report).then(data=>{
    if(!active())return;
    publish(data);finish();
   },error=>{
    if(!active())return;
    networkError=error;
    if(error.kind==='throttled'){
     if(shown){record(error.kind,error.http,started,trace);status(error.message,true);finish()}
     else showError(error);
     return;
    }
    if(error.kind==='rejected'){remember('forgetPage',query);showError(error);return;}
    clearTimeout(timer);
    if(shown){settleOffline();return;}
    backup();settleOffline();
   });
  }
  live();
  if (!options.force && !query.random) {
   try {const cached=window.ResourceCatalogFallback?.peekPage?.(query);if(cached)publish(checkPage(cached));}
   catch(error){console.warn('已忽略无效的目录缓存',error.message);}
  }
  if(!shown && active()) timer=setTimeout(backup,3000);
  return request.promise;
 }
 function go(page) {
  if (!ready) return;
  // A cosmetic refresh must not send the user back to the last displayed page.
  if(!page&&inFlight?.paging&&JSON.stringify(queryFor(inFlight.target))===inFlight.key)return inFlight.promise;
  const query = queryFor(page || currentPage);
  const key=JSON.stringify(query);
  if(inFlight?.paging&&key===loadedKey){
   inFlight.controller.abort();
   lastQuery=query;lastOptions={scroll:Boolean(page)};
   if(page)scrollMainToTop();
   return;
  }
  if (!page && inFlight && JSON.stringify(query)===loadedKey && inFlight.key===loadedKey) {
   initCardFavorites();initCompactCards();return inFlight.promise;
  }
  if (!inFlight && key === loadedKey && $('catalogStatus').hidden) {
   initCardFavorites(); initCompactCards(); updateNavCounts();
   if (page) scrollMainToTop();
   return;
  }
  return start(query,{scroll:Boolean(page),paginate:Boolean(page)&&JSON.stringify({...query,page:currentPage})===loadedKey});
 }
 function reload() {
  if(pendingUpdate && !inFlight){
   const {query,data}=pendingUpdate;
   pendingUpdate=null;
   if(query===lastQuery && data.siteRevision >= (window.ResourceCatalogFallback?.knownRevision?.() ?? -1)){
    try{
     render(data,query,{top:$('mainScroll').scrollTop});
     return Promise.resolve(data);
    }catch(error){
     console.warn('应用目录更新失败，重新读取',error.message);
    }
   }
  }
  return start(lastQuery || queryFor(currentPage),{...lastOptions,force:true});
 }
 function boot() {
  if (ready) return reload();
  ready = true;
  for (const event of ['input','search','compositionend']) $('search').addEventListener(event,clearEmptySearch);
  if (!sessionStorage.getItem('ADMIN_TOKEN')) {
   try { favorites = new Set(strings(JSON.parse(localStorage.getItem(FAV_KEY)||'[]'),validId)); } catch (_) { favorites = new Set(); }
  }
  // A document reload doesn't reopen a detail panel. Don't keep a stale
  // detail marker from an old tab that would block future position updates.
  if (history.state?.page === 'cardDetail' && !$('cardDetailPage')?.getClientRects().length) {
   const next = {...history.state};
   delete next.page;
   try { history.replaceState(next,''); } catch (_) {}
  }
  const state = history.state?.resourceBrowse;
  selectSizeOrder(state?.sort);
  $('catalogSort')?.addEventListener('change',event=>{
   const next = event.target.value;
   if (next === sizeOrder) return;
   selectSizeOrder(next);
   go(1);
  });
  let top = 0;
  if (object(state) && nat(state.page) && state.page > 0 && typeof state.category === 'string' && typeof state.q === 'string') {
   // Only Back/Forward should resurrect a search in a new document. Refresh
   // starts at the top of the same category, before reading cache or network.
   const restoreSearch = performance.getEntriesByType?.('navigation')?.[0]?.type === 'back_forward';
   const reset = state.q !== '' && !restoreSearch;
   currentCat = state.category;
   currentPage = reset ? 1 : state.page;
   submittedResourceSearch = reset ? '' : state.q;
   top = !reset && nat(state.top) ? state.top : 0;
   renderNav();
  }
  $('search').value = submittedResourceSearch;
  return start(queryFor(currentPage),{top});
 }
 function focusSelection(data) {
  if (!data?.selectedId) return;
  const card = $('box').querySelector('[data-card-id="'+CSS.escape(data.selectedId)+'"]');
  if (!card) return;
  card.scrollIntoView({behavior:'smooth',block:'center'}); card.classList.add('card-shake');
  setTimeout(()=>card.classList.remove('card-shake'),1500);
  return card;
 }
 function allCategory() { currentCat='all'; submittedResourceSearch=''; $('search').value=''; renderNav(); }
 async function random() {
  allCategory(); const data = await start({...queryFor(1),random:true},{scroll:true,force:true});
  if (!data) return;
  const card = focusSelection(data);
  showToast(card ? '🎲 抽到了：'+card.querySelector('.g-name').textContent.slice(0,20) : '当前筛选条件下没有作品');
 }
 async function locate(card) {
  allCategory(); const data = await start({...queryFor(1),locate:card.dataset.cardId},{scroll:true});
  if (data && !focusSelection(data)) openCardDetail(card);
 }
 function cardForId(id) {
  if (!validId(id)) return null;
  return $('box').querySelector('[data-card-id="'+CSS.escape(id)+'"]') ||
   createResourceCard({id,title:'正在读取作品…',tags:'',images:[],resourceRevision:0});
 }
 function cancelFavorites() { favoriteRequest?.abort(); favoriteRequest = null; }
 async function showFavorites(page=1) {
  cancelFavorites();
  const controller = new AbortController(); favoriteRequest = controller;
  const panel = $('favoritePanelPage'), grid = $('favPanelGrid'), account = currentUser;
  panel.style.display = 'flex'; grid.textContent = '正在读取收藏…';
  try {
   const ids = strings([...favorites],validId);
   const data = ids.length ? await readPage({category:'收藏',q:'',page,ids},controller.signal) : null;
   if (favoriteRequest !== controller || account !== currentUser) return;
   renderFavoriteRows((data?.resources || []).map(createResourceCard));
   if (!data || data.pagination.totalPages < 2) return;
   for (const [number,title] of [[data.pagination.page-1,'上一页'],[data.pagination.page+1,'下一页']]) {
    if (number < 1 || number > data.pagination.totalPages) continue;
    const button=document.createElement('button'); button.type='button'; button.textContent=title;
    button.onclick=()=>showFavorites(number); grid.append(button);
   }
  } catch (error) {
   if (favoriteRequest !== controller || account !== currentUser) return;
   grid.textContent='收藏读取失败。'; const retry=document.createElement('button');retry.type='button';retry.textContent='重试';
   retry.onclick=()=>showFavorites(page);grid.append(retry);
  }
 }
 async function cardsById(ids) {
  const list = strings(ids,validId), cards = [], account = currentUser;
  for (let i=0; i<list.length; i+=PAGE_SIZE) {
   const data=await readPage({page:1,category:'收藏',q:'',ids:list.slice(i,i+PAGE_SIZE)});
   if (account !== currentUser) throw Error('账号已切换');
   cards.push(...data.resources.map(createResourceCard));
  }
  return cards;
 }
 window.addEventListener('pagehide',savePosition);
 return {boot,go,reload,random,locate,cardForId,detail,savePosition,showFavorites,cancelFavorites,cardsById,categoriesValid,
  copyDiagnostic,reloadAfterEdit:()=>start(queryFor(currentPage),{force:true}),
  count:key=>counts && Object.hasOwn(counts,key) ? counts[key] : ''
 };
})();
