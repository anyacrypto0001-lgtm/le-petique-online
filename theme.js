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
  /* light or dark, chosen the same way as on the website */
  function mode(t){
    if(!t.darkOn)return'light';var m='';try{m=localStorage.getItem('lp.mode')||''}catch(e){}
    if(m==='light'||m==='dark')return m;
    return t.darkDef==='dark'||(t.darkDef==='device'&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';
  }
  function fam(f){return"'"+f+"',Georgia,serif"}
  function vars(list){return Object.keys(list).map(function(k){return'--'+k+':'+list[k]}).join(';')}

  /* each page's own colour names. Status and chart colours are left alone. */
  var PAGES={
    guest:function(t){var m=mode(t),c=t[m];
      return':root{color-scheme:'+m+';'+vars({a:c.accent,'on-a':c.onaccent,bg:c.bg,card:c.band,ink:c.ink,mute:c.soft,line:c.line,hf:fam(t.head),bf:fam(t.body)})+'}'},
    /* the app's download page (made by WindowApp's release.ps1): the guest page's names, and the logo that suits light or dark
       (the website's own choice can differ from the device's, so the page's media query alone isn't enough) */
    download:function(t){var m=mode(t);
      return PAGES.guest(t)+(m==='dark'?'.lp-l{display:none!important}.lp-d{display:inline!important}':'.lp-d{display:none!important}.lp-l{display:inline!important}')},
    analytics:function(t){
      function set(c,dark){var s=dark?c.band:mix(c.bg,'#ffffff',.55),m=contrast(c.soft,s)<3?c.ink:c.soft;
        return vars({bg:c.bg,surface:s,line:c.line,grid:mix(c.line,s,.5),text:c.ink,text2:m,muted:m,accent:c.accent,'on-accent':c.onaccent})}
      return':root{'+set(t.light,false)+'}@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){'+set(t.dark,true)+'}}:root[data-theme="dark"]{'+set(t.dark,true)+'}'+
        'body{font-family:'+fam(t.body)+'}'+(t.head===t.body?'':'h1,h2{font-family:'+fam(t.head)+'}')+'h1 span,h1 span[style]{color:var(--text2)!important}'},
    siteeditor:function(t){var m=mode(t),c=t[m],dark=m==='dark',panel=mix(c.bg,c.band,.5),soft=contrast(c.soft,c.band)<3?c.ink:c.soft;
      return':root{color-scheme:'+m+';'+vars({a:c.accent,'on-a':c.onaccent,bg:c.bg,panel:panel,panel2:dark?c.band:mix(c.bg,'#ffffff',.6),ink:c.ink,mute:soft,line:c.line,bad:dark?'#ff9d94':'#a3261f',good:dark?'#8fd9a3':'#1e6b35'})+'}'+
        'button.go{color:var(--on-a)}html,body{font-family:'+fam(t.body)+'}.stage{background:'+mix(c.line,c.bg,.35)+'}'}
  };
  function paint(page,t){
    if(!t||!PAGES[page])return false;
    var st=document.getElementById('lp-sitetheme');if(!st){st=document.createElement('style');st.id='lp-sitetheme';document.head.appendChild(st)}
    st.textContent=PAGES[page](t);
    var href='https://fonts.googleapis.com/css2?'+[t.head,t.body].filter(function(f,i,a){return a.indexOf(f)===i}).map(function(f){return'family='+f.replace(/ /g,'+')}).join('&')+'&display=swap';
    var l=document.getElementById('lp-sitefont');if(!l){l=document.createElement('link');l.id='lp-sitefont';l.rel='stylesheet';document.head.appendChild(l)}
    if(l.getAttribute('href')!==href)l.href=href;
    var meta=document.querySelector('meta[name=theme-color]');if(meta&&(page==='guest'||page==='download'))meta.content=t[mode(t)].bg;
    return true;
  }
  function read(k){try{return JSON.parse(localStorage.getItem(k)||'null')}catch(e){return null}}
  function apply(page){
    /* the last copy first (or the website's own, saved on this phone), so the page doesn't change colour while you look */
    var kept=read('lp.theme');paint(page,parse(kept||read('lp.site')));
    var cfg=window.LP_SITE||read('an.cfg')||{},get=null;
    if(/^https:\/\/[a-z0-9]+\.supabase\.co$/i.test(cfg.url||'')&&cfg.key)get=fetchRow(cfg.url,cfg.key);
    else if(page==='analytics'&&/^(localhost|127\.0\.0\.1)$/.test(location.hostname)) /* the booth laptop's own analytics: the booth keeps a copy */
      get=fetch('/api/sitetheme').then(function(r){if(!r.ok)throw new Error('HTTP '+r.status);return r.json()});
    if(!get)return;
    get.then(function(row){
      if(!Object.keys(obj(row)).length&&page==='analytics'&&!cfg.url)return; /* the booth has no copy yet */
      var s=slim(row),t=parse(s);
      try{localStorage.setItem('lp.theme',JSON.stringify(s))}catch(e){}
      if(!paint(page,t)){var st=document.getElementById('lp-sitetheme');if(st)st.remove()}
    }).catch(function(){});
  }
  window.LPTheme={parse:parse,slim:slim,fetchRow:fetchRow,mode:mode,contrast:contrast,on:on};
  /* The app's download page is for staff: without the analytics sign-in (an.auth, a refresh token is enough) it sends
     you to analytics to sign in. Only tidiness: the zip and latest.json stay public, because booths update from them.
     It lives here so it changes with this file, without a new release. */
  function staffOnly(){
    var a=read('an.auth');if(a&&(a.refresh||a.access))return true;
    location.replace('../analytics.html');return false;
  }
  /* links to the other pages, in place of the page's single "Back to the website" */
  function downloadMenu(){
    var h=document.querySelector('header');if(!h||document.getElementById('lp-nav'))return;
    var st=document.createElement('style');
    st.textContent='header{flex-wrap:wrap;gap:8px 16px}header .back{display:none!important}#lp-nav{display:flex;flex-wrap:wrap;gap:6px;margin-left:auto}'+
      '#lp-nav a{color:var(--ink);text-decoration:none;font-size:14px;padding:6px 12px;border-radius:999px;box-shadow:inset 0 0 0 1px var(--line);white-space:nowrap}#lp-nav a:hover{background:var(--card)}';
    document.head.appendChild(st);
    var n=document.createElement('nav');n.id='lp-nav';n.setAttribute('aria-label','Other pages');
    [['../analytics.html','Analytics'],['../editor.html','Design editor'],['../site-editor.html','Website editor'],['../','Website']].forEach(function(x){
      var l=document.createElement('a');l.href=x[0];l.textContent=x[1];n.appendChild(l)});
    h.appendChild(n);
  }
  var me=document.currentScript,page=me&&me.getAttribute('data-page');
  if(page==='download'&&staffOnly()){if(document.readyState==='loading')addEventListener('DOMContentLoaded',downloadMenu);else downloadMenu()}
  if(page){apply(page);var was=page;addEventListener('storage',function(e){if(e.key==='lp.mode')paint(was,parse(read('lp.theme')))})}
})();
