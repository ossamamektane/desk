// Shared, plain-HTML catalog for Desk. The app's folder is its identity: apps/aims/ is "aims", named "Aims"
// (rename the folder and everything follows). config.js says only which kind of list it is.
(() => {
  'use strict';
  const ID = Keys.app.id, NAME = Keys.app.name, KIND = CATALOG.kind || 'things'; // from the folder (keys.js)
  const ITEM = CATALOG.item || 'Item'; // what one is called (config.js): "Add Aim", "New Aim"
  // A cached older page may not have loaded the popup helper yet: keep the full-page editors.
  if (!window.DeskModal) window.DeskModal = { supported: false, get: function () { return null; }, listen: function (t, f) { document.addEventListener(t, f); }, open: function () { return false; }, close: function () {}, isOpen: function () { return false; } };
  const $ = id => (DeskModal.isOpen() && DeskModal.get(id)) || document.getElementById(id) || DeskModal.get(id), shops = KIND === 'sites', aims = KIND === 'tasks';
  const native = !!(window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.routine);
  const toNative = m => { try { window.webkit.messageHandlers.routine.postMessage(m); } catch (_) {} };
  let nativePermission = '', nativeSent = null;
  // Where the data is kept, named after the app's folder (ID): this device's copy (localStorage ID-data, and
  // ID-reminder for the daily reminder) and the synced one (apps/ID/data.json on the "data" branch), marked with the
  // app's name.
  const key = ID + '-data', file = 'apps/' + ID + '/data.json', branch = 'data';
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
  let data, corrupt = false, editing = null, editVersion = null, syncTimer, busy = false, again = false, syncState = '', api = '', repo = '', path = '', lastTag = '', reloadPending = false, lastTouch = Date.now(), view = 'wanted', category = null, editingCategory = null, categorySnapshot = '', unopenedOnly = false;
  // Browsing marks are temporary to the current category.
  const openedHere = new Set();
  try { const raw = localStorage.getItem(key); data = raw == null ? fresh() : JSON.parse(raw); if (!validData(data)) throw Error('invalid'); }
  catch (_) { data = fresh(); corrupt = true; }
  // Saved before the folder was renamed (marked with the former name): it's this app's, now marked with its name.
  if (data.app !== NAME) data = {...data, app: NAME};
  // Anything else a saved copy has (written by a newer or other version) is kept as it is, never dropped.
  const extras = d => Object.fromEntries(Object.entries(d || {}).filter(([k]) => !['app','version','settings','items'].includes(k)));
  const payload = () => ({...extras(data), app:NAME, version:2, settings:config(data), items:[...data.items].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)});
  const serialize = d => JSON.stringify({...extras(d),app:d.app,version:d.version,settings:config(d),items:[...d.items].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)});
  const saveLocal = next => { try { localStorage.setItem(key, JSON.stringify(next)); data = next; return true; } catch (_) { DeskLook.alert('Couldn\'t save on this device. Free some storage and try again.'); return false; } };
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
      map.set(r.id,winner);
    }
    const localSettings = config(local), remoteSettings = config(remote);
    let settings = mergeSettings(local.settings, remote.settings, localSettings, remoteSettings);
    // Browse progress is shared independently of the latest sort-setting edit.
    if (shops && (localSettings.browseSessions || remoteSettings.browseSessions)) {
      const left=localSettings.browseSessions || {}, right=remoteSettings.browseSessions || {}, combined={};
      for (const key of [...new Set([...Object.keys(left),...Object.keys(right)])].sort()) {
        const a=cleanSession(left[key]), b=cleanSession(right[key]);
        combined[key] = a.generation === b.generation ? {generation:a.generation,opened:[...new Set([...a.opened,...b.opened])].sort()} : (a.generation > b.generation ? a : b);
      }
      settings={...settings,browseSessions:combined};
    }
    const seen = seenMerge(local, remote);
    return {...extras(local), ...extras(remote), ...(Object.keys(seen).length ? {seen} : {}), app:local.app, version:2, settings, items:[...map.values()]};
  }
  // When you last surely looked at this list and when Desk last reminded you (data.seen.reviewed / nudged), shared
  // by all your devices: the later of each wins, so looking on one device means no other reminds you that day.
  const seenOf = d => d && d.seen && typeof d.seen === 'object' && !Array.isArray(d.seen) ? d.seen : {};
  function seenMerge(a, b) { const out = {...seenOf(a), ...seenOf(b)}; for (const k of Object.keys(out)) { const t = Math.max(+seenOf(a)[k] || 0, +seenOf(b)[k] || 0); if (t) out[k] = t; else delete out[k]; } return out; }
  const header = (title,right='',detail='') => '<tr><td '+(!shops ? 'colspan="2" ' : '')+'width="100%" bgcolor="#f2f2f7" valign="bottom" height="40"><small>'+escape(title.toUpperCase())+'</small>'+(detail ? '<br><small>'+escape(detail)+'</small>' : '')+'</td><td bgcolor="#f2f2f7" align="right" valign="bottom" nowrap>'+right+'</td></tr>';
  const defaultCurrency = () => Keys.defaultCurrency(); // see keys.js
  // Settings merge one by one: each has its own time (settings.stamps), and the newer of each wins. A device that
  // hasn't synced yet changing one (the currency) never turns the others back to their defaults (Reminders off, the
  // sort gone) on every device, as a whole settings object, newest wins, did. A default never set by anyone has no
  // time, so it never wins; a file from before stamps gives each of its settings the file's modifiedAt.
  const stampsOf = s => !s ? {} : s.stamps && typeof s.stamps === 'object' ? s.stamps : Object.fromEntries(Object.keys(s).filter(k => k !== 'modifiedAt' && k !== 'stamps').map(k => [k, +s.modifiedAt || 0]));
  function mergeSettings(rawL, rawR, l, r) {
    const sl = stampsOf(rawL), sr = stampsOf(rawR), out = {}, stamps = {};
    for (const k of new Set([...Object.keys(l), ...Object.keys(r)])) {
      if (k === 'modifiedAt' || k === 'stamps') continue;
      const tl = sl[k] || 0, tr = sr[k] || 0, useR = tr > tl || (tr === tl && JSON.stringify(r[k]) > JSON.stringify(l[k]));
      out[k] = useR ? (k in r ? r[k] : l[k]) : (k in l ? l[k] : r[k]); const t = Math.max(tl, tr); if (t) stamps[k] = t;
    }
    out.modifiedAt = Math.max(+l.modifiedAt || 0, +r.modifiedAt || 0); if ((rawL && rawL.stamps) || (rawR && rawR.stamps)) out.stamps = stamps;
    return out;
  }
  const config = d => ({currency: defaultCurrency(), reminders:true, modifiedAt:0, ...(d.settings || {}), currency:(d.settings && d.settings.currency) || defaultCurrency()});
  // The sort applies to what's still to do. "recent" (an older Belongings choice) now means Name:
  // checked items always keep the order they were checked in.
  const sortMode = d => ['name','low','high'].includes(d.settings?.sort) ? d.settings.sort : 'name';
  const shopSort = () => category === null && config(data).categorySort === 'size' ? 'size' : 'name';
  const cleanSession = x => ({generation:typeof x?.generation === 'string' ? x.generation : '0',opened:Array.isArray(x?.opened) ? [...new Set(x.opened.filter(v=>typeof v==='string'))].sort() : []});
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
    $('reminderStatus').textContent = permission === 'denied' ? 'Notifications are turned off in device settings.' : permission === 'unsupported' ? 'Notifications are not available in this browser.' : native ? (permission === 'default' ? 'Allow notifications to use reminders.' : '') : settings.reminders ? 'Once a day, a few hours after you wake up, when you check off a task in Routine or open Desk.' : '';
    $('reminderStatus').hidden = !$('reminderStatus').textContent;
  }
  // Shops: your favorite sites first (the sites themselves, each with its folder: a favorite is a site, not a folder),
  // then the folders (the data calls a folder a category), each with its count like Desk's bar, "Clothing (60)"; the
  // whole row opens it. Opening is never tracked.
  function renderShops() {
    const all = alive(), q = $('search').value.trim().toLocaleLowerCase();
    const browsing = category !== null;
    // Search looks in each site's own words (its address and notes), never its folder's name: a folder is found by its
    // name, and only then. Searching the folders' page lists the sites found, each with its folder under it.
    const matches = r => [domain(r.url),r.notes].filter(Boolean).join('\n').toLocaleLowerCase().includes(q);
    const byName = (a,b) => domain(a.url).localeCompare(domain(b.url),undefined,{numeric:true,sensitivity:'base'});
    // Sort: folders by Name or Most Sites (saved and synced: categorySort); a folder's sites by name, so no choice there.
    const mode = shopSort(), catSort = (a,b) => a.localeCompare(b,undefined,{numeric:true,sensitivity:'base'});
    const siteCompare = byName;
    const folderStat = n => all.filter(r => r.category === n).length;
    const folders = categories().filter(n => !q || n.toLocaleLowerCase().includes(q));
    folders.sort((a,b) => (mode === 'name' ? 0 : folderStat(b) - folderStat(a)) || catSort(a,b));
    const options = [['name','Name'],['size','Most Sites']];
    const optionsHTML = options.map(([v,n]) => '<option value="'+v+'">'+n+'</option>').join('');
    if ($('sort').innerHTML !== optionsHTML) $('sort').innerHTML = optionsHTML;
    if (document.activeElement !== $('sort')) $('sort').value = mode;
    $('shopViewHeading').hidden = !browsing && window.parent !== window;
    $('listBack').hidden = !browsing;
    $('listTitle').textContent = category || (window.parent === window ? NAME : '');
    $('sortRow').hidden = browsing;
    $('categoryActions').hidden = true; $('shopToolbar').hidden = true;
    const row = (r, where) => {
      const url = siteURL(r.url), title = domain(url), button = r.favorite ? 'Unfavorite' : 'Favorite';
      // Notes fold out under the site, like every app's rows (DeskLook.rowText); found by a search, its folder too.
      return '<tr><td width="100%">'+DeskLook.rowText('<a href="'+escape(url)+'" target="'+(native ? '_self' : '_blank')+'" rel="noopener noreferrer">'+breakText(title,8)+'</a>',[DeskLook.notes('site:'+r.id+':notes',r.notes)],where && r.category ? escape(r.category) : '')+'</td><td align="right" valign="top" nowrap><button type="button" data-favorite="'+escape(r.id)+'">'+button+'</button> <button type="button" data-edit="'+escape(r.id)+'">Edit...</button></td></tr>';
    };
    const section = (name, actions, menuRow) => '<table width="100%" cellpadding="8" cellspacing="0"><tr><td valign="bottom" height="40" nowrap><small>'+escape(name)+'</small></td><td align="right" valign="bottom">'+actions+'</td></tr>'+(menuRow || '')+'</table>';
    const bulk = (which, count) => count ? '<button type="button" data-needs-internet data-open-all="'+which+'">Open&nbsp;All</button> ' : '';
    let html = '';
    if (!browsing) {
      // Favorites: shown once there's one (Favorite beside a site in its folder), sorted like a folder's sites. Just the
      // sites, side by side and wrapping (a.com · b.com · ...), so even many stay a few lines above the folders;
      // Unfavorite and Edit are in each site's folder.
      const favorites = all.filter(r => r.favorite), favoriteRows = q ? [] : favorites.slice().sort(siteCompare); // searching: they're among the sites found
      const target = native ? '_self' : '_blank', link = r => '<a href="'+escape(siteURL(r.url))+'" target="'+target+'" rel="noopener noreferrer">'+breakText(domain(siteURL(r.url)),8)+'</a>';
      if (favoriteRows.length) html += section('FAVORITES ('+favoriteRows.length+')',bulk('favorites',favorites.length))+'<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="hsides" rules="rows" bordercolor="#000000"><tr><td>'+favoriteRows.map(link).join(' &middot; ')+'</td></tr></table>';
      const found = q ? all.filter(matches).sort(siteCompare) : [];
      if (found.length) html += section('SITES ('+found.length+')','')+'<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="hsides" rules="rows" bordercolor="#000000">'+found.map(r => row(r, true)).join('')+'</table>';
      // Searching: the folders only if one's name has the words (or nothing at all was found: it says so there).
      if (!q || folders.length || !found.length) {
      html += section('FOLDERS'+(folders.length ? ' ('+folders.length+')' : ''),'<button type="button" data-add-site>Add&nbsp;Site</button> <button type="button" data-add-folder>Add&nbsp;Folder</button>');
      html += '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="hsides" rules="rows" bordercolor="#000000">';
      for (const name of folders) html += '<tr data-category="'+escape(name)+'"><td width="100%"><a role="link" tabindex="0" data-category="'+escape(name)+'">'+breakText(name,16)+'</a> ('+all.filter(r => r.category === name).length+')</td><td align="right" nowrap><button type="button" data-edit-category="'+escape(name)+'">Edit</button></td></tr>';
      if (!folders.length) html += '<tr><td colspan="2"><small>'+(q ? 'No results.' : 'No folders yet.')+'</small></td></tr>';
      html += '</table>';
      }
    } else {
      const scoped = all.filter(r=>r.category===category), rows = scoped.filter(matches).sort(siteCompare);
      // Sites row: Open All and Add Site; the folder's Edit is beside it in the folder list, like each site's Edit.
      html += section('SITES'+(rows.length ? ' ('+rows.length+')' : ''),bulk('folder',scoped.length)+'<button type="button" data-add-site>Add&nbsp;Site</button>');
      html += '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="hsides" rules="rows" bordercolor="#000000">'+(rows.length ? rows.map(r => row(r)).join('') : '<tr><td><small>'+(q ? 'No results.' : 'Nothing here yet.')+'</small></td></tr>')+'</table>';
    }
    $('list').innerHTML = html;
    if ($('categories')) $('categories').innerHTML = categories().map(n => '<option value="'+escape(n)+'"></option>').join('');
  }
  function render() {
    if (waiting) place();
    if (shops) return renderShops();
    if (document.activeElement !== $('sort')) $('sort').value = sortMode(data);
    const q = $('search').value.trim().toLocaleLowerCase(), all = alive();
    const total = rows => {
      const priced = rows.filter(r => r.costMin != null || r.costMax != null), missing = rows.length - priced.length;
      const low = priced.reduce((n,r) => n + (r.costMin == null ? 0 : r.costMin) * quantity(r), 0);
      const high = priced.reduce((n,r) => n + (r.costMax == null ? r.costMin : r.costMax) * quantity(r), 0);
      const value = !priced.length ? 'Not estimated' : Number.isFinite(low) && Number.isFinite(high) ? rangeText(low,high,config(data).currency) : 'Too large';
      return value + (missing && priced.length ? ' · '+missing+' not estimated' : '');
    };
    const matches = r => [r.name,r.notes,r.brand,r.category,r.url].filter(Boolean).join('\n').toLocaleLowerCase().includes(q);
    const sortNames = (a,b) => a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'});
    // Cheapest or Most Expensive: by money, and an aim also by time. An estimate "From–To" counts as its middle (what
    // it's expected to take: 300–3,000 is about 1,650, more than 400–600's 500). Money and time each go on a scale from
    // the lowest in the list (0) to the highest (1), by ratio (log), since twice the price is as far from the price
    // anywhere; the two are added, so cheap and quick comes first, and one cheaper and quicker than another always
    // comes before it. Most Expensive is the same, the other way. Not estimated: last, by name.
    const mode = $('sort').value, low = mode === 'low', DAYS = {minutes:1/1440,hours:1/24,days:1,weeks:7,months:30.44,years:365.25};
    const middle = (min, max) => min == null ? max : max == null ? min : (min + max) / 2;
    const money = r => { const v = middle(r.costMin, r.costMax); return v == null ? null : v * quantity(r); };
    const time = r => { const v = middle(r.timeMin, r.timeMax); return v == null ? null : v * (DAYS[r.timeUnit] || 1) * 1440; }; // minutes
    const placeOf = key => {
      const logs = all.map(key).filter(v => v != null).map(v => Math.log1p(Math.max(0, v))), lo = Math.min(...logs), span = Math.max(...logs) - lo;
      return r => { const v = key(r); return v == null ? null : span > 0 ? (Math.log1p(Math.max(0, v)) - lo) / span : 0; };
    };
    const placeMoney = placeOf(money), placeTime = aims ? placeOf(time) : () => 0;
    const score = r => { const m = placeMoney(r), t = placeTime(r); return m == null || t == null ? null : m + t; };
    const compare = (a,b) => {
      if (mode === 'name') return sortNames(a,b);
      const x = score(a), y = score(b), sign = low ? 1 : -1;
      if (x == null || y == null) return x == null && y == null ? sortNames(a,b) : x == null ? 1 : -1;
      return sign * (x-y) || sign * (money(a)-money(b)) || (aims ? sign * (time(a)-time(b)) : 0) || sortNames(a,b);
    };
    if ($('listHead')) $('listHead').hidden = window.parent !== window;
    $('listBack').hidden = true;
    $('listTitle').innerHTML = breakText(window.parent === window ? NAME : '');
    $('sortRow').hidden = false;
    let h = '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="'+(aims ? 'hsides' : 'below')+'" rules="rows" bordercolor="#000000">';
    {
      const list = all.filter(matches).sort(compare);
      let groups;
      // Checked items are never re-sorted: each goes to the bottom when checked, so a mistaken check is easy to find and undo.
      const byChecked = rows => rows.sort((a,b) => ((aims ? a.doneAt : a.ownedAt) || 0) - ((aims ? b.doneAt : b.ownedAt) || 0));
      if (aims) groups = [['To Accomplish',list.filter(r => !r.done)],['Accomplished',byChecked(list.filter(r => r.done))]];
      else groups = [['To Get',list.filter(r => !r.owned && !r.paused)],['Paused',list.filter(r => !r.owned && r.paused)],['Owned',byChecked(list.filter(r => r.owned))]];
      for (const [label,rows] of groups) {
        if (!aims && label === 'Paused' && !rows.length) continue;
        if (aims && $('aimSectionLabel') && label === 'To Accomplish') $('aimSectionLabel').textContent = 'TO ACCOMPLISH' + (rows.length ? ' (' + rows.length + ')' : '');
        else h += header(label + (rows.length ? ' (' + rows.length + ')' : ''),!aims && label === 'To Get' ? '<span id="addSlot"></span>' : '',!aims && rows.length && (rows.length > 1 || quantity(rows[0]) > 1) ? 'Estimated · '+total(rows) : '');
        if (!rows.length) h += '<tr><td colspan="3"><small>'+(q ? 'No results.' : 'Nothing here yet.')+'</small></td></tr>';
        for (const r of rows) {
          const checked = aims ? r.done : r.owned;
          const name = checked ? '<s>'+escape(r.name)+'</s>' : escape(r.name);
          const details = [];
          if (!aims) details.push(r.kind === 'any' ? 'Any Brand' : (r.brand.trim() || 'Brand Not Set'));
          const cost = costText(r); if (cost) details.push(!aims && quantity(r) > 1 ? quantity(r)+' × '+cost : cost);
          if (!aims && checked && r.paid != null && optionalNumber(r.paid)) details.push('Paid '+rangeText(r.paid,r.paid,config(data).currency));
          const duration = aims && rangeText(r.timeMin,r.timeMax,r.timeUnit); if (duration) details.push(duration);
          const label = aims ? (checked ? 'Mark not accomplished: ' : 'Mark accomplished: ') : (checked ? 'Mark not owned: ' : 'Mark owned: ');
          const check = '<td>'+(r.paused && !checked && !aims ? '' : '<input type="checkbox" data-check="'+escape(r.id)+'"'+(checked ? ' checked' : '')+' aria-label="'+escape(label+r.name)+'">')+'</td>';
          const pause = !aims && !checked ? '<button type="button" data-pause="'+escape(r.id)+'" data-moves>'+(r.paused ? 'Resume' : 'Pause')+'</button> ' : '';
          h += '<tr>'+check+'<td width="100%">'+DeskLook.rowText(name,[DeskLook.notes('list:'+r.id+':notes',r.notes)],details.map(escape).join(' · '))+'</td><td align="right" nowrap>'+pause+'<button type="button" data-edit="'+escape(r.id)+'">Edit</button></td></tr>';
        }
      }
      if (!groups.length) h += '<tr><td colspan="2"><small>No results.</small></td></tr>';
    }
    // Keep the same Add control and handler when the Belongings list is redrawn.
    const addButton = !aims ? $('add') : null;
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
  let costName = ''; // "Estimated Cost Each · MAD": the cost's name, set when the editor opens (canSaveNow adds its *)
  function openEditor(r) {
    if (corrupt) { DeskLook.alert('Saved data could not be read. Changes are disabled to protect it.'); return; }
    editing = r ? r.id : null; editVersion = r ? JSON.stringify(r) : null;
    $('form').reset(); $('name').value = r ? r.name : ''; fitGoalName(); $('kind').value = r ? r.kind || 'exact' : 'exact'; $('brand').value = r ? r.brand || '' : '';
    setCategory(r ? r.category || '' : category || ''); $('status').value = r ? (r.owned ? 'owned' : 'wanted') : view; $('url').value = r ? (shops ? siteField(r.url || '') : r.url || '') : ''; $('notes').value = r ? r.notes || '' : '';
    for (const field of ['costMin','costMax','timeMin','timeMax']) $(field).value = r && r[field] != null ? r[field] : ''; $('timeUnit').value = r && r.timeUnit || 'days';
    if (!shops && !aims) { $('quantity').value = r ? quantity(r) : 1; $('paid').value = r && r.paid != null ? r.paid : ''; $('paidLabel').textContent = 'Amount Paid · ' + config(data).currency; }
    $('costRow').hidden = shops; $('timeRow').hidden = !aims; costName = 'Estimated Cost' + (aims ? '' : ' Each') + (config(data).currency ? ' · ' + config(data).currency : ''); $('nameRow').hidden = shops; $('name').required = !shops;
    const kindName = ITEM;
    $('formTitle').textContent = (r ? 'Edit ' : 'New ') + kindName;
    const context = r ? (shops ? domain(r.url) : r.name) : '';
    $('formContextWrap').hidden = !context;
    $('formContext').innerHTML = breakText(Array.from(context).slice(0,45).join('') + (Array.from(context).length > 45 ? '…' : ''), 14);
    $('formContext').title = context;
    $('save').textContent = r ? 'Save' : 'Add'; $('deleteRow').hidden = !r;
    // Adding from a tab (Belongings: To Get, Owned) puts it there: no box asking again; Edit shows it, to move it.
    // Shops' Folder box: showNewCategory.
    $('statusRow').hidden = shops || aims || !r; $('kindRow').hidden = shops || aims; if (!shops) $('categoryRow').hidden = true; $('urlRow').hidden = !shops; clearWarn($('form')); updateFields();
    document.querySelector('header').hidden = true; if (!DeskModal.supported) { $('tab-list').hidden = true; $('tab-settings').hidden = true; } $('editor').hidden = false; DeskModal.open($('editor')); if (!r) (shops ? $('url') : $('name')).focus(); canSaveNow(); // new: its first field, ready to type; editing: nothing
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
  // Each its own row, like every field. The Folder box shows only when there's a choice: not when adding inside a
  // folder (it goes there; Edit can move it), and not before there are folders: then only the first one's name is
  // asked ("Folder"). New Folder… asks for its name in the row under it.
  function showNewCategory() {
    const none = !categories().length && $('category').value === NEW_CATEGORY;
    $('categoryRow').hidden = !shops || none || (!editing && !!category);
    $('categoryNewRow').hidden = $('category').value !== NEW_CATEGORY; $('categoryNew').required = !$('categoryNewRow').hidden;
    $('categoryNewLabel').textContent = none ? 'Folder' : 'New Folder Name';
  }
  const categoryValue = () => ($('category').value === NEW_CATEGORY ? $('categoryNew').value : $('category').value).trim();
  if ($('category').tagName === 'SELECT') $('category').onchange = () => { showNewCategory(); if (!$('categoryNewRow').hidden) $('categoryNew').focus(); };
  function updateFields() { $('brandRow').hidden = shops || aims || $('kind').value !== 'exact'; $('brand').required = false; $('category').required = shops; $('url').required = shops; }
  // A problem with a field shows the browser's own bubble on that field (and goes once it's changed); one that isn't
  // about a field (changed on another device) is an alert.
  function warn(t, id) { const el = id && $(id); if (el && el.setCustomValidity) { el.setCustomValidity(t); el.reportValidity(); el.focus(); } else DeskLook.alert(t); return false; }
  function clearWarn(form) { form.querySelectorAll('input,select,textarea').forEach(el => el.setCustomValidity('')); }
  ['form','categoryForm'].forEach(id => ['input','change'].forEach(ev => $(id).addEventListener(ev, () => clearWarn($(id)))));
  function currentUnchanged() { const current = data.items.find(x => x.id === editing); return !editing || (current && equalRecord(current,JSON.parse(editVersion))); }
  $('add').textContent = 'Add ' + ITEM;
  $('kind').addEventListener('change', updateFields); $('add').onclick = () => openEditor(null); $('cancel').onclick = closeEditor; $('search').oninput = render;
  if (shops) { $('newCategory').onclick = () => openCategory(null); }
  $('list').onclick = e => {
    if (shops && e.target.closest('[data-add-folder]')) { openCategory(null); return; }
    if (shops && e.target.closest('[data-add-site]')) { openEditor(null); return; }
    if (shops && e.target.closest('[data-edit-folder]')) { openCategory(category); return; }
    const bulk = shops && e.target.closest('[data-open-all]'); if (bulk) { openAll(bulk.dataset.openAll); return; }
    const fav = e.target.closest('[data-favorite]'); if (fav) { if (corrupt) return; const item = alive().find(r => r.id === fav.dataset.favorite); if (!item) return render(); const stamp = nextStamp(); if (saveLocal({...data,version:2,items:data.items.map(r => r.id === item.id ? {...r,favorite:!r.favorite,modifiedAt:stamp} : r)})) { render(); scheduleSync(); } return; }
    const opened = e.target.closest('[data-open-id]'); if (opened && shops) { recordOpen(opened.dataset.openId); return; }
    const pause = e.target.closest('[data-pause]'); if (pause && !shops && !aims) { const item=alive().find(r=>r.id===pause.dataset.pause); if (!item || corrupt || item.owned) return; const t=nextStamp(); if (saveLocal({...data,items:data.items.map(r=>r.id===item.id?{...r,paused:!r.paused,modifiedAt:t}:r)})) { render(); scheduleSync(); planDaily(); } return; }
    const editCat = e.target.closest('[data-edit-category]'); if (editCat) { openCategory(editCat.dataset.editCategory); return; }
    const c = e.target.closest('[data-category]'); if (c) { e.preventDefault(); unopenedOnly = false; openedHere.clear(); category = c.dataset.category; $('search').value = ''; render(); return; }
    const b = e.target.closest('[data-edit]'); if (b) { const r = alive().find(x => x.id === b.dataset.edit); if (r) openEditor(r); }
  };
  $('list').addEventListener('keydown', e => { if (shops && (e.key === 'Enter' || e.key === ' ') && e.target.matches('[role=link][data-category]')) { e.preventDefault(); e.target.click(); } });
  $('list').addEventListener('change', e => { const el = e.target.closest('[data-check]'); if (shops || !el || corrupt) return; const item = alive().find(x => x.id === el.dataset.check); if (!item) {render(); return;} const t = nextStamp(), state = aims ? {done:el.checked,...(el.checked ? {doneAt:Date.now()} : {})} : {owned:el.checked,...(el.checked ? {ownedAt:Date.now(),paused:false} : {})}; if (saveLocal({...data,version:2,items:data.items.map(x => x.id === item.id ? {...x,...state,modifiedAt:t} : x)})) {render(); scheduleSync(); planDaily();} else render(); });
  $('listBack').onclick = () => { category=null; unopenedOnly=false; openedHere.clear(); $('search').value=''; render(); };
  document.querySelectorAll('[data-tab]').forEach(a => a.onclick = e => { e.preventDefault(); if (a.dataset.view) {view=a.dataset.view; $('search').value=''; render();} tab(a.dataset.tab); });
  // Add/Save is available only once the required fields (*) are filled in, as in Routine and Notes; a value in
  // the wrong form still says what's wrong when you save.
  // What's still needed shows like everywhere (look.js): a * while empty, and a tap on the greyed-out Add points at it.
  // A cost (and an aim's time) is one of two fields (From or To), so its * is in its name, and From is pointed at.
  // Belongings and Aims need both estimates: they're what the list adds up and sorts by (Cheapest, Most Expensive).
  function canSaveNow() {
    const filled = id => !!$(id) && $(id).value.trim() !== '';
    const needs = (on, label, text, first, say) => { if (!$(label)) return; $(label).textContent = text + (on ? ' *' : ''); if (on) $(first).setAttribute('data-needed', say); else $(first).removeAttribute('data-needed'); };
    const noCost = !shops && !filled('costMin') && !filled('costMax'), noTime = aims && !filled('timeMin') && !filled('timeMax');
    needs(noCost, 'costLabel', costName, 'costMin', 'Enter an estimated cost.');
    if (aims) needs(noTime, 'timeLabel', 'Estimated Time', 'timeMin', 'Enter an estimated time.');
    if (shops) $('url').setCustomValidity(filled('url') && !siteURL($('url').value) ? 'Enter a valid website address.' : '');
    const ok = shops ? !!siteURL($('url').value) && !!categoryValue() : filled('name') && !noCost && !noTime;
    $('save').disabled = !ok;
  }
  $('form').addEventListener('input', canSaveNow); $('form').addEventListener('change', canSaveNow);
  if ($('categoryName')) $('categoryName').addEventListener('input', () => { $('categorySave').disabled = !$('categoryName').value.trim(); });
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
  $('delete').onclick = () => { if (!editing || !currentUnchanged()) return warn('This item changed on another device. Cancel and open it again.'); DeskLook.confirm('Delete this '+(aims?'aim':shops?'site':'belonging')+'?', () => { if (!editing || !currentUnchanged()) return; const t = nextStamp(); if (!saveLocal({...data,items:data.items.map(x => x.id === editing ? {...x,modifiedAt:t,deletedAt:t} : x)})) return; closeEditor(); render(); scheduleSync(); }); };
  $('sort').onchange = () => { if (shops) setting({categorySort:$('sort').value}); else if (['name','low','high','recent'].includes($('sort').value)) setting({sort:$('sort').value}); };
  $('sort').addEventListener('blur', render);
  if (shops) $('unopenedOnly').addEventListener('change', () => { unopenedOnly=$('unopenedOnly').checked; render(); });
  function setting(patch) {
    const at = nextStamp(), stamps = {...stampsOf(data.settings)}; for (const k of Object.keys(patch)) stamps[k] = at;
    const settings = {...config(data), ...patch, modifiedAt:at, stamps};
    if (saveLocal({...data, version:2, settings})) { render(); scheduleSync(); planDaily(); } else if (!shops) $('sort').value = sortMode(data);
  }
  // The currency is one for every app (Keys.shared): picked here, Routine and the others use it too, and the other
  // way round; each app keeps its own copy in its settings, so its file says it too.
  function useSharedCurrency() { if (corrupt) return; const c = Keys.shared.get('currency'); if (!c) Keys.shared.set('currency', config(data).currency, 1); else if (/^[A-Z]{3}$/.test(c) && c !== (data.settings || {}).currency) setting({currency:c}); }
  $('currency').addEventListener('change', () => {
    const currency = $('currency').value; if (/^[A-Z]{3}$/.test(currency)) { setting({currency}); Keys.shared.set('currency', currency); }
  });
  $('reminders').addEventListener('change', async () => {
    if (!$('reminders').checked) return setting({reminders:false});
    if (native) { setting({reminders:true}); if (nativePermission !== 'granted') toNative({type:'askPermission'}); return; }
    if (typeof Notification === 'undefined') { DeskLook.alert('Notifications are not available in this browser.'); renderSettings(); return; }
    const permission = Notification.permission === 'default' ? await Notification.requestPermission() : Notification.permission;
    if (permission !== 'granted') { DeskLook.alert('Allow notifications in your browser to use reminders.'); renderSettings(); return; }
    setting({reminders:true});
  });
  // The daily reminder comes when you're surely up and using your phone, so it's seen on top, not buried under
  // notifications that came while you weren't looking: once a day, at a moment Desk sees you active (a task checked off
  // in Routine, or Desk opened: shell.js sends { shell: 'nudge', woke }) once this app's own wait since you woke up
  // has passed (from Routine's wake-up time, else from the first such moment today): 1.5 to 4 hours, different each day
  // and for each app. Aims and Belongings never come together: one waits 20 minutes after the other (desk-nudged-at).
  // Nothing is ever set for a guessed time: the phone app only gets a reminder that's due now.
  const review = () => aims ? 'Take a moment to check your ' + NAME.toLowerCase() + '.' : 'Take a moment to check what you want to get.';
  let nativeItems = [];
  function planDaily() {
    if (shops || corrupt || !native) return;
    if (!nativePermission && config(data).reminders) return; // permission not reported yet: leave the phone's list as it is
    const items = config(data).reminders && nativePermission === 'granted' ? nativeItems.filter(i => i.date > Date.now() + (Date.deskOffset ? Date.deskOffset() : 0) - 60000) : [];
    const text = JSON.stringify(items); if (text !== nativeSent) { nativeSent = text; toNative({type:'reminders',items}); }
  }
  // Desk is sure you're holding the device when it's unlocked and you touched it in the last minute (DeskHere).
  const hereNow = () => { let h = null; try { h = window.top.DeskHere; } catch (_) {} if (!h || typeof h.last !== 'function') return document.visibilityState === 'visible'; const t = h.last(); return t > 0 && Date.now() - t < 60000; };
  // Since you woke up (Routine's wake-up time, shared by your devices), else since midnight.
  let lastWoke = null;
  const since = () => { const t = Date.now(); if (Number.isFinite(lastWoke) && lastWoke <= t && t - lastWoke < 16 * 3600e3) return lastWoke; const d = new Date(); d.setHours(0,0,0,0); return d.getTime(); };
  function markSeen(kind) { const t = Math.max(Date.now(), (+seenOf(data)[kind] || 0) + 1); if (saveLocal({...data, seen:{...seenOf(data), [kind]:t}})) scheduleSync(0); }
  // You surely looked: the list on screen (this app shown, its list, not Settings or an edit), Desk unlocked and
  // touched in the last minute, for 8 seconds without a break. Then no reminder until you wake up again.
  let lookedFor = 0;
  setInterval(() => {
    if (shops || corrupt) return;
    let shown = false; try { shown = window.parent === window || (typeof window.parent.DeskShown === 'function' && window.parent.DeskShown() === ID); } catch (_) {}
    if (!shown || $('tab-list').hidden || editing || document.visibilityState !== 'visible' || !hereNow()) { lookedFor = 0; return; }
    if ((lookedFor += 2000) < 8000) return;
    lookedFor = 0; if ((+seenOf(data).reviewed || 0) < since()) markSeen('reviewed');
  }, 2000);
  function nudge(woke) {
    if (Number.isFinite(woke)) lastWoke = woke;
    if (shops || corrupt || !config(data).reminders || !alive().some(r => aims ? !r.done : !r.owned && !r.paused)) return;
    if (Math.max(+seenOf(data).reviewed || 0, +seenOf(data).nudged || 0) >= since() || !hereNow()) return;
    if (native ? nativePermission !== 'granted' : typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const now = new Date(), t = now.getTime(), day = [now.getFullYear(),now.getMonth()+1,now.getDate()].join('-'), k = key + '-reminder';
    let state; try { state = JSON.parse(localStorage.getItem(k) || '{}'); } catch (_) { state = {}; }
    if (!state || state.day !== day) state = {day, first:t, sent:false}; else if (!Number.isFinite(state.first)) state.first = t;
    if (state.sent) return;
    const from = Number.isFinite(woke) && woke <= t && t - woke < 16 * 3600e3 ? woke : state.first;
    let hash = 2166136261; for (const c of key + day) hash = Math.imul(hash ^ c.charCodeAt(0), 16777619);
    const due = t >= from + (90 + (hash >>> 0) % 151) * 60000 && t - (+localStorage.getItem('desk-nudged-at') || 0) >= 20 * 60000;
    if (due) state.sent = true;
    try { localStorage.setItem(k, JSON.stringify(state)); if (due) localStorage.setItem('desk-nudged-at', String(t)); } catch (_) { return; }
    if (!due) return;
    markSeen('nudged');
    if (native) { nativeItems = [{id:'review-'+day, date:t + 2000 + (Date.deskOffset ? Date.deskOffset() : 0), title:NAME, body:review()}]; planDaily(); return; }
    try { const n = new Notification(NAME, {icon:Keys.icon, body:review()}); n.onclick = () => { window.focus(); if (window.parent !== window) window.parent.postMessage({shell:'open-app',id:ID},'*'); }; } catch (_) {}
  }
  window.routineNative = {permission(p) { if (!['default','granted','denied'].includes(p)) return; nativePermission = p; renderSettings(); planDaily(); }, resume() { planDaily(); scheduleSync(0); }, poll() {}};
  window.addEventListener('message', e => { if (e.source !== window.parent || !e.data) return; if (e.data.shell === 'native-permission') window.routineNative.permission(e.data.permission); else if (e.data.shell === 'nudge') nudge(e.data.woke); });
  document.addEventListener('visibilitychange',()=>{ planDaily(); if (document.visibilityState === 'visible') scheduleSync(0); });
  function snapshotCategory(name) { return JSON.stringify(data.items.filter(r => !r.deletedAt && (r.type === 'category' ? r.name === name : r.category === name)).sort((a,b)=>a.id.localeCompare(b.id))); }
  function openCategory(name) {
    if (corrupt) return; editingCategory = name; categorySnapshot = name ? snapshotCategory(name) : '';
    $('categoryForm').reset(); $('categoryMoveRow').hidden = true; $('categoryMoveActions').hidden = true; $('categorySave').hidden = false; $('categoryName').value = name || ''; $('categoryTitle').textContent = name ? 'Edit Folder' : 'New Folder'; $('categorySave').textContent = name ? 'Save' : 'Add'; $('categoryDeleteRow').hidden = !name; clearWarn($('categoryForm'));
    document.querySelector('header').hidden = true; if (!DeskModal.supported) $('tab-list').hidden = true; $('categoryEditor').hidden = false; DeskModal.open($('categoryEditor')); if (!name) $('categoryName').focus(); $('categorySave').disabled = !$('categoryName').value.trim();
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
    else DeskLook.confirm('Delete this empty folder?', () => deleteCategory(''));
  };
  $('categoryMoveCancel').onclick = () => { $('categoryMoveRow').hidden = true; $('categoryMoveActions').hidden = true; $('categorySave').hidden = false; $('categoryDeleteRow').hidden = false; clearWarn($('categoryForm')); };
  $('categoryMoveConfirm').onclick = () => deleteCategory($('categoryMove').value);
  // Open All: every site at once, from the tap. In the Desk app, sites can't open in bulk: it takes you to Desk on
  // the web (your browser), at this folder. If the browser blocks pop-ups, a dialog says how to allow them; the page adds nothing.
  function openAll(which) {
    const records = alive().filter(r => which === 'favorites' ? r.favorite : category !== null && r.category === category);
    const urls = [...new Set(records.map(r=>siteURL(r.url)).filter(Boolean))];
    if (!urls.length) return;
    if (native) {
      let app = window.ROUTINE_APP; try { app = app || window.parent.ROUTINE_APP; } catch (_) {}
      const site = app && app.site; if (!site) return;
      toNative({type:'open',url:site.replace(/\/?$/,'/')+'#shops/'+(which === 'favorites' ? 'favorites' : slug(category))}); // Desk on the web, at this folder
      return;
    }
    if (urls.length > 10) DeskLook.confirm('Open all '+urls.length+' sites?', () => openEach(urls)); else openEach(urls);
  }
  // Inside the tap (on Open All, or on OK when it asked), so the browser lets the sites open.
  function openEach(urls) {
    let blocked = 0;
    // Each site opens at its address straight away (a blank tab sent there afterwards stays blank in some browsers).
    for (const url of urls) { let w = null; try { w = window.open(url,'_blank'); if (w) try { w.opener = null; } catch (_) {} } catch (_) { w = null; } if (!w) blocked++; }
    // Then Desk asks to come back to the front, where Open All was tapped; browsers that keep the last site in front ignore it.
    try { window.focus(); window.top.focus(); } catch (_) {}
    // Blocked: the fix is in the browser, not the page, so a dialog says it (like the "Open all N sites?" one) and the page stays as it is.
    if (blocked) DeskLook.alert('Your browser blocked '+(blocked === urls.length ? 'the sites' : blocked+' of the '+urls.length+' sites')+'. Allow pop-ups and redirects for this site (in the address bar), then tap Open All again.');
  }
  // An address names a folder (#clothing, #home-decor, #favorites; in Desk #shops/clothing): Shops opens there,
  // ready for Open All (the Desk app sends Open All here, since only a browser can open many sites).
  function slug(name) { return String(name).trim().toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, ''); }
  // A browser that never had Desk open has no folders yet: the place waits for the synced ones (render tries again), up to 30 seconds.
  let waiting = '', waitUntil = 0;
  function goTo() {
    let want = ''; try { want = decodeURIComponent(location.hash.slice(1)); } catch (_) {}
    if (!shops || !want || corrupt) return;
    history.replaceState(null, '', location.pathname + location.search);
    waiting = want; waitUntil = Date.now() + 30000; place(); render();
  }
  function place() {
    if (!waiting || Date.now() > waitUntil) { waiting = ''; return; }
    const want = waiting, folder = categories().find(n => slug(n) === want);
    if (want === 'favorites') category = null; else if (folder != null) category = folder; else return; // the favorites are on the first page
    waiting = ''; openedHere.clear(); $('search').value = ''; tab('list');
  }
  addEventListener('hashchange', goTo);
  // A browse session never wraps: a site opened here is marked opened in this folder.
  function recordOpen(id) {
    if (!shops || corrupt) return; const item=alive().find(r=>r.id===id); if (!item) return;
    if (category !== null && item.category === category) openedHere.add(siteURL(item.url));
    setTimeout(render,0);
  }
  $('openNext').onclick = () => recordOpen($('openNext').dataset.openId);
  if ($('restartBrowse')) $('restartBrowse').onclick = () => {
    if (category === null || corrupt) return;
    openedHere.clear(); render();
  };

  // GitHub sync uses Desk's existing worker and data branch. Each file has an independent SHA.
  const b64 = t => { const bytes = new TextEncoder().encode(t); let s = ''; for (let i=0;i<bytes.length;i+=32768) s += String.fromCharCode(...bytes.subarray(i,i+32768)); return btoa(s); };
  const unb64 = t => new TextDecoder().decode(Uint8Array.from(atob(String(t).replace(/\s/g,'')),c=>c.charCodeAt(0)));
  const on = () => !!(api && repo);
  async function gh(method,p,body) { try { const r = await fetch(api+p,{method,cache:'no-store',headers:{Accept:'application/vnd.github+json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}); let b=null; try { b=await r.json(); } catch (_) {} return {status:r.status,body:b}; } catch (_) { return {status:0}; } }
  function message(state,text) { syncState=state; if (window.parent !== window) window.parent.postMessage({shell:'sync',state,text},'*'); }
  function setKeys() { api=Keys.api(); repo=Keys.repo(); path='/repos/'+repo+'/contents/'+file; lastTag=''; if (!on()) message('off','Off: no worker or repository.'); else scheduleSync(0); }
  async function ensureBranch() {
    let r=await gh('GET','/repos/'+repo+'/branches/'+branch); if (r.status===200) return; if (r.status!==404) throw Error('Couldn\'t check the data branch.');
    r=await gh('GET','/repos/'+repo); if(r.status!==200 || !r.body || !r.body.default_branch) throw Error('Couldn\'t open the repository.');
    r=await gh('GET','/repos/'+repo+'/git/ref/heads/'+encodeURIComponent(r.body.default_branch)); if(r.status!==200 || !r.body?.object?.sha) throw Error('Couldn\'t open the main branch.');
    r=await gh('POST','/repos/'+repo+'/git/refs',{ref:'refs/heads/'+branch,sha:r.body.object.sha}); if(![201,422].includes(r.status)) throw Error('Couldn\'t create the data branch.');
  }
  function scheduleSync(ms=300) { if (!on() || corrupt) { if(corrupt) message('bad','Saved data could not be read.'); return; } clearTimeout(syncTimer); syncTimer=setTimeout(syncNow,ms); }
  async function syncNow() {
    if (!on() || corrupt) return; if (busy) { again=true; return; } if (!navigator.onLine) { message('offline','Offline. Changes will sync when you are back online.'); return; }
    busy=true; message('syncing','Syncing...'); const startApi=api, startRepo=repo;
    try { let done=false; for(let n=0;n<5 && !done;n++) {
      const got=await gh('GET',path+'?ref='+branch); if(api!==startApi || repo!==startRepo) { again=true; break; } let sha;
      if(got.status===200 && got.body) { sha=got.body.sha; let remote; try {remote=JSON.parse(unb64(got.body.content || ''));} catch (_) {throw Error('GitHub data could not be read.');} if(!sha || !validData(remote)) throw Error('GitHub data could not be read.');
        const merged=merge(remote); if(serialize(merged)!==serialize(data)) { if(!saveLocal(merged)) throw Error('Couldn\'t save on this device.'); render(); planDaily(); }
        if(serialize(remote)===serialize(data)) {done=true; break;}
      } else if(got.status===404 && got.body?.message !== 'Not allowed') await ensureBranch(); else throw Error('Couldn\'t reach GitHub. Check Desk > Sync.');
      const sent=serialize(payload()); const put=await gh('PUT',path,{message:'Update '+file,branch,content:b64(sent+'\n'),...(sha?{sha}:{})});
      if(api!==startApi || repo!==startRepo) {again=true; break;} if(put.status===200 || put.status===201) { done=true; if(sent!==serialize(payload())) again=true; }
      else if(put.status===409 || put.status===422) await new Promise(ok=>setTimeout(ok,300+Math.random()*700)); else throw Error('Couldn\'t save to GitHub. Check Desk > Sync.');
    } if(done) message('ok','Synced.'); else if(!again) throw Error('Couldn\'t sync. Trying again.'); }
    catch(e) { message('bad',e.message || 'Couldn\'t sync. Trying again.'); }
    finally {busy=false; if(again) {again=false; scheduleSync(500);} }
  }
  async function poll() { if(!on() || corrupt || busy || !navigator.onLine) return; try { const r=await fetch(api+path+'?ref='+branch,{cache:'no-store',headers:{Accept:'application/vnd.github+json',...(lastTag?{'If-None-Match':lastTag}:{})}}); if(r.status===200) {const tag=r.headers.get('etag') || ''; if(!tag || tag!==lastTag) {lastTag=tag; scheduleSync(0);} } else if(r.status!==304) scheduleSync(0); } catch(_) {scheduleSync(0);} }
  addEventListener('message',e=>{if(e.source===window.parent && e.source!==window && e.data?.shell==='sync-now') scheduleSync(0);});
  Keys.onChange(setKeys); Keys.onChange(useSharedCurrency); setKeys(); useSharedCurrency(); setInterval(() => { if (Keys.pollDue('list')) poll(); },15000); addEventListener('online',()=>scheduleSync(0));
  // Desk defers site updates while its header is hidden; standalone native apps do the same.
  function reloadIfIdle() { if(reloadPending && $('editor').hidden && (document.hidden || Date.now()-lastTouch>10000)) location.reload(); }
  ['pointerdown','keydown','input'].forEach(e=>document.addEventListener(e,()=>{lastTouch=Date.now();}));
  window.shell={updateReady(){reloadPending=true; reloadIfIdle();}}; setInterval(reloadIfIdle,5000);
  if(corrupt) { message('bad','Saved data could not be read.'); $('list').textContent='Saved data could not be read. Changes are disabled to protect it.'; $('add').disabled=true; } else { goTo(); render(); }
  tab('list'); planDaily(); if (window.DeskLook) DeskLook.ready(); // drawn with its saved things: Desk shows it (look.js)
  // The shell calls this on leaving. Saved data and preferences remain untouched.
  window.deskReset = () => {
    if (!$('editor').hidden || !$('categoryEditor').hidden) closeEditor();
    category = null; unopenedOnly = false; openedHere.clear(); view = 'wanted';
    $('search').value = ''; tab('list'); render(); window.scrollTo(0, 0);
  };
})();
