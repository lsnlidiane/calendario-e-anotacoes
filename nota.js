/* LiDesigner — Nota em estrelas com décimos (4,6), dada arrastando o dedo, e o cartão para postar o que foi visto. */
const Nota=(()=>{
const arr=n=>Math.max(0,Math.min(5,Math.round((+n||0)*10)/10)),tx=n=>String(arr(n)).replace('.',','),cinco=()=>'<i>'+icon('star')+'</i><i>'+icon('star')+'</i><i>'+icon('star')+'</i><i>'+icon('star')+'</i><i>'+icon('star')+'</i>';
const barra=(n,x)=>'<span class="nte"'+(x||'')+'><span class="ntb">'+cinco()+'</span><span class="ntb ntf" style="width:'+arr(n)*20+'%">'+cinco()+'</span></span>';
const html=(n,big)=>big?'<div class="nt big">'+barra(n,' data-nota tabindex="0" role="slider" aria-label="Minha nota" aria-valuemin="0" aria-valuemax="5" aria-valuenow="'+arr(n)+'" aria-valuetext="'+tx(n)+' de 5"')+'<small>'+(arr(n)?tx(n):'')+'</small></div>'+(arr(n)?'':'<p class="small mut ntd">Arraste o dedo nas estrelas</p>'):'<span class="nt">'+barra(n)+'<small>'+tx(n)+'</small></span>';
/* arrastar vai de 0,1 em 0,1; um toque só marca meia ou inteira; tudo para a esquerda tira a nota */
function liga(box,get,set){const e=box.querySelector('[data-nota]');if(!e)return;const f=e.querySelector('.ntf'),s=e.parentNode.querySelector('small'),d=box.querySelector('.ntd');let x0=0,y0=0,on=0,mv=0,v=0,ini=0;
 const mostra=n=>{n=arr(n);if(Math.ceil(n)!==Math.ceil(v)&&navigator.vibrate&&mv)navigator.vibrate(6);v=n;f.style.width=n*20+'%';s.textContent=n?tx(n):mv?'sem nota':'';e.setAttribute('aria-valuenow',n);e.setAttribute('aria-valuetext',tx(n)+' de 5');if(d)d.hidden=n>0};
 const de=x=>{const r=e.getBoundingClientRect();return(x-r.left)/r.width*5};
 e.onpointerdown=p=>{if(p.button)return;on=1;mv=0;ini=v=arr(get());x0=p.clientX;y0=p.clientY;try{e.setPointerCapture(p.pointerId)}catch(z){}};
 e.onpointermove=p=>{if(!on)return;if(!mv&&Math.abs(p.clientX-x0)<5)return;if(!mv){mv=1;e.classList.add('on')}mostra(de(p.clientX))};
 const fim=()=>{on=0;e.classList.remove('on')};
 e.onpointerup=p=>{if(!on)return;if(!mv)mostra(Math.max(.5,Math.ceil(de(p.clientX)*2)/2));fim();mv=0;mostra(v);if(v!==arr(get()))set(v)};
 e.onpointercancel=()=>{if(!on)return;fim();mv=0;mostra(ini)};
 e.onkeydown=k=>{const p={ArrowRight:.1,ArrowUp:.1,ArrowLeft:-.1,ArrowDown:-.1}[k.key];if(!p)return;k.preventDefault();k.stopPropagation();v=arr(get());mostra(v+p);set(v)}}

/* ---------- cartão para postar ---------- */
/* um desenho só serve para a prévia, o print e a imagem enviada */
const FM=[['story','Story',1080,1920],['post','Post',1080,1350]],FD=[['capa','Capa'],['escuro','Escuro'],['claro','Claro']],op={fm:'story',fd:'capa'};
const img=(u,cors)=>new Promise((ok,no)=>{const i=new Image();if(cors)i.crossOrigin='anonymous';i.referrerPolicy='no-referrer';i.onload=()=>ok(i);i.onerror=no;i.src=u});
/* capa grande; se o site da capa não deixar exportar, ela ainda aparece para o print */
async function capa(u){if(!u)return{i:null,ok:true};const g=u.replace(/(image\.tmdb\.org\/t\/p\/)w\d+/,'$1w780').replace(/(metahub\.space\/poster\/)small/,'$1big');for(const [x,c] of [[g,1],[u,1],[g,0],[u,0]]){if(!c&&/^data:/.test(x))continue;try{return{i:await img(x,c&&!/^data:/.test(x)),ok:!!c}}catch(e){}}return{i:null,ok:true}}
const linhas=(c,t,w,max)=>{const out=[];String(t).trim().split(/\n+/).forEach(par=>{let l='';par.split(/\s+/).forEach(p=>{while(c.measureText(p).width>w&&p.length>2){let k=p.length;while(k>1&&c.measureText(p.slice(0,k)).width>w)k--;if(l){out.push(l);l=''}out.push(p.slice(0,k));p=p.slice(k)}const n=l?l+' '+p:p;if(c.measureText(n).width>w&&l){out.push(l);l=p}else l=n});if(l)out.push(l)});if(out.length>max){out.length=max;let u=out[max-1];while(u&&c.measureText(u+'…').width>w)u=u.slice(0,-1);out[max-1]=u.replace(/[\s,.;:]+$/,'')+'…'}return out};
/* mesmo número de linhas, com larguras parecidas: nada de uma palavra sozinha embaixo */
const igual=(c,t,w,l)=>{if(l.length<2||l[l.length-1].endsWith('…'))return l;let b=l;for(let k=.95;k>.5;k-=.05){const n=linhas(c,t,w*k,99);if(n.length!==l.length)break;b=n}return b};
const cheia=(c,i,W,H)=>{const w=i.naturalWidth||i.width,h=i.naturalHeight||i.height,k=Math.max(W/w,H/h);c.drawImage(i,(W-w*k)/2,(H-h*k)/2,w*k,h*k)};
const caixa=(c,x,y,w,h,r)=>{c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()};
const EST=()=>{const l=[];for(let i=0;i<10;i++){const a=-Math.PI/2+i*Math.PI/5,r=i%2?.44:1;l.push([Math.cos(a)*r,Math.sin(a)*r])}return l};
function estrela(c,x,y,r){const p=EST();c.beginPath();p.forEach((q,i)=>c[i?'lineTo':'moveTo'](x+q[0]*r,y+q[1]*r));c.closePath()}
function pinta(cv,b,I,W,H){cv.width=W;cv.height=H;const c=cv.getContext('2d'),claro=op.fd==='claro',F='Inter, system-ui, sans-serif',fg=claro?'#23211d':'#fff',mu=claro?'rgba(35,33,29,.62)':'rgba(255,255,255,.72)';
 c.fillStyle=claro?'#f6f3ee':'#17161a';c.fillRect(0,0,W,H);
 if(op.fd==='capa'&&I){/* desfoque que funciona em qualquer celular: encolhe a capa e estica em passos */let a=I;for(const n of [96,40,18]){const t=document.createElement('canvas');t.width=n;t.height=Math.round(n*1.5);const x=t.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(a,0,0,t.width,t.height);a=t}for(const n of [54,160,480]){const t=document.createElement('canvas');t.width=n;t.height=Math.round(n*1.5);const x=t.getContext('2d');x.imageSmoothingQuality='high';x.drawImage(a,0,0,t.width,t.height);a=t}c.imageSmoothingQuality='high';cheia(c,a,W,H);const g=c.createLinearGradient(0,0,0,H);g.addColorStop(0,'rgba(12,11,15,.46)');g.addColorStop(.55,'rgba(12,11,15,.6)');g.addColorStop(1,'rgba(12,11,15,.82)');c.fillStyle=g;c.fillRect(0,0,W,H)}
 const story=H/W>1.5,L=W-(story?168:140),mt=story?Math.round(H*.1):76,mb=story?Math.round(H*.1):76,txt=String(b.txt||'').trim(),nota=arr(b.rate);
 c.textAlign='center';c.textBaseline='alphabetic';
 let ts=story?68:58;c.font='700 '+ts+'px '+F;let tl=linhas(c,b.title,L,9);while(tl.length>2&&ts>42){ts-=4;c.font='700 '+ts+'px '+F;tl=linhas(c,b.title,L,9)}tl=tl.length>3?tl.slice(0,3):igual(c,b.title,L,tl);
 const maxL=story?8:4;let cs=txt.length<70?46:40;c.font='400 '+cs+'px '+F;let cl=txt?linhas(c,txt,L-20,99):[];while(cl.length>maxL-1&&cs>32){cs-=2;c.font='400 '+cs+'px '+F;cl=linhas(c,txt,L-20,99)}if(cl.length>maxL)cl=linhas(c,txt,L-20,maxL);else cl=igual(c,txt,L-20,cl);
 const hT=tl.length*ts*1.16,hM=b.meta?50:0,hN=nota?104:0,hC=cl.length?cl.length*cs*1.42+34:0,tot=56+hT+hM+hN+hC;
 const ar=I?(I.naturalWidth||2)/(I.naturalHeight||3):2/3;let ph=Math.min(H-mt-mb-tot,W*(story?.74:.6)/ar),pw=ph*ar,y=(H-(ph+tot))/2,x=(W-pw)/2;
 c.save();c.shadowColor=claro?'rgba(40,30,20,.32)':'rgba(0,0,0,.55)';c.shadowBlur=70;c.shadowOffsetY=26;caixa(c,x,y,pw,ph,30);c.fillStyle='#3a3742';c.fill();c.restore();
 c.save();caixa(c,x,y,pw,ph,30);c.clip();if(I)c.drawImage(I,x,y,pw,ph);else{c.fillStyle='#fff';c.font='700 54px '+F;const l=linhas(c,b.title,pw-90,5);l.forEach((s,i)=>c.fillText(s,W/2,y+ph/2+(i-(l.length-1)/2)*64+18))}c.restore();
 y+=ph+56;c.fillStyle=fg;c.font='700 '+ts+'px '+F;tl.forEach(s=>{c.fillText(s,W/2,y+ts*.86);y+=ts*1.16});
 if(b.meta){c.fillStyle=mu;c.font='500 32px '+F;c.fillText(linhas(c,b.meta,L,1)[0],W/2,y+36);y+=hM}
 if(nota){const r=31,gp=76,nw=70,x0=W/2-(gp*4+nw)/2,yy=y+58,pt=v=>{for(let i=0;i<5;i++){estrela(c,x0+i*gp,yy,v?r+3:r);c.fill();if(!v)c.stroke()}};c.lineJoin='round';c.lineWidth=7;c.fillStyle=c.strokeStyle=claro?'rgba(35,33,29,.16)':'rgba(255,255,255,.26)';pt(1);
  c.save();c.beginPath();const n0=Math.floor(nota),fr=nota-n0;c.rect(x0-60,yy-60,n0>=5?gp*5+60:60+n0*gp-r-4+fr*(r*2+8),120);c.clip();c.fillStyle=c.strokeStyle=claro?'#e0a021':'#ffc83d';pt();c.restore();
  c.textAlign='left';c.fillStyle=mu;c.font='600 34px '+F;c.fillText(tx(nota),x0+gp*4+r+22,yy+13);c.textAlign='center';y+=hN}
 if(cl.length){y+=34;c.fillStyle=claro?'rgba(35,33,29,.88)':'rgba(255,255,255,.94)';c.font='400 '+cs+'px '+F;cl.forEach(s=>{c.fillText(s,W/2,y+cs*.8);y+=cs*1.42})}}
/* b: {title,meta,rate,cover,txt}; salva(txt) guarda o comentário; volta() reabre a ficha */
async function cartao(b,salva,volta){let I=null,ok=true,pr=null;const d=Object.assign({},b),nome=(normTxt(b.title).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'cartao')+'.jpg';
 const seg=(k,l,t)=>'<div class="seg estb" role="group" aria-label="'+t+'">'+l.map(x=>'<button type="button" data-'+k+'="'+x[0]+'" class="'+(op[k]===x[0]?'on':'')+'" aria-pressed="'+(op[k]===x[0])+'">'+x[1]+'</button>').join('')+'</div>';
 const some=()=>{if(pr){pr.remove();pr=null}};let cv,vivo=true;const draw=()=>{if(!vivo||!cv)return;const f=FM.find(x=>x[0]===op.fm);pinta(cv,d,I,f[2],f[3])};
 const arquivo=()=>new Promise(r=>{try{cv.toBlob(x=>r(x),'image/jpeg',.93)}catch(e){r(null)}}),semExp=()=>toast('Esta capa não deixa criar o arquivo. Use a tela cheia e tire um print.');
 dialog({title:'Compartilhar',lg:true,cls:'cpdl',body:'<div class="cpv"><canvas aria-label="Prévia do cartão"></canvas></div><button type="button" class="btn cpp" data-p>'+icon('phone')+'Tela cheia para tirar print</button>'+seg('fm',FM,'Formato')+seg('fd',FD,'Fundo')+fd('Comentário para postar','<textarea id="cpt" maxlength="600" placeholder="O que você achou?" style="min-height:84px">'+esc(d.txt||'')+'</textarea>')+'<p class="small mut">Mudar aqui não altera as suas anotações.</p>',
  onClose:()=>{vivo=false;some()},
  onOpen:o=>{cv=o.querySelector('canvas');draw();const t=o.querySelector('#cpt');let tm;t.oninput=()=>{d.txt=t.value;clearTimeout(tm);tm=setTimeout(()=>{draw();salva(t.value.trim())},180)};t.onblur=()=>salva(t.value.trim());
   o.querySelectorAll('[data-fm],[data-fd]').forEach(e=>e.onclick=()=>{const k=e.dataset.fm?'fm':'fd';op[k]=e.dataset[k];e.parentNode.querySelectorAll('button').forEach(z=>{z.classList.toggle('on',z===e);z.setAttribute('aria-pressed',z===e)});draw()});
   /* print: o cartão no formato exato da tela, sem nenhum botão */
   o.querySelector('[data-p]').onclick=()=>{t.blur();some();pr=document.createElement('div');pr.className='cppr';pr.setAttribute('role','button');pr.setAttribute('aria-label','Fechar tela cheia');const z=document.createElement('canvas');pr.appendChild(z);const s=document.createElement('span');s.textContent='Tire o print. Toque para fechar.';pr.appendChild(s);pr.onclick=some;document.body.appendChild(pr);const r=innerHeight/innerWidth;pinta(z,d,I,1080,Math.round(1080*Math.max(1.25,r)));setTimeout(()=>s.classList.add('off'),1600)}},
  foot:[{t:'Voltar',left:true,run:()=>{setTimeout(volta,210)}},{t:'Salvar',run:()=>{if(!ok)semExp();else arquivo().then(x=>{if(!x)return semExp();download(x,nome,'image/jpeg');toast(window.LiNativo?'Imagem salva em Downloads':'Imagem baixada')});return false}},
   {t:'Compartilhar',cls:'pri',run:()=>{if(!ok)semExp();else arquivo().then(async x=>{if(!x)return semExp();if(window.LiNativo&&LiNativo.canShare)return LiNativo.share(x,nome,'image/jpeg');const f=new File([x],nome,{type:'image/jpeg'});if(navigator.canShare&&navigator.canShare({files:[f]})){try{await navigator.share({files:[f]})}catch(e){if(e&&e.name!=='AbortError')toast('Não deu para compartilhar agora.')}return}download(x,nome,'image/jpeg');toast('Imagem baixada')});return false}}]});
 try{await Promise.all(['700 60px Inter','500 32px Inter','400 40px Inter'].map(x=>document.fonts.load(x)))}catch(e){}draw();const r=await capa(b.cover);I=r.i;ok=r.ok;draw()}
return{html,liga,cartao,tx}})();
