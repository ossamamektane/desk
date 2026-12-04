// Shared, plain-HTML catalog for Desk. The app's folder is its identity: apps/aims/ is "aims", named "Aims"
// (rename the folder and everything follows). config.js says only which kind of list it is.
(() => {
  'use strict';
  const ID = decodeURIComponent(location.pathname.replace(/\/[^/]*\.html?$/i, '').replace(/\/+$/, '').split('/').pop());
  const NAME = ID.charAt(0).toUpperCase() + ID.slice(1), KIND = CATALOG.kind || 'things';
  document.title = NAME; document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute('content', NAME);
  // A cached older page may not have loaded the popup helper yet: keep the full-page editors.
  if (!window.DeskModal) window.DeskModal = { supported: false, get: function () { return null; }, listen: function (t, f) { document.addEventListener(t, f); }, open: function () { return false; }, close: function () {}, isOpen: function () { return false; } };
  const $ = id => (DeskModal.isOpen() && DeskModal.get(id)) || document.getElementById(id) || DeskModal.get(id), shops = KIND === 'sites', aims = KIND === 'tasks';
  const native = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.routine);
  const toNative = m => { try { window.webkit.messageHandlers.routine.postMessage(m); } catch (_) {} };
  let nativePermission = '', nativeSent = null;
  // Where the data is kept, named after the app's folder (ID): this device's copy (localStorage ID-data, and
  // ID-reminder for the daily reminder) and the synced one (apps/ID/data.json on the "data" branch), marked with the
  // app's name. Moving in (see Former names, below): this device's copy under the former key (desk-catalog-ID) and
  // under a former name (CATALOG.was: [{ id }]), here and on GitHub, joins the data once and the former copy goes.
  const key = ID + '-data', file = 'apps/' + ID + '/data.json', branch = 'data';
  const formerKeys = [{id:ID}, ...(CATALOG.was || [])].map(w => ({key:'desk-catalog-' + w.id}));
  const former = (CATALOG.was || []).map(w => ({file:'apps/' + w.id + '/data.json'}));
  const escape = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const breakText = (value, width=16) => { const chars = Array.from(String(value)); const chunks = []; for (let i=0; i<chars.length; i+=width) chunks.push(escape(chars.slice(i,i+width).join(''))); return chunks.join('<wbr>'); };
  const siteURL = value => { try { let text = String(value).trim(); if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) text = 'https://' + text; if (!validURL(text)) return ''; return new URL(text).origin; } catch (_) { return ''; } };
  const domain = value => { try { return new URL(value).hostname.replace(/^www\./i,''); } catch (_) { return ''; } };
  // What the website field shows: only the site, never a pasted product path (https:// is implied).
  const siteField = value => { const u = siteURL(value); return u ? u.replace(/^https:\/\//i, '') : String(value).trim(); };
  const validURL = value => { try { const u = new URL(value); return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname && !u.username && !u.password; } catch (_) { return false; } };
  const optionalNumber = n => n == null || (typeof n === 'number' && Number.isFinite(n) && n >= 0);
  const validRecord = r => r && typeof r.id === 'string' && r.id && typeof r.name === 'string' && typeof r.notes === 'string' && Number.isFinite(r.modifiedAt) && Number.isFinite(r.deletedAt) && (r.type === 'category' ? shops : aims ? typeof r.done === 'boolean' : shops ? typeof r.category === 'string' && typeof r.url === 'string' && validURL(r.url) : ['exact','any'].includes(r.kind) && typeof r.brand === 'string' && (r.owned === undefined || typeof r.owned === 'boolean')) && ['costMin','costMax','timeMin','timeMax'].every(k => optionalNumber(r[k]));
  const validSettings = s => s == null || (typeof s.currency === 'string' && (!s.currency || /^[A-Z]{3}$/.test(s.currency)) && typeof s.reminders === 'boolean' && Number.isFinite(s.modifiedAt));
  const validData = d => d && (d.app == null || typeof d.app === 'string') && [1,2].includes(d.version) && validSettings(d.settings) && Array.isArray(d.items) && d.items.every(validRecord) && new Set(d.items.map(x => x.id)).size === d.items.length;
  const fresh = () => ({app: NAME, version: 2, items: []});
  let data, corrupt = false, editing = null, editVersion = null, syncTimer, busy = false, again = false, syncState = '', api = '', repo = '', path = '', lastTag = '', reloadPending = false, lastTouch = Date.now(), view = 'wanted', category = null, editingCategory = null, categorySnapshot = '', favoritesView = false, unopenedOnly = false;
  // Shops: the open More row (one at a time) and the screen it belongs to.
  let shopMenu = null, shopView;
  function showShopMenu(key) {
    shopMenu = key;
    for (const r of $('list').querySelectorAll('tr[data-shop-menu]')) r.hidden = r.dataset.shopMenu !== key;
    for (const b of $('list').querySelectorAll('[data-shop-more]')) { const on = b.dataset.shopMore === key; b.setAttribute('aria-expanded', String(on)); b.textContent = on ? 'Close' : 'More'; if (b.hasAttribute('aria-label')) b.setAttribute('aria-label', b.getAttribute('aria-label').replace(/^(More|Close)/, on ? 'Close' : 'More')); }
  }
  // Browsing marks are temporary to the current category or Favorites view.
  const openedHere = new Set();
  try { const raw = localStorage.getItem(key); data = raw == null ? fresh() : JSON.parse(raw); if (!validData(data)) throw Error('invalid'); }
  catch (_) { data = fresh(); corrupt = true; }
  const payload = () => ({app:NAME, version:2, settings:config(data), items:[...data.items].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)});
  const serialize = d => JSON.stringify({app:NAME,version:d.version,settings:config(d),items:[...d.items].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)});
  const saveLocal = next => { try { localStorage.setItem(key, JSON.stringify(next)); data = next; return true; } catch (_) { alert('Could not save on this device. Free some storage and try again.'); return false; } };
  const nextStamp = () => data.items.reduce((t,r) => Math.max(t,r.modifiedAt + 1), Math.max(Date.now(), config(data).modifiedAt + 1));
  const alive = () => data.items.filter(x => !x.deletedAt && x.type !== 'category');
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2);
  const equalRecord = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  // Deterministic last-edit-wins per record. Tombstones prevent deleted records from returning.
  function merge(remote, local=data) {
    const map = new Map(local.items.map(r => [r.id,r]));
    for (const r of remote.items) {
      const l = map.get(r.id);
      if (!l) { map.set(r.id,r); continue; }
      const winner = r.modifiedAt > l.modifiedAt || (r.modifiedAt === l.modifiedAt && JSON.stringify(r) > JSON.stringify(l)) ? r : l;
      // Independent per-device counters keep simultaneous opens from disappearing.
      if (shops && r.type !== 'category' && l.type !== 'category') {
        const counts = {}; for (const id of [...new Set([...Object.keys(l.openCounts || {}),...Object.keys(r.openCounts || {})])].sort()) counts[id] = Math.max(Number(l.openCounts?.[id]) || 0,Number(r.openCounts?.[id]) || 0);
        map.set(r.id,{...winner,...(Object.keys(counts).length ? {openCounts:counts} : {}),...(l.openedAt || r.openedAt ? {openedAt:Math.max(l.openedAt || 0,r.openedAt || 0)} : {})});
      } else map.set(r.id,winner);
    }
    const localSettings = config(local), remoteSettings = config(remote);
    let settings = remoteSettings.modifiedAt > localSettings.modifiedAt || (remoteSettings.modifiedAt === localSettings.modifiedAt && JSON.stringify(remoteSettings) > JSON.stringify(localSettings)) ? remoteSettings : localSettings;
    // Browse progress is shared independently of the latest sort-setting edit.
    if (shops && (localSettings.browseSessions || remoteSettings.browseSessions)) {
      const left=localSettings.browseSessions || {}, right=remoteSettings.browseSessions || {}, combined={};
      for (const key of [...new Set([...Object.keys(left),...Object.keys(right)])].sort()) {
        const a=cleanSession(left[key]), b=cleanSession(right[key]);
        combined[key] = a.generation === b.generation ? {generation:a.generation,opened:[...new Set([...a.opened,...b.opened])].sort()} : (a.generation > b.generation ? a : b);
      }
      settings={...settings,browseSessions:combined};
    }
    return {app:local.app, version:2, settings, items:[...map.values()]};
  }
  const header = (title,right='',detail='') => '<tr><td '+(!shops ? 'colspan="2" ' : '')+'width="100%" bgcolor="#f2f2f7" valign="bottom" height="40"><small>'+escape(title.toUpperCase())+'</small>'+(detail ? '<br><small>'+escape(detail)+'</small>' : '')+'</td><td bgcolor="#f2f2f7" align="right" valign="bottom" nowrap>'+right+'</td></tr>';
  function defaultCurrency() {
    try { const c = JSON.parse(localStorage.getItem('routine-data') || '{}').settings?.currency; if (/^[A-Z]{3}$/.test(c || '')) return c; } catch (_) {}
    try { const r = new Intl.Locale(navigator.language).maximize().region; return {MA:'MAD',FR:'EUR',DE:'EUR',ES:'EUR',GB:'GBP',US:'USD',CA:'CAD'}[r] || 'USD'; } catch (_) { return 'USD'; }
  }
  const config = d => ({currency: defaultCurrency(), reminders:false, modifiedAt:0, ...(d.settings || {}), currency:(d.settings && d.settings.currency) || defaultCurrency()});
  // The sort applies to what's still to do. "recent" (an older Belongings choice) now means Name:
  // checked items always keep the order they were checked in.
  const sortMode = d => ['name','low','high'].includes(d.settings?.sort) ? d.settings.sort : 'name';
  const shopSort = () => { const s = category === null && !favoritesView ? config(data).categorySort : config(data).siteSort; return ['name','recent','most',...(category === null && !favoritesView ? ['size'] : [])].includes(s) ? s : 'name'; };
  const cleanSession = x => ({generation:typeof x?.generation === 'string' ? x.generation : '0',opened:Array.isArray(x?.opened) ? [...new Set(x.opened.filter(v=>typeof v==='string'))].sort() : []});
  // ---------- Former names (CATALOG.was) ----------
  // This device: a copy saved under a former key or name becomes the data (or joins it), then it goes, with its
  // reminder state. One that can't be read is left as it is: never lost.
  if (!corrupt) for (const f of formerKeys) {
    try {
      const raw = localStorage.getItem(f.key); if (raw == null) continue;
      const old = JSON.parse(raw); if (!validData(old)) continue;
      const moved = {...old, app:data.app};
      if (!saveLocal(localStorage.getItem(key) == null ? moved : merge(moved))) break;
      localStorage.removeItem(f.key);
      const reminder = localStorage.getItem(f.key + '-reminder');
      if (reminder != null) { if (localStorage.getItem(key + '-reminder') == null) localStorage.setItem(key + '-reminder', reminder); localStorage.removeItem(f.key + '-reminder'); }
    } catch (_) {}
  }
  const shopOpens = r => Object.values(r.openCounts || {}).reduce((n,v) => n + (Number.isSafeInteger(v) && v > 0 ? v : 0),0);
  const quantity = r => Number.isSafeInteger(r.quantity) && r.quantity > 0 ? r.quantity : 1;
  function currencyOptions(selected) {
    const name = c => { try { return new Intl.DisplayNames([navigator.language],{type:'currency'}).of(c) || c; } catch (_) { return c; } };
    let codes = Intl.supportedValuesOf ? Intl.supportedValuesOf('currency') : ['MAD','USD','EUR','GBP'];
    if (!codes.includes(selected)) codes.push(selected);
    codes.sort((a,b) => name(a).localeCompare(name(b)));
    const top = [...new Set([selected,'USD','EUR','GBP','MAD','CAD','CHF','AED','SAR','DZD','TND','EGP','QAR','KWD','TRY','AUD','JPY','INR'])].filter(c=>codes.includes(c));
    const opt = c => '<option value="'+escape(c)+'">'+escape(name(c).slice(0,28)+' · '+c)+'</option>';
    $('currency').innerHTML = '<optgroup label="Suggested">'+top.map(opt).join('')+'</optgroup><optgroup label="All Currencies">'+codes.map(opt).join('')+'</optgroup>';
    $('currency').value=selected;
  }
  const categories = () => [...new Set([...alive().map(r => r.category), ...data.items.filter(r => r.type === 'category' && !r.deletedAt).map(r => r.name)].filter(Boolean))].sort((a,b) => a.localeCompare(b,undefined,{sensitivity:'base',numeric:true}));
  const number = n => new Intl.NumberFormat(undefined,{maximumFractionDigits:4}).format(n);
  function rangeText(a,b,unit) {
    const hasA = a != null, hasB = b != null;
    if (!hasA && !hasB) return '';
    const suffix = unit ? ' ' + unit : '';
    if (hasA && hasB) return number(a) + (a === b ? '' : '–' + number(b)) + suffix;
    return (hasA ? number(a) : 'Up to ' + number(b)) + suffix;
  }
  function costText(r) { return rangeText(r.costMin,r.costMax,config(data).currency); }
  function renderSettings() {
    if (shops) return;
    const settings = config(data); $('preferences').hidden = false;
    if (document.activeElement !== $('currency') && (!$('currency').options.length || $('currency').value !== settings.currency)) currencyOptions(settings.currency);
    $('reminders').checked = settings.reminders;
    const permission = native ? nativePermission : typeof Notification === 'undefined' ? 'unsupported' : Notification.permission;
    $('reminderStatus').textContent = permission === 'denied' ? 'Notifications are turned off in device settings.' : permission === 'unsupported' ? 'Notifications are not available in this browser.' : native ? (permission === 'default' ? 'Allow notifications to use reminders.' : '') : 'Keep Desk open for reminders in a browser.';
    $('reminderStatus').hidden = !$('reminderStatus').textContent;
  }
  // Shops: folders of sites (the data calls a folder a category), each with its count like Desk's bar, "Clothing (60)";
  // the whole row opens it. Opening is never tracked.
  function renderShops() {
    const all = alive(), q = $('search').value.trim().toLocaleLowerCase();
    const browsing = category !== null || favoritesView;
    const matches = r => [domain(r.url),r.category,r.notes].filter(Boolean).join('\n').toLocaleLowerCase().includes(q);
    const byName = (a,b) => domain(a.url).localeCompare(domain(b.url),undefined,{numeric:true,sensitivity:'base'});
    const folders = categories().filter(n => !q || n.toLocaleLowerCase().includes(q) || all.some(r => r.category === n && matches(r)));
    const view = favoritesView ? '*' : category; if (view !== shopView) { shopView = view; shopMenu = null; }
    folders.sort((a,b) => a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'}));
    $('shopViewHeading').hidden = !browsing && window.parent !== window;
    $('listBack').hidden = !browsing; $('listBack').textContent = NAME;
    $('listTitle').textContent = favoritesView ? 'Favorites' : category || (window.parent === window ? NAME : '');
    $('sortRow').hidden = true; // Shops lists folders and sites by name; no sorting to manage
    $('categoryActions').hidden = true; $('shopToolbar').hidden = true;
    $('editFolder').hidden = !browsing || favoritesView;
    const row = r => {
      const url = siteURL(r.url), title = domain(url), button = r.favorite ? 'Unfavorite' : 'Favorite';
      // In Favorites, the folder it's from sits beside the site (Name · Folder); notes go under it.
      return '<tr><td width="100%"><a href="'+escape(url)+'" target="'+(native ? '_self' : '_blank')+'" rel="noopener noreferrer">'+breakText(title,8)+'</a>'+(favoritesView && r.category ? ' <small>· '+escape(r.category)+'</small>' : '')+(r.notes ? '<br><small>'+escape(r.notes).replace(/\n/g,'<br>')+'</small>' : '')+'</td><td align="right" valign="top">'+more('site:'+r.id,title)+'</td></tr>'+menu('site:'+r.id,'<button type="button" data-favorite="'+escape(r.id)+'">'+button+'</button> <button type="button" data-edit="'+escape(r.id)+'">Edit...</button>');
    };
    // More works like Routine's Tasks: one open at a time, its actions on a row below, Close to hide them.
    const more = (key, what) => '<button type="button" data-shop-more="'+escape(key)+'" aria-expanded="'+(shopMenu === key)+'"'+(what ? ' aria-label="'+(shopMenu === key ? 'Close' : 'More')+' for '+escape(what)+'"' : '')+'>'+(shopMenu === key ? 'Close' : 'More')+'</button>';
    const menu = (key, buttons, colspan) => '<tr data-shop-menu="'+escape(key)+'"'+(shopMenu === key ? '' : ' hidden')+'><td colspan="'+(colspan || 2)+'" align="right">'+buttons+'</td></tr>';
    const section = (name, actions, menuRow) => '<table width="100%" cellpadding="8" cellspacing="0"><tr><td valign="bottom" height="40" nowrap><small>'+escape(name)+'</small></td><td align="right" valign="bottom">'+actions+'</td></tr>'+(menuRow || '')+'</table>';
    const bulk = (which, count) => count ? '<button type="button" data-needs-internet data-open-all="'+which+'">Open&nbsp;All</button> ' : '';
    let html = '';
    if (!browsing) {
      html += section('FOLDERS','<button type="button" data-add-site>Add&nbsp;Site</button> <button type="button" data-add-folder>Add&nbsp;Folder</button>');
      html += '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="hsides" rules="rows" bordercolor="#c6c6c8">';
      html += '<tr data-favorites><td width="100%"><a href="#" role="link" data-favorites>Favorites</a> ('+all.filter(r=>r.favorite).length+')</td></tr>';
      for (const name of folders) {
        const count=all.filter(r=>r.category===name).length;
        html += '<tr data-category="'+escape(name)+'"><td width="100%"><a href="#" role="link" data-category="'+escape(name)+'">'+breakText(name,16)+'</a> ('+count+')</td></tr>';
      }
      if (!folders.length) html += '<tr><td colspan="2"><small>'+(q ? 'No folders found.' : 'No folders yet.')+'</small></td></tr>';
      html += '</table>';
    } else {
      const scoped = all.filter(r=>favoritesView ? r.favorite : r.category===category), rows = scoped.filter(matches).sort(byName);
      // Sites row: Open All and Add Site; the folder's Edit sits beside its name in the heading.
      const open = bulk(favoritesView ? 'favorites' : 'folder',scoped.length);
      html += section('SITES'+(rows.length ? ' ('+rows.length+')' : ''),open+(favoritesView ? '' : '<button type="button" data-add-site>Add&nbsp;Site</button>'));
      html += '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="hsides" rules="rows" bordercolor="#c6c6c8">'+(rows.length ? rows.map(row).join('') : '<tr><td><small>'+(q ? 'No results.' : 'Nothing here yet.')+'</small></td></tr>')+'</table>';
    }
    $('list').innerHTML = html;
    if ($('categories')) $('categories').innerHTML = categories().map(n => '<option value="'+escape(n)+'"></option>').join('');
  }
  function render() {
    if (shops) return renderShops();
    if (shops) {
      const options = [['name','Name'],['recent','Recently Opened'],['most','Most Opened'],...(category === null && !favoritesView ? [['size','Most Shops']] : [])];
      const html = options.map(([v,n]) => '<option value="'+v+'">'+n+'</option>').join('');
      if ($('sort').innerHTML !== html) $('sort').innerHTML = html;
      if (document.activeElement !== $('sort')) $('sort').value = shopSort();
    } else if (document.activeElement !== $('sort')) $('sort').value = sortMode(data);
    const q = $('search').value.trim().toLocaleLowerCase(), all = alive();
    const total = rows => {
      const priced = rows.filter(r => r.costMin != null || r.costMax != null), missing = rows.length - priced.length;
      const low = priced.reduce((n,r) => n + (r.costMin == null ? 0 : r.costMin) * quantity(r), 0);
      const high = priced.reduce((n,r) => n + (r.costMax == null ? r.costMin : r.costMax) * quantity(r), 0);
      const value = !priced.length ? 'Not estimated' : Number.isFinite(low) && Number.isFinite(high) ? rangeText(low,high,config(data).currency) : 'Too large';
      return value + (missing && priced.length ? ' · '+missing+' not estimated' : '');
    };
    const matches = r => [shops ? domain(r.url) : r.name,r.notes,r.brand,r.category,r.url].filter(Boolean).join('\n').toLocaleLowerCase().includes(q);
    const sortNames = (a,b) => (shops ? domain(a.url) : a.name).localeCompare(shops ? domain(b.url) : b.name,undefined,{numeric:true,sensitivity:'base'});
    const compare = (a,b) => {
      const mode = $('sort').value;
      if (mode === 'name') return sortNames(a,b);
      const key = r => { const value = mode === 'low' ? (r.costMin ?? r.costMax) : (r.costMax ?? r.costMin); return value == null ? null : value * quantity(r); };
      const x = key(a), y = key(b);
      if (x == null || y == null) return x == null && y == null ? sortNames(a,b) : x == null ? 1 : -1;
      return (mode === 'low' ? x-y : y-x) || sortNames(a,b);
    };
    const catSort = (a,b) => a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});
    const shopCompare = (a,b) => { const mode = shopSort(); return (mode === 'recent' ? (b.openedAt || 0) - (a.openedAt || 0) : mode === 'most' ? shopOpens(b) - shopOpens(a) : 0) || sortNames(a,b); };
    const categoryCompare = (a,b) => { const x=all.filter(r=>r.category===a), y=all.filter(r=>r.category===b), mode=shopSort(); const stat = rows => mode==='size' ? rows.length : mode==='most' ? rows.reduce((n,r)=>n+shopOpens(r),0) : Math.max(0,...rows.map(r=>r.openedAt || 0)); return (mode === 'name' ? 0 : stat(y)-stat(x)) || catSort(a,b); };
    if (!shops && $('listHead')) $('listHead').hidden = window.parent !== window;
    if (shops) $('shopViewHeading').hidden = category === null && !favoritesView && window.parent !== window;
    $('listBack').hidden = !shops || (category === null && !favoritesView);
    $('listTitle').innerHTML = breakText(shops ? (favoritesView ? 'Favorites' : category || (window.parent === window ? NAME : '')) : (window.parent === window ? NAME : ''));
    $('add').hidden = shops && favoritesView;
    $('sortRow').hidden = false;
    $('categoryActions').hidden = !shops || (category === null && !favoritesView); if (shops) { $('unopenedRow').hidden = category === null && !favoritesView; $('unopenedOnly').checked = unopenedOnly; }
    const browsing = shops && (category !== null || favoritesView);
    if (shops) { $('siteSectionLabel').textContent = browsing ? 'SITES' : 'CATEGORIES'; $('newCategory').hidden = browsing; }
    const siteList = browsing ? all.filter(r=> favoritesView ? r.favorite : r.category === category).sort(shopCompare) : [];
    const visited = browsing ? openedHere : new Set();
    const urls = [...new Set(siteList.map(r=>siteURL(r.url)).filter(Boolean))], visitedCount=urls.filter(u=>visited.has(u)).length;
    const nextRecord = siteList.find(r => matches(r) && !visited.has(siteURL(r.url))), next = nextRecord ? siteURL(nextRecord.url) : '';
    if (shops) $('categoryActions').target = native ? '_self' : '_blank'; else $('openNext').target = native ? '_self' : '_blank'; $('openNext').hidden = !next; $('openNext').textContent = visitedCount ? 'Open Next' : 'Open'; if ($('categoryDot')) $('categoryDot').hidden = !next; $('nextSite').textContent = next ? (domain(next).length > 30 ? domain(next).slice(0,27) + '…' : domain(next)) + ' · ' + visitedCount + ' of ' + urls.length + ' opened' : (urls.length && visitedCount === urls.length ? 'All Opened · ' + visitedCount + ' of ' + urls.length : (q && urls.length ? 'No unopened matches · ' + visitedCount + ' of ' + urls.length + ' opened' : '')); $('nextSite').title = next ? domain(next) : ''; if(next) { if (shops) $('categoryActions').action=next; else $('openNext').href=next; $('openNext').dataset.openId=nextRecord.id; } else { if (shops) $('categoryActions').removeAttribute('action'); else $('openNext').removeAttribute('href'); delete $('openNext').dataset.openId; }
    if ($('restartBrowse')) $('restartBrowse').hidden = !!next || !urls.length || visitedCount !== urls.length;
    const shopRow = r => {
      const link = '<button type="submit" data-open-id="'+escape(r.id)+'">'+breakText(domain(r.url), 12)+'</button>';
      const detail = [favoritesView ? r.category : '',visited.has(siteURL(r.url)) ? 'Opened' : '',r.notes].filter(Boolean);
      const details = detail.length ? ' · <small>'+detail.map(x=>escape(x).replace(/\n/g,'<br>')).join(' · ')+'</small>' : '';
      const button = r.favorite ? 'Unfavorite' : 'Favorite';
      return '<tr><td width="100%"><form action="'+escape(siteURL(r.url))+'" target="'+(native ? '_self' : '_blank')+'" rel="noopener noreferrer">'+link+details+'</form></td><td align="right" nowrap><button type="button" data-favorite="'+escape(r.id)+'" aria-label="'+button+' '+escape(domain(r.url))+'">'+button+'</button> <button type="button" data-edit="'+escape(r.id)+'" aria-label="Edit '+escape(domain(r.url))+'">Edit</button></td></tr>';
    };
    let h = '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="'+(shops || aims ? 'hsides' : 'below')+'" rules="rows" bordercolor="#c6c6c8">';
    if (shops && category === null && !favoritesView && !q) {
      const names = categories().sort(categoryCompare), favorites = all.filter(r => r.favorite).sort(shopCompare);
      h += '<tr><td><button type="button" data-favorites>Favorites</button></td><td align="right"><small>'+favorites.length+'</small></td></tr>';
      for (const name of names) { const sites = [...new Set(all.filter(r => r.category === name).map(r=>siteURL(r.url)).filter(Boolean))], count = String(sites.length); h += '<tr><td width="100%"><button type="button" data-category="'+escape(name)+'">'+breakText(name)+'</button></td><td align="right" nowrap><small>'+count+'</small> <button type="button" data-edit-category="'+escape(name)+'" aria-label="Edit '+escape(name)+'">Edit</button></td></tr>'; }
      if (!names.length) h += '<tr><td colspan="2"><small>No categories yet.</small></td></tr>';
    } else {
      const list = all.filter(r => matches(r) && (!shops || !favoritesView || r.favorite) && (!shops || category === null || r.category === category) && (!shops || !browsing || !unopenedOnly || !visited.has(siteURL(r.url)))).sort(shops ? shopCompare : compare);
      let groups;
      // Checked items are never re-sorted: each goes to the bottom when checked, so a mistaken check is easy to find and undo.
      const byChecked = rows => rows.sort((a,b) => ((aims ? a.doneAt : a.ownedAt) || 0) - ((aims ? b.doneAt : b.ownedAt) || 0));
      if (aims) groups = [['To Accomplish',list.filter(r => !r.done)],['Accomplished',byChecked(list.filter(r => r.done))]];
      else if (shops) { const names = favoritesView ? ['Favorites'] : category !== null ? [category] : [...new Set(list.map(r => r.category))].sort(catSort); groups = names.map(n => [n,favoritesView ? list : list.filter(r => r.category === n)]); }
      else groups = [['To Get',list.filter(r => !r.owned && !r.paused)],['Paused',list.filter(r => !r.owned && r.paused)],['Owned',byChecked(list.filter(r => r.owned))]];
      for (const [label,rows] of groups) {
        if (!shops && !aims && label === 'Paused' && !rows.length) continue;
        const sectionLabel = shops && browsing ? 'Sites' : label;
        if (aims && $('aimSectionLabel') && label === 'To Accomplish') $('aimSectionLabel').textContent = 'TO ACCOMPLISH' + (rows.length ? ' (' + rows.length + ')' : '');
        else if (!(shops && browsing)) h += header(sectionLabel + (rows.length ? ' (' + rows.length + ')' : ''),!shops && !aims && label === 'To Get' ? '<span id="addSlot"></span>' : '',!shops && !aims && rows.length && (rows.length > 1 || quantity(rows[0]) > 1) ? 'Estimated · '+total(rows) : '');
        if (shops && browsing) $('siteSectionLabel').textContent = 'SITES' + (rows.length ? ' (' + rows.length + ')' : '');
        if (!rows.length) h += '<tr><td colspan="'+(!shops ? 3 : 2)+'"><small>'+(q ? 'No results.' : (shops ? (browsing && unopenedOnly ? 'No unopened sites.' : favoritesView ? 'No favorites yet.' : 'No sites here.') : 'Nothing here yet.'))+'</small></td></tr>';
        for (const r of rows) {
          if (shops) { h += shopRow(r); continue; }
          const checked = aims ? r.done : r.owned;
          const name = shops ? '<a href="'+escape(siteURL(r.url))+'" target="'+(native ? '_self' : '_blank')+'" rel="noopener noreferrer">'+breakText(domain(r.url), 12)+'</a>' : checked ? '<s>'+escape(r.name)+'</s>' : escape(r.name);
          const details = [];
          if (!shops && !aims) details.push(r.kind === 'any' ? 'Any Brand' : (r.brand.trim() || 'Brand Not Set'));
          const cost = !shops && costText(r); if (cost) details.push(!aims && quantity(r) > 1 ? quantity(r)+' × '+cost : cost);
          if (!aims && checked && r.paid != null && optionalNumber(r.paid)) details.push('Paid '+rangeText(r.paid,r.paid,config(data).currency));
          const duration = aims && rangeText(r.timeMin,r.timeMax,r.timeUnit); if (duration) details.push(duration);
          if (r.notes) details.push(r.notes);
          const label = aims ? (checked ? 'Mark not accomplished: ' : 'Mark accomplished: ') : (checked ? 'Mark not owned: ' : 'Mark owned: ');
          const check = !shops ? '<td>'+(r.paused && !checked && !aims ? '' : '<input type="checkbox" data-check="'+escape(r.id)+'"'+(checked ? ' checked' : '')+' aria-label="'+escape(label+r.name)+'">')+'</td>' : '';
          const pause = !aims && !checked ? '<button type="button" data-pause="'+escape(r.id)+'">'+(r.paused ? 'Resume' : 'Pause')+'</button> ' : '';
          h += '<tr>'+check+'<td width="100%">'+name+(details.length ? '<br><small>'+details.map(x=>escape(x).replace(/\n/g,'<br>')).join(' · ')+'</small>' : '')+'</td><td align="right" nowrap>'+pause+'<button type="button" data-edit="'+escape(r.id)+'">Edit</button></td></tr>';
        }
      }
      if (!groups.length) h += '<tr><td colspan="2"><small>No results.</small></td></tr>';
    }
    // Keep the same Add control and handler when the Belongings list is redrawn.
    const addButton = !shops && !aims ? $('add') : null;
    const addHadFocus = addButton && document.activeElement === addButton;
    if (addButton) addButton.remove();
    $('list').innerHTML = h + '</table>';
    if (addButton) { $('addSlot').appendChild(addButton); if (addHadFocus) addButton.focus(); }
    if ($('categories')) $('categories').innerHTML = categories().map(n => '<option value="'+escape(n)+'"></option>').join('');
    renderSettings();
  }
  if (shops) addEventListener('resize', () => { if (!$('tab-list').hidden) renderShops(); });
  // Without ../../look.js (a page opened alone): the current tab just bold.
  const plainTab = (a, on, label, href) => { if (on) { const b = document.createElement('b'); b.textContent = label; a.replaceChildren(b); a.removeAttribute('href'); a.setAttribute('aria-current', 'page'); } else { a.textContent = label; a.href = href; a.removeAttribute('aria-current'); } };
  function tab(name) { $('tab-list').hidden = name !== 'list'; $('tab-settings').hidden = name !== 'settings'; document.querySelectorAll('[data-tab]').forEach(a => { const current = a.dataset.tab === name && (!a.dataset.view || a.dataset.view === view), label = a.dataset.label || (a.dataset.label = a.textContent); (window.DeskTab || plainTab)(a, current, label, a.dataset.view === 'owned' ? '#owned' : '#' + a.dataset.tab); }); }
  function closeEditor() { DeskModal.close(); $('editor').hidden = true; $('categoryEditor').hidden = true; document.querySelector('header').hidden = false; tab('list'); if (reloadPending) setTimeout(reloadIfIdle, 1000); }
  function fitGoalName() {
    if (!aims) return;
    const el = $('name'); el.cols = innerWidth >= 650 ? 70 : 32;
    el.rows = Math.max(2, el.value.split('\n').reduce((n,line) => n + Math.max(1, Math.ceil(line.length / (el.cols * .8))), 0));
  }
  if (aims) { $('name').addEventListener('input', fitGoalName); addEventListener('resize',fitGoalName); }
  function openEditor(r) {
    if (corrupt) { alert('Saved data could not be read. Changes are disabled to protect it.'); return; }
    editing = r ? r.id : null; editVersion = r ? JSON.stringify(r) : null;
    $('form').reset(); $('name').value = r ? r.name : ''; fitGoalName(); $('kind').value = r ? r.kind || 'exact' : 'exact'; $('brand').value = r ? r.brand || '' : '';
    setCategory(r ? r.category || '' : category || ''); $('status').value = r ? (r.owned ? 'owned' : 'wanted') : view; $('url').value = r ? (shops ? siteField(r.url || '') : r.url || '') : ''; $('notes').value = r ? r.notes || '' : '';
    for (const field of ['costMin','costMax','timeMin','timeMax']) $(field).value = r && r[field] != null ? r[field] : ''; $('timeUnit').value = r && r.timeUnit || 'days';
    if (!shops && !aims) { $('quantity').value = r && r.quantity > 1 ? r.quantity : ''; $('paid').value = r && r.paid != null ? r.paid : ''; $('paidLabel').textContent = 'Amount Paid · ' + config(data).currency; }
    $('costRow').hidden = shops; $('timeRow').hidden = !aims; $('costLabel').textContent = 'Estimated Cost' + (aims ? '' : ' Each') + (config(data).currency ? ' · ' + config(data).currency : '') + (aims ? '' : ' *'); $('nameRow').hidden = shops; $('name').required = !shops;
    const kindName = aims ? 'Aim' : shops ? 'Site' : 'Belonging';
    $('formTitle').textContent = (r ? 'Edit ' : 'New ') + kindName;
    const context = r ? (shops ? domain(r.url) : r.name) : '';
    $('formContextWrap').hidden = !context;
    $('formContext').innerHTML = breakText(Array.from(context).slice(0,45).join('') + (Array.from(context).length > 45 ? '…' : ''), 14);
    $('formContext').title = context;
    $('save').textContent = r ? 'Save' : 'Add'; $('deleteRow').hidden = !r;
    $('statusRow').hidden = shops || aims; $('kindRow').hidden = shops || aims; $('categoryRow').hidden = !shops; $('urlRow').hidden = !shops; clearWarn($('form')); updateFields();
    document.querySelector('header').hidden = true; if (!DeskModal.supported) { $('tab-list').hidden = true; $('tab-settings').hidden = true; } $('editor').hidden = false; DeskModal.open($('editor')); (shops ? $('url') : $('name')).focus();
  }
  // Shops keeps a site, not a page: a pasted link becomes its domain at once; typed text when leaving the field.
  if (shops) {
    const tidy = () => { const v = $('url').value, t = siteField(v); if (t !== v) $('url').value = t; };
    $('url').addEventListener('paste', () => setTimeout(tidy)); $('url').addEventListener('change', tidy); $('url').addEventListener('blur', tidy);
  }
  // Shops: the site's category is picked from every category (a list, so all of them always show), or New Category.
  const NEW_CATEGORY = ' new';
  function setCategory(value) {
    const box = $('category'); if (box.tagName !== 'SELECT') { box.value = value; return; }
    const names = categories(); if (value && !names.includes(value)) names.push(value);
    box.innerHTML = names.map(n => '<option value="'+escape(n)+'">'+escape(n)+'</option>').join('') + '<option value="'+NEW_CATEGORY+'">New Folder…</option>';
    box.value = value || (names.length ? names[0] : NEW_CATEGORY); $('categoryNew').value = ''; showNewCategory();
  }
  function showNewCategory() { $('categoryNewRow').hidden = $('category').value !== NEW_CATEGORY; }
  const categoryValue = () => ($('category').value === NEW_CATEGORY ? $('categoryNew').value : $('category').value).trim();
  if ($('category').tagName === 'SELECT') $('category').onchange = () => { showNewCategory(); if (!$('categoryNewRow').hidden) $('categoryNew').focus(); };
  function updateFields() { $('brandRow').hidden = shops || aims || $('kind').value !== 'exact'; $('brand').required = false; $('category').required = shops; $('url').required = shops; }
  // A problem with a field shows the browser's own bubble on that field (and goes once it's changed); one that isn't
  // about a field (changed on another device) is an alert.
  function warn(t, id) { const el = id && $(id); if (el && el.setCustomValidity) { el.setCustomValidity(t); el.reportValidity(); el.focus(); } else alert(t); return false; }
  function clearWarn(form) { form.querySelectorAll('input,select,textarea').forEach(el => el.setCustomValidity('')); }
  ['form','categoryForm'].forEach(id => ['input','change'].forEach(ev => $(id).addEventListener(ev, () => clearWarn($(id)))));
  function currentUnchanged() { const current = data.items.find(x => x.id === editing); return !editing || (current && equalRecord(current,JSON.parse(editVersion))); }
  $('kind').addEventListener('change', updateFields); $('add').onclick = () => openEditor(null); $('cancel').onclick = closeEditor; $('search').oninput = render;
  if (shops) { $('newCategory').onclick = () => openCategory(null); $('editFolder').onclick = () => openCategory(category); }
  $('list').onclick = e => {
    const toggle = shops && e.target.closest('[data-shop-more]'); if (toggle) { showShopMenu(shopMenu === toggle.dataset.shopMore ? null : toggle.dataset.shopMore); return; }
    if (shops && e.target.closest('[data-add-folder]')) { openCategory(null); return; }
    if (shops && e.target.closest('[data-add-site]')) { openEditor(null); return; }
    if (shops && e.target.closest('[data-edit-folder]')) { openCategory(category); return; }
    const bulk = shops && e.target.closest('[data-open-all]'); if (bulk) { openAll(bulk.dataset.openAll); return; }
    const fav = e.target.closest('[data-favorite]'); if (fav) { if (corrupt) return; const item = alive().find(r => r.id === fav.dataset.favorite); if (!item) return render(); const stamp = nextStamp(); if (saveLocal({...data,version:2,items:data.items.map(r => r.id === item.id ? {...r,favorite:!r.favorite,modifiedAt:stamp} : r)})) { render(); scheduleSync(); } return; }
    const opened = e.target.closest('[data-open-id]'); if (opened && shops) { recordOpen(opened.dataset.openId); return; }
    const pause = e.target.closest('[data-pause]'); if (pause && !shops && !aims) { const item=alive().find(r=>r.id===pause.dataset.pause); if (!item || corrupt || item.owned) return; const t=nextStamp(); if (saveLocal({...data,items:data.items.map(r=>r.id===item.id?{...r,paused:!r.paused,modifiedAt:t}:r)})) { render(); scheduleSync(); planDaily(); } return; }
    const editCat = e.target.closest('[data-edit-category]'); if (editCat) { openCategory(editCat.dataset.editCategory); return; }
    if (e.target.closest('[data-favorites]')) { e.preventDefault(); favoritesView = true; category = null; unopenedOnly = false; openedHere.clear(); $('search').value = ''; render(); return; }
    const c = e.target.closest('[data-category]'); if (c) { e.preventDefault(); favoritesView = false; unopenedOnly = false; openedHere.clear(); category = c.dataset.category; $('search').value = ''; render(); return; }
    const b = e.target.closest('[data-edit]'); if (b) { const r = alive().find(x => x.id === b.dataset.edit); if (r) openEditor(r); }
  };
  document.addEventListener('keydown', e => { if (shops && shopMenu && e.key === 'Escape' && !e.defaultPrevented && !DeskModal.isOpen() && $('editor').hidden) { e.preventDefault(); showShopMenu(null); } });
  $('list').addEventListener('keydown', e => { if (shops && (e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=link][data-category], [role=link][data-favorites]')) { e.preventDefault(); e.target.click(); } });
  $('list').addEventListener('change', e => { const el = e.target.closest('[data-check]'); if (shops || !el || corrupt) return; const item = alive().find(x => x.id === el.dataset.check); if (!item) {render(); return;} const t = nextStamp(), state = aims ? {done:el.checked,...(el.checked ? {doneAt:Date.now()} : {})} : {owned:el.checked,...(el.checked ? {ownedAt:Date.now(),paused:false} : {})}; if (saveLocal({...data,version:2,items:data.items.map(x => x.id === item.id ? {...x,...state,modifiedAt:t} : x)})) {render(); scheduleSync(); planDaily();} else render(); });
  $('listBack').onclick = () => { if (shops) stopOpening(); category=null; favoritesView=false; unopenedOnly=false; openedHere.clear(); $('search').value=''; render(); };
  document.querySelectorAll('[data-tab]').forEach(a => a.onclick = e => { e.preventDefault(); if (a.dataset.view) {view=a.dataset.view; $('search').value=''; render();} tab(a.dataset.tab); });
  $('form').onsubmit = e => {
    e.preventDefault(); if (corrupt) return;
    const name = shops ? domain(siteURL($('url').value)) : $('name').value.trim(), notes = $('notes').value.trim(); if (!name) return warn(shops ? 'Enter a valid website address.' : 'Enter a name.', shops ? 'url' : 'name');
    if (!currentUnchanged()) return warn('This item changed on another device. Cancel and open it again.');
    const old = editing ? data.items.find(x => x.id === editing) : null;
    let r = {...(old || {}),id: editing || uid(),name,notes,modifiedAt:nextStamp(),deletedAt:0};
    if (!shops) {
      const read = id => { const value = $(id).value.trim(); return value === '' ? null : Number(value.replace(',', '.')); };
      const costMin = read('costMin'), costMax = read('costMax'), timeMin = read('timeMin'), timeMax = read('timeMax');
      const bad = ['costMin','costMax','timeMin','timeMax'][[costMin,costMax,timeMin,timeMax].findIndex(v => !optionalNumber(v))]; if (bad) return warn('Enter a valid, non-negative number.', bad);
      if (!aims && costMin == null && costMax == null) return warn('Enter an estimated cost.', 'costMin');
      if (costMin != null && costMax != null && costMin > costMax) return warn('Cost From must not be more than To.', 'costMin');
      if (aims && timeMin != null && timeMax != null && timeMin > timeMax) return warn('Time From must not be more than To.', 'timeMin');
      Object.assign(r,{costMin,costMax}); if (aims) Object.assign(r,{timeMin,timeMax,timeUnit:$('timeUnit').value});
    }
    if (aims) { const existing = editing && data.items.find(x => x.id === editing); r.done = !!(existing && existing.done); }
    else if (shops) { const url = siteURL($('url').value); if (!url) return warn('Enter a valid website address.', 'url'); const entered = categoryValue(); if (!entered) return warn('Enter a folder.', $('category').value === NEW_CATEGORY ? 'categoryNew' : 'category'); const category = categories().find(c => c.toLocaleLowerCase() === entered.toLocaleLowerCase()) || entered; Object.assign(r,{category,url,name:domain(url)}); }
    else {
      const kind = $('kind').value, brand = kind === 'exact' ? $('brand').value.trim() : '', owned = $('status').value === 'owned';
      const q = $('quantity').value.trim(), qty = q ? Number(q) : 1, paidText = $('paid').value.trim(), paid = paidText ? Number(paidText.replace(',','.')) : null;
      if (!Number.isSafeInteger(qty) || qty < 1 || qty > 1000000) return warn('Enter a whole quantity of at least 1.', 'quantity');
      if (!optionalNumber(paid)) return warn('Enter a valid, non-negative amount paid.', 'paid');
      Object.assign(r,{kind,brand,owned,quantity:qty,paid,...(owned && !old?.owned ? {ownedAt:Date.now(),paused:false} : {})});
    }
    const next = { ...data,version:2,items: editing ? data.items.map(x => x.id === editing ? r : x) : [...data.items,r] }; if (!saveLocal(next)) return; closeEditor(); render(); scheduleSync(); planDaily();
  };
  $('delete').onclick = () => { if (!editing || !currentUnchanged()) return warn('This item changed on another device. Cancel and open it again.'); if (!confirm('Delete this '+(aims?'aim':shops?'site':'belonging')+'?')) return; const t = nextStamp(); if (!saveLocal({...data,items:data.items.map(x => x.id === editing ? {...x,modifiedAt:t,deletedAt:t} : x)})) return; closeEditor(); render(); scheduleSync(); };
  $('sort').onchange = () => { if (shops) setting({folderSort:$('sort').value}); else if (['name','low','high','recent'].includes($('sort').value)) setting({sort:$('sort').value}); };
  $('sort').addEventListener('blur', render);
  if (shops) $('unopenedOnly').addEventListener('change', () => { unopenedOnly=$('unopenedOnly').checked; render(); });
  function setting(patch) {
    const settings = {...config(data), ...patch, modifiedAt:nextStamp()};
    if (saveLocal({...data, version:2, settings})) { render(); scheduleSync(); planDaily(); } else if (!shops) $('sort').value = sortMode(data);
  }
  $('currency').addEventListener('change', () => {
    const currency = $('currency').value; if (/^[A-Z]{3}$/.test(currency)) setting({currency});
  });
  $('reminders').addEventListener('change', async () => {
    if (!$('reminders').checked) return setting({reminders:false});
    if (native) { setting({reminders:true}); if (nativePermission !== 'granted') toNative({type:'askPermission'}); return; }
    if (typeof Notification === 'undefined') { alert('Notifications are not available in this browser.'); renderSettings(); return; }
    const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    if (permission !== 'granted') { alert('Allow notifications in your browser to use reminders.'); renderSettings(); return; }
    setting({reminders:true});
  });
  // Browser notifications need the page to be running; the saved day prevents repeats on this device.
  let dailyTimer;
  function planDaily() {
    clearTimeout(dailyTimer);
    if (shops || corrupt) return;
    const outstanding = alive().filter(r => aims ? !r.done : !r.owned && !r.paused);
    if (native) {
      // Do not clear a saved schedule while permission is still being reported.
      if (!nativePermission && config(data).reminders && outstanding.length) return;
      const items = [];
      if (config(data).reminders && nativePermission === 'granted' && outstanding.length) {
        const now = new Date();
        for (let i = 0; i < 14; i++) {
          const d = new Date(now.getFullYear(), now.getMonth(), now.getDate()+i, 9), day = [d.getFullYear(),d.getMonth()+1,d.getDate()].join('-');
          let hash = 2166136261; for (const c of key + day) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
          const date = d.getTime() + (hash >>> 0) % 720 * 60000;
          if (date > Date.now()) items.push({id:'review-'+day,date,title:NAME,body:aims?'Take a moment to check your ' + NAME.toLowerCase() + '.':'Take a moment to check what you want to get.'});
        }
      }
      const text = JSON.stringify(items); if (text !== nativeSent) { nativeSent = text; toNative({type:'reminders',items}); }
      dailyTimer = setTimeout(planDaily, 30 * 60 * 1000); return;
    }
    if (!config(data).reminders || typeof Notification === 'undefined' || Notification.permission !== 'granted' || !outstanding.length) return;
    const now = new Date(), day = [now.getFullYear(),now.getMonth()+1,now.getDate()].join('-'), k = key + '-reminder';
    let state; try { state = JSON.parse(localStorage.getItem(k) || '{}'); } catch (_) { state = {}; }
    if (state.day !== day || !Number.isFinite(state.at)) {
      const start = new Date(now.getFullYear(),now.getMonth(),now.getDate(),9).getTime();
      state = {day, at:start + Math.floor(Math.random() * 12 * 60) * 60000, sent:false};
      try { localStorage.setItem(k,JSON.stringify(state)); } catch (_) { return; }
    }
    if (!state.sent && Date.now() >= state.at) {
      state.sent = true; try { localStorage.setItem(k,JSON.stringify(state)); } catch (_) { return; }
      try { const n = new Notification(NAME, {body:aims ? 'Take a moment to check your ' + NAME.toLowerCase() + '.' : 'Take a moment to check what you want to get.'}); n.onclick = () => { window.focus(); if (window.parent !== window) window.parent.postMessage({consigliere:'open-app',id:ID},'*'); }; } catch (_) {}
    }
    const nextDay = new Date(now.getFullYear(),now.getMonth(),now.getDate()+1,9).getTime();
    const next = state.sent ? nextDay : state.at;
    dailyTimer = setTimeout(planDaily, Math.max(1000,Math.min(next - Date.now() + 1000, 30 * 60 * 1000)));
  }
  window.routineNative = {permission(p) { if (!['default','granted','denied'].includes(p)) return; nativePermission = p; renderSettings(); planDaily(); }, resume() { planDaily(); }, poll() {}};
  window.addEventListener('message', e => { if (e.source === window.parent && e.data && e.data.consigliere === 'native-permission') window.routineNative.permission(e.data.permission); });
  document.addEventListener('visibilitychange',planDaily);
  function snapshotCategory(name) { return JSON.stringify(data.items.filter(r => !r.deletedAt && (r.type === 'category' ? r.name === name : r.category === name)).sort((a,b)=>a.id.localeCompare(b.id))); }
  function openCategory(name) {
    if (corrupt) return; editingCategory = name; categorySnapshot = name ? snapshotCategory(name) : '';
    $('categoryForm').reset(); $('categoryMoveRow').hidden = true; $('categoryMoveActions').hidden = true; $('categorySave').hidden = false; $('categoryName').value = name || ''; $('categoryTitle').textContent = name ? 'Edit Folder' : 'New Folder'; $('categorySave').textContent = name ? 'Save' : 'Add'; $('categoryDeleteRow').hidden = !name; clearWarn($('categoryForm'));
    document.querySelector('header').hidden = true; if (!DeskModal.supported) $('tab-list').hidden = true; $('categoryEditor').hidden = false; DeskModal.open($('categoryEditor')); $('categoryName').focus();
  }
  if ($('editCategory')) $('editCategory').onclick = () => openCategory(category);
  $('categoryCancel').onclick = closeEditor;
  $('categoryForm').onsubmit = e => {
    e.preventDefault(); if (!shops || corrupt) return;
    const name = $('categoryName').value.trim(); if (!name) return;
    if (editingCategory && snapshotCategory(editingCategory) !== categorySnapshot) return warn('This folder changed on another device. Cancel and open it again.');
    if (categories().some(c => c !== editingCategory && c.toLocaleLowerCase() === name.toLocaleLowerCase())) return warn('That folder already exists.', 'categoryName');
    if (!editingCategory) {
      const entry = {id:uid(),type:'category',name,notes:'',modifiedAt:nextStamp(),deletedAt:0};
      if (!saveLocal({...data,version:2,items:[...data.items,entry]})) return;
    } else if (name !== editingCategory) {
      let stamp = nextStamp(), hasCategory = false;
      const items = data.items.map(r => {
        if (r.deletedAt) return r;
        if (r.type === 'category' && r.name === editingCategory) { hasCategory = true; return {...r,name,modifiedAt:stamp++}; }
        return r.type !== 'category' && r.category === editingCategory ? {...r,category:name,modifiedAt:stamp++} : r;
      });
      if (!hasCategory) items.push({id:uid(),type:'category',name,notes:'',modifiedAt:stamp++,deletedAt:0});
      if (!saveLocal({...data,version:2,items})) return;
    }
    if (!editingCategory || category === editingCategory) category = name; openedHere.clear(); unopenedOnly = false; $('search').value = ''; closeEditor(); render(); scheduleSync();
  };
  function deleteCategory(destination) {
    if (!editingCategory || corrupt) return;
    if (snapshotCategory(editingCategory) !== categorySnapshot) return warn('This folder changed on another device. Cancel and open it again.');
    const count=alive().filter(r=>r.category===editingCategory).length;
    if (count) {
      destination = (destination || '').trim();
      if (!destination || destination.toLocaleLowerCase() === editingCategory.toLocaleLowerCase()) return warn('Choose a different folder for the sites.', 'categoryMove');
      destination = categories().find(c=>c.toLocaleLowerCase()===destination.toLocaleLowerCase()) || destination;
    }
    let stamp=nextStamp(); const items=data.items.map(r=>{
      if (r.deletedAt) return r;
      if (r.type==='category' && r.name===editingCategory) return {...r,modifiedAt:stamp,deletedAt:stamp++};
      if (r.type!=='category' && r.category===editingCategory) return {...r,category:destination,modifiedAt:stamp++};
      return r;
    });
    if (destination && !categories().some(c=>c===destination)) items.push({id:uid(),type:'category',name:destination,notes:'',modifiedAt:stamp++,deletedAt:0});
    if (!saveLocal({...data,version:2,items})) return; category=null; openedHere.clear(); unopenedOnly=false; closeEditor(); render(); scheduleSync();
  }
  $('categoryDelete').onclick = () => {
    if (!editingCategory || corrupt) return;
    if (alive().some(r=>r.category===editingCategory)) { $('categoryMove').value = 'Uncategorized'; $('categoryMoveRow').hidden = false; $('categoryMoveActions').hidden = false; $('categorySave').hidden = true; $('categoryDeleteRow').hidden = true; $('categoryMove').focus(); }
    else if (confirm('Delete this empty folder?')) deleteCategory('');
  };
  $('categoryMoveCancel').onclick = () => { $('categoryMoveRow').hidden = true; $('categoryMoveActions').hidden = true; $('categorySave').hidden = false; $('categoryDeleteRow').hidden = false; clearWarn($('categoryForm')); };
  $('categoryMoveConfirm').onclick = () => deleteCategory($('categoryMove').value);
  // Open All. In the Desk app, sites can't open in bulk: it takes you to Shops on the web (your browser), at this
  // folder, where you allow pop-ups and redirects once. There they open one at a time (a moment apart, so the device
  // doesn't lag), with Stop. If the browser blocks one, the rest show as links.
  let opening = null;
  const bulkBox = html => { const r = $('bulkResult'); r.innerHTML = html; r.hidden = !html; };
  function stopOpening() { if (opening) clearTimeout(opening); opening = null; bulkBox(''); }
  function openAll(which) {
    const records = alive().filter(r => which === 'favorites' ? r.favorite : category !== null && r.category === category);
    const urls = [...new Set(records.map(r=>siteURL(r.url)).filter(Boolean))];
    if (!urls.length) return;
    if (native) {
      let app = window.ROUTINE_APP; try { app = app || window.parent.ROUTINE_APP; } catch (_) {}
      const site = app && app.site; if (!site) return;
      toNative({type:'open',url:site.replace(/\/?$/,'/')+'apps/shops/index.html?open='+encodeURIComponent(which === 'favorites' ? '*' : category)});
      return;
    }
    if (urls.length > 10 && !confirm('Open all '+urls.length+' sites, one at a time?')) return;
    stopOpening();
    let i = 0;
    const blockedList = rest => bulkBox('<p align="center"><small>Your browser blocked the sites. Allow pop-ups and redirects for this site (in the address bar), then tap Open All again, or open them below.</small></p><table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="hsides" rules="rows" bordercolor="#c6c6c8">'+rest.map(url=>'<tr><td><a href="'+escape(url)+'" target="_blank" rel="noopener noreferrer">'+breakText(domain(url),12)+'</a></td></tr>').join('')+'</table>');
    const step = () => {
      opening = null;
      if (i >= urls.length) { bulkBox(''); return; }
      const url = urls[i];
      let w = null; try { w = window.open('about:blank','_blank'); if (w) { w.opener = null; w.location.replace(url); } } catch (_) { w = null; }
      if (!w) { blockedList(urls.slice(i)); return; }
      i++;
      if (i >= urls.length) { bulkBox(''); return; }
      bulkBox('<p align="center"><small>Opening '+escape(domain(urls[i]))+' next…</small> <button type="button" id="stopOpening">Stop</button></p>');
      $('stopOpening').onclick = stopOpening;
      opening = setTimeout(step, 1500);
    };
    step();
  }
  // From the Desk app (?open=FOLDER, or * for Favorites): Shops on the web opens at that folder, ready for Open All.
  try {
    const want = shops ? new URLSearchParams(location.search).get('open') : null;
    if (want != null) { if (want === '*') favoritesView = true; else category = want; history.replaceState(null, '', location.pathname);
      setTimeout(() => bulkBox('<p align="center"><small>Allow pop-ups and redirects for this site (in the address bar), then tap Open All.</small></p>'), 0); }
  } catch (_) {}
  // A browse session never wraps. Each opening is counted once, including direct links.
  let clientId; try { clientId=sessionStorage.getItem(key+'-client'); if (!clientId) { clientId=uid(); sessionStorage.setItem(key+'-client',clientId); } } catch (_) { clientId=uid(); }
  function recordOpen(id) {
    if (!shops || corrupt) return; const item=alive().find(r=>r.id===id); if (!item) return;
    const counts={...(item.openCounts || {})}; counts[clientId]=(counts[clientId] || 0)+1;
    if ((favoritesView && item.favorite) || (category !== null && item.category === category)) openedHere.add(siteURL(item.url));
    if (saveLocal({...data,items:data.items.map(r=>r.id===id?{...r,openCounts:counts,openedAt:Date.now()}:r)})) scheduleSync();
    setTimeout(render,0);
  }
  $('openNext').onclick = () => recordOpen($('openNext').dataset.openId);
  if ($('restartBrowse')) $('restartBrowse').onclick = () => {
    if ((category === null && !favoritesView) || corrupt) return;
    openedHere.clear(); render();
  };

  // GitHub sync uses Desk's existing worker and data branch. Each file has an independent SHA.
  const b64 = t => { const bytes = new TextEncoder().encode(t); let s = ''; for (let i=0;i<bytes.length;i+=32768) s += String.fromCharCode(...bytes.subarray(i,i+32768)); return btoa(s); };
  const unb64 = t => new TextDecoder().decode(Uint8Array.from(atob(String(t).replace(/\s/g,'')),c=>c.charCodeAt(0)));
  const on = () => !!(api && repo);
  async function gh(method,p,body) { try { const r = await fetch(api+p,{method,cache:'no-store',headers:{Accept:'application/vnd.github+json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}); let b=null; try { b=await r.json(); } catch (_) {} return {status:r.status,body:b}; } catch (_) { return {status:0}; } }
  function message(state,text) { syncState=state; if (window.parent !== window) window.parent.postMessage({consigliere:'sync',state,text},'*'); }
  function setKeys() { api=Keys.api(); repo=Keys.repo(); path='/repos/'+repo+'/contents/'+file; lastTag=''; formerDone=false; if (!on()) message('off','Off: no worker or repository.'); else scheduleSync(0); }
  // GitHub: a file under a former name (an older copy of this app on another device may still save there) joins the
  // data at the first sync after opening. Once the data is saved, it's removed with the sha it was read with, so a
  // newer save there is never lost (it's read again next time). null: GitHub couldn't be asked (again next sync).
  let formerDone = false;
  async function readFormer() {
    const found = [];
    for (const f of former) {
      const got = await gh('GET','/repos/'+repo+'/contents/'+f.file+'?ref='+branch);
      if (got.status === 404) continue; if (got.status !== 200 || !got.body?.sha) return null;
      let old; try { old = JSON.parse(unb64(got.body.content || '')); } catch (_) { continue; }
      if (!validData(old)) continue;
      const merged = merge({...old, app:data.app});
      if (serialize(merged) !== serialize(data)) { if (!saveLocal(merged)) throw Error('Could not save on this device.'); render(); planDaily(); }
      found.push({file:f.file, sha:got.body.sha});
    }
    return found;
  }
  async function removeFormer(found) { for (const f of found) await gh('DELETE','/repos/'+repo+'/contents/'+f.file,{message:'Remove '+f.file+' (now in '+file+')',branch,sha:f.sha}); formerDone = true; }
  async function ensureBranch() {
    let r=await gh('GET','/repos/'+repo+'/branches/'+branch); if (r.status===200) return; if (r.status!==404) throw Error('Could not check the data branch.');
    r=await gh('GET','/repos/'+repo); if(r.status!==200 || !r.body || !r.body.default_branch) throw Error('Could not open the repository.');
    r=await gh('GET','/repos/'+repo+'/git/ref/heads/'+encodeURIComponent(r.body.default_branch)); if(r.status!==200 || !r.body?.object?.sha) throw Error('Could not open the main branch.');
    r=await gh('POST','/repos/'+repo+'/git/refs',{ref:'refs/heads/'+branch,sha:r.body.object.sha}); if(![201,422].includes(r.status)) throw Error('Could not create the data branch.');
  }
  function scheduleSync(ms=1200) { if (!on() || corrupt) { if(corrupt) message('bad','Saved data could not be read.'); return; } clearTimeout(syncTimer); syncTimer=setTimeout(syncNow,ms); }
  async function syncNow() {
    if (!on() || corrupt) return; if (busy) { again=true; return; } if (!navigator.onLine) { message('offline','Offline. Changes will sync when you are back online.'); return; }
    busy=true; message('syncing','Syncing...'); const startApi=api, startRepo=repo;
    try { let done=false, found=formerDone ? [] : await readFormer(); if(found && !found.length) formerDone=true; for(let n=0;n<5 && !done;n++) {
      const got=await gh('GET',path+'?ref='+branch); if(api!==startApi || repo!==startRepo) { again=true; break; } let sha;
      if(got.status===200 && got.body) { sha=got.body.sha; let remote; try {remote=JSON.parse(unb64(got.body.content || ''));} catch (_) {throw Error('GitHub data could not be read.');} if(!sha || !validData(remote)) throw Error('GitHub data could not be read.');
        const merged=merge(remote); if(serialize(merged)!==serialize(data)) { if(!saveLocal(merged)) throw Error('Could not save on this device.'); render(); planDaily(); }
        if(serialize(remote)===serialize(data)) {done=true; break;}
      } else if(got.status===404 && got.body?.message !== 'Not allowed') await ensureBranch(); else throw Error('Could not reach GitHub. Check Desk > Sync.');
      const sent=serialize(payload()); const put=await gh('PUT',path,{message:'Update '+file,branch,content:b64(sent+'\n'),...(sha?{sha}:{})});
      if(api!==startApi || repo!==startRepo) {again=true; break;} if(put.status===200 || put.status===201) { done=true; if(sent!==serialize(payload())) again=true; }
      else if(put.status===409 || put.status===422) await new Promise(ok=>setTimeout(ok,300+Math.random()*700)); else throw Error('Could not save to GitHub. Check Desk > Sync.');
    } if(done) { if(found && found.length && api===startApi && repo===startRepo) await removeFormer(found); message('ok','Synced.'); } else if(!again) throw Error('Could not sync. Trying again.'); }
    catch(e) { message('bad',e.message || 'Could not sync. Trying again.'); }
    finally {busy=false; if(again) {again=false; scheduleSync(500);} }
  }
  async function poll() { if(!on() || corrupt || busy || !navigator.onLine) return; try { const r=await fetch(api+path+'?ref='+branch,{cache:'no-store',headers:{Accept:'application/vnd.github+json',...(lastTag?{'If-None-Match':lastTag}:{})}}); if(r.status===200) {const tag=r.headers.get('etag') || ''; if(!tag || tag!==lastTag) {lastTag=tag; scheduleSync(0);} } else if(r.status!==304) scheduleSync(0); } catch(_) {scheduleSync(0);} }
  addEventListener('message',e=>{if(e.source===window.parent && e.source!==window && e.data?.consigliere==='sync-now') scheduleSync(0);});
  Keys.onChange(setKeys); setKeys(); setInterval(poll,15000); addEventListener('online',()=>scheduleSync(0));
  // Desk defers site updates while its header is hidden; standalone native apps do the same.
  function reloadIfIdle() { if(reloadPending && $('editor').hidden && (document.hidden || Date.now()-lastTouch>10000)) location.reload(); }
  ['pointerdown','keydown','input'].forEach(e=>document.addEventListener(e,()=>{lastTouch=Date.now();}));
  window.consigliere={updateReady(){reloadPending=true; reloadIfIdle();}}; setInterval(reloadIfIdle,5000);
  if(corrupt) { message('bad','Saved data could not be read.'); $('list').textContent='Saved data could not be read. Changes are disabled to protect it.'; $('add').disabled=true; } else render();
  tab('list'); planDaily();
  // The shell calls this on leaving. Saved data and preferences remain untouched.
  window.deskReset = () => {
    if (!$('editor').hidden || !$('categoryEditor').hidden) closeEditor();
    category = null; favoritesView = false; unopenedOnly = false; openedHere.clear(); view = 'wanted';
    $('search').value = ''; tab('list'); render(); window.scrollTo(0, 0);
  };
})();
