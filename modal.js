// Plain HTML modal: a scrolling frame keeps the action row visible without CSS.
// Unsupported browsers retain each app's existing full-page editor.
(function () {
  'use strict';
  var dialog=document.createElement('dialog');
  if (typeof dialog.showModal !== 'function') { window.DeskModal={supported:false,get:function(){return null;},listen:function(t,f){document.addEventListener(t,f);},open:function(){return false;},close:function(){},isOpen:function(){return false;}}; return; }
  dialog.setAttribute('aria-label','Editor');
  // Opening focuses the popup itself, never its first button (Cancel: its parts are inert while it opens): the app then focuses a new item's first
  // field, or nothing when editing (AGENTS.md).
  dialog.tabIndex=-1;dialog.style.outline='none';
  // The one style in Desk, at the owner's request: no built-in padding, so the white top and bottom bars and the
  // white content reach the popup's edge.
  dialog.style.padding='0';
  var bar=document.createElement('div'), frame=document.createElement('iframe'), foot=document.createElement('div');
  frame.setAttribute('aria-label','Editor fields'); /* a name for screen readers, without a title's tooltip on the popup */ frame.setAttribute('frameborder','0'); frame.setAttribute('align','left'); // floated, so no text-line gap opens under it
  // Top row · fields · Delete row, stacked in one table so nothing (no stray line gap) shows between them.
  var stack=document.createElement('table');stack.setAttribute('cellpadding','0');stack.setAttribute('cellspacing','0');
  [bar,frame,foot].forEach(function(el){var tr=stack.insertRow(),td=tr.insertCell();td.appendChild(el);});
  foot.parentNode.parentNode.hidden=true; dialog.appendChild(stack); document.body.appendChild(dialog);
  var inner=frame.contentDocument; inner.open(); inner.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">'+(window.DeskLook?DeskLook.style:'')+'</head><body bgcolor="#ffffff" marginwidth="0" marginheight="0" leftmargin="0" topmargin="0"><main></main><div id="deskModalHold" hidden></div></body></html>'); inner.close(); if(window.DeskLook)DeskLook.wire(inner,dialog); // Desk's menus (look.js), drawn in the popup so they can reach past the frame
  var area=inner.querySelector('main'), hold=inner.getElementById('deskModalHold'), held=[], lastFoot='', active=null, marker=null, observer=null, source=null, last='', widths=new WeakMap();
  // The popup's size, in one place: as wide as 92% of the window (at most 650, or 900 for a writing surface), and as
  // tall as its content, up to 88% of the window (then the content scrolls). A writing surface (data-modal-tall) takes
  // all of that height. No blank space under short content.
  var SIZE={width:0.92,height:0.88,maxWidth:650,maxWidthTall:900};
  // Room asked for by a menu or calendar opened in the popup (look.js, DeskModal.grow): the popup grows by it (up to
  // its most) so the whole list shows, never squeezed into a short popup; back to its size when the list closes.
  var extra=0;
  // From the top of the popup's page to the end of its last line (with that line's own space under it).
  function contentHeight(){var end=edge(active,true),m=end?parseFloat(inner.defaultView.getComputedStyle(end).marginBottom)||0:0;return Math.ceil(area.getBoundingClientRect().bottom+inner.defaultView.scrollY+m);}
  // Its room: the page's [data-modal-room] when it has one and it shows (Desk's column on a wide screen, #deskBox),
  // else the window. The popup is sized to that room and centered on it, so it never spills past the app's column.
  // Its height: under the page's header ([data-modal-above], Desk's #bar) while that shows, so a popup on Desk's own
  // page (Sync) sits where an app's popup does (an app's frame starts under that header), never over Desk's name or apps.
  function room(){var r=document.querySelector('[data-modal-room]'),b=r&&r.getBoundingClientRect(),a=document.querySelector('[data-modal-above]'),ab=a&&a.getBoundingClientRect(),top=ab&&ab.height>0?Math.min(Math.max(0,Math.round(ab.bottom)),Math.round(window.innerHeight/3)):0,h=window.innerHeight-top;return b&&b.width>0?{left:b.left,width:b.width,top:top,height:h}:{left:0,width:window.innerWidth,top:top,height:h};}
  function place(){var r=room(),out=dialog.offsetWidth;if(r.top>0){dialog.style.marginTop=Math.round(r.top+Math.max(0,(r.height-dialog.offsetHeight)/2))+'px';dialog.style.marginBottom='0';}else{dialog.style.marginTop='';dialog.style.marginBottom='';}if(r.left===0&&r.width===window.innerWidth){dialog.style.marginLeft='';dialog.style.marginRight='';return;}dialog.style.marginLeft=Math.max(0,Math.round(r.left+(r.width-out)/2))+'px';dialog.style.marginRight='auto';}
  function size(){
    var tall=active&&active.hasAttribute('data-modal-tall'), w=Math.max(120,Math.round(Math.min(tall?SIZE.maxWidthTall:SIZE.maxWidth,room().width*SIZE.width)));frame.width=String(w);var row=bar.firstElementChild;if(row)row.setAttribute('width',String(w));
    if(active) {
      // Native size/cols attributes let fields fit without adding CSS.
      var max=Math.max(8,Math.floor((w-40)/8)), fields=active.querySelectorAll('input:not([type]),input[type=text],input[type=search],input[type=url],textarea');
      for(var i=0;i<fields.length;i++){var el=fields[i], attr=el.tagName==='TEXTAREA'?'cols':'size'; if(!widths.has(el))widths.set(el,{attr:attr,original:el.getAttribute(attr),value:Number(el.getAttribute(attr)) || (attr==='cols'?20:20)}); var base=widths.get(el), value=String(Math.min(base.value,max));if(el.getAttribute(attr)!==value)el.setAttribute(attr,value);}
      // A writing surface (data-modal-tall) takes the full height and sizes its own text area to fit.
      var tallest=Math.floor(room().height*SIZE.height)-bar.offsetHeight-(foot.parentNode.parentNode.hidden?0:foot.offsetHeight), content=contentHeight()+extra;
      frame.height=String(Math.max(40,tall?tallest:Math.min(tallest,content)));
    }
    if(dialog.open)place();
  }
  function sync(){
    if(!active)return;
    var found=active.querySelector('[data-desk-heading]'); if(!found)return;
    if(found!==source){source=found;source.hidden=true;}
    var copy=source.cloneNode(true);copy.hidden=false;copy.removeAttribute('data-desk-pinned');copy.setAttribute('width',frame.width);copy.setAttribute('frame','below');copy.setAttribute('bordercolor','#000000'); // a line under the fixed top, like the app header
     // the action row spans exactly the fields below it
    var controls=copy.querySelectorAll('button,a');for(var i=0;i<controls.length;i++)controls[i].setAttribute('data-modal-action',i);
    // Delete (data-desk-delete) stays fixed at the bottom, like the action row at the top. The app keeps
    // showing/hiding the original (moved into a hidden holder); the footer shows a copy while it's shown.
    var del=active.querySelectorAll('[data-desk-delete]');for(var d=0;d<del.length;d++){var m=document.createComment('Delete returns here');del[d].parentNode.replaceChild(m,del[d]);hold.appendChild(del[d]);held.push({el:del[d],marker:m});}
    held=held.filter(function(h){if(h.marker.isConnected)return true;h.el.remove();return false;}); // its part of the page was redrawn
    var fhtml='', n=0;held.forEach(function(h){if(h.el.hidden)return;var b=h.el.querySelectorAll('button');for(var k=0;k<b.length;k++){if(b[k].hidden)continue;var c=b[k].cloneNode(true);c.removeAttribute('id');c.setAttribute('data-modal-delete',n++);fhtml+=(fhtml?' ':'')+c.outerHTML;}});
    if(fhtml)fhtml='<table width="'+frame.width+'" cellpadding="8" cellspacing="0" frame="above" bordercolor="#000000"><tr><td align="center">'+fhtml+'</td></tr></table>';
    if(fhtml!==lastFoot){lastFoot=fhtml;foot.innerHTML=fhtml;foot.parentNode.parentNode.hidden=!fhtml;}
    // No doubled lines: the fixed rows draw the lines at the popup's top and bottom, so the content's own first
    // top line and (with Delete below) last bottom line go, and a gap kept under a page header isn't needed.
    // An empty row in a list (a line that says nothing yet, like a summary still to come) isn't drawn: its line
    // would sit right against the next one. It comes back as soon as it has something in it.
    active.querySelectorAll('table[rules=rows] tr').forEach(function(tr){var empty=!tr.textContent.trim()&&!tr.querySelector('input,select,textarea,button,img,iframe,canvas,progress,hr');if(empty&&!tr.hidden){tr.hidden=true;tr.setAttribute('data-modal-empty','');}else if(!empty&&tr.hasAttribute('data-modal-empty')){tr.hidden=false;tr.removeAttribute('data-modal-empty');}});
    var first=edge(active,false);if(first&&first.hasAttribute('data-desk-gap')){first.setAttribute('data-modal-hid','');first.hidden=true;first=edge(active,false);}
    trim(first,{hsides:'below',above:'void',box:'below'});trim(edge(active,true),{hsides:'above',below:'void',box:'above'}); // the popup's own border is the line at the bottom
    size();
    var html=copy.outerHTML;if(html!==last){var focus=document.activeElement && document.activeElement.getAttribute('data-modal-action');last=html;bar.innerHTML=html;if(focus!=null){var c=bar.querySelector('[data-modal-action="'+focus+'"]');if(c&&!c.disabled&&!c.hidden)c.focus();}}
  }
  // The top row and Delete row show copies of the app's buttons (same data-…), so a tap on a copy stops here and only
  // the original is clicked: the app's own click handler never also runs for the copy (Delete asked twice).
  // A greyed-out Add or Save lets taps through (look.js): one on it says what it still waits for (DeskLook.needs).
  bar.addEventListener('click',function(e){var b=e.target.closest('[data-modal-action]');
    if(!b&&source){var off=bar.querySelectorAll('[data-modal-action]:disabled');for(var i=0;i<off.length;i++){var r=off[i].getBoundingClientRect();if(e.clientX>=r.left&&e.clientX<=r.right&&e.clientY>=r.top&&e.clientY<=r.bottom){var o=source.querySelectorAll('button,a')[Number(off[i].getAttribute('data-modal-action'))];if(o&&o.disabled&&o.form&&window.DeskLook&&DeskLook.needs)DeskLook.needs(o.form);return;}}}
    if(!b||!source)return;e.preventDefault();e.stopPropagation();var original=source.querySelectorAll('button,a')[Number(b.getAttribute('data-modal-action'))];if(original&&!original.disabled&&!original.hidden)original.click();});
  foot.addEventListener('click',function(e){var b=e.target.closest('[data-modal-delete]');if(!b)return;e.preventDefault();e.stopPropagation();var all=[];held.forEach(function(h){if(!h.el.hidden)all=all.concat([].filter.call(h.el.querySelectorAll('button'),function(x){return !x.hidden;}));});var o=all[Number(b.getAttribute('data-modal-delete'))];if(o&&!o.disabled&&!o.hidden)o.click();});
  function edge(el,end){
    for(;;){var k=[].filter.call(el.children,function(c){return !c.hidden&&!c.hasAttribute('data-desk-heading')&&c.tagName!=='SCRIPT';});if(!k.length)return null;var c=end?k[k.length-1]:k[0];if(/^(DIV|FORM|SECTION)$/.test(c.tagName))el=c;else return c;}
  }
  function trim(el,map){if(!el||el.tagName!=='TABLE')return;var f=(el.getAttribute('frame')||'').toLowerCase();if(!map[f])return;if(!el.hasAttribute('data-modal-frame'))el.setAttribute('data-modal-frame',f);el.setAttribute('frame',map[f]);}
  function close(switching){if(!active)return;extra=0;if(observer)observer.disconnect();observer=null;if(source)source.hidden=false;source=null;last='';bar.textContent='';foot.textContent='';foot.parentNode.parentNode.hidden=true;lastFoot='';held.forEach(function(h){if(h.marker.isConnected)h.marker.parentNode.replaceChild(h.el,h.marker);else h.el.remove();});held=[];active.querySelectorAll('[data-modal-frame]').forEach(function(el){el.setAttribute('frame',el.getAttribute('data-modal-frame'));el.removeAttribute('data-modal-frame');});active.querySelectorAll('[data-modal-hid]').forEach(function(el){el.hidden=false;el.removeAttribute('data-modal-hid');});var section=active;active=null;section.hidden=true;section.querySelectorAll('input,textarea').forEach(function(el){var w=widths.get(el);if(w){if(w.original==null)el.removeAttribute(w.attr);else el.setAttribute(w.attr,w.original);}});var note=section.querySelector('#noteFrame');if(note)note.onload=null;if(marker && marker.parentNode)marker.parentNode.replaceChild(section,marker);marker=null;if(!switching){unmark();if(dialog.open)dialog.close();around(false);}}
  function open(section){if(active===section)return true;var was=!!active;close(true);if(!was){lockY=window.scrollY;mark();}active=section;marker=document.createComment('Editor returns here');section.parentNode.replaceChild(marker,section);area.appendChild(section);inner.defaultView.scrollTo(0,0);size();sync();observer=new MutationObserver(sync);observer.observe(section,{subtree:true,childList:true,attributes:true,characterData:true});observer.observe(hold,{subtree:true,childList:true,attributes:true,characterData:true});if(!dialog.open){stack.inert=true;dialog.showModal();around(true);place();stack.inert=false;dialog.focus({preventScroll:true});}size();section.querySelectorAll('iframe[srcdoc]').forEach(function(f){f.srcdoc=f.getAttribute('srcdoc');});return true;}
  function cancel(){if(!source)return;var b=source.querySelector('#cancel,#categoryCancel,#addCancel,#noteCancel,#backBtn,[data-e="cancel"],button[value="cancel"],[data-modal-cancel]');if(b)b.click();}
  dialog.addEventListener('cancel',function(e){e.preventDefault();cancel();});
  // Escape and Android Back can arrive in either document.
  [document,inner].forEach(function(d){d.addEventListener('keydown',function(e){if(active && e.key==='Escape' && !e.defaultPrevented){e.preventDefault();cancel();}});});
  addEventListener('resize',size);
  // While a popup is open the page under it stays still (a solid feel): no scrolling behind it.
  var lockY=0;
  // But a list that scrolls by itself (a menu's list, or anything else that scrolls inside the popup) still scrolls.
  function scrolls(e){for(var n=e.target;n&&n.nodeType===1&&n!==n.ownerDocument.body&&n!==n.ownerDocument.documentElement;n=n.parentNode){var o=n.ownerDocument.defaultView.getComputedStyle(n).overflowY;if((o==='auto'||o==='scroll')&&n.scrollHeight>n.clientHeight+1)return true;}return false;}
  function still(e){if(active&&!scrolls(e))e.preventDefault();}
  document.addEventListener('touchmove',still,{passive:false});document.addEventListener('wheel',still,{passive:false});
  addEventListener('scroll',function(){if(active&&window.scrollY!==lockY)window.scrollTo(window.scrollX,lockY);});
  // A popup that fits needs no scrolling either, so a drag on it doesn't move the page.
  function fits(){return inner.documentElement.scrollHeight<=inner.documentElement.clientHeight+1;}
  inner.addEventListener('touchmove',function(e){if(active&&fits()&&!scrolls(e))e.preventDefault();},{passive:false});inner.addEventListener('wheel',function(e){if(active&&fits()&&!scrolls(e))e.preventDefault();},{passive:false});
  // Where it came from, until the popup closes: the control you clicked (Add, Edit, a title) stays black, as pressed
  // (data-from, look.js). From a More row's buttons, the More row closes (its choice is made) and the More button that
  // opened it stays black.
  var lastDown=null, marked=[];
  document.addEventListener('pointerdown',function(e){lastDown={el:e.target,at:Date.now()};},true);
  function mark(){
    var from=lastDown&&Date.now()-lastDown.at<3000?lastDown.el:document.activeElement;
    var ctl=from&&from.closest?from.closest('a,button'):null, row=ctl&&ctl.closest('tr');
    if(row&&(row.hasAttribute('data-menu')||row.hasAttribute('data-shop-menu'))){
      var item=row.previousElementSibling, open=item&&item.querySelector('[aria-expanded]'); // the More button (it may have closed already)
      if(open){ctl=open;setTimeout(function(){if(open.isConnected&&open.getAttribute('aria-expanded')==='true')open.click();},0);}
    }
    if(!ctl)return;marked.push(ctl);ctl.setAttribute('data-from','');
  }
  function unmark(){marked.forEach(function(el){el.removeAttribute('data-from');});marked=[];lastDown=null;}
  // One tint over the whole screen, wherever the popup is. A popup on a page tints all of it (the dialog's own
  // ::backdrop). A popup in a frame (every app in Desk) tells the page around the frame, which tints and blocks
  // everything outside the frame the same way (Desk's header, its apps and tabs): shade(), in this same file, so
  // every page and every frame, now and later, works alike with nothing to set up. A page that is itself a frame
  // passes it on up. Bad cases undo themselves: a frame that is hidden (the lock), removed or reloaded, or whose
  // popup is gone, lets go of the page around it.
  function around(on){try{if(window.parent!==window&&window.frameElement&&window.parent.DeskModal&&window.parent.DeskModal.shade)window.parent.DeskModal.shade(window.frameElement,on);}catch(e){}}
  addEventListener('pagehide',function(){around(false);});
  var shading=[],veil=null,stilled=[],hole='',watching=false;
  function tint(){var c='';try{c=getComputedStyle(dialog,'::backdrop').backgroundColor;}catch(e){}return c&&c!=='rgba(0, 0, 0, 0)'&&c!=='transparent'?c:'rgba(0, 0, 0, 0.1)';}
  function alive(f){if(!f.isConnected)return false;try{var m=f.contentWindow&&f.contentWindow.DeskModal;return !!(m&&m.isOpen&&m.isOpen());}catch(e){return false;}}
  function release(){if(veil){veil.remove();veil=null;}stilled.forEach(function(el){el.inert=false;});stilled=[];hole='';}
  function block(f){var n=f;while(n&&n.parentElement&&n!==document.body){[].forEach.call(n.parentElement.children,function(k){if(k!==n&&k!==veil&&!k.inert&&!/^(SCRIPT|STYLE|LINK|DIALOG)$/.test(k.tagName)){k.inert=true;stilled.push(k);}});n=n.parentElement;}}
  function watch(){
    shading=shading.filter(alive);var f=shading[shading.length-1],b=f&&f.getBoundingClientRect();
    if(!f||!(b.width>0&&b.height>0)){release();if(!f){watching=false;around(false);return;}requestAnimationFrame(watch);return;}
    // Four strips around the frame, not one sheet with a hole: a clipped sheet still catches the wheel (Chrome).
    if(!veil){veil=document.createElement('div');veil.setAttribute('aria-hidden','true');veil.style.cssText='position:fixed;left:0;top:0;width:0;height:0;z-index:2147483646;margin:0;padding:0';for(var i=0;i<4;i++){var d=document.createElement('div');d.style.cssText='position:fixed;margin:0;padding:0;background:'+tint();veil.appendChild(d);}document.body.appendChild(veil);block(f);around(true);}
    var L=Math.max(0,Math.round(b.left)),T=Math.max(0,Math.round(b.top)),R=Math.round(b.right),B=Math.round(b.bottom),h=[L,T,R,B].join(',');
    if(h!==hole){hole=h;var k=veil.children;
      k[0].style.cssText+=';left:0;top:0;right:0;height:'+T+'px;bottom:auto;width:auto'; // above (Desk's header)
      k[1].style.cssText+=';left:0;top:'+B+'px;right:0;bottom:0;height:auto;width:auto'; // below
      k[2].style.cssText+=';left:0;top:'+T+'px;width:'+L+'px;height:'+(B-T)+'px;right:auto;bottom:auto'; // left
      k[3].style.cssText+=';left:'+R+'px;top:'+T+'px;right:0;height:'+(B-T)+'px;width:auto;bottom:auto';} // right
    requestAnimationFrame(watch);
  }
  function shade(f,on){shading=shading.filter(function(x){return x!==f;});if(on)shading.push(f);if(!watching){watching=true;requestAnimationFrame(watch);}}
  window.DeskModal={supported:true,shade:shade,get:function(id){return inner.getElementById(id);},document:inner,listen:function(t,f){document.addEventListener(t,f);inner.addEventListener(t,f);},open:open,close:close,isOpen:function(){return !!active;},dialog:dialog,grow:function(px){px=Math.max(0,Math.round(px||0));if(!active||px===extra)return;extra=px;size();}};
})();
