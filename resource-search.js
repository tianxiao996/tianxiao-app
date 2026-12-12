// Shared with the single-file Worker. Keep the matching rules identical on every entry point.
const ResourceSearch = (() => {
  'use strict';
  function fold(value) {
    return String(value || '').normalize('NFKC').toUpperCase()
      .replace(/[\u30a1-\u30f6]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
  }
  const compact = value => value.replace(/[\s\p{P}\u200b-\u200d\ufeff～~·]+/gu, '');
  function query(value) {
    const raw = fold(value).trim();
    if (!raw) return null;
    const joined = compact(raw);
    const terms = joined ? [...new Set(raw.split(/\s+/).map(compact).filter(Boolean))] : [raw];
    return {raw, joined, terms};
  }
  function index(row, includeId = false) {
    const title = fold(row.title);
    const prefix = /^\s*(?:【|\[)?([A-Z]{1,5}\d+)(?:】|\]|\s|\[FOXY\]|$)\s*/.exec(title);
    const name = prefix ? title.slice(prefix[0].length) : title;
    const original = fold(row.originalTitle);
    const code = prefix?.[1] || '';
    const rj = compact(fold(row.rjCode));
    const company = fold(row.company);
    const portingTeam = fold(row.portingTeam);
    const tags = fold(row.tags);
    const names = [compact(name),compact(original)];
    if (prefix) names.push(compact(title));
    if (original.includes('/')) names.push(...original.split('/').map(compact));
    const fields = [...names,code,rj,compact(company),compact(portingTeam),...tags.split(/\s+/).map(compact)].filter(Boolean);
    if (includeId) fields.push(compact(fold(row.id)));
    return {names,code,rj,fields,raw:[title,original,rj,company,portingTeam,tags,includeId ? fold(row.id) : ''].join('\n')};
  }
  function score(row, q) {
    if (!q) return 0;
    const {joined,terms} = q;
    if (!joined) return row.raw.includes(q.raw) ? 1 : 0;
    if (row.code === joined || row.rj === joined || row.names.includes(joined)) return 6;
    if (row.names.some(name => name.startsWith(joined))) return 5;
    if (row.names.some(name => name.includes(joined))) return 4;
    if (terms.length > 1 && terms.every(t => row.names.some(name => name.includes(t)))) return 3;
    if (terms.every(t => row.fields.some(field => field.includes(t)))) return 2;
    return 0;
  }
  return {query,index,score};
})();
