// History is account-only. No list, titles or timestamps are written to browser storage.
(() => {
 'use strict';
 const byId = id => document.getElementById(id);
 const dialog = byId('browseHistory'), body = byId('historyBody'), status = byId('historyStatus');
 const count = byId('historyCount'), clear = byId('historyClear'), page = 'browseHistory';
 const path = '/api/account/history';
 const trash = 'M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14m-8 4v6m4-6v6';
 const clock = 'M3 10a9 9 0 1 1 1 6M3 4v6h6M12 7v5l3 2';
 let session = null, mode = '', parent = '', ticket = 0, reader = null, mutating = false;
 let items = [], storedCount = 0, scroll = 0;
 function token() {
  try {
   const admin = sessionStorage.getItem('ADMIN_TOKEN');
   if (admin) return admin;
   if (!currentUser?.sessionToken || currentUser.isAdmin) return '';
   // A logout or a login in a second tab invalidates this tab's account.
   const saved = JSON.parse(localStorage.getItem('tx_user') || 'null');
   return (saved?.sessionToken || saved?.token) === currentUser.sessionToken ? currentUser.sessionToken : '';
  } catch { return ''; }
 }
 function cancelRead() {
  ticket++;
  reader?.abort();
  reader = null;
 }
 function reset() {
  cancelRead();
  mode = parent = '';
  scroll = storedCount = 0;
  body.removeAttribute('aria-busy');
  mutating = false;
  items = [];
  if (dialog.open) dialog.close();
  body.replaceChildren();
  status.replaceChildren();
  count.textContent = '';
  status.hidden = clear.hidden = count.hidden = true;
 }
 function accountChanged() {
  const key = token();
  if (key === (session?.key || '')) return;
  if (mode) {
   reset();
   if (history.state?.page === page) forgetPage();
  }
  session = key ? {key, writes:Promise.resolve(), missed:false} : null;
 }
 function live(s) { return !!s && session === s && token() === s.key; }
 function visible(s) { return live(s) && mode === 'list' && dialog.open; }
 function forgetPage() {
  const next = {...history.state};
  delete next.page;
  history.replaceState(next, '');
 }
 async function request(s, method, payload, controller = new AbortController()) {
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
   const response = method === 'GET' ? await accountRead(path, s.key, controller.signal) :
    await fetch(USER_API + path, {
     method, cache:'no-store', credentials:'omit', redirect:'error', signal:controller.signal,
     headers:{Authorization:'Bearer ' + s.key, 'Content-Type':'application/json'},
     body:JSON.stringify(payload), keepalive:method === 'POST'
    });
   if (response.status === 401) throw Object.assign(Error('登录已过期，请重新登录'), {expired:true});
   if (!response.ok) throw Error();
   const data = await response.json();
   if (data?.success !== true) throw Error();
   return data;
  } finally { clearTimeout(timer); }
 }
 // Capture the account before loading. Never attribute a guest visit or an old request to a new login.
 function begin(cardId) {
  accountChanged();
  const s = session;
  if (!s || !cardId) return;
  return () => {
   if (!live(s)) return;
   s.writes = s.writes.then(() => {
    if (live(s)) return request(s, 'POST', {cardId});
   }).catch(() => { s.missed = true; });
  };
 }
 function element(tag, cls, label) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (label !== undefined) el.textContent = label;
  return el;
 }
 function icon(d) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns,'svg'), p = document.createElementNS(ns,'path');
  svg.setAttribute('viewBox','0 0 24 24');
  svg.setAttribute('aria-hidden','true');
  p.setAttribute('d',d);
  svg.append(p);
  return svg;
 }
 function message(text = '', retry = false) {
  status.replaceChildren();
  status.hidden = !text;
  if (!text) return;
  status.append(element('span','',text));
  if (retry) {
   const button = element('button','bh-retry','重新加载');
   button.type = 'button';
   button.onclick = () => refresh(false);
   status.append(button);
  }
 }
 function dayPart(time) { return new Date(time + 8 * 3600000).toISOString().slice(0,16); }
 function row(item, time) {
  const box = element('div','bh-row');
  const link = element('button','bh-work');
  link.type = 'button';
  link.onclick = () => view(item.id);
  const cover = element('span','bh-cover');
  cover.append(icon('M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M14 9h.01'));
  if (typeof item.cover === 'string' && /^https?:\/\//i.test(item.cover)) {
   const img = new Image();
   img.alt = ''; img.loading = 'lazy'; img.decoding = 'async'; img.referrerPolicy = 'no-referrer';
   img.onerror = () => img.remove();
   img.src = item.cover;
   cover.append(img);
  }
  const copy = element('span','bh-info');
  const title = element('strong','',item.title);
  title.title = item.title;
  copy.append(title);
  const meta = element('span','bh-meta');
  const platform = String(item.tags || '').split(/[\s,，、]+/).find(t => /^(安卓|iOS|PC|Android|Windows|MacOS)$/i.test(t));
  if (platform) meta.append(element('span','bh-platform',platform));
  if (item.size) meta.append(element('span','',item.size));
  meta.append(element('span','bh-time',time));
  copy.append(meta);
  link.append(cover,copy);
  const remove = element('button','bh-remove');
  remove.type = 'button';
  remove.setAttribute('aria-label','删除记录 ' + item.title);
  remove.title = '删除这条记录';
  remove.append(icon(trash));
  remove.onclick = () => erase(item.id);
  box.append(link,remove);
  return box;
 }
 function draw() {
  const fragment = document.createDocumentFragment();
  count.hidden = !items.length;
  clear.hidden = !storedCount;
  count.textContent = items.length + ' 部';
  clear.disabled = false;
  if (!items.length) {
   const empty = element('div','bh-empty');
   empty.append(icon(clock),element('strong','', storedCount ? '暂无可查看的作品' : '还没有浏览记录'),
    element('span','', storedCount ? '已下架的作品不再显示，你仍可清空记录。' : '登录后打开的作品会出现在这里。'));
   fragment.append(empty);
  }
  const now = Date.now(), today = dayPart(now).slice(0,10), yesterday = dayPart(now - 86400000).slice(0,10);
  let group, previous = '';
  for (const item of items) {
   const date = dayPart(item.viewedAt), day = date.slice(0,10);
   if (day !== previous) {
    previous = day;
    const label = day === today ? '今天' : day === yesterday ? '昨天' :
     (day.slice(0,4) === today.slice(0,4) ? '' : day.slice(0,4) + ' 年 ') + Number(day.slice(5,7)) + ' 月 ' + Number(day.slice(8)) + ' 日';
    group = element('section','bh-group');
    group.append(element('h3','',label));
    fragment.append(group);
   }
   group.append(row(item,date.slice(11)));
  }
  body.replaceChildren(fragment);
  body.scrollTop = scroll;
 }
 async function refresh(quiet) {
  const s = session;
  if (!visible(s) || mutating) return;
  cancelRead();
  const seq = ticket;
  const controller = reader = new AbortController();
  if (!quiet) message('正在读取浏览历史…');
  body.setAttribute('aria-busy','true');
  try {
   await s.writes;
   if (!visible(s) || seq !== ticket) return;
   const data = await request(s, 'GET', null, controller);
   if (!visible(s) || seq !== ticket) return;
   if (!Array.isArray(data.items)) throw Error();
   if (quiet) scroll = body.scrollTop;
   items = data.items;
   storedCount = data.storedCount ?? items.length;
   draw();
   message(s.missed ? '部分浏览记录未能同步，请检查网络。' : '');
   s.missed = false;
  } catch (error) {
   if (!visible(s) || seq !== ticket) return;
   if (error.expired) { items = []; body.replaceChildren(); count.hidden = clear.hidden = true; }
   message(error.expired ? error.message : '暂时无法同步浏览历史', !error.expired);
  } finally {
   if (seq === ticket) { reader = null; body.removeAttribute('aria-busy'); }
  }
 }
 async function erase(id) {
  const s = session;
  if (!visible(s) || mutating) return;
  if (!id && !confirm('确定清空这个账号的全部浏览历史吗？其他设备上的记录也会清空。')) return;
  cancelRead();
  mutating = clear.disabled = true;
  const seq = ticket;
  const index = items.findIndex(it => it.id === id);
  body.setAttribute('aria-busy','true');
  message();
  try {
   // A read on immediate reopen must wait for this deletion as well.
   const remove = s.writes.then(() => live(s) && request(s, 'DELETE', id ? {cardId:id} : {clear:true}));
   s.writes = remove.catch(() => {});
   await remove;
   if (!visible(s) || seq !== ticket) return;
   scroll = body.scrollTop;
   items = id ? items.filter(it => it.id !== id) : [];
   storedCount = id ? Math.max(0, storedCount - 1) : 0;
   if (!id) s.missed = false;
   draw();
   (body.querySelectorAll('.bh-remove')[Math.min(index,items.length-1)] || byId('historyBack')).focus({preventScroll:true});
  } catch (error) {
   if (!visible(s) || seq !== ticket) return;
   if (error.expired) { items = []; body.replaceChildren(); count.hidden = clear.hidden = true; }
   message(error.expired ? error.message : '删除结果未确认，请重新加载核对。', !error.expired);
  } finally {
   if (seq === ticket) { mutating = clear.disabled = false; body.removeAttribute('aria-busy'); }
  }
 }
 function present() {
  mode = 'list';
  dialog.showModal();
  refresh(false);
 }
 function open() {
  accountChanged();
  if (!session || mode) return;
  parent = byId('adminIdentityDialog')?.open ? 'admin' : 'user';
  history.pushState({...history.state,page},'');
  present();
 }
 function view(id) {
  if (mutating || !visible(session)) return;
  const card = ResourceCatalog.cardForId(id);
  if (!card) return message('这部作品暂不可用',true);
  scroll = body.scrollTop;
  cancelRead();
  mode = 'detail';
  dialog.close();
  if (parent === 'admin') byId('adminIdentityDialog').close();
  else byId('userHomeModal').classList.remove('show');
  openCardDetail(card);
 }
 function back(event) {
  if (mode === 'detail' && event.state?.page === page) {
   closeCardDetail();
   if (!live(session)) { reset(); forgetPage(); return true; }
   if (parent === 'admin') byId('adminIdentityDialog').showModal();
   else byId('userHomeModal').classList.add('show');
   present();
   return true;
  }
  if (mode === 'list') { reset(); return true; }
  if (mode === 'detail' && !event.state?.page) reset();
  if (!mode && event.state?.page === page) { forgetPage(); return true; }
  return false;
 }
 function leave() {
  if (history.state?.page === page) history.back();
  else reset();
 }
 byId('userBrowseHistory').onclick = open;
 byId('historyBack').onclick = leave;
 clear.onclick = () => erase();
 dialog.addEventListener('cancel', e => { e.preventDefault(); leave(); });
 dialog.addEventListener('click', e => {
  if (e.target !== dialog) return;
  const r = dialog.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) leave();
 });
 window.addEventListener('storage', e => { if (!e.key || e.key === 'tx_user') accountChanged(); });
 window.addEventListener('pageshow', e => { if (e.persisted) { accountChanged(); if (mode === 'list') refresh(true); } });
 document.addEventListener('visibilitychange', () => {
  if (!document.hidden) { accountChanged(); if (mode === 'list') refresh(true); }
 });
 if (history.state?.page === page) forgetPage();
 window.BrowseHistory = {open,begin,accountChanged,back};
})();
