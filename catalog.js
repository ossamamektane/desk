// Shared, plain-HTML catalog for Desk. Each app provides its identity and initial records in config.js.
(() => {
  'use strict';
  const $ = id => document.getElementById(id), shops = CATALOG.id === 'bookmarks', goals = CATALOG.id === 'goals';
  const key = 'desk-catalog-' + CATALOG.id, file = 'apps/' + CATALOG.id + '/data.json', branch = 'data';
  const escape = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const validURL = value => { try { const u = new URL(value); return (u.protocol === 'https:' || u.protocol === 'http:') && !!u.hostname && !u.username && !u.password; } catch (_) { return false; } };
  const validRecord = r => r && typeof r.id === 'string' && r.id && typeof r.name === 'string' && typeof r.notes === 'string' && Number.isFinite(r.modifiedAt) && Number.isFinite(r.deletedAt) && (goals ? typeof r.done === 'boolean' : shops ? typeof r.category === 'string' && typeof r.url === 'string' && validURL(r.url) : ['exact','any'].includes(r.kind) && typeof r.brand === 'string' && (r.owned === undefined || typeof r.owned === 'boolean'));
  const validData = d => d && d.app === CATALOG.name && d.version === 1 && Array.isArray(d.items) && d.items.every(validRecord) && new Set(d.items.map(x => x.id)).size === d.items.length;
  const fresh = () => ({app: CATALOG.name, version: 1, items: structuredClone(CATALOG.seed)});
  let data, corrupt = false, editing = null, editVersion = null, syncTimer, busy = false, again = false, syncState = '', api = '', repo = '', path = '', lastTag = '', reloadPending = false, lastTouch = Date.now(), view = 'wanted', category = null;
  try { const raw = localStorage.getItem(key); data = raw == null ? fresh() : JSON.parse(raw); if (!validData(data)) throw Error('invalid'); }
  catch (_) { data = fresh(); corrupt = true; }
  const payload = () => ({app: data.app, version: data.version, items: [...data.items].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)});
  const serialize = d => JSON.stringify({app:d.app,version:d.version,items:[...d.items].sort((a,b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)});
  const saveLocal = next => { try { localStorage.setItem(key, JSON.stringify(next)); data = next; return true; } catch (_) { alert('Could not save on this device. Free some storage and try again.'); return false; } };
  const nextStamp = () => data.items.reduce((t,r) => Math.max(t,r.modifiedAt + 1), Date.now());
  const alive = () => data.items.filter(x => !x.deletedAt);
  const uid = () => crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2) + '-' + Math.random().toString(36).slice(2);
  const equalRecord = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  // Deterministic last-edit-wins per record. Tombstones prevent deleted records from returning.
  function merge(remote) {
    const map = new Map(data.items.map(r => [r.id,r]));
    for (const r of remote.items) { const l = map.get(r.id); if (!l || r.modifiedAt > l.modifiedAt || (r.modifiedAt === l.modifiedAt && JSON.stringify(r) > JSON.stringify(l))) map.set(r.id,r); }
    return {app:data.app, version:1, items:[...map.values()]};
  }
  const header = (title,right='') => '<tr><td '+(!shops ? 'colspan="2" ' : '')+'width="100%" bgcolor="#f2f2f7" valign="bottom" height="40"><small>'+escape(title.toUpperCase())+'</small></td><td bgcolor="#f2f2f7" align="right" valign="bottom">'+right+'</td></tr>';
  function render() {
    const q = $('search').value.trim().toLocaleLowerCase(), all = alive();
    const matches = r => [r.name,r.notes,r.brand,r.category,r.url].filter(Boolean).join('\n').toLocaleLowerCase().includes(q);
    const sortNames = (a,b) => a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'});
    const categoryOrder = [...new Set(CATALOG.seed.map(r => r.category))];
    const order = n => { const i = categoryOrder.indexOf(n); return i < 0 ? categoryOrder.length : i; };
    const catSort = (a,b) => order(a) - order(b) || a.localeCompare(b);
    $('listBack').hidden = !shops || category === null;
    $('listTitle').textContent = goals ? 'Goals' : shops ? (category || 'Bookmarks') : (view === 'owned' ? 'Owned' : 'To Get');
    let h = '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="below" rules="rows" bordercolor="#c6c6c8">';
    if (shops && category === null && !q) {
      const names = [...new Set(all.map(r => r.category))].sort(catSort);
      h += header('Categories');
      for (const name of names) { const count = all.filter(r => r.category === name).length; h += '<tr><td width="100%"><a href="#" data-category="'+escape(name)+'">'+escape(name)+'</a></td><td align="right"><small>'+count+'</small></td></tr>'; }
      if (!names.length) h += '<tr><td colspan="2"><small>No bookmarks yet.</small></td></tr>';
    } else {
      const list = all.filter(r => matches(r) && (goals ? true : shops ? (category === null || r.category === category) : !!r.owned === (view === 'owned'))).sort(sortNames);
      let groups;
      if (goals) groups = [['To Accomplish',list.filter(r => !r.done)],['Accomplished',list.filter(r => r.done)]];
      else if (shops) { const names = category !== null ? [category] : [...new Set(list.map(r => r.category))].sort(catSort); groups = names.map(n => [n,list.filter(r => r.category === n)]); }
      else groups = [['Exact Brand',list.filter(r => r.kind === 'exact')],['Any Brand',list.filter(r => r.kind === 'any')]];
      for (const [label,rows] of groups) {
        // On a category page the page title already gives the category.
        if (!shops || category === null) h += header(label + (rows.length ? ' (' + rows.length + ')' : ''));
        if (!rows.length) h += '<tr><td colspan="'+(!shops ? 3 : 2)+'"><small>'+(q ? 'No results.' : (shops ? 'No bookmarks here.' : 'Nothing here yet.'))+'</small></td></tr>';
        for (const r of rows) {
          const name = shops ? '<a href="'+escape(r.url)+'" target="_blank" rel="noopener noreferrer">'+escape(r.name)+'</a>' : goals && r.done ? '<s>'+escape(r.name)+'</s>' : escape(r.name);
          const detail = !shops && !goals && r.kind === 'exact' ? r.brand : '';
          const checked = goals ? r.done : r.owned;
          const label = goals ? (checked ? 'Mark not accomplished: ' : 'Mark accomplished: ') : (checked ? 'Move to To Get: ' : 'Mark owned: ');
          const check = !shops ? '<td><input type="checkbox" data-check="'+escape(r.id)+'"'+(checked ? ' checked' : '')+' aria-label="'+escape(label+r.name)+'"></td>' : '';
          h += '<tr>'+check+'<td width="100%">'+name+(detail ? '<br><small>'+escape(detail)+'</small>' : '')+(r.notes ? '<br><small>'+escape(r.notes).replace(/\n/g,'<br>')+'</small>' : '')+'</td><td align="right" nowrap><button type="button" data-edit="'+escape(r.id)+'">Edit</button></td></tr>';
        }
      }
      if (!groups.length) h += '<tr><td colspan="2"><small>No results.</small></td></tr>';
    }
    $('list').innerHTML = h + '</table>';
    $('categories').innerHTML = [...new Set(all.map(r => r.category).filter(Boolean))].sort(catSort).map(n => '<option value="'+escape(n)+'"></option>').join('');
  }
  function tab(name) { $('tab-list').hidden = name !== 'list'; $('tab-settings').hidden = name !== 'settings'; document.querySelectorAll('[data-tab]').forEach(a => { const current = a.dataset.tab === name && (!a.dataset.view || a.dataset.view === view), label = a.dataset.label || (a.dataset.label = a.textContent); if (current) { const b = document.createElement('b'); b.textContent = label; a.replaceChildren(b); a.removeAttribute('href'); a.setAttribute('aria-current','page'); } else { a.textContent = label; a.href = a.dataset.view === 'owned' ? '#owned' : '#' + a.dataset.tab; a.removeAttribute('aria-current'); } }); }
  function closeEditor() { $('editor').hidden = true; document.querySelector('header').hidden = false; tab('list'); if (reloadPending) setTimeout(reloadIfIdle, 1000); }
  function openEditor(r) {
    if (corrupt) { alert('Saved data could not be read. Export it before making changes.'); return; }
    editing = r ? r.id : null; editVersion = r ? JSON.stringify(r) : null;
    $('form').reset(); $('name').value = r ? r.name : ''; $('kind').value = r ? r.kind || 'exact' : 'exact'; $('brand').value = r ? r.brand || '' : '';
    $('category').value = r ? r.category || '' : category || ''; $('status').value = r ? (r.owned ? 'owned' : 'wanted') : view; $('url').value = r ? r.url || '' : ''; $('notes').value = r ? r.notes || '' : '';
    $('formTitle').textContent = r ? 'Edit' : (goals ? 'New Goal' : shops ? 'New Bookmark' : 'New Belonging'); $('save').textContent = r ? 'Save' : 'Add'; $('deleteRow').hidden = !r;
    $('statusRow').hidden = shops || goals; $('kindRow').hidden = shops || goals; $('categoryRow').hidden = !shops; $('urlRow').hidden = !shops; $('problem').hidden = true; updateFields();
    document.querySelector('header').hidden = true; $('tab-list').hidden = true; $('tab-settings').hidden = true; $('editor').hidden = false; $('name').focus();
  }
  function updateFields() { $('brandRow').hidden = shops || goals || $('kind').value !== 'exact'; $('brand').required = false; $('category').required = shops; $('url').required = shops; }
  function warn(t) { $('problem').textContent = t; $('problem').hidden = false; }
  function currentUnchanged() { const current = data.items.find(x => x.id === editing); return !editing || (current && equalRecord(current,JSON.parse(editVersion))); }
  $('kind').addEventListener('change', updateFields); $('add').onclick = () => openEditor(null); $('cancel').onclick = closeEditor; $('search').oninput = render;
  $('list').onclick = e => {
    const c = e.target.closest('[data-category]'); if (c) { e.preventDefault(); category = c.dataset.category; $('search').value = ''; render(); return; }
    const b = e.target.closest('[data-edit]'); if (b) { const r = alive().find(x => x.id === b.dataset.edit); if (r) openEditor(r); }
  };
  $('list').addEventListener('change', e => { const el = e.target.closest('[data-check]'); if (shops || !el || corrupt) return; const item = alive().find(x => x.id === el.dataset.check); if (!item) {render(); return;} const t = nextStamp(), state = goals ? {done:el.checked} : {owned:el.checked}; if (saveLocal({...data,items:data.items.map(x => x.id === item.id ? {...x,...state,modifiedAt:t} : x)})) {render(); scheduleSync();} else render(); });
  $('listBack').onclick = () => { category=null; $('search').value=''; render(); };
  document.querySelectorAll('[data-tab]').forEach(a => a.onclick = e => { e.preventDefault(); if (a.dataset.view) {view=a.dataset.view; $('search').value=''; render();} tab(a.dataset.tab); });
  $('form').onsubmit = e => {
    e.preventDefault(); if (corrupt) return;
    const name = $('name').value.trim(), notes = $('notes').value.trim(); if (!name) return warn('Enter a name.');
    if (!currentUnchanged()) return warn('This item changed on another device. Cancel and open it again.');
    let r = {id: editing || uid(),name,notes,modifiedAt:nextStamp(),deletedAt:0};
    if (goals) { const existing = editing && data.items.find(x => x.id === editing); r.done = !!(existing && existing.done); }
    else if (shops) { let url = $('url').value.trim(); if (url && !/^[a-z][a-z0-9+.-]*:\/\//i.test(url)) url = 'https://' + url; if (!validURL(url)) return warn('Enter a valid website address.'); const category = $('category').value.trim(); if (!category) return warn('Enter a category.'); Object.assign(r,{category,url}); }
    else { const kind = $('kind').value, brand = kind === 'exact' ? $('brand').value.trim() : ''; Object.assign(r,{kind,brand,owned:$('status').value === 'owned'}); }
    const next = { ...data,items: editing ? data.items.map(x => x.id === editing ? r : x) : [...data.items,r] }; if (!saveLocal(next)) return; closeEditor(); render(); scheduleSync();
  };
  $('delete').onclick = () => { if (!editing || !currentUnchanged()) return warn('This item changed on another device. Cancel and open it again.'); if (!confirm('Delete this '+(goals?'goal':shops?'bookmark':'belonging')+'?')) return; const t = nextStamp(); if (!saveLocal({...data,items:data.items.map(x => x.id === editing ? {...x,modifiedAt:t,deletedAt:t} : x)})) return; closeEditor(); render(); scheduleSync(); };
  $('export').onclick = e => { e.preventDefault(); const raw = corrupt ? localStorage.getItem(key) : JSON.stringify(payload(),null,2); const name = CATALOG.id + '-data.json'; if (window.ROUTINE_APP) { try { window.webkit.messageHandlers.routine.postMessage({type:'export',name,text:raw}); return; } catch (_) {} } const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([raw || ''],{type:'application/json'})); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href),1000); };
  $('version').textContent = CATALOG.name;
  // GitHub sync uses Desk's existing worker and data branch. Each file has an independent SHA.
  const b64 = t => { const bytes = new TextEncoder().encode(t); let s = ''; for (let i=0;i<bytes.length;i+=32768) s += String.fromCharCode(...bytes.subarray(i,i+32768)); return btoa(s); };
  const unb64 = t => new TextDecoder().decode(Uint8Array.from(atob(String(t).replace(/\s/g,'')),c=>c.charCodeAt(0)));
  const on = () => !!(api && repo);
  async function gh(method,p,body) { try { const r = await fetch(api+p,{method,cache:'no-store',headers:{Accept:'application/vnd.github+json',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined}); let b=null; try { b=await r.json(); } catch (_) {} return {status:r.status,body:b}; } catch (_) { return {status:0}; } }
  function message(state,text) { syncState=state; if (window.parent !== window) window.parent.postMessage({consigliere:'sync',state,text},'*'); }
  function setKeys() { api=Keys.api(); repo=Keys.repo(); path='/repos/'+repo+'/contents/'+file; lastTag=''; if (!on()) message('off','Off: no worker or repository.'); else scheduleSync(0); }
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
    try { let done=false; for(let n=0;n<5 && !done;n++) {
      const got=await gh('GET',path+'?ref='+branch); if(api!==startApi || repo!==startRepo) { again=true; break; } let sha;
      if(got.status===200 && got.body) { sha=got.body.sha; let remote; try {remote=JSON.parse(unb64(got.body.content || ''));} catch (_) {throw Error('GitHub data could not be read.');} if(!sha || !validData(remote)) throw Error('GitHub data could not be read.');
        const merged=merge(remote); if(serialize(merged)!==serialize(data)) { if(!saveLocal(merged)) throw Error('Could not save on this device.'); render(); }
        if(serialize(remote)===serialize(data)) {done=true; break;}
      } else if(got.status===404 && got.body?.message !== 'Not allowed') await ensureBranch(); else throw Error('Could not reach GitHub. Check Desk > Apps > Sync.');
      const sent=serialize(payload()); const put=await gh('PUT',path,{message:'Update '+file,branch,content:b64(sent+'\n'),...(sha?{sha}:{})});
      if(api!==startApi || repo!==startRepo) {again=true; break;} if(put.status===200 || put.status===201) { done=true; if(sent!==serialize(payload())) again=true; }
      else if(put.status===409 || put.status===422) await new Promise(ok=>setTimeout(ok,300+Math.random()*700)); else throw Error('Could not save to GitHub. Check Desk > Apps > Sync.');
    } if(done) message('ok','Synced.'); else if(!again) throw Error('Could not sync. Trying again.'); }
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
  if(corrupt) { message('bad','Saved data could not be read.'); $('list').textContent='Saved data could not be read. Export it in Settings.'; $('add').disabled=true; } else render();
  tab('list');
})();
