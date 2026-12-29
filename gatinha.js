/* LiDesigner — cenas das gatinhas: comer, beber, brincar, ventilador, andar, caixinha e visitas.
   O corpo é articulado (quadril, peito, patas, cauda) e desenhado quadro a quadro; o rosto é o mesmo do foco.js.
   Cores em variáveis CSS no grupo .cn, uma por parte do corpo: --corpo --sombra --pontas --patas --peito --listras. */
const Cena=(()=>{
const PI=Math.PI,sin=Math.sin,abs=Math.abs,max=Math.max,min=Math.min,r2=n=>Math.round(n*100)/100;
const ease=u=>u<=0?0:u>=1?1:u*u*u*(u*(u*6-15)+10),clamp=(x,a,b)=>max(a,min(b,x));
/* valor ao longo do tempo: K(t, t0,v0, t1,v1, ...) com aceleração e freada suaves */
const K=(t,...a)=>{if(t<=a[0])return a[1];for(let i=2;i<a.length;i+=2)if(t<a[i])return a[i-1]+(a[i+1]-a[i-1])*ease((t-a[i-2])/(a[i]-a[i-2]));return a[a.length-1]};
/* curva fechada e lisa que passa por todos os pontos */
const loop=p=>{const n=p.length;let d='M'+r2(p[0][0])+' '+r2(p[0][1]);for(let i=0;i<n;i++){const a=p[(i+n-1)%n],b=p[i],c=p[(i+1)%n],e=p[(i+2)%n];d+='C'+[b[0]+(c[0]-a[0])/6,b[1]+(c[1]-a[1])/6,c[0]-(e[0]-b[0])/6,c[1]-(e[1]-b[1])/6,c[0],c[1]].map(r2).join(' ')}return d+'z'};
/* s: 1 = sentada de frente, 0 = de lado. O contorno passa de um ao outro ponto a ponto: ela gira, não troca de desenho. */
const STAND={s:0,hx:-19,hy:-28,cx:13,cy:-30,rh:21,rc:20,nx:16,ny:-26,hr:0,fx:7,fy:0,ar:1,F1x:21,F1y:0,F2x:10,F2y:0,B1x:-26,B1y:0,B2x:-15,B2y:0,tu:1};
const P=o=>Object.assign({},STAND,o);
const EAT=P({hy:-28,cx:15,cy:-23,rc:19,nx:23,ny:-17,hr:5,fx:6,fy:7,F1x:23,F2x:11,ar:2}),
 CROUCH=P({hx:-19,hy:-26,cx:14,cy:-19,rc:18,nx:20,ny:-14,hr:-2,fx:7,fy:1,F1x:27,F2x:17,B1x:-25,B2x:-13,ar:3,tu:.5}),
 LEAP=P({hx:-22,hy:-28,cx:16,cy:-35,nx:18,ny:-20,hr:-5,fx:7,fy:1,F1x:38,F1y:-24,F2x:31,F2y:-29,B1x:-42,B1y:-10,B2x:-35,B2y:-7,ar:0,rh:19,rc:19,tu:.5}),
 LAND=P({hx:-18,hy:-31,cx:14,cy:-22,nx:20,ny:-15,hr:5,fx:7,fy:4,F1x:30,F2x:19,B1x:-22,B2x:-12,ar:3,tu:1.1}),
 BAT=P({hx:-18,hy:-25,cx:11,cy:-31,nx:16,ny:-25,hr:2,fx:7,fy:3,F1x:19,F2x:9,B1x:-21,B2x:-10,ar:2,rh:22,tu:.8});
/* sentada: igualzinha à gatinha parada do foco.js */
const SIT=c=>P({s:1,hx:-14,hy:-26,cx:8,cy:-38,rh:24,rc:22,nx:-8*c.k/c.hs,ny:(-22*c.k-14)/c.hs,fx:0,F1x:14,F2x:-14,B1x:-20,B2x:10,ar:2,tu:.5});
const FP=[[21.400,-65],[36.400,-32.500],[29.500,-3.300],[0,1],[-29.500,-3.300],[-36.400,-32.500],[-21.400,-65],[0,-76]];
const seq=(t,...a)=>{if(t<=a[0])return Object.assign({},a[1]);for(let i=2;i<a.length;i+=2)if(t<a[i]){const u=ease((t-a[i-2])/(a[i]-a[i-2])),x=a[i-1],y=a[i+1],o={};for(const q in x)o[q]=x[q]+(y[q]-x[q])*u;return o}return Object.assign({},a[a.length-1])};
/* passos: a pata fica presa no chão enquanto o corpo passa por cima, depois levanta e vai à frente */
const gait=(p,dist,amt,k)=>{const S=36,a=.31*S;[['F1',0],['B2',.12],['F2',.5],['B1',.62]].forEach(([n,o])=>{let f=(dist/k/S+o)%1;if(f<0)f+=1;let x,y=0;if(f<.62)x=a-2*a*f/.62;else{const u=(f-.62)/.38;x=-a+2*a*ease(u);y=-6.500*sin(PI*u)}p[n+'x']+=x*amt;p[n+'y']+=y*amt});
 const w=dist/k/S*2*PI;p.cy+=.9*sin(w*2)*amt;p.hy+=.9*sin(w*2+1.6)*amt;p.hr+=.8*sin(w+.6)*amt;p.ny+=.6*sin(w*2+2.2)*amt};
const el=(t,a,h)=>'<'+t+' '+Object.entries(a).map(([k,v])=>k+'="'+v+'"').join(' ')+(h!=null?'>'+h+'</'+t+'>':'/>');
const leg=n=>'<g class="'+n+'"><path class="u" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path class="s" fill="none" stroke-linecap="round"/><ellipse class="w"/></g>';
const HEART='M0 6C-9 0-8-7-3.500-7-1.500-7 0-5.500 0-4 0-5.500 1.500-7 3.500-7 8-7 9 0 0 6z';
/* caixa de areia: o fundo fica na casinha; a parede da frente passa por cima da gatinha quando ela entra */
const TORR=[[-20,-1],[13,1.500],[-5,2],[24,-1],[-29,1.500],[4,-2]];
const boxBack='<ellipse cx="0" cy="3" rx="43" ry="4.500" fill="#6B5560" opacity=".13"/><path d="M-40-23h80l-5 24q-1 4-6 4h-58q-5 0-6-4z" fill="#B7A6D6"/><ellipse cx="0" cy="-23" rx="40" ry="8" fill="#A493C6"/><ellipse cx="0" cy="-21.500" rx="36.500" ry="6.300" fill="#EFE3CB"/><path d="M-22-22q3-1.500 6 0M-3-18.500q3-1.500 6 0M14-23q3-1.500 6 0" stroke="#DCCBA9" stroke-width="1.500" stroke-linecap="round" fill="none"/>',
 boxFront='<path d="M-40-23A40 8 0 0 0 40-23L35 1q-1 4-6 4h-58q-5 0-6-4z" fill="#C9BAE4"/><path d="M-40-23A40 8 0 0 0 40-23L39.300-19.500A39.300 8 0 0 1-39.300-19.500z" fill="#DDD2F1"/><g fill="#fff" opacity=".75" transform="translate(0,-5)"><ellipse cy="2.200" rx="3.600" ry="2.800"/><circle cx="-4.300" cy="-1.600" r="1.500"/><circle cx="-1.500" cy="-3.600" r="1.500"/><circle cx="1.500" cy="-3.600" r="1.500"/><circle cx="4.300" cy="-1.600" r="1.500"/></g>',
 COCO='<path d="M-6.500 2.500q-2-3.200 1.500-4.200-1.300-3 2-3.600-.3-2.600 2.700-4.200.2 1.700 1.600 2.500 1.500 1 .8 2.600 2.900.5 1.900 3 3.200 1 1.800 3.900-1.200 1.600-6.200 1.600t-6.100-1.600z" fill="#A67C5B"/><path d="M-3.500-2q3 1.300 6.200-.2M-1.700-5.500q1.700.8 3.300-.1" stroke="#8A6346" stroke-width=".9" stroke-linecap="round" fill="none"/><circle cx="-2" cy=".9" r=".85" fill="#3B2A20"/><circle cx="2.200" cy=".9" r=".85" fill="#3B2A20"/><path d="M-.9 2.100q1 .9 2 0" stroke="#3B2A20" stroke-width=".7" stroke-linecap="round" fill="none"/>',
 XIXI='<ellipse cx="0" cy="1.500" rx="8" ry="3" fill="#EBCB62"/><ellipse cx="-1" cy="1" rx="5" ry="1.700" fill="#F5E08D"/>',GOTA='<path d="M0-7C3.500-2 5 0 5 2.500A5 5 0 0 1-5 2.500C-5 0-3.500-2 0-7z" fill="#F3D25F"/><path d="M-2.500 2.500q.3 2 2 2.500" stroke="#FFF3B8" stroke-width="1.300" stroke-linecap="round" fill="none"/>',
 /* n: uma letra por presentinho, x = xixi, c = cocô */
 clump=n=>n.slice(0,TORR.length).split('').map((q,i)=>'<g class="trr" transform="translate('+TORR[i][0]+','+(TORR[i][1]-22)+')">'+(q==='x'?XIXI:COCO)+'</g>').join('');
 caixa=n=>'<g class="cxa" transform="translate(316,203)">'+boxBack+clump(n)+boxFront+(n.length>4?'<g class="fed" fill="none" stroke="#B9C48F" stroke-width="2" stroke-linecap="round"><path d="M-14-34q4-4 0-8t0-8"/><path d="M2-37q4-4 0-8t0-8"/><path d="M17-34q4-4 0-8t0-8"/></g>':'')+'</g>';
const YARN='<path class="yt" fill="none" stroke="#DB8299" stroke-width="1.800" stroke-linecap="round"/><ellipse class="ys" ry="3" fill="#6B5560" opacity=".16"/><g class="yb"><circle r="13" fill="#EC9DB0"/><path d="M-11-6Q0 1 12-5M-13 1Q0 9 13 2M-8 9Q2 13 9 8M-6-11Q7-6 9 8" fill="none" stroke="#D67C94" stroke-width="1.700" stroke-linecap="round"/><path d="M-7-8q3-3 7-3" stroke="#FBD3DC" stroke-width="2.200" fill="none" stroke-linecap="round"/></g>';
const bowl=(c1,c2,c3)=>[el('ellipse',{cx:0,cy:12,rx:31,ry:4,fill:'#6B5560',opacity:.13})+'<path d="M-32-9h64l-6 17q-1 4-6 4h-40q-5 0-6-4z" fill="'+c1+'"/><path d="M-29 1h58l-1 3h-56z" fill="'+c3+'" opacity=".55"/>'+el('ellipse',{cx:0,cy:-9,rx:32,ry:7,fill:c3})+el('ellipse',{cx:0,cy:-8.500,rx:28,ry:5.300,fill:c2})];
/* grãos de ração empilhados, do fundo para o topo */
const KIB=[];for(let y=0;y<4;y++)for(let i=0,n=[9,8,6,3][y];i<n;i++)KIB.push([(i-(n-1)/2)*5.7+((i*7+y*3)%5-2)*.5,-8-y*3.500+((i*5+y)%3-1)*.7,2.900+((i+y)%3)*.35,['#B98258','#A9744C','#C8946A'][(i*2+y)%3]]);
const FISH='<g class="pf"><path d="M-17 0C-10-9 6-9 13 0 6 8-10 8-17 0z" fill="#9CC3D8"/><path d="M11 0l10-7q-2 7 0 14z" fill="#86B0C8"/><circle cx="-10" cy="-1.500" r="1.500" fill="#3A4A55"/><path d="M-4-4q3 4 0 8" stroke="#7BA6BF" stroke-width="1.500" fill="none"/></g>';

const L={},kinds=['amiga','main','caixa'];
function build(c){const v=c.pal,ns='http://www.w3.org/2000/svg',n=document.createElementNS(ns,'g');n.setAttribute('class','cn');c.n=n;const q=s=>n.querySelector(s),Q=s=>[...n.querySelectorAll(s)];
 if(c.kind==='limpa'){n.innerHTML='<g transform="translate(316,203)">'+boxBack+clump(c.n0)+'<g class="pa"><path d="M0 0L16-46" stroke="#8FB8DC" stroke-width="5" stroke-linecap="round"/><path d="M-13-3h18l-2 9q-7 4-14 0z" fill="#A9CBE8"/><path d="M-9 0v5M-4 0v6M1 0v5" stroke="#7FA9CF" stroke-width="1.500" stroke-linecap="round"/>'+c.n0.split('').map(q=>'<g class="ptr" transform="translate(-4,-4)">'+(q==='x'?XIXI:COCO)+'</g>').join('')+'</g>'+boxFront+'<g class="bri" fill="#F6CF6B">'+[[-26,-40],[0,-50],[27,-38],[14,-30],[-12,-31]].map(([x,y])=>'<g transform="translate('+x+','+y+')"><path d="M0-7Q1-1 7 0 1 1 0 7-1 1-7 0-1-1 0-7z"/></g>').join('')+'</g></g>';c.e={pa:q('.pa'),ptr:Q('.ptr'),trr:Q('.trr'),bri:Q('.bri path')};return}
 n.style.cssText='--corpo:'+v.corpo+';--sombra:'+v.sombra+';--pontas:'+v.pontas+';--patas:'+v.patas+';--peito:'+v.peito+';--listras:'+v.listras;
 const front=c.kind==='fan',tail='<g class="tail"><path class="t0" fill="none" stroke="var(--pontas)" stroke-linecap="round"/>'+(v.rajada?'<path class="t1" fill="none" stroke="var(--listras)" stroke-dasharray="5 8"/>':'')+'</g>';
 const lst='<path class="bs" fill="none" stroke="var(--listras)" stroke-width="4.200" stroke-linecap="round" stroke-linejoin="round"/>',toes='<path class="wl" fill="none" stroke="#3B332D" stroke-width="1.300" stroke-linecap="round" opacity=".3"/>';
 const body=front?'<path class="bd" fill="var(--corpo)"/>'+lst+'<path class="cp" fill="var(--peito)"/><path class="fl" fill="none" stroke="var(--sombra)" stroke-width="2" stroke-linecap="round"/><g class="pw"><ellipse class="w1" fill="var(--patas)"/><ellipse class="w2" fill="var(--patas)"/>'+toes+'</g>'
  :leg('F2')+leg('B2')+'<path class="bd" fill="var(--corpo)"/><path class="cp" fill="var(--peito)" d="M0-58C11-58 17-44 17-30S11-6 0-6-17-16-17-30-11-58 0-58z"/>'+lst+(v.rajada?'<path class="bs2" d="M-35-30q8 1 13 6M-37-19q8 0 13 5M-30-43q7 1 11 6M35-30q-8 1-13 6M37-19q-8 0-13 5M30-43q-7 1-11 6" fill="none" stroke="var(--listras)" stroke-width="4.200" stroke-linecap="round"/>':'')+leg('B1')+'<path class="hh" fill="none" stroke="var(--sombra)" stroke-width="2.200" stroke-linecap="round"/><ellipse class="w2" fill="var(--patas)"/>'+leg('F1')+toes;
 const prop=c.kind==='eat'?'<g class="bwl"><g class="bin">'+bowl('#EFAE9E','#C98774','#E39A89')[0]+(c.fish?FISH:'<g class="kb">'+KIB.map(q=>el('circle',{cx:r2(q[0]),cy:r2(q[1]),r:q[2],fill:q[3]})).join('')+'</g>')+'<path class="lip" d="M-32-9A32 7 0 0 0 32-9L31-5A31 7 0 0 1-31-5z" fill="#F4BDB0"/></g></g><g class="cr">'+Array.from({length:9},(x,i)=>el('circle',{r:[1.700,1.300,2][i%3],fill:['#B98258','#C8946A'][i%2]})).join('')+'</g>'
  :c.kind==='drink'?'<g class="bwl"><g class="bin">'+bowl('#A9CBE8','#CDE8F6','#8FB8DC')[0]+'<g class="rp" fill="none" stroke="#fff" stroke-width="1.300">'+'<ellipse cy="-8.500"/>'.repeat(3)+'</g><path d="M-20-10q6-3 14-2.500" stroke="#fff" stroke-width="1.600" stroke-linecap="round" fill="none" opacity=".8"/></g></g><path class="tg" fill="#F08E9A"/><g class="cr">'+'<circle r="1.600" fill="#A9D6EE"/>'.repeat(5)+'</g>'
  :c.kind==='caixa'?'<g transform="translate(316,203)">'+boxFront+'</g><g class="bal"><path d="M-17-13h34q7 0 7 7v12q0 7-7 7h-8l6 8-15-8h-17q-7 0-7-7v-12q0-7 7-7z" fill="#fff" stroke="#DDD2F1" stroke-width="1.500" stroke-linejoin="round"/><g transform="scale('+(c.oque==='x'?1.200:1.500)+')">'+(c.oque==='x'?GOTA:'<g transform="translate(0,2)">'+COCO+'</g>')+'</g></g><g class="cr">'+Array.from({length:8},(x,i)=>el('circle',{r:[1.500,1.200,1.800][i%3],fill:['#E3D2AE','#D3BF97'][i%2]})).join('')+'</g>'
  :c.kind==='play'||(c.kind==='bola'&&c.slot==='main')?YARN:c.kind==='chamego'&&c.slot==='main'?'<g class="hts" fill="#F08A9B">'+('<path d="'+HEART+'"/>').repeat(4)+'</g>':'';
 n.innerHTML='<ellipse class="sh" cy="213" ry="4.500" fill="#6B5560"/><g class="ct"><g class="sd">'+tail+body+'</g>'+(front?'<g class="hd"><g class="tf" fill="var(--corpo)">'+'<path/>'.repeat(9)+'</g>'+c.head+'<path class="tp" fill="var(--sombra)"/></g>':'<g class="hd">'+c.head+'</g>')+'</g><g class="pr">'+prop+'</g>';
 c.e={sh:q('.sh'),ct:q('.ct'),sd:q('.sd'),t0:q('.t0'),t1:q('.t1'),bd:q('.bd'),bs:q('.bs'),bs2:q('.bs2'),hh:q('.hh'),hd:q('.hd'),c1:q('.ce1'),c2:q('.ce2'),op:q('.op'),cl:q('.cl'),pup:Q('.pup'),mth:q('.mth'),tng:q('.tng'),wh:q('.wh'),fc:Q('.fc'),fs:q('.fs'),ck:Q('.ck1'),L:{},cp:q('.cp'),fl:q('.fl'),w1:q('.w1'),w2:q('.w2'),wl:q('.wl'),tf:Q('.tf path'),tp:q('.tp'),bwl:q('.bwl'),bin:q('.bin'),kb:Q('.kb circle'),pf:q('.pf'),cr:Q('.cr circle'),rp:Q('.rp ellipse'),tg:q('.tg'),yb:q('.yb'),ys:q('.ys'),yt:q('.yt'),hts:Q('.hts path')};
 if(!front)['F1','F2','B1','B2'].forEach(l=>{const g=q('.'+l),far=l[1]==='2',o={g,u:g.querySelector('.u'),s:g.querySelector('.s'),w:g.querySelector('.w')};o.u.setAttribute('stroke',far?'var(--sombra)':'var(--corpo)');o.s.setAttribute('stroke','var(--patas)');o.w.setAttribute('fill','var(--patas)');if(far)o.s.style.filter=o.w.style.filter='brightness(.93)';c.e.L[l]=o});
 if(!v.rajada)c.e.bs.style.display='none'}
const st=(o,s)=>{if(o&&o._s!==s){o._s=s;o.style.transform=s}},at=(o,k,v)=>{if(o){const q='_'+k;if(o[q]!==v){o[q]=v;o.setAttribute(k,v)}}};
/* mola: cabeça, orelhas e cauda chegam um tiquinho depois do corpo */
const spr=(c,n,to,w,z,dt)=>{const s=c.s[n]||(c.s[n]={v:to,u:0});s.u+=((to-s.v)*w*w-2*z*w*s.u)*dt;s.v+=s.u*dt;return s.v};

/* rosto, orelhas, olhos e boca */
function face(c,p,dt){const e=c.e,t=c.t;c.bk-=dt;let lid=p.lid==null?1:p.lid;if(c.bk<0){lid=min(lid,0);if(c.bk<-.11)c.bk=Math.random()<.2?.18:1.8+Math.random()*3}
 c.er-=dt;let tw1=0,tw2=0;if(c.er<0){const s=sin(-c.er*26)*Math.exp(c.er*5)*13;c.er<-.8?(c.er=1.5+Math.random()*3,c.es=!c.es):c.es?tw1=-s:tw2=s}
 const L=spr(c,'lid',lid,38,1,dt),shut=L<.14;st(e.op,'scaleY('+r2(clamp(L,.1,1.06))+')');e.op.style.opacity=shut?0:1;e.cl.style.opacity=shut?1:0;
 const fx=spr(c,'fx',p.fx*(p.dir||1),13,.9,dt),fy=spr(c,'fy',p.fy||0,13,.9,dt);e.fc.forEach(o=>st(o,'translate('+r2(fx)+'px,'+r2(fy)+'px)'));st(e.fs,'translate('+r2(fx*.4)+'px,'+r2(fy*.6)+'px)');
 const px=spr(c,'px',p.px||0,16,.9,dt),py=spr(c,'py',p.py||0,16,.9,dt);e.pup.forEach((o,i)=>st(o,'translate('+r2(px)+'px,'+r2(py)+'px)'));if(e.pup.length>1)[...e.pup[0].children].forEach(o=>at(o,'rx',r2(4+1.700*(p.big||0))));
 const m=p.open||0;st(e.mth,'translate('+r2((p.jaw||0))+'px,'+r2(m*.8)+'px) scale('+r2(1-m*.12)+','+r2(1+m*.75)+')');
 e.ck.forEach((o,i)=>st(o,'scale('+r2(1+(p.puff||0)*(i?1-(p.jaw||0)*.3:1+(p.jaw||0)*.3))+')'));
 const k=p.lick||0;e.tng.style.opacity=k>.05?1:0;st(e.tng,'translate('+r2((p.lx||0))+'px,0) scale(1,'+r2(k)+')');
 const e1=spr(c,'e1',(p.e1||0)+tw1,22,.55,dt),e2=spr(c,'e2',(p.e2||0)+tw2,22,.55,dt);st(e.c1,'rotate('+r2(e1)+'deg)');st(e.c2,'rotate('+r2(e2)+'deg)')}

/* o corpo todo, de sentada de frente até de lado */
function side(c,p,dt){const e=c.e,k=c.k,t=c.t,s=p.s,D=p.dir||1,br=sin(t*2*PI/3.200);p.rc+=.5*br;p.rh+=.35*sin(t*2*PI/3.200-.5);p.ny-=.3*br;
 const H=[p.hx,p.hy],Q=[p.cx,p.cy],dx=Q[0]-H[0],dy=Q[1]-H[1],l=Math.hypot(dx,dy)||1,a=[dx/l,dy/l],n=[a[1],-a[0]],M=[(H[0]+Q[0])/2,(H[1]+Q[1])/2],rm=(p.rh+p.rc)/2,ad=(o,v,z)=>[o[0]+v[0]*z,o[1]+v[1]*z],mx=(A,B)=>[A[0]+(B[0]-A[0])*s,A[1]+(B[1]-A[1])*s],q=1-.72;
 const o8=[ad(ad(Q,n,p.rc*.86),a,p.rc*.5),ad(ad(Q,a,p.rc),n,-p.rc*.12),ad(ad(Q,n,-p.rc*.9),a,p.rc*.42),ad(M,n,-rm*.98),ad(ad(H,n,-p.rh*.88),a,-p.rh*.46),ad(ad(H,a,-p.rh),n,p.rh*.1),ad(ad(H,n,p.rh*.84),a,-p.rh*.52),ad(M,n,rm*.98+p.ar)].map((v,i)=>mx(v,[FP[i][0]*(1-.006*br),FP[i][1]*(1+.014*br)]));
 at(e.bd,'d',loop(o8));e.cp.style.opacity=r2(.9*s*s);st(e.cp,'translate('+r2((1-s)*Q[0])+'px,0) scale('+r2(.5+.5*s)+',1)');
 if(c.pal.rajada){let d='';[-.2,.2,.58,.96].forEach((u,i)=>{const r=p.rh+(p.rc-p.rh)*u+(p.ar||0)*(1-abs(u-.5)*2)-2.500,b=ad([H[0]+dx*u,H[1]+dy*u],n,r-[1.500,0,0,1.500][i]),m=ad(ad(b,n,-7),a,-2.500),z=ad(ad(b,n,-[11,15,14,11][i]),a,.5);d+='M'+b.map(r2)+'Q'+m.map(r2)+' '+z.map(r2)});at(e.bs,'d',d);e.bs.style.opacity=r2(max(0,1-s*2));e.bs2.style.opacity=r2(max(0,s*2-1))}
 at(e.hh,'d','M'+r2(H[0]+11)+' '+r2(H[1]-3)+'q8 7 2 '+r2(max(7,min(15,-H[1]-10))));e.hh.style.opacity=r2(.5*max(0,1-s*2));
 const lim=(nm,ax,ay,ln,bend)=>{const F=nm[0]==='F',o=e.L[nm],z=F?s:0,hide=F?0:s;let fx=p[nm+'x'],fy=p[nm+'y']-5.500+2.500*z;const pow=max(.04,1-hide*1.600);let ux=fx-ax,uy=fy-ay,d=Math.hypot(ux,uy)||.01,mxl=2*ln-.3;if(d>mxl){fx=ax+ux/d*mxl;fy=ay+uy/d*mxl;ux=fx-ax;uy=fy-ay;d=mxl}const A=Math.acos(clamp(d/(2*ln),-1,1)),g=Math.atan2(uy,ux)+bend*A,kx=ax+ln*Math.cos(g),ky=ay+ln*sin(g),f=r2;
  at(o.u,'d','M'+f(ax)+' '+f(ay)+'Q'+f(kx)+' '+f(ky)+' '+f(fx)+' '+f(fy));at(o.u,'stroke-width',f((F?16:17.500)*pow));const y=.5*(1-z);at(o.s,'d','M'+f(fx+(kx-fx)*y)+' '+f(fy+(ky-fy)*y)+'L'+f(fx)+' '+f(fy));at(o.s,'stroke-width',f((F?16.800:18.300)*pow*(1-z*.35)));at(o.w,'transform','translate('+f(fx+2.500*(1-z))+','+f(fy)+') scale('+f(pow)+')');at(o.w,'rx',f(10.500+1.500*z));at(o.w,'ry',f(6.500+z));o.g.style.opacity=hide>.6?0:1;return[fx+2.500*(1-z),fy]};
 const w1=lim('F1',Q[0]+3+s*2,Q[1]+8+s*12,11.500,1),w2=lim('F2',Q[0]-3-s*18,Q[1]+8+s*12,11.500,1);lim('B1',H[0]-1,H[1]+8,10.500,-1);lim('B2',H[0]+7,H[1]+8,10.500,-1);
 const S2=clamp(s*1.700-.7,0,1);at(e.w2,'cx',r2(w2[0]));at(e.w2,'cy',r2(w2[1]));at(e.w2,'rx',r2(12*S2));at(e.w2,'ry',r2(7.500*S2));at(e.wl,'d',[w1,w2].map(w=>'M'+r2(w[0]-3)+' '+r2(w[1]+2)+'v-4M'+r2(w[0]+3)+' '+r2(w[1]+2)+'v-4').join(''));e.wl.style.opacity=r2(.35*S2);
 /* cauda: sentada, fica do lado direito dela; ao virar, passa por trás do corpo */
 const w=p.tw||1,sp=p.ts||1.700,lag=clamp(-(c.vx||0)*.03,-5,5),T1=spr(c,'t1',w*3*sin(t*sp)+lag,9,1,dt),T2=spr(c,'t2',w*6*sin(t*sp-.8)+lag,7,.9,dt),T3=spr(c,'t3',w*9*sin(t*sp-1.600)+lag*1.500,6,.85,dt),u=spr(c,'tu',p.tu,8,1,dt),bx=H[0]-p.rh*.7,by=H[1]+1,T=[[bx,by],[bx-20-T1*.4,by+7-T1*.3-u*5],[bx-28+T2*.8,by-14*u-T2*.3],[bx-18+T3,by-40*u+4*(1-u)]],R=[[22,-12],[56+T1*.5,-8+T1*.2],[64+T2,-40+T2*.25],[48+T3*1.350,-58+abs(T3)*.28]].map(v=>[v[0]*D,v[1]]),pt=T.map((v,i)=>mx(v,R[i]).map(r2).join(' ')),d='M'+pt[0]+'C'+pt[1]+' '+pt[2]+' '+pt[3];
 at(e.t0,'d',d);at(e.t0,'stroke-width',r2(12+s));if(e.t1){at(e.t1,'d',d);at(e.t1,'stroke-width',r2(12+s))}
 const jy=p.jy||0,sq=p.sq||1;st(e.ct,'translate('+r2(p.x)+'px,'+r2((c.y||212)+jy)+'px)');st(e.sd,'scale('+r2(D*k*(2-sq)*1e3)/1e3+','+r2(k*sq*1e3)/1e3+') rotate('+r2(p.rot||0)+'deg)');
 const nx=spr(c,'nx',p.nx||0,24,1,dt),ny=spr(c,'ny',p.ny,24,.95,dt),hr=spr(c,'hr',p.hr*D,15,1,dt),hx=(Q[0]*k*(2-sq)+nx*c.hs)*D,hy=Q[1]*k*sq+ny*c.hs;c.hX=p.x+hx;c.hY=(c.y||212)+jy+hy;
 st(e.hd,'translate('+r2(hx)+'px,'+r2(hy)+'px) rotate('+r2(hr)+'deg) scale('+c.hs+')');
 const f=clamp(1+jy/70,.45,1);at(e.sh,'cx',r2(p.x-D*3*k*(1-s)));at(e.sh,'rx',r2(42*k*f));e.sh.style.opacity=.13*f*(1-s*.6)*(p.shd==null?1:p.shd);face(c,p,dt)}

/* gatinha de frente, deitada no vento */
const mix=(a,b,u)=>{let i=0;const B=b.match(/-?[\d.]+/g);return a.replace(/-?[\d.]+/g,m=>r2(+m+(+B[i++]-m)*u)+' ')};
const BS='M0 -76C24 -76 38 -40 38 -18C38 -4 28 1 0 1C-28 1 -38 -4 -38 -18C-38 -40 -24 -76 0 -76z',BL='M0 -50C34 -50 60 -34 60 -15C60 -2 46 2 0 2C-46 2 -60 -2 -60 -15C-60 -34 -34 -50 0 -50z',
 CS='M0 -58C11 -58 17 -44 17 -30C17 -16 11 -6 0 -6C-11 -6 -17 -16 -17 -30C-17 -44 -11 -58 0 -58z',CL='M0 -40C17 -40 25 -28 25 -16C25 -5 14 -1 0 -1C-14 -1 -25 -5 -25 -16C-25 -28 -17 -40 0 -40z',
 TS='M22 -12C56 -8 64 -40 48 -58',TL='M46 -10C74 -12 84 8 50 7';
function frontal(c,u,dt){const e=c.e,k=c.k,t=c.t,W=c.wind,br=sin(t*2*PI/3.400),gust=W*(.72+.2*sin(t*1.300)+.14*sin(t*2.900+1)),fl=(ph,f)=>gust+W*.3*sin(t*(f||11)+ph);
 st(e.ct,'translate('+r2(c.x)+'px,212px)');st(e.sd,'scale('+k*(1+.006*br)+','+k*(1+.017*br)+')');at(e.sh,'cx',c.x);at(e.sh,'rx',r2((40+24*u)*k));e.sh.style.opacity=.13*u;
 at(e.bd,'d',mix(BS,BL,u));at(e.cp,'d',mix(CS,CL,u));e.cp.style.opacity=.9;
 const w=sin(t*1.700),w2=sin(t*1.700-1);at(e.t0,'d',mix(TS,TL,u).replace(/ (-?[\d.]+) *$/,(m,y)=>' '+r2(+y+w2*2.500)));const td=e.t0.getAttribute('d');at(e.t0,'stroke-width',13);if(e.t1){at(e.t1,'d',td);at(e.t1,'stroke-width',13)}
 if(c.pal.rajada)at(e.bs,'d',mix('M-35 -30q8 1 13 6M-37 -19q8 0 13 5M35 -30q-8 1 -13 6M37 -19q-8 0 -13 5','M-51 -29q9 1 14 7M-57 -16q9 0 14 6M51 -29q-9 1 -14 7M57 -16q-9 0 -14 6',u));
 /* pelinhos do peito ondulando */
 let d='';[[-13,-26],[-3,-22],[7,-27],[-8,-14],[4,-13],[14,-17],[-40,-20],[-44,-11],[36,-22],[41,-12]].forEach(([x,y],i)=>{const g=fl(i*1.300,9),s=x>30||x<-30?1:.8;d+='M'+x+' '+y+'q'+r2(2+g*3.500)+' '+r2(5*s-g*1.500)+' '+r2(1+g*8)+' '+r2(7*s-g*3.500)});at(e.fl,'d',d);e.fl.style.opacity=.75*u*W;
 const kn=max(0,sin(t*1.100))*u;at(e.w1,'cx',r2(-14-5*u));at(e.w2,'cx',r2(14+5*u));at(e.w1,'cy',r2(-3+3*u-kn*1.200));at(e.w2,'cy',r2(-3+3*u));[e.w1,e.w2].forEach(o=>{at(o,'rx',r2(12+2.500*u));at(o,'ry',r2(7.500+.8*u))});const X=5*u,Y=3*u;at(e.wl,'d',[-17-X,-11-X,11+X,17+X].map(x=>'M'+r2(x)+' '+r2(-1+Y+1)+'v-4').join(''));
 const hy=(-60*k-14)*(1-u)+(-34*k-21)*u,sw=sin(t*.9);st(e.hd,'translate('+r2(1.500*W*sw)+'px,'+r2(hy-1.300*br+.8*sin(t*.7))+'px) rotate('+r2(W*(2+1.600*sw))+'deg) scale('+c.hs+')');
 /* tufos do alto da cabeça e das bochechas: finos, presos na raiz, dobrando com o vento */
 const root=[[-13,-30,5,13],[-5,-32,5.500,17],[3,-32.500,5.500,18],[10,-31,5,14],[39,-10,6,11],[41,1,6.500,13],[39,12,6,12],[34,21,5.500,10],[-38,14,5,7]];
 e.tf.forEach((o,i)=>{const[x,y,b,L]=root[i],g=fl(i*.9,12.500+i%3),top=i<4,l=L*(.35+.65*W),ax=top?g*.95:1,ay=top?-1+g*.45:(i===8?.6:-.1)+.35*sin(t*(11+i%2)+i)*W,m=Math.hypot(ax,ay),qx=(i===8?-.6+g*.5:ax/m)*l,qy=ay/m*l,mx=top?qx*.25:qx*.55,my=top?qy*.75:qy*.2;
  const p=top?[b/2,0]:[0,b/2];at(o,'d','M'+r2(x-p[0])+' '+r2(y+2-p[1])+'Q'+r2(x-p[0]+mx)+' '+r2(y-p[1]+my)+' '+r2(x+qx)+' '+r2(y+qy)+'Q'+r2(x+p[0]+mx)+' '+r2(y+p[1]+my)+' '+r2(x+p[0])+' '+r2(y+2+p[1])+'z')});
 /* bigodes: os do lado do vento encostam no rosto, os outros esticam */
 const q=i=>W*2.600*sin(t*17+i*1.700),a=gust;at(e.wh,'d','M-36 11q'+r2(-7+a*2)+' '+r2(-2+q(0)*.5)+' '+r2(-14+a*7)+' '+r2(-3-a*4+q(0))+'M-36 17q'+r2(-6+a*2)+' '+r2(1+q(1)*.5)+' '+r2(-13+a*7)+' '+r2(1-a*3+q(1))+'M36 11q8 '+r2(-1-a+q(2)*.5)+' '+r2(14+a*4)+' '+r2(-3-a*3+q(2))+'M36 17q8 '+r2(1-a+q(3)*.5)+' '+r2(13+a*4)+' '+r2(1-a*3+q(3)));
 e.tp.style.display='none';
 face(c,{fx:0,fy:1*u,lid:u>.55?0:1-u*.6,e1:W*(6+3*sin(t*13)),e2:W*(9+4*sin(t*12+1)),open:.15*W,px:-3*(1-u)},dt)}

/* ---------- roteiros ---------- */
const xEat=c=>c.bx-(15*c.k+23*c.hs)-1;
const pata=(p,v)=>{if(v<-.42||v>.5)return;const up=v<-.1?ease((v+.42)/.32):v<.04?1-ease((v+.1)/.14):0,fw=v<-.1?0:v<.04?ease((v+.1)/.14):1-ease((v-.04)/.46);p.F1x+=3*up+15*fw;p.F1y+=-17*up-5*fw;p.cx+=2.500*fw;p.nx+=1.500*fw;p.hr+=2.500*fw-2*up;p.cy-=1.500*up};
const D={
 walk(c,dt){const t=c.t,S=SIT(c),d=c.to-c.x0,T=max(.9,abs(d)/((c.vel||42)*c.k+10)),a=.6,z=a+T,x=c.x0+d*K(t,a-.15,0,z,1),p=seq(t,0,S,a,STAND,z-.1,STAND,z+.6,S);gait(p,abs(x-c.x0),K(t,a-.15,0,a+.2,1,z-.35,1,z,0),c.k);p.x=x;p.dir=d<0?-1:1;p.px=p.dir*2*K(t,0,0,.3,1,z,1,z+.4,0);c.end=z+.65;return p},
 /* visita quietinha: respira, pisca e olha a amiga */
 sit(c,dt){const p=SIT(c),t=c.t,q=sin(t*.45)>.1?1:0;p.x=c.x0;p.dir=1;p.px=2.600*q*(c.olha||1);p.fx=2.500*q*(c.olha||1);c.end=1e9;return p},
 eat(c,dt){const t=c.t,S=SIT(c),X=xEat(c),d=X-c.x0,T=clamp(abs(d)/(42*c.k+10),.6,2.4),a=.6,z=a+T,g=z+.6,E=5.400,h=g+E,x=c.x0+d*K(t,a-.15,0,z,1);c.end=h+1.950;
  const p=seq(t,0,S,a,STAND,z-.05,STAND,g,EAT,h,EAT,h+.65,STAND,h+1.300,STAND,h+1.900,S);gait(p,x-c.x0,K(t,a-.1,0,a+.2,1,z-.3,1,z,0),c.k);p.x=x;p.dir=1;p.shd=K(t,0,0,.4,1,h+1.300,1,h+1.800,0);p.px=2.500*K(t,0,0,.25,1,z,1,g,.3);p.py=2*K(t,z-.3,0,z,1);
  if(t>g-.1&&!c.cue){c.cue=1;c.on&&c.on()}
  /* mordida: mergulha, morde, sobe um pouco e mastiga de olhos fechados */
  const m=clamp((t-g)/E,0,1),in_=K(t,g-.15,0,g+.1,1,h-.1,1,h+.1,0),cy=(t-g)/1.350,f=cy-Math.floor(cy),dip=(f<.3?sin(PI*f/.3):0)*in_,ch=sin((t-g)*2*PI/.4),chew=in_*(1-dip);
  p.ny+=4.500*dip+in_*(m*4+.9*ch*(1-dip));p.cy+=2.200*dip;p.hr+=3*dip+in_*.8*sin((t-g)*2*PI/.8);p.open=in_*(dip*.9+(1-dip)*max(0,ch)*.8);p.jaw=chew*1.300*sin((t-g)*2*PI/.8);p.puff=chew*(.22+.13*ch);p.e1=in_*2.500*ch;p.e2=-in_*2.500*ch;p.lid=K(t,z,1,g-.1,0,h,0,h+.35,1);p.tw=1.300;p.ts=2.300;p.tu=p.tu+(.25*in_);
  const lk=t-h-.55;if(lk>0&&lk<.85){const u=lk/.85;p.lick=sin(PI*u)*1.500;p.lx=6*sin(2*PI*u);p.lid=.0;p.fy-=2}
  c.after=()=>{const e=c.e,on=K(t,.05,0,.5,1,h+1.200,1,h+1.700,0);at(e.bwl,'transform','translate('+c.bx+',218)');st(e.bin,'translate(0,'+r2(12*(1-on))+'px) scale('+r2(.86+.14*on)+')');e.bwl.style.opacity=on;
   /* os grãos somem de cima para baixo, encolhendo, até sobrar um pouquinho no fundo */
   const eaten=K(t,g+.1,0,h-.2,1)*(e.kb.length-4);e.kb.forEach((o,i)=>{const r=e.kb.length-1-i,s=clamp(r-eaten+1,0,1);o._r=o._r||+o.getAttribute('r');at(o,'r',r2(o._r*s))});
   if(e.pf){const q=1-.85*K(t,g,0,h-.2,1);at(e.pf,'transform','translate('+r2(-6+4*dip)+',-13) scale('+r2(q)+')')}
   e.cr.forEach((o,i)=>{const T0=1.150,r=(t-g-i*T0/e.cr.length*1.050),n=Math.floor(r/T0),u=r/T0-n,L=u*T0;if(r<0||t>h+.2){o.style.opacity=0;return}const sd=sin(i*12.900+n*4.100),vx=sd*26,X0=c.hX+4,Y0=c.hY+24,fl=222+((i*3)%5),y=min(Y0-24*L*1.300+150*L*L,fl);at(o,'cx',r2(X0+vx*L*1.300+(sd>0?8:-8)));at(o,'cy',r2(y));o.style.opacity=r2(min(1,u*8)*clamp((1-u)*4,0,1))})};return p},
 drink(c,dt){const t=c.t,S=SIT(c),X=xEat(c),d=X-c.x0,T=clamp(abs(d)/(42*c.k+10),.6,2.4),a=.6,z=a+T,g=z+.6,E=4.200,h=g+E,x=c.x0+d*K(t,a-.15,0,z,1),LOW=P(Object.assign({},EAT,{ny:-20}));c.end=h+1.950;
  const p=seq(t,0,S,a,STAND,z-.05,STAND,g,LOW,h,LOW,h+.65,STAND,h+1.300,STAND,h+1.900,S);gait(p,x-c.x0,K(t,a-.1,0,a+.2,1,z-.3,1,z,0),c.k);p.x=x;p.dir=1;p.shd=K(t,0,0,.4,1,h+1.300,1,h+1.800,0);p.px=2.500*K(t,0,0,.25,1,z,1,g,.3);p.py=2*K(t,z-.3,0,z,1);
  if(t>g-.1&&!c.cue){c.cue=1;c.on&&c.on()}
  const per=.36,in_=K(t,g-.1,0,g+.15,1,h-.15,1,h,0),f=((t-g)/per)%1,lap=t>g&&t<h?Math.pow(max(0,sin(PI*f)),1.300)*in_:0;p.ny+=1.100*lap;p.hr+=1*sin((t-g)*2)*in_;p.open=.55*in_;p.cy+=.4*lap;p.lid=K(t,z,1,g-.05,0,h,0,h+.35,1);p.tw=1.100;p.ts=1.800;p.e2=in_*2*sin(t*5);
  const lk=t-h-.55;if(lk>0&&lk<.85){const u=lk/.85;p.lick=sin(PI*u)*1.500;p.lx=6*sin(2*PI*u);p.lid=0;p.fy-=2}
  c.after=()=>{const e=c.e,on=K(t,.05,0,.5,1,h+1.200,1,h+1.700,0);at(e.bwl,'transform','translate('+c.bx+',218)');st(e.bin,'translate(0,'+r2(12*(1-on))+'px) scale('+r2(.86+.14*on)+')');e.bwl.style.opacity=on;
   /* linguinha: desce, toca a água curvada para trás e recolhe */
   const A=c.s.hr.v*PI/180,lx=c.s.fx.v,ly=20.500+c.s.fy.v,mx=c.hX+(lx*Math.cos(A)-ly*sin(A))*c.hs,my=c.hY+(lx*sin(A)+ly*Math.cos(A))*c.hs,wy=209.500,L=lap*(wy+1.500-my),b=3.600;e.tg.style.opacity=lap>.06?1:0;at(e.tg,'d','M'+r2(mx-b)+' '+r2(my)+'C'+r2(mx-b-.6)+' '+r2(my+L*.7)+' '+r2(mx-b+.2-lap*1.500)+' '+r2(my+L)+' '+r2(mx-lap*1.200)+' '+r2(my+L+1)+'C'+r2(mx+b)+' '+r2(my+L)+' '+r2(mx+b+.4)+' '+r2(my+L*.6)+' '+r2(mx+b)+' '+r2(my)+'z');
   e.rp.forEach((o,i)=>{const T0=per*3,r=t-g-per*.5-i*per,u=(r/T0)%1;if(r<0||t>h+.7||(t>h&&r-u*T0>h-g-per)){o.style.opacity=0;return}at(o,'cx',r2(clamp(mx-c.bx,-10,10)*(1-u)));at(o,'rx',r2(3+22*u));at(o,'ry',r2(.8+3.700*u));o.style.opacity=r2(.95*(1-u)*min(1,u*8))});
   e.cr.forEach((o,i)=>{const T0=per*2.500,r=t-g-per*.75-i*per/2,n=Math.floor(r/T0),L=r-n*T0;if(r<0||t>h||L>.42){o.style.opacity=0;return}const s=sin(i*9.700+n*5.300);at(o,'cx',r2(mx+s*34*L+s*3));at(o,'cy',r2(wy-1-42*L+150*L*L));at(o,'r',r2(1.100+.6*abs(s)));o.style.opacity=r2(1-L/.42)})};return p},
 play(c,dt){const t=c.t,S=SIT(c),k=c.k,a=.6,b=1.250,w=2.500,j=w+.12,l=j+.5,y0=c.ball,X0=c.x0,Xc=min(X0-4,y0-(36*k+92)),Xl=y0-(30*k+14);
  /* sentada > agacha > rebola > pula esticada > cai em cima > patadas > senta */
  const h1=l+.75,h2=h1+.85,h3=h2+.9,z=h3+.75;c.end=z+.65;
  const p=seq(t,0,S,a,STAND,b,CROUCH,w,CROUCH,j,P(Object.assign({},CROUCH,{hy:-22,hx:-21,cy:-19})),j+.17,LEAP,j+.36,LEAP,l+.03,LAND,l+.5,BAT,z,BAT,z+.6,S);
  p.dir=1;p.x=K(t,.1,X0,b,Xc);const u=clamp((t-j-.03)/(l-j-.03),0,1);if(t>j){p.x=Xc+(Xl-Xc)*u;p.jy=-(26+22*k)*4*u*(1-u);p.rot=K(u,0,-10,.45,-2,1,9)*(u<1?1:0)+(u>=1?9*Math.exp(-(t-l)*9):0)}
  gait(p,p.x-X0,K(t,.2,0,.4,.8,b-.2,.8,b,0),k);
  if(t>l)p.sq=1-.13*Math.exp(-(t-l)*7)*Math.cos((t-l)*17);if(t>w-.1&&t<j)p.sq=1-.05*sin(PI*(t-w+.1)/.22);
  const wg=K(t,b,0,b+.25,1,w-.12,1,w,0),q=sin((t-b)*2*PI*3.100);p.hx+=wg*2.600*q;p.hy+=wg*(-2+1.300*abs(q));p.B1x+=wg*1.500*q;p.B1y-=wg*2.500*max(0,q);p.B2y-=wg*2.500*max(0,-q);p.tw=t<w&&t>b?2.200:1.500;p.ts=t<w&&t>b?7:3.200;p.big=K(t,a,0,b,1,l,1,h1,.3,z,0);p.e1=-5*p.big;p.e2=5*p.big;
  /* patada: recolhe, bate rápido, volta devagar */
  const hit=T=>pata(p,t-T);hit(h1);hit(h2);hit(h3);
  if(t>l-.08&&!c.cue2){c.cue2=1}if(t>b&&!c.cue){c.cue=1;c.on&&c.on()}
  p.shd=K(t,0,0,.4,1,z,1,z+.45,0);
  c.after=()=>{const e=c.e,r=13,R=y0+K(t,l-.02,0,l+.62,24,h1-.02,16,h1+.55,46,h2-.05,17,h2+.5,40,h3-.05,17,h3+.6,Math.min(44,344-y0),z+.4,c.rest-y0),
    bp=(T,H)=>{const v=t-T;return v>0&&v<.4?-H*sin(PI*v/.4):0},Y=Math.min(0,bp(l,10)+bp(h1,8)+bp(h2,14)+bp(h3,7));p.look=R;
    const on=c.own?1:K(t,0,0,.4,1,z+.1,1,z+.5,0),X=c.own?c.bx0+(R-c.bx0)*K(t,0,0,.8,1):R;at(e.yb,'transform','translate('+r2(X)+','+r2(217-r+6+Y)+') rotate('+r2((X-y0)/r*57.300)+')');at(e.ys,'cx',r2(X));at(e.ys,'cy',223);at(e.ys,'rx',r2(12+Y*.25));e.yb.style.opacity=on;e.ys.style.opacity=.16*on;
    const tr=X-y0+4,f=sin(t*2.300)*1.200;at(e.yt,'d','M'+r2(X-4)+' '+r2(222+Y)+'C'+r2(X-16)+' '+r2(225+f)+' '+r2(X-20-tr*.3)+' '+r2(218-f)+' '+r2(X-28-tr*.5)+' '+r2(223)+'S'+r2(X-40-tr*.8)+' '+r2(228+f)+' '+r2(X-46-tr*.9)+' 222');e.yt.style.opacity=on*K(t,j,0,l+.3,1,z,1,z+.4,0)*.9};
  p.px=3*K(t,0,0,.3,1,z,1,z+.4,0);p.py=1.500*K(t,.2,0,.6,1,z,1,z+.4,0);return p},
 /* caixinha: anda até lá, pula para dentro, senta de frente, cava a areia e sai */
 caixa(c,dt){const t=c.t,S=SIT(c),k=c.k,X=316,A=X-(30*k+34),d=A-c.x0,T=clamp(abs(d)/(42*k+10),.6,2.4),a=.6,z=a+T,j=z+.25,i=j+.5,s=i+.55,f=s+2,g=f+1.900,o=g+.55,q=o+.5,B=c.casa||214,W=max(.7,abs(B-A)/(42*k+10)),v=q+W;c.end=v+.65;
  const IN=P({cy:-28,hy:-27}),p=seq(t,0,S,a,STAND,z,STAND,j,CROUCH,j+.2,LEAP,i,IN,s,S,g,S,o-.05,CROUCH,o+.15,LEAP,q,LAND,q+.3,STAND,v-.05,STAND,v+.6,S);
  p.dir=t<(s+g)/2?1:-1;const u=clamp((t-j-.05)/(i-j-.05),0,1),w=clamp((t-o)/(q-o),0,1);p.x=t<j?c.x0+d*K(t,a-.15,0,z,1):t<o?A+(X-A)*u:t<q?X+(A-X)*w:A+(B-A)*K(t,q,0,v,1);
  const dentro=t<o?u:1-w;c.y=212-9*dentro;p.jy=-(24+6*k)*4*(u*(1-u)+w*(1-w));gait(p,t<j?abs(p.x-c.x0):abs(p.x-A),t<j?K(t,a-.15,0,a+.2,1,z-.3,1,z,0):K(t,q,0,q+.3,1,v-.35,1,v,0),k);
  const fz=K(t,s,0,s+.4,1,f-.4,1,f,0),cv=K(t,f,0,f+.2,1,g-.25,1,g,0),h=sin((t-f)*2*PI*2.200);p.sq=1-.06*fz-(c.oque==='c'?.012:.004)*fz*sin(t*(c.oque==='c'?30:20));p.lid=K(t,s,1,s+.3,0,f-.3,0,f,1);p.puff=.25*fz;p.hr+=cv*2*h;p.F1x+=cv*5*h;p.F1y-=cv*7*max(0,h);p.F2x+=cv*5*h;p.F2y-=cv*7*max(0,-h);p.fy+=4*cv;p.py=3*cv;p.shd=1-dentro;
  if(!c.cue&&t>f){c.cue=1;c.on&&c.on()}
  c.after=()=>{c.e.pr=c.e.pr||c.n.querySelector('.pr>g');c.e.bal=c.e.bal||c.n.querySelector('.bal');const bo=K(t,s-.1,0,s+.25,1,f-.2,1,f+.1,0);c.e.bal.style.opacity=bo;at(c.e.bal,'transform','translate('+r2(X-64)+','+r2(c.hY-34-2*sin(t*2.500))+') scale('+r2(.6+.4*bo)+')');c.e.pr.style.opacity=dentro>.45?1:0;c.e.cr.forEach((b,m)=>{const Z=.55,r=t-f-.1-m*Z/8,n=Math.floor(r/Z),y=r-n*Z;if(r<0||t>g){b.style.opacity=0;return}const e=sin(m*12.900+n*4.100);at(b,'cx',r2(X+e*22+e*50*y));at(b,'cy',r2(186-70*y+190*y*y));b.style.opacity=r2(clamp((Z-y)*6,0,1))})};return p},
 /* ---- a duas: 'amiga' à esquerda olhando para a direita, 'main' à direita olhando para a esquerda ---- */
 bola(c,dt){const t=c.t,m=c.slot==='main',D=m?-1:1,X0=c.x0,X=m?c.pb:c.pa,a=.6,b=1.250,N=6,Q=1.050,h0=b+.5,z=h0+N*Q+.2,me=m?1:0,S=SIT(c),p=seq(t,0,S,a,STAND,b,BAT,z,BAT,z+.65,S);c.end=z+.7;p.dir=D;p.x=X0+(X-X0)*K(t,a-.2,0,b,1);gait(p,abs(p.x-X0),K(t,a-.2,0,a+.1,.8,b-.15,.8,b,0),c.k);
  const i=Math.floor((t-h0)/Q),Lx=c.pa+(20*c.ka+26),Rx=c.pb-(20*c.kb+26),pos=t<h0?[(Lx+Rx)/2,Lx]:0;let B;if(t<h0)B=K(t,.3,(Lx+Rx)/2,h0,Lx);else if(i<N){const u=(t-h0-i*Q)/Q,q=1-Math.pow(1-clamp(u/.92,0,1),1.800);B=i%2?Rx+(Lx-Rx)*q:Lx+(Rx-Lx)*q}else B=N%2?Rx:Lx;if(t>z-.1)B+=(c.rest-B)*K(t,z-.1,0,z+.6,1);
  for(let n=0;n<N;n++)if(n%2===me)pata(p,t-(h0+n*Q));p.px=clamp((B-p.x-D*24)/14,-3,3);p.py=2.500;p.fy=3;p.big=K(t,.3,0,1,.8,z,.8,z+.4,0);p.tw=1.400;p.ts=2.600;p.e1=-3;p.e2=3;
  /* pulinho de alegria quando manda bem */
  const v=t-(h0+(4+me)*Q)-.3;if(v>0&&v<.45){p.jy=-13*4*(v/.45)*(1-v/.45);p.F1y-=3;p.B1y-=2}
  if(!c.cue&&t>h0-.1){c.cue=1;c.on&&c.on()}
  if(m)c.after=()=>{const e=c.e,r=13,vv=t<h0||i>=N?0:(t-h0-i*Q)/Q,Y=-(i%3===1?16:7)*4*vv*(1-vv)*(vv<1?1:0),on=c.own?1:K(t,0,0,.4,1,z+.1,1,z+.6,0),X=c.own&&t<h0?c.bx0+(B-c.bx0)*K(t,0,0,1,1):B;at(e.yb,'transform','translate('+r2(X)+','+r2(210+Y)+') rotate('+r2(X/r*57.300)+')');at(e.ys,'cx',r2(X));at(e.ys,'cy',223);at(e.ys,'rx',r2(12+Y*.25));e.yb.style.opacity=on;e.ys.style.opacity=.16*on;e.yt.style.opacity=0};return p},
 /* chamego: chegam perto, encostam a cabeça e fecham os olhos */
 chamego(c,dt){const t=c.t,m=c.slot==='main',D=m?-1:1,X0=c.x0,g=(13*c.k+16*c.hs)+27*c.hs,X=180-D*g,a=.6,T=max(.7,abs(X-X0)/(42*c.k+10)),TT=c.tt,b=a+TT,h=b+3.600,S=SIT(c),p=seq(t,0,S,a,STAND,h,STAND,h+.6,S);c.end=h+.65;p.dir=D;p.x=X0+(X-X0)*K(t,a-.15,0,b,1);gait(p,abs(p.x-X0),K(t,a-.15,0,a+.2,1,b-.3,1,b,0),c.k);
  const on=K(t,b-.1,0,b+.5,1,h-.4,1,h,0),w=sin((t-b)*2.600+(m?0:0));p.nx+=on*(4+1.500*w);p.ny+=on*(2+2*sin((t-b)*2.600+1));p.hr+=on*(9+3*w);p.lid=K(t,b-.2,1,b+.2,0,h-.3,0,h,1);p.puff=.15*on;p.tw=1.200;p.tu=p.tu+.2*on;if(!c.cue&&t>b){c.cue=1;c.on&&c.on()}
  if(m)c.after=()=>c.e.hts.forEach((o,i)=>{const Z=1.900,r=t-b-.2-i*Z/4,u=(r/Z)%1;if(r<0||t>h+.3){o.style.opacity=0;return}o.style.opacity=r2(sin(PI*u));at(o,'transform','translate('+r2(180+[-9,8,-3,14][i]+4*sin(u*5+i))+','+r2(112-34*u)+') scale('+r2(.7+.5*u)+')')});return p},
 /* pega-pega: uma agacha, rebola e pula para perto; a outra dá um pulinho de susto; depois trocam */
 pega(c,dt){const t=c.t,m=c.slot==='main',D=m?-1:1,X0=c.x0,a=.6,S=SIT(c),v=t-(m?3.200:0),z=6.600;c.end=z+.7;const act=t>=a&&(m?t>=3.200:t<3.200),r=m?t:t-3.200,p=seq(t,0,S,a,STAND,z,STAND,z+.65,S);p.dir=D;p.x=X0;
  const go=T=>{const y=t-T;if(y<0||y>2.900)return;const q=seq(y,0,STAND,.5,CROUCH,1.300,CROUCH,1.450,LEAP,1.700,LEAP,1.850,LAND,2.200,STAND,2.900,STAND);Object.assign(p,q);p.dir=D;const u=clamp((y-1.380)/.450,0,1);p.x=X0+D*26*(u-K(y,2.050,0,2.900,1));p.jy=-20*4*u*(1-u);const wg=K(y,.5,0,.7,1,1.200,1,1.350,0),s=sin(y*2*PI*3);p.hx+=wg*2.400*s;p.hy-=wg*1.500;p.tw=1+wg;p.ts=1.700+wg*4;p.big=K(y,.2,0,.5,1,1.850,1,2.200,0);if(y>2.050)gait(p,26*K(y,2.050,0,2.900,1)*-1,K(y,2.050,0,2.200,1,2.700,1,2.900,0),c.k)};
  const susto=T=>{const y=t-T-1.750;if(y<0||y>1)return;const u=clamp(y/.42,0,1);p.jy=-24*4*u*(1-u);p.x=X0-D*10*(ease(u)-K(y,.5,0,1,1));p.F1y-=6*sin(PI*u);p.F2y-=6*sin(PI*u);p.B1y-=4*sin(PI*u);p.B2y-=4*sin(PI*u);p.big=1-y;p.e1=-6*(1-y);p.e2=6*(1-y)};
  if(m){susto(.7);go(3.600)}else{go(.7);susto(3.600)}p.px=D*2.600*K(t,0,0,.4,1,z,1,z+.4,0);if(!c.cue&&t>1){c.cue=1;c.on&&c.on()}return p},
 /* a pazinha tira os torrões um a um */
 limpa(c){const t=c.t,e=c.e,N=c.n0.length,Q=.75;c.end=N*Q+1.300;const i=min(N-1,Math.floor(t/Q)),u=t/Q-Math.floor(t/Q),v=TORR[i],fim=t>=N*Q,k=fim?0:1,y=K(u,0,-46,.32,2,.5,2,1,-50),x=v[0]+K(u,0,10,.32,8,.5,-1,1,12);e.pa.style.opacity=fim?r2(max(0,1-(t-N*Q)*5)):min(1,t*6);at(e.pa,'transform','translate('+r2(fim?22:x)+','+r2(v[1]-22+(fim?-55:y))+') rotate('+r2(fim?8:K(u,0,14,.35,-10,.55,8,1,14))+')');e.ptr.forEach((o,j)=>{o.style.opacity=!fim&&j===i&&u>.45?r2(clamp((1-u)*5,0,1)):0});
  e.trr.forEach((o,j)=>{o.style.opacity=fim||j<i||(j===i&&u>.45)?0:1});e.bri.forEach((o,j)=>{const w=clamp((t-N*Q-j*.1)/.7,0,1);o.style.opacity=r2(sin(PI*w));st(o,'scale('+r2(.4+.8*sin(PI*w))+') rotate('+r2(40*w)+'deg)')});return null},
 fan(c,dt){const t=c.t,z=c.dur||9;c.end=z+.75;c.wind=spr(c,'wind',K(t,.35,.15,1.300,1,z-.2,1,z+.6,.1),6,1,dt);frontal(c,K(t,.05,0,1.050,1,z-.05,1,z+.7,0),dt);return null}
};
function step(c,dt){const n=dt>.02?Math.ceil(dt/.0167):1;for(let i=0;i<n;i++){c.t+=dt/n;const ox=c.X,p=D[c.kind](c,dt/n);if(p){side(c,p,dt/n);c.vx=((p.x-(ox==null?p.x:ox))/(dt/n)||0)*(p.dir||1);c.X=p.x}if(c.after)c.after()}
 if(!c.hid&&(c.t>.05||c.t>=0&&c.slot!=='main')){c.hid=1;cls(c)}}
const all=()=>kinds.map(k=>L[k]).filter(Boolean);let raf=0,last=0,man=0;
function frame(now){raf=0;if(!all().length||document.hidden)return;const dt=min(.05,(now-(last||now))/1e3);last=now;tick(dt);if(!raf&&all().some(c=>c.g.isConnected))raf=requestAnimationFrame(frame)}
function tick(dt){all().forEach(c=>{if(L[c.slot]!==c||!c.g.isConnected||c.fix)return;step(c,dt);if(L[c.slot]===c&&c.t>=c.end)fim(c.slot,true)})}
const wake=()=>{if(!raf&&!man&&all().length){last=0;raf=requestAnimationFrame(frame)}};
const cls=c=>{if(c.slot==='main'){c.g.classList.add('cena0');c.g.classList.toggle('cplay',c.kind==='play'||c.kind==='bola');if(c.hid)c.g.classList.add('cena')}if(c.slot==='caixa')c.g.classList.add('climpa')};
function mount(c,g){c.g=g;const w=g.querySelector('.wk');w.parentNode.insertBefore(c.n,c.slot==='amiga'?w:c.slot==='main'?w.nextSibling:g.querySelector('.ord')||w);cls(c)}
function fim(k,ok){const c=L[k];if(!c)return;delete L[k];c.n.remove();if(k==='main')c.g.classList.remove('cena','cena0','cplay');if(k==='caixa')c.g.classList.remove('climpa');c.done&&c.done(c.X==null?c.x:c.X,!!ok)}
/* o: g (svg da cena), kind, slot, head, pal, k, hs, x0, to, on (hora do som), done(x, terminou) */
function run(o){const k=o.slot||'main';fim(k,false);const c=L[k]=Object.assign({t:0,s:{},bk:1+Math.random()*2,er:.8+Math.random()*2,bx:284,ball:286,rest:338,x:o.x0,wind:0,slot:k},o);build(c);mount(c,o.g);if(o.still){const a={eat:4.600,drink:4.600,play:4,fan:4,caixa:4.500}[o.kind]||.1;while(c.t<a)step(c,.0167);c.hid=1;cls(c);c.fix=1;return}step(c,.0001);wake()}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()});
return{run,caixa,torr:TORR.length,stop:k=>k?fim(k,false):kinds.forEach(x=>fim(x,false)),wake,step:tick,man:v=>{man=v===0?0:1;cancelAnimationFrame(raf);raf=0;wake()},attach:g=>{all().forEach(c=>{if(c.g!==g)mount(c,g)});wake()},tem:k=>L[k]?L[k].kind:'',get on(){return L.main?L.main.kind:''}}})();
