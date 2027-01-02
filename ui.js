/* LiDesigner — estrutura da interface: navegação, menus, janelas, busca e arrastar. */
"use strict";
const UI={view:'inicio',pageId:null,boardId:null,baseId:null,theme:null,cal:new Date(),pick:todayStr(),bv:{},bq:{},pq:'',tq:'',session:null,showDone:false};
const VIEWS={},AFTER={},A={};
const isMob=()=>innerWidth<=900,coarse=()=>matchMedia('(pointer:coarse)').matches;
const NOW=()=>new Date().toISOString();

/* ---------- avisos ---------- */
function toast(msg,undo){const t=$('#toast');if(!t)return;t.innerHTML='<span>'+esc(msg)+'</span>'+(undo?'<button>Desfazer</button>':'');
 if(undo)t.querySelector('button').onclick=()=>{t.classList.remove('show');undo()};
 t.hidden=false;requestAnimationFrame(()=>t.classList.add('show'));clearTimeout(t._h);t._h=setTimeout(()=>t.classList.remove('show'),undo?6000:2600)}

/* ---------- menu (vira folha no celular) ---------- */
let menuItems=[],menuOpts={};
function closeMenu(swap){const m=$('#menu');if(!m||m.hidden)return;if(!swap){const g=m.cloneNode(true),t=m.scrollTop;g.removeAttribute('id');g.className='mgo'+(m.classList.contains('sheet')?' sheet':'');g.setAttribute('aria-hidden','true');g.inert=true;g.querySelectorAll('[id]').forEach(x=>x.removeAttribute('id'));m.after(g);g.scrollTop=t;setTimeout(()=>g.remove(),180)}m.hidden=true;m.className='';m.innerHTML='';m.removeAttribute('style');document.body.classList.remove('menu-sheet');const f=menuOpts.onClose;menuOpts={};if(f)f()}
function menuHtml(items){menuItems=items.filter(Boolean);return menuItems.map((x,i)=>x==='-'?'<div class="ms"></div>':x.head?'<div class="mh">'+esc(x.head)+'</div>':x.html?x.html:
 '<button class="mi'+(x.dan?' dan':'')+(x.on?' on':'')+'" data-mi="'+i+'">'+(x.pi!==undefined?'<span class="pi">'+pageIcon(x.pi)+'</span>':x.dot?'<i class="dot" style="background:'+x.dot+'"></i>':x.icon?icon(x.icon):'')+'<span class="t trunc">'+(x.lh||esc(x.t))+(x.sub?'<small class="trunc">'+esc(x.sub)+'</small>':'')+'</span>'+(x.k?'<span class="k">'+esc(x.k)+'</span>':'')+(x.ck?icon('check','ckm'):'')+'</button>').join('')}
/* aviso antigo não fica por cima do que acabou de abrir */
const semAviso=()=>{const t=$('#toast');if(t)t.classList.remove('show')};
function openMenu(at,items,opts){semAviso();if(at&&at.getBoundingClientRect){const q=at.getBoundingClientRect(),z={left:q.left,right:q.right,top:q.top,bottom:q.bottom};at={getBoundingClientRect:()=>z}}closeMenu(true);opts=opts||{};menuOpts=opts;const m=$('#menu');
 m.innerHTML=typeof items==='string'?items:menuHtml(items);m.hidden=false;
 if(isMob()&&opts.sheet!==false){m.className='sheet';document.body.classList.add('menu-sheet');if(opts.onOpen)opts.onOpen(m);return m}
 if(opts.w)m.style.width=opts.w+'px';if(opts.mw)m.style.maxWidth=opts.mw+'px';placeMenu(at,opts);if(opts.onOpen)opts.onOpen(m);
 if(!opts.keep){const f=m.querySelector('input,.mi');if(f)f.focus({preventScroll:true})}return m}
function placeMenu(at,opts){const m=$('#menu'),r=at&&at.getBoundingClientRect?at.getBoundingClientRect():{left:at.x,right:at.x,top:at.y,bottom:at.y};
 const w=m.offsetWidth,h=m.offsetHeight,vh=(window.visualViewport||{}).height||innerHeight;
 let x=opts&&opts.right?r.right-w:r.left,y=r.bottom+5;if(y+h>vh-8)y=r.top-h-5>8?r.top-h-5:Math.max(8,vh-h-8);
 m.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';m.style.top=y+'px'}
document.addEventListener('pointerdown',e=>{const m=$('#menu');if(!m.hidden&&!m.contains(e.target)){closeMenu();if(e.target.id==='mscrim'){e.preventDefault();UI.eat=Date.now()}}},true);
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-mi]');if(!b)return;e.stopPropagation();const x=menuItems[+b.dataset.mi];if(!x)return;const r=b.getBoundingClientRect();
 if(x.menu){openMenu(b,typeof x.menu==='function'?x.menu():x.menu);return}if(!x.keep)closeMenu();if(x.run)x.run(b,r)},true);
/* lista com busca dentro do menu */
/* ---------- cor de qualquer categoria ----------
   settings.catColors = {'lugar:bares':'roxo', 'tema:…', 'tag:…', 'compra:…', 'noticia:…'}. Bases e categorias das finanças guardam a cor nelas mesmas. */
const corK=(k,n)=>k+':'+normTxt(n),corDe=(k,n)=>(S.settings.catColors||{})[corK(k,n)]||'';
function corPoe(k,n,c){const o=Object.assign({},S.settings.catColors);c?o[corK(k,n)]=c:delete o[corK(k,n)];S.settings.catColors=o;S.settings.updatedAt=NOW()}
/* cor pronta para usar em style="…": --k é a letra, --kb o fundo */
const corVar=c=>{const p=c&&pastel(c);return p?'--k:'+p[0]+';--kb:'+p[1]:''},corChip=c=>{const v=corVar(c);return v?' cor" style="'+v:''};
function corPick(at,cur,cb){openMenu(at,'<div class="mh">Cor</div><div class="sws">'+Object.keys(PASTEL).map(c=>'<button type="button" data-cor="'+c+'" class="'+(cur===c?'on':'')+'" style="background:'+pastel(c)[1]+';color:'+pastel(c)[0]+'" aria-label="'+c+'" aria-pressed="'+(cur===c)+'">'+(cur===c?icon('check'):'A')+'</button>').join('')+'</div>'+(cur?'<button type="button" class="corx" data-cor="">Tirar a cor</button>':''),{w:250,onOpen:m=>m.querySelectorAll('[data-cor]').forEach(x=>x.onclick=()=>{closeMenu();cb(x.dataset.cor)})})}
const corMenu=(at,k,n,cb)=>corPick(at,corDe(k,n),c=>{corPoe(k,n,c);save();(cb||render)(c)});
const corBol=(c,attr,nome)=>'<button type="button" class="cdot'+(c?' tem':'')+'" '+attr+' style="'+corVar(c)+'" aria-label="Cor de '+esc(nome)+'"></button>';
A['cor-cat']=(el,e,d)=>corMenu(el,d.k,d.n);
function pickMenu(at,getItems,opts){opts=opts||{};const html='<div style="padding:4px 4px 6px"><input id="pk" placeholder="'+esc(opts.ph||'Buscar…')+'" autocomplete="off"></div><div id="pkl"></div>';
 openMenu(at,html,{w:300,onClose:opts.onClose,onOpen:m=>{const inp=m.querySelector('#pk');const draw=()=>{m.querySelector('#pkl').innerHTML=menuHtml(getItems(inp.value.trim()).slice(0,60))||'<p class="none" style="padding:8px">Nada encontrado.</p>'};
  inp.oninput=draw;inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();const f=m.querySelector('[data-mi]');if(f)f.click()}};draw();setTimeout(()=>inp.focus(),30)}})}

/* listas de escolha: o <select> continua guardando o valor, mas quem abre é o menu do app */
let selShut=null,selShutAt=0;
function openSelect(s){if(s.disabled||s===selShut&&Date.now()-selShutAt<300)return;const l=[...s.options],w=Math.round(s.getBoundingClientRect().width),
  set=o=>()=>{s.focus({preventScroll:true});if(s.value===o.value)return;s.value=o.value;s.dispatchEvent(new Event('input',{bubbles:true}));s.dispatchEvent(new Event('change',{bubbles:true}))},
  it=o=>({t:o.textContent.replace(/^\+ /,''),dot:o.dataset.dot,icon:o.value==='__new'?'plus':undefined,ck:o.selected&&o.value!=='__new',run:set(o)}),shut=()=>{s.classList.remove('open');s.setAttribute('aria-expanded','false');selShut=s;selShutAt=Date.now()};
 if(l.length>14)pickMenu(s,q=>l.filter(o=>normTxt(o.textContent).includes(normTxt(q))).map(it),{onClose:shut});
 else openMenu(s,l.map(it),{w:Math.max(w,180),mw:Math.max(w,180),onClose:shut});
 s.classList.add('open');s.setAttribute('aria-expanded','true');const m=$('#menu'),on=m.querySelector('.ckm');if(on&&l.length<=14){const b=on.closest('.mi');b.scrollIntoView({block:'nearest'});if(!coarse())b.focus({preventScroll:true})}}
{const of=e=>e.target.closest&&e.target.closest('select:not([multiple])');let tx=0,ty=0;
 document.addEventListener('mousedown',e=>{const s=of(e);if(!s)return;e.preventDefault();if(!e.button)openSelect(s)});
 document.addEventListener('touchstart',e=>{tx=e.touches[0].clientX;ty=e.touches[0].clientY},{passive:true});
 document.addEventListener('touchend',e=>{const s=of(e),t=e.changedTouches[0];if(!s||Math.hypot(t.clientX-tx,t.clientY-ty)>9)return;e.preventDefault();openSelect(s)},{passive:false});
 document.addEventListener('keydown',e=>{const s=of(e);if(!s||e.ctrlKey||e.metaKey||!['Enter',' ','ArrowDown','ArrowUp'].includes(e.key))return;e.preventDefault();e.stopPropagation();openSelect(s)},true)}

/* ---------- janelas ---------- */
let dlgOpts=null;
function closeDialog(){const o=$('#modal-root .ov');if(!o||o.classList.contains('bye'))return;const f=dlgOpts&&dlgOpts.onClose;dlgOpts=null;o.classList.add('bye');setTimeout(()=>o.remove(),200);if(f)f()}
function dialog(o){semAviso();$('#modal-root').innerHTML='';closeMenu();dlgOpts=o;const foot=o.foot||[];
 $('#modal-root').innerHTML='<div class="ov"><div class="dl'+(o.lg?' lg':'')+' '+(o.cls||'')+'" role="dialog" aria-modal="true" aria-label="'+esc(o.title||'')+'">'+
  (o.raw||'<header><h2>'+esc(o.title)+'</h2><button class="ib" data-a="dlg-close" aria-label="Fechar">'+icon('x')+'</button></header><div class="bd">'+o.body+'</div>'+
  (foot.length?'<footer>'+foot.map((b,i)=>'<button class="btn '+(b.cls||'')+(b.left?' l':'')+'" data-f="'+i+'">'+esc(b.t)+'</button>').join('')+'</footer>':''))+'</div></div>';
 const ov=$('#modal-root .ov'),fire=i=>{if(foot[i].run&&foot[i].run(ov)===false)return;if(dlgOpts===o)closeDialog()};
 ov.addEventListener('pointerdown',e=>{if(e.target===ov)closeDialog()});
 ov.querySelectorAll('[data-f]').forEach(b=>b.onclick=()=>fire(+b.dataset.f));
 ov.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('input:not([type=checkbox])')&&!o.raw){const i=foot.findIndex(b=>/pri/.test(b.cls||''));if(i>=0){e.preventDefault();fire(i)}}});
 if(o.onOpen)o.onOpen(ov);const f=ov.querySelector('[autofocus]')||(!coarse()&&ov.querySelector('.bd input,.bd textarea'));if(f){f.focus({preventScroll:true});if(f.select&&f.type!=='date')f.select()}return ov}
A['dlg-close']=closeDialog;
const ask=(title,msg,label,run)=>dialog({title,body:'<p class="mut" style="padding-bottom:4px">'+esc(msg)+'</p>',foot:[{t:'Cancelar'},{t:label,cls:'dan',run}]});
const askText=(title,label,val,run,ok)=>dialog({title,body:fd(label,'<input id="ask" value="'+esc(val||'')+'">'),foot:[{t:'Cancelar'},{t:ok||'Salvar',cls:'pri',run:()=>{const v=$('#ask').value.trim();if(!v)return false;run(v)}}]});
function fd(label,inner){return '<div class="fd"><label>'+label+'</label>'+inner+'</div>'}
const opts=(list,cur)=>list.map(o=>'<option value="'+esc(o[0])+'"'+(same(o[0],cur==null?'':cur)?' selected':'')+'>'+esc(o[1])+'</option>').join('');
const ib=(a,ic,label,extra)=>'<button class="ib" data-a="'+a+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" '+(extra||'')+'>'+icon(ic)+'</button>';
const empty=(ic,t,s,btn)=>'<div class="empty">'+icon(ic)+'<b>'+esc(t)+'</b>'+esc(s||'')+(btn?'<br>'+btn:'')+'</div>';

/* ---------- navegação ---------- */
const TITLES={inicio:'Início',caixa:'Caixa de entrada',calendario:'Calendário',tarefas:'Planner',estudos:'Estudos',metas:'12 Semanas',noticias:'Novidades',dia:'Página do dia',email:'E-mail',livros:'Livros',filmes:'Filmes e séries',lugares:'Lugares',compras:'Compras',alimentacao:'Alimentação',gratidao:'Gratidão',foco:'Foco',financas:'Finanças',cofre:'Cofre',revisoes:'Revisões',sessao:'Revisões',notas:'Páginas',bases:'Bases',quadros:'Quadros',grafo:'Mapa',temas:'Temas',lixeira:'Lixeira',config:'Configurações'};
const NICON={inicio:'home',caixa:'inbox',calendario:'cal',tarefas:'task',estudos:'grad',metas:'goal',noticias:'news',email:'mail',livros:'book',filmes:'film',lugares:'local',compras:'cart',alimentacao:'food',gratidao:'flower',foco:'cat',financas:'wallet',cofre:'lock',notas:'page',quadros:'board',grafo:'graph',temas:'tag',lixeira:'trash',config:'gear'};
const IDKEY={dia:'diaK',pagina:'pageId',bases:'baseId',quadro:'boardId',tema:'theme',compras:'shopId',estudos:'estId'};
function hashOf(){const k=IDKEY[UI.view];return '#v='+UI.view+(k&&UI[k]!=null?'&id='+encodeURIComponent(UI[k]):'')}
function readHash(){const m=location.hash.match(/^#v=([a-z]+)(?:&id=(.*))?$/);if(!m)return false;const rv=m[1]==='sessao'||m[1]==='revisoes',v=rv?'estudos':m[1];if(rv&&typeof Estudos!=='undefined')Estudos.aba('revisoes');UI.view=v;if(IDKEY[v])UI[IDKEY[v]]=m[2]?decodeURIComponent(m[2]).split(v==='estudos'?'~':'\n')[0]:null;return true}
let depth=0;
function go(view,id,o){o=o||{};if(view==='revisoes'){Estudos.aba('revisoes');view='estudos';id=null}closeMenu();closeDialog();document.body.classList.remove('side-open');flushEditor();markPlace();
 const before=hashOf();UI.view=view;if(IDKEY[view]&&id!==undefined)UI[IDKEY[view]]=id;else if(view==='estudos')UI.estId=null;const h=hashOf();
 if(h!==before||o.force){if(o.replace)history.replaceState(null,'',location.pathname+location.search+h);else{history.pushState(null,'',location.pathname+location.search+h);depth++}}
 render();$('#main').scrollTop=0}
window.addEventListener('popstate',()=>{const ft=document.querySelector('.fmft');if(ft){ft.fecha();history.pushState(null,'',location.pathname+location.search+hashOf());return}if(document.querySelector('.ov:not(.bye)')||!$('#menu').hidden||document.body.classList.contains('side-open')){closeMenu();closeDialog();document.body.classList.remove('side-open');history.pushState(null,'',location.pathname+location.search+hashOf());return}
 depth=Math.max(0,depth-1);flushEditor();if(readHash()){render();toPlace()}});
function openPage(id){if(/^livro:/.test(id))return Livros.open(String(id).slice(6));if(/^filme:/.test(id))return Filmes.open(String(id).slice(6));const it=itemById(id);if(!it)return toast('Página não encontrada.');if(isDeleted(it))return toast('Esta página está na lixeira.');
 try{const k='ld-recent:'+(currentOwnerId||'guest'),l=[String(id),...JSON.parse(localStorage.getItem(k)||'[]').filter(x=>x!==String(id))].slice(0,14);localStorage.setItem(k,JSON.stringify(l))}catch(e){}
 go('pagina',id)}
const NAVKEY=()=>LS_KEY+':nav:'+(currentOwnerId?'user-'+currentOwnerId:'guest');
function persistNav(){try{localStorage.setItem(NAVKEY(),JSON.stringify({view:UI.view==='sessao'?'estudos':UI.view,pageId:UI.pageId,boardId:UI.boardId,theme:UI.theme,baseId:UI.baseId}));savePlace()}catch(e){}}
/* Lugar exato: rolagem, mês do calendário, abas, buscas e filtros. A aba do navegador
   lembra o seu; ao reabrir o app vale o último, por até 12 horas. */
const PLACE={},PKEYS=['bv','bq','bqo','tq','pq','psort','showDone','wk'];
const placeKey=()=>hashOf()+(UI.view==='financas'&&window.Fin?'/'+Fin.place().tab:'');
function markPlace(){const m=$('#main');if(!m)return;const k=placeKey();delete PLACE[k];PLACE[k]=[Math.round(m.scrollTop),[...m.querySelectorAll('[data-keep]')].filter(x=>x.scrollLeft||x.scrollTop).map(x=>[x.dataset.keep,x.scrollLeft,x.scrollTop])];const l=Object.keys(PLACE);if(l.length>30)delete PLACE[l[0]]}
function savePlace(){if(!savePlace.on)return;markPlace();const o={at:Date.now(),scroll:PLACE,cal:+UI.cal,pick:UI.pick,fin:window.Fin&&Fin.place()};PKEYS.forEach(k=>o[k]=UI[k]);const s=JSON.stringify(o);try{sessionStorage.setItem(NAVKEY()+':lugar',s)}catch(e){}try{localStorage.setItem(NAVKEY()+':lugar',s)}catch(e){}}
function toPlace(){const p=PLACE[placeKey()],m=$('#main');if(!p)return;m.scrollTop=p[0];p[1].forEach(([k,l,t])=>{const e=[...m.querySelectorAll('[data-keep]')].find(x=>x.dataset.keep===k);if(e){e.scrollLeft=l;e.scrollTop=t}})}
function readPlace(){let o=null;try{o=JSON.parse(sessionStorage.getItem(NAVKEY()+':lugar')||localStorage.getItem(NAVKEY()+':lugar')||'null')}catch(e){}
 if(!o||Date.now()-o.at>432e5)return;Object.assign(PLACE,o.scroll);PKEYS.forEach(k=>{if(o[k]!==undefined&&o[k]!==null)UI[k]=o[k]});if(o.cal)UI.cal=new Date(o.cal);if(o.pick)UI.pick=o.pick;if(o.fin)Fin.place(o.fin)}
/* depois do primeiro desenho: imagens e dados da nuvem ainda mudam a altura, então confere de novo até a pessoa mexer */
function landPlace(){const k=placeKey(),p=PLACE[k]&&JSON.parse(JSON.stringify(PLACE[k])),ev=['pointerdown','wheel','touchstart','keydown'];let mine=true;const stop=()=>{mine=false;ev.forEach(e=>removeEventListener(e,stop,true))};ev.forEach(e=>addEventListener(e,stop,true));
 const go1=()=>{if(mine&&p&&placeKey()===k){PLACE[k]=p;toPlace()}};go1();[80,350,1200,3000].forEach(t=>setTimeout(go1,t));setTimeout(()=>{stop();savePlace.on=true},3100);ev.forEach(e=>addEventListener(e,()=>savePlace.on=true,{once:true,capture:true}))}
{let t;document.addEventListener('scroll',()=>{clearTimeout(t);t=setTimeout(savePlace,250)},true);addEventListener('pagehide',savePlace);document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')savePlace()})}
function restoreNav(){try{const r=JSON.parse(localStorage.getItem(NAVKEY())||'null');if(r&&(VIEWS[r.view]||r.view==='pagina'))Object.assign(UI,r)}catch(e){}}
function onOwnerChanged(){UI.pageId=UI.boardId=UI.baseId=UI.theme=null;UI.view='inicio';UI.session=null;if(!readHash())restoreNav();closeDialog();closeMenu();if(window.Cofre)Cofre.lock(true);if(window.Fin)Fin.load();applyTheme();render();setTimeout(()=>Backups.daily(),4000)}

/* ---------- desenhar ---------- */
let lastKey='',cache={};
function put(sel,html){if(cache[sel]===html)return false;cache[sel]=html;const e=$(sel),o=e.querySelector('.sscroll'),y=o?o.scrollTop:0;e.innerHTML=html;if(y)e.querySelector('.sscroll').scrollTop=y;/* a barra lateral fica onde estava */return true}
function render(){applyTheme();document.body.dataset.view=UI.view;const mt=document.querySelector('meta[name=theme-color]');if(mt)mt.content=document.documentElement.dataset.theme==='dark'?'#191919':'#ffffff';
 renderSide();renderTop();renderMain();persistNav()}
function renderMain(){const m=$('#main'),v=VIEWS[UI.view]?UI.view:'inicio',key=hashOf(),st=m.scrollTop,scr=[...m.querySelectorAll('[data-keep]')].map(x=>[x.dataset.keep,x.scrollLeft,x.scrollTop]);
 let html;try{html=VIEWS[v]()}catch(err){console.error(err);html='<div class="pad">'+empty('page','Não consegui abrir esta tela','Seus dados continuam salvos. Volte ao Início e tente de novo.','<button class="btn pri" data-a="nav" data-v="inicio">Ir para o Início</button>')+'</div>'}
 m.innerHTML=html;pendingRender=false;
 if(key!==lastKey){lastKey=key;m.classList.remove('enter');void m.offsetWidth;m.classList.add('enter')}else{m.classList.remove('enter');m.scrollTop=st;scr.forEach(([k,l,t])=>{const e=m.querySelector('[data-keep="'+k+'"]');if(e){e.scrollLeft=l;e.scrollTop=t}})}
 if(AFTER[v])AFTER[v](m)}
/* Dados novos vindos da nuvem: nunca tira o cursor de quem está escrevendo. */
let pendingRender=false;
function busy(){const a=document.activeElement;return !!(a&&$('#main').contains(a)&&(a.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)))||document.body.classList.contains('dragging')||UI.view==='quadro'&&UI.boardBusy}
function renderExternal(){if(busy()||UI.mouse){setTimeout(latePaint,400);pendingRender=true;if(!UI.mouse)renderSide();return}render()}
function latePaint(){if(!pendingRender||busy())return;if(UI.mouse||!$('#menu').hidden){setTimeout(latePaint,150);return}render()}
document.addEventListener('focusout',()=>setTimeout(latePaint,120));

const OPEN={get(k,d){try{const o=JSON.parse(localStorage.getItem('ld-open')||'{}');return k in o?o[k]:d}catch(e){return d}},flip(k,d){try{const o=JSON.parse(localStorage.getItem('ld-open')||'{}');o[k]=!(k in o?o[k]:d);localStorage.setItem('ld-open',JSON.stringify(o))}catch(e){}}};
const byTitle=(a,b)=>String(a.title||'').localeCompare(String(b.title||''),'pt-BR',{numeric:true});
function node(it,d,kids,seen){const id=String(it.id);if(seen.has(id)||d>7)return '';seen=new Set(seen).add(id);const ch=kids.get(id)||[],k='p:'+id,open=OPEN.get(k,false);
 return '<div class="si node'+(UI.view==='pagina'&&same(UI.pageId,id)?' on':'')+'" style="--d:'+d+'" data-a="page" data-id="'+esc(id)+'" data-ctx="page" data-drag="item:'+esc(id)+'" data-drop="node:'+esc(id)+'">'+
  '<button class="tw'+(open?' open':'')+'" data-a="side-flip" data-k="'+esc(k)+'" aria-label="Abrir subpáginas"'+(ch.length?'':' style="visibility:hidden"')+'>'+icon('chevR')+'</button><span class="pi">'+pageIcon(it.icon)+'</span><span class="trunc">'+esc(it.title||'Sem título')+'</span>'+
  '<span class="na">'+ib('page-menu','dots','Ações','data-id="'+esc(id)+'"')+ib('new-page','plus','Nova subpágina','data-parent="'+esc(id)+'"')+'</span></div>'+(open?ch.map(c=>node(c,d+1,kids,seen)).join(''):'')}
/* Páginas, Favoritas e Bases também podem ser lista, quadrados ou retângulos (settings.side.gv). Sem escolha, seguem a barra; as bases ficam em lista, porque abrem os itens ali mesmo */
const grpView=k=>{const s=S.settings.side||{};return (s.gv||{})[k]||(k==='g:bas'?'lista':s.view||'lista')},grpBtn=k=>ib('sgrp-menu','sliders','Lista, quadrados ou retângulos','data-id="'+k+'"');
A['sgrp-menu']=(el,e,d)=>{const s=S.settings.side||{},c=(s.gv||{})[d.id],set=v=>{const g=Object.assign({},s.gv);v?g[d.id]=v:delete g[d.id];sideSet({gv:g})};openMenu(el,[{head:'Mostrar '+SGRP[d.id].toLowerCase()+' como'},...SVIEW.map(x=>({t:x[1],icon:x[2],ck:c?c===x[0]:d.id==='g:bas'&&x[0]==='lista',run:()=>set(x[0])})),...(d.id==='g:bas'?[]:['-',{t:'Igual à barra',ck:!c,run:()=>set(null)}]),'-',{t:'Esconder '+SGRP[d.id].toLowerCase()+' da barra',icon:'eyeoff',run:()=>{const h=new Set(s.hide||[]);h.add(d.id);sideSet({hide:[...h]});toast(SGRP[d.id]+' saiu da barra',()=>{const x=new Set((S.settings.side||{}).hide||[]);x.delete(d.id);sideSet({hide:[...x]})})}},{t:'Escolher o que aparece',icon:'eye',run:()=>sideShow()}])};
function group(key,label,body,add,def){const open=OPEN.get('s:'+key,def!==false),gb=grpBtn('g:'+key);let pre='';if(add&&add.startsWith(gb)){pre=gb;add=add.slice(gb.length)}return '<div class="sgroup"><div class="shead'+(pre?' shl':'')+'">'+pre+'<button data-a="side-flip" data-k="s:'+key+'" data-d="'+(def!==false?1:'')+'" aria-expanded="'+open+'">'+esc(label)+'</button>'+(add||'')+'</div>'+(open?'<div class="gbox sv-'+grpView('g:'+key)+'">'+body+'</div>':'')+'</div>'}
/* ---------- barra lateral do jeito da pessoa ---------- */
/* settings.side = {view, tree, hide}. Em tree cada nó é uma tela ('livros'), uma página ('p:id'), uma base ('b:id'), um grupo fixo ('g:pag') ou uma pasta {id,name,view,items} */
const SVIEW=[['lista','Lista','list'],['quadros','Quadrados','board'],['blocos','Retângulos','panel']],SGRP={'g:fav':'Favoritas','g:pag':'Páginas','g:bas':'Bases'},SVIEWS=()=>Object.keys(NICON);
const sideDef=()=>['inicio','caixa','calendario','tarefas','estudos','metas','notas','foco','temas','noticias','email','livros','filmes','lugares','compras','alimentacao','gratidao','financas','cofre','g:fav','g:pag','g:bas',{id:'mais',name:'Mais',items:['quadros','grafo','lixeira','config']}];
function sideOk(k){if(typeof k!=='string')return false;if(k.startsWith('p:')){const x=itemById(k.slice(2));return !!x&&!isDeleted(x)}if(k.startsWith('b:'))return !!baseById(k.slice(2));return !!SGRP[k]||SVIEWS().includes(k)}
function sideTree(){const s=S.settings.side||{},seen=new Set(),one=k=>sideOk(k)&&!seen.has(k)&&!!seen.add(k),t=(Array.isArray(s.tree)?s.tree:sideDef()).map(n=>n&&n.id?Object.assign({},n,{items:(n.items||[]).filter(k=>!SGRP[k]&&one(k))}):one(n)?n:null).filter(Boolean);
 /* tela nova do app entra sozinha, antes dos grupos */
 const miss=[...SVIEWS(),...Object.keys(SGRP)].filter(k=>!seen.has(k)),i=t.findIndex(n=>SGRP[n]||n.id);t.splice(i<0?t.length:i,0,...miss);return t}
const sideSet=o=>{S.settings.side=Object.assign({},S.settings.side,o);S.settings.updatedAt=NOW();save();cache['#sidebar']=null;renderSide()};
const sideName=k=>k.startsWith('p:')?itemById(k.slice(2)).title||'Sem título':k.startsWith('b:')?baseById(k.slice(2)).name:SGRP[k]||(k==='grafo'?'Mapa':TITLES[k]),sideIcon=k=>k.startsWith('p:')?{pi:itemById(k.slice(2)).icon||null}:{icon:k.startsWith('b:')?'base':SGRP[k]?'folder':NICON[k]};
/* tira k de onde está; f é a pasta de destino, ou nada para a barra */
function sidePut(k,f){const t=sideTree().map(n=>n.id?Object.assign({},n,{items:n.items.filter(x=>x!==k)}):n).filter(n=>n!==k),d=f&&t.find(n=>n.id===f);if(d)d.items.push(k);else if(!/^[pb]:/.test(k)){const i=t.findIndex(n=>SGRP[n]||n.id);t.splice(i<0?t.length:i,0,k)}sideSet({tree:t})}
function sideHtml(nav,grp){const s=S.settings.side||{},v=s.view||'lista',hid=new Set(s.hide||[]),
  item=k=>hid.has(k)?'':/^[pb]:/.test(k)?'<button class="si'+(k[0]==='p'&&UI.view==='pagina'&&same(UI.pageId,k.slice(2))||k[0]==='b'&&UI.view==='bases'&&same(UI.baseId,k.slice(2))?' on':'')+'" data-a="'+(k[0]==='p'?'page':'base')+'" data-id="'+esc(k.slice(2))+'" data-n="'+esc(k)+'" data-ctx="snav"><span class="pi">'+(k[0]==='p'?pageIcon(itemById(k.slice(2)).icon):icon('base'))+'</span><span class="trunc">'+esc(sideName(k))+'</span></button>':
   nav(k,k==='caixa'?grp.caixa:k==='tarefas'?grp.tarefas:k==='estudos'?grp.revisoes:0).replace('<button ','<button data-n="'+k+'" data-ctx="snav" title="'+esc(sideName(k))+'" ');
 return '<div class="sroot sv-'+v+'" data-box="">'+sideTree().map(n=>{if(!n.id)return SGRP[n]?hid.has(n)||!grp[n]?'':n==='g:pag'&&sideMini()?'<div class="sgroup" data-n="g:pag">'+nav('notas')+'</div>':grp[n].replace('<div class="sgroup"','<div class="sgroup" data-n="'+n+'"'):item(n);
  const open=OPEN.get('s:'+n.id,true),h=n.items.map(item).join('');return '<div class="sgroup sfold" data-n="f:'+esc(n.id)+'" data-drop="sfold:'+esc(n.id)+'"><div class="shead"><button data-a="side-flip" data-k="s:'+esc(n.id)+'" data-d="1" aria-expanded="'+open+'">'+icon('folder')+'<span class="trunc">'+esc(n.name)+'</span></button>'+ib('sfold-menu','dots','Opções da pasta','data-id="'+esc(n.id)+'"')+'</div>'+(open?'<div class="sbox sv-'+(n.view||v)+'" data-box="'+esc(n.id)+'">'+h+'</div>'+(h?'':'<p class="shint">Arraste itens para cá</p>'):'')+'</div>'}).join('')+'</div>'}
function sideHide(v){document.body.classList.toggle('side-closed',v);try{localStorage.setItem('ld-side',v?'1':'')}catch(e){}renderTop()}
const newFold=k=>askText('Nova pasta','Nome','',n=>{const id='f'+uid(),t=sideTree(),i=t.findIndex(x=>SGRP[x]||x.id);t.splice(i<0?t.length:i,0,{id,name:n.slice(0,40),items:[]});sideSet({tree:t});if(k)sidePut(k,id)},'Criar');
Object.assign(A,{'side-edit':el=>{const s=S.settings.side||{};openMenu(el,[{head:'Mostrar como'},...SVIEW.map(x=>({t:x[1],icon:x[2],ck:(s.view||'lista')===x[0],run:()=>sideSet({view:x[0]})})),'-',{t:'Nova pasta',icon:'folder',run:()=>newFold()},{t:'Escolher o que aparece',icon:'eye',run:()=>sideShow()},!isMob()&&{t:'Esconder a barra inteira',icon:'eyeoff',run:()=>sideHide(true)},{t:'Voltar ao padrão',icon:'refresh',run:()=>{const old=S.settings.side;sideSet({view:'lista',tree:null,hide:[],gv:{}});toast('Barra no padrão',()=>sideSet(old||{}))}},'-',{html:'<p class="shint">Para mudar a ordem ou guardar em uma pasta, arraste os itens. No celular, segure o dedo antes.</p>'}])},
 'snav-menu':(at,e,d)=>{const k=d.n,t=sideTree(),cur=t.find(n=>n.id&&n.items.includes(k)),l=t.filter(n=>n.id&&n!==cur);openMenu(at,[{head:l.length?'Mover para':'Pasta'},...l.map(n=>({t:n.name,icon:'folder',run:()=>sidePut(k,n.id)})),{t:'Nova pasta',icon:'plus',run:()=>newFold(k)},'-',cur&&{t:'Tirar da pasta',icon:'x',run:()=>sidePut(k)},!/^[pb]:/.test(k)&&k!=='config'&&{t:'Esconder da barra',icon:'eyeoff',run:()=>{const o=(S.settings.side||{}).hide||[];sideSet({hide:[...o,k]});toast('Escondido da barra',()=>sideSet({hide:o}))}}])},
 'sfold-menu':(el,e,d)=>{const t=sideTree(),f=t.find(n=>n.id===d.id),up=p=>sideSet({tree:sideTree().map(n=>n.id===d.id?Object.assign({},n,p):n)});if(!f)return;openMenu(el,[{t:'Adicionar item',icon:'plus',run:()=>setTimeout(()=>pickMenu(el,q=>[...SVIEWS(),...S.bases.map(b=>'b:'+b.id),...liveItems().slice().sort(byTitle).map(i=>'p:'+i.id)].filter(k=>!f.items.includes(k)&&normTxt(sideName(k)).includes(normTxt(q))).map(k=>Object.assign({t:sideName(k),sub:k[1]!==':'?'':k[0]==='p'?'Página':'Base',run:()=>sidePut(k,d.id)},sideIcon(k)))),0)},{t:'Renomear',icon:'edit',run:()=>askText('Renomear pasta','Nome',f.name,n=>up({name:n.slice(0,40)}))},{head:'Mostrar como'},{t:'Igual à barra',ck:!f.view,run:()=>up({view:null})},...SVIEW.map(x=>({t:x[1],icon:x[2],ck:f.view===x[0],run:()=>up({view:x[0]})})),'-',
  {t:'Apagar pasta',icon:'trash',dan:true,sub:'Os itens voltam para a barra',run:()=>{const old=(S.settings.side||{}).tree||null,o=sideTree(),i=o.findIndex(n=>n.id===d.id);o.splice(i,1,...f.items.filter(k=>!/^[pb]:/.test(k)));sideSet({tree:o});toast('Pasta apagada',()=>sideSet({tree:old}))}}],{right:true})}});
function sideShow(){const ks=()=>sideTree().flatMap(n=>n.id?n.items:[n]).filter(k=>!/^[pb]:/.test(k)&&k!=='config'),draw=()=>{const h=(S.settings.side||{}).hide||[];return ks().map(k=>'<div class="sline"><span class="t">'+sideName(k)+'</span><button type="button" class="sw'+(h.includes(k)?'':' on')+'" data-h="'+k+'" role="switch" aria-checked="'+!h.includes(k)+'" aria-label="Mostrar '+sideName(k)+'"></button></div>').join('')};
 dialog({title:'O que aparece na barra',body:'<div id="ssh">'+draw()+'</div>',foot:[{t:'Pronto',cls:'pri'}],onOpen:o=>{const b=o.querySelector('#ssh');b.onclick=e=>{const x=e.target.closest('[data-h]');if(!x)return;const h=new Set((S.settings.side||{}).hide||[]),k=x.dataset.h;h.has(k)?h.delete(k):h.add(k);sideSet({hide:[...h]});b.innerHTML=draw()}}})}
/* arrastar na barra: a ordem nova é lida de volta do que ficou na tela; o que está escondido ou em pasta fechada continua onde estava */
document.addEventListener('pointerdown',e=>{const root=e.target.closest('.sroot');if(!root||e.target.closest('.ib'))return;const hd=e.target.closest('.shead'),el=hd?hd.parentNode:e.target.closest('.si[data-n]');if(!el||!el.dataset.n)return;const k=el.dataset.n,big=/^[fg]:/.test(k),re=()=>{cache['#sidebar']=null;renderSide()};
 dragSort(e,el,{scroll:root.parentNode,boxes:()=>big?[root]:[...root.querySelectorAll('.sbox'),root],into:big?null:y=>[...root.querySelectorAll('.sfold')].find(f=>{if(f.querySelector('.sbox')&&f.querySelector('.sbox').children.length)return false;const r=f.getBoundingClientRect();return y>r.top+5&&y<r.bottom-5}),cancel:re,hold:big?null:()=>A['snav-menu']({x:e.clientX,y:e.clientY},e,{n:k}),save:to=>{if(to)return sidePut(k,to.dataset.n.slice(2));
  const old=sideTree(),read=b=>[...b.children].map(z=>z.dataset.n).filter(Boolean),fold=id=>old.find(n=>n.id===id),keep=(l,was)=>{was.forEach((x,i)=>{const id=x.id?'f:'+x.id:x;if(id===k||l.includes(id))return;const pv=was.slice(0,i).reverse().map(y=>y.id?'f:'+y.id:y).find(y=>l.includes(y));l.splice(pv?l.indexOf(pv)+1:0,0,id)});return l};
  const nodes=keep(read(root),old).map(n=>{if(!n.startsWith('f:'))return n;const f=fold(n.slice(2)),b=[...root.querySelectorAll('.sbox')].find(z=>z.dataset.box===f.id);return Object.assign({},f,{items:b?keep(read(b),f.items):f.items.filter(x=>x!==k)})});sideSet({tree:nodes})}})});

/* largura da barra: fica neste aparelho. Abaixo de 150 ela vira só ícones (side-mini) */
const SW0=256,sideW=()=>{try{return Math.min(440,Math.max(190,+localStorage.getItem('ld-side-w')||SW0))}catch(e){return SW0}},sideMini=()=>!isMob()&&document.body.classList.contains('side-mini');
function sideSize(o){const b=document.body.classList;try{if(o&&o.w)localStorage.setItem('ld-side-w',Math.round(o.w));if(o&&'mini' in o)localStorage.setItem('ld-side-mini',o.mini?'1':'')}catch(e){}
 let m=o&&'mini' in o?o.mini:null;if(m==null)try{m=!!localStorage.getItem('ld-side-mini')}catch(e){m=false}const was=b.contains('side-mini');b.toggle('side-mini',m);document.documentElement.style.setProperty('--side',sideW()+'px');const g=$('#sgrip');if(g){g.setAttribute('aria-valuemin',60);g.setAttribute('aria-valuemax',440);g.setAttribute('aria-valuenow',m?60:sideW())}if(o&&was!==m){cache['#sidebar']=null;renderSide()}}
{const g=$('#sgrip');g.onpointerdown=e=>{if(e.button)return;e.preventDefault();const x0=e.clientX,w0=sideW();let on=false;g.setPointerCapture(e.pointerId);g.onpointermove=ev=>{if(!on&&Math.abs(ev.clientX-x0)<4)return;if(!on){on=true;document.body.classList.add('side-size')}ev.clientX<150?sideSize({mini:true}):sideSize({mini:false,w:Math.min(440,Math.max(190,ev.clientX))})};g.onpointerup=g.onpointercancel=()=>{g.onpointermove=g.onpointerup=g.onpointercancel=null;/* terminou em ícones: guarda a largura de antes, para o botão voltar a ela */if(on&&sideMini())sideSize({mini:true,w:w0});document.body.classList.remove('side-size')}};
 g.ondblclick=()=>sideSize({mini:false,w:SW0});g.onkeydown=e=>{const d=e.key==='ArrowRight'?20:e.key==='ArrowLeft'?-20:0;if(!d)return;e.preventDefault();if(sideMini()){if(d>0)sideSize({mini:false,w:190})}else if(sideW()+d<190)sideSize({mini:true});else sideSize({mini:false,w:sideW()+d})}}
function renderSide(){const live=liveItems(),kids=new Map();live.forEach(i=>{if(i.parentId!=null&&itemById(i.parentId)&&!isDeleted(itemById(i.parentId))){const k=String(i.parentId);(kids.get(k)||kids.set(k,[]).get(k)).push(i)}});
 kids.forEach(l=>l.sort(byTitle));const cur=UI.view==='sessao'?'estudos':UI.view,e0=new Set();
 const nav=(v,cnt,k)=>'<button class="si'+(cur===v?' on':'')+'" data-a="nav" data-v="'+v+'">'+icon(NICON[v])+'<span class="trunc">'+(v==='grafo'?'Mapa':TITLES[v])+'</span>'+(cnt?'<span class="cnt">'+cnt+'</span>':'')+(k?'<kbd>'+k+'</kbd>':'')+'</button>';
 const roots=live.filter(i=>!i.estMat&&!i.dia&&(i.baseId==null||i.baseId===''||!baseById(i.baseId))&&(i.parentId==null||!itemById(i.parentId)||isDeleted(itemById(i.parentId)))).sort(byTitle),fav=live.filter(i=>i.pinned).sort(byTitle),t0=todayStr();
 const late=liveTasks().filter(t=>t.status!=='completed'&&t.due&&String(t.due).slice(0,10)<=t0).length;
 put('#sidebar','<div class="row" style="gap:0"><button class="brand sp" data-a="nav" data-v="inicio" aria-label="LiDesigner, início"><i aria-hidden="true"><svg viewBox="575 444 782 1043" aria-hidden="true" style="height:100%;width:auto;display:block"><path fill="#A6A9AD" d="M632 444H1075L1357 726V1258H804V616Z"/><path fill="currentColor" d="M575 502L747 674V1315H1279L1107 1487H575Z"/></svg></i><b class="wmk" aria-hidden="true"></b></button>'+ib('side-edit','sliders','Organizar a barra')+ib('side','panel',sideMini()?'Expandir a barra':'Diminuir a barra')+'</div><button class="btn pri snew" data-a="side-new" title="Criar" aria-label="Criar" aria-haspopup="menu">'+icon('plus')+'<span>Criar</span></button>'+
  '<button class="si" data-a="search">'+icon('search')+'<span class="trunc">Buscar</span><kbd class="desk">Ctrl K</kbd></button>'+
  '<div class="sscroll">'+sideHtml(nav,{
  caixa:liveInbox().length,tarefas:late,revisoes:revLive().filter(s=>s.dueDate&&revDue(s)).length,
  'g:fav':fav.length?group('fav','Favoritas',fav.map(i=>node(i,0,kids,e0)).join(''),grpBtn('g:fav')):'',
  'g:pag':group('pag','Páginas',roots.slice(0,150).map(i=>node(i,0,kids,e0)).join('')+'<button class="si" data-a="new-page" style="color:var(--mut)">'+icon('plus')+'<span class="trunc">Nova página</span></button>',grpBtn('g:pag')+ib('nav','search','Ver todas as páginas','data-v="notas"')+ib('new-page','plus','Nova página')),
  'g:bas':group('bas','Bases',S.bases.map(b=>{const its=live.filter(i=>same(i.baseId,b.id)).sort(byTitle),k='b:'+b.id,o=OPEN.get(k,false);return '<div class="si node'+(cur==='bases'&&same(UI.baseId,b.id)?' on':'')+'" data-a="base" data-id="'+esc(b.id)+'"><button class="tw'+(o?' open':'')+'" data-a="side-flip" data-k="'+esc(k)+'" aria-label="Abrir itens">'+icon('chevR')+'</button><span class="pi'+corChip(b.color)+'">'+(b.icon&&!/^line:data/.test(b.icon)?pageIcon(b.icon):icon('base'))+'</span><span class="trunc">'+esc(b.name)+'</span><span class="na">'+ib('base-menu','dots','Ações','data-id="'+esc(b.id)+'"')+ib('base-new','plus','Novo item','data-id="'+esc(b.id)+'"')+'</span></div>'+(o?its.slice(0,40).map(i=>node(i,1,kids,e0)).join(''):'')}).join(''),grpBtn('g:bas')+ib('base-create','plus','Nova base'))})+'</div><div class="sfoot"><span id="cloud-slot"></span><span class="sp"></span><button class="ib'+(UI.sync?' spin':'')+'" id="rfb" data-a="refresh-all" aria-label="Atualizar" title="Atualizar">'+icon('sync')+'</button>'+ib('side-more','dots',UI.view==='pagina'?'Mais ações da página':'Mais opções')+'</div>');if(window.CloudAPI&&CloudAPI.mountBtn)CloudAPI.mountBtn();if(sideMini())$$('#sidebar .si').forEach(e=>{const t=e.querySelector('.trunc'),n=e.querySelector('.cnt');if(t)e.title=t.textContent+(n?' · '+n.textContent:'')});if(sideMini())$$('#sidebar .shead>button[data-a=side-flip]').forEach(e=>e.title=e.textContent)}
/* caminho: só o nome de onde ela está; tocando, aparece o caminho que ela fez até ali (ou as páginas-mãe), clicável */
const TRAIL=[];let trailOpen=false,trailAt='';
const here=()=>UI.view==='pagina'?['page',UI.pageId]:UI.view==='bases'?['base',UI.baseId]:UI.view==='quadro'?['quadro',UI.boardId]:UI.view==='tema'?['tema',UI.theme]:['nav',UI.view];
function trailPush(){const h=here(),k=h.join(':');if(k===trailAt)return;trailAt=k;trailOpen=false;const i=TRAIL.findIndex(x=>x.join(':')===k);if(i>=0)TRAIL.splice(i+1);else{TRAIL.push(h);if(TRAIL.length>12)TRAIL.shift()}}
const trailName=h=>{if(h[0]==='page'){const p=itemById(h[1]);return p&&!isDeleted(p)?[p.title||'Sem título',p.icon]:null}if(h[0]==='base'){const b=baseById(h[1]);return b?[b.name,null]:null}if(h[0]==='quadro'){const b=boardById(h[1]);return b?[b.name||'Quadro',null]:null}if(h[0]==='tema')return['@'+h[1],null];return TITLES[h[1]]?[TITLES[h[1]],null]:null};
let trBack=null,trT=0;
const trGo=h=>{const d={id:h[1],v:h[1]};if(h[0]==='page')A.page(null,null,d);else if(h[0]==='base')A.base(null,null,d);else if(h[0]==='quadro')A.board(null,null,d);else if(h[0]==='tema')A['theme-open'](null,null,d);else A.nav(null,null,d)};
A['crumb-go']=(el,e,d)=>{const h=JSON.parse(d.h),from=here(),n=trailName(from);trGo(h);if(n){trBack={h:from,n:n[0]};clearTimeout(trT);trT=setTimeout(()=>{trBack=null;cache['#topbar']=null;renderTop()},6000);cache['#topbar']=null;renderTop()}};
A['crumb-back']=()=>{const b=trBack;trBack=null;clearTimeout(trT);if(b)trGo(b.h)};
const trailAct=h=>'data-a="crumb-go" data-h="'+esc(JSON.stringify(h))+'"';const trailAct0=h=>h[0]==='page'?'data-a="page" data-id="'+esc(h[1])+'"':h[0]==='base'?'data-a="base" data-id="'+esc(h[1])+'"':h[0]==='quadro'?'data-a="board" data-id="'+esc(h[1])+'"':h[0]==='tema'?'data-a="theme-open" data-id="'+esc(h[1])+'"':'data-a="nav" data-v="'+esc(h[1])+'"';
A['crumb-path']=()=>{trailOpen=!trailOpen;cache['#topbar']=null;renderTop()};
function crumbs(){trailPush();const c=crumbs0(),last=c[c.length-1];if(!last)return '';
 if(trBack&&!trailOpen)return '<div class="crback" role="status"><span class="trunc mut">'+esc(last[2])+'</span><button class="btn sm crbk" data-a="crumb-back">'+icon('undo')+'<span class="trunc">Voltar para '+esc(trBack.n)+'</span></button></div>';
 const btn=(x,on,act)=>'<button class="btn ghost sm trunc crb'+(on?' on':'')+'" style="max-width:'+(isMob()?'60vw':'320px')+';display:inline-flex" '+act+'>'+(x[1]?'<span class="pi">'+pageIcon(x[1])+'</span>':'')+'<span class="trunc">'+esc(x[0])+'</span></button>';
 if(!trailOpen)return btn([last[2],last[3]],0,'data-a="crumb-path" aria-expanded="false" title="Ver o caminho até aqui"');
 let path=TRAIL.slice(0,-1).map(h=>[h,trailName(h)]).filter(x=>x[1]);if(!path.length)path=c.slice(0,-1).filter(x=>x[0]).map(x=>[[x[0],x[1]],[x[2],x[3]]]);
 return '<div class="crw" role="navigation" aria-label="Caminho">'+path.map(([h,n])=>btn(n,0,trailAct(h))+'<span class="mut crs">/</span>').join('')+btn([last[2],last[3]],1,'data-a="crumb-path" aria-expanded="true" aria-current="page" title="Esconder o caminho"')+'</div>'}
function crumbs0(){const out=[];if(UI.view==='pagina'){let c=itemById(UI.pageId),g=0;const ch=[];while(c&&g++<8){ch.unshift(c);c=c.parentId!=null?itemById(c.parentId):null}
  const b=ch[0]&&baseById(ch[0].baseId);if(b)out.push(['base',b.id,b.name,null]);ch.forEach(p=>out.push(['page',p.id,p.title||'Sem título',p.icon]))}
 else if(UI.view==='bases'){const b=baseById(UI.baseId),p=b&&b.parentPageId&&itemById(b.parentPageId);if(p&&!isDeleted(p))out.push(['page',p.id,p.title||'Sem título',p.icon]);out.push(['base',b&&b.id,b?b.name:'Bases'])}
 else if(UI.view==='quadro'){out.push(['nav','quadros','Quadros']);const b=boardById(UI.boardId);if(b)out.push(['',0,b.name||'Quadro'])}
 else if(UI.view==='tema'){out.push(['nav','temas','Temas'],['',0,'@'+UI.theme])}else out.push(['',0,TITLES[UI.view]||'']);
 return out}
/* força tudo: envia o que falta, baixa da nuvem, Google, finanças e versão nova do app */
/* forçar atualização: apaga as cópias guardadas do app e abre de novo a versão mais nova (o que você escreveu fica) */
A['force-upd']=async()=>{if(navigator.onLine===false){toast('Sem internet. Conecte e tente de novo.');return}if(document.activeElement&&document.activeElement.isContentEditable)document.activeElement.blur();toast('Buscando a versão mais nova…');
 try{if(window.CloudAPI&&CloudAPI.refreshAll)await Promise.race([CloudAPI.refreshAll(),new Promise(k=>setTimeout(k,4000))])}catch(e){}
 try{if(window.caches)for(const k of await caches.keys())await caches.delete(k)}catch(e){}try{if(navigator.serviceWorker)for(const r of await navigator.serviceWorker.getRegistrations())await r.update().catch(()=>{})}catch(e){}
 const u=new URL(location.href);u.searchParams.set('v',Date.now());location.replace(u.toString())};
A['refresh-all']=async()=>{if(UI.sync)return;if(navigator.onLine===false){toast('Sem internet. O que você fez está guardado neste aparelho.');return}
 if(document.activeElement&&document.activeElement.isContentEditable)document.activeElement.blur();const spin=v=>{UI.sync=v;const b=$('#rfb');if(b)b.classList.toggle('spin',v)};spin(true);
 const t0=Date.now();let r=null;try{r=window.CloudAPI&&CloudAPI.refreshAll?await CloudAPI.refreshAll():null}catch(e){r={ok:false}}
 await new Promise(k=>setTimeout(k,Math.max(0,700-(Date.now()-t0))));spin(false);if(!busy())render();toast(r&&r.ok?'Tudo atualizado':r&&r.guest?'Entre na sua conta para buscar o que está na nuvem':'Não consegui atualizar agora. Tente de novo em instantes.')};
/* puxar para baixo atualiza: com a tela no topo, arrasta e solta. Faz o mesmo que o botão de atualizar (nuvem, Google, finanças e versão nova)
   e ainda busca de novo o que a tela mostra (notícias ou e-mails). Não começa com teclado, janela ou menu aberto, nem onde o dedo já move outra coisa. */
{const LIM=58,HOLD=54,MAX=2500;let el=null,y0=0,x0=0,d=0,on=false,live=false,tm=0;const m=$('#main');
 /* a tela inteira desce e a bolinha cinza fica na camada de baixo, no espaço que se abre */
 const box=()=>{if(!el||!el.isConnected){el=document.createElement('div');el.id='ptr';el.setAttribute('aria-hidden','true');el.innerHTML='<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" pathLength="100"/></svg>';m.before(el)}return el},
  put1=v=>{const e=box(),f=Math.min(1,v/LIM);m.style.transform=v?'translateY('+v+'px)':'';m.style.clipPath=v?'inset(0 0 '+v+'px 0)':'';e.style.top=m.offsetTop+v/2-12+'px';e.style.opacity=Math.max(0,f*1.4-.4);e.firstChild.style.strokeDashoffset=100-f*78;e.firstChild.style.transform='rotate('+f*200+'deg)'},
  solta=()=>{clearTimeout(tm);m.classList.add('ptm');box().classList.add('ptm');put1(0);tm=setTimeout(()=>{m.classList.remove('pt','ptm');box().classList.remove('go','ptm');m.style.transform=m.style.clipPath=''},300)},
  can=t=>{if(live||m.scrollTop>0||busy()||!$('#menu').hidden||document.querySelector('#modal-root .ov:not(.bye),.anxv')||document.body.classList.contains('side-open')||['quadro','grafo'].includes(UI.view)||t.closest('#fscene,canvas,input[type=range]'))return false;for(let n=t;n&&n!==m;n=n.parentElement)if(n.scrollTop>0)return false;return true};
 /* a busca continua por trás; a tela não fica esperando a agenda do Google nem os bancos */
 const busca=async()=>{const x=document.querySelector('#main [data-a=news-refresh],#main [data-a=mail-refresh]'),l=[];if(UI.view==='inicio'&&typeof News!=='undefined')News.data.at=0;if(x)l.push(Promise.resolve(A[x.dataset.a](x,null,x.dataset)).catch(()=>{}));
   if(!UI.sync&&window.CloudAPI&&CloudAPI.refreshAll){UI.sync=true;l.push(CloudAPI.refreshAll().catch(()=>({ok:false})).then(r=>{UI.sync=false;if(r&&r.erro)toast('Não consegui falar com a sua conta agora. O que você fez está guardado.');else if(!on&&!document.querySelector('#modal-root .ov'))renderExternal()}))}await Promise.all(l)};
 const mv=e=>{const p=e.touches[0];if(e.touches.length>1||document.body.classList.contains('dragging')){const w=on;off();if(w)solta();return}const dy=p.clientY-y0,dx=p.clientX-x0;
   if(!on){if(Math.abs(dy)<8&&Math.abs(dx)<8)return;if(dy<=0||dy<Math.abs(dx)*1.4||m.scrollTop>0)return off();on=true;y0=p.clientY;clearTimeout(tm);m.classList.remove('ptm');box().classList.remove('ptm','go');m.classList.add('pt')}
   if(e.cancelable)e.preventDefault();const was=d>=LIM,y=Math.max(0,p.clientY-y0);d=110*(1-Math.exp(-y/170));put1(d);if(!was&&d>=LIM&&navigator.vibrate)navigator.vibrate(8)},
  up=async e=>{const w=on,go1=on&&d>=LIM&&e.type!=='touchcancel';if(on)UI.eat=Date.now();off();if(!w)return;if(!go1)return solta();if(navigator.onLine===false){solta();toast('Sem internet. O que você fez está guardado neste aparelho.');return}
   live=true;m.classList.add('ptm');box().classList.add('ptm');put1(HOLD);box().classList.add('go');const t=ms=>new Promise(r=>setTimeout(r,ms));try{await Promise.race([Promise.all([busca(),t(700)]),t(MAX)])}catch(q){}live=false;solta()},
  off=()=>{on=false;d=0;document.removeEventListener('touchmove',mv);document.removeEventListener('touchend',up);document.removeEventListener('touchcancel',up)};
 m.addEventListener('touchstart',e=>{if(on)return;off();if(e.touches.length!==1||!can(e.target))return;y0=e.touches[0].clientY;x0=e.touches[0].clientX;document.addEventListener('touchmove',mv,{passive:false});document.addEventListener('touchend',up);document.addEventListener('touchcancel',up)},{passive:true})}
/* página limpa: só capa e texto; as opções (ícone, propriedade, revisão, tarefa, trocar capa, compartilhar, favoritar) aparecem quando ela toca no botão de ajustes */
let pgOpen=false,pgLast=null;
const pside=()=>UI.view==='pagina'&&(isMob()?!!UI.psm:!!S.settings.pageSide);
A['pg-side']=()=>{if(isMob())UI.psm=!UI.psm;else{S.settings.pageSide=!S.settings.pageSide;S.settings.updatedAt=NOW();save()}render()};
A['pg-opts']=()=>{pgOpen=!pgOpen;document.body.classList.toggle('pg-clean',!pgOpen);cache['#topbar']=null;renderTop()};
function renderTop(){const it=UI.view==='pagina'?itemById(UI.pageId):null,closed=document.body.classList.contains('side-closed');if(!it||!same(pgLast,it.id)){pgOpen=false;UI.psm=false;pgLast=it?it.id:null}document.body.classList.toggle('pg-clean',!!it&&!pgOpen);document.body.classList.toggle('pside-on',!!it&&pside());
 const slot=$('#cloud-btn');if(slot)slot.remove();cache['#topbar']=null;
 put('#topbar',(isMob()&&depth&&!['inicio','calendario','tarefas'].includes(UI.view)?ib('back','back','Voltar'):isMob()||closed?ib('side','menu','Abrir menu'):'')+'<div class="row sp" style="gap:0;overflow:hidden">'+crumbs()+'</div>'+
  (it&&!isDeleted(it)?'<span class="pgx"><span class="mut small desk" style="padding:0 8px;white-space:nowrap">Editada '+esc(fmtDate(it.updatedAt))+'</span>'+ib('share','share','Compartilhar','data-id="'+esc(it.id)+'"')+'<button class="ib star'+(it.pinned?' on':'')+'" data-a="pin" data-id="'+esc(it.id)+'" aria-label="Favoritar" title="Favoritar">'+icon('star')+'</button></span><button class="ib pgo'+(pgOpen?' on':'')+'" data-a="pg-opts" aria-pressed="'+pgOpen+'" aria-label="'+(pgOpen?'Esconder as opções da página':'Mostrar as opções da página')+'" title="'+(pgOpen?'Esconder as opções':'Opções da página')+'">'+icon('sliders')+'</button><button class="ib pgsd'+(pside()?' on':'')+'" data-a="pg-side" aria-pressed="'+pside()+'" aria-label="Painel de detalhes" title="Detalhes: propriedades e ligações">'+icon('panel')+'</button>':UI.view==='inicio'?ib('home-edit','sliders','Personalizar o início'):'')+
  '');
 if(window.CloudAPI&&CloudAPI.mountBtn)CloudAPI.mountBtn();
 put('#bottomnav',barra().map(v=>v==='criar'?'<button class="plus" data-a="create" aria-label="Criar">'+icon('plus')+'</button>':'<button class="'+(UI.view===v?'on':'')+'" data-a="nav" data-v="'+v+'">'+icon(NICON[v])+'<span>'+barNome(v)+'</span></button>').join(''))}
/* barra de baixo do celular: cinco lugares que ela escolhe em Configurações (S.settings.barra) */
const BARRA=['inicio','calendario','criar','tarefas','financas'],barNome=v=>({criar:'Criar',calendario:'Agenda',caixa:'Entrada',filmes:'Filmes',grafo:'Mapa',config:'Ajustes'})[v]||TITLES[v],
 barra=()=>{const l=Array.isArray(S.settings.barra)?S.settings.barra:[],ok=l.length===5&&new Set(l).size===5&&l.every(v=>v==='criar'||NICON[v]);return ok?l:BARRA},
 setBarra=l=>{S.settings.barra=l;S.settings.updatedAt=NOW();save();renderTop()};
A['bar-edit']=()=>dialog({title:'Barra de baixo',body:'<p class="mut">Toque em um lugar para trocar o que aparece nele.</p><div class="barp" id="barp"></div><button type="button" class="btn ghost sm" id="barz">'+icon('undo')+'Voltar ao padrão</button>',
 onOpen:o=>{const p=o.querySelector('#barp'),draw=()=>{p.innerHTML=barra().map((v,i)=>'<button type="button" data-i="'+i+'" aria-label="Lugar '+(i+1)+': '+barNome(v)+'. Tocar para trocar">'+icon(v==='criar'?'plus':NICON[v])+'<span>'+barNome(v)+'</span></button>').join('');o.querySelector('#barz').hidden=barra().join()===BARRA.join()};draw();
  p.onclick=e=>{const b=e.target.closest('[data-i]');if(!b)return;const i=+b.dataset.i,cur=barra();openMenu(b,['criar',...SVIEWS()].map(v=>{const j=cur.indexOf(v);return{t:v==='criar'?'Criar':sideName(v),icon:v==='criar'?'plus':NICON[v],ck:j===i,sub:j>=0&&j!==i?'Já está na barra, os dois trocam de lugar':'',run:()=>{const l=barra().slice(),k=l.indexOf(v);if(k>=0)l[k]=l[i];l[i]=v;setBarra(l);draw()}}}))};
  o.querySelector('#barz').onclick=()=>{setBarra(BARRA.slice());draw()}},foot:[{t:'Pronto',cls:'pri'}]});

/* ---------- ações gerais ---------- */
document.addEventListener('click',e=>{if(UI.eat&&Date.now()-UI.eat<90){UI.eat=0;e.preventDefault();e.stopPropagation();return}
 const el=e.target.closest&&e.target.closest('[data-a]');if(!el||e.target.closest('a[href]')&&!e.target.closest('a[href]').contains(el))return;
 if(el.classList.contains('desk')&&isMob())return;const f=A[el.dataset.a];if(f)f(el,e,el.dataset)});
document.addEventListener('contextmenu',e=>{const el=e.target.closest('[data-ctx]');if(!el||e.target.closest('input'))return;e.preventDefault();if(document.querySelector('.hdrag'))return;const f=A[el.dataset.ctx+'-menu'];if(f)f({dataset:el.dataset,getBoundingClientRect:()=>({left:e.clientX,right:e.clientX,top:e.clientY,bottom:e.clientY})},e,el.dataset)});
document.addEventListener('keydown',e=>{const el=e.target;if((e.key==='Enter'||e.key===' ')&&el.matches&&el.matches('[data-a][tabindex]')){e.preventDefault();el.click()}
 if(e.key==='Escape'){if(!$('#menu').hidden)closeMenu();else if($('.ov:not(.bye)'))closeDialog();else document.body.classList.remove('side-open')}
 const c=e.ctrlKey||e.metaKey,k=e.key.toLowerCase();
 if(c&&k==='k'&&!e.defaultPrevented){e.preventDefault();palette()}
 else if(c&&k==='\\'){e.preventDefault();A.side()}
 else if(c&&e.shiftKey&&k==='l'){e.preventDefault();A.theme()}
 else if(e.altKey&&!c&&k==='c'){e.preventDefault();capture()}
 else if(e.altKey&&!c&&k==='n'){e.preventDefault();createPage({})}
 if(!$('#menu').hidden&&/^Arrow(Up|Down)$/.test(e.key)&&$('#menu').contains(el)){e.preventDefault();const l=[...$('#menu').querySelectorAll('.mi')],i=l.indexOf(document.activeElement);(l[i+(e.key==='ArrowDown'?1:-1)]||l[e.key==='ArrowDown'?0:l.length-1]).focus()}});
Object.assign(A,{nav:(el,e,d)=>go(d.v),page:(el,e,d)=>openPage(d.id),base:(el,e,d)=>go('bases',d.id),back:()=>history.back(),search:()=>palette(),create:el=>createMenu(el),theme:()=>{S.settings.colorMode=document.documentElement.dataset.theme==='dark'?'claro':'escuro';S.settings.updatedAt=NOW();save();render()},
 side:()=>{const b=document.body.classList;if(isMob())b.toggle('side-open');else if(b.contains('side-closed'))sideHide(false);else sideSize({mini:!b.contains('side-mini')})},
 'side-close':()=>document.body.classList.remove('side-open'),
 'side-flip':(el,e,d)=>{OPEN.flip(d.k,d.d==='1');renderSide()},
 'new-page':(el,e,d)=>{if(d.parent)try{const o=JSON.parse(localStorage.getItem('ld-open')||'{}');o['p:'+d.parent]=true;localStorage.setItem('ld-open',JSON.stringify(o))}catch(x){}createPage({parentId:d.parent||null,date:d.date||null})},
 'new-task':(el,e,d)=>taskForm(null,{due:d.date,listId:d.list,kanban:d.k}),'new-event':(el,e,d)=>eventForm(null,{date:d.date,time:d.time}),capture:()=>capture(),
 'side-more':el=>{const it=UI.view==='pagina'&&itemById(UI.pageId),mob=document.body.classList.contains('side-open');if(mob){document.body.classList.remove('side-open');el=$('#topbar')}if(it&&!isDeleted(it))A['page-menu'](el,null,{id:it.id,full:'1'});else A['top-menu'](el)},'top-menu':el=>openMenu(el,[{t:'Forçar atualização do app',icon:'refresh',run:()=>A['force-upd']()},{t:document.documentElement.dataset.theme==='dark'?'Tema claro':'Tema escuro',icon:document.documentElement.dataset.theme==='dark'?'sun':'moon',run:A.theme},{t:'Conta e sincronização',icon:'cloud',run:account},{t:'Exportar backup',icon:'download',run:exportJson},'-',{t:'Lixeira',icon:'trash',run:()=>go('lixeira')},{t:'Configurações',icon:'gear',run:()=>go('config')}],{right:true})});
function account(){if(window.CloudAPI&&CloudAPI.openPanel)CloudAPI.openPanel();else toast('A sincronização ainda está carregando.')}
A['side-new']=el=>{const at={getBoundingClientRect:(r=>()=>r)(el.getBoundingClientRect())};if(isMob())document.body.classList.remove('side-open');createMenu(at,null,true)};
function createMenu(at,date,left){openMenu(at,[{t:!date||date===todayStr()?'Página de hoje':'Página deste dia',icon:'sun',run:()=>Dia.abrir(date?String(date).slice(0,10):'')},{t:'Página',icon:'page',run:()=>createPage({date:date||null})},{t:'Página a partir de um modelo',icon:'copy',run:()=>templates(date)},{t:'Tarefa',icon:'task',run:()=>taskForm(null,{due:date})},{t:'Evento',icon:'cal',run:()=>eventForm(null,{date})},{t:'Gasto ou ganho',icon:'wallet',run:()=>Fin.form(null,{date})},{t:'Livro',icon:'book',run:()=>Livros.search()},{t:'Filme ou série',icon:'film',run:()=>Filmes.search()},{t:'Captura rápida',icon:'inbox',run:capture},'-',{t:'Base',icon:'base',run:()=>A['base-create']()},{t:'Quadro',icon:'board',run:()=>A['board-new']()}],{right:!left})}
function createPage(p){const tpl=TEMPLATES.find(t=>t.id===S.settings.defaultTemplate);const it=newItem(Object.assign({blocks:[{id:uid(),type:'text',text:''}]},tpl&&!p.parentId?fromTpl(tpl):{},p));openPage(it.id);setTimeout(()=>{const t=$('#title');if(t)t.focus()},60);return it}
const fromTpl=t=>({title:t.title(),icon:t.icon,blocks:t.blocks.map(b=>({id:uid(),type:b[0],text:b[1]}))});
function templates(date){dialog({title:'Modelos',body:TEMPLATES.map(t=>'<button class="lr" data-a="tpl" data-id="'+t.id+'" data-date="'+(date||'')+'"><span class="pi">'+pageIcon(t.icon)+'</span><span class="t">'+esc(t.name)+'</span></button>').join('')})}
A.tpl=(el,e,d)=>{const it=newItem(Object.assign(fromTpl(TEMPLATES.find(t=>t.id===d.id)),{date:d.date||null}));openPage(it.id)};
function trashIt(coll,x,label){const at=NOW(),before=x.updatedAt;x.deletedAt=at;x.updatedAt=at;save();const here=coll==='item'&&UI.view==='pagina'&&same(UI.pageId,x.id)||coll==='board'&&UI.view==='quadro';
 if(here)go(coll==='board'?'quadros':x.parentId&&itemById(x.parentId)?'pagina':'inicio',x.parentId||undefined,{replace:true});else render();
 toast(label+' na lixeira',()=>{const y={item:itemById,task:taskById,event:eventById,board:boardById,inbox:id=>S.inbox.find(i=>same(i.id,id)),book:id=>S.books.find(i=>same(i.id,id)),show:id=>S.shows.find(i=>same(i.id,id)),place:id=>S.places.find(i=>same(i.id,id))}[coll](x.id);if(y)restore(coll,y);render()})}
/* ---------- apagar evento ou tarefa: vai para o Google também; se repete, pergunta ---------- */
/* o que aparece como um compromisso só (cópia importada, duplicata igual) sai junto, senão a cópia ressurgia */
const twins=x=>liveEvents().filter(e=>e.id!==x.id&&dedupeEventsForDisplay([x,e]).length===1);
const noWrite=x=>(S.calendars.find(c=>same(c.id,x.calendarId))||{}).writable===false;
const later=f=>setTimeout(f,180);
function trashRows(coll,l,msg){const at=NOW();l.forEach(x=>{x.deletedAt=at;x.updatedAt=at});save();gsync();render();const ids=l.map(x=>x.id);
 toast(msg,()=>{ids.forEach(i=>{const y=coll==='task'?taskById(i):eventById(i);if(y)restore(coll,y)});gsync();render()})}
function askDel(title,text,one,all,go1,go2){const w=$('#toast');if(w)w.classList.remove('show');dialog({title,body:'<p class="mut" style="margin-bottom:14px">'+text+'</p><div class="dlo"><button type="button" class="btn" data-v="1">'+one+'</button><button type="button" class="btn dan" data-v="2">'+all+'</button></div>',foot:[{t:'Cancelar'}],onOpen:o=>o.querySelectorAll('.dlo [data-v]').forEach(b=>b.onclick=()=>{closeDialog();later(b.dataset.v==='1'?go1:go2)})})}
/* repetição pelo intervalo entre as datas: serve para recriar uma série tirada da lixeira */
function guessRec(l){const d=[...new Set(l.map(e=>String(e.startAt).slice(0,10)))].sort(),g=d.slice(1).map((x,i)=>dayDiff(parseDate(d[i]+'T00:00'),parseDate(x+'T00:00')));if(!g.length)return null;if(g.every(x=>x===1))return 'daily';if(g.every(x=>x%7===0)&&g.includes(7))return 'weekly';if(d.every(x=>x.slice(8)===d[0].slice(8))&&g.some(x=>x<32))return 'monthly';return null}
function delSeries(R){const at=NOW(),l=liveEvents().filter(e=>e.recurringEventId===R).sort((a,b)=>String(a.startAt).localeCompare(String(b.startAt)));if(!l.length)return;
 const f=l.find(e=>String(e.startAt).slice(0,10)>=todayStr())||l[l.length-1],m=Object.assign(JSON.parse(JSON.stringify(f)),{id:'serie-'+R,googleId:R,recurringEventId:null,recurrence:guessRec(l),deletedAt:at,updatedAt:at,_series:l.length});
 ['_googleHash','_googleDeleteConfirmedAt','_clientMutationId','_origin','_googleSentAt'].forEach(k=>delete m[k]);
 /* um pedido só ao Google apaga a série; as repetições daqui já saem como resolvidas */
 l.forEach(e=>{twins(e).filter(t=>!t.googleId).forEach(t=>{t.deletedAt=at;t.updatedAt=at;t._hide=1});Object.assign(e,{deletedAt:at,updatedAt:at,_hide:1,_googleDeleteConfirmedAt:Date.now(),_googleUpload:'deleted'})});
 S.events=S.events.filter(e=>e.id!==m.id);S.events.push(m);save();gsync();render();toast('Todas as repetições foram apagadas')}
function delEvent(x,k){if(!x)return;const day=String(k||'').split('|').pop(),rec=typeof x.recurrence==='string'?x.recurrence:(x.recurrence&&x.recurrence.freq)||'';
 if(noWrite(x))return later(()=>ask('Agenda só para leitura','O Google não deixa apagar eventos da agenda “'+((S.calendars.find(c=>same(c.id,x.calendarId))||{}).name||'')+'”. Posso só tirar este do LiDesigner.','Tirar daqui',()=>{const e=eventById(x.id),at=NOW();if(!e)return;[e,...twins(e)].forEach(y=>Object.assign(y,{deletedAt:at,updatedAt:at},y.googleId&&noWrite(y)?{_googleDeleteConfirmedAt:Date.now(),_googleUpload:'deleted'}:{}));save();gsync();render()}));
 const one=()=>{const e=eventById(x.id);if(e)trashRows('event',[e,...twins(e)],'Evento apagado')};
 if(x.recurringEventId)return later(()=>askDel('Este evento se repete','Quer apagar só o de '+esc(fmtDate(String(x.startAt).slice(0,10)))+' ou todos? A escolha vale no Google Agenda também.','Só este','Todos, inclusive os que já passaram',one,()=>delSeries(x.recurringEventId)));
 if(rec&&rec!=='none')return later(()=>{if(x.googleId||x._googleUpload==='pending'||x._googleUpload==='sending')return ask('Este evento se repete','Ele ainda está indo para o Google. Dá para apagar todas as repetições agora, ou esperar um minuto para apagar só uma.','Apagar todas',one);
  if(!/^\d{4}-/.test(day))return ask('Este evento se repete','Apagar todas as repetições? Para apagar só uma, abra pelo calendário, no dia dela.','Apagar todas',one);
  askDel('Este evento se repete','Quer apagar só o de '+esc(fmtDate(day))+' ou todos?','Só este','Todos, inclusive os que já passaram',()=>{const e=eventById(x.id);if(!e)return;e.exdates=[...new Set([...(e.exdates||[]),day])];touch(e);evMark(e.id+'|'+day,'concluido');render();toast('Evento apagado',()=>{const y=eventById(x.id);y.exdates=(y.exdates||[]).filter(d=>d!==day);touch(y);evMark(y.id+'|'+day,'');render()})},one)});
 one()}
/* o Google Tarefas não conta para outros apps quais se repetem: vale o mesmo nome, na mesma lista, em outra data */
function delTask(x){if(!x)return;const n=normTxt(x.title).trim(),l=x.due&&n?liveTasks().filter(t=>t.id!==x.id&&t.due&&t.status!=='completed'&&same(t.listId,x.listId)&&!t.parentId===!x.parentId&&normTxt(t.title).trim()===n&&String(t.due).slice(0,10)!==String(x.due).slice(0,10)):[];
 const one=()=>{const t=taskById(x.id);if(t)trashRows('task',[t],'Tarefa apagada')};
 if(!l.length)return one();later(()=>askDel('Esta tarefa se repete','Achei mais '+l.length+(l.length>1?' tarefas abertas':' tarefa aberta')+' com o nome “'+esc(x.title)+'”, em '+(l.length>1?'outras datas':'outra data')+'. O que quer apagar?','Só esta','Todas ('+(l.length+1)+')',one,()=>trashRows('task',[x.id,...l.map(t=>t.id)].map(taskById).filter(Boolean),(l.length+1)+' tarefas apagadas')))}
function restoreSeries(x){const R=x.googleId,l=S.events.filter(e=>e.recurringEventId===R&&e.deletedAt&&e._hide);
 if(!x._googleDeleteConfirmedAt){l.forEach(e=>{e.deletedAt=null;delete e._hide;delete e._googleDeleteConfirmedAt;e._googleUpload='uploaded';touch(e)});x._googleDeleteConfirmedAt=Date.now();x._hide=1;save();gsync();return}
 const n=Object.assign(JSON.parse(JSON.stringify(x)),{id:uid(),deletedAt:null,source:'local',createdAt:NOW()});['googleId','_googleHash','_googleDeleteConfirmedAt','_googleUpload','_series','googleRecurrence','_googleUpdatedAt','_clientMutationId'].forEach(k=>delete n[k]);touch(n);S.events.push(markLocalCreate(n));x._hide=1;save();gsync();
 toast(n.recurrence?'Série recriada a partir de '+fmtDate(String(n.startAt).slice(0,10)):'Voltou só um evento: abra e escolha a repetição de novo')}
function restore(coll,x){if(x._series)return restoreSeries(x);x.deletedAt=null;touch(x);if((coll==='task'||coll==='event')&&x._googleDeleteConfirmedAt){delete x.googleId;delete x._googleHash;delete x._googleDeleteConfirmedAt;x.source='local';markLocalCreate(x)}save()}
function gsync(){if(window.GoogleAPI)try{GoogleAPI.syncNow({fromSave:true}).catch(()=>{})}catch(e){}}
function capture(){dialog({title:'Captura rápida',body:'<textarea id="cap" autofocus placeholder="Escreva e organize depois. Use @tema se quiser." style="min-height:120px"></textarea>',foot:[{t:'Cancelar'},{t:'Guardar',cls:'pri',run:()=>addCapture($('#cap').value)}]})}
function addCapture(text){text=String(text||'').trim();if(!text)return false;S.inbox.push({id:uid(),text,tags:extractTags(text),createdAt:NOW(),updatedAt:NOW(),deletedAt:null});save();render();toast('Guardado na caixa de entrada')}

/* ---------- busca (Ctrl K) ---------- */
function searchAll(q){const n=normTxt(q),out=[];const add=(score,o)=>out.push(Object.assign({score},o));
 const rank=t=>{t=normTxt(t);return t===n?0:t.startsWith(n)?1:t.includes(n)?2:9};
 liveItems().forEach(i=>{let r=rank(i.title),sub=(baseById(i.baseId)||{}).name||'';if(r>8&&n){const body=plainText([i.body,...(i.tags||[]),...i.blocks.map(b=>(b.text||'')+' '+(b.text2||''))].join(' ')),k=normTxt(body).indexOf(n);if(k<0)return;r=5;sub='…'+body.slice(Math.max(0,k-24),k+60)}add(r,{t:i.title||'Sem título',pi:i.icon||null,sub,run:()=>openPage(i.id)})});
 S.bases.forEach(b=>{const r=rank(b.name);if(r<9)add(r,{t:b.name,icon:'base',sub:'Base',run:()=>go('bases',b.id)})});
 liveBoards().forEach(b=>{const r=rank(b.name);if(r<9)add(r+.1,{t:b.name||'Quadro',icon:'board',sub:'Quadro',run:()=>go('quadro',b.id)})});
 liveTasks().forEach(t=>{const r=rank(t.title);if(r<9)add(r+.2+(t.status==='completed'?3:0),{t:t.title||'Tarefa',icon:'task',sub:'Tarefa'+(t.due?' · '+fmtDate(t.due):''),run:()=>taskForm(t)})});
 liveEvents().forEach(t=>{const r=rank(t.title);if(r<9)add(r+.3,{t:t.title||'Evento',icon:'cal',sub:'Evento · '+fmtDate(t.startAt),run:()=>eventForm(t)})});
 Livros.all().forEach(b=>{const r=Math.min(rank(b.title),rank((b.authors||[]).join(' '))+.5);if(r<9)add(r+.2,{t:b.title,icon:'book',sub:'Livro · '+(b.authors||[]).join(', '),run:()=>Livros.open(b.id)})});
 Lugares.all().forEach(b=>{const r=Math.min(rank(b.name),rank((b.cats||[]).join(' '))+.5,rank(b.addr||'')+.6);if(r<9)add(r+.2,{t:b.name,icon:'local',sub:'Lugar'+((b.cats||[]).length?' · '+b.cats.join(', '):''),run:()=>Lugares.open(b.id)})});
 Filmes.all().forEach(b=>{const r=Math.min(rank(b.title),rank(b.orig||'')+.3);if(r<9)add(r+.2,{t:b.title,icon:b.kind==='serie'?'tv':'film',sub:(b.kind==='serie'?'Série':'Filme')+(b.year?' · '+b.year:''),run:()=>Filmes.open(b.id)})});
 return out.sort((a,b)=>a.score-b.score)}
function palette(){const cmds=[...Object.keys(TITLES).filter(v=>v!=='sessao'&&v!=='bases').map(v=>({t:TITLES[v],icon:NICON[v],k:'Ir para',run:()=>go(v)})),{t:'Nova página',icon:'plus',k:'Criar',run:()=>createPage({})},{t:'Nova tarefa',icon:'plus',k:'Criar',run:()=>taskForm()},{t:'Novo evento',icon:'plus',k:'Criar',run:()=>eventForm()},{t:'Novo gasto ou ganho',icon:'plus',k:'Criar',run:()=>Fin.form()},{t:'Alternar tema claro e escuro',icon:'moon',run:A.theme}];
 dialog({cls:'pal',raw:'<div class="in">'+icon('search')+'<input id="pq" autofocus placeholder="Buscar em tudo…" autocomplete="off"><button class="btn ghost sm" data-a="dlg-close">Fechar</button></div><div class="rs"></div>',onOpen:ov=>{const inp=ov.querySelector('#pq'),rs=ov.querySelector('.rs');let list=[],i=0;
  const draw=()=>{const q=inp.value.trim();const rec=()=>recents().slice(0,6).map(x=>({t:x.title||'Sem título',pi:x.icon||null,run:()=>openPage(x.id)}));
   list=q?[...searchAll(q).slice(0,30),...cmds.filter(c=>normTxt(c.t).includes(normTxt(q))),{t:'Criar página “'+q+'”',icon:'plus',run:()=>openPage(newItem({title:q}).id)}]:[{head:'Recentes'},...rec(),{head:'Ir para e criar'},...cmds];i=list.findIndex(x=>!x.head);paint()};
  const paint=()=>{rs.innerHTML=menuHtml(list.map((x,j)=>Object.assign({},x,{on:j===i})));const o=rs.querySelector('.on');if(o)o.scrollIntoView({block:'nearest'})};
  inp.oninput=draw;inp.onkeydown=e=>{if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();const s=e.key==='ArrowDown'?1:-1;do{i=(i+s+list.length)%list.length}while(list[i].head);paint()}else if(e.key==='Enter'){e.preventDefault();const x=list[i];closeDialog();if(x&&x.run)x.run()}};
  rs.addEventListener('click',e=>{const b=e.target.closest('[data-mi]');if(b)closeDialog()},true);draw()}})}
function recents(){let ids=[];try{ids=JSON.parse(localStorage.getItem('ld-recent:'+(currentOwnerId||'guest'))||'[]')}catch(e){}const seen=new Set(),out=[];
 ids.map(itemById).concat(liveItems().slice().sort((a,b)=>String(b.updatedAt||'').localeCompare(String(a.updatedAt||'')))).forEach(i=>{if(i&&!isDeleted(i)&&!seen.has(String(i.id))&&(i.title||ids.includes(String(i.id)))){seen.add(String(i.id));out.push(i)}});return out.slice(0,10)}

/* ---------- arrastar (mouse e toque longo) ---------- */
const DROP={};
DROP['item>sfold']=(id,f)=>{sidePut('p:'+id,f);toast('Atalho guardado na pasta')};
/* reordenar em listas ou grades: o próprio item anda enquanto a pessoa arrasta. o={boxes,scroll,into,save,cancel} */
function dragSort(e,el,o){if(e.button||!e.isPrimary)return;const tch=e.pointerType!=='mouse',x0=e.clientX,y0=e.clientY;let g=null,ox,oy,timer,x=x0,y=y0,raf=0,to=null;
 const far=(r)=>Math.hypot(Math.max(r.left-x,0,x-r.right),Math.max(r.top-y,0,y-r.bottom));
 const start=()=>{const r=el.getBoundingClientRect();g=el.cloneNode(true);g.classList.add('dghost');[g,...g.querySelectorAll('[id]')].forEach(z=>z.removeAttribute('id'));Object.assign(g.style,{width:r.width+'px',maxHeight:'60vh',overflow:'hidden',left:r.left+'px',top:r.top+'px'});document.body.append(g);ox=x0-r.left;oy=y0-r.top;document.body.classList.add('dragging');el.classList.add('hdrag');if(tch&&navigator.vibrate)navigator.vibrate(12);tick()};
 const place=()=>{const t=o.into&&o.into(y)||null;if(t!==to){if(to)to.classList.remove('over');to=t;if(t)t.classList.add('over')}if(t)return;const bs=o.boxes().filter(b=>!el.contains(b)),c=bs.reduce((a,b)=>far(b.getBoundingClientRect())<far(a.getBoundingClientRect())?b:a),W=c.getBoundingClientRect().width,
   n=[...c.children].find(z=>{if(z===el)return false;const r=z.getBoundingClientRect();return y<r.top||(r.width>W*.7?y<(r.top+r.bottom)/2:y<r.bottom&&x<(r.left+r.right)/2)})||null;if(el.parentNode===c&&(n?n.previousElementSibling===el:c.lastElementChild===el))return;c.insertBefore(el,n)};
 const tick=()=>{if(!g)return;const m=o.scroll,r=m.getBoundingClientRect();if(y>r.bottom-50)m.scrollTop+=10;else if(y<r.top+36)m.scrollTop-=10;g.style.left=x-ox+'px';g.style.top=y-oy+'px';place();raf=requestAnimationFrame(tick)};
 const mv=ev=>{if(ev.pointerId!==e.pointerId)return;x=ev.clientX;y=ev.clientY;const d=Math.hypot(x-x0,y-y0);if(!g){if(tch){if(d>9)end();return}if(d<5)return;start()}ev.preventDefault()},tm=ev=>{if(g)ev.preventDefault()},esc1=ev=>{if(g&&ev.key==='Escape'){ev.stopPropagation();cancel()}};
 const end=()=>{clearTimeout(timer);cancelAnimationFrame(raf);window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',cancel);document.removeEventListener('touchmove',tm);document.removeEventListener('keydown',esc1,true);if(g){g.remove();g=null}document.body.classList.remove('dragging');el.classList.remove('hdrag');if(to)to.classList.remove('over')},cancel=()=>{const was=g;end();if(was)o.cancel()},up=()=>{const was=g,t=to;if(was)place();end();if(was){UI.eat=Date.now();if(tch&&o.hold&&Math.hypot(x-x0,y-y0)<8){o.cancel();return setTimeout(o.hold,100)}o.save(t)}};
 if(tch)timer=setTimeout(start,380);window.addEventListener('pointermove',mv,{passive:false});window.addEventListener('pointerup',up);window.addEventListener('pointercancel',cancel);document.addEventListener('touchmove',tm,{passive:false});document.addEventListener('keydown',esc1,true)}
document.addEventListener('pointerdown',e=>{if(e.button||!e.isPrimary)return;const el=e.target.closest('[data-drag]');if(!el||e.target.closest('input,textarea,select,[contenteditable=true],.ck,.ib,.tw'))return;
 const touch=e.pointerType!=='mouse',x0=e.clientX,y0=e.clientY;let g=null,over=null,timer=null,ready=!touch,ox,oy;const [type,...rest]=el.dataset.drag.split(':'),id=rest.join(':');
 const start=()=>{const r=el.getBoundingClientRect();g=el.cloneNode(true);g.classList.add('dghost');g.removeAttribute('data-drag');Object.assign(g.style,{width:r.width+'px',left:r.left+'px',top:r.top+'px',background:g.style.background||'var(--pop)',borderRadius:'10px'});document.body.append(g);ox=x0-r.left;oy=y0-r.top;document.body.classList.add('dragging');if(type==='shop'){g.style.width='auto';ox=g.offsetWidth/2;oy=g.offsetHeight+(touch?26:-14);g.style.left=x0-ox+'px';g.style.top=y0-oy+'px'}el.style.opacity=.35;if(touch&&navigator.vibrate)navigator.vibrate(12);document.dispatchEvent(new CustomEvent('ld-drag',{detail:{type,id}}))};
 const mv=ev=>{if(!g){const d=Math.hypot(ev.clientX-x0,ev.clientY-y0);if(!ready){if(d>9)end();return}if(d<5)return;start()}
  ev.preventDefault();g.style.left=(type==='shop'?Math.max(6,Math.min(innerWidth-g.offsetWidth-6,ev.clientX-ox)):ev.clientX-ox)+'px';g.style.top=ev.clientY-oy+'px';g.style.display='none';const t=document.elementFromPoint(ev.clientX,ev.clientY);g.style.display='';const n=t&&t.closest('[data-drop]');const sc=t&&t.closest('.kb,.sscroll,#main');
  if(sc){const r=sc.getBoundingClientRect();if(ev.clientX>r.right-40)sc.scrollLeft+=12;if(ev.clientX<r.left+40)sc.scrollLeft-=12;if(ev.clientY>r.bottom-50)sc.scrollTop+=10;if(ev.clientY<r.top+40)sc.scrollTop-=10}
  if(n!==over){if(over)over.classList.remove('over');over=n;if(n)n.classList.add('over')}};
 const tm=ev=>{if(g)ev.preventDefault()};
 const end=()=>{clearTimeout(timer);window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',end);document.removeEventListener('touchmove',tm);el.style.opacity='';if(over)over.classList.remove('over');if(g){g.remove();g=null;document.dispatchEvent(new CustomEvent('ld-drag'))}document.body.classList.remove('dragging')};
 const up=ev=>{const was=g,t=over;end();if(was){UI.eat=Date.now();if(t&&t!==el){const [k,...r]=t.dataset.drop.split(':'),f=DROP[type+'>'+k];if(f)f(id,r.join(':'),t,ev)}}};
 if(touch)timer=setTimeout(()=>{ready=true;start()},380);
 window.addEventListener('pointermove',mv,{passive:false});window.addEventListener('pointerup',up);window.addEventListener('pointercancel',end);document.addEventListener('touchmove',tm,{passive:false})});
DROP['item>node']=(id,to)=>{if(same(id,to))return;const it=itemById(id);let p=itemById(to),g=0;while(p&&g++<30){if(same(p.id,id))return toast('Uma página não cabe dentro dela mesma.');p=p.parentId!=null?itemById(p.parentId):null}const old=it.parentId;it.parentId=itemById(to).id;touch(it);save();render();toast('Movida para dentro de '+(itemById(to).title||'Sem título'),()=>{const x=itemById(id);x.parentId=old;touch(x);save();render()})};

/* ---------- sugestões ao digitar: <input data-sug="id"> lê as opções de <datalist id>, no desenho do app ----------
   Aparece só depois da primeira letra e nunca passa por cima do teclado. SUG[id]={ask,now}: opções a mais, que podem
   vir da internet: ask(texto) devolve a lista, now(texto) o que já dá para mostrar na hora. Cada uma: {v, x, img, ic, d}. */
const SUG={};
{let box=null,inp=null,more=[],seq=0,tm=null,wait=false;const vv=window.visualViewport,MAX=4,
 close=()=>{if(box)box.remove();box=null;inp=null;more=[];seq++;clearTimeout(tm);wait=false},
 place=()=>{if(!box||!inp||!inp.isConnected)return close();const f=inp.closest('.quick')||inp,r=f.getBoundingClientRect(),top=vv?vv.offsetTop:0,bot=top+(vv?vv.height:innerHeight),under=bot-r.bottom-10,over=r.top-top-10,up=under<96&&over>under,h=Math.max(44,Math.min(290,up?over:under));if(r.bottom<top||r.top>bot)return close();
  Object.assign(box.style,{left:r.left+'px',width:r.width+'px',maxHeight:h+'px',top:up?'auto':r.bottom+4+'px',bottom:up?innerHeight-r.top+4+'px':'auto'})},
 hi=(v,q)=>{const n=normTxt(v);if(n.length!==v.length)return esc(v);const w=q.split(' ').filter(Boolean).sort((a,b)=>b.length-a.length);let out='',i=0;while(i<v.length){const m=(i===0||n[i-1]===' ')&&w.find(x=>n.startsWith(x,i));if(m){out+='<b>'+esc(v.slice(i,i+m.length))+'</b>';i+=m.length}else out+=esc(v[i++])}return out},
 paint=el=>{const q=normTxt(el.value).trim(),dl=document.getElementById(el.dataset.sug);if(!q||document.activeElement!==el)return close();
  const web=more.length||wait,l=[...(dl?dl.options:[])].map(o=>({v:o.value,ic:o.dataset.ic||'',x:o.dataset.x||'',n:normTxt(o.value)})).map(o=>(o.i=o.n.startsWith(q)?0:o.n.includes(' '+q)?1:9,o)).filter(o=>o.i<9&&o.n!==q).sort((a,b)=>a.i-b.i).slice(0,web?2:MAX),has=new Set(l.map(o=>o.n)),all=l.concat(more.filter(o=>!has.has(normTxt(o.v))));
  if(!all.length&&!wait){if(box)box.remove();box=null;inp=el;return}
  if(!box){box=document.createElement('div');box.className='sugs';box.setAttribute('role','listbox');document.body.append(box);
   box.addEventListener('pointerdown',e=>e.preventDefault());box.addEventListener('mousedown',e=>e.preventDefault());/* o teclado continua aberto */
   box.onclick=e=>{const b=e.target.closest('button'),t=inp;if(!b||!t)return;const o=box._l[+b.dataset.i];close();t.value=o.v;t.dispatchEvent(new CustomEvent('sugpick',{bubbles:true,detail:o}))}}
  inp=el;const y=box.scrollTop;box._l=all;box.innerHTML=all.map((o,i)=>'<button type="button" role="option" data-i="'+i+'"'+(o.img?' class="pr"':o.two?' class="tw2"':'')+'>'+(o.img?'<span class="im"><img src="'+esc(o.img)+'" alt="" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()"></span>':o.ic?icon(o.ic):'')+(o.two?'<span class="trunc"><span>'+hi(o.two,q)+'</span>'+(o.x?'<small>'+esc(o.x)+'</small>':'')+'</span>':'<span class="'+(o.img?'n2':'trunc')+'">'+hi(o.v,q)+'</span>'+(o.x?'<small>'+esc(o.x)+'</small>':''))+'</button>').join('')+(wait&&!more.length?'<p>'+(inp.dataset.wait||'Procurando produtos…')+'</p>':'');box.scrollTop=y;place()},
 draw=el=>{const S1=SUG[el.dataset.sug],q=el.value.trim(),me=++seq;clearTimeout(tm);wait=false;more=S1&&q?S1.now(q)||[]:[];
  if(S1&&q&&!more.length&&S1.ask&&S1.can(q))wait=true;paint(el);
  if(S1&&q&&S1.ask&&S1.can(q)&&!S1.done(q))tm=setTimeout(()=>S1.ask(q).catch(()=>null).then(()=>{if(me!==seq||document.activeElement!==el)return;wait=false;more=S1.now(q)||[];paint(el)}),260);else if(wait){wait=false;paint(el)}};
 document.addEventListener('input',e=>{if(e.target.dataset&&e.target.dataset.sug)draw(e.target)});
 document.addEventListener('focusout',e=>{if(e.target===inp)setTimeout(()=>{if(inp&&document.activeElement!==inp)close()},80)});
 document.addEventListener('keydown',e=>{if(!inp||e.target!==inp)return;if(e.key==='Escape'&&box){e.stopPropagation();close()}else if(e.key==='Enter')close()},true);
 document.addEventListener('scroll',e=>{if(box&&!box.contains(e.target))place()},true);if(vv){vv.addEventListener('resize',place);vv.addEventListener('scroll',place)}window.addEventListener('hashchange',close)}

/* ---------- backup ---------- */
function download(data,name,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:type||'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}
function exportJson(){download(JSON.stringify(Object.assign({},S,{exportedAt:NOW(),finance:window.Fin?Fin.all():[]}),null,1),'lidesigner-backup-'+todayStr()+'.json');toast('Backup baixado')}
function importJson(file){file.text().then(txt=>{const d=JSON.parse(txt);if(!d||!Array.isArray(d.items))throw 0;const fin=d.finance;delete d.finance;
  ['tasks','events'].forEach(k=>(d[k]||[]).forEach(x=>{if(!x.googleId){x._origin='import';x._googleUpload='blocked-import';delete x._clientMutationId}}));
  ask('Importar backup','O conteúdo atual será trocado pelo do arquivo. Uma cópia do que existe hoje fica guardada em Configurações.','Importar',()=>{Backups.daily('antes-de-importar-'+Date.now()).then(()=>{S=normalize(d);S._importedAt=Date.now();S._googleSyncPausedUntil=Date.now()+30000;saveNow('import');if(fin&&window.Fin)Fin.merge(fin);go('inicio');render();toast('Backup importado')})})}).catch(()=>toast('Não consegui ler esse arquivo.'))}
/* repetições de séries já apagadas no Google: saem do arquivo depois de 2 dias */
setTimeout(function sweepHidden(){try{if(typeof ready!=='undefined'&&!ready)return setTimeout(sweepHidden,30000);const lim=Date.now()-2*864e5,open=new Set(S.events.filter(e=>e._series&&e.deletedAt&&!e._googleDeleteConfirmedAt).map(e=>e.googleId)),n=S.events.length;S.events=S.events.filter(e=>!(e._hide&&e.deletedAt&&+e._googleDeleteConfirmedAt<lim&&!open.has(e.recurringEventId)));if(S.events.length!==n)save()}catch(e){}},25000);
