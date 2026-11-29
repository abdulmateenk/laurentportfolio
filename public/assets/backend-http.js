/* Manage screen backend for laurentservices.com/manage: password sign-in and the site's own API. */
window.LAdminBackend = (function(){
  var data = null;
  var EMPTY = { brand: {}, seo: {}, hero: { stats: [], rotate: [], industries: [] }, erp: { points: [], projects: [], slides: [] }, services: [], servicesCta: {}, pricing: { cats: [] }, faq: [], terms: {} };
  async function api(path, opts){
    opts = opts || {};
    opts.credentials = 'same-origin';
    opts.headers = Object.assign({ 'X-Requested-With': 'laurent' }, opts.headers || {});
    var r = await fetch(path, opts), j = null;
    try { j = await r.json(); } catch (e) {}
    if (!r.ok) {
      var err = new Error((j && j.error) || ('Request failed (' + r.status + ')'));
      err.code = (j && j.code) || (r.status === 401 ? 'unauthorized' : r.status === 429 ? 'rate_limited' : 'error');
      if (err.code === 'wrong_password') err.code = 'unauthorized';
      throw err;
    }
    return j;
  }
  /* Large photos are scaled to 2000 px wide WebP before upload, so they load fast and fit Vercel's upload limit. */
  function shrink(file){
    return new Promise(function(resolve){
      if (file.type === 'image/gif') return resolve(file);
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function(){
        var s = Math.min(1, 2000 / img.naturalWidth), c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * s); c.height = Math.round(img.naturalHeight * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        c.toBlob(function(b){ resolve(b && (b.size < file.size || file.size > 4e6) ? b : file); }, 'image/webp', 0.86);
      };
      img.onerror = function(){ URL.revokeObjectURL(url); resolve(file); };
      img.src = url;
    });
  }
  var json = function(d){ return { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(d) }; };
  return {
    mode: 'page',
    data: function(){ return data || EMPTY; },
    init: async function(){
      try { var s = await api('/api/session'); if (s.ok) { data = s.data; return { editor: true, canUpload: true, data: s.data }; } } catch (e) {}
      return { needLogin: true };
    },
    login: async function(pw){
      try { var r = await api('/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) }); data = r.data; return r; }
      catch (e) { throw new Error(e.message); }
    },
    logout: function(){ return api('/api/logout', { method: 'POST' }).catch(function(){}); },
    publish: async function(d){ var r = await api('/api/content', json(d)); data = r.data; return r; },
    upload: async function(file){
      var b = await shrink(file);
      var r = await api('/api/upload', { method: 'POST', headers: { 'Content-Type': b.type || file.type }, body: b });
      return r.url;
    },
    preview: function(d){
      var w = window.open('', '_blank');
      if (!w) { alert('Allow pop-ups for this site to see the preview.'); return; }
      w.document.write('<p style="font:16px system-ui;padding:24px">Building preview…</p>');
      fetch('/api/preview', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'laurent' }, body: JSON.stringify(d) })
        .then(function(r){ return r.text().then(function(t){ if (!r.ok) throw new Error(t); return t; }); })
        .then(function(html){ w.document.open(); w.document.write(html); w.document.close(); })
        .catch(function(e){ w.document.body.innerHTML = '<p style="font:16px system-ui;padding:24px">Preview failed. ' + String(e.message).replace(/</g, '&lt;') + '</p>'; });
    },
    security: function(){
      setTimeout(function(){
        var el = document.getElementById('siteStatus'); if (!el) return;
        api('/api/status').then(function(s){
          var when = s.lastPublished ? new Date(s.lastPublished).toLocaleString() : 'not yet';
          var ok = s.storage === 'Vercel Blob' || s.storage === 'local .data folder';
          el.innerHTML = '<div class="ad-grid">' +
            '<div><b>Storage</b><br><span style="color:' + (ok ? '#1F7A4C' : '#B4321F') + '">' + s.storage + '</span></div>' +
            '<div><b>Last publish</b><br>' + when + '</div>' +
            '<div><b>Saved versions</b><br>' + (s.versions == null ? 'n/a' : s.versions) + (s.access ? ' · ' + s.access : '') + '</div>' +
            '<div><b>Deployment</b><br>' + (s.deployedAt || 'local') + '</div></div>' +
            (s.storage === 'not connected' ? '<p class="ad-msg err" style="margin-top:12px">Vercel hasn\'t given this deployment access to Blob. In Vercel, open Deployments, click the three dots on the latest one and choose Redeploy.</p>' : '') +
            (s.error ? '<p class="ad-msg err" style="margin-top:12px">' + s.error.replace(/</g, '&lt;') + '</p>' : '');
        }).catch(function(e){ el.textContent = 'Could not read the status: ' + e.message; });
      }, 0);
      return '<div class="ad-card"><h4>Site status</h4><div id="siteStatus">Checking…</div></div>' +
        '<h3>Password & security</h3><p class="hint">Only people with the password can open this page. Sessions end after 12 hours, and 5 wrong passwords lock sign-in for 15 minutes.</p>' +
        '<form class="ad-card" id="pwForm"><h4>Change password</h4><div class="ad-grid">' +
        '<div class="ad-f full"><label for="pw-cur">Current password</label><input id="pw-cur" type="password" autocomplete="current-password" required></div>' +
        '<div class="ad-f"><label for="pw-new">New password</label><input id="pw-new" type="password" autocomplete="new-password" minlength="10" required><small>At least 10 characters. A short sentence works well.</small></div>' +
        '<div class="ad-f"><label for="pw-new2">New password again</label><input id="pw-new2" type="password" autocomplete="new-password" required></div>' +
        '</div><p style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:14px 0 0"><button class="ad-btn pri" type="submit">Change password</button><span class="ad-msg" id="pwMsg" role="status"></span></p>' +
        '<p class="hint" style="margin:12px 0 0">Changing it signs out every other browser.</p></form>' +
        '<div class="ad-card"><h4>Sign out</h4><p class="hint" style="margin:0 0 12px">Sign out when you\'re on a shared computer.</p><button type="button" class="ad-btn lt" data-act="logout">Sign out</button></div>';
    },
    /* ---- Requests inbox: quote requests sent from the website form ---- */
    requests: function(){
      setTimeout(function(){ window.LReq && window.LReq.load(); }, 0);
      return '<h3>Requests</h3><p class="hint">Quote requests customers send from the website. New ones are also emailed to you. Tap a number to call or WhatsApp them.</p>' +
        '<div class="rq-bar"><div class="rq-tabs" role="tablist">' + ['all', 'new', 'contacted', 'won', 'closed'].map(function(s){ return '<button type="button" data-rqf="' + s + '"' + (s === (window.LReq ? window.LReq.filter : 'all') ? ' aria-pressed="true"' : '') + '>' + s.charAt(0).toUpperCase() + s.slice(1) + ' <span data-rqc="' + s + '"></span></button>'; }).join('') + '</div>' +
        '<button type="button" class="ad-btn lt" data-rqreload>Refresh</button></div><div id="rqList"><p class="hint">Loading requests…</p></div>';
    },
    listRequests: function(){ return api('/api/requests'); },
    updateRequest: function(id, patch){ return api('/api/requests?id=' + encodeURIComponent(id), { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(patch) }); },
    deleteRequest: function(id){ return api('/api/requests?id=' + encodeURIComponent(id), { method: 'DELETE' }); },
    changePassword: function(cur, next){ return api('/api/password', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ current: cur, next: next }) }); }
  };
})();
document.addEventListener('submit', async function(e){
  if (e.target.id !== 'pwForm') return;
  e.preventDefault();
  var m = document.getElementById('pwMsg'), n1 = document.getElementById('pw-new').value, n2 = document.getElementById('pw-new2').value;
  m.className = 'ad-msg err';
  if (n1.length < 10) { m.textContent = 'Use at least 10 characters.'; return; }
  if (n1 !== n2) { m.textContent = 'The new passwords don\'t match.'; return; }
  try { await window.LAdminBackend.changePassword(document.getElementById('pw-cur').value, n1); m.className = 'ad-msg ok'; m.textContent = 'Password changed.'; e.target.reset(); }
  catch (err) { m.textContent = err.message; }
});

/* Requests inbox UI */
window.LReq = (function(){
  var B = function(){ return window.LAdminBackend; }, items = [], filter = 'all';
  var esc = function(t){ return String(t == null ? '' : t).replace(/[&<>"]/g, function(c){ return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var digits = function(p){ var d = String(p || '').replace(/\D/g, ''); if (d.indexOf('0') === 0) d = '92' + d.slice(1); return d; };
  function ago(iso){
    var s = (Date.now() - new Date(iso)) / 1000;
    if (s < 60) return 'just now'; if (s < 3600) return Math.floor(s / 60) + ' min ago'; if (s < 86400) return Math.floor(s / 3600) + ' h ago';
    if (s < 7 * 86400) return Math.floor(s / 86400) + ' d ago'; return new Date(iso).toLocaleDateString();
  }
  function counts(){
    var c = { all: items.length, new: 0, contacted: 0, won: 0, closed: 0 };
    items.forEach(function(r){ c[r.status] = (c[r.status] || 0) + 1; });
    document.querySelectorAll('[data-rqc]').forEach(function(el){ var n = c[el.dataset.rqc] || 0; el.textContent = n ? n : ''; });
    var nav = document.querySelector('.ad-nav button[data-sec="requests"]');
    if (nav) nav.innerHTML = 'Requests' + (c.new ? ' <b class="rq-badge">' + c.new + '</b>' : '');
  }
  function row(r){
    var wa = digits(r.phone), lines = [];
    if (r.type) lines.push(['Business type', r.type]);
    if (r.modules && r.modules.length) lines.push(['Modules', r.modules.join(', ')]);
    if (r.branches) lines.push(['Branches', r.branches]); if (r.users) lines.push(['Users', r.users]);
    if (r.budget) lines.push(['Budget', r.budget]); if (r.timeline) lines.push(['Timeline', r.timeline]);
    if (r.city) lines.push(['City', r.city]);
    return '<article class="rq st-' + esc(r.status) + '" data-id="' + esc(r.id) + '">' +
      '<header><div><h4>' + esc(r.name) + (r.business ? ' <span>· ' + esc(r.business) + '</span>' : '') + '</h4>' +
      '<p class="rq-meta"><span class="rq-svc">' + esc(r.service) + (r.plan ? ' · ' + esc(r.plan) : '') + '</span> · ' + esc(ago(r.at)) + ' · <span class="rq-ref">' + esc(r.ref) + '</span></p></div>' +
      '<select data-rqstatus aria-label="Status">' + ['new', 'contacted', 'won', 'closed'].map(function(s){ return '<option value="' + s + '"' + (s === r.status ? ' selected' : '') + '>' + s.charAt(0).toUpperCase() + s.slice(1) + '</option>'; }).join('') + '</select></header>' +
      '<div class="rq-acts"><a class="ad-btn lt" href="tel:' + esc(r.phone.replace(/[^\d+]/g, '')) + '">Call ' + esc(r.phone) + '</a>' +
      (wa ? '<a class="ad-btn wa" target="_blank" rel="noopener" href="https://wa.me/' + wa + '?text=' + encodeURIComponent('Hi ' + r.name + ', thanks for your request (' + r.ref + ') on our website. ') + '">WhatsApp</a>' : '') +
      (r.email ? '<a class="ad-btn lt" href="mailto:' + esc(r.email) + '?subject=' + encodeURIComponent('Your quote request ' + r.ref) + '">Email</a>' : '') + '</div>' +
      (lines.length ? '<dl>' + lines.map(function(l){ return '<dt>' + esc(l[0]) + '</dt><dd>' + esc(l[1]) + '</dd>'; }).join('') + '</dl>' : '') +
      (r.about ? '<p class="rq-about">' + esc(r.about) + '</p>' : '') +
      '<div class="rq-foot"><label>Your note<textarea data-rqnote rows="2" placeholder="e.g. Called on Monday, sending proposal">' + esc(r.note) + '</textarea></label>' +
      '<button type="button" class="rq-del" data-rqdel>Delete</button></div></article>';
  }
  function render(){
    var el = document.getElementById('rqList'); if (!el) return;
    counts();
    var list = items.filter(function(r){ return filter === 'all' || r.status === filter; });
    el.innerHTML = list.length ? list.map(row).join('') : '<div class="ad-card"><p class="hint" style="margin:0">' + (items.length ? 'Nothing here.' : 'No requests yet. When a customer sends the quote form on your website, it shows up here.') + '</p></div>';
  }
  function load(){
    var el = document.getElementById('rqList');
    return B().listRequests().then(function(j){ items = j.requests || []; render(); })
      .catch(function(e){ if (el) el.innerHTML = '<p class="ad-msg err">Could not load requests: ' + esc(e.message) + '</p>'; });
  }
  function find(el){ var a = el.closest('.rq'); return a && items.find(function(r){ return r.id === a.dataset.id; }); }
  document.addEventListener('click', function(e){
    var t = e.target.closest('[data-rqf],[data-rqreload],[data-rqdel]'); if (!t) return;
    if (t.dataset.rqf) { filter = t.dataset.rqf; document.querySelectorAll('[data-rqf]').forEach(function(b){ b.setAttribute('aria-pressed', String(b === t)); }); render(); return; }
    if (t.hasAttribute('data-rqreload')) { load(); return; }
    var r = find(t); if (!r) return;
    if (!confirm('Delete the request from ' + r.name + '? This can\'t be undone.')) return;
    B().deleteRequest(r.id).then(function(){ items = items.filter(function(x){ return x !== r; }); render(); }).catch(function(err){ alert(err.message); });
  });
  document.addEventListener('change', function(e){
    if (!e.target.hasAttribute('data-rqstatus')) return;
    var r = find(e.target); if (!r) return; var prev = r.status; r.status = e.target.value;
    B().updateRequest(r.id, { status: r.status }).then(render).catch(function(err){ r.status = prev; render(); alert(err.message); });
  });
  document.addEventListener('focusout', function(e){
    if (!e.target.hasAttribute || !e.target.hasAttribute('data-rqnote')) return;
    var r = find(e.target); if (!r || r.note === e.target.value) return; r.note = e.target.value;
    B().updateRequest(r.id, { note: r.note }).catch(function(err){ alert('Note not saved: ' + err.message); });
  });
  /* keep the New count fresh while the Manage page is open */
  setInterval(function(){ if (document.getElementById('rqList') && !document.hidden && !document.activeElement.matches('textarea,select')) load(); }, 60000);
  return { load: load, get filter(){ return filter; } };
})();
