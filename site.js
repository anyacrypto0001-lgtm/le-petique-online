/* Le Petique website: the ONE renderer. The live site (index.html) and the editor's canvas (site-editor.html) both use it,
   so what you edit is what visitors see. Content is the "v2" part of the site_content row in Supabase (see site.sql). */
(function () {
'use strict';
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = () => Math.random().toString(36).slice(2, 9);
const clone = x => JSON.parse(JSON.stringify(x));
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const arr = x => Array.isArray(x) ? x : [];
/* pictures: web addresses and files next to the site only */
function safeUrl(u) { u = String(u || '').trim(); return /^(https?:\/\/|\/(?!\/)|\.\/|[\w-]+\/|[\w-]+\.(png|jpe?g|webp|gif)$)/i.test(u) && !/^javascript:/i.test(u) ? u : ''; }
/* links people may type: web, email, phone, a page of this site, or a place on the page */
function safeLink(u) { u = String(u || '').trim(); return /^(https?:\/\/|mailto:|tel:|#[\w-]*$|page:[\w-]+$|\?page=[\w-]+$)/i.test(u) ? u : ''; }
const hex = (v, d) => /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(v || '') ? v : d;
const lum = h => { h = String(h).replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); const n = parseInt(h, 16) || 0;
  const c = [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2]; };
const contrast = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);
const on = bg => contrast(bg, '#000000') >= contrast(bg, '#ffffff') ? '#000000' : '#ffffff';

/* words typed in the editor keep only simple formatting: everything else is removed */
const OK_TAGS = { B: 'b', STRONG: 'b', I: 'i', EM: 'i', U: 'u', A: 'a', BR: 'br' };
function sanitize(html) {
  const t = document.createElement('template'); t.innerHTML = String(html == null ? '' : html); /* a template never runs or loads anything */
  const walk = node => { let out = '';
    node.childNodes.forEach(n => {
      if (n.nodeType === 3) { out += esc(n.nodeValue); return; }
      if (n.nodeType !== 1) return;
      const tag = n.tagName;
      if (/^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT|SVG|MATH|NOSCRIPT)$/i.test(tag)) return;
      const keep = OK_TAGS[tag], inner = walk(n);
      if (keep === 'br') out += '<br>';
      else if (keep === 'a') { const h = safeLink(n.getAttribute('href')); out += h ? `<a href="${esc(h)}">${inner}</a>` : inner; }
      else if (keep) out += `<${keep}>${inner}</${keep}>`;
      else if (/^(DIV|P|LI|H[1-6])$/.test(tag)) out += (out && !/<br>$/.test(out) ? '<br>' : '') + inner; /* a new line stays a new line */
      else out += inner;
    });
    return out; };
  return walk(t.content);
}
const textOf = html => { const t = document.createElement('template'); t.innerHTML = sanitize(html).replace(/<br>/g, ' '); return t.content.textContent.trim(); };

/* QR encoder: a copy of const QR in web/js/templates.js (keep the two in step). It makes the socials QR codes in the browser: nothing is sent anywhere. */
const QR=(()=>{
  const ECC=[[-1,7,10,15,20,26,18,20,24,30,18,20,24,26,30,22,24,28,30,28,28,28,28,30,30,26,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    [-1,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26,26,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28,28],
    [-1,13,22,18,26,18,24,18,22,20,24,28,26,24,20,30,24,28,28,26,30,28,30,30,30,30,28,30,30,30,30,30,30,30,30,30,30,30,30,30,30],
    [-1,17,28,22,16,22,28,26,26,24,28,24,28,22,24,24,30,28,28,26,28,30,24,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30,30]];
  const NB=[[-1,1,1,1,1,1,2,2,2,2,4,4,4,4,4,6,6,6,6,7,8,8,9,9,10,12,12,12,13,14,15,16,17,18,19,19,20,21,22,24,25],
    [-1,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16,17,17,18,20,21,23,25,26,28,29,31,33,35,37,38,40,43,45,47,49],
    [-1,1,1,2,2,4,4,6,6,8,8,8,10,12,16,12,17,16,18,21,20,23,23,25,27,29,34,34,35,38,40,43,45,48,51,53,56,59,62,65,68],
    [-1,1,1,2,4,4,4,5,6,8,8,11,11,16,16,18,16,19,21,25,25,25,34,30,32,35,37,40,42,45,48,51,54,57,60,63,66,70,74,77,81]];
  const FMT=[1,0,3,2];
  const gmul=(x,y)=>{let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>>7)*0x11D);z^=((y>>>i)&1)*x}return z};
  const rawMods=v=>{let r=(16*v+128)*v+64;if(v>=2){const a=Math.floor(v/7)+2;r-=(25*a-10)*a-55;if(v>=7)r-=36}return r};
  const dataCw=(v,e)=>Math.floor(rawMods(v)/8)-ECC[e][v]*NB[e][v];
  function rsDiv(d){const r=new Array(d).fill(0);r[d-1]=1;let root=1;for(let i=0;i<d;i++){for(let j=0;j<d;j++){r[j]=gmul(r[j],root);if(j+1<d)r[j]^=r[j+1]}root=gmul(root,2)}return r}
  function rsRem(data,div){const r=new Array(div.length).fill(0);for(const b of data){const f=b^r.shift();r.push(0);div.forEach((c,i)=>{r[i]^=gmul(c,f)})}return r}
  const MASKS=[(x,y)=>(x+y)%2===0,(x,y)=>y%2===0,(x,y)=>x%3===0,(x,y)=>(x+y)%3===0,(x,y)=>(Math.floor(x/3)+Math.floor(y/2))%2===0,
    (x,y)=>x*y%2+x*y%3===0,(x,y)=>(x*y%2+x*y%3)%2===0,(x,y)=>((x+y)%2+x*y%3)%2===0];
  function encode(text,ecl){
    if(ecl===undefined)ecl=1;
    const bytes=Array.from(new TextEncoder().encode(text));let v,cap;
    for(v=1;v<=40;v++){cap=dataCw(v,ecl)*8;if(4+(v<10?8:16)+bytes.length*8<=cap)break}
    if(v>40)throw new Error('Text is too long for a QR code');
    const bits=[],put=(val,k)=>{for(let i=k-1;i>=0;i--)bits.push((val>>>i)&1)};
    put(4,4);put(bytes.length,v<10?8:16);bytes.forEach(b=>put(b,8));
    put(0,Math.min(4,cap-bits.length));put(0,(8-bits.length%8)%8);
    for(let p=0xEC;bits.length<cap;p^=0xEC^0x11)put(p,8);
    const data=[];for(let i=0;i<bits.length;i+=8){let b=0;for(let j=0;j<8;j++)b=(b<<1)|bits[i+j];data.push(b)}
    const nb=NB[ecl][v],el=ECC[ecl][v],raw=Math.floor(rawMods(v)/8),nshort=nb-raw%nb,slen=Math.floor(raw/nb),div=rsDiv(el),blocks=[];
    for(let i=0,k=0;i<nb;i++){const dat=data.slice(k,k+slen-el+(i<nshort?0:1));k+=dat.length;const ecc=rsRem(dat,div);if(i<nshort)dat.push(0);blocks.push(dat.concat(ecc))}
    const all=[];for(let i=0;i<blocks[0].length;i++)blocks.forEach((b,j)=>{if(i!==slen-el||j>=nshort)all.push(b[i])});
    const n=v*4+17,M=[],F=[];for(let i=0;i<n;i++){M.push(new Array(n).fill(false));F.push(new Array(n).fill(false))}
    const set=(x,y,d)=>{M[y][x]=d;F[y][x]=true};
    for(let i=0;i<n;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
    const finder=(x,y)=>{for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++){const d=Math.max(Math.abs(dx),Math.abs(dy)),X=x+dx,Y=y+dy;if(X>=0&&X<n&&Y>=0&&Y<n)set(X,Y,d!==2&&d!==4)}};
    finder(3,3);finder(n-4,3);finder(3,n-4);
    if(v>1){const na=Math.floor(v/7)+2,step=v===32?26:Math.ceil((v*4+4)/(na*2-2))*2,pos=[6];for(let p=n-7;pos.length<na;p-=step)pos.splice(1,0,p);
      for(let i=0;i<na;i++)for(let j=0;j<na;j++){if((i===0&&j===0)||(i===0&&j===na-1)||(i===na-1&&j===0))continue;
        for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)set(pos[i]+dx,pos[j]+dy,Math.max(Math.abs(dx),Math.abs(dy))!==1)}}
    const fmt=m=>{const d=FMT[ecl]<<3|m;let r=d;for(let i=0;i<10;i++)r=(r<<1)^((r>>>9)*0x537);const b=((d<<10)|r)^0x5412,g=i=>((b>>>i)&1)===1;
      for(let i=0;i<=5;i++)set(8,i,g(i));set(8,7,g(6));set(8,8,g(7));set(7,8,g(8));for(let i=9;i<15;i++)set(14-i,8,g(i));
      for(let i=0;i<8;i++)set(n-1-i,8,g(i));for(let i=8;i<15;i++)set(8,n-15+i,g(i));set(8,n-8,true)};
    fmt(0);
    if(v>=7){let r=v;for(let i=0;i<12;i++)r=(r<<1)^((r>>>11)*0x1F25);const b=(v<<12)|r;
      for(let i=0;i<18;i++){const bit=((b>>>i)&1)===1,a=n-11+i%3,c=Math.floor(i/3);set(a,c,bit);set(c,a,bit)}}
    let bi=0;
    for(let r=n-1;r>=1;r-=2){if(r===6)r=5;for(let vert=0;vert<n;vert++)for(let j=0;j<2;j++){const x=r-j,up=((r+1)&2)===0,y=up?n-1-vert:vert;
      if(!F[y][x]&&bi<all.length*8){M[y][x]=((all[bi>>>3]>>>(7-(bi&7)))&1)===1;bi++}}}
    const mask=m=>{for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(!F[y][x]&&MASKS[m](x,y))M[y][x]=!M[y][x]};
    const penalty=()=>{let p=0;
      for(let a=0;a<n;a++)for(let row=0;row<2;row++){let c=null,len=0;for(let b=0;b<n;b++){const q=row?M[a][b]:M[b][a];if(q===c)len++;else{if(len>=5)p+=len-2;c=q;len=1}}if(len>=5)p+=len-2}
      for(let y=0;y<n-1;y++)for(let x=0;x<n-1;x++){const c=M[y][x];if(c===M[y][x+1]&&c===M[y+1][x]&&c===M[y+1][x+1])p+=3}
      let dark=0;for(const r of M)for(const c of r)if(c)dark++;p+=(Math.ceil(Math.abs(dark*20-n*n*10)/(n*n))-1)*10;return p};
    let best=0,bp=Infinity;for(let m=0;m<8;m++){mask(m);fmt(m);const p=penalty();if(p<bp){bp=p;best=m}mask(m)}
    mask(best);fmt(best);return M;
  }
  function svg(text,ecl){const M=encode(text,ecl),n=M.length,q=3;let d='';
    for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(M[y][x])d+=`M${x+q} ${y+q}h1v1h-1z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n+2*q} ${n+2*q}" shape-rendering="crispEdges" role="img" aria-label="QR code"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`}
  return{encode,svg};
})();

/* ---------- looks ---------- */
const PALETTE = { bg: '#F8F4EC', band: '#E8DED0', line: '#D8CFC0', accent: '#B8A58F', soft: '#6B6258', ink: '#000000' };
const DARK = { bg: '#14120F', band: '#201C18', line: '#3A342D', accent: '#B8A58F', soft: '#BDB3A6', ink: '#F8F4EC' };
const HEADS = ['Playfair Display', 'DM Serif Display', 'Cormorant Garamond', 'Fraunces', 'Tinos', 'Outfit', 'Poppins', 'Montserrat'];
const BODIES = ['Playfair Display', 'Cormorant Garamond', 'Tinos', 'Outfit', 'Inter', 'Poppins', 'DM Sans', 'Nunito'];
const SEASONS = {
  valentine: { name: 'Valentine’s', from: '02-01', to: '02-15', shape: 'heart', msg: 'Happy Valentine’s!',
    light: { bg: '#FBF3F1', band: '#F3DEDF', line: '#E7C4C8', accent: '#A8465A' }, dark: { bg: '#1A1013', band: '#28171C', line: '#4A2A33', accent: '#E08A9C' } },
  halloween: { name: 'Halloween', from: '10-01', to: '11-01', shape: 'bat', msg: 'Spooky season is here!',
    light: { bg: '#F8F1E6', band: '#EEDDC4', line: '#DDC29A', accent: '#C2641C' }, dark: { bg: '#110D14', band: '#1D1622', line: '#3A2B42', accent: '#F08A2C' } },
  xmas: { name: 'Christmas', from: '12-01', to: '01-06', shape: 'flake', msg: 'Merry Christmas!',
    light: { bg: '#F8F4EC', band: '#E4E7DA', line: '#C7CFB9', accent: '#8F2F2A' }, dark: { bg: '#0F1512', band: '#18211C', line: '#2D3F33', accent: '#D9685F' } }
};
const SHAPES = {
  heart: '<svg viewBox="0 0 24 24"><path d="M12 21s-8-5.2-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 5.8-8 11-8 11z"/></svg>',
  bat: '<svg viewBox="0 0 48 24"><path d="M24 7l2-4 1 5c2 0 3 1 4 3 2-5 8-8 16-7-4 3-4 6-4 10-3-3-7-3-9 0-2-2-4-1-5 1l-3 5-3-5c-1-2-3-3-5-1-2-3-6-3-9 0 0-4 0-7-4-10 8-1 14 2 16 7 1-2 2-3 4-3l1-5z"/></svg>',
  flake: '<svg viewBox="0 0 24 24"><path d="M11 2h2v4l2.5-1.5 1 1.7L13 8.3v2l1.8-1 .1-4h2l-.1 2.9 3.5-2 1 1.7-3.5 2 2.5 1.5-1 1.7-3.5-2-1.8 1 1.8 1 3.5-2 1 1.7-2.5 1.5 3.5 2-1 1.7-3.5-2 .1 2.9h-2l-.1-4-1.8-1v2l3.5 2.1-1 1.7L13 18v4h-2v-4l-2.5 1.5-1-1.7L11 15.7v-2l-1.8 1-.1 4h-2l.1-2.9-3.5 2-1-1.7 3.5-2L3.7 12.6l1-1.7 3.5 2L10 12l-1.8-1-3.5 2-1-1.7L6.2 9.8l-3.5-2 1-1.7 3.5 2L7.1 5.2h2l.1 4 1.8 1v-2L7.5 6.2l1-1.7L11 6z"/></svg>'
};
/* the season showing now: one switched on by hand wins; otherwise one whose dates (every year, may run past New Year) include today in the owner's time zone */
function today(tz, now) {
  try { const p = new Intl.DateTimeFormat('en-GB', { timeZone: tz || undefined, month: '2-digit', day: '2-digit' }).formatToParts(now); return p.find(x => x.type === 'month').value + '-' + p.find(x => x.type === 'day').value; }
  catch (e) { return ('0' + (now.getMonth() + 1)).slice(-2) + '-' + ('0' + now.getDate()).slice(-2); }
}
function activeSeason(D, now) {
  const S = D.seasons || {}, keys = Object.keys(SEASONS), md = today(S.tz, now || new Date());
  const hand = keys.find(k => S[k] && S[k].mode === 'on'); if (hand) return hand;
  return keys.find(k => { const s = S[k]; if (!s || s.mode !== 'dates') return false; const a = s.from || SEASONS[k].from, b = s.to || SEASONS[k].to; return a <= b ? md >= a && md <= b : md >= a || md <= b; }) || '';
}
function themeCss(D) {
  const T = D.theme || {}, L = Object.assign({}, PALETTE, T.colors), K = Object.assign({}, DARK, (D.dark || {}).colors);
  const vars = (c, base) => { const v = k => hex(c[k], base[k]); return `--bg:${v('bg')};--band:${v('band')};--line:${v('line')};--accent:${v('accent')};--soft:${v('soft')};--ink:${v('ink')};--onaccent:${on(v('accent'))}`; };
  const font = (f, d) => `'${/^[A-Za-z0-9 ]{2,40}$/.test(f || '') ? f : d}'`;
  let css = `:root{${vars(L, PALETTE)};--hf:${font(T.headFont, 'Playfair Display')},Georgia,serif;--bf:${font(T.bodyFont, 'Playfair Display')},Georgia,serif;--spd:${{ gentle: '1.1s', normal: '.7s', quick: '.4s' }[(T.anim || {}).speed] || '.7s'}}\n:root[data-mode=dark]{${vars(K, DARK)}}`;
  Object.keys(SEASONS).forEach(k => { const s = SEASONS[k];
    css += `\n:root[data-season=${k}]{${vars(Object.assign({}, L, s.light), PALETTE)}}\n:root[data-season=${k}][data-mode=dark]{${vars(Object.assign({}, K, s.dark), DARK)}}`; });
  return css;
}
const fontLink = D => { const T = D.theme || {}, f = [T.headFont || 'Playfair Display', T.bodyFont || 'Playfair Display', 'Tinos', 'Inter'].filter((x, i, a) => /^[A-Za-z0-9 ]{2,40}$/.test(x) && a.indexOf(x) === i);
  return 'https://fonts.googleapis.com/css2?' + f.map(x => 'family=' + x.replace(/ /g, '+') + ':ital,wght@0,400;0,600;0,700;1,400;1,700').join('&') + '&display=swap'; };

/* ---------- the pieces you can add ---------- */
const TYPES = {
  heading: ['Heading', () => ({ html: 'A new heading', level: 2 })],
  text: ['Text', () => ({ html: 'Write something here.', style: 'body' })],
  button: ['Button', () => ({ label: 'Button', link: '', style: 'solid' })],
  image: ['Picture', () => ({ src: '', alt: '', link: '', ratio: 'auto', round: false })],
  gallery: ['Gallery', () => ({ pics: [{ src: '', alt: '' }, { src: '', alt: '' }, { src: '', alt: '' }], style: 'grid', per: 3, secs: 4, ratio: '3/4' })],
  packages: ['Packages', () => ({ list: [{ id: uid(), name: 'New package', price: '', per: '', desc: '', items: [], popular: false }], cta: 'Inquire', link: '' })],
  reviews: ['Reviews', () => ({ list: [{ id: uid(), text: '', name: '', stars: 5 }] })],
  faq: ['Questions', () => ({ list: [{ id: uid(), q: 'A new question', a: '' }], cols: 1, numbered: true })],
  form: ['Inquiry form', () => ({ button: 'Send message' })],
  newsletter: ['Newsletter', () => ({ title: 'Newsletter', html: 'Sign up to get updates and event news.', button: 'Subscribe' })],
  social: ['Social links', () => ({ style: 'icons' })],
  qr: ['QR codes', () => ({ use: {}, dark: '#000000', light: '#ffffff' })],
  video: ['YouTube video', () => ({ url: '' })],
  quote: ['Quote', () => ({ html: '', name: '' })],
  divider: ['Line', () => ({ short: true })],
  space: ['Space', () => ({ h: 40 })]
};
const newItem = (t, props) => Object.assign({ id: uid(), t, col: 0 }, TYPES[t][1](), props || {});
const newSection = (items, props) => Object.assign({ id: uid(), cols: 1, bg: 'none', bgColor: '#E8DED0', bgImg: '', width: 'normal', pad: 'm', align: 'center', gap: 'm', hide: '', items: items || [] }, props || {});

/* ---------- the starting site: your draft's design and words; your earlier saved content is carried over ---------- */
function starter(old) {
  old = isObj(old) ? old : {};
  const I = newItem, Sec = newSection, H = (html, level, x) => I('heading', Object.assign({ html, level: level || 2 }, x)), P = (html, style, x) => I('text', Object.assign({ html, style: style || 'body' }, x)),
    Btn = (label, link) => I('button', { label, link, style: 'solid' });
  const was = (old.brand && old.brand.name) || '', name = was && was !== 'Le Petique Photobooth' ? was : 'Le Petique Creatives';
  const pk = arr(old.packages).filter(x => x && x.name), pics = arr(old.gallery).filter(x => x && x.url).map(x => ({ src: x.url, alt: x.alt || '' })),
    rev = arr(old.reviews).filter(x => x && x.text), oldQ = arr(old.faq).filter(x => x && x.q);
  const draftQ = ['What photobooth experiences does Le Petique Creatives offer?', 'What is the Scribble Photobooth?', 'Can the photobooth setup be customised to match our event’s theme?', 'What types of events do you cater to?', 'What is included in a photobooth session?'];
  const faqList = () => (oldQ.length ? oldQ.map(x => ({ id: uid(), q: x.q, a: x.a || '' })) : draftQ.map(q => ({ id: uid(), q, a: '' })));
  const id = { home: 'home', exp: 'experiences', gal: 'gallery', par: 'partnerships', about: 'about', faq: 'faq', contact: 'contact' };
  const about = 'Le Petique Creatives offers customisable photo experiences for celebrations, events, and business collaborations. From classic photo sessions to our interactive Scribble Photobooth, we turn special moments into lasting keepsakes.';
  const page = (pid, nm, blocks, x) => Object.assign({ id: pid, slug: pid, name: nm, menu: true, hidden: false, blocks }, x);
  const pages = [
    page(id.home, 'Home', [
      Sec([I('image', { ratio: '15/4', alt: 'Photobooth' })], { width: 'full', pad: 'none' }),
      Sec([P('For moments you’ll want to relive', 'tagline'), H('Creative Photobooth<br>Experiences in Davao City', 1),
        P('Every celebration deserves its own creative touch. Le Petique Creatives brings <b>modern, customised photobooth experiences</b> to life through <b>classic photo sessions and interactive Scribble sessions</b>, making every moment worth keeping!', 'lead')], { pad: 's' }),
      Sec([P('For celebrations, events, and business partnerships', 'kicker'), H('we bring creativity to every space and capturing<br>moments worth keeping.', 2), Btn('Discover More', 'page:' + id.par)], { bg: 'band', align: 'left', width: 'wide' }),
      Sec([P('For moments you’ll want to relive', 'tagline'), I('gallery', { style: 'strip', ratio: '4/3', pics: pics.length >= 3 ? pics.slice(0, 3) : [{ src: '', alt: '' }, { src: '', alt: '' }, { src: '', alt: '' }] })], { width: 'full', pad: 's' }),
      Sec([H('Davao City’s First Pop-Up<br>Scribble Photobooth Experience', 1), P('Our Scribble Photobooth is more than just a photo session: it’s a chance to get creative! Guests can doodle, personalise their photos, and take home high-quality prints, real-time digital copies, fun GIFs, and a video capturing their entire scribble experience!'), Btn('Know More', 'page:' + id.exp)], { pad: 's' }),
      Sec([P('Frequently Asked Questions', 'kicker'), P('From booking details to our photobooth experiences, find everything you need to know before getting started with Le Petique Creatives.'), I('divider', { short: true }), I('faq', { cols: 2, numbered: true, list: faqList() })], { pad: 's' }),
      Sec([I('newsletter', {})], { pad: 's', align: 'left', width: 'wide', rule: true })
    ], { menu: false }),
    page(id.exp, 'Experiences', [Sec([H('Experiences', 1), P('Classic photo sessions and interactive Scribble sessions.', 'lead')]),
      Sec([I('packages', { list: pk.length ? pk.map(x => ({ id: uid(), name: x.name, price: x.price || '', per: x.per || '', desc: x.desc || '', items: arr(x.items), popular: !!x.popular })) : [{ id: uid(), name: '', price: '', per: '', desc: '', items: [], popular: false }], link: 'page:' + id.contact })], { pad: 's' })]),
    page(id.gal, 'Gallery', [Sec([H('Gallery', 1), I('gallery', { pics: pics.length ? pics : [{ src: '', alt: '' }, { src: '', alt: '' }, { src: '', alt: '' }] })])].concat(rev.length ? [Sec([H('Kind words'), I('reviews', { list: rev.map(x => ({ id: uid(), text: x.text, name: x.name || '', stars: +x.stars || 5 })) })], { bg: 'band' })] : [])),
    page(id.par, 'Partnerships', [Sec([P('For celebrations, events, and business partnerships', 'kicker'), H('Partnerships', 1), P('We bring creativity to every space, capturing moments worth keeping.', 'lead'), Btn('Work with us', 'page:' + id.contact)])]),
    page(id.about, 'About Us', [Sec([H('About Us', 1), P(esc((old.about && old.about.text) || about).replace(/\n/g, '<br>'), 'lead')])]),
    page(id.faq, 'FAQ', [Sec([H('Frequently Asked Questions', 1), I('faq', { list: faqList() })])]),
    page(id.contact, 'Contact & Book', [Sec([H('Contact & Book', 1), P('Tell us about your event and we will get back to you.', 'lead'), I('form', {})]),
      Sec([H('Follow us'), I('qr', {})], { bg: 'band' })])
  ];
  const so = Object.assign({ instagram: '', tiktok: '', facebook: '', youtube: '', whatsapp: '', email: '' }, old.socials);
  return normalise({
    v: 2, layout: 'pages',
    brand: { name, logo: (old.brand && old.brand.logo) || 'logo.png', logoDark: old.brand && old.brand.logo ? '' : 'logo-dark.png', logoText: 'le petique', logoSub: 'CREATIVES' },
    socials: so, contact: { address: 'Davao City, Philippines', phone: '', email: so.email || '' }, pages,
    footer: { show: true, cols: [
      { id: uid(), type: 'brand', title: '', html: about, social: true },
      { id: uid(), type: 'menu', title: 'Quick Links' },
      { id: uid(), type: 'links', title: 'Services', links: [{ label: 'Service 1', link: '' }, { label: 'Service 2', link: '' }, { label: 'Service 3', link: '' }] },
      { id: uid(), type: 'contact', title: 'Get in Touch' }] }
  });
}
/* fills in anything missing, so an older or hand-edited save never breaks the page */
/* settings that go into the page's markup may only be what the editor offers, whatever was saved */
const idOk = v => (/^[a-z0-9_-]{1,40}$/i.test(v || '') ? String(v) : uid());
const one = (v, list, d) => (list.includes(v) ? v : d);
const numIn = (v, a, b, d) => (v === '' || v == null || !isFinite(+v) ? d : Math.min(b, Math.max(a, +v)));
function tidySection(s) {
  s.id = idOk(s.id); s.cols = Math.round(numIn(s.cols, 1, 4, 1)); s.bg = one(s.bg, ['none', 'band', 'line', 'accent', 'custom'], 'none');
  s.width = one(s.width, ['narrow', 'normal', 'wide', 'full'], 'normal'); s.pad = one(s.pad, ['none', 's', 'm', 'l'], 'm');
  s.align = one(s.align, ['left', 'center', 'right'], 'center'); s.gap = one(s.gap, ['none', 's', 'm'], 'm'); s.hide = one(s.hide, ['', 'phone', 'desktop', 'all'], '');
}
function tidyItem(i) {
  i.id = idOk(i.id); i.col = Math.round(numIn(i.col, 0, 3, 0)); i.hide = one(i.hide || '', ['', 'phone', 'desktop', 'all'], ''); i.align = one(i.align || '', ['', 'left', 'center', 'right'], '');
  [['size', 50, 250], ['h', 0, 400], ['per', 1, 6], ['secs', 2, 20], ['level', 1, 3], ['cols', 1, 2]].forEach(([k, a, b]) => { if (i[k] !== undefined && i[k] !== '' && typeof i[k] !== 'object' && typeof i[k] !== 'boolean' && !(k === 'per' && i.t !== 'gallery')) i[k] = numIn(i[k], a, b, a); });
  if (Array.isArray(i.list)) { i.list = i.list.filter(isObj); i.list.forEach(x => { x.id = idOk(x.id); if (x.stars !== undefined) x.stars = Math.round(numIn(x.stars, 1, 5, 5)); }); }
  if (i.pics !== undefined) i.pics = arr(i.pics).filter(isObj);
}
function normalise(D) {
  D = isObj(D) ? D : {};
  D.v = 2; D.layout = D.layout === 'one' ? 'one' : 'pages';
  D.brand = Object.assign({ name: 'Le Petique Creatives', logo: '', logoDark: '', logoText: 'le petique', logoSub: 'CREATIVES' }, D.brand);
  const T = D.theme = Object.assign({ headFont: 'Playfair Display', bodyFont: 'Playfair Display', buttons: 'square' }, D.theme);
  T.colors = Object.assign({}, PALETTE, T.colors); T.anim = Object.assign({ mode: 'fade', speed: 'normal', hover: true }, T.anim);
  D.dark = Object.assign({ on: true, def: 'light' }, D.dark); D.dark.colors = Object.assign({}, DARK, D.dark.colors);
  D.seasons = Object.assign({ tz: '' }, D.seasons);
  Object.keys(SEASONS).forEach(k => D.seasons[k] = Object.assign({ mode: 'off', from: SEASONS[k].from, to: SEASONS[k].to, banner: SEASONS[k].msg, deco: true }, D.seasons[k]));
  D.menu = Object.assign({ sticky: true }, D.menu);
  D.socials = Object.assign({ instagram: '', tiktok: '', facebook: '', youtube: '', whatsapp: '', email: '' }, D.socials);
  D.contact = Object.assign({ address: '', phone: '', email: '' }, D.contact);
  D.seo = Object.assign({ title: '', description: '', image: '' }, D.seo);
  D.footer = Object.assign({ show: true, cols: [] }, D.footer); D.footer.cols = arr(D.footer.cols);
  D.pages = arr(D.pages).filter(isObj); if (!D.pages.length) D.pages = [{ id: 'home', slug: 'home', name: 'Home', menu: false, blocks: [] }];
  D.pages.forEach(p => { p.id = idOk(p.id); p.slug = slugify(p.slug || p.name) || p.id; p.name = p.name || 'Page';
    p.blocks = arr(p.blocks).filter(isObj); p.blocks.forEach(s => { const d = newSection(); Object.keys(d).forEach(k => { if (s[k] === undefined) s[k] = d[k]; }); tidySection(s);
      s.items = arr(s.items).filter(i => isObj(i) && TYPES[i.t]); s.items.forEach(i => { const d2 = newItem(i.t); Object.keys(d2).forEach(k => { if (i[k] === undefined) i[k] = d2[k]; }); tidyItem(i); }); }); });
  D.footer.cols = D.footer.cols.filter(isObj); D.footer.cols.forEach(c => { c.id = idOk(c.id); });
  return D;
}
const slugify = s => String(s || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
/* what is saved online -> the site: the new editor's content if there is any, otherwise the starting site */
const fromRow = row => isObj(row) && isObj(row.v2) ? normalise(clone(row.v2)) : starter(row);

/* ---------- links and socials ---------- */
const livePages = D => D.pages.filter(p => !p.hidden);
const homeOf = D => livePages(D)[0] || D.pages[0];
function pageHref(D, p, from) {
  if (D.layout === 'one') return '#' + p.slug;
  return p === homeOf(D) ? './' : '?page=' + encodeURIComponent(p.slug);
}
function href(D, link) {
  const l = safeLink(link); if (!l) return '';
  if (/^page:/i.test(l)) { const p = D.pages.find(x => x.id === l.slice(5)); return p && !p.hidden ? pageHref(D, p) : ''; }
  return l;
}
/* Tidies a social link into the https form that Instagram and friends register, so a scanning phone can open the app (the same
   as appLink in web/js/templates.js: keep them in step). Anything else is returned exactly as typed. */
function appLink(u) {
  const s = String(u || '').trim(), m = /^(?:https?:\/\/)?(?:(?:www|m|mobile)\.)?(instagram\.com|tiktok\.com|facebook\.com|youtube\.com|youtu\.be|wa\.me)(?![^\/?#])([^\s?#]*)(\?[^\s#]*)?(#\S*)?$/i.exec(s);
  if (!m) return u;
  const host = m[1].toLowerCase(), q = (m[3] || '').slice(1).split('&').filter(x => x && !/^(utm_[a-z_]+|igsh|igshid|fbclid|mibextid|si|_t|_r|is_from_webapp|sender_device)(=|$)/i.test(x)).join('&');
  return 'https://' + (/^(youtu\.be|wa\.me)$/.test(host) ? '' : 'www.') + host + (m[2] || '/') + (q ? '?' + q : '') + (m[4] || '');
}
/* Android: an intent link opens the app if it's installed, and the web page if not. iPhones open the app from the plain link. */
const APPS = { 'instagram.com': 'com.instagram.android', 'tiktok.com': 'com.zhiliaoapp.musically', 'facebook.com': 'com.facebook.katana', 'youtube.com': 'com.google.android.youtube', 'wa.me': 'com.whatsapp' };
function openHref(u) {
  const m = /^https:\/\/(?:www\.)?([^\/?#]+)([^#]*)$/.exec(u), pkg = m && APPS[m[1]];
  if (!pkg || !/Android/i.test(navigator.userAgent)) return u;
  return 'intent://' + u.slice(8) + '#Intent;scheme=https;package=' + pkg + ';S.browser_fallback_url=' + encodeURIComponent(u) + ';end';
}
function social(D) {
  const s = D.socials || {}, o = [], h = v => String(v || '').trim().replace(/^@/, ''), url = (v, base) => { v = String(v || '').trim(); return !v ? '' : appLink(/^(https?:\/\/|(www\.|m\.)?(instagram|tiktok|facebook|youtube)\.com\/)/i.test(v) ? v : base + h(v)); };
  if (s.instagram) o.push(['Instagram', url(s.instagram, 'https://instagram.com/')]);
  if (s.tiktok) o.push(['TikTok', url(s.tiktok, 'https://tiktok.com/@')]);
  if (s.facebook) o.push(['Facebook', url(s.facebook, 'https://facebook.com/')]);
  if (s.youtube) o.push(['YouTube', url(s.youtube, 'https://youtube.com/@')]);
  if (s.whatsapp) { const d = String(s.whatsapp).replace(/\D/g, ''); if (d) o.push(['WhatsApp', 'https://wa.me/' + d]); }
  if (s.email && /^[^\s@]+@[^\s@]+$/.test(s.email.trim())) o.push(['Email', 'mailto:' + s.email.trim()]);
  return o.filter(x => safeLink(x[1]));
}
const ICONS = {
  Instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4.2"/><circle cx="17.3" cy="6.7" r="1.2" fill="currentColor" stroke="none"/></svg>',
  Facebook: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-1.6 19.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.4v7A10 10 0 0 0 12 2z"/></svg>',
  TikTok: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M16.5 3c.4 2.3 1.9 3.9 4.2 4.1v3a7.6 7.6 0 0 1-4.1-1.3v6.3a6 6 0 1 1-6-6l.9.1v3.1a3 3 0 1 0 2 2.8V3h3z"/></svg>',
  YouTube: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M22 8.2a3 3 0 0 0-2.1-2.1C18 5.600 12 5.6 12 5.6s-6 0-7.9.5A3 3 0 0 0 2 8.2 31 31 0 0 0 1.5 12 31 31 0 0 0 2 15.800a3 3 0 0 0 2.100 2.1c1.9.5 7.9.5 7.9.5s6 0 7.900-.5a3 3 0 0 0 2.100-2.1 31 31 0 0 0 .5-3.800 31 31 0 0 0-.5-3.800zM10 15V9l5.200 3-5.2 3z"/></svg>',
  WhatsApp: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 0 0-8.600 15L2 22l5.100-1.300A10 10 0 1 0 12 2zm0 18a8 8 0 0 1-4.100-1.1l-.3-.2-3 .8.800-2.9-.2-.3A8 8 0 1 1 12 20zm4.500-5.9c-.2-.1-1.500-.700-1.700-.8s-.4-.1-.5.1-.6.8-.8 1-.3.2-.5.1a6.500 6.500 0 0 1-3.300-2.900c-.2-.4.2-.4.7-1.300.1-.2 0-.3 0-.4l-.8-1.800c-.2-.5-.4-.4-.5-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.200c0 1.3.9 2.500 1.1 2.700a10 10 0 0 0 4.200 3.700c1.600.600 2.200.7 3 .6.5-.1 1.500-.600 1.700-1.200s.2-1.100.1-1.200z"/></svg>',
  Email: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m4 7 8 6 8-6"/></svg>'
};
const socialHtml = (D, style) => social(D).map(([n, u]) => style === 'text' ? `<a class="soct" href="${esc(openHref(u))}" rel="noopener">${n}</a>` : `<a class="soci" href="${esc(openHref(u))}" rel="noopener" aria-label="${n}" title="${n}">${ICONS[n]}</a>`).join('');

/* ---------- drawing the pieces. For visitors, anything not filled in yet draws nothing. In the editor it shows a placeholder. ---------- */
const ph = (label, ratio) => `<div class="ph" style="aspect-ratio:${ratio || '4/3'}"><span>${esc(label)}</span></div>`;
const ratioOk = r => /^\d{1,2}\/\d{1,2}$/.test(r || '') ? r : '';
/* words that can be typed on the page: data-f says which field, data-rich allows bold, italic and links */
const ed = (ctx, f, rich) => ctx.editor ? ` data-f="${f}"${rich ? ' data-rich' : ''}` : '';
const youtubeId = u => { const m = String(u || '').match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/))([\w-]{11})/); return m ? m[1] : ''; };
const ITEMS = {
  heading(i, c) { const l = [1, 2, 3].includes(+i.level) ? +i.level : 2; if (!c.editor && !textOf(i.html)) return ''; return `<h${l}${ed(c, 'html', 1)}>${sanitize(i.html)}</h${l}>`; },
  text(i, c) { if (!c.editor && !textOf(i.html)) return ''; return `<p class="t-${['body', 'lead', 'tagline', 'kicker', 'small'].includes(i.style) ? i.style : 'body'}"${ed(c, 'html', 1)}>${sanitize(i.html)}</p>`; },
  button(i, c) { const h = href(c.D, i.link); if (!c.editor && (!h || !String(i.label).trim())) return ''; return `<a class="btn ${i.style === 'outline' ? 'outline' : i.style === 'link' ? 'plain' : ''}" ${h && !c.editor ? `href="${esc(h)}"` : ''}><span${ed(c, 'label')}>${esc(i.label)}</span></a>`; },
  image(i, c) { const s = safeUrl(i.src), r = ratioOk(i.ratio); if (!s) return c.editor ? ph('Click to add a picture', r || '16/9') : '';
    const img = `<img src="${esc(s)}" alt="${esc(i.alt)}" ${c.eager ? '' : 'loading="lazy"'} ${r ? `style="aspect-ratio:${r};width:100%;object-fit:cover"` : ''} class="${i.round ? 'round' : ''}">`, h = href(c.D, i.link);
    return h && !c.editor ? `<a href="${esc(h)}">${img}</a>` : img; },
  gallery(i, c) {
    const all = arr(i.pics), pics = c.editor ? all : all.filter(p => safeUrl(p.src)); if (!pics.length) return c.editor ? ph('Add pictures to this gallery', '16/5') : '';
    const r = ratioOk(i.ratio) || '3/4', pic = (p, k, cls) => { const s = safeUrl(p.src); return s ? `<button type="button" class="${cls}" data-img="${esc(s)}" aria-label="${esc(p.alt || 'Open photo ' + (k + 1))}"><img loading="lazy" draggable="false" src="${esc(s)}" alt="${esc(p.alt)}"></button>` : `<div class="${cls}">${ph('Picture ' + (k + 1), r)}</div>`; };
    if (i.style === 'slide') return `<div class="show" tabindex="0" role="group" aria-roledescription="carousel" aria-label="Gallery" data-secs="${+i.secs || 4}"><div class="track">${pics.map((p, k) => pic(p, k, 'slide')).join('')}</div>${pics.length > 1 ? `<button type="button" class="arr prev" aria-label="Previous photo">‹</button><button type="button" class="arr next" aria-label="Next photo">›</button><div class="dots">${pics.map((p, k) => `<button type="button" data-dot="${k}" aria-label="Photo ${k + 1}"></button>`).join('')}</div>` : ''}</div>`;
    if (i.style === 'strip') return `<div class="strip" style="--r:${r};--n:${Math.min(5, pics.length)}">${pics.map((p, k) => pic(p, k, 'gp')).join('')}</div>`;
    return `<div class="gal" style="--r:${r};--per:${Math.min(6, Math.max(1, +i.per || 3))}">${pics.map((p, k) => pic(p, k, 'gp')).join('')}</div>`; },
  packages(i, c) {
    const L = arr(i.list).map((x, k) => [x, k]).filter(([x]) => c.editor || String(x.name).trim()); if (!L.length) return c.editor ? ph('Add a package', '16/5') : '';
    const h = href(c.D, i.link);
    return `<div class="cards">${L.map(([x, k]) => `<div class="card${x.popular ? ' pop' : ''}">${x.popular ? '<span class="tag">Most popular</span>' : ''}<h3${ed(c, `list.${k}.name`)}>${esc(x.name)}</h3>${x.price || c.editor ? `<div class="price"><span${ed(c, `list.${k}.price`)}>${esc(x.price)}</span> <small${ed(c, `list.${k}.per`)}>${esc(x.per)}</small></div>` : ''}${x.desc || c.editor ? `<p class="soft"${ed(c, `list.${k}.desc`)}>${esc(x.desc)}</p>` : ''}${arr(x.items).length ? `<ul>${x.items.map(v => `<li>${esc(v)}</li>`).join('')}</ul>` : ''}${(h || c.editor) && i.cta ? `<a class="btn" ${h && !c.editor ? `href="${esc(h)}"` : ''} data-pk="${esc(x.name)}">${esc(i.cta)}</a>` : ''}</div>`).join('')}</div>`; },
  reviews(i, c) {
    const L = arr(i.list).map((x, k) => [x, k]).filter(([x]) => c.editor || String(x.text).trim()); if (!L.length) return c.editor ? ph('Add a review', '16/5') : '';
    return `<div class="cards">${L.map(([x, k]) => { const n = Math.max(0, Math.min(5, +x.stars || 5)); return `<figure class="card rev"><div class="stars" aria-label="${n} out of 5">${'★'.repeat(n)}${'☆'.repeat(5 - n)}</div><blockquote${ed(c, `list.${k}.text`)}>${esc(x.text)}</blockquote><figcaption${ed(c, `list.${k}.name`)}>${esc(x.name)}</figcaption></figure>`; }).join('')}</div>`; },
  faq(i, c) {
    /* a question without an answer stays hidden from visitors until it has one */
    const L = arr(i.list).map((x, k) => [x, k]).filter(([x]) => c.editor || (String(x.q).trim() && String(x.a).trim())); if (!L.length) return c.editor ? ph('Add a question', '16/5') : '';
    const one = ([x, k], n) => `<details${c.editor ? ' open' : ''}><summary>${i.numbered ? `<i>${n + 1}.</i>` : ''}<span${ed(c, `list.${k}.q`)}>${esc(x.q)}</span></summary><div class="ans${c.editor && !x.a ? ' todo' : ''}"${ed(c, `list.${k}.a`)}>${esc(x.a)}</div></details>`;
    if (+i.cols === 2 && L.length > 1) { const half = Math.ceil(L.length / 2); return `<div class="faq two"><div>${L.slice(0, half).map((x, n) => one(x, n)).join('')}</div><div>${L.slice(half).map((x, n) => one(x, n + half)).join('')}</div></div>`; }
    return `<div class="faq">${L.map(one).join('')}</div>`; },
  form(i, c) { return `<form class="eq" novalidate><label>Your name<input name="n" maxlength="80" autocomplete="name"></label><label>Email or phone<input name="c" maxlength="120" autocomplete="email"></label><label>Event date<input name="d" maxlength="40" placeholder="e.g. 14 June"></label><label>Message<textarea name="m" rows="4" maxlength="2000" placeholder="What are you planning?"></textarea></label><input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><button class="btn" type="submit"><span${ed(c, 'button')}>${esc(i.button)}</span></button><p class="msg" role="status"></p></form>`; },
  newsletter(i, c) { return `<div class="news"><div><h2${ed(c, 'title')}>${esc(i.title)}</h2><p${ed(c, 'html', 1)}>${sanitize(i.html)}</p></div><form class="nl" novalidate><label>EMAIL *<input name="e" type="email" maxlength="120" placeholder="Email" autocomplete="email"></label><input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true"><button class="btn" type="submit"><span${ed(c, 'button')}>${esc(i.button)}</span></button><p class="msg" role="status"></p></form></div>`; },
  social(i, c) { const h = socialHtml(c.D, i.style); return h ? `<div class="socials">${h}</div>` : c.editor ? ph('Add your social links in Settings', '16/3') : ''; },
  qr(i, c) { /* made right here in the browser: nothing is sent anywhere */
    const dark = hex(i.dark, '#000000'), light = hex(i.light, '#ffffff'), use = i.use || {};
    const L = social(c.D).filter(x => use[x[0].toLowerCase()] !== false).map(([n, u]) => { let s; try { s = QR.svg(u).replace('fill="#fff"', `fill="${light}"`).replace('fill="#000"', `fill="${dark}"`); } catch (e) { return ''; }
      return `<div class="qrc"><div class="qrimg">${s}</div><b>${n}</b><a class="btn outline" href="${esc(openHref(u))}" rel="noopener">Open</a></div>`; }).filter(Boolean);
    return L.length ? `<div class="qrs">${L.join('')}</div>` : c.editor ? ph('QR codes appear when you add social links in Settings', '16/4') : ''; },
  video(i, c) { const v = youtubeId(i.url); return v ? (c.editor ? `<div class="ph vid" style="aspect-ratio:16/9;background-image:url(https://i.ytimg.com/vi/${v}/hqdefault.jpg)"><span>YouTube video</span></div>` : `<div class="vid"><iframe src="https://www.youtube-nocookie.com/embed/${v}" title="Video" loading="lazy" allow="encrypted-media; picture-in-picture" allowfullscreen></iframe></div>`) : c.editor ? ph('Paste a YouTube link in the panel on the right', '16/9') : ''; },
  quote(i, c) { if (!c.editor && !textOf(i.html)) return ''; return `<figure class="quote"><blockquote${ed(c, 'html', 1)}>${sanitize(i.html)}</blockquote><figcaption${ed(c, 'name')}>${esc(i.name)}</figcaption></figure>`; },
  divider(i) { return `<hr class="${i.short ? 'short' : ''}">`; },
  space(i) { return `<div class="space" style="height:${Math.max(0, Math.min(400, +i.h || 0))}px"></div>`; }
};
/* pieces whose emptiness decides whether a section is worth showing (a heading over an empty gallery would look unfinished) */
const CONTENT = { image: 1, gallery: 1, packages: 1, reviews: 1, faq: 1, video: 1, qr: 1, social: 1 };
const hideCls = h => h === 'phone' ? ' hide-phone' : h === 'desktop' ? ' hide-desktop' : '';
const colour = v => /^#[0-9a-f]{6}$/i.test(v || '') ? v : '';
function itemHtml(i, c) {
  if (i.hide === 'all' && !c.editor) return '';
  const body = ITEMS[i.t](i, c); if (!body) return '';
  const st = [colour(i.color) ? `--ink:${i.color};--soft:${i.color};color:${i.color}` : '', +i.size && +i.size !== 100 ? `--k:${Math.max(.5, Math.min(2.5, i.size / 100))}` : ''].filter(Boolean).join(';');
  const al = ['left', 'center', 'right'].includes(i.align) ? ' al-' + i.align : '';
  return `<div class="it it-${i.t}${al}${hideCls(i.hide)}${c.editor && i.hide === 'all' ? ' ed-hidden' : ''}"${c.editor ? ` data-iid="${i.id}"` : ''}${st ? ` style="${st}"` : ''}>${body}</div>`;
}
function sectionHtml(s, c) {
  if (s.hide === 'all' && !c.editor) return '';
  const cols = s.cols, html = s.items.map(i => ({ i, h: itemHtml(i, c) }));
  if (!c.editor) {
    const content = html.filter(x => CONTENT[x.i.t]);
    if (!html.some(x => x.h) || (content.length && content.every(x => !x.h) && !html.some(x => (x.i.t === 'button' || x.i.t === 'form' || x.i.t === 'newsletter') && x.h))) return '';
  }
  const column = n => html.filter(x => Math.min(cols - 1, +x.i.col || 0) === n).map(x => x.h).join('');
  const inner = cols > 1 ? `<div class="cols c${cols}">${Array.from({ length: cols }, (_, n) => `<div class="col"${c.editor ? ` data-col="${n}"` : ''}>${column(n)}</div>`).join('')}</div>` : `<div class="col"${c.editor ? ' data-col="0"' : ''}>${column(0)}</div>`;
  const img = safeUrl(s.bgImg), style = s.bg === 'custom' && colour(s.bgColor) ? `background:${s.bgColor};--ink:${on(s.bgColor)};--soft:${on(s.bgColor)};color:${on(s.bgColor)}` : '';
  return `<section class="sec bg-${['none', 'band', 'line', 'accent', 'custom'].includes(s.bg) ? s.bg : 'none'}${img ? ' hasimg' : ''} w-${s.width} pad-${s.pad} al-${s.align} gap-${s.gap}${s.rule ? ' rule' : ''}${s.still ? ' still' : ''}${hideCls(s.hide)}${c.editor && s.hide === 'all' ? ' ed-hidden' : ''}"${c.editor ? ` data-sid="${s.id}"` : ''}${style ? ` style="${style}"` : ''}>${img ? `<div class="secbg" style="background-image:url('${esc(img.replace(/'/g, '%27'))}')"></div>` : ''}<div class="wrap">${inner}</div></section>`;
}
function logoHtml(D, big) {
  const B = D.brand, l = safeUrl(B.logo), d = safeUrl(B.logoDark);
  if (l) return `<img class="logo${d ? ' lightonly' : ''}" src="${esc(l)}" alt="${esc(B.name)}">${d ? `<img class="logo darkonly" src="${esc(d)}" alt="${esc(B.name)}">` : ''}`;
  return `<span class="logotext${big ? ' big' : ''}"><i>${esc(B.logoText || B.name)}</i>${B.logoSub ? `<small>${esc(B.logoSub)}</small>` : ''}</span>`; /* until a logo picture is uploaded */
}
const menuPages = D => livePages(D).filter(p => p.menu !== false);
function navHtml(c, current) {
  const D = c.D, home = homeOf(D);
  return `<nav class="top${D.menu.sticky ? ' sticky' : ''}"${c.editor ? ' data-zone="menu"' : ''}><div class="wrap"><a class="brand" href="${esc(D.layout === 'one' ? '#' + home.slug : './')}" aria-label="${esc(D.brand.name)}: home">${logoHtml(D)}</a>
    <div class="links" id="menuLinks">${menuPages(D).map(p => `<a href="${esc(pageHref(D, p))}"${current === p && D.layout === 'pages' ? ' aria-current="page"' : ''}>${esc(p.menuLabel || p.name)}</a>`).join('')}</div>
    ${D.dark.on ? '<button type="button" class="modebtn" data-modebtn aria-label="Switch between light and dark"><svg class="moon" viewBox="0 0 24 24" fill="currentColor"><path d="M20 14.500A8.5 8.5 0 0 1 9.500 4a8.500 8.500 0 1 0 10.5 10.500z"/></svg><svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.900 4.900l1.5 1.500m11.2 11.200 1.500 1.5m0-14.2-1.5 1.5M6.400 17.600l-1.500 1.500"/></svg></button>' : ''}
    <button type="button" class="burger" data-burger aria-label="Menu" aria-expanded="false"><span></span><span></span><span></span></button></div></nav>`;
}
function footerHtml(c) {
  const D = c.D; if (!D.footer.show) return '';
  const col = f => {
    if (f.hidden) return '';
    const title = f.title ? `<h4>${esc(f.title)}</h4>` : '';
    if (f.type === 'brand') return `<div class="fcol brandcol">${logoHtml(D, 1)}${f.html ? `<p>${sanitize(f.html)}</p>` : ''}${f.social ? `<div class="socials">${socialHtml(D, 'icons')}</div>` : ''}</div>`;
    if (f.type === 'menu') return `<div class="fcol">${title}<ul>${livePages(D).map(p => `<li><a href="${esc(pageHref(D, p))}">${esc(p === homeOf(D) ? 'Home' : p.menuLabel || p.name)}</a></li>`).join('')}</ul></div>`;
    if (f.type === 'links') { const L = arr(f.links).filter(x => String(x.label).trim() && (c.editor || href(D, x.link))); return L.length ? `<div class="fcol">${title}<ul>${L.map(x => { const h = href(D, x.link); return `<li><a ${h && !c.editor ? `href="${esc(h)}"` : ''} class="${c.editor && !h ? 'todo' : ''}">${esc(x.label)}</a></li>`; }).join('')}</ul></div>` : ''; }
    if (f.type === 'contact') { const K = D.contact, L = [K.address && esc(K.address), K.phone && `<a href="tel:${esc(K.phone.replace(/[^\d+]/g, ''))}">${esc(K.phone)}</a>`, K.email && `<a href="mailto:${esc(K.email)}">${esc(K.email)}</a>`].filter(Boolean); return L.length ? `<div class="fcol">${title}<ul>${L.map(x => `<li>${x}</li>`).join('')}</ul></div>` : ''; }
    return f.html ? `<div class="fcol">${title}<p>${sanitize(f.html)}</p></div>` : '';
  };
  const cols = D.footer.cols.map(col).filter(Boolean);
  return `<footer${c.editor ? ' data-zone="footer"' : ''}><div class="wrap"><div class="fgrid">${cols.join('')}</div><p class="copy">© ${new Date().getFullYear()} ${esc(D.brand.name)}</p></div></footer>`;
}
/* which page the address asks for */
function pageFromUrl(D) {
  const q = new URLSearchParams(location.search).get('page') || location.hash.slice(1);
  return livePages(D).find(p => p.slug === q || p.id === q) || null;
}
/* the whole page as HTML. opts: editor, page (which page to show), season ('' = none, undefined = by the settings) */
function html(D, opts) {
  const c = { D, editor: !!opts.editor }, one = D.layout === 'one';
  const cur = opts.page ? D.pages.find(p => p.id === opts.page) : pageFromUrl(D) || homeOf(D);
  const pageHtml = (p, first) => p.blocks.map((s, n) => sectionHtml(s, Object.assign({}, c, { eager: first && n === 0 }))).join('') ||
    (c.editor ? '' : sectionHtml(newSection([newItem('heading', { html: esc(p.name), level: 1 })], { pad: 'l' }), c)); /* nothing filled in yet: show the page's name rather than a blank page */
  let body;
  if (one && !opts.editor) body = livePages(D).map((p, n) => `<div class="page" id="${esc(p.slug)}">${pageHtml(p, n === 0)}</div>`).join('');
  else body = `<div class="page" id="${esc(cur.slug)}">${pageHtml(cur, true)}</div>`;
  const season = opts.season !== undefined ? opts.season : activeSeason(D), sd = season && D.seasons[season];
  const bar = sd && String(sd.banner || '').trim() ? `<div class="seasonbar">${esc(sd.banner)}</div>` : '';
  return { cur, season, html: bar + navHtml(c, cur) + `<main>${body}</main>` + footerHtml(c) };
}

/* ---------- on the page: seasons, animations, slideshows, dark mode, forms ---------- */
let IO = null, SHOWT = [], SWIPED = false, CURRENT = null, LIVE = { url: '', key: '', preview: false };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function decorate(season, D) {
  let el = document.getElementById('deco'); if (el) el.remove();
  if (!season || !D.seasons[season].deco || reduced()) return;
  el = document.createElement('div'); el.id = 'deco'; el.className = 'deco deco-' + season; el.setAttribute('aria-hidden', 'true');
  let h = ''; for (let n = 0; n < 14; n++) { const r = k => ((n * 97 + k * 53) % 100) / 100; h += `<i style="left:${(n * 7.3 + r(1) * 5).toFixed(1)}%;width:${(12 + r(2) * 16).toFixed(0)}px;animation-duration:${(11 + r(3) * 12).toFixed(1)}s;animation-delay:-${(r(4) * 20).toFixed(1)}s">${SHAPES[SEASONS[season].shape]}</i>`; }
  if (season === 'xmas') h = snowHtml();
  el.innerHTML = h; document.body.appendChild(el);
}
/* Christmas: about 30 crystal snowflakes at three depths (small, faint and slow far back; big and soft up front).
   Each falls (on the i), sways and twinkles (on the b) and spins (on the svg), so each move stays simple. Only transform and opacity animate. */
const FLAKE = (() => {
  const arm = [[0, 0, 0, -10], [0, -4, -3, -7], [0, -4, 3, -7], [0, -7, -2, -9], [0, -7, 2, -9]];
  let d = ''; for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3, c = Math.cos(a), s = Math.sin(a), p = (x, y) => `${(12 + x * c - y * s).toFixed(2)} ${(12 + x * s + y * c).toFixed(2)}`;
    arm.forEach(([x1, y1, x2, y2]) => { d += `M${p(x1, y1)}L${p(x2, y2)}`; }); }
  return `<svg viewBox="0 0 24 24"><path d="${d}" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/></svg>`;
})();
function snowHtml() {
  let h = ''; for (let n = 0; n < 30; n++) {
    const r = k => { const x = Math.sin(n * 12.9898 + k * 78.233) * 43758.5453; return x - Math.floor(x); }, z = n % 3; /* scattered, but the same on every visit */ /* z: 0 far, 1 middle, 2 near */
    const size = [10, 17, 27][z] + r(2) * [5, 8, 10][z], fall = [24, 16, 11][z] + r(3) * [8, 6, 4][z];
    h += `<i class="sf z${z}" style="left:${(r(1) * 98).toFixed(1)}%;width:${size.toFixed(0)}px;animation-duration:${fall.toFixed(1)}s;animation-delay:-${(r(4) * fall).toFixed(1)}s">` +
      `<b style="animation-duration:${(3 + r(5) * 3).toFixed(1)}s,${(2 + r(6) * 3).toFixed(1)}s;animation-delay:-${(r(7) * 4).toFixed(1)}s">${FLAKE.replace('<svg', `<svg style="animation-duration:${(9 + r(8) * 10).toFixed(1)}s${n % 2 ? ';animation-direction:reverse' : ''}"`)}</b></i>`;
  }
  return h;
}
function showInit(sh) {
  const tr = sh.querySelector('.track'), n = tr.children.length, dots = [...sh.querySelectorAll('[data-dot]')]; let i = 0, paused = false;
  const go = k => { i = (k + n) % n; tr.style.transform = `translateX(-${i * 100}%)`; dots.forEach((d, j) => d.setAttribute('aria-current', j === i)); };
  go(0); if (n < 2) return;
  sh.querySelector('.prev').onclick = () => go(i - 1); sh.querySelector('.next').onclick = () => go(i + 1);
  dots.forEach(d => d.onclick = () => go(+d.dataset.dot));
  sh.onmouseenter = sh.onfocusin = () => { paused = true; }; sh.onmouseleave = sh.onfocusout = () => { paused = false; };
  let x0 = null; tr.onpointerdown = e => { x0 = e.clientX; SWIPED = false; };
  tr.onpointerup = tr.onpointercancel = e => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) { SWIPED = true; go(dx < 0 ? i + 1 : i - 1); } };
  sh.onkeydown = e => { if (e.key === 'ArrowLeft') go(i - 1); if (e.key === 'ArrowRight') go(i + 1); };
  if (!reduced()) SHOWT.push(setInterval(() => { if (!paused && !document.hidden) go(i + 1); }, Math.max(2, Math.min(10, +sh.dataset.secs || 4)) * 1000));
}
function motion(D, editor) {
  const root = document.getElementById('site'), A = D.theme.anim;
  root.classList.toggle('hov', !editor && A.hover !== false);
  if (IO) { IO.disconnect(); IO = null; } SHOWT.forEach(clearInterval); SHOWT = [];
  if (editor) { root.querySelectorAll('.show .track').forEach(t => { t.style.transform = ''; }); return; }
  root.querySelectorAll('.show').forEach(showInit);
  if (A.mode === 'none' || reduced() || !('IntersectionObserver' in window)) return; /* without the observer nothing is ever hidden */
  IO = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); IO.unobserve(e.target); } }), { threshold: .08 });
  root.querySelectorAll('section.sec:not(.still)').forEach((s, si) => { const dir = A.mode === 'up' ? 'up' : A.mode === 'sides' ? (si % 2 ? 'right' : 'left') : '';
    [...s.querySelectorAll('.it')].forEach((el, n) => { el.classList.add('rv'); if (dir) el.classList.add(dir); el.style.setProperty('--d', Math.min(n, 6) * .08 + 's'); IO.observe(el); }); });
}
const modeNow = D => { if (!D.dark.on) return 'light'; let m = ''; try { m = localStorage.getItem('lp.mode') || ''; } catch (e) {} if (m === 'light' || m === 'dark') return m;
  return D.dark.def === 'dark' || (D.dark.def === 'device' && matchMedia('(prefers-color-scheme: dark)').matches) ? 'dark' : 'light'; };
function meta(name, value, prop) { const sel = prop ? `meta[property="${name}"]` : `meta[name="${name}"]`; let m = document.querySelector(sel); if (!m) { m = document.createElement('meta'); m.setAttribute(prop ? 'property' : 'name', name); document.head.appendChild(m); } m.content = value; }
/* draws the site into #site. The editor calls this inside its canvas. */
function mount(D, opts) {
  opts = opts || {}; CURRENT = D;
  const root = document.documentElement, out = html(D, opts);
  let st = document.getElementById('lp-theme'); if (!st) { st = document.createElement('style'); st.id = 'lp-theme'; document.head.appendChild(st); } st.textContent = themeCss(D);
  let fl = document.getElementById('lp-fonts'); if (!fl) { fl = document.createElement('link'); fl.id = 'lp-fonts'; fl.rel = 'stylesheet'; document.head.appendChild(fl); } const f = fontLink(D); if (fl.getAttribute('href') !== f) fl.href = f;
  root.dataset.mode = opts.mode || modeNow(D); if (out.season) root.dataset.season = out.season; else delete root.dataset.season;
  root.dataset.buttons = D.theme.buttons === 'pill' ? 'pill' : 'square';
  document.getElementById('site').innerHTML = out.html;
  decorate(opts.editor && opts.nodeco ? '' : out.season, D);
  motion(D, opts.editor);
  if (!opts.editor) {
    const t = D.layout === 'pages' && out.cur !== homeOf(D) ? `${out.cur.name} | ${D.brand.name}` : D.seo.title || D.brand.name; document.title = t;
    if (D.seo.description) meta('description', D.seo.description);
    meta('og:title', t, 1); if (D.seo.description) meta('og:description', D.seo.description, 1);
    const ico = safeUrl(D.brand.logo); if (ico) { let l = document.querySelector('link[rel=icon]'); if (!l) { l = document.createElement('link'); l.rel = 'icon'; document.head.appendChild(l); } l.href = ico; }
  }
  return out;
}
const post = (fn, body) => fetch(LIVE.url + '/rest/v1/rpc/' + fn, { method: 'POST', headers: { apikey: LIVE.key, Authorization: 'Bearer ' + LIVE.key, 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  .then(r => r.text().then(t => { if (!r.ok) throw new Error(/too many/i.test(t) ? 'many' : 'fail'); return t ? JSON.parse(t) : null; }));
function send(form) {
  const msg = form.querySelector('.msg'), btn = form.querySelector('button'), v = n => (form.elements[n] ? form.elements[n].value.trim() : ''), say = (t, ok) => { msg.className = 'msg' + (ok === true ? ' ok' : ok === false ? ' bad' : ''); msg.textContent = t; };
  if (v('website')) return; /* a hidden field only robots fill in */
  const news = form.classList.contains('nl');
  if (news && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('e'))) return say('Please type your email address.', false);
  if (!news && (!v('n') || !v('c'))) return say('Please add your name and an email or phone number.', false);
  if (LIVE.preview) return say(news ? '(Preview) You would be signed up now.' : '(Preview) The message would be sent now.', true);
  if (!LIVE.url) { /* no project set up: use the visitor's own email app */
    const to = CURRENT.contact.email || CURRENT.socials.email; if (!to || news) return say('Sorry, this is not set up yet.', false);
    location.href = 'mailto:' + to + '?subject=' + encodeURIComponent('Inquiry from ' + v('n')) + '&body=' + encodeURIComponent(v('m') + '\n\nEvent date: ' + v('d') + '\nContact: ' + v('c')); return; }
  btn.disabled = true; say('Sending…');
  (news ? post('newsletter_join', { p_email: v('e') }) : post('enquiry_send', { p_name: v('n'), p_contact: v('c'), p_date: v('d'), p_message: v('m') }))
    .then(() => { form.reset(); say(news ? 'Thank you! You are on the list.' : 'Thank you! We will be in touch very soon.', true); })
    .catch(e => say(e.message === 'many' ? 'That is a lot in a short time. Please try again later.' : 'Sorry, that did not send. Please try again.', false))
    .then(() => { btn.disabled = false; });
}
function wire() {
  let lb = document.getElementById('lb'); if (!lb) { lb = document.createElement('div'); lb.id = 'lb'; lb.className = 'lb'; lb.hidden = true; lb.innerHTML = '<img alt="">'; document.body.appendChild(lb); }
  document.addEventListener('click', e => {
    const m = e.target.closest('[data-modebtn]'); if (m) { const r = document.documentElement, next = r.dataset.mode === 'dark' ? 'light' : 'dark'; r.dataset.mode = next; try { localStorage.setItem('lp.mode', next); } catch (er) {} return; }
    const b = e.target.closest('[data-burger]'); if (b) { const n = b.closest('nav'), open = !n.classList.contains('open'); n.classList.toggle('open', open); b.setAttribute('aria-expanded', open); return; }
    if (e.target.closest('.links a')) { const n = e.target.closest('nav'); if (n) n.classList.remove('open'); }
    const pic = e.target.closest('[data-img]'); if (pic) { if (SWIPED) { SWIPED = false; return; } lb.querySelector('img').src = pic.dataset.img; lb.hidden = false; return; }
    if (e.target.closest('#lb')) lb.hidden = true;
    const pk = e.target.closest('[data-pk]'); if (pk) { try { sessionStorage.setItem('lp.pk', pk.dataset.pk); } catch (er) {} setTimeout(fillPackage, 50); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') lb.hidden = true; });
  /* light or dark is one choice for all the pages (theme.js uses the same lp.mode): follow a switch made in another tab */
  addEventListener('storage', e => { if (e.key === 'lp.mode' && CURRENT) document.documentElement.dataset.mode = modeNow(CURRENT); });
  document.addEventListener('submit', e => { if (e.target.matches('form.eq,form.nl')) { e.preventDefault(); send(e.target); } });
}
function fillPackage() { let p = ''; try { p = sessionStorage.getItem('lp.pk') || ''; } catch (e) {} const m = document.querySelector('form.eq textarea'); if (p && m && !m.value) { m.value = 'I am interested in the ' + p + ' package. '; try { sessionStorage.removeItem('lp.pk'); } catch (e) {} } }

/* the live site: the last published version this browser saw shows at once, then the newest one from Supabase */
function boot() {
  const cfg = window.LP_SITE || {}; LIVE = { url: cfg.url || '', key: cfg.key || '', preview: false };
  const read = () => { try { return JSON.parse(localStorage.getItem('lp.site') || 'null'); } catch (e) { return null; } };
  let shown = '';
  const show = (D, first) => { mount(D, {}); fillPackage(); if (first) { const t = pageFromUrl(D); if (t && D.layout === 'one' && t !== homeOf(D)) { const el = document.getElementById(t.slug); if (el) el.scrollIntoView(); } } document.documentElement.classList.add('ready'); };
  wire();
  addEventListener('hashchange', () => { if (CURRENT && CURRENT.layout === 'pages' && pageFromUrl(CURRENT)) { mount(CURRENT, {}); scrollTo(0, 0); } });
  const kept = read();
  if (kept) { shown = JSON.stringify(kept); show(fromRow(kept), true); }
  if (!LIVE.url || !LIVE.key) { if (!kept) show(starter({}), true); return; }
  post('site_get', {}).then(row => {
    if (!isObj(row)) throw new Error('fail');
    const s = JSON.stringify(row); try { localStorage.setItem('lp.site', s); } catch (e) {}
    if (s !== shown) show(fromRow(row), !kept);
  }).catch(() => { if (!kept) show(starter({}), true); });
}

/* index.html itself, so the editor can make one with your title and share picture written in (Facebook and Messenger don't run the page's code) */
function shell(m) {
  m = m || {};
  const title = esc(m.title || 'Le Petique Creatives'), desc = esc(m.description || 'Creative photobooth experiences: classic photo sessions and interactive Scribble sessions.'), image = /^https:\/\//i.test(m.image || '') ? esc(m.image) : '', url = /^https:\/\//i.test(m.url || '') ? esc(m.url) : '';
  return [
    '<!doctype html>', '<html lang="en-GB">', '<head>', '<meta charset="utf-8">', '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>' + title + '</title>', '<meta name="description" content="' + desc + '">',
    '<meta property="og:type" content="website">', '<meta property="og:title" content="' + title + '">', '<meta property="og:description" content="' + desc + '">',
    ...(image ? ['<meta property="og:image" content="' + image + '">', '<meta name="twitter:card" content="summary_large_image">'] : []),
    ...(url ? ['<meta property="og:url" content="' + url + '">'] : []),
    '<!-- Le Petique public website. Edit it in site-editor.html. Needs site.js, site.css and config.js next to this file. -->',
    '<script>if(/[#&]u=/.test(location.hash))location.replace(\'p/\'+location.hash)</scr' + 'ipt>',
    '<script>try{var m=localStorage.getItem(\'lp.mode\');if(m===\'dark\')document.documentElement.dataset.mode=m}catch(e){}</scr' + 'ipt>',
    '<link rel="stylesheet" href="site.css">', '</head>', '<body class="live">', '<div id="site"></div>',
    '<noscript><p style="padding:40px;text-align:center">Please switch on JavaScript to see this website.</p></noscript>',
    '<script src="config.js"></scr' + 'ipt>', '<script src="site.js"></scr' + 'ipt>', '<script>LPSite.boot()</scr' + 'ipt>', '</body>', '</html>', ''
  ].join('\n');
}

window.LPSite = { appLink, esc, uid, clone, isObj, safeUrl, safeLink, sanitize, textOf, contrast, on, PALETTE, DARK, HEADS, BODIES, SEASONS, TYPES, CONTENT,
  newItem, newSection, starter, normalise, fromRow, slugify, activeSeason, themeCss, social, href, html, mount, boot, shell,
  setPreview: v => { LIVE = { url: '', key: '', preview: v }; }, wire };
})();
