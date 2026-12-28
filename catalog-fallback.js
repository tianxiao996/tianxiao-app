(() => {
  'use strict';
  const BASE = 'catalog-fallback/';
  const STORAGE = 'TX_PUBLIC_CATALOG_PAGES_V1';
  const PAGE_SIZE = 30;
  const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
  const publicFields = ['id','title','tags','hasExternal','hasCloud','isPinned','isFav','resourceRevision','createdAt','images','gameVersion','releaseDate','originalTitle','rjCode','company','translationTeam','portingTeam','officialUrl'];
  const state = { revision: -1, pages: [], details: [] };
  const personal = new Map();
  const assets = new Map();
  const searchIndexes = new WeakMap();
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE));
    if (Number.isSafeInteger(saved?.revision) && Array.isArray(saved.pages) && Array.isArray(saved.details)) {
      Object.assign(state, { revision: saved.revision, pages: saved.pages, details: saved.details });
    }
  } catch { /* Storage may be disabled. */ }
  function persist() {
    try {
      let raw = JSON.stringify(state);
      while (raw.length > 500000 && (state.pages.length || state.details.length)) {
        const morePages = (state.pages.at(-1)?.time || Infinity) <= (state.details.at(-1)?.time || Infinity);
        (morePages ? state.pages : state.details).pop();
        raw = JSON.stringify(state);
      }
      localStorage.setItem(STORAGE, raw);
    } catch { /* The tab retains recent pages if storage is unavailable. */ }
  }
  function advance(revision) {
    if (!Number.isSafeInteger(revision) || revision < state.revision) return false;
    if (revision > state.revision) {
      state.revision = revision;
      state.pages = [];
      state.details = [];
      personal.clear();
      persist();
    }
    return true;
  }
  window.addEventListener?.('storage', event => {
    if (event.key !== STORAGE || !event.newValue) return;
    try {
      const saved = JSON.parse(event.newValue);
      if (Number.isSafeInteger(saved.revision) && saved.revision > state.revision && Array.isArray(saved.pages) && Array.isArray(saved.details)) {
        Object.assign(state, { revision:saved.revision, pages:saved.pages, details:saved.details });
        personal.clear();
      }
    } catch { /* Another tab may have cleared or replaced its local data. */ }
  });
  function put(key, value, records) {
    const i = records.findIndex(r => r.key === key);
    if (i >= 0) records.splice(i, 1);
    records.unshift({ key, value, time: Date.now() });
    records.splice(12);
    persist();
  }
  const pick = (obj, keys) => Object.fromEntries(keys.filter(k => Object.hasOwn(obj,k)).map(k => [k,obj[k]]));
  function publicRow(row, detail = false) {
    const copy = pick(row, publicFields);
    if (row.size && typeof row.size === 'object') copy.size = pick(row.size, ['bytes','label','source']);
    else if (Object.hasOwn(row,'size') && row.size === null) copy.size = null;
    if (detail) Object.assign(copy, pick(row, ['desc','publisherName','publisherAvatar']));
    return copy;
  }
  const unique = list => [...new Set(list || [])].sort();
  const terms = s => String(s || '').trim().toUpperCase().split(/\s+/).filter(Boolean);
  function keyFor(q) {
    return JSON.stringify([q.page || 1, terms(q.q), q.category || 'all', unique(q.blocked), q.ids === undefined ? null : unique(q.ids), q.locate || '', !!q.random, ...(q.sort ? [q.sort] : [])]);
  }
  const sensitive = q => q.ids !== undefined || q.category === '收藏' || q.blocked?.length || q.q || q.locate;
  function rememberPage(q, value) {
    if (value?.format !== 'page-v1' || value.pagination?.pageSize !== PAGE_SIZE ||
        !Array.isArray(value.resources) || value.resources.length > PAGE_SIZE || !advance(value.siteRevision)) return;
    if (q.random) return;
    const key = keyFor(q);
    const copy = pick(value, ['format','siteRevision','schemaVersion','contractVersion','page','pagination','categoryCounts','selectedId','sort']);
    copy.resources = value.resources.map(r => publicRow(r));
    if (sensitive(q)) {
      personal.delete(key);
      personal.set(key, { value:copy, time:Date.now() });
      if (personal.size > 12) personal.delete(personal.keys().next().value);
    } else put(key, copy, state.pages);
  }
  function rememberDetail(id, value) {
    if (value?.success && value.metadata?.id === id && advance(value.siteRevision)) {
      put(id, { success:true, siteRevision:value.siteRevision, metadata:publicRow(value.metadata,true) }, state.details);
    }
  }
  function forgetDetail(id) {
    state.details = state.details.filter(r => r.key !== id);
    persist();
  }
  function forgetPage(q = {}) {
    const key = keyFor(q);
    personal.delete(key);
    state.pages = state.pages.filter(r => r.key !== key);
    persist();
  }
  function throwIfAborted(signal) {
    if (signal?.aborted) throw signal.reason || new DOMException('Aborted','AbortError');
  }
  function peekPage(q = {}) {
    if (q.random) return null;
    const key = keyFor(q);
    const row = sensitive(q) ? personal.get(key) : state.pages.find(r => r.key === key);
    if (!row || !(row.time > Date.now() - MAX_AGE) || row.value?.siteRevision !== state.revision) return null;
    return { ...row.value, catalogSource:'cache', catalogCachedAt:row.time, catalogUpdated:row.value.page.updated || '' };
  }
  async function json(path, signal, immutable = false) {
    throwIfAborted(signal);
    if (immutable && assets.has(path)) return assets.get(path);
    const abort = new AbortController();
    const cancel = () => abort.abort();
    signal?.addEventListener('abort', cancel, { once:true });
    const timer = setTimeout(cancel, 6000);
    try {
      const response = await fetch(BASE + path, { credentials:'omit', cache:immutable ? 'default' : 'no-store', signal:abort.signal });
      if (!response.ok) throw Error('备用目录请求失败（' + response.status + '）');
      const value = await response.json();
      throwIfAborted(signal);
      if (immutable) {
        assets.set(path, value);
        if (assets.size > 100) assets.delete(assets.keys().next().value);
      }
      return value;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
    }
  }
  async function manifest(signal) {
    const m = await json('manifest.json', signal);
    if (m?.format !== 'catalog-snapshot-v1' || !/^[0-9a-f]{64}$/.test(m.snapshot) || m.pageSize !== PAGE_SIZE ||
        !Array.isArray(m.groups) || !Number.isSafeInteger(m.total) || m.total < 0 || m.total !== m.categoryCounts?.all ||
        !Number.isSafeInteger(m.stride) || m.stride < 1 || m.buckets !== 32 || !m.page || !advance(m.siteRevision)) {
      throw Error('备用目录版本过旧或格式异常');
    }
    return m;
  }
  function bucket(id, count) {
    let n = 0;
    for (let i = 0; i < id.length; i++) n = (Math.imul(n, 31) + id.charCodeAt(i)) >>> 0;
    return n % count;
  }
  async function snapshotPage(q, signal) {
    const m = await manifest(signal);
    const inFlight = new Map();
    function get(file) {
      if (!inFlight.has(file)) inFlight.set(file, json(m.snapshot + '/' + file + '.json', signal, true));
      return inFlight.get(file);
    }
    const category = (q.category || 'all').trim();
    const favorites = category === '收藏';
    const blocked = favorites ? [] : unique((q.blocked || []).map(x => x.trim().toUpperCase()).filter(Boolean));
    const search = [1,2].includes(m.searchVersion) ? ResourceSearch.query(q.q) : null;
    const wanted = search ? [] : unique(terms(q.q));
    const group = m.groups.indexOf(category);
    const sort = q.sort || '';
    if (sort && (!['size-asc','size-desc'].includes(sort) || m.sizeVersion !== 1))
      throw Error('备用目录尚未同步大小索引');
    const simple = !favorites && q.ids === undefined && !blocked.length && !wanted.length && !search;
    const common = simple && (sort ? category === 'all' && !q.locate : group >= 0);
    let ranks = null;
    async function rankFor(id) {
      const part = await get('i/' + bucket(id, m.buckets));
      if (!part || typeof part !== 'object' || Array.isArray(part)) throw Error('备用编号索引异常');
      return Object.hasOwn(part,id) ? part[id] : -1;
    }
    // Positions preserve exact substring matches, including whitespace and Unicode.
    // Only positional buckets for characters in the requested terms are read.
    async function matching(term) {
      const result = new Set();
      if (term.length >= m.stride) return result;
      const codes = Array.from({ length:term.length }, (_,i) => term.charCodeAt(i));
      const lists = await Promise.all([...new Set(codes)].map(async c => {
        const shard = await get('x/' + (c % m.buckets));
        if (!shard || typeof shard !== 'object' || Array.isArray(shard)) throw Error('备用搜索索引异常');
        const positions = shard[c] || [];
        if (!Array.isArray(positions)) throw Error('备用搜索索引异常');
        return [c, new Set(positions)];
      }));
      const sets = new Map(lists);
      let rare = 0;
      for (let i = 1; i < codes.length; i++) if (sets.get(codes[i]).size < sets.get(codes[rare]).size) rare = i;
      for (const pos of sets.get(codes[rare])) {
        const start = pos - rare;
        if (start >= 0 && codes.every((c,i) => sets.get(c).has(start+i))) result.add(Math.floor(start/m.stride));
      }
      return result;
    }
    let total;
    if (common) total = m.categoryCounts[category];
    else {
      if (category !== 'all' && !favorites) wanted.push(category.toUpperCase());
      const [includes, excludes, selected, fields, sizes] = await Promise.all([
        Promise.all(wanted.map(matching)), Promise.all(blocked.map(matching)),
        q.ids !== undefined || favorites ? Promise.all(unique(q.ids).map(rankFor)).then(values => new Set(values)) : null,
        search ? get('search') : null,
        sort ? get('sizes') : null
      ]);
      let index;
      if(search){
        if(!Array.isArray(fields) || fields.length!==m.total) throw Error('备用搜索资料不完整');
        index=searchIndexes.get(fields);
        if(!index){
          index=fields.map(values=>{
            if(!Array.isArray(values) || values.length!==(m.searchVersion===2 ? 6 : 5) || values.some(s=>typeof s!=='string')) throw Error('备用搜索字段异常');
            const [title,originalTitle,rjCode,company,tags,portingTeam]=values;
            return ResourceSearch.index({title,originalTitle,rjCode,company,tags,portingTeam});
          });
          searchIndexes.set(fields,index);
        }
      }
      ranks = [];
      const scores = [];
      for (let rank = 0; rank < m.total; rank++) {
        if ((selected && !selected.has(rank)) || !includes.every(s => s.has(rank)) || excludes.some(s => s.has(rank))) continue;
        if(search){
          scores[rank]=ResourceSearch.score(index[rank],search);
          if(!scores[rank]) continue;
        }
        ranks.push(rank);
      }
      if(search)ranks.sort((a,b)=>scores[b]-scores[a]);
      if (sort) {
        if (!Array.isArray(sizes) || sizes.length !== m.total ||
            sizes.some(n => !Number.isSafeInteger(n) || n < 0)) throw Error('备用大小索引异常');
        ranks.sort((a,b) => {
          const x = sizes[a], y = sizes[b];
          if (!x || !y) return Number(!x) - Number(!y);
          return sort === 'size-desc' ? y - x : x - y;
        });
      }
      total = ranks.length;
    }
    const totalPages = Math.ceil(total/PAGE_SIZE);
    let n = Math.min(q.page || 1,totalPages) || 1;
    let selectedAt = -1;
    if (total && (q.locate || q.random)) {
      if (q.locate) {
        const rank = await rankFor(q.locate);
        if (ranks) selectedAt = ranks.indexOf(rank);
        else if (category === 'all') selectedAt = rank;
        else if (rank >= 0) {
          const matches = await matching(category.toUpperCase());
          selectedAt = [...matches].sort((a,b) => a-b).indexOf(rank);
        }
      } else selectedAt = Math.floor(Math.random()*total);
      if (selectedAt >= 0) n = Math.floor(selectedAt/PAGE_SIZE)+1;
    }
    const start = (n-1)*PAGE_SIZE;
    let resources = [];
    if (total) {
      resources = common ? await get((sort || 'p/' + group) + '/' + n)
        : await Promise.all(ranks.slice(start,start+PAGE_SIZE).map(rank => get('items/' + rank)));
    }
    if (!Array.isArray(resources) || resources.length !== Math.min(PAGE_SIZE,total-start) ||
        resources.some(row => !row || typeof row.id !== 'string' || typeof row.tags !== 'string' || typeof row.title !== 'string')) {
      throw Error('备用分页内容不完整');
    }
    if (!advance(m.siteRevision)) throw Error('已有更新的资源目录');
    const value = { format:'page-v1', ...(sort ? {sort} : {}), siteRevision:m.siteRevision, schemaVersion:m.schemaVersion, contractVersion:m.contractVersion, page:m.page, resources,
      pagination:{ page:n, pageSize:PAGE_SIZE, total, totalPages }, categoryCounts:m.categoryCounts, selectedId:selectedAt < 0 ? null : resources[selectedAt-start].id,
      catalogSource:'snapshot', catalogUpdated:m.page.updated || '' };
    rememberPage(q, value);
    return value;
  }
  async function page(q = {}, { signal } = {}) {
    try { return await snapshotPage(q,signal); }
    catch (error) {
      throwIfAborted(signal);
      const cached = peekPage(q);
      if (cached) return cached;
      throw error;
    }
  }
  async function detail(id, { signal, minRevision = 0 } = {}) {
    let snapshot;
    try { snapshot = await manifest(signal); } catch { throwIfAborted(signal); }
    const fresh = row => row?.time > Date.now()-MAX_AGE && row.value?.siteRevision === state.revision;
    const cached = state.details.find(row => row.key === id);
    if (fresh(cached) && cached.value.metadata?.resourceRevision >= minRevision)
      return { ...cached.value, catalogSource:'cache', catalogCachedAt:cached.time };

    // Page rows can keep the download entry usable even on a first detail visit.
    // Keep them distinct from a full description and never store them as one.
    for (const row of [...state.pages, ...personal.values()]) {
      if (!fresh(row)) continue;
      const item = row.value.resources?.find(item => item.id === id && item.resourceRevision >= minRevision);
      if (item) return { success:true, siteRevision:state.revision, metadata:publicRow(item), catalogSource:'summary' };
    }
    if (!snapshot) throw Error('没有可用的备用资料');
    const get = part => json(snapshot.snapshot + '/' + part + '.json', signal, true);
    const index = await get('i/' + bucket(id, snapshot.buckets));
    const rank = index && Object.hasOwn(index, id) ? index[id] : -1;
    if (!Number.isSafeInteger(rank) || rank < 0 || rank >= snapshot.total) throw Error('备用目录未收录此作品');
    const item = await get('items/' + rank);
    if (snapshot.siteRevision !== state.revision || item?.id !== id || !(item.resourceRevision >= minRevision))
      throw Error('备用资料版本与当前作品不符');
    return { success:true, siteRevision:snapshot.siteRevision, metadata:publicRow(item), catalogSource:'summary' };
  }
  window.ResourceCatalogFallback = { page, detail, peekPage, knownRevision:() => state.revision, rememberPage, rememberDetail, forgetPage, forgetDetail };
})();
