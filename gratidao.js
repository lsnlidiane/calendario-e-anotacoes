/* LiDesigner — Diário da gratidão: um caderno com capa, uma página por dia, que vira junto com o dedo.
   Cada dia é uma linha em S.diario: {id:'g:AAAA-MM-DD', d, a:[três gratidões], t:o melhor do dia, s:figurinha}. Página em branco não é guardada.
   Letra: Caveat (SIL Open Font License). */
const Gratidao=(()=>{
const fl={at:null,x:null,seen:false},today=()=>todayStr(),all=()=>(S.diario=S.diario||[]);
const row=d=>all().find(r=>r.id==='g:'+d),ent=d=>{const r=row(d);return r&&!isDeleted(r)?r:{d,a:['','',''],t:'',s:''}},full=r=>!!(r&&!isDeleted(r)&&((r.a||[]).some(x=>x&&x.trim())||(r.t||'').trim()||r.s));
const list=()=>all().filter(full).map(r=>r.d).sort(),pages=()=>['capa',...[...new Set(list().concat(today(),fl.x||[]))].sort()];
const at=()=>{const p=pages();return p.includes(fl.at)?fl.at:today()};
function wr(d,o){let r=row(d);if(!r){r={id:'g:'+d,d,a:['','',''],t:'',s:'',createdAt:NOW()};all().push(r)}delete r.deletedAt;Object.assign(r,o);touch(r);save()}
const dt=d=>{const[y,m,x]=d.split('-').map(Number);return new Date(y,m-1,x)},cap=s=>s.charAt(0).toUpperCase()+s.slice(1),long=d=>{const t=dt(d);return t.getDate()+' de '+MESES[t.getMonth()]+(t.getFullYear()!==new Date().getFullYear()?' de '+t.getFullYear():'')};
const FIG=[['flower','Flor','#5b7fa8'],['sun','Sol','#dc9a35'],['heart','Coração','#d2605e'],['star','Estrela','#c79a2b'],['cat','Gatinha','#8f78b8'],['moon','Lua','#6d84bd'],['leaf','Folha','#649a72'],['coffee','Café','#a27a58'],['cake','Festa','#a06f9a'],['music','Música','#5d95a5'],['home','Casa','#b0805f'],['book','Livro','#7b8d5c']];
const CAPAS=[['portfolio','Azul do portfólio','#5d748d','#4a6078','#eef3f9'],['lavanda','Lavanda','#b9aad6','#9a88bf','#4c3d70'],['salvia','Sálvia','#a9c1a8','#87a487','#3c5a41'],['azul','Azul claro','#a5bfd8','#84a3c1','#345273'],['terra','Terracota','#dba488','#c18468','#743f29'],['noite','Noite','#4b5374','#383f5c','#e9dfc6']],capa=()=>CAPAS.find(c=>c[0]===(S.settings.diario||{}).cor)||CAPAS[0];
/* uma ideia por dia, só para quando a página está em branco */
const IDEIAS=['Uma pessoa que me fez bem','Uma coisa pequena que deu certo','Algo gostoso que comi','Um momento de calma','Algo que aprendi','Um carinho que recebi','Algo bonito que vi','Uma conversa boa','Algo que meu corpo me permitiu fazer','Uma música que combinou com o dia','Um cantinho de casa que eu gosto','Uma coisa que eu criei'],ideia=(d,i)=>IDEIAS[(Math.round(dt(d)/864e5)*3+i)%IDEIAS.length]+'…';

const flor='<svg viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M60 112V58M60 92c-13 0-21-7-23-18 13-1 22 6 23 18ZM60 82c11 0 19-6 21-16-12-1-20 5-21 16Z"/><circle cx="60" cy="38" r="7"/><path d="M60 31c-7-9-5-20 0-24 5 4 7 15 0 24ZM67 38c9-7 20-5 24 0-4 5-15 7-24 0ZM53 38c-9 7-20 5-24 0 4-5 15-7 24 0ZM60 45c7 9 5 15 0 17-5-2-7-8 0-17Z"/></svg>';
const capaHtml=()=>{const n=list().length;return '<div class="dgcv"><div class="dgcf">'+flor+'<h2>Diário da gratidão</h2><p>'+new Date().getFullYear()+'</p></div><small>'+(n?n+(n===1?' página escrita':' páginas escritas'):'Passe o dedo para abrir')+'</small></div>'};
/* parada = cópia usada só enquanto a página vira */
const pageHtml=(d,parada)=>{if(d==='capa')return capaHtml();const r=ent(d),f=FIG.find(x=>x[0]===r.s),off=parada?' tabindex="-1" readonly':'',vazia=!full(r),n=pages().indexOf(d);
 return '<div class="dgp"><header><div class="sp"><b>'+long(d)+'</b><small>'+(d===today()?'hoje, ':'')+dt(d).toLocaleDateString('pt-BR',{weekday:'long'})+'</small></div><button class="dgfig" data-a="dg-fig" aria-label="'+(f?'Figurinha: '+f[1]:'Colar uma figurinha')+'"'+(f?' style="color:'+f[2]+';border-color:transparent"':'')+(parada?' tabindex="-1"':'')+'>'+icon(f?f[0]:'plus')+'</button></header><h3>Hoje sou grata por</h3>'+
  [0,1,2].map(i=>'<label class="dgl1"><i>'+(i+1)+'</i><textarea rows="2" maxlength="160" data-g="'+i+'" enterkeyhint="next" aria-label="Gratidão '+(i+1)+'"'+(vazia?' placeholder="'+esc(ideia(d,i))+'"':'')+off+'>'+esc((r.a||[])[i]||'')+'</textarea></label>').join('')+
  '<h3>O melhor do meu dia</h3><textarea class="dgt" data-g="t" maxlength="6000" aria-label="O melhor do meu dia"'+off+'>'+esc(r.t||'')+'</textarea><footer>'+n+'</footer></div>'};

VIEWS.gratidao=()=>{if(!fl.at&&!list().length)fl.at='capa';const c=capa(),p=pages(),a=at(),i=p.indexOf(a);
 return '<div class="pad dg"><div class="ph plh"><h1>Gratidão</h1><div class="sp"></div>'+(a!==today()&&a!=='capa'?'<button class="btn sm" data-a="dg-go" data-d="'+today()+'">Hoje</button>':'')+ib('dg-menu','dots','Mais opções')+'</div>'+
 '<div class="dgst" style="--c1:'+c[2]+';--c2:'+c[3]+';--c3:'+c[4]+'"><div class="dgb'+(a==='capa'?' fechado':'')+'" id="dgb"><div class="dgesq"></div><div class="dgpg" id="dgpg">'+pageHtml(a)+'</div></div></div>'+
 '<nav class="dgn"><button class="ib" data-a="dg-vira" data-n="-1" aria-label="Página anterior"'+(i?'':' disabled')+'>'+icon('chevR')+'</button><button class="btn ghost" data-a="dg-ind">'+icon('list')+'Todas as páginas</button><button class="ib" data-a="dg-vira" data-n="1" aria-label="Próxima página"'+(i<p.length-1?'':' disabled')+'>'+icon('chevR')+'</button></nav></div>'};

/* ---------- a folha ----------
   A folha é cortada em tiras presas uma na outra; cada tira gira um pouco mais que a anterior, e o papel se curva de verdade. */
const N=8,calm=()=>matchMedia('(prefers-reduced-motion:reduce)').matches;let turn=null;
function sheet(html,cover){const b=$('#dgb'),W=$('#dgpg').offsetWidth,w=W/N,root=document.createElement('div');root.className='dgfl';root.setAttribute('aria-hidden','true');let host=root;const T=[];
 for(let k=0;k<N;k++){const s=document.createElement('div');s.className='dgs';s.style.left=(k?w:0)+'px';s.innerHTML='<div class="dgf" style="width:'+(w+(k<N-1?1.6:0))+'px"><div class="dgpg" style="width:'+W+'px;left:'+-k*w+'px">'+html+'</div><u></u></div><div class="dgk'+(cover?' cv':'')+'" style="width:'+(w+.7)+'px"><u></u></div>';host.append(s);T.push([s,...s.querySelectorAll(':scope>*>u')]);host=s}
 b.append(root);return{root,set(p){const cur=9*Math.sin(Math.PI*p)*(cover?.25:1),a0=-180*p+cur*(N-1)/2;T.forEach(([s,f,k],i)=>{s.style.transform='rotateY('+(i?-cur:a0)+'deg)';const g=(a0-cur*i)*Math.PI/180,d=Math.abs(Math.sin(g));f.style.opacity=d*.34;k.style.opacity=d*.26});b.style.setProperty('--sm',(1-p)*.42*(p>0?1:0))}}}
/* começa a virar para a página "to"; p vai de 0 (fechada) a 1 (virada) */
function begin(to){const p=pages(),a=at(),fwd=p.indexOf(to)>p.indexOf(a),pg=$('#dgpg'),b=$('#dgb');const act=document.activeElement;if(act&&b.contains(act))act.blur();document.body.classList.add('dragging');
 const leafD=fwd?a:to,under=fwd?to:a,sh=sheet(pageHtml(leafD,1),leafD==='capa');if(fwd)pg.innerHTML=pageHtml(under,1);pg.classList.add('sob');if(leafD!=='capa')b.classList.remove('fechado');else if(!fwd)b.classList.add('fechado');
 turn={to,a,fwd,sh,v:fwd?0:1};sh.set(turn.v);return turn}
function finish(ok){const t=turn;if(!t)return;const from=t.v,end=ok===t.fwd?1:0,ms=calm()?1:Math.max(180,Math.abs(end-from)*720),t0=performance.now();t.busy=1;
 const step=n=>{if(turn!==t)return;if(!t.sh.root.isConnected)return clear();const k=Math.min(1,(n-t0)/ms),e=k<.5?2*k*k:1-Math.pow(-2*k+2,2)/2,q=ok?e:1-Math.pow(1-k,3);t.v=from+(end-from)*q;t.sh.set(t.v);if(k<1)return requestAnimationFrame(step);if(ok)fl.at=t.to;clear();renderMain()};requestAnimationFrame(step)}
function clear(){turn=null;document.body.classList.remove('dragging')}
function goTo(d){if(turn||d===at()||!$('#dgb'))return;if(!pages().includes(d))return;begin(d);finish(true)}
const vira=n=>{const p=pages(),d=p[p.indexOf(at())+n];if(d)goTo(d);else if(n>0)toast('Amanhã tem uma página nova')};

function drag(b){b.addEventListener('pointerdown',e=>{if(e.button||!e.isPrimary||turn||e.pointerType==='mouse'&&e.target.closest('textarea,button'))return;const x0=e.clientX,y0=e.clientY,W=$('#dgpg').offsetWidth;let on=false,lx=x0,lt=e.timeStamp,vx=0,dead=false;
 const mv=ev=>{if(ev.pointerId!==e.pointerId||dead)return;const dx=ev.clientX-x0,dy=ev.clientY-y0;if(!on){if(Math.abs(dy)>12&&Math.abs(dy)>Math.abs(dx)){dead=true;return off()}if(Math.abs(dx)<9||Math.abs(dx)<Math.abs(dy)*1.2)return;const p=pages(),to=p[p.indexOf(at())+(dx<0?1:-1)];if(!to){dead=true;off();if(dx<0)toast('Amanhã tem uma página nova');return}on=true;begin(to)}
   if(!turn||turn.busy)return;const k=Math.max(0,Math.min(1,(turn.fwd?-dx:dx)/(W*.95)));turn.v=turn.fwd?k:1-k;turn.sh.set(turn.v);if(ev.timeStamp>lt){vx=.6*(ev.clientX-lx)/(ev.timeStamp-lt)+.4*vx;lx=ev.clientX;lt=ev.timeStamp}},
  up=ev=>{if(ev.pointerId!==e.pointerId)return;off();if(!on||!turn)return;UI.eat=Date.now();const k=turn.fwd?turn.v:1-turn.v,s=turn.fwd?-vx:vx;finish(ev.type!=='pointercancel'&&(s>.35||k>.32&&s>-.25))},
  off=()=>{window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',up)};
 window.addEventListener('pointermove',mv);window.addEventListener('pointerup',up);window.addEventListener('pointercancel',up)})}

/* o tamanho do caderno não muda quando o teclado abre */
let box={w:0,h:0};
function size(b){const w=innerWidth,h=innerHeight;if(box.w!==w||h>box.h)box={w,h};const two=w>=1000,W=Math.min(two?430:460,$('#main').clientWidth-(two?80:44)),H=Math.max(545,Math.min(box.h-(w<901?262:220),Math.round(W*1.6),740));b.style.setProperty('--w',W+'px');b.style.setProperty('--h',H+'px')}
AFTER.gratidao=m=>{if(turn&&!turn.sh.root.isConnected)clear();const b=m.querySelector('#dgb');size(b);drag(b);
 b.addEventListener('input',e=>{const g=e.target.dataset.g,d=at();if(g==null||d==='capa'||turn)return;if(g==='t')wr(d,{t:e.target.value});else{const a=(ent(d).a||[]).slice();while(a.length<3)a.push('');a[+g]=e.target.value.replace(/\n/g,' ');wr(d,{a})}});
 b.addEventListener('keydown',e=>{const g=e.target.dataset.g;if(e.key==='Enter'&&g!=null&&g!=='t'){e.preventDefault();const l=[...b.querySelectorAll('textarea')];(l[l.indexOf(e.target)+1]||e.target).focus()}});
 b.addEventListener('focusin',e=>{if(e.target.matches('textarea'))setTimeout(()=>e.target.isConnected&&e.target.scrollIntoView({block:'center',behavior:'smooth'}),320)});
 b.addEventListener('click',e=>{if(at()==='capa'&&!turn)vira(1)});
 /* na primeira vez que abre no dia, o caderno se abre sozinho na página de hoje */
 if(!fl.seen){fl.seen=true;if(list().length&&!fl.at&&!calm()){fl.at='capa';renderMain();setTimeout(()=>{if(UI.view==='gratidao'&&at()==='capa'&&!turn)goTo(today())},650)}}};
addEventListener('resize',()=>{const b=UI.view==='gratidao'&&$('#dgb');if(b&&!turn)size(b)});
document.addEventListener('keydown',e=>{if(UI.view!=='gratidao'||turn||!/^Arrow(Left|Right)$/.test(e.key)||e.ctrlKey||e.metaKey||e.altKey||/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement||{}).tagName)||document.querySelector('#modal-root .ov'))return;vira(e.key==='ArrowRight'?1:-1)});

function indice(){const l=list().reverse();dialog({title:'Todas as páginas',body:(l.map(d=>{const r=ent(d),f=FIG.find(x=>x[0]===r.s);return '<div class="lr" data-gd="'+d+'" tabindex="0"><span class="dgi" style="color:'+(f?f[2]:'var(--mut)')+'">'+icon(f?f[0]:'page')+'</span><span class="t trunc">'+cap(long(d))+'<small class="trunc">'+esc((r.a||[]).filter(Boolean).join(' · ')||r.t||'')+'</small></span></div>'}).join('')||'<p class="mut">Ainda não tem nada escrito. A primeira página é a de hoje.</p>')+'<div style="margin-top:16px">'+fd('Escrever em outro dia','<input id="dgd" type="date" max="'+today()+'">')+'</div>',
 onOpen:o=>{const ir=d=>{closeDialog();setTimeout(()=>goTo(d),230)};o.querySelectorAll('[data-gd]').forEach(e=>{e.onclick=()=>ir(e.dataset.gd);e.onkeydown=k=>{if(k.key==='Enter')ir(e.dataset.gd)}});o.querySelector('#dgd').onchange=e=>{const d=e.target.value;if(!/^\d{4}-\d\d-\d\d$/.test(d))return;if(d>today()){toast('Esse dia ainda não chegou.');return}if(d<'1950')return;fl.x=d;ir(d)}},foot:[{t:'Fechar',cls:'pri'}]})}
Object.assign(A,{'dg-vira':(el,e,d)=>vira(+d.n),'dg-go':(el,e,d)=>goTo(d.d),'dg-ind':indice,
 'dg-fig':el=>{const d=at();if(turn||d==='capa')return;const s=ent(d).s;openMenu(el,FIG.map(f=>({t:f[1],icon:f[0],ck:s===f[0],run:()=>{wr(d,{s:s===f[0]?'':f[0]});renderMain()}})),{right:true})},
 'dg-menu':el=>{const d=at(),l=list().filter(x=>x!==d),r=row(d);openMenu(el,[{t:'Reler uma página qualquer',icon:'spark',run:()=>l.length?goTo(l[Math.floor(Math.random()*l.length)]):toast('Quando tiver mais páginas, eu sorteio uma.')},{t:'Cor da capa',icon:'palette',k:'›',menu:()=>CAPAS.map(c=>({t:c[1],ck:c===capa(),run:()=>{S.settings.diario=Object.assign({},S.settings.diario,{cor:c[0]});S.settings.updatedAt=NOW();save();if(at()!=='capa')goTo('capa');else renderMain()}}))},
  ...(d!=='capa'&&full(r)?['-',{t:'Arrancar esta página',icon:'trash',dan:true,run:()=>{r.deletedAt=NOW();touch(r);save();if(fl.x===d)fl.x=null;fl.at=today();renderMain();toast('Página arrancada',()=>{const x=row(d);if(x){delete x.deletedAt;touch(x);save();fl.at=d;renderMain()}})}}]:[])],{right:true})}});
return{list,ent}})();
