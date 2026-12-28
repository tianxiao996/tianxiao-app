import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const PAGE_SIZE = 30;
const BUCKETS = 32;
const API = 'https://api.tian-xiao.com/api/data';
const SEARCH_VERSION = 2;
const SIZE_VERSION = 1;
const SCHEMA = 'catalog-snapshot-v1';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'catalog-fallback');
const manifestFile = join(root, 'manifest.json');
const hash = value => createHash('sha256').update(value).digest('hex');
const pick = (record, keys) => Object.fromEntries(keys.filter(k => Object.hasOwn(record, k)).map(k => [k, record[k]]));

function metadata(raw) {
  assert(raw && typeof raw.id === 'string' && raw.id && typeof raw.title === 'string' && typeof raw.tags === 'string');
  assert(Array.isArray(raw.images) && raw.images.length <= 1 && raw.images.every(x => typeof x === 'string'));
  for (const key of ['isPinned', 'isFav', 'hasCloud', 'hasExternal']) assert.equal(typeof raw[key], 'boolean');
  assert(Number.isSafeInteger(raw.resourceRevision));
  const row = pick(raw, ['id', 'title', 'tags', 'hasExternal', 'hasCloud', 'isPinned', 'isFav', 'resourceRevision', 'images']);
  if (Number.isSafeInteger(raw.createdAt) && raw.createdAt > 0) row.createdAt = raw.createdAt;
  if (raw.size != null) {
    assert(typeof raw.size === 'object' && !Array.isArray(raw.size));
    row.size = pick(raw.size, ['bytes', 'label', 'source']);
    assert(Object.values(row.size).every(x => ['string', 'number'].includes(typeof x)));
  } else if (Object.hasOwn(raw, 'size')) row.size = null;
  for (const key of ['gameVersion', 'releaseDate', 'originalTitle', 'rjCode', 'company', 'translationTeam', 'portingTeam', 'officialUrl']) {
    if (Object.hasOwn(raw, key)) { assert.equal(typeof raw[key], 'string'); row[key] = raw[key]; }
  }
  return row;
}
function settings(page) {
  assert(page && Array.isArray(page.categories) && Array.isArray(page.banner));
  const result = { banner: page.banner.map(b => pick(b, ['url', 'link', 'label'])) };
  assert(result.banner.every(b => Object.values(b).every(v => typeof v === 'string')));
  result.categories = page.categories.map(c => {
    assert(typeof c.key === 'string' && c.key.trim() && typeof c.label === 'string');
    return pick(c, ['key', 'label']);
  });
  for (const key of ['notice', 'galleryContent', 'commentUrl', 'updated']) {
    if (Object.hasOwn(page, key)) { assert.equal(typeof page[key], 'string'); result[key] = page[key]; }
  }
  return result;
}
function idBucket(id) {
  let n = 0;
  for (let i = 0; i < id.length; i++) n = (Math.imul(n, 31) + id.charCodeAt(i)) >>> 0;
  return n % BUCKETS;
}
async function publicGet(format, page, etag) {
  const url = new URL(API);
  url.searchParams.set('format', format);
  if (page !== undefined) url.searchParams.set('page', String(page));
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { redirect: 'error', headers: etag ? { 'If-None-Match': etag } : {}, signal: AbortSignal.timeout(30000) });
      if (res.status === 304 && etag) return { unchanged: true };
      if (!res.ok) throw Error('Public catalog returned HTTP ' + res.status);
      const body = await res.json();
      assert(Number.isSafeInteger(body.siteRevision) && body.siteRevision >= 0 && body.schemaVersion === 3 && body.contractVersion === 1);
      return { body, etag: res.headers.get('etag') || '' };
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise(done => setTimeout(done, attempt * 750));
    }
  }
}
async function sourcePages(list) {
  const rows = [];
  let first, totalPages;
  for (let page = 1; page === 1 || page <= totalPages; page++) {
    const { body } = await publicGet('page', page);
    assert.equal(body.format, 'page-v1', 'Paged API not yet available');
    const n = body.pagination;
    assert(n?.page === page && n.pageSize === PAGE_SIZE && Number.isSafeInteger(n.total) && n.total >= 0 && n.totalPages === Math.ceil(n.total / PAGE_SIZE));
    assert.equal(body.siteRevision, list.siteRevision, 'Revision changed while syncing');
    assert.deepEqual(settings(body.page), settings(list.page), 'Site settings changed while syncing');
    if (page === 1) { first = body; totalPages = n.totalPages; }
    assert.equal(n.total, first.pagination.total);
    assert.equal(body.resources.length, Math.min(PAGE_SIZE, n.total - rows.length));
    rows.push(...body.resources.map(metadata));
  }
  assert.equal(new Set(rows.map(x => x.id)).size, rows.length, 'Duplicate published ID');
  return rows;
}
async function previous() {
  try { return JSON.parse(await readFile(manifestFile, 'utf8')); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
}
export function homePage(m, rows) {
  assert.equal(rows.length, Math.min(PAGE_SIZE,m.total));
  return {format:'page-v1', siteRevision:m.siteRevision, schemaVersion:m.schemaVersion, contractVersion:m.contractVersion,
    page:settings(m.page), resources:rows.map(metadata), categoryCounts:m.categoryCounts,
    pagination:{page:1,pageSize:PAGE_SIZE,total:m.total,totalPages:Math.ceil(m.total/PAGE_SIZE)}};
}
async function writeHome(m, rows) {
  const path = join(root,'home.json');
  const data = JSON.stringify(homePage(m,rows))+'\n';
  const old = await readFile(path,'utf8').catch(e => { if (e.code !== 'ENOENT') throw e; });
  if (old === data) return;
  const pending = join(root,'.home-'+m.snapshot);
  await writeFile(pending,data);
  await rename(pending,path);
}
async function syncExistingHome(m) {
  assert(/^[0-9a-f]{64}$/.test(m.snapshot));
  await writeHome(m, m.total ? JSON.parse(await readFile(join(root,m.snapshot,'p/0/1.json'),'utf8')) : []);
}
export async function generate({ bootstrap = false, refresh = false } = {}) {
  const old = await previous();
  const check = await publicGet('list', undefined, !refresh && old?.format === SCHEMA && old.searchVersion === SEARCH_VERSION && old.sizeVersion === SIZE_VERSION ? old.sourceETag : '');
  if (check.unchanged) { await syncExistingHome(old); console.log('Public catalog is unchanged.'); return; }
  const list = check.body;
  assert.equal(list.format, 'list-v1');
  assert(Array.isArray(list.resources));
  assert(!old || list.siteRevision >= old.siteRevision, 'Public source returned an older revision');
  // Only the initial migration uses list-v1. Its four pinned entries in revision 136
  // have no pinTime, so stable partition is identical to the live home order.
  if (bootstrap) assert(!old && list.siteRevision === 136, 'Bootstrap is specific to the verified baseline');
  const rows = bootstrap ? list.resources.map(metadata).sort((a,b) => Number(b.isPinned) - Number(a.isPinned)) : await sourcePages(list);
  assert.equal(new Set(rows.map(x => x.id)).size, rows.length);
  const page = settings(list.page);
  const digest = hash(JSON.stringify([SCHEMA, SEARCH_VERSION, SIZE_VERSION, list.siteRevision, page, rows]));
  if (old?.snapshot === digest) { await syncExistingHome(old); console.log('Public catalog content is unchanged.'); return; }
  const texts = rows.map(r => (r.title + ' ' + r.tags).toUpperCase());
  const stride = texts.reduce((max, t) => Math.max(max, t.length + 1), 1);
  const groups = ['all', ...page.categories.map(c => c.key).filter(k => k !== 'all')];
  assert.equal(new Set(groups).size, groups.length);
  const categoryCounts = Object.create(null);
  const files = new Map();
  // Fetch just the searchable public strings if a live search fails. Rank is the array offset.
  files.set('search.json', rows.map(r => [r.title, r.originalTitle || '', r.rjCode || '', r.company || '', r.tags, r.portingTeam || '']));
  // Simple size-sorted browsing reads one page. Filtered queries use only
  // the numeric index and the existing item shards for the selected page.
  const sizes = rows.map(row => {
    const bytes = row.size?.bytes;
    return Number.isSafeInteger(bytes) && bytes > 0 ? bytes : 0;
  });
  files.set('sizes.json', sizes);
  for (const sort of ['size-asc','size-desc']) {
    const ranks = rows.map((_,rank) => rank).sort((a,b) => {
      const x = sizes[a], y = sizes[b];
      if (!x || !y) return Number(!x) - Number(!y);
      return sort === 'size-desc' ? y - x : x - y;
    });
    for (let i=0; i<rows.length; i+=PAGE_SIZE) {
      const page = ranks.slice(i,i+PAGE_SIZE).map(rank => rows[rank]);
      files.set(sort + '/' + (i / PAGE_SIZE + 1) + '.json', page);
    }
  }
  groups.forEach((category, group) => {
    const key = category === 'all' ? '' : category.trim().toUpperCase();
    const groupRows = rows.filter((_r, i) => texts[i].includes(key));
    categoryCounts[category] = groupRows.length;
    for (let i = 0; i < groupRows.length; i += PAGE_SIZE)
      files.set('p/' + group + '/' + (i / PAGE_SIZE + 1) + '.json', groupRows.slice(i, i + PAGE_SIZE));
  });
  const ids = Array.from({ length: BUCKETS }, () => Object.create(null));
  const chars = Array.from({ length: BUCKETS }, () => Object.create(null));
  rows.forEach((row, rank) => {
    ids[idBucket(row.id)][row.id] = rank;
    files.set('items/' + rank + '.json', row);
    const t = texts[rank];
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      const bucket = chars[c % BUCKETS];
      (bucket[c] ??= []).push(rank * stride + i);
    }
  });
  for (let i = 0; i < BUCKETS; i++) { files.set('i/' + i + '.json', ids[i]); files.set('x/' + i + '.json', chars[i]); }
  const manifest = { format: SCHEMA, searchVersion:SEARCH_VERSION, sizeVersion:SIZE_VERSION, snapshot: digest, siteRevision: list.siteRevision, schemaVersion: list.schemaVersion, contractVersion: list.contractVersion,
    sourceETag: check.etag, page, pageSize: PAGE_SIZE, total: rows.length, categoryCounts, groups, stride, buckets: BUCKETS };
  await mkdir(root, { recursive: true });
  const tmp = await mkdtemp(join(root, '.build-'));
  try {
    const entries = [...files];
    for (let i = 0; i < entries.length; i += 32) {
      await Promise.all(entries.slice(i, i + 32).map(async ([path, data]) => {
        const dest = join(tmp, path);
        await mkdir(dirname(dest), { recursive: true });
        await writeFile(dest, JSON.stringify(data) + '\n');
      }));
    }
    const dest = join(root, digest);
    if (await stat(dest).then(() => true, e => { if (e.code === 'ENOENT') return false; throw e; })) throw Error('Snapshot generation already exists without its manifest');
    await rename(tmp, dest);
    const tmpManifest = join(root, '.manifest-' + digest);
    await writeFile(tmpManifest, JSON.stringify(manifest) + '\n');
    await rename(tmpManifest, manifestFile);
    await writeHome(manifest,rows.slice(0,PAGE_SIZE));
    // Own only the previous generation explicitly named by this site's manifest.
    if (old && /^[0-9a-f]{64}$/.test(old.snapshot) && old.snapshot !== digest) {
      const obsolete = resolve(root, old.snapshot);
      assert.equal(dirname(obsolete), root);
      await rm(obsolete, { recursive: true, force: true });
    }
  } finally {
    assert.equal(dirname(resolve(tmp)), root);
    await rm(tmp, { recursive: true, force: true });
  }
  console.log('Public snapshot revision %d, %d resources, %d files.', list.siteRevision, rows.length, files.size + 1);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await generate({ bootstrap: process.argv.includes('--bootstrap-list'), refresh: process.argv.includes('--refresh') });
}
