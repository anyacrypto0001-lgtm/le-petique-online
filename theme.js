/* One theme everywhere: the colours and fonts chosen in the Website editor, for the other pages.
   The guest page, the app's download page, analytics and website editor load this file with data-page="…"; the booth page has it built in
   (web/page.html) and uses LPTheme.parse. Without a project, internet or a website theme, every page keeps its own look.
   Upload this file next to config.js. */
(function(){
  /* the website's own starting colours: keep in step with PALETTE and DARK in site.js */
  var PALETTE={bg:'#F8F4EC',band:'#E8DED0',line:'#D8CFC0',accent:'#B8A58F',soft:'#6B6258',ink:'#000000'};
  var DARK={bg:'#14120F',band:'#201C18',line:'#3A342D',accent:'#B8A58F',soft:'#BDB3A6',ink:'#F8F4EC'};
  function obj(v){return v&&typeof v==='object'&&!Array.isArray(v)?v:{}}
  function hex(v,d){return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v||'')?v:d}
  function rgb(h){h=h.slice(1);if(h.length===3)h=h.replace(/./g,'$&$&');var n=parseInt(h,16);return[n>>16&255,n>>8&255,n&255]}
  function lum(h){var c=rgb(h).map(function(v){v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)});return .2126*c[0]+.7152*c[1]+.0722*c[2]}
  function contrast(a,b){var x=lum(a),y=lum(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)}
  function on(bg){return contrast(bg,'#000000')>=contrast(bg,'#ffffff')?'#000000':'#ffffff'}
  function mix(a,b,t){var x=rgb(a),y=rgb(b);return'#'+x.map(function(v,i){return('0'+Math.round(v+(y[i]-v)*t).toString(16)).slice(-2)}).join('')}
  function font(f){return /^[A-Za-z0-9 ]{2,40}$/.test(f||'')?f:'Playfair Display'}
  function colours(given,base){
    var c={},k;for(k in base)c[k]=hex(obj(given)[k],base[k]);
    /* a choice that would be hard to read is swapped for one that isn't */
    if(contrast(c.ink,c.bg)<4.5)c.ink=on(c.bg);
    if(contrast(c.soft,c.bg)<3)c.soft=c.ink;
    c.onaccent=on(c.accent);return c;
  }
  /* the website row (site_get) → a theme. A site that was never published shows its built-in colours (starter() in site.js),
     so a real row without v2 gives those. An empty or unreadable row means "not known": null, keep the page's own look. */
  function parse(row){
    row=obj(row);if(!Object.keys(row).length)return null;
    var v=obj(row.v2);
    var T=obj(v.theme),D=obj(v.dark);
    return{light:colours(T.colors,PALETTE),dark:colours(D.colors,DARK),head:font(T.headFont),body:font(T.bodyFont),darkOn:D.on!==false,darkDef:D.def==='dark'||D.def==='device'?D.def:'light'};
  }
  /* just what parse() reads, to keep a copy of: no words, links or keys */
  function slim(row){var v=obj(obj(row).v2),T=obj(v.theme),D=obj(v.dark);
    return{v2:{theme:{colors:T.colors,headFont:T.headFont,bodyFont:T.bodyFont},dark:{on:D.on,def:D.def,colors:D.colors}}}}
  function fetchRow(url,key){
    var h={apikey:key,'Content-Type':'application/json'};if(/^eyJ/.test(key))h.Authorization='Bearer '+key;
    return fetch(String(url).replace(/\/+$/,'')+'/rest/v1/rpc/site_get',{method:'POST',headers:h,body:'{}'}).then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json()}).then(function(j){if(!j||typeof j!=='object'||Array.isArray(j))throw new Error('no website');return j});
  }
  /* Light or dark: ONE choice for every page (lp.mode, the same key the website's own button uses), so switching on
     any page switches them all, open tabs included. Without a choice: the website's default, or the device.
     Staff pages (STAFF) may always switch; guest-facing ones keep the website's "no dark mode". */
  var STAFF={analytics:1,siteeditor:1,download:1};
  function dev(){return!!(window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)}
  function saved(){var m='';try{m=localStorage.getItem('lp.mode')||''}catch(e){}return m==='light'||m==='dark'?m:''}
  function mode(t,staff){
    if(!t)return saved()||(dev()?'dark':'light');
    if(!t.darkOn&&!staff)return'light';
    return saved()||(t.darkOn&&(t.darkDef==='dark'||(t.darkDef==='device'&&dev()))?'dark':'light');
  }
  function fam(f){return"'"+f+"',Georgia,serif"}
  function vars(list){return Object.keys(list).map(function(k){return'--'+k+':'+list[k]}).join(';')}

  /* each page's own colour names, in light or dark (m). Status and chart colours are left alone. */
  var PAGES={
    guest:function(t,m){var c=t[m];
      return':root{color-scheme:'+m+';'+vars({a:c.accent,'on-a':c.onaccent,bg:c.bg,card:c.band,ink:c.ink,mute:c.soft,line:c.line,hf:fam(t.head),bf:fam(t.body)})+'}'},
    /* the app's download page (made by WindowApp's release.ps1): the guest page's names, and the logo that suits light or dark
       (the website's own choice can differ from the device's, so the page's media query alone isn't enough) */
    download:function(t,m){
      return PAGES.guest(t,m)+(m==='dark'?'.lp-l{display:none!important}.lp-d{display:inline!important}':'.lp-d{display:none!important}.lp-l{display:inline!important}')},
    /* analytics switches with data-theme on <html> (set by refresh), so both sets are written */
    analytics:function(t){
      function set(c,dark){var s=dark?c.band:mix(c.bg,'#ffffff',.55),m=contrast(c.soft,s)<3?c.ink:c.soft;
        return vars({bg:c.bg,surface:s,line:c.line,grid:mix(c.line,s,.5),text:c.ink,text2:m,muted:m,accent:c.accent,'on-accent':c.onaccent})}
      return':root{'+set(t.light,false)+'}@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){'+set(t.dark,true)+'}}:root[data-theme="dark"]{'+set(t.dark,true)+'}'+
        'body{font-family:'+fam(t.body)+'}'+(t.head===t.body?'':'h1,h2{font-family:'+fam(t.head)+'}')+'h1 span,h1 span[style]{color:var(--text2)!important}'},
    siteeditor:function(t,m){var c=t[m],dark=m==='dark',panel=mix(c.bg,c.band,.5),soft=contrast(c.soft,c.band)<3?c.ink:c.soft;
      return':root{color-scheme:'+m+';'+vars({a:c.accent,'on-a':c.onaccent,bg:c.bg,panel:panel,panel2:dark?c.band:mix(c.bg,'#ffffff',.6),ink:c.ink,mute:soft,line:c.line,bad:dark?'#ff9d94':'#a3261f',good:dark?'#8fd9a3':'#1e6b35'})+'}'+
        'button.go{color:var(--on-a)}html,body{font-family:'+fam(t.body)+'}.stage{background:'+mix(c.line,c.bg,.35)+'}'}
  };
  function paint(page,t,m){
    if(!t||!PAGES[page])return false;
    var st=document.getElementById('lp-sitetheme');if(!st){st=document.createElement('style');st.id='lp-sitetheme';document.head.appendChild(st)}
    st.textContent=PAGES[page](t,m);
    var href='https://fonts.googleapis.com/css2?'+[t.head,t.body].filter(function(f,i,a){return a.indexOf(f)===i}).map(function(f){return'family='+f.replace(/ /g,'+')}).join('&')+'&display=swap';
    var l=document.getElementById('lp-sitefont');if(!l){l=document.createElement('link');l.id='lp-sitefont';l.rel='stylesheet';document.head.appendChild(l)}
    if(l.getAttribute('href')!==href)l.href=href;
    var meta=document.querySelector('meta[name=theme-color]');if(meta&&(page==='guest'||page==='download'))meta.content=t[m].bg;
    return true;
  }
  function read(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}}
  var page='',cur=null;
  /* draws this page again in the light or dark now chosen. <html> gets lp-canswitch when its night-mode button may show. */
  function refresh(){
    if(!page)return;
    var t=cur||(page==='download'?parse({v2:{}}):null),staff=!!STAFF[page],m=mode(t,staff),r=document.documentElement;
    if(page==='analytics')r.setAttribute('data-theme',m); /* analytics' own colours and logo follow the shared choice */
    r.classList.toggle('lp-canswitch',staff||!!(t&&t.darkOn));
    if(!paint(page,t,m)){var st=document.getElementById('lp-sitetheme');if(st)st.remove()}
  }
  function setMode(m){if(m!=='light'&&m!=='dark')return;try{localStorage.setItem('lp.mode',m)}catch(e){}refresh()}
  /* the night-mode buttons: now = what the page shows (the booth's design editor knows it best), else worked out here */
  function toggle(now){
    if(now!=='light'&&now!=='dark')now=mode(cur||(page==='download'?parse({v2:{}}):null),page?!!STAFF[page]:true);
    var n=now==='dark'?'light':'dark';setMode(n);return n;
  }
  function apply(){
    /* the last copy first (or the website's own, saved on this phone), so the page doesn't change colour while you look */
    cur=parse(read('lp.theme')||read('lp.site'));refresh();
    var cfg=window.LP_SITE||read('an.cfg')||{},get=null;
    if(/^https:\/\/[a-z0-9]+\.supabase\.co$/i.test(cfg.url||'')&&cfg.key)get=fetchRow(cfg.url,cfg.key);
    else if(page==='analytics'&&/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) /* the booth laptop's own analytics: the booth keeps a copy */
      get=fetch('/api/sitetheme').then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json()});
    if(!get)return;
    get.then(function(row){
      if(!Object.keys(obj(row)).length&&page==='analytics'&&!cfg.url)return; /* the booth has no copy yet */
      var s=slim(row);cur=parse(s);
      try{localStorage.setItem('lp.theme',JSON.stringify(s))}catch(e){}
      refresh();
    }).catch(function(){});
  }
  window.LPTheme={parse:parse,slim:slim,fetchRow:fetchRow,mode:mode,contrast:contrast,on:on,setMode:setMode,toggle:toggle};
  /* analytics used to keep its own choice (an.theme): carried over once, so nobody's pages flip */
  try{var old=localStorage.getItem('an.theme');if(old){if(!saved()&&(old==='light'||old==='dark'))localStorage.setItem('lp.mode',old);localStorage.removeItem('an.theme')}}catch(e){}

  /* The app's download page is for staff: without the analytics sign-in (an.auth, a refresh token is enough) it sends
     you to analytics to sign in. Only tidiness: the zip and latest.json stay public, because booths update from them.
     It lives here so it changes with this file, without a new release. */
  function staffOnly(){
    var a=read('an.auth');if(a&&(a.refresh||a.access))return true;
    location.replace('../analytics.html');return false;
  }
  /* the download page's top bar, the same as analytics': logo and "Downloads", the night-mode button, and More ▾ with the other pages */
  function downloadBar(){
    var h=document.querySelector('header');if(!h||document.getElementById('lp-more'))return;
    var st=document.createElement('style');
    st.textContent='header{gap:10px 12px;justify-content:flex-start}header .back{display:none!important}.home img{height:30px}'+
      '.lp-t{font:600 18px/1 var(--hf);color:var(--mute);white-space:nowrap}.lp-acts{display:flex;gap:8px;margin-left:auto}'+
      '.lp-b{background:var(--card);border:1px solid var(--line);border-radius:8px;padding:6px 12px;min-height:36px;cursor:pointer;color:var(--ink);font:15px/1.2 var(--bf)}.lp-b:hover{border-color:var(--mute)}'+
      '.lp-menu{position:relative}.lp-menu>div{position:absolute;right:0;top:calc(100% + 6px);background:var(--bg);border:1px solid var(--line);border-radius:10px;padding:6px;display:grid;gap:2px;width:250px;max-width:calc(100vw - 32px);z-index:30;box-shadow:0 16px 40px rgba(0,0,0,.25);text-align:left}'+
      '.lp-menu>div[hidden]{display:none}.lp-menu a{display:block;color:var(--ink);text-decoration:none;padding:9px 10px;border-radius:6px;font-size:15px;line-height:1.3}'+
      '.lp-menu a small{display:block;font-size:12px;color:var(--mute)}.lp-menu a:hover,.lp-menu a:focus-visible{background:var(--card)}';
    document.head.appendChild(st);
    var home=h.querySelector('.home'),t=document.createElement('span');t.className='lp-t';t.textContent='Downloads';
    if(home)home.insertAdjacentElement('afterend',t);else h.insertBefore(t,h.firstChild);
    var b=document.createElement('button');b.type='button';b.className='lp-b';b.textContent='◐';b.title='Switch light and dark';b.setAttribute('aria-label','Switch light and dark');
    b.onclick=function(){toggle()};
    var acts=document.createElement('span');acts.className='lp-acts';acts.appendChild(b);h.appendChild(acts); /* the two buttons stay together on the right */
    var w=document.createElement('span');w.className='lp-menu';
    w.innerHTML='<button type="button" class="lp-b" id="lp-more" aria-haspopup="true" aria-expanded="false" aria-controls="lp-pages">More ▾</button><div id="lp-pages" hidden>'+
      '<a href="../analytics.html">Analytics<small>Stats, money and booths</small></a><a href="../editor.html">Design editor<small>Print templates and booth screens</small></a>'+
      '<a href="../site-editor.html">Website editor<small>Your public website</small></a><a href="../">Website<small>As your visitors see it</small></a></div>';
    acts.appendChild(w);
    var mb=w.firstChild,d=w.lastChild;
    function shut(){d.hidden=true;mb.setAttribute('aria-expanded','false')}
    mb.onclick=function(e){e.stopPropagation();var open=d.hidden;d.hidden=!open;mb.setAttribute('aria-expanded',String(open))};
    document.addEventListener('click',function(e){if(!w.contains(e.target))shut()});
    document.addEventListener('keydown',function(e){if(e.key==='Escape'&&!d.hidden){shut();mb.focus()}});
  }
  var me=document.currentScript;page=(me&&me.getAttribute('data-page'))||'';
  if(page==='download'&&staffOnly()){if(document.readyState==='loading')addEventListener('DOMContentLoaded',downloadBar);else downloadBar()}
  if(page){apply();addEventListener('storage',function(e){if(e.key==='lp.mode'||e.key==='lp.theme'){if(e.key==='lp.theme')cur=parse(read('lp.theme'));refresh()}})}
})();
