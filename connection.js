// Says plainly when there's no internet, instead of a blank screen or a failure that looks like a bug.
// Shared by Desk and every app. Inside Desk, the shell shows the notice once for all apps.
(function () {
  'use strict';
  if (window.DeskNet) return;
  var TITLE = 'No Internet Connection';
  var NOTE = "Your changes are saved on this device and will sync when you're back online.";
  var framed = false; try { framed = window.parent !== window && !!window.parent.DeskNet; } catch (e) {}
  var row = null;
  function online() { return navigator.onLine !== false; }
  function render() {
    if (framed || !document.body) return;
    if (!row) {
      row = document.createElement('div'); row.setAttribute('role', 'status'); row.id = 'deskOffline';
      row.innerHTML = '<table width="100%" bgcolor="#ffffff" cellpadding="8" cellspacing="0" frame="below" bordercolor="#000000"><tr><td align="center"><small><b></b><br></small></td></tr></table>';
      var b = row.querySelector('b'); b.textContent = TITLE; b.parentNode.appendChild(document.createTextNode(NOTE));
      var slot = document.getElementById('deskNetStatus');
      if (slot) slot.appendChild(row); else document.body.insertBefore(row, document.body.firstChild);
    }
    var hide = online(); if (row.hidden !== hide) { row.hidden = hide; window.dispatchEvent(new Event('desknet')); }
  }
  // Links to other sites and controls marked data-needs-internet explain why nothing happens.
  function guard(e) {
    if (online()) return;
    var t = e.target.closest && e.target.closest('a[href], [data-needs-internet]'); if (!t) return;
    if (!t.hasAttribute('data-needs-internet')) {
      var u; try { u = new URL(t.href, location.href); } catch (x) { return; }
      if (!/^https?:$/.test(u.protocol) || u.origin === location.origin) return;
    }
    e.preventDefault(); e.stopImmediatePropagation();
    DeskLook.alert(TITLE + '\n\nConnect to the internet, then try again.');
  }
  document.addEventListener('click', guard, true);
  if (window.DeskModal && window.DeskModal.document) window.DeskModal.document.addEventListener('click', guard, true);
  addEventListener('online', render); addEventListener('offline', render);
  window.DeskNet = {online: online, title: TITLE, note: NOTE};
  if (document.body) render(); else document.addEventListener('DOMContentLoaded', render);
})();
