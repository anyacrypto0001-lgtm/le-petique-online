/* Le Petique website editor. The page in the middle is the real website, drawn by site.js inside a frame, so what you edit
   is what visitors see. Everything is a change to one object (D); Undo keeps earlier copies of it. */
(function () {
'use strict';
const L = window.LPSite;
const { esc, uid, clone, isObj, TYPES } = L;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } }, del(k) { try { localStorage.removeItem(k); } catch (e) {} } };
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('on'), 3200); };

/* ---------- sign-in: the same Supabase session as the analytics page (an.auth) ---------- */
let CFG = {}, AUTH = null;
try { CFG = JSON.parse(store.get('an.cfg') || '{}') || {}; } catch (e) { CFG = {}; }
/* config.js next to this page (uploaded once by the owner) holds the project address and public key, so nobody has to type them */
/* and it wins over what this browser saved: after a move to a new Supabase project, the old address and sign-in are dropped */
if (window.LP_SITE && /^https:\/\/[a-z0-9]+\.supabase\.co$/i.test(LP_SITE.url || '') && LP_SITE.key && (CFG.url !== LP_SITE.url || CFG.key !== LP_SITE.key)) {
  if (CFG.url && CFG.url !== LP_SITE.url) store.del('an.auth');
  CFG = { url: LP_SITE.url, key: LP_SITE.key }; store.set('an.cfg', JSON.stringify(CFG));
}
const AUTHKEY = 'an.auth';
const authLoad = () => { try { const a = JSON.parse(store.get(AUTHKEY) || 'null'); return a && a.refresh ? a : null; } catch (e) { return null; } };
const authSave = a => { AUTH = a; if (a) store.set(AUTHKEY, JSON.stringify({ access: a.access, refresh: a.refresh, exp: a.exp, email: a.email || '' })); else store.del(AUTHKEY); };
const authFrom = j => ({ access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (+j.expires_in || 3600) * 1000, email: (j.user && j.user.email) || (AUTH && AUTH.email) || '' });
async function authCall(path, body) {
  const r = await fetch(CFG.url + '/auth/v1/' + path, { method: 'POST', headers: { apikey: CFG.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const t = await r.text(); let j = null; try { j = t ? JSON.parse(t) : null; } catch (e) {}
  if (!r.ok) { const m = (j && (j.error_description || j.msg || j.message)) || 'HTTP ' + r.status; throw new Error(/invalid login|invalid_grant|invalid credentials/i.test(m) ? 'login' : m); }
  return j;
}
let refreshing = null;
async function ensureToken(force) {
  if (!AUTH) throw new Error('pin');
  if (!force && AUTH.exp - Date.now() > 60000) return AUTH.access;
  if (!refreshing) refreshing = (async () => { try { authSave(authFrom(await authCall('token?grant_type=refresh_token', { refresh_token: AUTH.refresh }))); } catch (e) { authSave(null); throw new Error('pin'); } finally { refreshing = null; } })();
  await refreshing; return AUTH.access;
}
async function rpc(fn, body, retried) {
  const tok = await ensureToken();
  const r = await fetch(CFG.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  if (!r.ok) {
    if (r.status === 401 && !retried) { await ensureToken(true); return rpc(fn, body, true); }
    const t = await r.text().catch(() => '');
    throw new Error(/changed meanwhile/i.test(t) ? 'changed' : /could not find the function|PGRST202/i.test(t) ? 'sql' : r.status === 401 ? 'pin' : r.status === 403 || /not allowed/i.test(t) ? 'forbidden' : (t.slice(0, 160) || 'HTTP ' + r.status));
  }
  const t = await r.text(); return t ? JSON.parse(t) : null;
}
const niceErr = e => { const m = (e && e.message) || String(e);
  return m === 'forbidden' ? 'Only owners can do that.' : m === 'sql' ? 'Run the latest analytics.sql and site.sql in Supabase first (SQL Editor).' : m === 'pin' ? 'Please sign in again.' : m === 'login' ? 'That email or password is not right.' : /failed to fetch/i.test(m) ? 'No connection. Check the internet.' : m; };

/* ---------- state ---------- */
let D = null, LIVEROW = {}, STAMP = '', PUBLISHED = '', HASSQL = false, UNDO = [], REDO = [], lastGroup = '', lastAt = 0;
let PAGE = '', SEL = null, TAB = 'pages', DEVICE = innerWidth <= 860 ? 'phone' : 'desktop', DARKPV = false, SEASONPV, PREVIEW = false, ADDAT = null, ENQ = null, NEWS = null;
const curPage = () => D.pages.find(p => p.id === PAGE) || D.pages[0];
function findSec(sid) { for (const p of D.pages) { const i = p.blocks.findIndex(s => s.id === sid); if (i >= 0) return { page: p, sec: p.blocks[i], idx: i }; } return null; }
function findItem(iid) { for (const p of D.pages) for (const s of p.blocks) { const i = s.items.findIndex(x => x.id === iid); if (i >= 0) return { page: p, sec: s, item: s.items[i], idx: i }; } return null; }
const getP = (o, path) => path.split('.').reduce((a, k) => (a == null ? undefined : a[k]), o);
function setP(o, path, v) { const ks = path.split('.'), last = ks.pop(); ks.forEach(k => { if (!isObj(o[k]) && !Array.isArray(o[k])) o[k] = {}; o = o[k]; }); o[last] = v; }
const itemName = i => { const t = TYPES[i.t][0], words = i.t === 'heading' || i.t === 'text' || i.t === 'quote' ? L.textOf(i.html) : i.t === 'button' ? i.label : ''; return words ? `${t}: ${words}` : t; };
const secName = s => { const h = s.items.find(i => i.t === 'heading' && L.textOf(i.html)) || s.items.find(i => i.t === 'text' && L.textOf(i.html)); return h ? L.textOf(h.html) : s.items.length ? s.items.map(i => TYPES[i.t][0]).join(' + ') : 'Empty section'; };

/* ---------- changes, undo and the draft ---------- */
/* every change goes through here: it keeps a copy for Undo (typing in one place counts as one step), redraws and saves the draft */
function change(fn, o) {
  o = o || {}; const before = JSON.stringify(D); fn(); if (JSON.stringify(D) === before) return;
  if (!(o.group && o.group === lastGroup && Date.now() - lastAt < 1500)) { UNDO.push(before); if (UNDO.length > 100) UNDO.shift(); }
  lastGroup = o.group || ''; lastAt = Date.now(); REDO = [];
  if (!o.quiet) draw(); else bars();
  if (!o.keepPanels) { if (!o.quiet) panels(); } scheduleSave();
}
function travel(from, to) {
  if (!from.length) return; to.push(JSON.stringify(D)); D = L.normalise(JSON.parse(from.pop())); lastGroup = '';
  if (!D.pages.some(p => p.id === PAGE)) PAGE = D.pages[0].id;
  if (SEL && ((SEL.iid && !findItem(SEL.iid)) || (SEL.sid && !findSec(SEL.sid)))) SEL = null;
  draw(); panels(); scheduleSave();
}
let saveT = 0, saveState = 'saved', saving = null;
function scheduleSave() { saveState = 'waiting'; bars(); clearTimeout(saveT); saveT = setTimeout(saveDraft, 1400); }
async function saveDraft() {
  clearTimeout(saveT); if (saving) await saving;
  if (saveState === 'saved') return;
  const text = JSON.stringify(D); saveState = 'saving'; bars();
  saving = (async () => {
    try {
      if (HASSQL) await rpc('site_draft_save', { p_data: JSON.parse(text) });
      else if (!store.set('lp.draft', JSON.stringify({ base: PUBLISHED, data: JSON.parse(text) }))) throw new Error('This browser has no room to keep the draft.');
      saveState = JSON.stringify(D) === text ? 'saved' : 'waiting';
    } catch (e) { saveState = 'failed'; toast('Draft not saved: ' + niceErr(e)); }
  })();
  await saving; saving = null; bars(); if (saveState === 'waiting') scheduleSave();
}
const unpublished = () => JSON.stringify(D) !== PUBLISHED;
function bars() {
  if (!D) return;
  $('#undo').disabled = !UNDO.length; $('#redo').disabled = !REDO.length;
  const s = $('#state'); s.className = saveState === 'failed' ? 'bad' : '';
  s.textContent = saveState === 'failed' ? 'Draft NOT saved' : saveState !== 'saved' ? 'Saving draft…' : !unpublished() ? 'Published: this is the live site' : HASSQL ? 'Draft saved (not published yet)' : 'Draft kept in this browser (not published yet)';
}
async function publish() {
  if (!confirm('Publish now? Visitors will see these changes.')) return;
  const b = $('#publish'); b.disabled = true; b.textContent = 'Publishing…';
  try {
    await saveDraft();
    const tz = (Intl.DateTimeFormat().resolvedOptions() || {}).timeZone; if (tz) D.seasons.tz = tz; /* seasons follow your clock, wherever visitors are */
    const data = clone(D);
    if (HASSQL) {
      try { STAMP = await rpc('site_publish', { p_data: data, p_base: STAMP, p_force: false }); }
      catch (e) {
        if (e.message !== 'changed') throw e;
        if (!confirm('Someone else published the website after you opened this editor.\n\nPublish yours anyway? Their version is kept under More > Earlier published versions.')) return;
        STAMP = await rpc('site_publish', { p_data: data, p_base: STAMP, p_force: true });
      }
    } else {
      LIVEROW = (await rpc('site_get')) || {};
      await rpc('site_save', { p_data: Object.assign({}, LIVEROW, { v2: data }) });
    }
    PUBLISHED = JSON.stringify(D); saveState = 'waiting'; await saveDraft(); toast('Published. The website shows it within a few seconds.');
  } catch (e) { toast('Not published: ' + niceErr(e)); }
  finally { b.disabled = false; b.textContent = 'Publish'; bars(); }
}

/* ---------- the canvas ---------- */
const frame = $('#canvas');
const fdoc = () => frame.contentDocument, fwin = () => frame.contentWindow;
let frameReady = false;
const CANVAS_CSS = `
body.editing [data-sid]{outline:1px dashed transparent;outline-offset:-1px;cursor:pointer}
body.editing [data-sid]:hover{outline-color:rgba(60,130,246,.55)}
body.editing [data-iid]{cursor:pointer;border-radius:2px;min-height:12px}
body.editing [data-iid]:hover{outline:1px solid rgba(60,130,246,.7);outline-offset:3px}
body.editing .sel{outline:2px solid #2f7cf6!important;outline-offset:3px}
body.editing section.sel{outline-offset:-2px}
body.editing [contenteditable]{cursor:text;outline:none;min-width:2ch;display:revert}
body.editing .ed-hidden{opacity:.35}
body.editing .ed-hidden::before{content:"Hidden from visitors";display:block;font:600 11px system-ui;color:#2f7cf6}
body.editing .todo:empty::before,body.editing .ans.todo:empty::before{content:"Type the answer here (the question stays hidden until it has one)";opacity:.6;font-style:italic}
body.editing a.todo{opacity:.5;font-style:italic}
body.editing [data-f]:empty:not(.ans)::before{content:"…";opacity:.4}
body.editing nav.top,body.editing footer{cursor:pointer}
body.editing nav.top:hover,body.editing footer:hover{outline:1px dashed rgba(60,130,246,.7);outline-offset:-2px}
body.editing nav.top.sticky{position:relative}
body.editing [data-col]{min-height:44px}
.addsec{display:flex;justify-content:center;height:0;position:relative;z-index:12}
.addsec button{position:absolute;top:-13px;font:600 12px system-ui;background:#2f7cf6;color:#fff;border:0;border-radius:999px;padding:5px 14px;cursor:pointer;opacity:.35}
.addsec button:hover{opacity:1}
.addcol{font:600 12px system-ui;background:none;color:#2f7cf6;border:1px dashed #2f7cf6;border-radius:8px;padding:10px;cursor:pointer;opacity:.7}
#edbar{position:absolute;z-index:60;display:flex;gap:2px;align-items:center;background:#17140f;color:#fff;border-radius:10px;padding:4px;box-shadow:0 8px 24px rgba(0,0,0,.35);font:13px system-ui;white-space:nowrap;max-width:calc(100vw - 12px);overflow-x:auto}
#edbar button{background:none;border:0;color:#fff;border-radius:6px;min-width:30px;height:30px;padding:0 8px;cursor:pointer;font:inherit}
#edbar button:hover{background:#3a342b}
#edbar .lbl{padding:0 6px;color:#cdbfae;font-size:12px}
#edbar .grip{cursor:grab;touch-action:none;padding:0 8px;user-select:none}
#edbar .sep{width:1px;height:20px;background:#4a4338;margin:0 3px}
#dropline{position:absolute;z-index:59;height:4px;background:#2f7cf6;border-radius:2px;pointer-events:none}`;
function loadCanvas() {
  return new Promise(res => {
    frameReady = false;
    const base = location.href.replace(/[?#].*$/, '').replace(/[^/]*$/, ''), v = Date.now();
    frame.onload = () => { const w = fwin(); if (!w.LPSite) return; frameReady = true; wireCanvas(); res(); };
    frame.srcdoc = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base href="${esc(base)}"><link rel="stylesheet" href="site.css?v=${v}"><style>${CANVAS_CSS}</style></head><body class="editing"><div id="site"></div><script src="site.js?v=${v}"><\/script></body></html>`;
  });
}
function draw() {
  if (!frameReady || !D) return;
  const w = fwin(), d = fdoc(), y = w.scrollY;
  d.body.classList.toggle('editing', !PREVIEW);
  w.LPSite.setPreview(true);
  w.LPSite.mount(D, { editor: !PREVIEW, page: PAGE, season: SEASONPV, mode: DARKPV ? 'dark' : 'light', nodeco: !PREVIEW && SEASONPV === undefined });
  if (!PREVIEW) decorateCanvas();
  w.scrollTo({ top: y, behavior: 'instant' });
  pageSelect(); bars();
}
function decorateCanvas() {
  const d = fdoc(), main = d.querySelector('#site main > .page'); if (!main) return;
  const adder = at => { const e = d.createElement('div'); e.className = 'addsec'; e.innerHTML = `<button type="button" data-addsec="${at}">+ Add a section</button>`; return e; };
  const secs = [...main.querySelectorAll(':scope > section[data-sid]')];
  secs.forEach((s, n) => main.insertBefore(adder(n), s)); const end = adder(secs.length); end.style.height = '34px'; end.firstChild.style.top = '4px'; end.firstChild.style.opacity = '1'; main.appendChild(end);
  main.querySelectorAll('[data-col]').forEach(col => { if (!col.querySelector(':scope > [data-iid]')) { const b = d.createElement('button'); b.type = 'button'; b.className = 'addcol'; b.dataset.addcol = col.dataset.col; b.textContent = '+ Add something here'; col.appendChild(b); } });
  markSelection();
}
const selEl = () => { const d = fdoc(); if (!SEL) return null; return SEL.iid ? d.querySelector(`[data-iid="${SEL.iid}"]`) : SEL.sid ? d.querySelector(`[data-sid="${SEL.sid}"]`) : null; };
function markSelection() {
  const d = fdoc(); if (!d) return;
  d.querySelectorAll('.sel').forEach(e => e.classList.remove('sel'));
  d.querySelectorAll('[contenteditable]').forEach(e => e.removeAttribute('contenteditable'));
  const old = d.getElementById('edbar'); if (old) old.remove();
  const el = selEl(); if (!el || PREVIEW) return;
  el.classList.add('sel');
  if (SEL.iid) el.querySelectorAll('[data-f]').forEach(f => { f.setAttribute('contenteditable', f.hasAttribute('data-rich') ? 'true' : 'plaintext-only'); f.spellcheck = true; });
  const bar = d.createElement('div'); bar.id = 'edbar';
  const it = SEL.iid && findItem(SEL.iid), rich = it && el.querySelector('[data-rich]'), pic = it && (it.item.t === 'image');
  const hidden = it ? it.item.hide === 'all' : findSec(SEL.sid) && findSec(SEL.sid).sec.hide === 'all';
  bar.innerHTML = `<span class="grip" title="Drag to move">⠿</span><span class="lbl">${esc(it ? TYPES[it.item.t][0] : 'Section')}</span>` +
    (rich ? '<span class="sep"></span><button data-fmt="bold" title="Bold"><b>B</b></button><button data-fmt="italic" title="Italic"><i>I</i></button><button data-fmt="underline" title="Underline"><u>U</u></button><button data-fmt="link" title="Add a link">🔗</button><button data-fmt="unlink" title="Remove the link">⛓️‍💥</button>' : '') +
    (pic ? '<span class="sep"></span><button data-act="picture">Change picture</button>' : '') +
    '<span class="sep"></span><button data-act="up" title="Move up">↑</button><button data-act="down" title="Move down">↓</button><button data-act="dup" title="Make a copy">⧉</button>' +
    `<button data-act="hide" title="${hidden ? 'Show again' : 'Hide from visitors'}">${hidden ? '🙈 Show' : '👁 Hide'}</button><button data-act="del" title="Delete">🗑 Delete</button>` +
    (it ? '<span class="sep"></span><button data-act="parent" title="Select the whole section">▣ Section</button>' : '');
  d.body.appendChild(bar); placeBar();
}
function placeBar() {
  const d = fdoc(), bar = d && d.getElementById('edbar'), el = bar && selEl(); if (!el) return;
  const r = el.getBoundingClientRect(), w = fwin();
  let top = r.top + w.scrollY - bar.offsetHeight - 8; if (r.top < bar.offsetHeight + 12) top = Math.min(r.bottom + w.scrollY + 8, w.scrollY + Math.max(8, r.top + 8));
  const left = Math.max(6, Math.min(r.left + (SEL.iid ? 0 : 8), d.documentElement.clientWidth - bar.offsetWidth - 6));
  bar.style.top = Math.max(4, top) + 'px'; bar.style.left = left + 'px';
}
function select(sel, o) {
  SEL = sel; markSelection(); panels();
  if (o && o.scroll) { const el = selEl(); if (el) el.scrollIntoView({ block: 'center', behavior: 'smooth' }); setTimeout(placeBar, 450); }
  if (sel && innerWidth <= 860 && o && o.open) $('#right').classList.add('open');
}
function wireCanvas() {
  const d = fdoc(), w = fwin();
  d.addEventListener('click', e => {
    const t = e.target;
    if (!t.closest('#edbar')) { $('#left').classList.remove('open'); $('#right').classList.remove('open'); }
    const a = t.closest('a');
    if (PREVIEW) { if (a) { const h = a.getAttribute('href') || ''; const slug = h === './' ? '' : (h.match(/^\?page=([^&]+)/) || h.match(/^#(.+)/) || [])[1]; const pg = h === './' ? D.pages.find(p => !p.hidden) : D.pages.find(p => p.slug === decodeURIComponent(slug || ''));
        if (pg) { e.preventDefault(); if (D.layout === 'one') { const x = d.getElementById(pg.slug); if (x) x.scrollIntoView(); } else { PAGE = pg.id; draw(); w.scrollTo(0, 0); } } else if (!/^#/.test(h)) { e.preventDefault(); if (/^https?:/i.test(h)) window.open(h, '_blank', 'noopener'); } } return; }
    if (a || t.closest('summary')) e.preventDefault();
    if (t.closest('button') && !t.closest('#edbar') && !t.closest('.addsec') && !t.closest('.addcol')) e.preventDefault();
    const bar = t.closest('#edbar');
    if (bar) { const act = t.closest('[data-act]'); if (act) doAct(act.dataset.act); return; }
    const add = t.closest('[data-addsec]'); if (add) { ADDAT = { section: +add.dataset.addsec }; SEL = null; markSelection(); showTab('add'); return; }
    const addc = t.closest('[data-addcol]'); if (addc) { const s = addc.closest('[data-sid]'); ADDAT = { sid: s.dataset.sid, col: +addc.dataset.addcol }; showTab('add'); return; }
    const goto = t.closest('nav.top .links a, footer .fcol ul a');
    if (goto) { const h = goto.getAttribute('data-goto'); const pg = D.pages.find(p => (p.menuLabel || p.name) === goto.textContent.trim()) || (goto.textContent.trim() === 'Home' ? D.pages.find(p => !p.hidden) : null) || (h && D.pages.find(p => p.id === h)); if (pg) { PAGE = pg.id; SEL = null; draw(); panels(); w.scrollTo(0, 0); return; } }
    const it = t.closest('[data-iid]');
    if (it) {
      const again = SEL && SEL.iid === it.dataset.iid, f = findItem(it.dataset.iid);
      if (!again) { select({ iid: it.dataset.iid, sid: it.closest('[data-sid]').dataset.sid }, { open: !t.closest('[data-f]') });
        const field = t.closest('[data-f]') || (t.closest('.it') && null); if (field) { const nf = d.querySelector(`[data-iid="${it.dataset.iid}"] [data-f="${field.dataset.f}"]`); if (nf) placeCaret(nf, e.clientX, e.clientY); } }
      if (f && f.item.t === 'image' && (again || !f.item.src)) pickPicture(u => change(() => { findItem(f.item.id).item.src = u; }));
      if (f && f.item.t === 'gallery') { const ph = t.closest('.gp, .slide'); if (ph && ph.querySelector('.ph')) { const k = [...ph.parentNode.children].indexOf(ph); pickPicture(u => change(() => { findItem(f.item.id).item.pics[k].src = u; })); } }
      return;
    }
    const zone = t.closest('[data-zone]'); if (zone) { SEL = null; markSelection(); openDesign(zone.dataset.zone === 'menu' ? 'logo' : 'footer'); return; }
    const sec = t.closest('[data-sid]'); if (sec) { select({ sid: sec.dataset.sid }, { open: true }); return; }
    select(null);
  }, true);
  d.addEventListener('submit', e => { if (!PREVIEW) { e.preventDefault(); e.stopPropagation(); } }, true);
  /* typing on the page */
  d.addEventListener('input', e => {
    const f = e.target.closest && e.target.closest('[data-f][contenteditable]'); if (!f || !SEL || !SEL.iid) return;
    const x = findItem(SEL.iid); if (!x) return; const path = f.dataset.f;
    const v = f.hasAttribute('data-rich') ? L.sanitize(f.innerHTML) : f.innerText.replace(/\n+$/, '').replace(/\n/g, path.endsWith('.a') ? '\n' : ' ');
    change(() => setP(x.item, path, v), { quiet: true, group: SEL.iid + path }); placeBar(); inspector();
  });
  d.addEventListener('paste', e => { const f = e.target.closest && e.target.closest('[contenteditable]'); if (!f) return; e.preventDefault(); d.execCommand('insertText', false, (e.clipboardData || w.clipboardData).getData('text/plain')); });
  d.addEventListener('keydown', e => {
    const f = e.target.closest && e.target.closest('[contenteditable]');
    if (f && e.key === 'Enter') { e.preventDefault(); if (f.hasAttribute('data-rich') || (f.dataset.f || '').endsWith('.a')) d.execCommand('insertLineBreak'); else f.blur(); return; }
    if (f && e.key === 'Escape') { f.blur(); return; }
    keys(e, !!f);
  });
  d.addEventListener('mousedown', e => { if (e.target.closest('#edbar [data-fmt]')) { e.preventDefault(); format(e.target.closest('[data-fmt]').dataset.fmt); } });
  d.addEventListener('pointerdown', e => { const g = e.target.closest('#edbar .grip'); if (g && SEL) { e.preventDefault(); dragOnCanvas(e); } });
  w.addEventListener('scroll', () => placeBar(), { passive: true });
  w.addEventListener('resize', () => placeBar());
}
function placeCaret(el, x, y) { const d = fdoc(); el.focus(); let r = null; if (d.caretRangeFromPoint) r = d.caretRangeFromPoint(x, y); if (r && el.contains(r.startContainer)) { const s = fwin().getSelection(); s.removeAllRanges(); s.addRange(r); } }
function format(cmd) {
  const d = fdoc(), s = fwin().getSelection(); if (!s.rangeCount) return;
  const f = (s.anchorNode.nodeType === 1 ? s.anchorNode : s.anchorNode.parentElement).closest('[data-rich][contenteditable]'); if (!f) return toast('Click in the words first, then select the part you want to change.');
  if (cmd === 'link') {
    if (s.isCollapsed) return toast('Select the words that should become the link first.');
    const range = s.getRangeAt(0).cloneRange(), u = prompt('Where should these words go? (a web address, mailto: or tel:)', 'https://');
    if (!u || !L.safeLink(u)) { if (u) toast('That is not a web address, email or phone link.'); return; }
    f.focus(); s.removeAllRanges(); s.addRange(range); d.execCommand('createLink', false, L.safeLink(u));
  } else d.execCommand(cmd === 'unlink' ? 'unlink' : cmd, false, null);
  f.dispatchEvent(new (fwin().Event)('input', { bubbles: true }));
}
function keys(e, typing) {
  const k = e.key.toLowerCase(), mod = e.ctrlKey || e.metaKey;
  if (mod && k === 's') { e.preventDefault(); saveState = 'waiting'; saveDraft(); return; }
  if (typing) return;
  if (mod && k === 'z' && !e.shiftKey) { e.preventDefault(); travel(UNDO, REDO); }
  else if (mod && (k === 'y' || (k === 'z' && e.shiftKey))) { e.preventDefault(); travel(REDO, UNDO); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && SEL) { e.preventDefault(); doAct('del'); }
  else if (e.key === 'Escape') select(null);
}

/* ---------- actions on the selected thing ---------- */
const freshIds = o => { o.id = uid(); if (o.items && Array.isArray(o.items) && o.items.every(isObj)) o.items.forEach(freshIds); if (Array.isArray(o.list)) o.list.forEach(x => { x.id = uid(); }); return o; };
function doAct(a, target) {
  const sel = target || SEL; if (!sel) return;
  if (a === 'parent') return select({ sid: sel.sid }, { scroll: false, open: true });
  if (a === 'picture') { const id = sel.iid; return pickPicture(u => change(() => { findItem(id).item.src = u; })); }
  if (sel.iid) {
    const x = findItem(sel.iid); if (!x) return; const list = x.sec.items;
    if (a === 'del') { change(() => { list.splice(x.idx, 1); if (SEL && SEL.iid === sel.iid) SEL = null; }); toast('Deleted. Undo brings it back.'); }
    else if (a === 'dup') change(() => { const c = freshIds(clone(x.item)); list.splice(x.idx + 1, 0, c); SEL = { iid: c.id, sid: x.sec.id }; });
    else if (a === 'hide') change(() => { x.item.hide = x.item.hide === 'all' ? '' : 'all'; });
    else if (a === 'up' || a === 'down') change(() => { const same = list.map((i, k) => [i, k]).filter(([i]) => (i.col || 0) === (x.item.col || 0)).map(p => p[1]), at = same.indexOf(x.idx), to = same[at + (a === 'up' ? -1 : 1)];
      if (to !== undefined) { const t = list[x.idx]; list[x.idx] = list[to]; list[to] = t; }
      else { const bl = x.page.blocks, si = bl.indexOf(x.sec), next = bl[si + (a === 'up' ? -1 : 1)]; if (next) { list.splice(x.idx, 1); x.item.col = 0; if (a === 'up') next.items.push(x.item); else next.items.unshift(x.item); SEL = { iid: x.item.id, sid: next.id }; } } });
  } else {
    const x = findSec(sel.sid); if (!x) return; const bl = x.page.blocks;
    if (a === 'del') { change(() => { bl.splice(x.idx, 1); SEL = null; }); toast('Section deleted. Undo brings it back.'); }
    else if (a === 'dup') change(() => { const c = freshIds(clone(x.sec)); bl.splice(x.idx + 1, 0, c); SEL = { sid: c.id }; });
    else if (a === 'hide') change(() => { x.sec.hide = x.sec.hide === 'all' ? '' : 'all'; });
    else if (a === 'up' || a === 'down') change(() => { const j = x.idx + (a === 'up' ? -1 : 1); if (j >= 0 && j < bl.length) { bl.splice(x.idx, 1); bl.splice(j, 0, x.sec); } });
  }
}
/* moves an item to a section and column, before another item (or at the end of that column) */
function moveItem(iid, sid, col, beforeId) {
  change(() => { const x = findItem(iid), to = findSec(sid); if (!x || !to || beforeId === iid) return; x.sec.items.splice(x.idx, 1); x.item.col = col;
    let at = beforeId ? to.sec.items.findIndex(i => i.id === beforeId) : -1;
    if (at < 0) { at = to.sec.items.length; for (let k = to.sec.items.length - 1; k >= 0; k--) if ((to.sec.items[k].col || 0) === col) { at = k + 1; break; } }
    to.sec.items.splice(at, 0, x.item); if (SEL && SEL.iid === iid) SEL.sid = sid; });
}
function moveSection(sid, beforeId) {
  change(() => { const x = findSec(sid); if (!x || beforeId === sid) return; const bl = x.page.blocks; bl.splice(x.idx, 1); const at = beforeId ? bl.findIndex(s => s.id === beforeId) : -1; bl.splice(at < 0 ? bl.length : at, 0, x.sec); });
}
function dragOnCanvas(start) {
  const d = fdoc(), w = fwin(), what = { iid: SEL.iid, sid: SEL.sid }, el = selEl(); if (!el) return;
  const line = d.createElement('div'); line.id = 'dropline'; line.hidden = true; d.body.appendChild(line); el.classList.add('ed-hidden'); let drop = null;
  const show = (rect, y) => { line.hidden = false; line.style.left = rect.left + 'px'; line.style.width = rect.width + 'px'; line.style.top = (y + w.scrollY - 2) + 'px'; };
  const move = ev => {
    if (ev.clientY < 70) w.scrollBy({ top: -18, behavior: 'instant' }); else if (ev.clientY > w.innerHeight - 70) w.scrollBy({ top: 18, behavior: 'instant' });
    drop = null; line.hidden = true;
    const secs = [...d.querySelectorAll('main section[data-sid]')]; if (!secs.length) return;
    if (!what.iid) { const before = secs.find(s => { const r = s.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; }); drop = { before: before ? before.dataset.sid : null };
      const last = secs[secs.length - 1].getBoundingClientRect(), r = before ? before.getBoundingClientRect() : last; show(r, before ? r.top : r.bottom); return; }
    let sec = secs.find(s => { const r = s.getBoundingClientRect(); return ev.clientY >= r.top && ev.clientY <= r.bottom; }) || (ev.clientY < secs[0].getBoundingClientRect().top ? secs[0] : secs[secs.length - 1]);
    const cols = [...sec.querySelectorAll('[data-col]')]; let col = cols[0], best = 1e9;
    cols.forEach(c => { const r = c.getBoundingClientRect(), dist = Math.max(0, r.left - ev.clientX, ev.clientX - r.right) + Math.max(0, r.top - ev.clientY, ev.clientY - r.bottom) * .5; if (dist < best) { best = dist; col = c; } });
    const items = [...col.querySelectorAll(':scope > [data-iid]')].filter(i => i.dataset.iid !== what.iid), before = items.find(i => { const r = i.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
    drop = { sid: sec.dataset.sid, col: +col.dataset.col, before: before ? before.dataset.iid : null };
    const cr = col.getBoundingClientRect(), y = before ? before.getBoundingClientRect().top - 6 : items.length ? items[items.length - 1].getBoundingClientRect().bottom + 6 : cr.top + 4; show(cr, y);
  };
  const up = () => { w.removeEventListener('pointermove', move); w.removeEventListener('pointerup', up); w.removeEventListener('pointercancel', up); line.remove(); el.classList.remove('ed-hidden');
    if (drop) { if (what.iid) moveItem(what.iid, drop.sid, drop.col, drop.before); else moveSection(what.sid, drop.before); } draw(); };
  try { start.target.setPointerCapture(start.pointerId); } catch (e) {}
  w.addEventListener('pointermove', move); w.addEventListener('pointerup', up); w.addEventListener('pointercancel', up);
}

/* ---------- adding ---------- */
const I = (t, p) => L.newItem(t, p), S = (items, p) => L.newSection(items, p);
const BLOCKS = [
  ['Empty section', () => S([])],
  ['Heading and words', () => S([I('heading', { html: 'A new heading' }), I('text', {})])],
  ['Picture and words', () => S([I('image', { col: 0, ratio: '4/3' }), I('heading', { col: 1, html: 'A new heading' }), I('text', { col: 1 }), I('button', { col: 1 })], { cols: 2, align: 'left' })],
  ['Wide picture', () => S([I('image', { ratio: '15/4' })], { width: 'full', pad: 'none' })],
  ['Beige band', () => S([I('text', { style: 'kicker', html: 'A small line' }), I('heading', { html: 'Something you want people to notice' }), I('button', { label: 'Discover More' })], { bg: 'band', align: 'left', width: 'wide' })],
  ['Three pictures', () => S([I('gallery', { style: 'strip', ratio: '4/3' })], { width: 'full', pad: 's' })],
  ['Gallery', () => S([I('heading', { html: 'Gallery' }), I('gallery', {})])],
  ['Packages', () => S([I('heading', { html: 'Packages' }), I('packages', {})])],
  ['Reviews', () => S([I('heading', { html: 'Kind words' }), I('reviews', {})])],
  ['Questions', () => S([I('heading', { html: 'Questions' }), I('faq', {})])],
  ['Contact form', () => S([I('heading', { html: 'Get in touch' }), I('form', {})])],
  ['Newsletter', () => S([I('newsletter', {})], { align: 'left', width: 'wide', rule: true })],
  ['QR codes', () => S([I('heading', { html: 'Follow us' }), I('qr', {})], { bg: 'band' })]
];
function addSection(n) {
  const s = BLOCKS[n][1](), p = curPage(), at = ADDAT && ADDAT.section !== undefined ? ADDAT.section : SEL && SEL.sid && findSec(SEL.sid) ? findSec(SEL.sid).idx + 1 : p.blocks.length;
  change(() => { curPage().blocks.splice(at, 0, s); SEL = { sid: s.id }; }); ADDAT = null; select(SEL, { scroll: true }); $('#left').classList.remove('open');
}
function addItem(t) {
  const it = I(t, {}); let sid, before = null, col = 0;
  if (ADDAT && ADDAT.sid && findSec(ADDAT.sid)) { sid = ADDAT.sid; col = ADDAT.col || 0; }
  else if (SEL && SEL.sid && findSec(SEL.sid)) { sid = SEL.sid; if (SEL.iid) { const x = findItem(SEL.iid); if (x) { col = x.item.col || 0; const nx = x.sec.items.slice(x.idx + 1).find(i => (i.col || 0) === col); before = nx ? nx.id : null; } } }
  it.col = col;
  change(() => {
    if (!sid) { const s = S([it]); curPage().blocks.push(s); SEL = { sid: s.id, iid: it.id }; return; }
    const x = findSec(sid); let at = before ? x.sec.items.findIndex(i => i.id === before) : -1; if (at < 0) at = x.sec.items.length; x.sec.items.splice(at, 0, it); SEL = { sid, iid: it.id };
  });
  ADDAT = null; select(SEL, { scroll: true }); $('#left').classList.remove('open');
}

/* ---------- pictures: shrunk in the browser, then added to the public "site" bucket. See-through logos stay see-through. ---------- */
function shrink(file, max) {
  if (file.type === 'image/gif') return file.size > 8e6 ? Promise.reject(new Error('That GIF is too big (over 8 MB).')) : Promise.resolve(file);
  const clear = file.type === 'image/png' || file.type === 'image/webp';
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(file), im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.width * k)); c.height = Math.max(1, Math.round(im.height * k));
      const x = c.getContext('2d'); if (!clear) { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); } x.drawImage(im, 0, 0, c.width, c.height);
      const done = b => (b ? res(b) : rej(new Error('Could not read that picture')));
      if (clear) c.toBlob(b => { if (b && b.type === 'image/webp') res(b); else c.toBlob(done, 'image/png'); }, 'image/webp', .92); else c.toBlob(done, 'image/jpeg', .86); };
    im.onerror = () => { URL.revokeObjectURL(url); rej(new Error('Could not read that picture')); }; im.src = url;
  });
}
async function upload(file) {
  const blob = await shrink(file, 2000), type = blob.type || 'image/jpeg', ext = { 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' }[type] || 'jpg', name = Date.now().toString(36) + '-' + uid() + '.' + ext, tok = await ensureToken();
  const r = await fetch(CFG.url + '/storage/v1/object/site/' + name, { method: 'POST', headers: { apikey: CFG.key, Authorization: 'Bearer ' + tok, 'Content-Type': type, 'x-upsert': 'true' }, body: blob });
  if (!r.ok) throw new Error(r.status === 403 || r.status === 401 ? 'Run the latest analytics.sql in Supabase first (it creates the pictures folder).' : 'Upload failed (' + r.status + ')');
  return CFG.url + '/storage/v1/object/public/site/' + name;
}
async function addPictures(files, each) {
  let n = 0;
  try { for (const f of files) { toast(`Adding picture ${n + 1} of ${files.length}…`); each(await upload(f)); n++; } toast(n === 1 ? 'Picture added' : n + ' pictures added'); }
  catch (e) { toast(niceErr(e)); }
}
let pickThen = null;
function pickPicture(then) { pickThen = then; const p = $('#pick'); p.value = ''; p.click(); }
$('#pick').addEventListener('change', e => { const f = e.target.files[0]; if (f && pickThen) addPictures([f], pickThen); });

/* ---------- form pieces for the panels. data-b = which value, data-s = on what (item, sec, page, site) ---------- */
const scopeObj = s => (s === 'item' ? SEL && SEL.iid && findItem(SEL.iid) && findItem(SEL.iid).item : s === 'sec' ? SEL && findSec(SEL.sid) && findSec(SEL.sid).sec : s === 'page' ? curPage() : D);
const val = (s, p) => { const o = scopeObj(s); const v = o && getP(o, p); return v == null ? '' : v; };
const attr = (s, p, x) => `data-s="${s}" data-b="${p}"${x || ''}`;
const F = {
  text: (s, p, label, ph) => `<label>${label}<input type="text" ${attr(s, p)} value="${esc(val(s, p))}"${ph ? ` placeholder="${esc(ph)}"` : ''}></label>`,
  area: (s, p, label, rows) => `<label>${label}<textarea rows="${rows || 3}" ${attr(s, p)}>${esc(val(s, p))}</textarea></label>`,
  rich: (s, p, label) => `<label>${label}<textarea rows="3" ${attr(s, p, ' data-richtext')}>${esc(String(val(s, p)).replace(/<br>/g, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'))}</textarea></label>`,
  lines: (s, p, label) => `<label>${label} (one per line)<textarea rows="4" ${attr(s, p, ' data-lines')}>${esc((val(s, p) || []).join('\n'))}</textarea></label>`,
  sel: (s, p, label, opts, x) => `<label>${label}<select ${attr(s, p, x)}>${opts.map(([v, t]) => `<option value="${esc(v)}"${String(v) === String(val(s, p)) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`,
  chk: (s, p, label, dflt) => { const o = scopeObj(s), v = o && getP(o, p); return `<label class="chk"><input type="checkbox" ${attr(s, p)}${(v === undefined ? dflt : v) ? ' checked' : ''}> ${label}</label>`; },
  num: (s, p, label, a, b, step) => `<label>${label}<input type="number" min="${a}" max="${b}" step="${step || 1}" ${attr(s, p, ' data-num')} value="${esc(val(s, p))}"></label>`,
  range: (s, p, label, a, b, step, dflt) => `<label>${label}<input type="range" min="${a}" max="${b}" step="${step}" ${attr(s, p, ' data-num data-keep')} value="${esc(val(s, p) === '' ? dflt : val(s, p))}"></label>`,
  color: (s, p, label, dflt) => `<label>${label}<input type="color" ${attr(s, p, ' data-keep')} value="${esc(/^#[0-9a-f]{6}$/i.test(val(s, p)) ? val(s, p) : dflt || '#000000')}"></label>`,
  img: (s, p, label) => { const u = val(s, p); return `<div class="thumb">${u ? `<img src="${esc(u)}" alt="">` : ''}<label class="filebtn">${u ? 'Change' : 'Add'} ${label}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" data-up="${s}|${p}"></label>${u ? `<button type="button" data-rm="${s}|${p}">Remove</button>` : ''}</div>`; },
  link: (s, p, label) => { const v = String(val(s, p)), isPage = /^page:/.test(v), custom = v !== '' && !isPage;
    return `<label>${label}<select data-linksel="${s}|${p}"><option value="">Nowhere</option>${D.pages.map(g => `<option value="page:${g.id}"${v === 'page:' + g.id ? ' selected' : ''}>Page: ${esc(g.name)}${g.hidden ? ' (hidden)' : ''}</option>`).join('')}<option value="custom"${custom ? ' selected' : ''}>A web address, email or phone…</option></select></label>` +
      (custom ? `<label>Address<input type="text" ${attr(s, p)} value="${esc(v === 'https://' ? '' : v)}" placeholder="https://… , mailto:… or tel:…"></label>${v && v !== 'https://' && !L.safeLink(v) ? '<p class="warn">This needs to start with https://, mailto: or tel:</p>' : ''}` : ''); },
  vis: s => F.sel(s, 'hide', 'Who sees it', [['', 'Show everywhere'], ['phone', 'Hide on phones'], ['desktop', 'Hide on computers and tablets'], ['all', 'Hide from everyone (keep it for later)']])
};
const listTools = (s, p, k, n) => `<div class="tools"><button type="button" data-lm="${s}|${p}|${k}|-1"${k ? '' : ' disabled'}>↑</button><button type="button" data-lm="${s}|${p}|${k}|1"${k < n - 1 ? '' : ' disabled'}>↓</button><button type="button" class="danger" data-ld="${s}|${p}|${k}">Delete</button></div>`;
const NEW_ENTRY = { pics: () => ({ src: '', alt: '' }), packages: () => ({ id: uid(), name: 'New package', price: '', per: '', desc: '', items: [], popular: false }), reviews: () => ({ id: uid(), text: '', name: '', stars: 5 }), faq: () => ({ id: uid(), q: 'A new question', a: '' }), links: () => ({ label: 'New link', link: '' }), cols: () => ({ id: uid(), type: 'text', title: 'New column', html: '' }) };
const contrastNote = (a, b, what) => (L.contrast(a, b) < 4.5 ? `<p class="warn">⚠ ${what} may be hard to read: pick colours that differ more.</p>` : '');

/* ---------- right panel: the selected thing ---------- */
const ITEM_FORM = {
  heading: () => F.sel('item', 'level', 'Size', [[1, 'Largest (page title)'], [2, 'Large'], [3, 'Medium']], ' data-num'),
  text: () => F.sel('item', 'style', 'Style', [['body', 'Everyday text'], ['lead', 'Large introduction'], ['tagline', 'Spaced italic tagline'], ['kicker', 'Small italic title'], ['small', 'Small print']]),
  button: () => F.text('item', 'label', 'Words on the button') + F.link('item', 'link', 'Where it goes') + F.sel('item', 'style', 'Style', [['solid', 'Filled'], ['outline', 'Outline'], ['link', 'Just underlined words']]) + (val('item', 'link') ? '' : '<p class="hint">Visitors don’t see a button until it goes somewhere.</p>'),
  image: () => F.img('item', 'src', 'picture') + F.text('item', 'alt', 'Describe the picture (for people who can’t see it)') + F.sel('item', 'ratio', 'Shape', [['auto', 'As the picture is'], ['15/4', 'Slim banner'], ['8/3', 'Wide banner'], ['16/9', 'Landscape 16:9'], ['4/3', 'Landscape 4:3'], ['1/1', 'Square'], ['3/4', 'Tall 3:4']]) + F.chk('item', 'round', 'Rounded corners') + F.link('item', 'link', 'Tapping it goes to'),
  gallery: it => F.sel('item', 'style', 'Show as', [['grid', 'Grid'], ['strip', 'Strip, edge to edge'], ['slide', 'Slideshow']]) + `<div class="row2">${F.sel('item', 'ratio', 'Picture shape', [['3/4', 'Tall'], ['1/1', 'Square'], ['4/3', 'Wide'], ['16/9', 'Extra wide']])}${it.style === 'grid' ? F.num('item', 'per', 'Per row', 1, 6) : it.style === 'slide' ? F.num('item', 'secs', 'Seconds each', 2, 10) : '<span></span>'}</div>` +
    '<label class="filebtn">+ Add pictures<input type="file" accept="image/png,image/jpeg,image/webp,image/gif" multiple data-galup></label><p class="hint">Only show pictures you have permission to use, including from the people in them.</p>' +
    it.pics.map((p, k) => `<div class="card">${F.img('item', `pics.${k}.src`, 'picture')}${F.text('item', `pics.${k}.alt`, 'Describe it')}${listTools('item', 'pics', k, it.pics.length)}</div>`).join('') + '<button type="button" data-la="item|pics|pics">+ Add an empty space</button>',
  packages: it => `<div class="row2">${F.text('item', 'cta', 'Button words')}<span></span></div>` + F.link('item', 'link', 'The button goes to') + it.list.map((x, k) => `<div class="card">${F.text('item', `list.${k}.name`, 'Name')}<div class="row2">${F.text('item', `list.${k}.price`, 'Price', 'leave empty to ask')}${F.text('item', `list.${k}.per`, 'After the price', 'for 3 hours')}</div>${F.area('item', `list.${k}.desc`, 'Short description', 2)}${F.lines('item', `list.${k}.items`, 'What is included')}${F.chk('item', `list.${k}.popular`, 'Mark as “Most popular”')}${listTools('item', 'list', k, it.list.length)}</div>`).join('') + '<button type="button" data-la="item|list|packages">+ Add a package</button>',
  reviews: it => it.list.map((x, k) => `<div class="card">${F.area('item', `list.${k}.text`, 'What they said', 3)}<div class="row2">${F.text('item', `list.${k}.name`, 'Who')}${F.sel('item', `list.${k}.stars`, 'Stars', [[5, '5'], [4, '4'], [3, '3']], ' data-num')}</div>${listTools('item', 'list', k, it.list.length)}</div>`).join('') + '<button type="button" data-la="item|list|reviews">+ Add a review</button><p class="hint">Only add reviews people really gave you.</p>',
  faq: it => `<div class="row2">${F.sel('item', 'cols', 'Columns', [[1, 'One'], [2, 'Two']], ' data-num')}<span></span></div>` + F.chk('item', 'numbered', 'Number the questions') + '<p class="hint">A question stays hidden from visitors until it has an answer.</p>' + it.list.map((x, k) => `<div class="card">${F.text('item', `list.${k}.q`, 'Question')}${F.area('item', `list.${k}.a`, 'Answer', 3)}${listTools('item', 'list', k, it.list.length)}</div>`).join('') + '<button type="button" data-la="item|list|faq">+ Add a question</button>',
  form: () => F.text('item', 'button', 'Words on the button') + '<p class="hint">Messages arrive in the <b>Inbox</b> tab.</p>',
  newsletter: () => F.text('item', 'title', 'Heading') + F.rich('item', 'html', 'Words') + F.text('item', 'button', 'Words on the button') + '<p class="hint">Sign-ups are collected in the <b>Inbox</b> tab (needs site.sql). The website doesn’t send emails: copy the list into your email service.</p>',
  social: () => F.sel('item', 'style', 'Show as', [['icons', 'Icons'], ['text', 'Names']]) + '<button type="button" data-design="social">Edit your social links</button>',
  qr: () => { const q = scopeObj('item'); return ['Instagram', 'TikTok', 'Facebook', 'YouTube', 'WhatsApp', 'Email'].map(n => F.chk('item', 'use.' + n.toLowerCase(), n + (String(D.socials[n.toLowerCase()] || '').trim() ? '' : ' (no link yet)'), true)).join('') + `<div class="row2">${F.color('item', 'dark', 'Squares', '#000000')}${F.color('item', 'light', 'Background', '#ffffff')}</div>` + contrastNote(q.dark, q.light, 'These codes') + '<button type="button" data-design="social">Edit your social links</button>'; },
  video: () => F.text('item', 'url', 'YouTube link', 'https://youtu.be/…'),
  quote: () => F.text('item', 'name', 'Who said it'),
  divider: () => F.chk('item', 'short', 'Short line'),
  space: () => F.range('item', 'h', 'Height', 0, 200, 4, 40)
};
function inspector() {
  const el = $('#insp'), keep = el.scrollTop, a = document.activeElement;
  if (a && el.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'file') return; /* never redraw a box someone is typing in */
  let h = '';
  if (SEL && SEL.iid && findItem(SEL.iid)) {
    const x = findItem(SEL.iid), it = x.item;
    h = `<h3>${esc(TYPES[it.t][0])}</h3>${['heading', 'text', 'quote'].includes(it.t) ? '<p class="hint">Type straight onto the page. Select words to make them bold, italic or a link.</p>' : ''}${ITEM_FORM[it.t](it)}
      <h3>Look</h3>${x.sec.cols > 1 ? F.sel('item', 'col', 'Column', Array.from({ length: x.sec.cols }, (_, n) => [n, 'Column ' + (n + 1)]), ' data-num') : ''}${F.sel('item', 'align', 'Alignment', [['', 'Same as the section'], ['left', 'Left'], ['center', 'Centre'], ['right', 'Right']])}${F.range('item', 'size', 'Text size', 70, 180, 5, 100)}
      <div class="row2">${F.color('item', 'color', 'Text colour', '#000000')}<label>&nbsp;<button type="button" data-clear="item|color">Usual colour</button></label></div>${F.vis('item')}
      <div class="tools"><button type="button" data-do="dup">Make a copy</button><button type="button" class="danger" data-do="del">Delete</button><button type="button" data-do="parent">Section settings</button></div>`;
  } else if (SEL && findSec(SEL.sid)) {
    const s = findSec(SEL.sid).sec;
    h = `<h3>Section</h3>${F.sel('sec', 'cols', 'Columns', [[1, 'One'], [2, 'Two'], [3, 'Three'], [4, 'Four']], ' data-num')}<p class="hint">On phones, columns stack one under another.</p>
      ${F.sel('sec', 'bg', 'Background', [['none', 'Page colour'], ['band', 'Beige band'], ['line', 'Darker band'], ['accent', 'Button colour'], ['custom', 'My own colour']])}${s.bg === 'custom' ? F.color('sec', 'bgColor', 'Colour', '#E8DED0') : ''}${F.img('sec', 'bgImg', 'background picture')}
      <div class="row2">${F.sel('sec', 'width', 'Width', [['narrow', 'Narrow'], ['normal', 'Normal'], ['wide', 'Wide'], ['full', 'Edge to edge']])}${F.sel('sec', 'pad', 'Space above and below', [['none', 'None'], ['s', 'Small'], ['m', 'Medium'], ['l', 'Large']])}</div>
      <div class="row2">${F.sel('sec', 'align', 'Alignment', [['left', 'Left'], ['center', 'Centre'], ['right', 'Right']])}${F.sel('sec', 'gap', 'Space between things', [['none', 'None'], ['s', 'Small'], ['m', 'Normal']])}</div>
      ${F.chk('sec', 'rule', 'Line above this section')}${F.chk('sec', 'still', 'No animation for this section')}${F.vis('sec')}
      <button type="button" data-addhere>+ Add something to this section</button>
      <div class="tools"><button type="button" data-do="up">↑ Move up</button><button type="button" data-do="down">↓ Move down</button><button type="button" data-do="dup">Make a copy</button><button type="button" class="danger" data-do="del">Delete section</button></div>`;
  } else {
    const p = curPage(), home = D.pages.find(x => !x.hidden) === p;
    h = `<h3>This page${home ? ' (home page)' : ''}</h3>${F.text('page', 'name', 'Page name')}${F.text('page', 'menuLabel', 'Name in the menu (if different)')}<label>Address<input type="text" data-slug value="${esc(p.slug)}"></label><p class="hint">${home ? 'The first page that isn’t hidden is the home page.' : D.layout === 'one' ? 'On one long page this is yourdomain/#' + esc(p.slug) : 'This page is at yourdomain/?page=' + esc(p.slug)}</p>
      ${F.chk('page', 'menu', 'Show in the menu', true)}${F.chk('page', 'hidden', 'Hide this page from visitors')}
      <div class="tools"><button type="button" data-pg="dup|${p.id}">Make a copy</button><button type="button" class="danger" data-pg="del|${p.id}"${D.pages.length < 2 ? ' disabled' : ''}>Delete page</button></div>
      <p class="hint" style="margin-top:10px"><b>Click anything on the page</b> to change it. Drag it with the ⠿ handle on the little black bar. Click the menu or the footer to change those.</p>`;
  }
  el.innerHTML = h; el.scrollTop = keep;
}

/* ---------- left panel ---------- */
const PAGE_TEMPLATES = [['blank', 'Blank page'], ['gallery', 'Gallery page'], ['faq', 'Questions page'], ['packages', 'Packages page'], ['contact', 'Contact page'], ['copy', 'Copy of the page you’re on']];
function makePage(kind) {
  const H = t => I('heading', { html: t, level: 1 });
  let name = { gallery: 'Gallery', faq: 'FAQ', packages: 'Packages', contact: 'Contact' }[kind] || 'New page', blocks;
  if (kind === 'copy') { const c = clone(curPage()); name = c.name + ' (copy)'; blocks = c.blocks.map(freshIds); }
  else blocks = [S(kind === 'gallery' ? [H('Gallery'), I('gallery', {})] : kind === 'faq' ? [H('Questions'), I('faq', {})] : kind === 'packages' ? [H('Packages'), I('packages', {})] : kind === 'contact' ? [H('Contact'), I('form', {})] : [H('New page'), I('text', {})])];
  return { id: uid(), slug: uniqueSlug(name), name, menu: true, hidden: false, blocks };
}
function uniqueSlug(want, except) { const base = L.slugify(want) || 'page'; let s = base, n = 2; while (D.pages.some(p => p !== except && p.slug === s)) s = base + '-' + n++; return s; }
function pageSelect() { const s = $('#pageSel'), h = D.pages.map(p => `<option value="${p.id}">${esc(p.name)}${p.hidden ? ' (hidden)' : ''}</option>`).join(''); if (s.innerHTML !== h) s.innerHTML = h; s.value = PAGE; }
const VIEW = {
  pages: () => `<h3>How the website is laid out</h3><div class="seg"><button type="button" data-layout="pages" aria-pressed="${D.layout === 'pages'}">Separate pages</button><button type="button" data-layout="one" aria-pressed="${D.layout === 'one'}">One long page</button></div>
    <p class="hint">${D.layout === 'one' ? 'Visitors scroll down through every page, in this order. The menu jumps to each one.' : 'Each menu item opens its own page.'} You can switch any time: nothing is lost.</p>
    <h3>Pages</h3><div class="list" data-list="pages">${D.pages.map((p, n) => `<div class="li${p.id === PAGE ? ' sel' : ''}${p.hidden ? ' off' : ''}" data-o="p:${p.id}"><span class="grip" title="Drag to reorder">⠿</span><button type="button" class="name" data-open="${p.id}">${esc(p.name)}${D.pages.find(x => !x.hidden) === p ? ' 🏠' : ''}</button><button type="button" class="mini" data-pg="menu|${p.id}" title="In the menu or not">${p.menu !== false ? 'In menu' : 'Not in menu'}</button><button type="button" class="mini" data-pg="hide|${p.id}" title="${p.hidden ? 'Show' : 'Hide'}">${p.hidden ? '🙈' : '👁'}</button><button type="button" class="mini danger" data-pg="del|${p.id}" title="Delete"${D.pages.length < 2 ? ' disabled' : ''}>✕</button></div>`).join('')}</div>
    <label>Add a page<select id="newPage">${PAGE_TEMPLATES.map(([v, t]) => `<option value="${v}">${t}</option>`).join('')}</select></label><button type="button" data-newpage>+ Add this page</button>`,
  add: () => `<p class="hint">${ADDAT && ADDAT.section !== undefined ? '<b>Choose a section to put there.</b>' : SEL && SEL.sid ? 'New pieces go into the section you have selected.' : 'New pieces go at the bottom of the page. Select a section first to add inside it.'}</p>
    <h3>Pieces</h3><div class="tiles">${Object.keys(TYPES).map(t => `<button type="button" data-additem="${t}">${esc(TYPES[t][0])}</button>`).join('')}</div>
    <h3>Ready-made sections</h3><div class="tiles">${BLOCKS.map((b, n) => `<button type="button" data-addblock="${n}">${esc(b[0])}</button>`).join('')}</div>`,
  outline: () => `<p class="hint">Everything on <b>${esc(curPage().name)}</b>, top to bottom. Drag ⠿ to reorder.</p><div class="list" data-list="outline">${curPage().blocks.map(s => `<div class="li${SEL && !SEL.iid && SEL.sid === s.id ? ' sel' : ''}${s.hide === 'all' ? ' off' : ''}" data-o="s:${s.id}"><span class="grip">⠿</span><button type="button" class="name" data-osel="s:${s.id}"><b>▣ ${esc(secName(s))}</b></button><button type="button" class="mini" data-oact="hide|s:${s.id}">${s.hide === 'all' ? '🙈' : '👁'}</button><button type="button" class="mini danger" data-oact="del|s:${s.id}">✕</button></div>${s.items.map(i => `<div class="li child${SEL && SEL.iid === i.id ? ' sel' : ''}${i.hide === 'all' ? ' off' : ''}" data-o="i:${i.id}"><span class="grip">⠿</span><button type="button" class="name" data-osel="i:${i.id}">${esc(itemName(i))}</button><button type="button" class="mini" data-oact="hide|i:${i.id}">${i.hide === 'all' ? '🙈' : '👁'}</button><button type="button" class="mini danger" data-oact="del|i:${i.id}">✕</button></div>`).join('')}`).join('') || '<p class="hint">This page is empty. Use the Add tab.</p>'}</div>`,
  design: designView, inbox: inboxView
};
let OPEN = { colours: true };
const grp = (k, title, body) => `<details class="grp" data-grp="${k}"${OPEN[k] ? ' open' : ''}><summary>${title}</summary><div>${body}</div></details>`;
const PRESETS = { draft: ['Your draft', {}], rose: ['Cream & rose', { bg: '#FBF5F1', band: '#F2E1DC', line: '#E3C9C2', accent: '#C7897F', soft: '#7A5F5A', ink: '#241716' }], mono: ['Black & white', { bg: '#FFFFFF', band: '#F1F1F1', line: '#DDDDDD', accent: '#111111', soft: '#555555', ink: '#000000' }] };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function mmdd(path, label) {
  const v = String(getP(D, path) || '01-01'), m = +v.slice(0, 2), d = +v.slice(3);
  return `<label>${label}<span class="row2"><select data-md="${path}|m">${MONTHS.map((x, n) => `<option value="${n + 1}"${n + 1 === m ? ' selected' : ''}>${x}</option>`).join('')}</select><select data-md="${path}|d">${Array.from({ length: 31 }, (_, n) => `<option value="${n + 1}"${n + 1 === d ? ' selected' : ''}>${n + 1}</option>`).join('')}</select></span></label>`;
}
function designView() {
  const C = D.theme.colors, K = D.dark.colors, P = L.PALETTE, X = L.DARK, six = (base, dflt) => `<div class="row3">${[['bg', 'Background'], ['band', 'Bands & footer'], ['line', 'Lines'], ['accent', 'Buttons'], ['ink', 'Text'], ['soft', 'Soft text']].map(([k, n]) => F.color('site', base + '.' + k, n, dflt[k])).join('')}</div>`;
  const active = L.activeSeason(D);
  return grp('colours', 'Colours and fonts', `<div class="presets">${Object.keys(PRESETS).map(k => { const c = Object.assign({}, P, PRESETS[k][1]); return `<button type="button" data-preset="${k}"><i><b style="background:${c.bg}"></b><b style="background:${c.band}"></b><b style="background:${c.accent}"></b></i>${PRESETS[k][0]}</button>`; }).join('')}</div>${six('theme.colors', P)}${contrastNote(C.ink, C.bg, 'Text on the background')}${contrastNote(C.ink, C.band, 'Text on the bands')}${contrastNote(C.soft, C.bg, 'Soft text')}
      <div class="row2">${F.sel('site', 'theme.headFont', 'Headings', L.HEADS.map(x => [x, x]))}${F.sel('site', 'theme.bodyFont', 'Everyday text', L.BODIES.map(x => [x, x]))}</div>${F.sel('site', 'theme.buttons', 'Buttons', [['square', 'Square, underlined (your draft)'], ['pill', 'Rounded']])}<p class="hint">Free web fonts only. Licensed fonts such as Slight stay in the booth; your logo can use any lettering, because it is a picture.</p>`) +
    grp('logo', 'Logo and name', F.text('site', 'brand.name', 'Business name') + F.img('site', 'brand.logo', 'logo (a see-through PNG looks best)') + F.img('site', 'brand.logoDark', 'logo for dark mode (optional)') + (D.brand.logo ? '' : '<p class="hint">Until you add a logo picture, these words are shown:</p>' + F.text('site', 'brand.logoText', 'Logo words') + F.text('site', 'brand.logoSub', 'Small words under them')) + F.chk('site', 'menu.sticky', 'Menu stays at the top while scrolling') + '<p class="hint">What’s in the menu, and its order, is set in the <b>Pages</b> tab.</p>') +
    grp('footer', 'Footer', F.chk('site', 'footer.show', 'Show the footer') + D.footer.cols.map((c, k) => `<div class="card"><div class="row2">${F.sel('site', `footer.cols.${k}.type`, 'Column', [['brand', 'Logo and words'], ['menu', 'Page links (automatic)'], ['links', 'My own links'], ['contact', 'Contact details'], ['text', 'Words']])}${F.text('site', `footer.cols.${k}.title`, 'Title')}</div>${c.type === 'brand' || c.type === 'text' ? F.rich('site', `footer.cols.${k}.html`, 'Words') : ''}${c.type === 'brand' ? F.chk('site', `footer.cols.${k}.social`, 'Show social icons') : ''}${c.type === 'links' ? (c.links || []).map((x, n) => `<div class="card">${F.text('site', `footer.cols.${k}.links.${n}.label`, 'Words')}${F.link('site', `footer.cols.${k}.links.${n}.link`, 'Goes to')}${listTools('site', `footer.cols.${k}.links`, n, c.links.length)}</div>`).join('') + `<button type="button" data-la="site|footer.cols.${k}.links|links">+ Add a link</button><p class="hint">A link stays hidden until it goes somewhere.</p>` : ''}${F.chk('site', `footer.cols.${k}.hidden`, 'Hide this column')}${listTools('site', 'footer.cols', k, D.footer.cols.length)}</div>`).join('') + '<button type="button" data-la="site|footer.cols|cols">+ Add a column</button>') +
    grp('social', 'Contact and social links', F.text('site', 'contact.address', 'Address or town') + F.text('site', 'contact.phone', 'Phone') + F.text('site', 'contact.email', 'Email') + '<h3>Social links</h3><p class="hint">Leave empty to hide. A handle (@yourname) or the full address.</p>' + F.text('site', 'socials.instagram', 'Instagram') + F.text('site', 'socials.tiktok', 'TikTok') + F.text('site', 'socials.facebook', 'Facebook page') + F.text('site', 'socials.youtube', 'YouTube') + F.text('site', 'socials.whatsapp', 'WhatsApp number (with country code)') + F.text('site', 'socials.email', 'Email for the “Email” button')) +
    grp('seasons', 'Seasonal themes' + (active ? ` (showing: ${esc(L.SEASONS[active].name)})` : ''), '<p class="hint">A season changes colours, adds a few floating decorations and an optional message bar. It never changes your words or pictures. Publish to make a change live; dates then work by themselves, in your time zone.</p>' + Object.keys(L.SEASONS).map(k => { const s = D.seasons[k]; return `<div class="card"><b>${esc(L.SEASONS[k].name)}</b>${F.sel('site', `seasons.${k}.mode`, 'When', [['off', 'Off'], ['on', 'On now'], ['dates', 'Between dates, every year']])}${s.mode === 'dates' ? `<div class="row2">${mmdd(`seasons.${k}.from`, 'From')}${mmdd(`seasons.${k}.to`, 'To')}</div>` : ''}${F.text('site', `seasons.${k}.banner`, 'Message bar (empty for none)')}${F.chk('site', `seasons.${k}.deco`, 'Floating decorations')}<button type="button" data-season="${k}" aria-pressed="${SEASONPV === k}">${SEASONPV === k ? 'Stop previewing' : 'Preview it (only you see this)'}</button></div>`; }).join('')) +
    grp('dark', 'Dark mode', F.chk('site', 'dark.on', 'Visitors get a sun / moon button') + (D.dark.on ? F.sel('site', 'dark.def', 'A new visitor starts in', [['light', 'Light'], ['dark', 'Dark'], ['device', 'Whatever their phone or computer uses']]) + six('dark.colors', X) + contrastNote(K.ink, K.bg, 'Text on the dark background') + contrastNote(K.ink, K.band, 'Text on the dark bands') + contrastNote(K.soft, K.bg, 'Soft text in dark mode') + '<p class="hint">Use the ☾ button at the top to see it here.</p>' : '')) +
    grp('anim', 'Animations', F.sel('site', 'theme.anim.mode', 'Things appear', [['none', 'Not animated'], ['fade', 'Fade in'], ['up', 'Slide up'], ['sides', 'Slide in from the sides']]) + F.sel('site', 'theme.anim.speed', 'Speed', [['gentle', 'Gentle'], ['normal', 'Normal'], ['quick', 'Quick']]) + F.chk('site', 'theme.anim.hover', 'Pictures and buttons respond when pointed at') + '<p class="hint">Press <b>Preview</b> to watch them. Visitors who ask for less motion see none.</p>') +
    grp('seo', 'Search and sharing', F.text('site', 'seo.title', 'Page title (Google and the browser tab)') + F.area('site', 'seo.description', 'Description', 3) + F.img('site', 'seo.image', 'share picture') + F.text('site', 'seo.url', 'Your website address', 'https://yourdomain/') + '<p class="hint">Facebook and Messenger only read what is written into the file itself. After changing the title or share picture, press the button below and upload the new <b>index.html</b> to your website.</p><button type="button" data-more="share">Download share-ready index.html</button>');
}
function openDesign(k) { OPEN = { [k]: true }; showTab('design'); $('#left').classList.add('open'); const el = $(`[data-grp="${k}"]`); if (el) el.scrollIntoView({ block: 'start' }); }
function inboxView() {
  if (ENQ === null) { loadInbox(); return '<p class="hint">Loading…</p>'; }
  const enq = ENQ.length ? ENQ.map(x => `<div class="card enq${x.seen ? '' : ' new'}"><b>${esc(x.name)}</b><span class="hint">${esc(new Date(x.ts).toLocaleString())}${x.date ? ' · event: ' + esc(x.date) : ''}</span><a href="${/@/.test(x.contact) ? 'mailto:' : 'tel:'}${esc(x.contact)}">${esc(x.contact)}</a><p>${esc(x.message || '')}</p><div class="tools"><button type="button" data-seen="${x.id}">${x.seen ? 'Mark as new' : 'Mark as read'}</button><button type="button" class="danger" data-enqdel="${x.id}">Delete</button></div></div>`).join('') : '<p class="hint">No inquiries yet. Messages from the contact form appear here.</p>';
  const news = NEWS === false ? '<p class="hint">Run <b>site.sql</b> in Supabase to collect newsletter sign-ups.</p>' : !NEWS || !NEWS.length ? '<p class="hint">No newsletter sign-ups yet.</p>' : `<button type="button" data-newscsv>Download the list (CSV)</button>` + NEWS.map(x => `<div class="li"><span class="name">${esc(x.email)}</span><span class="hint">${esc(new Date(x.ts).toLocaleDateString())}</span><button type="button" class="mini danger" data-newsdel="${x.id}">✕</button></div>`).join('');
  return `<button type="button" data-inboxreload>↻ Check again</button><h3>Inquiries</h3>${enq}<h3>Newsletter</h3>${news}`;
}
let inboxBusy = false;
async function loadInbox() {
  if (inboxBusy) return; inboxBusy = true;
  try { ENQ = (await rpc('enquiries_list')) || []; } catch (e) { ENQ = []; toast(niceErr(e)); }
  try { NEWS = (await rpc('newsletter_list')) || []; } catch (e) { NEWS = e.message === 'sql' ? false : []; }
  inboxBusy = false; inboxDot(); if (TAB === 'inbox') panel();
}
const inboxDot = () => { const b = $('.rail [data-tab="inbox"]'), n = (ENQ || []).filter(x => !x.seen).length; b.innerHTML = 'Inbox' + (n ? `<span class="dot" title="${n} new"></span>` : ''); };
function panel() {
  const el = $('#panel'), keep = el.scrollTop, a = document.activeElement;
  if (a && el.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName) && a.type !== 'checkbox' && a.type !== 'file') return;
  el.innerHTML = VIEW[TAB](); el.scrollTop = keep;
}
const panels = () => { panel(); inspector(); };
function showTab(t) { TAB = t; $$('.rail button').forEach(b => b.setAttribute('aria-selected', b.dataset.tab === t)); $('#panel').scrollTop = 0; panel(); if (innerWidth <= 860) $('#left').classList.add('open'); }

/* ---------- panel events (both sides work the same way) ---------- */
function valueOf(el) {
  if (el.type === 'checkbox') return el.checked;
  if (el.hasAttribute('data-num')) return el.value === '' ? '' : +el.value;
  if (el.hasAttribute('data-lines')) return el.value.split('\n').map(s => s.trim()).filter(Boolean);
  if (el.hasAttribute('data-richtext')) return esc(el.value).replace(/\n/g, '<br>');
  return el.value;
}
function bindInput(e) {
  const el = e.target;
  if (el.dataset.b !== undefined && el.dataset.s) {
    const s = el.dataset.s, p = el.dataset.b, typed = el.type === 'text' || el.tagName === 'TEXTAREA' || el.type === 'number' || el.hasAttribute('data-keep');
    if (e.type === 'change' && typed && el.type !== 'range' && el.type !== 'color') { setTimeout(panels, 0); return; } /* leaving a box: show anything that depends on it */
    if (e.type === 'input' && !typed) return;
    const id = (SEL && (SEL.iid || SEL.sid)) || PAGE;
    change(() => { const o = scopeObj(s); if (o) setP(o, p, valueOf(el)); }, { group: s + id + p, keepPanels: typed });
    if (!typed) panels();
  }
}
['#panel', '#insp'].forEach(sel => { $(sel).addEventListener('input', bindInput); $(sel).addEventListener('change', async e => {
  const el = e.target, d = el.dataset;
  if (d.up) { const [s, p] = d.up.split('|'), target = scopeObj(s), file = el.files[0]; if (file && target) { await addPictures([file], u => change(() => { const o = scopeObj(s); if (o) setP(o, p, u); })); } el.value = ''; return; }
  if (el.hasAttribute('data-galup')) { const iid = SEL && SEL.iid, files = [...el.files]; el.value = ''; if (!files.length || !iid) return;
    await addPictures(files, u => change(() => { const it = findItem(iid).item, empty = it.pics.find(x => !x.src); if (empty) empty.src = u; else it.pics.push({ src: u, alt: '' }); }, { group: 'gal' + iid })); return; }
  if (d.linksel) { const [s, p] = d.linksel.split('|'); change(() => setP(scopeObj(s), p, el.value === 'custom' ? 'https://' : el.value)); return; }
  if (d.md) { const [p, part] = d.md.split('|'), v = String(getP(D, p) || '01-01'), two = n => ('0' + n).slice(-2); change(() => setP(D, p, part === 'm' ? two(el.value) + '-' + v.slice(3) : v.slice(0, 2) + '-' + two(el.value))); return; }
  if (el.hasAttribute('data-slug')) { const p = curPage(); change(() => { p.slug = uniqueSlug(el.value || p.name, p); }); el.value = curPage().slug; return; }
  bindInput(e);
}); $(sel).addEventListener('click', onPanelClick); });
$('#panel').addEventListener('toggle', e => { const g = e.target.closest && e.target.closest('[data-grp]'); if (g) OPEN[g.dataset.grp] = g.open; }, true);
async function onPanelClick(e) {
  const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.do) return doAct(d.do);
  if (b.hasAttribute('data-addhere')) { ADDAT = { sid: SEL.sid, col: 0 }; return showTab('add'); }
  if (d.additem) return addItem(d.additem);
  if (d.addblock) return addSection(+d.addblock);
  if (d.design) return openDesign(d.design);
  if (d.clear) { const [s, p] = d.clear.split('|'); return change(() => setP(scopeObj(s), p, '')); }
  if (d.rm) { const [s, p] = d.rm.split('|'); return change(() => setP(scopeObj(s), p, '')); }
  if (d.la) { const [s, p, kind] = d.la.split('|'); return change(() => { const o = scopeObj(s); let list = getP(o, p); if (!Array.isArray(list)) { list = []; setP(o, p, list); } list.push(NEW_ENTRY[kind]()); }); }
  if (d.ld) { const [s, p, k] = d.ld.split('|'); return change(() => getP(scopeObj(s), p).splice(+k, 1)); }
  if (d.lm) { const [s, p, k, by] = d.lm.split('|'); return change(() => { const list = getP(scopeObj(s), p), i = +k, j = i + +by; if (j >= 0 && j < list.length) { const t = list[i]; list[i] = list[j]; list[j] = t; } }); }
  if (d.open) { PAGE = d.open; SEL = null; draw(); panels(); fwin().scrollTo(0, 0); return; }
  if (d.pg) { const [act, id] = d.pg.split('|'), p = D.pages.find(x => x.id === id); if (!p) return;
    if (act === 'menu') return change(() => { p.menu = p.menu === false; });
    if (act === 'hide') { if (!p.hidden && D.pages.filter(x => !x.hidden).length < 2) return toast('At least one page has to stay visible.'); return change(() => { p.hidden = !p.hidden; }); }
    if (act === 'dup') { PAGE = id; const c = makePage('copy'); return change(() => { D.pages.splice(D.pages.indexOf(p) + 1, 0, c); PAGE = c.id; SEL = null; }); }
    if (act === 'del') { if (D.pages.length < 2 || !confirm(`Delete the page “${p.name}” and everything on it? (Undo brings it back. To keep it for later, hide it instead.)`)) return;
      return change(() => { D.pages.splice(D.pages.indexOf(p), 1); if (PAGE === id) PAGE = D.pages[0].id; if (!D.pages.some(x => !x.hidden)) D.pages[0].hidden = false; SEL = null; }); } return; }
  if (b.hasAttribute('data-newpage')) { const c = makePage($('#newPage').value); change(() => { D.pages.push(c); PAGE = c.id; SEL = null; }); fwin().scrollTo(0, 0); return; }
  if (d.layout) { change(() => { D.layout = d.layout; }); return; }
  if (d.osel) { const [k, id] = d.osel.split(':'); if (k === 's') select({ sid: id }, { scroll: true }); else { const x = findItem(id); select({ sid: x.sec.id, iid: id }, { scroll: true }); } return; }
  if (d.oact) { const [act, ref] = d.oact.split('|'), [k, id] = ref.split(':'); return doAct(act, k === 's' ? { sid: id } : { iid: id, sid: findItem(id).sec.id }); }
  if (d.preset) return change(() => { D.theme.colors = Object.assign({}, L.PALETTE, PRESETS[d.preset][1]); });
  if (d.season) { SEASONPV = SEASONPV === d.season ? undefined : d.season; draw(); panel(); return; }
  if (d.more) return more(d.more);
  if (b.hasAttribute('data-inboxreload')) { ENQ = null; return panel(); }
  if (d.seen) { const x = ENQ.find(y => String(y.id) === d.seen); try { await rpc('enquiry_mark', { p_id: x.id, p_seen: !x.seen }); x.seen = !x.seen; inboxDot(); panel(); } catch (er) { toast(niceErr(er)); } return; }
  if (d.enqdel) { if (!confirm('Delete this message for good?')) return; try { await rpc('enquiry_delete', { p_id: +d.enqdel }); ENQ = ENQ.filter(y => String(y.id) !== d.enqdel); inboxDot(); panel(); } catch (er) { toast(niceErr(er)); } return; }
  if (d.newsdel) { if (!confirm('Remove this address from the list for good?')) return; try { await rpc('newsletter_delete', { p_id: +d.newsdel }); NEWS = NEWS.filter(y => String(y.id) !== d.newsdel); panel(); } catch (er) { toast(niceErr(er)); } return; }
  if (b.hasAttribute('data-newscsv')) { const cell = v => '"' + String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"'; /* a leading = or + must not run as a formula */
    return save('newsletter.csv', 'email,joined\r\n' + NEWS.map(x => cell(x.email) + ',' + cell(new Date(x.ts).toISOString())).join('\r\n') + '\r\n', 'text/csv'); }
}

/* dragging in the lists (pages and outline). Pointer events, so it works with a mouse and with touch. */
$('#panel').addEventListener('pointerdown', e => {
  const g = e.target.closest('.grip'), row = g && g.closest('[data-o]'); if (!row || e.button > 0) return; e.preventDefault();
  const [kind, id] = row.dataset.o.split(':'), box = row.parentElement, panelEl = $('#panel'); let target = null, after = false;
  const rows = () => [...box.querySelectorAll('[data-o]')].filter(r => r !== row && (kind === 'p' ? r.dataset.o[0] === 'p' : kind === 's' ? r.dataset.o[0] === 's' : true));
  const clear = () => box.querySelectorAll('.dbefore,.dafter').forEach(r => r.classList.remove('dbefore', 'dafter'));
  row.classList.add('dragging');
  const move = ev => { const pr = panelEl.getBoundingClientRect(); if (ev.clientY < pr.top + 40) panelEl.scrollTop -= 12; else if (ev.clientY > pr.bottom - 40) panelEl.scrollTop += 12;
    clear(); const list = rows(); target = list.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; }) || null; after = !target; const mark = target || list[list.length - 1]; if (mark) mark.classList.add(after ? 'dafter' : 'dbefore'); };
  let moved = false; const m2 = ev => { moved = true; move(ev); };
  const up = () => { removeEventListener('pointermove', m2); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); clear(); row.classList.remove('dragging'); if (!moved) return;
    const tid = target ? target.dataset.o.split(':')[1] : null, tkind = target ? target.dataset.o[0] : '';
    if (kind === 'p') change(() => { const a = D.pages.findIndex(p => p.id === id), [pg] = D.pages.splice(a, 1), at = tid ? D.pages.findIndex(p => p.id === tid) : D.pages.length; D.pages.splice(at, 0, pg); });
    else if (kind === 's') moveSection(id, tid);
    else { if (tkind === 'i') { const t = findItem(tid); moveItem(id, t.sec.id, t.item.col || 0, tid); }
      else { const bl = curPage().blocks, ti = tid ? bl.findIndex(s => s.id === tid) : bl.length, sec = bl[Math.max(0, ti - 1)]; if (sec) moveItem(id, sec.id, 0, null); } }
    panel(); };
  addEventListener('pointermove', m2); addEventListener('pointerup', up); addEventListener('pointercancel', up);
});

/* ---------- top bar ---------- */
const WIDTHS = { desktop: 1280, tablet: 820, phone: 390 };
function fit() {
  const stage = $('#stage'), box = $('#frameBox'), W = stage.clientWidth, H = stage.clientHeight, want = PREVIEW && DEVICE === 'desktop' ? W : WIDTHS[DEVICE];
  const k = DEVICE === 'desktop' ? Math.min(1, W / Math.max(want, 1)) : Math.min(1, W / want), width = DEVICE === 'desktop' ? Math.max(want, W) : want;
  box.style.width = width + 'px'; box.style.height = (H / k) + 'px'; box.style.transform = k < 1 ? `scale(${k})` : '';
  box.style.marginLeft = box.style.marginRight = width > W ? `${(W - width) / 2}px` : '0';
}
addEventListener('resize', () => { fit(); setTimeout(placeBar, 50); });
$$('[data-device]').forEach(x => x.setAttribute('aria-pressed', x.dataset.device === DEVICE));
$$('[data-device]').forEach(b => b.addEventListener('click', () => { DEVICE = b.dataset.device; $$('[data-device]').forEach(x => x.setAttribute('aria-pressed', x === b)); fit(); setTimeout(placeBar, 60); }));
$('#darkPv').addEventListener('click', e => { DARKPV = !DARKPV; e.currentTarget.setAttribute('aria-pressed', DARKPV); e.currentTarget.textContent = DARKPV ? '☀' : '☾'; draw(); });
$('#pageSel').addEventListener('change', e => { PAGE = e.target.value; SEL = null; ADDAT = null; draw(); panels(); fwin().scrollTo(0, 0); });
$('#undo').addEventListener('click', () => travel(UNDO, REDO)); $('#redo').addEventListener('click', () => travel(REDO, UNDO));
$('#publish').addEventListener('click', publish);
function setPreview(on) { PREVIEW = on; SEL = null; $('#app').classList.toggle('pv', on); fit(); draw(); panels(); fwin().scrollTo(0, 0); }
$('#preview').addEventListener('click', () => setPreview(true)); $('#previewClose').addEventListener('click', () => setPreview(false));
$('#moreBtn').addEventListener('click', e => { e.stopPropagation(); $('#more').hidden = !$('#more').hidden; });
document.addEventListener('click', e => { if (!e.target.closest('.menu')) $('#more').hidden = true; });
$('#more').addEventListener('click', e => { const b = e.target.closest('[data-more]'); if (b) { $('#more').hidden = true; more(b.dataset.more); } });
$$('[data-drawer]').forEach(b => b.addEventListener('click', () => { const t = b.dataset.drawer === 'left' ? $('#left') : $('#right'), other = t === $('#left') ? $('#right') : $('#left'); other.classList.remove('open'); t.classList.toggle('open'); }));
$('#stage').addEventListener('click', () => { $('#left').classList.remove('open'); $('#right').classList.remove('open'); });
$$('.rail button').forEach(b => b.addEventListener('click', () => { if (b.dataset.tab !== 'add') ADDAT = null; showTab(b.dataset.tab); }));
$('#openSite').addEventListener('click', function () { this.href = 'index.html?v=' + Date.now(); });
addEventListener('keydown', e => { if (D && !$('#app').hidden) keys(e, /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)); });
addEventListener('beforeunload', e => { if (D && saveState !== 'saved') { e.preventDefault(); e.returnValue = ''; } });
function save(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
async function more(what) {
  if (what === 'config') return save('config.js', 'window.LP_SITE = ' + JSON.stringify({ url: CFG.url, key: CFG.key }) + ';\n', 'text/javascript');
  if (what === 'share') { save('index.html', L.shell({ title: D.seo.title || D.brand.name, description: D.seo.description, image: D.seo.image, url: D.seo.url }), 'text/html'); return toast('Upload this index.html to your website so shared links show your title and picture.'); }
  if (what === 'reset') { if (!confirm('Replace everything in the draft with the starting design? Your live site is not changed until you Publish, and Undo brings your draft back.')) return;
    return change(() => { D = L.starter(LIVEROW); PAGE = D.pages[0].id; SEL = null; }); }
  if (what === 'out') { await saveDraft(); authSave(null); location.reload(); return; }
  if (what === 'history') {
    const dlg = $('#dlg'); dlg.innerHTML = '<h3>Earlier published versions</h3><p class="hint">Loading…</p>'; dlg.showModal();
    let list; try { list = await rpc('site_history_list'); } catch (e) { dlg.innerHTML = `<h3>Earlier published versions</h3><p class="warn">${esc(e.message === 'sql' ? 'Run site.sql in Supabase to keep a history of published versions.' : niceErr(e))}</p><button data-close>Close</button>`; return; }
    dlg.innerHTML = `<h3>Earlier published versions</h3><p class="hint">Bringing one back only changes your draft. Press Publish to make it live.</p><div class="list">${list.length ? list.map(x => `<div class="li"><span class="name">Replaced ${esc(new Date(x.ts).toLocaleString())}${x.by ? ' by ' + esc(x.by) : ''}</span><button class="mini" data-restore="${x.id}">Bring back</button></div>`).join('') : '<p class="hint">Nothing yet: the first one appears after your second Publish.</p>'}</div><p><button data-close>Close</button></p>`;
  }
}
$('#dlg').addEventListener('click', async e => {
  if (e.target.closest('[data-close]')) return $('#dlg').close();
  const r = e.target.closest('[data-restore]'); if (!r) return;
  try { const v = await rpc('site_history_get', { p_id: +r.dataset.restore }); if (!v) return toast('That version is no longer kept.'); $('#dlg').close(); change(() => { D = L.normalise(v); if (!D.pages.some(p => p.id === PAGE)) PAGE = D.pages[0].id; SEL = null; }); toast('Brought back into your draft. Press Publish to make it live.'); }
  catch (er) { toast(niceErr(er)); }
});

/* ---------- start ---------- */
function showLogin(msg) { $('#app').hidden = true; $('#login').hidden = false; $('#cfgBox').hidden = !!(CFG.url && CFG.key); $('#lErr').textContent = msg || ''; const a = authLoad(); if (a && a.email && !$('#lMail').value) $('#lMail').value = a.email; }
function readCfg() { const u = $('#cUrl').value.trim().replace(/\/+$/, ''), k = $('#cKey').value.trim(); if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/i.test(u) || !k) return false; CFG = { url: u, key: k }; store.set('an.cfg', JSON.stringify(CFG)); return true; }
$('#lGo').addEventListener('click', async () => {
  const err = $('#lErr'); err.textContent = '';
  if (!$('#cfgBox').hidden && !readCfg()) { err.textContent = 'Enter the project URL and publishable key.'; return; }
  try { authSave(authFrom(await authCall('token?grant_type=password', { email: $('#lMail').value.trim(), password: $('#lPass').value }))); $('#lPass').value = ''; await enter(); }
  catch (e) { err.textContent = niceErr(e); }
});
$('#lPass').addEventListener('keydown', e => { if (e.key === 'Enter') $('#lGo').click(); });
async function enter() {
  try {
    const me = await rpc('staff_me');
    if (!me || me.role !== 'owner') { showLogin('Only owners can edit the website. Ask an owner to change it, or to make you an owner on the analytics page (People tab).'); return; } /* the shared sign-in is kept: the analytics page still works for a manager */
    $('#who').textContent = me.email; if (window.dbNote) dbNote(CFG);
    let draft = null, note = '';
    try { const r = await rpc('site_draft_get'); HASSQL = true; LIVEROW = r.live || {}; STAMP = r.stamp || ''; draft = r.draft && r.draft.data; if (draft && r.draft.by && r.draft.by !== me.email) note = 'You are continuing a draft last saved by ' + r.draft.by + '.'; }
    catch (e) { if (e.message !== 'sql') throw e; HASSQL = false; LIVEROW = (await rpc('site_get')) || {}; note = 'Run site.sql in Supabase to keep private drafts, a history and newsletter sign-ups. Until then drafts stay in this browser.'; }
    PUBLISHED = isObj(LIVEROW.v2) ? JSON.stringify(L.normalise(clone(LIVEROW.v2))) : '';
    if (!HASSQL) { try { const k = JSON.parse(store.get('lp.draft') || 'null'); if (k && k.base === PUBLISHED) draft = k.data; } catch (e) {} }
    D = draft ? L.normalise(clone(draft)) : L.fromRow(LIVEROW); PAGE = D.pages[0].id; UNDO = []; REDO = []; saveState = 'saved'; SEL = null;
    $('#login').hidden = true; $('#app').hidden = false; fit(); await loadCanvas(); draw(); panels();
    if (note) toast(note);
    rpc('enquiries_list').then(l => { ENQ = l || []; inboxDot(); rpc('newsletter_list').then(n => { NEWS = n || []; }).catch(e => { NEWS = e.message === 'sql' ? false : []; }); }).catch(() => {});
  } catch (e) { showLogin(niceErr(e)); }
}
(async () => { AUTH = authLoad(); if (CFG.url && CFG.key && AUTH) await enter(); else showLogin(); })();
})();
