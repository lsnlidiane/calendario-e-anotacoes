/* LiDesigner — Mapa: tudo que está ligado, com filtros, e o mapa pequeno dentro de cada página, tema e categoria.
   Os nomes têm tamanho fixo na tela e nunca são desenhados um em cima do outro: quando falta espaço, aparece primeiro o que tem mais ligações. */
const Mapa=(()=>{
const KD={page:['Páginas','Página','#5f7fa8','mapPages',1],theme:['Temas','Tema','#c14c8a','mapThemes',1],base:['Categorias','Categoria','#2f6fd0','mapBases',1],book:['Livros','Livro','#c27a1a','mapBooks',1],show:['Filmes e séries','Filme ou série','#7a5bc7','mapShows',1],task:['Tarefas','Tarefa','#3f8a63','mapTasks',0],event:['Eventos','Evento','#d1602b','mapEvents',0],board:['Quadros','Quadro','#8f6f3e','mapBoards',1]};
const DK={page:'#8fadd3',theme:'#e07fb2',base:'#6ea2ee',book:'#e0a24c',show:'#a68be6',task:'#6fb893',event:'#ec8d5c',board:'#c9a873'};
const dark=()=>document.documentElement.dataset.theme==='dark',colr=k=>(dark()?DK:{})[k]||KD[k][2];
const css=k=>getComputedStyle(document.documentElement).getPropertyValue(k).trim();
const cfg=()=>S.settings.graph||{},on=k=>{const v=cfg()[KD[k][3]];return v==null?!!KD[k][4]:!!v},set=o=>{S.settings.graph=Object.assign({},S.settings.graph,o);S.settings.updatedAt=NOW();save()};
const ELL=(s,n)=>s.length>n?s.slice(0,n-1).trimEnd()+'…':s;
/* nome em até duas linhas */
function wrap(t,n){const w=String(t).split(/\s+/),l=[''];for(let i=0;i<w.length;i++){const c=l[l.length-1];if(!c)l[l.length-1]=w[i];else if((c+' '+w[i]).length<=n)l[l.length-1]=c+' '+w[i];else if(l.length<2)l.push(w[i]);else{l[1]+=' '+w[i]}}return l.map(x=>ELL(x,n+1))}

/* ---------- dados ---------- */
let gc=null,gk='';
function all(){const k=[S.items.length,S.tasks.length,S.events.length,(S.books||[]).length,(S.shows||[]).length,S.settings.updatedAt,[S.items,S.tasks,S.events,S.books||[],S.shows||[]].map(l=>l.reduce((m,x)=>x.updatedAt>m?x.updatedAt:m,'')).join()].join();if(gc&&k===gk&&Date.now()-gc.at<4000)return gc;
 const d=graphData(),ix=new Map();d.nodes.forEach(n=>{if(KD[n.kind])ix.set(String(n.id),{id:String(n.id),kind:n.kind,refId:n.refId,theme:n.theme,label:n.kind==='theme'?n.theme:n.label,nb:new Set()})});
 d.edges.forEach(([a,b])=>{const x=ix.get(String(a)),y=ix.get(String(b));if(x&&y&&x!==y){x.nb.add(y);y.nb.add(x)}});gk=k;gc={ix,at:Date.now()};return gc}
const nodeOf=id=>all().ix.get(String(id));
const themeId=t=>{const n=normTxt(t);for(const x of all().ix.values())if(x.kind==='theme'&&normTxt(x.theme)===n)return x.id;return ''};
function open(n){if(n.kind==='base')go('bases',n.refId);else if(n.kind==='theme')go('tema',n.theme);else if(n.kind==='task')taskForm(taskById(n.refId));else if(n.kind==='event')eventForm(eventById(n.refId));else if(n.kind==='board')A.board(null,null,{id:n.refId});else openPage(n.id)}
const deg=n=>n.nb.size,ord=Object.keys(KD);
/* como dois itens se ligam, em palavras */
function how(a,b){if(b.kind==='theme')return 'Tema';if(b.kind==='base')return 'Categoria';if(a.kind==='theme'||a.kind==='base')return KD[b.kind][1];if(a.kind==='page'&&b.kind==='page'){const x=itemById(a.id),y=itemById(b.id);if(x&&y){if(same(y.parentId,x.id))return 'Subpágina';if(same(x.parentId,y.id))return 'Página acima';return backlinks(x).some(z=>same(z.id,y.id))?'Cita esta página':'Citada aqui'}}return KD[b.kind][1]}

/* ---------- desenho ---------- */
function painter(c,o){const x=c.getContext('2d'),r=Math.min(2.5,devicePixelRatio||1);let w=0,h=0;const size=()=>{w=c.clientWidth;h=c.clientHeight;c.width=w*r;c.height=h*r};size();
 const F=(b,s)=>(b?'600 ':'500 ')+(s||12.5)+'px Inter,system-ui,sans-serif';
 const meas=n=>{n.ls=wrap(n.label,o.chars||18);x.font=F(true);n.lw=Math.max(...n.ls.map(l=>x.measureText(l).width));n.lh=n.ls.length*15};
 function draw(N,E,v){const bg=css(o.bg||'--bg2'),tx=css('--tx'),ln=css('--bd2'),z=v.z,X=n=>n.x*z+v.x,Y=n=>n.y*z+v.y,hot=v.hot,near=hot&&hot.nb,a=v.a==null?1:v.a;
  x.setTransform(r,0,0,r,0,0);x.clearRect(0,0,w,h);x.lineCap='round';
  E.forEach(([p,q])=>{const on=hot&&(p===hot||q===hot);x.globalAlpha=(hot?on?.95:.18:.9)*a;x.strokeStyle=on?colr(hot.kind):ln;x.lineWidth=on?2:1.3;x.beginPath();x.moveTo(X(p),Y(p));x.lineTo(X(q),Y(q));x.stroke()});
  const k=Math.max(.62,Math.min(1.25,Math.sqrt(z)));
  N.forEach(n=>{const f=!hot||n===hot||near.has(n),R=n.r*k;n.sr=R;x.globalAlpha=(f?1:.22)*a;x.beginPath();x.arc(X(n),Y(n),R+2.5,0,7);x.fillStyle=bg;x.fill();x.beginPath();x.arc(X(n),Y(n),R,0,7);x.fillStyle=colr(n.kind);x.fill();if(n===hot||n.mid){x.lineWidth=2.5;x.globalAlpha=.35*a;x.strokeStyle=colr(n.kind);x.beginPath();x.arc(X(n),Y(n),R+5,0,7);x.stroke()}});
  /* nomes: primeiro o escolhido e os vizinhos, depois os mais ligados; quem não cabe espera o zoom */
  const put=[],hit=(b)=>put.some(p=>b[0]<p[2]&&b[2]>p[0]&&b[1]<p[3]&&b[3]>p[1]);N.forEach(n=>{const s=n.sr;n.bb=[X(n)-s,Y(n)-s,X(n)+s,Y(n)+s]});
  const pr=n=>(n===hot||n.mid?1e6:0)+(near&&near.has(n)?1e5:0)+(n.found?1e4:0)+n.nb.size;x.textAlign='center';x.textBaseline='top';x.lineJoin='round';
  const top=new Set(hot?[]:N.slice().sort((p,q)=>q.nb.size-p.nb.size).slice(0,8).filter(n=>n.nb.size>2));N.slice().sort((p,q)=>pr(q)-pr(p)).forEach(n=>{const cx=X(n),cy=Y(n);if(cx<-80||cx>w+80||cy<-40||cy>h+40)return;const f=!hot||n===hot||near.has(n);if(!f&&z<1.4)return;const m=n.lw/2+5,lx=cx<4||cx>w-4?cx:Math.max(m,Math.min(w-m,cx)),dn=cy+n.sr+5,up=cy-n.sr-6-n.lh,bx=y=>[lx-n.lw/2-3,y-1,lx+n.lw/2+3,y+n.lh+1],over=b=>N.some(m=>m!==n&&b[0]<m.bb[2]&&b[2]>m.bb[0]&&b[1]<m.bb[3]&&b[3]>m.bb[1]);let t=dn,b=bx(dn);/* embaixo; se não couber, em cima; os mais ligados sempre aparecem */if(hit(b)||over(b)){const c2=bx(up);if(up>4&&!hit(c2)&&!over(c2)){t=up;b=c2}else if(top.has(n)&&hit(b)&&!hit(c2)){t=up;b=c2}}if(n!==hot&&!n.mid&&(hit(b)||over(b)&&!top.has(n)))return;put.push(b);x.globalAlpha=(f?1:.4)*a;x.font=F(n===hot||n.mid||top.has(n));n.ls.forEach((l,i)=>{x.lineWidth=4;x.strokeStyle=bg;x.strokeText(l,lx,t+i*15);x.fillStyle=tx;x.fillText(l,lx,t+i*15)})});x.globalAlpha=1}
 return{size,meas,draw,get w(){return w},get h(){return h}}}
const at=(N,v,X,Y,sl)=>{let b=null,bd=sl;N.forEach(n=>{const cx=n.x*v.z+v.x,cy=n.y*v.z+v.y,q=Math.min(Math.hypot(cx-X,cy-Y)-n.sr,Math.abs(X-cx)<n.lw/2+4&&Y>cy&&Y<cy+n.sr+n.lh+8?2:1e9);if(q<bd){bd=q;b=n}});return b};
/* afasta caixas (bolinha + nome) que se encostam */
function apart(N,kx,times,box){for(let t=0;t<times;t++){let any=false;for(let i=0;i<N.length;i++)for(let j=i+1;j<N.length;j++){const a=N[i],b=N[j],aw=Math.max(a.lw/2,a.r)+7,bw=Math.max(b.lw/2,b.r)+7,ox=aw+bw-Math.abs(a.x-b.x),at0=a.y-a.r-5,ab=a.y+a.r+a.lh+9,bt=b.y-b.r-5,bb=b.y+b.r+b.lh+9,oy=Math.min(ab-bt,bb-at0);if(ox<=0||oy<=0)continue;any=true;const wa=a.mid?0:b.mid?1:.5,wb=1-wa;if(ox<oy*kx){const s=(a.x<b.x||a.x===b.x&&i<j?-1:1)*ox;a.x+=s*wa;b.x-=s*wb}else{const s=(a.y+a.lh/2<b.y+b.lh/2?-1:1)*oy;a.y+=s*wa;b.y-=s*wb}}
  if(box)N.forEach(n=>{const m=Math.max(n.lw/2,n.r)+6;n.x=Math.max(m,Math.min(box[0]-m,n.x));n.y=Math.max(n.r+8,Math.min(box[1]-n.r-n.lh-9,n.y))});if(!any)break}}

/* um no meio e os outros em volta, com lugar para todos os nomes */
function ring(N,me,w,h){const l=N.filter(m=>m!==me),n=l.length,two=n>7;me.x=w/2;me.y=h/2-8;l.forEach((m,i)=>{const a=-Math.PI/2+i*2*Math.PI/n+(n%2?0:Math.PI/n),k=two&&i%2?.56:1;m.x=w/2+Math.cos(a)*(w/2-58)*k;m.y=h/2-8+Math.sin(a)*(h/2-34)*k});apart(N,1.1,160,[w,h])}
/* ---------- mapa pequeno, dentro da página ---------- */
function near(id){const n=nodeOf(id);if(!n)return null;const l=[...n.nb].filter(m=>!(m.kind==='task'&&(taskById(m.refId)||{}).status==='completed')).sort((a,b)=>ord.indexOf(a.kind)-ord.indexOf(b.kind)||deg(b)-deg(a)||a.label.localeCompare(b.label,'pt-BR'));return{n,l}}
function box(id,o){o=o||{};const q=near(id);if(!q||!q.l.length)return '';const ky=o.open===false?'Ligações da categoria':'Ligações',op=OPEN.get('d:'+ky,o.open!==false),k=q.l.length,h=Math.min(470,k<4?230:k<8?300:360+Math.max(0,k-12)*14);
 const gr=ord.map(kd=>[kd,q.l.filter(m=>m.kind===kd)]).filter(x=>x[1].length);
 return '<details class="lig"'+(op?' open':'')+' data-det="'+ky+'" data-lig="'+esc(id)+'"><summary>Ligações · '+k+'</summary><button class="btn ghost sm mpx" data-a="map-of" data-id="'+esc(id)+'">'+icon('graph')+'Ampliar</button><div class="mpl" style="height:'+h+'px"><canvas role="img" aria-label="Mapa do que está ligado a '+esc(q.n.label)+'"></canvas></div>'+
 (o.links===false?'':'<div class="mpg">'+gr.map(([kd,l])=>l.slice(0,60).map(m=>'<button class="lr" data-a="map-open" data-id="'+esc(m.id)+'"><i class="mpd" style="background:'+colr(kd)+'"></i><span class="t trunc">'+esc(m.label)+'</span><span class="when">'+esc(how(q.n,m))+'</span></button>').join('')).join('')+'</div>')+'</details>'}
let last='';
function small(d){const id=d.dataset.lig,c=d.querySelector('canvas'),q=near(id);if(!c||!q||!c.clientWidth)return;const P=painter(c,{chars:16}),w=P.w,h=P.h,cap=Math.max(4,Math.min(18,Math.floor(w*h/9800)));
 /* um de cada tipo por vez, para caber de tudo um pouco */
 const by=ord.map(k=>q.l.filter(m=>m.kind===k)).filter(l=>l.length),pick=[];for(let i=0;pick.length<cap&&i<60;i++)by.forEach(l=>{if(l[i]&&pick.length<cap)pick.push(l[i])});pick.sort((a,b)=>ord.indexOf(a.kind)-ord.indexOf(b.kind));
 const mk=n=>({id:n.id,kind:n.kind,refId:n.refId,theme:n.theme,label:n.label,src:n,nb:new Set(),r:7.5}),me=mk(q.n),N=[me,...pick.map(mk)];me.r=13;me.mid=true;N.forEach(P.meas);ring(N,me,w,h);
 const E=N.slice(1).map(m=>[me,m]);for(let i=1;i<N.length;i++)for(let j=i+1;j<N.length;j++)if(N[i].src.nb.has(N[j].src))E.push([N[i],N[j]]);E.forEach(([a,b])=>{a.nb.add(b);b.nb.add(a)});
 const v={z:1,x:0,y:0,a:1},fin=N.map(m=>[m.x,m.y]),fr=t=>{const e=1-Math.pow(1-t,3);N.forEach((m,i)=>{m.x=me===m?fin[i][0]:w/2+(fin[i][0]-w/2)*(.55+.45*e);m.y=me===m?fin[i][1]:h/2-8+(fin[i][1]-h/2+8)*(.55+.45*e)});v.a=.25+.75*e;P.draw(N,E,v)};
 if(d.dataset.done||last===id||matchMedia('(prefers-reduced-motion:reduce)').matches)fr(1);else{const t0=performance.now(),go1=t=>{if(!c.isConnected)return;const p=Math.min(1,Math.max(0,(t-t0)/420));fr(p);if(p<1)requestAnimationFrame(go1)};requestAnimationFrame(go1)}d.dataset.done=1;last=id;
 const f=e=>{const b=c.getBoundingClientRect();return at(N,v,e.clientX-b.left,e.clientY-b.top,14)};c.onclick=e=>{const m=f(e);if(m&&m!==me)open(m.src)};c.onpointermove=e=>{if(e.pointerType==='touch')return;const m=f(e);if(m!==v.hot){v.hot=m||null;c.style.cursor=m&&m!==me?'pointer':'';P.draw(N,E,v)}};c.onpointerleave=()=>{if(v.hot){v.hot=null;P.draw(N,E,v)}}}
/* desenha só quando aparece na tela */
let eye=null;function mount(m){if(eye)eye.disconnect();const l=(m||document).querySelectorAll('details.lig');if(!l.length)return;eye=new IntersectionObserver(es=>es.forEach(e=>{if(e.isIntersecting&&e.target.closest('details').open){eye.unobserve(e.target);small(e.target.closest('details'))}}),{rootMargin:'120px'});l.forEach(d=>{eye.observe(d.querySelector('.mpl'));d.addEventListener('toggle',()=>{if(d.open&&!d.dataset.done)small(d)})})}
let rz=0;window.addEventListener('resize',()=>{clearTimeout(rz);rz=setTimeout(()=>{if(UI.view==='grafo'){if(!busy())renderMain()}else document.querySelectorAll('details.lig[open]').forEach(d=>{if(d.dataset.done)small(d)})},250)});

/* ---------- mapa inteiro ---------- */
const POS=new Map();let foc='',dep=1,hotId='',vw=null;
function pickSet(){const ix=all().ix;let l;if(foc&&ix.has(foc)){const s=new Set([ix.get(foc)]);let fr=[...s];for(let i=0;i<dep;i++){const nx=[];fr.forEach(n=>n.nb.forEach(m=>{if(!s.has(m)&&on(m.kind)){s.add(m);nx.push(m)}}));fr=nx}l=[...s]}else{foc='';l=[...ix.values()].filter(n=>on(n.kind))}
 const ok=new Set(l),g=n=>{let k=0;n.nb.forEach(m=>{if(ok.has(m))k++});return k},m=l.map(n=>[n,g(n)]),loose=m.filter(x=>!x[1]).length;let r=m;if(!foc&&!cfg().mapLoose&&loose<m.length)r=m.filter(x=>x[1]);r.sort((a,b)=>b[1]-a[1]);return{l:r.slice(0,260),loose,more:Math.max(0,r.length-260)}}
VIEWS.grafo=()=>{const f=foc&&nodeOf(foc);return '<div class="pad wide mpp"><div class="ph"><h1>Mapa</h1></div><div class="mps"><label class="quick">'+icon('search')+'<input id="gq" type="search" autocomplete="off" placeholder="Achar no mapa" value="'+esc(UI.gq||'')+'" aria-label="Achar no mapa"></label><div id="gql"></div></div>'+
 '<div class="agb" data-keep="mpf" role="group" aria-label="Mostrar no mapa">'+ord.map(k=>'<button class="agc'+(on(k)?' on':'')+'" data-a="map-kind" data-k="'+k+'" aria-pressed="'+on(k)+'"><i class="mpd" style="background:'+colr(k)+'"></i>'+KD[k][0]+'</button>').join('')+(foc?'':'<button class="agc'+(cfg().mapLoose?' on':'')+'" data-a="map-loose" aria-pressed="'+!!cfg().mapLoose+'">Sem ligação</button>')+'</div>'+
 (f?'<div class="mpb"><span class="trunc">Em volta de <b>'+esc(f.label)+'</b></span><div class="seg" role="group" aria-label="Distância">'+[1,2,3].map(i=>'<button data-a="map-dep" data-k="'+i+'" class="'+(dep===i?'on':'')+'" aria-label="'+i+(i>1?' passos':' passo')+'">'+i+'</button>').join('')+'</div>'+ib('map-all','x','Ver o mapa todo')+'</div>':'')+
 '<div id="gwrap"><canvas id="graph" aria-label="Mapa de ligações"></canvas><div class="mpz">'+ib('map-z','plus','Aproximar','data-k="1.35"')+'<button class="ib" data-a="map-z" data-k=".74" aria-label="Afastar"><b>−</b></button>'+ib('map-fit','target','Ver tudo')+'</div><div id="mpn"></div></div></div>'};
let live=null;
AFTER.grafo=m=>{const c=$('#graph'),P=painter(c,{chars:18}),w=P.w,h=P.h,s=pickSet(),src=new Map(),N=s.l.map(([n,g],i)=>{const o={id:n.id,kind:n.kind,refId:n.refId,theme:n.theme,label:n.label,src:n,nb:new Set(),g,vx:0,vy:0,mid:n.id===foc,r:Math.min(20,7+Math.sqrt(g)*2.3)};src.set(n,o);const p=POS.get(n.id);if(p){o.x=p[0];o.y=p[1];o.old=true}return o}),E=[];
 if(!N.length){$('#gwrap').innerHTML=empty('graph','Nada para mostrar','Ligue mais tipos ali em cima, ou escreva @ ou [[nome]] em uma página para criar ligações.');live=null;return}
 N.forEach(n=>{P.meas(n);n.src.nb.forEach(q=>{const b=src.get(q);if(b&&n.id<b.id)E.push([n,b]);if(b)n.nb.add(b)})});
 /* quem é novo nasce perto de quem já tem lugar */
 N.forEach((n,i)=>{if(n.old)return;const p=[...n.nb].find(q=>q.x!=null),a=i*2.39996,q=46*Math.sqrt(i+.6);n.x=(p?p.x:0)+Math.cos(a)*(p?70:q);n.y=(p?p.y:0)+Math.sin(a)*(p?70:q)});
 const asp=Math.max(.55,Math.min(1.9,w/h));let al=N.every(n=>n.old)?.12:1;
 const step=()=>{for(let i=0;i<N.length;i++){const a=N[i];for(let j=i+1;j<N.length;j++){const b=N[j];let dx=a.x-b.x||.1,dy=a.y-b.y||.1;const q=dx*dx+dy*dy;if(q>250000)continue;const f=Math.min(5200*al/q,14)/Math.sqrt(q)*2;dx*=f;dy*=f;a.vx+=dx;a.vy+=dy;b.vx-=dx;b.vy-=dy}a.vx-=a.x*.011*al/asp;a.vy-=a.y*.011*al*asp}
  E.forEach(([a,b])=>{const dx=b.x-a.x,dy=b.y-a.y,q=Math.hypot(dx,dy)||1,L=88+(a.r+b.r)+Math.min(70,Math.max(a.g,b.g)*4),f=(q-L)*.075*al/q,wa=b.g/(a.g+b.g);a.vx+=dx*f*2*wa;a.vy+=dy*f*2*wa;b.vx-=dx*f*2*(1-wa);b.vy-=dy*f*2*(1-wa)});
  N.forEach(n=>{if(n.fix){n.vx=n.vy=0;return}n.vx*=.68;n.vy*=.68;n.x+=Math.max(-22,Math.min(22,n.vx));n.y+=Math.max(-22,Math.min(22,n.vy))});al*=.975};
 const mid=foc&&N.length<=Math.max(12,w*h/10500)&&N.find(n=>n.mid);
 const t0=performance.now();if(mid){ring(N,mid,w,h-(h>420?10:0));al=0}else if(al>.5||N.some(n=>!n.old)){al=1;while(al>.03&&performance.now()-t0<260)step();
  /* estica para o formato da tela: sobra mais espaço para os nomes */
  const xs=N.map(n=>n.x),ys=N.map(n=>n.y),rx=Math.max(...xs)-Math.min(...xs)+1,ry=Math.max(...ys)-Math.min(...ys)+1,q=(w-120)/(h-90)/(rx/ry),kx=Math.max(1,Math.min(1.7,q)),ky=Math.max(1,Math.min(1.7,1/q));N.forEach(n=>{n.x*=kx;n.y*=ky});apart(N,1,N.length>120?14:60)}al=0;if(!mid)N.forEach(n=>POS.set(n.id,[n.x,n.y]));
 const v={z:1,x:w/2,y:h/2,hot:N.find(n=>n.id===hotId)||null},bounds=()=>{let a=1e9,b=1e9,p=-1e9,q=-1e9;N.forEach(n=>{a=Math.min(a,n.x);p=Math.max(p,n.x);b=Math.min(b,n.y);q=Math.max(q,n.y)});return[a,b,p,q]};
 const fit=()=>{if(mid)return{z:1,x:0,y:0};const[a,b,p,q]=bounds(),z=Math.max(.16,Math.min(1.15,(w-112)/(p-a+1),(h-84)/(q-b+1)));return{z,x:w/2-18-(a+p)/2*z,y:h/2-10-(b+q)/2*z}};Object.assign(v,vw&&vw.k===foc+dep&&vw.w===w?vw.v:fit());
 let raf=0,to=null;const paint=()=>{raf=0;if(!c.isConnected)return;let more=false;if(al>.02){step();more=true}if(to){const k=.2;['z','x','y'].forEach(p=>v[p]+=(to[p]-v[p])*k);if(Math.abs(to.z-v.z)<.002&&Math.hypot(to.x-v.x,to.y-v.y)<.6){Object.assign(v,to);to=null}else more=true}P.draw(N,E,v);if(more)ask();else{if(!mid)N.forEach(n=>POS.set(n.id,[n.x,n.y]));vw={k:foc+dep,w,v:{z:v.z,x:v.x,y:v.y}}}},ask=()=>{if(!raf)raf=requestAnimationFrame(paint)};
 const card=()=>{const e=$('#mpn'),n=v.hot;hotId=n?n.id:'';if(!n){e.innerHTML='';return}const l=[...n.src.nb].sort((a,b)=>ord.indexOf(a.kind)-ord.indexOf(b.kind)||deg(b)-deg(a));e.innerHTML='<div class="mpk"><div class="row"><i class="mpd" style="background:'+colr(n.kind)+'"></i><b class="trunc sp">'+esc(n.label)+'</b>'+ib('map-x','x','Fechar')+'</div><p class="mut small">'+KD[n.kind][1]+' · '+(l.length?l.length+(l.length>1?' ligações':' ligação'):'sem ligações')+'</p>'+(l.length?'<div class="mpc">'+l.slice(0,30).map(q=>'<button class="agc" data-a="map-go" data-id="'+esc(q.id)+'"><i class="mpd" style="background:'+colr(q.kind)+'"></i><span class="trunc">'+esc(q.label)+'</span></button>').join('')+'</div>':'')+'<div class="row"><button class="btn pri sm" data-a="map-open" data-id="'+esc(n.id)+'">Abrir</button>'+(l.length&&n.id!==foc?'<button class="btn sm" data-a="map-of" data-id="'+esc(n.id)+'">Ver só em volta</button>':'')+'</div></div>'};
 const sel=(n,center)=>{v.hot=n;card();if(n&&center){const z=Math.max(v.z,.85);to={z,x:w/2-n.x*z,y:h*.36-n.y*z}}ask()};
 const zm=(k,X,Y)=>{const nz=Math.max(.14,Math.min(4,v.z*k));to=null;v.x=X-(X-v.x)*nz/v.z;v.y=Y-(Y-v.y)*nz/v.z;v.z=nz;ask()};
 live={sel:id=>{const n=N.find(q=>q.id===id);if(n)sel(n,true);return !!n},none:()=>sel(null),zoom:k=>{const z=Math.max(.14,Math.min(4,v.z*k));to={z,x:w/2-(w/2-v.x)*z/v.z,y:h/2-(h/2-v.y)*z/v.z};ask()},fit:()=>{to=fit();ask()},N,v};
 card();P.draw(N,E,v);
 const xy=e=>{const b=c.getBoundingClientRect();return[e.clientX-b.left,e.clientY-b.top]},T=new Map();let dr=null,mv=false,pd=0;
 c.onwheel=e=>{e.preventDefault();const[X,Y]=xy(e);zm(Math.exp(-e.deltaY*.0016),X,Y)};
 c.onpointerdown=e=>{T.set(e.pointerId,e);c.setPointerCapture(e.pointerId);const[X,Y]=xy(e);to=null;mv=false;dr=T.size>1?null:{n:at(N,v,X,Y,e.pointerType==='touch'?20:8),x:X,y:Y,ox:v.x,oy:v.y};pd=0};
 c.onpointermove=e=>{const[X,Y]=xy(e);if(T.has(e.pointerId))T.set(e.pointerId,e);if(T.size===2){const[a,b]=[...T.values()].map(xy),q=Math.hypot(a[0]-b[0],a[1]-b[1]);if(pd)zm(q/pd,(a[0]+b[0])/2,(a[1]+b[1])/2);pd=q;mv=true;return}
  if(dr&&T.size){if(!mv&&Math.hypot(X-dr.x,Y-dr.y)<(e.pointerType==='touch'?9:4))return;mv=true;if(dr.n&&e.pointerType!=='touch'){dr.n.fix=true;dr.n.x=(X-v.x)/v.z;dr.n.y=(Y-v.y)/v.z;al=Math.max(al,.22)}else{v.x=dr.ox+X-dr.x;v.y=dr.oy+Y-dr.y}ask();return}
  if(e.pointerType!=='touch'&&!hotId){const n=at(N,v,X,Y,8);if(n!==v.hot){v.hot=n||null;c.style.cursor=n?'pointer':'grab';ask()}}};
 c.onpointerup=c.onpointercancel=e=>{T.delete(e.pointerId);pd=0;const d=dr;dr=null;if(d&&d.n)d.n.fix=false;if(!d||mv||e.type!=='pointerup')return;if(d.n&&d.n.id===hotId)return open(d.n.src);sel(d.n||null)};
 const i=$('#gq'),ql=$('#gql'),look=()=>{const q=normTxt(i.value).trim();UI.gq=i.value;N.forEach(n=>n.found=!!q&&normTxt(n.label).includes(q));if(!q){ql.innerHTML='';return ask()}const l=[...all().ix.values()].filter(n=>normTxt(n.label).includes(q)).sort((a,b)=>normTxt(b.label).startsWith(q)-normTxt(a.label).startsWith(q)||deg(b)-deg(a)).slice(0,8);ql.innerHTML='<div class="mpq">'+(l.map(n=>'<button class="lr" data-a="map-find" data-id="'+esc(n.id)+'"><i class="mpd" style="background:'+colr(n.kind)+'"></i><span class="t trunc">'+esc(n.label)+'</span><span class="when">'+KD[n.kind][1]+'</span></button>').join('')||'<p class="none">Nada com esse nome.</p>')+'</div>';ask()};
 i.oninput=look;i.onkeydown=e=>{if(e.key==='Enter'){const b=ql.querySelector('button');if(b)b.click()}};if(m&&UI.gq)look()};
function around(id){foc=String(id);dep=1;hotId='';vw=null;UI.gq='';if(UI.view==='grafo')renderMain();else go('grafo')}
Object.assign(A,{'map-of':(el,e,d)=>{e.preventDefault();around(d.id)},'map-open':(el,e,d)=>{const n=nodeOf(d.id);if(n)open(n)},'map-go':(el,e,d)=>{if(!live||!live.sel(d.id))around(d.id)},'map-find':(el,e,d)=>{UI.gq='';const i=$('#gq');if(i){i.value='';i.blur()}$('#gql').innerHTML='';if(!live||!live.sel(d.id))around(d.id)},
 'map-kind':(el,e,d)=>{set({[KD[d.k][3]]:!on(d.k)});vw=null;renderMain()},'map-loose':()=>{set({mapLoose:!cfg().mapLoose});vw=null;renderMain()},'map-dep':(el,e,d)=>{dep=+d.k;vw=null;renderMain()},'map-all':()=>{foc='';hotId='';vw=null;renderMain()},'map-x':()=>live&&live.none(),'map-z':(el,e,d)=>live&&live.zoom(+d.k),'map-fit':()=>live&&live.fit()});
['pagina','tema','bases'].forEach(k=>{const f=AFTER[k];AFTER[k]=m=>{if(f)f(m);mount(m)}});
return{box,mount,near,themeId,around,live:()=>live,all}})();
