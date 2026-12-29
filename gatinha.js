/* LiDesigner — cenas das gatinhas: comer, beber, brincar, ventilador e andar.
   O corpo é articulado (quadril, peito, patas, cauda) e desenhado quadro a quadro; o rosto é o mesmo do foco.js.
   Cores em variáveis CSS no grupo .cn, uma por parte do corpo: --corpo --sombra --pontas --patas --peito --listras. */
const Cena=(()=>{
const PI=Math.PI,sin=Math.sin,abs=Math.abs,max=Math.max,min=Math.min,r2=n=>Math.round(n*100)/100;
const ease=u=>u<=0?0:u>=1?1:u*u*u*(u*(u*6-15)+10),clamp=(x,a,b)=>max(a,min(b,x));
/* valor ao longo do tempo: K(t, t0,v0, t1,v1, ...) com aceleração e freada suaves */
const K=(t,...a)=>{if(t<=a[0])return a[1];for(let i=2;i<a.length;i+=2)if(t<a[i])return a[i-1]+(a[i+1]-a[i-1])*ease((t-a[i-2])/(a[i]-a[i-2]));return a[a.length-1]};
/* curva fechada e lisa que passa por todos os pontos */
const loop=p=>{const n=p.length;let d='M'+r2(p[0][0])+' '+r2(p[0][1]);for(let i=0;i<n;i++){const a=p[(i+n-1)%n],b=p[i],c=p[(i+1)%n],e=p[(i+2)%n];d+='C'+[b[0]+(c[0]-a[0])/6,b[1]+(c[1]-a[1])/6,c[0]-(e[0]-b[0])/6,c[1]-(e[1]-b[1])/6,c[0],c[1]].map(r2).join(' ')}return d+'z'};
const STAND={hx:-30,hy:-33,cx:15,cy:-35,rh:20,rc:18,nx:21,ny:-27,hr:0,fx:7,fy:0,ar:2,F1x:20,F1y:0,F2x:9,F2y:0,B1x:-34,B1y:0,B2x:-23,B2y:0,tu:1};
const P=o=>Object.assign({},STAND,o);
const EAT=P({hy:-32,cx:18,cy:-25,rc:17,nx:29,ny:-17,hr:7,fx:6,fy:7,F1x:26,F2x:12,ar:3}),
 CROUCH=P({hx:-27,hy:-31,cx:16,cy:-19,rc:17,nx:25,ny:-14,hr:-3,fx:8,fy:1,F1x:32,F2x:22,B1x:-30,B2x:-18,ar:4,tu:.55}),
 LEAP=P({hx:-31,hy:-30,cx:19,cy:-42,nx:24,ny:-20,hr:-9,fx:8,fy:1,F1x:47,F1y:-33,F2x:39,F2y:-40,B1x:-54,B1y:-9,B2x:-46,B2y:-7,ar:-1,rh:18,tu:.35}),
 LAND=P({hx:-25,hy:-38,cx:17,cy:-22,nx:25,ny:-13,hr:9,fx:7,fy:4,F1x:40,F1y:-3,F2x:27,B1x:-27,B1y:-3,B2x:-17,ar:5,tu:1.3}),
 BAT=P({hx:-25,hy:-26,cx:14,cy:-34,nx:21,ny:-25,hr:4,fx:7,fy:3,F1x:22,F2x:14,B1x:-24,B2x:-13,ar:4,rh:22,tu:.8});
/* sentada: a cabeça fica exatamente onde está a da gatinha parada, para a troca não dar pulo */
const SIT=c=>P({hx:-12,hy:-23,cx:2,cy:-42,rh:24,rc:20,nx:-2*c.k/c.hs,ny:(-18*c.k-14)/c.hs,fx:0,F1x:7,F2x:-3,B1x:0,B2x:-9,ar:4,tu:.2});
const seq=(t,...a)=>{if(t<=a[0])return Object.assign({},a[1]);for(let i=2;i<a.length;i+=2)if(t<a[i]){const u=ease((t-a[i-2])/(a[i]-a[i-2])),x=a[i-1],y=a[i+1],o={};for(const q in x)o[q]=x[q]+(y[q]-x[q])*u;return o}return Object.assign({},a[a.length-1])};
/* passos: a pata fica presa no chão enquanto o corpo passa por cima, depois levanta e vai à frente */
const gait=(p,dist,amt,k)=>{const S=46,a=.31*S;[['F1',0],['B2',.12],['F2',.5],['B1',.62]].forEach(([n,o])=>{let f=(dist/k/S+o)%1;if(f<0)f+=1;let x,y=0;if(f<.62)x=a-2*a*f/.62;else{const u=(f-.62)/.38;x=-a+2*a*ease(u);y=-9*sin(PI*u)}p[n+'x']+=x*amt;p[n+'y']+=y*amt});
 const w=dist/k/S*2*PI;p.cy+=1.3*sin(w*2)*amt;p.hy+=1.3*sin(w*2+1.6)*amt;p.hr+=1.6*sin(w*2+.6)*amt;p.ny+=.8*sin(w*2+2.2)*amt};
const el=(t,a,h)=>'<'+t+' '+Object.entries(a).map(([k,v])=>k+'="'+v+'"').join(' ')+(h!=null?'>'+h+'</'+t+'>':'/>');
const leg=n=>'<g class="'+n+'"><path class="u" fill="none" stroke-linecap="round" stroke-linejoin="round"/><path class="s" fill="none" stroke-linecap="round"/><ellipse class="w"/></g>';
const YARN='<path class="yt" fill="none" stroke="#DB8299" stroke-width="1.800" stroke-linecap="round"/><ellipse class="ys" ry="3" fill="#6B5560" opacity=".16"/><g class="yb"><circle r="13" fill="#EC9DB0"/><path d="M-11-6Q0 1 12-5M-13 1Q0 9 13 2M-8 9Q2 13 9 8M-6-11Q7-6 9 8" fill="none" stroke="#D67C94" stroke-width="1.700" stroke-linecap="round"/><path d="M-7-8q3-3 7-3" stroke="#FBD3DC" stroke-width="2.200" fill="none" stroke-linecap="round"/></g>';
const bowl=(c1,c2,c3)=>[el('ellipse',{cx:0,cy:12,rx:31,ry:4,fill:'#6B5560',opacity:.13})+'<path d="M-32-9h64l-6 17q-1 4-6 4h-40q-5 0-6-4z" fill="'+c1+'"/><path d="M-29 1h58l-1 3h-56z" fill="'+c3+'" opacity=".55"/>'+el('ellipse',{cx:0,cy:-9,rx:32,ry:7,fill:c3})+el('ellipse',{cx:0,cy:-8.500,rx:28,ry:5.300,fill:c2})];
/* grãos de ração empilhados, do fundo para o topo */
const KIB=[];for(let y=0;y<4;y++)for(let i=0,n=[9,8,6,3][y];i<n;i++)KIB.push([(i-(n-1)/2)*5.7+((i*7+y*3)%5-2)*.5,-8-y*3.500+((i*5+y)%3-1)*.7,2.900+((i+y)%3)*.35,['#B98258','#A9744C','#C8946A'][(i*2+y)%3]]);
const FISH='<g class="pf"><path d="M-17 0C-10-9 6-9 13 0 6 8-10 8-17 0z" fill="#9CC3D8"/><path d="M11 0l10-7q-2 7 0 14z" fill="#86B0C8"/><circle cx="-10" cy="-1.500" r="1.500" fill="#3A4A55"/><path d="M-4-4q3 4 0 8" stroke="#7BA6BF" stroke-width="1.500" fill="none"/></g>';

let C=null;
function build(c){const v=c.pal,ns='http://www.w3.org/2000/svg',n=document.createElementNS(ns,'g');n.setAttribute('class','cn');
 n.style.cssText='--corpo:'+v.corpo+';--sombra:'+v.sombra+';--pontas:'+v.pontas+';--patas:'+v.patas+';--peito:'+v.peito+';--listras:'+v.listras;
 const front=c.kind==='fan',tail='<g class="tail"><path class="t0" fill="none" stroke="var(--pontas)" stroke-linecap="round"/>'+(v.rajada?'<path class="t1" fill="none" stroke="var(--listras)" stroke-dasharray="4.500 8"/>':'')+'</g>';
 const body=front?'<path class="bd" fill="var(--corpo)"/><path class="bs" fill="none" stroke="var(--listras)" stroke-width="4.200" stroke-linecap="round"/><path class="cp" fill="var(--peito)"/><path class="fl" fill="none" stroke="var(--sombra)" stroke-width="2" stroke-linecap="round"/><g class="pw"><ellipse class="w1" fill="var(--patas)"/><ellipse class="w2" fill="var(--patas)"/><path class="wl" fill="none" stroke="#3B332D" stroke-width="1.300" stroke-linecap="round" opacity=".3"/></g>'
  :leg('F2')+leg('B2')+'<path class="bd" fill="var(--corpo)"/><path class="bs" fill="none" stroke="var(--listras)" stroke-width="4.200" stroke-linecap="round"/>'+leg('B1')+'<path class="hh" fill="none" stroke="var(--sombra)" stroke-width="2" stroke-linecap="round"/>'+leg('F1');
 const prop=c.kind==='eat'?'<g class="bwl"><g class="bin">'+bowl('#EFAE9E','#C98774','#E39A89')[0]+(c.fish?FISH:'<g class="kb">'+KIB.map(q=>el('circle',{cx:r2(q[0]),cy:r2(q[1]),r:q[2],fill:q[3]})).join('')+'</g>')+'<path class="lip" d="M-32-9A32 7 0 0 0 32-9L31-5A31 7 0 0 1-31-5z" fill="#F4BDB0"/></g></g><g class="cr">'+Array.from({length:9},(x,i)=>el('circle',{r:[1.700,1.300,2][i%3],fill:['#B98258','#C8946A'][i%2]})).join('')+'</g>'
  :c.kind==='drink'?'<g class="bwl"><g class="bin">'+bowl('#A9CBE8','#CDE8F6','#8FB8DC')[0]+'<g class="rp" fill="none" stroke="#fff" stroke-width="1.300">'+'<ellipse cy="-8.500"/>'.repeat(3)+'</g><path d="M-20-10q6-3 14-2.500" stroke="#fff" stroke-width="1.600" stroke-linecap="round" fill="none" opacity=".8"/></g></g><path class="tg" fill="#F08E9A"/><g class="cr">'+'<circle r="1.600" fill="#A9D6EE"/>'.repeat(5)+'</g>'
  :c.kind==='play'?YARN:'';
 n.innerHTML='<ellipse class="sh" cy="213" ry="4.500" fill="#6B5560"/><g class="ct"><g class="sd">'+tail+body+'</g>'+(front?'<g class="hd"><g class="tf" fill="var(--corpo)">'+'<path/>'.repeat(9)+'</g>'+c.head+'<path class="tp" fill="var(--sombra)"/></g>':'<g class="hd">'+c.head+'</g>')+'</g><g class="pr">'+prop+'</g>';
 const q=s=>n.querySelector(s),Q=s=>[...n.querySelectorAll(s)];
 c.n=n;c.e={sh:q('.sh'),ct:q('.ct'),sd:q('.sd'),t0:q('.t0'),t1:q('.t1'),bd:q('.bd'),bs:q('.bs'),hh:q('.hh'),hd:q('.hd'),c1:q('.ce1'),c2:q('.ce2'),op:q('.op'),cl:q('.cl'),pup:Q('.pup'),mth:q('.mth'),tng:q('.tng'),wh:q('.wh'),fc:Q('.fc'),fs:q('.fs'),ck:Q('.ck1'),L:{},cp:q('.cp'),fl:q('.fl'),w1:q('.w1'),w2:q('.w2'),wl:q('.wl'),tf:Q('.tf path'),tp:q('.tp'),bwl:q('.bwl'),bin:q('.bin'),kb:Q('.kb circle'),pf:q('.pf'),cr:Q('.cr circle'),rp:Q('.rp ellipse'),tg:q('.tg'),yb:q('.yb'),ys:q('.ys'),yt:q('.yt')};
 if(!front)['F1','F2','B1','B2'].forEach(l=>{const g=q('.'+l),far=l[1]==='2',o={u:g.querySelector('.u'),s:g.querySelector('.s'),w:g.querySelector('.w')};o.u.setAttribute('stroke',far?'var(--sombra)':'var(--corpo)');o.s.setAttribute('stroke','var(--patas)');o.w.setAttribute('fill','var(--patas)');if(far){o.s.style.filter=o.w.style.filter='brightness(.92)'}o.u.setAttribute('stroke-width',l[0]==='F'?13:14.500);o.s.setAttribute('stroke-width',l[0]==='F'?13.800:15.300);o.w.setAttribute('rx',9.200);o.w.setAttribute('ry',6);c.e.L[l]=o});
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

/* gatinha de lado */
function side(c,p,dt){const e=c.e,k=c.k,t=c.t,br=sin(t*2*PI/2.7);p.rc+=.7*br;p.rh+=.45*sin(t*2*PI/2.7-.5);p.ny-=.35*br;
 const H=[p.hx,p.hy],Q=[p.cx,p.cy],dx=Q[0]-H[0],dy=Q[1]-H[1],l=Math.hypot(dx,dy)||1,a=[dx/l,dy/l],n=[a[1],-a[0]],M=[(H[0]+Q[0])/2,(H[1]+Q[1])/2],rm=(p.rh+p.rc)/2,ad=(o,v,s)=>[o[0]+v[0]*s,o[1]+v[1]*s];
 at(e.bd,'d',loop([ad(Q,n,p.rc),ad(Q,a,p.rc),ad(Q,n,-p.rc),ad(M,n,-rm*.93),ad(H,n,-p.rh),ad(H,a,-p.rh),ad(H,n,p.rh),ad(M,n,rm*.96+p.ar)]));
 if(c.pal.rajada){let d='';[-.12,.16,.44,.72].forEach((u,i)=>{const r=p.rh+(p.rc-p.rh)*u+(p.ar||0)*(1-abs(u-.5)*2)*.9-1.500,b=ad([H[0]+dx*u,H[1]+dy*u],n,r),m=ad(ad(b,n,-8),a,-2.500),z=ad(ad(b,n,-[13,18,17,14][i]),a,.5);d+='M'+b.map(r2)+'Q'+m.map(r2)+' '+z.map(r2)});at(e.bs,'d',d)}
 at(e.hh,'d','M'+r2(H[0]+13)+' '+r2(H[1]-8)+'q7 8 1 '+r2(max(8,min(18,-H[1]-10))));e.hh.style.opacity=.55;
 const lim=(nm,ax,ay,l1,l2,bend)=>{let fx=p[nm+'x'],fy=p[nm+'y']-5;const o=e.L[nm];let ux=fx-ax,uy=fy-ay,d=Math.hypot(ux,uy)||.01,mx=l1+l2-.3;if(d>mx){fx=ax+ux/d*mx;fy=ay+uy/d*mx;ux=fx-ax;uy=fy-ay;d=mx}const A=Math.acos(clamp((l1*l1+d*d-l2*l2)/(2*l1*d),-1,1)),g=Math.atan2(uy,ux)+bend*A,kx=ax+l1*Math.cos(g),ky=ay+l1*sin(g),f=r2;
  at(o.u,'d','M'+f(ax)+' '+f(ay)+'Q'+f(kx)+' '+f(ky)+' '+f(fx)+' '+f(fy));at(o.s,'d','M'+f(fx+(kx-fx)*.42)+' '+f(fy+(ky-fy)*.42)+'L'+f(fx)+' '+f(fy));at(o.w,'transform','translate('+f(fx+2.800)+','+f(fy+.3)+') rotate('+f(clamp(fy+5,-40,0)*-.0+(p[nm+'r']||0))+')')};
 lim('F1',Q[0]+2,Q[1]+7,16,16,1);lim('F2',Q[0]-3,Q[1]+7,16,16,1);lim('B1',H[0]-1,H[1]+7,14,14,-1);lim('B2',H[0]+5,H[1]+7,14,14,-1);
 /* cauda: onda que nasce na base e chega atrasada na ponta */
 const w=p.tw||1,s=p.ts||2.100,lag=clamp(-(c.vx||0)*.05,-9,9),T1=spr(c,'t1',w*4*sin(t*s)+lag,9,.8,dt),T2=spr(c,'t2',w*8*sin(t*s-.8)+lag,7,.7,dt),T3=spr(c,'t3',w*12*sin(t*s-1.600)+lag*1.500,6,.6,dt),bx=H[0]-p.rh*.72,by=H[1]-3,u=spr(c,'tu',p.tu,8,.9,dt),d='M'+r2(bx)+' '+r2(by)+'C'+[bx-20-T1*.4,by+6-T1*.3-u*6,bx-27+T2*.8,by-14*u-T2*.3,bx-17+T3*1.100,by-44*u+4*(1-u)-abs(T3)*-.15].map(r2).join(' ');
 at(e.t0,'d',d);at(e.t0,'stroke-width',11.500);if(e.t1){at(e.t1,'d',d);at(e.t1,'stroke-width',11.500)}
 const D=spr(c,'dir',p.dir||1,17,1,dt),jy=p.jy||0,sq=p.sq||1;c.D=D;
 const sx=abs(D)<.08?(D<0?-.08:.08):D;st(e.ct,'translate('+r2(p.x)+'px,'+r2(212+jy)+'px)');st(e.sd,'scale('+r2(sx*k*(2-sq)*1e3)/1e3+','+r2(k*sq*1e3)/1e3+') rotate('+r2(p.rot||0)+'deg)');
 const nx=spr(c,'nx',(p.nx||0),20,.75,dt),ny=spr(c,'ny',p.ny,20,.7,dt),hr=spr(c,'hr',p.hr*(p.dir||1),16,.7,dt),hx=(Q[0]*k*(2-sq)+nx*c.hs)*D,hy=Q[1]*k*sq+ny*c.hs;c.hX=p.x+hx;c.hY=212+jy+hy;
 st(e.hd,'translate('+r2(hx)+'px,'+r2(hy)+'px) rotate('+r2(hr)+'deg) scale('+c.hs+')');
 const f=clamp(1+jy/70,.45,1);at(e.sh,'cx',r2(p.x+D*(-4)*k));at(e.sh,'rx',r2(50*k*f));e.sh.style.opacity=.13*f*(p.shd==null?1:p.shd);face(c,p,dt)}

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
const xEat=c=>c.bx-(18*c.k+29*c.hs)-1;
const D={
 walk(c,dt){const t=c.t,S=SIT(c),d=c.to-c.x0,T=max(1,abs(d)/(52*c.k+8)),a=.38,z=a+T,x=c.x0+d*K(t,a-.05,0,z,1),p=seq(t,0,S,a,STAND,z-.05,STAND,z+.42,S);gait(p,abs(x-c.x0),K(t,a-.1,0,a+.2,1,z-.35,1,z,0),c.k);p.x=x;p.dir=d<0?-1:1;p.px=p.dir*2*K(t,0,0,.3,1,z,1,z+.3,0);if(t<.02)p.dir=1;p.shd=K(t,0,0,.4,1,z,1,z+.42,0);c.end=z+.5;return p},
 eat(c,dt){const t=c.t,S=SIT(c),X=xEat(c),d=X-c.x0,T=clamp(abs(d)/(50*c.k+8),.7,2),a=.45,z=a+T,g=z+.55,E=5.400,h=g+E,x=c.x0+d*K(t,a-.05,0,z,1);c.end=h+1.900;
  const p=seq(t,0,S,a,STAND,z-.1,STAND,g,EAT,h,EAT,h+.6,STAND,h+1.300,STAND,h+1.800,S);gait(p,x-c.x0,K(t,a-.1,0,a+.2,1,z-.3,1,z,0),c.k);p.x=x;p.dir=1;p.shd=K(t,0,0,.4,1,h+1.300,1,h+1.800,0);p.px=2.500*K(t,0,0,.25,1,z,1,g,.3);p.py=2*K(t,z-.3,0,z,1);
  if(t>g-.1&&!c.cue){c.cue=1;c.on&&c.on()}
  /* mordida: mergulha, morde, sobe um pouco e mastiga de olhos fechados */
  const m=clamp((t-g)/E,0,1),in_=K(t,g-.15,0,g+.1,1,h-.1,1,h+.1,0),cy=(t-g)/1.350,f=cy-Math.floor(cy),dip=(f<.3?sin(PI*f/.3):0)*in_,ch=sin((t-g)*2*PI/.4),chew=in_*(1-dip);
  p.ny+=5.500*dip+in_*(m*4+.9*ch*(1-dip));p.cy+=2.200*dip;p.hr+=5*dip+in_*1.400*sin((t-g)*2*PI/.8);p.open=in_*(dip*.9+(1-dip)*max(0,ch)*.8);p.jaw=chew*1.300*sin((t-g)*2*PI/.8);p.puff=chew*(.22+.13*ch);p.e1=in_*2.500*ch;p.e2=-in_*2.500*ch;p.lid=K(t,z,1,g-.1,0,h,0,h+.35,1);p.tw=1.300;p.ts=2.300;p.tu=p.tu+(.25*in_);
  const lk=t-h-.55;if(lk>0&&lk<.85){const u=lk/.85;p.lick=sin(PI*u)*1.500;p.lx=6*sin(2*PI*u);p.lid=.0;p.fy-=2}
  c.after=()=>{const e=c.e,on=K(t,.05,0,.5,1,h+1.200,1,h+1.700,0);at(e.bwl,'transform','translate('+c.bx+',218)');st(e.bin,'translate(0,'+r2(12*(1-on))+'px) scale('+r2(.86+.14*on)+')');e.bwl.style.opacity=on;
   /* os grãos somem de cima para baixo, encolhendo, até sobrar um pouquinho no fundo */
   const eaten=K(t,g+.1,0,h-.2,1)*(e.kb.length-4);e.kb.forEach((o,i)=>{const r=e.kb.length-1-i,s=clamp(r-eaten+1,0,1);o._r=o._r||+o.getAttribute('r');at(o,'r',r2(o._r*s))});
   if(e.pf){const q=1-.85*K(t,g,0,h-.2,1);at(e.pf,'transform','translate('+r2(-6+4*dip)+',-13) scale('+r2(q)+')')}
   e.cr.forEach((o,i)=>{const T0=1.150,r=(t-g-i*T0/e.cr.length*1.050),n=Math.floor(r/T0),u=r/T0-n,L=u*T0;if(r<0||t>h+.2){o.style.opacity=0;return}const sd=sin(i*12.900+n*4.100),vx=sd*26,X0=c.hX+4,Y0=c.hY+24,fl=222+((i*3)%5),y=min(Y0-24*L*1.300+150*L*L,fl);at(o,'cx',r2(X0+vx*L*1.300+(sd>0?8:-8)));at(o,'cy',r2(y));o.style.opacity=r2(min(1,u*8)*clamp((1-u)*4,0,1))})};return p},
 drink(c,dt){const t=c.t,S=SIT(c),X=xEat(c),d=X-c.x0,T=clamp(abs(d)/(50*c.k+8),.7,2),a=.45,z=a+T,g=z+.55,E=4.200,h=g+E,x=c.x0+d*K(t,a-.05,0,z,1),LOW=P(Object.assign({},EAT,{ny:-20}));c.end=h+1.900;
  const p=seq(t,0,S,a,STAND,z-.1,STAND,g,LOW,h,LOW,h+.6,STAND,h+1.300,STAND,h+1.800,S);gait(p,x-c.x0,K(t,a-.1,0,a+.2,1,z-.3,1,z,0),c.k);p.x=x;p.dir=1;p.shd=K(t,0,0,.4,1,h+1.300,1,h+1.800,0);p.px=2.500*K(t,0,0,.25,1,z,1,g,.3);p.py=2*K(t,z-.3,0,z,1);
  if(t>g-.1&&!c.cue){c.cue=1;c.on&&c.on()}
  const per=.36,in_=K(t,g-.1,0,g+.15,1,h-.15,1,h,0),f=((t-g)/per)%1,lap=t>g&&t<h?Math.pow(max(0,sin(PI*f)),1.300)*in_:0;p.ny+=1.100*lap;p.hr+=1*sin((t-g)*2)*in_;p.open=.55*in_;p.cy+=.4*lap;p.lid=K(t,z,1,g-.05,0,h,0,h+.35,1);p.tw=1.100;p.ts=1.800;p.e2=in_*2*sin(t*5);
  const lk=t-h-.55;if(lk>0&&lk<.85){const u=lk/.85;p.lick=sin(PI*u)*1.500;p.lx=6*sin(2*PI*u);p.lid=0;p.fy-=2}
  c.after=()=>{const e=c.e,on=K(t,.05,0,.5,1,h+1.200,1,h+1.700,0);at(e.bwl,'transform','translate('+c.bx+',218)');st(e.bin,'translate(0,'+r2(12*(1-on))+'px) scale('+r2(.86+.14*on)+')');e.bwl.style.opacity=on;
   /* linguinha: desce, toca a água curvada para trás e recolhe */
   const A=c.s.hr.v*PI/180,lx=c.s.fx.v,ly=20.500+c.s.fy.v,mx=c.hX+(lx*Math.cos(A)-ly*sin(A))*c.hs,my=c.hY+(lx*sin(A)+ly*Math.cos(A))*c.hs,wy=209.500,L=lap*(wy+1.500-my),b=3.600;e.tg.style.opacity=lap>.06?1:0;at(e.tg,'d','M'+r2(mx-b)+' '+r2(my)+'C'+r2(mx-b-.6)+' '+r2(my+L*.7)+' '+r2(mx-b+.2-lap*1.500)+' '+r2(my+L)+' '+r2(mx-lap*1.200)+' '+r2(my+L+1)+'C'+r2(mx+b)+' '+r2(my+L)+' '+r2(mx+b+.4)+' '+r2(my+L*.6)+' '+r2(mx+b)+' '+r2(my)+'z');
   e.rp.forEach((o,i)=>{const T0=per*3,r=t-g-per*.5-i*per,u=(r/T0)%1;if(r<0||t>h+.7||(t>h&&r-u*T0>h-g-per)){o.style.opacity=0;return}at(o,'cx',r2(clamp(mx-c.bx,-10,10)*(1-u)));at(o,'rx',r2(3+22*u));at(o,'ry',r2(.8+3.700*u));o.style.opacity=r2(.95*(1-u)*min(1,u*8))});
   e.cr.forEach((o,i)=>{const T0=per*2.500,r=t-g-per*.75-i*per/2,n=Math.floor(r/T0),L=r-n*T0;if(r<0||t>h||L>.42){o.style.opacity=0;return}const s=sin(i*9.700+n*5.300);at(o,'cx',r2(mx+s*34*L+s*3));at(o,'cy',r2(wy-1-42*L+150*L*L));at(o,'r',r2(1.100+.6*abs(s)));o.style.opacity=r2(1-L/.42)})};return p},
 play(c,dt){const t=c.t,S=SIT(c),k=c.k,a=.4,b=.95,w=2.200,j=w+.12,l=j+.5,y0=c.ball,X0=c.x0,Xc=min(X0-6,y0-(46*k+100)),Xl=y0-(38*k+8);
  /* sentada > agacha > rebola > pula esticada > cai em cima > patadas > senta */
  const h1=l+.75,h2=h1+.85,h3=h2+.9,z=h3+.75;c.end=z+.55;
  const p=seq(t,0,S,a,STAND,b,CROUCH,w,CROUCH,j,P(Object.assign({},CROUCH,{hy:-24,hx:-31,cy:-20})),j+.17,LEAP,j+.36,LEAP,l+.03,LAND,l+.5,BAT,z,BAT,z+.5,S);
  p.dir=1;p.x=K(t,.1,X0,b,Xc);const u=clamp((t-j-.03)/(l-j-.03),0,1);if(t>j){p.x=Xc+(Xl-Xc)*u;p.jy=-(26+22*k)*4*u*(1-u);p.rot=K(u,0,-13,.45,-3,1,13)*(u<1?1:0)+(u>=1?13*Math.exp(-(t-l)*9):0)}
  gait(p,p.x-X0,K(t,.2,0,.4,.8,b-.2,.8,b,0),k);
  if(t>l)p.sq=1-.13*Math.exp(-(t-l)*7)*Math.cos((t-l)*17);if(t>w-.1&&t<j)p.sq=1-.05*sin(PI*(t-w+.1)/.22);
  const wg=K(t,b,0,b+.25,1,w-.12,1,w,0),q=sin((t-b)*2*PI*3.100);p.hx+=wg*3.600*q;p.hy+=wg*(-2.500+1.800*abs(q));p.B1x+=wg*1.500*q;p.B1y-=wg*2.500*max(0,q);p.B2y-=wg*2.500*max(0,-q);p.hr-=wg*1.200*q;p.tw=t<w&&t>b?2.200:1.500;p.ts=t<w&&t>b?7:3.200;p.big=K(t,a,0,b,1,l,1,h1,.3,z,0);p.e1=-5*p.big;p.e2=5*p.big;
  /* patada: recolhe, bate rápido, volta devagar */
  const hit=(T,s)=>{const v=t-T;if(v<-.42||v>.5)return;const up=v<-.1?ease((v+.42)/.32):v<.04?1-ease((v+.1)/.14):0,fw=v<-.1?0:v<.04?ease((v+.1)/.14):1-ease((v-.04)/.46);p.F1x+=-3*up+21*fw+4*up;p.F1y+=-26*up-7*fw;p.cx+=3.500*fw;p.nx+=2*fw;p.hr+=4*fw-4*up;p.cy-=2*up};hit(h1);hit(h2);hit(h3);
  if(t>l-.08&&!c.cue2){c.cue2=1}if(t>b&&!c.cue){c.cue=1;c.on&&c.on()}
  p.shd=K(t,0,0,.4,1,z,1,z+.45,0);
  c.after=()=>{const e=c.e,r=13,R=y0+K(t,l-.02,0,l+.62,24,h1-.02,16,h1+.55,46,h2-.05,17,h2+.5,40,h3-.05,17,h3+.6,Math.min(44,344-y0),z+.4,c.rest-y0),
    bp=(T,H)=>{const v=t-T;return v>0&&v<.4?-H*sin(PI*v/.4):0},Y=Math.min(0,bp(l,10)+bp(h1,8)+bp(h2,14)+bp(h3,7));p.look=R;
    const on=c.own?1:K(t,0,0,.4,1,z+.1,1,z+.5,0),X=c.own?c.bx0+(R-c.bx0)*K(t,0,0,.8,1):R;at(e.yb,'transform','translate('+r2(X)+','+r2(217-r+6+Y)+') rotate('+r2((X-y0)/r*57.300)+')');at(e.ys,'cx',r2(X));at(e.ys,'cy',223);at(e.ys,'rx',r2(12+Y*.25));e.yb.style.opacity=on;e.ys.style.opacity=.16*on;
    const tr=X-y0+4,f=sin(t*2.300)*1.200;at(e.yt,'d','M'+r2(X-4)+' '+r2(222+Y)+'C'+r2(X-16)+' '+r2(225+f)+' '+r2(X-20-tr*.3)+' '+r2(218-f)+' '+r2(X-28-tr*.5)+' '+r2(223)+'S'+r2(X-40-tr*.8)+' '+r2(228+f)+' '+r2(X-46-tr*.9)+' 222');e.yt.style.opacity=on*K(t,j,0,l+.3,1,z,1,z+.4,0)*.9};
  p.px=3*K(t,0,0,.3,1,z,1,z+.4,0);p.py=1.500*K(t,.2,0,.6,1,z,1,z+.4,0);return p},
 fan(c,dt){const t=c.t,z=c.dur||9;c.end=z+.75;c.wind=spr(c,'wind',K(t,.35,.15,1.300,1,z-.2,1,z+.6,.1),6,1,dt);frontal(c,K(t,.05,0,1.050,1,z-.05,1,z+.7,0),dt);return null}
};
function step(dt){const c=C,n=dt>.02?Math.ceil(dt/.0167):1;for(let i=0;i<n;i++){c.t+=dt/n;const ox=c.X;const p=D[c.kind](c,dt/n);if(p){side(c,p,dt/n);c.vx=((p.x-(ox==null?p.x:ox))/(dt/n)||0)*(p.dir||1);c.X=p.x}if(c.after)c.after()}
 c.n.style.opacity=c.t<.16?r2(c.t/.16):1;if(c.t>.16&&!c.hid){c.hid=1;c.g.classList.add('cena')}}
function frame(now){const c=C;if(!c)return;c.raf=0;if(!c.g.isConnected||document.hidden)return;const dt=min(.05,(now-(c.last||now))/1e3);c.last=now;step(dt);if(C!==c)return;if(c.t>=c.end)return fim(true);c.raf=requestAnimationFrame(frame)}
const wake=()=>{if(C&&!C.raf&&!C.man){C.last=0;C.raf=requestAnimationFrame(frame)}};
function mount(g){C.g=g;const w=g.querySelector('.wk');w.parentNode.insertBefore(C.n,w.nextSibling);g.classList.add('cena0');g.classList.toggle('cplay',C.kind==='play');if(C.hid)g.classList.add('cena')}
function fim(ok){const c=C;if(!c)return;C=null;cancelAnimationFrame(c.raf);const x=c.X==null?c.x:c.X;if(ok&&c.g.isConnected){const n=c.n;n.style.transition='opacity .2s';n.style.opacity=0;setTimeout(()=>n.remove(),230)}else c.n.remove();c.g.classList.remove('cena','cena0','cplay');c.done&&c.done(x,!!ok)}
/* o: g (svg da cena), kind, head, pal, k, hs, x0, to, on (hora do som), done(x, terminou) */
function run(o){fim(false);C=Object.assign({t:0,s:{},bk:1.500,er:.8,bx:284,ball:286,rest:338,x:o.x0,wind:0,raf:0},o);build(C);mount(o.g);if(o.still){C.t=0;C.man=1;step(.001);const a={eat:4,drink:4,play:3.500,fan:4}[o.kind]||1;while(C.t<a)step(.0167);C.on=null;return}step(.0001);wake()}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)wake()});
return{run,stop:()=>fim(false),wake,step:dt=>{step(dt);if(C&&C.t>=C.end)fim(true)},man:()=>{if(C){C.man=1;cancelAnimationFrame(C.raf);C.raf=0}},attach:g=>{if(C&&C.g!==g){mount(g);wake()}},get on(){return C?C.kind:''}}})();
