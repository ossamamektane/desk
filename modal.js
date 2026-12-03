// Plain HTML modal: a scrolling frame keeps the action row visible without CSS.
// Unsupported browsers retain each app's existing full-page editor.
(function () {
  'use strict';
  var dialog=document.createElement('dialog');
  if (typeof dialog.showModal !== 'function') { window.DeskModal={supported:false,get:function(){return null;},listen:function(t,f){document.addEventListener(t,f);},open:function(){return false;},close:function(){},isOpen:function(){return false;}}; return; }
  dialog.setAttribute('aria-label','Editor');
  var bar=document.createElement('div'), frame=document.createElement('iframe');
  frame.setAttribute('title','Editor fields'); frame.setAttribute('frameborder','0');
  dialog.appendChild(bar); dialog.appendChild(frame); document.body.appendChild(dialog);
  var inner=frame.contentDocument; inner.open(); inner.write('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body bgcolor="#f2f2f7" marginwidth="0" marginheight="0" leftmargin="0" topmargin="0"><main></main></body></html>'); inner.close();
  var area=inner.querySelector('main'), active=null, marker=null, observer=null, source=null, last='', widths=new WeakMap();
  function size(){
    var tall=active&&active.hasAttribute('data-modal-tall'), w=Math.max(120,Math.min(tall?900:650,window.innerWidth-70));frame.width=String(w);var row=bar.firstElementChild;if(row)row.setAttribute('width',String(w));
    if(active) {
      // Native size/cols attributes let fields fit without adding CSS.
      var max=Math.max(8,Math.floor((w-40)/8)), fields=active.querySelectorAll('input:not([type]),input[type=text],input[type=search],input[type=url],textarea');
      for(var i=0;i<fields.length;i++){var el=fields[i], attr=el.tagName==='TEXTAREA'?'cols':'size'; if(!widths.has(el))widths.set(el,{attr:attr,original:el.getAttribute(attr),value:Number(el.getAttribute(attr)) || (attr==='cols'?20:20)}); var base=widths.get(el), value=String(Math.min(base.value,max));if(el.getAttribute(attr)!==value)el.setAttribute(attr,value);}
      // A writing surface (data-modal-tall) takes the full height and sizes its own text area to fit.
      frame.height=String(Math.max(120,tall?window.innerHeight-145:Math.min(650,window.innerHeight-145,active.scrollHeight+4)));
    }
  }
  function sync(){
    if(!active)return;
    var found=active.querySelector('[data-desk-heading]'); if(!found)return;
    if(found!==source){source=found;source.hidden=true;}
    var copy=source.cloneNode(true);copy.hidden=false;copy.removeAttribute('data-desk-pinned');copy.setAttribute('width',frame.width); // the action row spans exactly the fields below it
    var controls=copy.querySelectorAll('button,a');for(var i=0;i<controls.length;i++)controls[i].setAttribute('data-modal-action',i);
    size();
    var html=copy.outerHTML;if(html!==last){var focus=document.activeElement && document.activeElement.getAttribute('data-modal-action');last=html;bar.innerHTML=html;if(focus!=null){var c=bar.querySelector('[data-modal-action="'+focus+'"]');if(c&&!c.disabled&&!c.hidden)c.focus();}}
  }
  bar.addEventListener('click',function(e){var b=e.target.closest('[data-modal-action]');if(!b||!source)return;e.preventDefault();var original=source.querySelectorAll('button,a')[Number(b.getAttribute('data-modal-action'))];if(original&&!original.disabled&&!original.hidden)original.click();});
  function close(){if(!active)return;if(observer)observer.disconnect();observer=null;if(source)source.hidden=false;source=null;last='';bar.textContent='';var section=active;active=null;section.hidden=true;section.querySelectorAll('input,textarea').forEach(function(el){var w=widths.get(el);if(w){if(w.original==null)el.removeAttribute(w.attr);else el.setAttribute(w.attr,w.original);}});var note=section.querySelector('#noteFrame');if(note)note.onload=null;if(marker && marker.parentNode)marker.parentNode.replaceChild(section,marker);marker=null;if(dialog.open)dialog.close();}
  function open(section){if(active===section)return true;close();active=section;marker=document.createComment('Editor returns here');section.parentNode.replaceChild(marker,section);area.appendChild(section);size();sync();observer=new MutationObserver(sync);observer.observe(section,{subtree:true,childList:true,attributes:true,characterData:true});dialog.showModal();size();var note=section.querySelector('#noteFrame');if(note&&note.hasAttribute('srcdoc'))note.srcdoc=note.getAttribute('srcdoc');return true;}
  function cancel(){if(!source)return;var b=source.querySelector('#cancel,#categoryCancel,#addCancel,#noteBack,[data-e="cancel"],button[value="cancel"]');if(b)b.click();}
  dialog.addEventListener('cancel',function(e){e.preventDefault();cancel();});
  // Escape and Android Back can arrive in either document.
  [document,inner].forEach(function(d){d.addEventListener('keydown',function(e){if(active && e.key==='Escape' && !e.defaultPrevented){e.preventDefault();cancel();}});});
  addEventListener('resize',size);
  window.DeskModal={supported:true,get:function(id){return inner.getElementById(id);},document:inner,listen:function(t,f){document.addEventListener(t,f);inner.addEventListener(t,f);},open:open,close:close,isOpen:function(){return !!active;}};
})();
