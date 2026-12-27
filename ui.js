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
function openMenu(at,items,opts){if(at&&at.getBoundingClientRect){const q=at.getBoundingClientRect(),z={left:q.left,right:q.right,top:q.top,bottom:q.bottom};at={getBoundingClientRect:()=>z}}closeMenu(true);opts=opts||{};menuOpts=opts;const m=$('#menu');
 m.innerHTML=typeof items==='string'?items:menuHtml(items);m.hidden=false;
 if(isMob()&&opts.sheet!==false){m.className='sheet';document.body.classList.add('menu-sheet');if(opts.onOpen)opts.onOpen(m);return m}
 if(opts.w)m.style.width=opts.w+'px';placeMenu(at,opts);if(opts.onOpen)opts.onOpen(m);
 if(!opts.keep){const f=m.querySelector('input,.mi');if(f)f.focus({preventScroll:true})}return m}
function placeMenu(at,opts){const m=$('#menu'),r=at&&at.getBoundingClientRect?at.getBoundingClientRect():{left:at.x,right:at.x,top:at.y,bottom:at.y};
 const w=m.offsetWidth,h=m.offsetHeight,vh=(window.visualViewport||{}).height||innerHeight;
 let x=opts&&opts.right?r.right-w:r.left,y=r.bottom+5;if(y+h>vh-8)y=r.top-h-5>8?r.top-h-5:Math.max(8,vh-h-8);
 m.style.left=Math.max(8,Math.min(x,innerWidth-w-8))+'px';m.style.top=y+'px'}
document.addEventListener('pointerdown',e=>{const m=$('#menu');if(!m.hidden&&!m.contains(e.target)){closeMenu();if(e.target.id==='mscrim'){e.preventDefault();UI.eat=Date.now()}}},true);
document.addEventListener('click',e=>{const b=e.target.closest&&e.target.closest('[data-mi]');if(!b)return;e.stopPropagation();const x=menuItems[+b.dataset.mi];if(!x)return;const r=b.getBoundingClientRect();
 if(x.menu){openMenu(b,typeof x.menu==='function'?x.menu():x.menu);return}if(!x.keep)closeMenu();if(x.run)x.run(b,r)},true);
/* lista com busca dentro do menu */
function pickMenu(at,getItems,opts){opts=opts||{};const html='<div style="padding:4px 4px 6px"><input id="pk" placeholder="'+esc(opts.ph||'Buscar…')+'" autocomplete="off"></div><div id="pkl"></div>';
 openMenu(at,html,{w:300,onClose:opts.onClose,onOpen:m=>{const inp=m.querySelector('#pk');const draw=()=>{m.querySelector('#pkl').innerHTML=menuHtml(getItems(inp.value.trim()).slice(0,60))||'<p class="none" style="padding:8px">Nada encontrado.</p>'};
  inp.oninput=draw;inp.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();const f=m.querySelector('[data-mi]');if(f)f.click()}};draw();setTimeout(()=>inp.focus(),30)}})}

/* ---------- janelas ---------- */
let dlgOpts=null;
function closeDialog(){const o=$('#modal-root .ov');if(!o||o.classList.contains('bye'))return;const f=dlgOpts&&dlgOpts.onClose;dlgOpts=null;o.classList.add('bye');setTimeout(()=>o.remove(),200);if(f)f()}
function dialog(o){$('#modal-root').innerHTML='';closeMenu();dlgOpts=o;const foot=o.foot||[];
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
const TITLES={inicio:'Início',caixa:'Caixa de entrada',calendario:'Calendário',tarefas:'Planner',noticias:'Notícias',livros:'Livros',filmes:'Filmes e séries',foco:'Foco',financas:'Finanças',cofre:'Cofre',revisoes:'Revisões',sessao:'Revisões',notas:'Páginas',bases:'Bases',quadros:'Quadros',grafo:'Mapa de conexões',temas:'Temas',lixeira:'Lixeira',config:'Configurações'};
const NICON={inicio:'home',caixa:'inbox',calendario:'cal',tarefas:'task',noticias:'news',livros:'book',filmes:'film',foco:'cat',financas:'wallet',cofre:'lock',revisoes:'refresh',notas:'page',quadros:'board',grafo:'graph',temas:'tag',lixeira:'trash',config:'gear'};
const IDKEY={pagina:'pageId',bases:'baseId',quadro:'boardId',tema:'theme'};
function hashOf(){const k=IDKEY[UI.view];return '#v='+UI.view+(k&&UI[k]!=null?'&id='+encodeURIComponent(UI[k]):'')}
function readHash(){const m=location.hash.match(/^#v=([a-z]+)(?:&id=(.*))?$/);if(!m)return false;const v=m[1]==='sessao'?'revisoes':m[1];UI.view=v;if(IDKEY[v])UI[IDKEY[v]]=m[2]?decodeURIComponent(m[2]):null;return true}
let depth=0;
function go(view,id,o){o=o||{};closeMenu();closeDialog();document.body.classList.remove('side-open');flushEditor();markPlace();
 const before=hashOf();UI.view=view;if(IDKEY[view]&&id!==undefined)UI[IDKEY[view]]=id;const h=hashOf();
 if(h!==before||o.force){if(o.replace)history.replaceState(null,'',location.pathname+location.search+h);else{history.pushState(null,'',location.pathname+location.search+h);depth++}}
 render();$('#main').scrollTop=0}
window.addEventListener('popstate',()=>{if(document.querySelector('.ov:not(.bye)')||!$('#menu').hidden||document.body.classList.contains('side-open')){closeMenu();closeDialog();document.body.classList.remove('side-open');history.pushState(null,'',location.pathname+location.search+hashOf());return}
 depth=Math.max(0,depth-1);flushEditor();if(readHash()){render();toPlace()}});
function openPage(id){if(/^livro:/.test(id))return Livros.open(String(id).slice(6));if(/^filme:/.test(id))return Filmes.open(String(id).slice(6));const it=itemById(id);if(!it)return toast('Página não encontrada.');if(isDeleted(it))return toast('Esta página está na lixeira.');
 try{const k='ld-recent:'+(currentOwnerId||'guest'),l=[String(id),...JSON.parse(localStorage.getItem(k)||'[]').filter(x=>x!==String(id))].slice(0,14);localStorage.setItem(k,JSON.stringify(l))}catch(e){}
 go('pagina',id)}
const NAVKEY=()=>LS_KEY+':nav:'+(currentOwnerId?'user-'+currentOwnerId:'guest');
function persistNav(){try{localStorage.setItem(NAVKEY(),JSON.stringify({view:UI.view==='sessao'?'revisoes':UI.view,pageId:UI.pageId,boardId:UI.boardId,theme:UI.theme,baseId:UI.baseId}));savePlace()}catch(e){}}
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
function put(sel,html){if(cache[sel]===html)return false;cache[sel]=html;$(sel).innerHTML=html;return true}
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
function group(key,label,body,add,def){const open=OPEN.get('s:'+key,def!==false);return '<div class="sgroup"><div class="shead"><button data-a="side-flip" data-k="s:'+key+'" data-d="'+(def!==false?1:'')+'" aria-expanded="'+open+'">'+esc(label)+'</button>'+(add||'')+'</div>'+(open?body:'')+'</div>'}
function renderSide(){const live=liveItems(),kids=new Map();live.forEach(i=>{if(i.parentId!=null&&itemById(i.parentId)&&!isDeleted(itemById(i.parentId))){const k=String(i.parentId);(kids.get(k)||kids.set(k,[]).get(k)).push(i)}});
 kids.forEach(l=>l.sort(byTitle));const cur=UI.view==='sessao'?'revisoes':UI.view,e0=new Set();
 const nav=(v,cnt,k)=>'<button class="si'+(cur===v?' on':'')+'" data-a="nav" data-v="'+v+'">'+icon(NICON[v])+'<span class="trunc">'+(v==='grafo'?'Mapa':TITLES[v])+'</span>'+(cnt?'<span class="cnt">'+cnt+'</span>':'')+(k?'<kbd>'+k+'</kbd>':'')+'</button>';
 const roots=live.filter(i=>(i.baseId==null||i.baseId===''||!baseById(i.baseId))&&(i.parentId==null||!itemById(i.parentId)||isDeleted(itemById(i.parentId)))).sort(byTitle),fav=live.filter(i=>i.pinned).sort(byTitle),t0=todayStr();
 const late=liveTasks().filter(t=>t.status!=='completed'&&t.due&&String(t.due).slice(0,10)<=t0).length;
 put('#sidebar','<div class="row" style="gap:0"><button class="brand sp" data-a="nav" data-v="inicio"><i>Li</i>LiDesigner</button>'+ib('side','panel','Recolher menu')+'</div>'+
  '<button class="si" data-a="search">'+icon('search')+'<span class="trunc">Buscar</span><kbd class="desk">Ctrl K</kbd></button>'+
  '<div class="sscroll">'+nav('inicio')+nav('caixa',liveInbox().length)+nav('calendario')+nav('tarefas',late)+nav('foco')+nav('temas')+nav('noticias')+nav('livros')+nav('filmes')+nav('financas')+nav('cofre')+nav('revisoes',revLive().filter(s=>s.dueDate&&revDue(s)).length)+
  (fav.length?group('fav','Favoritas',fav.map(i=>node(i,0,kids,e0)).join('')):'')+
  group('pag','Páginas',roots.slice(0,150).map(i=>node(i,0,kids,e0)).join('')+'<button class="si" data-a="new-page" style="color:var(--mut)">'+icon('plus')+'<span class="trunc">Nova página</span></button>',ib('nav','search','Ver todas as páginas','data-v="notas"')+ib('new-page','plus','Nova página'))+
  group('bas','Bases',S.bases.map(b=>{const its=live.filter(i=>same(i.baseId,b.id)).sort(byTitle),k='b:'+b.id,o=OPEN.get(k,false);return '<div class="si node'+(cur==='bases'&&same(UI.baseId,b.id)?' on':'')+'" data-a="base" data-id="'+esc(b.id)+'"><button class="tw'+(o?' open':'')+'" data-a="side-flip" data-k="'+esc(k)+'" aria-label="Abrir itens">'+icon('chevR')+'</button><span class="pi">'+(b.icon&&!/^line:data/.test(b.icon)?pageIcon(b.icon):icon('base'))+'</span><span class="trunc">'+esc(b.name)+'</span><span class="na">'+ib('base-menu','dots','Ações','data-id="'+esc(b.id)+'"')+ib('base-new','plus','Novo item','data-id="'+esc(b.id)+'"')+'</span></div>'+(o?its.slice(0,40).map(i=>node(i,1,kids,e0)).join(''):'')}).join(''),ib('base-create','plus','Nova base'))+
  group('mais','Mais',nav('quadros')+nav('grafo')+nav('lixeira')+nav('config'))+'</div>')}
function crumbs(){const out=[];if(UI.view==='pagina'){let c=itemById(UI.pageId),g=0;const ch=[];while(c&&g++<8){ch.unshift(c);c=c.parentId!=null?itemById(c.parentId):null}
  const b=ch[0]&&baseById(ch[0].baseId);if(b)out.push(['base',b.id,b.name,null]);ch.forEach(p=>out.push(['page',p.id,p.title||'Sem título',p.icon]))}
 else if(UI.view==='bases'){const b=baseById(UI.baseId),p=b&&b.parentPageId&&itemById(b.parentPageId);if(p&&!isDeleted(p))out.push(['page',p.id,p.title||'Sem título',p.icon]);out.push(['base',b&&b.id,b?b.name:'Bases'])}
 else if(UI.view==='quadro'){out.push(['nav','quadros','Quadros']);const b=boardById(UI.boardId);if(b)out.push(['',0,b.name||'Quadro'])}
 else if(UI.view==='tema'){out.push(['nav','temas','Temas'],['',0,'@'+UI.theme])}else out.push(['',0,TITLES[UI.view]||'']);
 const l=isMob()?out.slice(-1):out;return l.map((c,i)=>(i?'<span class="mut" style="opacity:.5">/</span>':'')+'<button class="btn ghost sm trunc" style="max-width:'+(isMob()?'46vw':'220px')+';display:inline-flex" '+(c[0]?'data-a="'+c[0]+'" data-id="'+esc(c[1])+'" data-v="'+esc(c[1])+'"':'')+'>'+(c[3]?'<span class="pi">'+pageIcon(c[3])+'</span>':'')+'<span class="trunc">'+esc(c[2])+'</span></button>').join('')}
/* força tudo: envia o que falta, baixa da nuvem, Google, finanças e versão nova do app */
A['refresh-all']=async()=>{if(UI.sync)return;if(navigator.onLine===false){toast('Sem internet. O que você fez está guardado neste aparelho.');return}
 if(document.activeElement&&document.activeElement.isContentEditable)document.activeElement.blur();const spin=v=>{UI.sync=v;const b=$('#rfb');if(b)b.classList.toggle('spin',v)};spin(true);
 const t0=Date.now();let r=null;try{r=window.CloudAPI&&CloudAPI.refreshAll?await CloudAPI.refreshAll():null}catch(e){r={ok:false}}
 await new Promise(k=>setTimeout(k,Math.max(0,700-(Date.now()-t0))));spin(false);if(!busy())render();toast(r&&r.ok?'Tudo atualizado':r&&r.guest?'Entre na sua conta para buscar o que está na nuvem':'Não consegui atualizar agora. Tente de novo em instantes.')};
function renderTop(){const it=UI.view==='pagina'?itemById(UI.pageId):null,closed=document.body.classList.contains('side-closed');
 const slot=$('#cloud-btn');if(slot)slot.remove();cache['#topbar']=null;
 put('#topbar',(isMob()&&depth&&!['inicio','calendario','tarefas'].includes(UI.view)?ib('back','back','Voltar'):isMob()||closed?ib('side','menu','Abrir menu'):'')+'<div class="row sp" style="gap:0;overflow:hidden">'+crumbs()+'</div>'+
  (it&&!isDeleted(it)?'<span class="mut small desk" style="padding:0 8px;white-space:nowrap">Editada '+esc(fmtDate(it.updatedAt))+'</span>'+ib('share','share','Compartilhar','data-id="'+esc(it.id)+'"')+'<button class="ib star'+(it.pinned?' on':'')+'" data-a="pin" data-id="'+esc(it.id)+'" aria-label="Favoritar" title="Favoritar">'+icon('star')+'</button>':'')+
  '<span id="cloud-slot"></span><button class="ib'+(UI.sync?' spin':'')+'" id="rfb" data-a="refresh-all" aria-label="Atualizar" title="Atualizar">'+icon('sync')+'</button>'+(it?ib('page-menu','dots','Mais ações','data-id="'+esc(it.id)+'" data-full="1"'):ib('top-menu','dots','Mais opções')));
 if(window.CloudAPI&&CloudAPI.mountBtn)CloudAPI.mountBtn();
 const b=(v,l,ic)=>'<button class="'+(UI.view===v?'on':'')+'" data-a="nav" data-v="'+v+'">'+icon(ic||NICON[v])+l+'</button>';
 put('#bottomnav',b('inicio','Início')+b('calendario','Agenda')+'<button class="plus" data-a="create" aria-label="Criar">'+icon('plus')+'</button>'+b('tarefas','Planner')+b('financas','Finanças'))}

/* ---------- ações gerais ---------- */
document.addEventListener('click',e=>{if(UI.eat&&Date.now()-UI.eat<90){UI.eat=0;e.preventDefault();e.stopPropagation();return}
 const el=e.target.closest&&e.target.closest('[data-a]');if(!el||e.target.closest('a[href]')&&!e.target.closest('a[href]').contains(el))return;
 if(el.classList.contains('desk')&&isMob())return;const f=A[el.dataset.a];if(f)f(el,e,el.dataset)});
document.addEventListener('contextmenu',e=>{const el=e.target.closest('[data-ctx]');if(!el||e.target.closest('input'))return;e.preventDefault();const f=A[el.dataset.ctx+'-menu'];if(f)f({dataset:el.dataset,getBoundingClientRect:()=>({left:e.clientX,right:e.clientX,top:e.clientY,bottom:e.clientY})},e,el.dataset)});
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
 side:()=>{const b=document.body.classList;if(isMob())b.toggle('side-open');else{b.toggle('side-closed');try{localStorage.setItem('ld-side',b.contains('side-closed')?'1':'')}catch(e){}renderTop()}},
 'side-close':()=>document.body.classList.remove('side-open'),
 'side-flip':(el,e,d)=>{OPEN.flip(d.k,d.d==='1');renderSide()},
 'new-page':(el,e,d)=>{if(d.parent)try{const o=JSON.parse(localStorage.getItem('ld-open')||'{}');o['p:'+d.parent]=true;localStorage.setItem('ld-open',JSON.stringify(o))}catch(x){}createPage({parentId:d.parent||null,date:d.date||null})},
 'new-task':(el,e,d)=>taskForm(null,{due:d.date,listId:d.list,kanban:d.k}),'new-event':(el,e,d)=>eventForm(null,{date:d.date,time:d.time}),capture:()=>capture(),
 'top-menu':el=>openMenu(el,[{t:document.documentElement.dataset.theme==='dark'?'Tema claro':'Tema escuro',icon:document.documentElement.dataset.theme==='dark'?'sun':'moon',run:A.theme},{t:'Conta e sincronização',icon:'cloud',run:account},{t:'Exportar backup',icon:'download',run:exportJson},'-',{t:'Lixeira',icon:'trash',run:()=>go('lixeira')},{t:'Configurações',icon:'gear',run:()=>go('config')}],{right:true})});
function account(){if(window.CloudAPI&&CloudAPI.openPanel)CloudAPI.openPanel();else toast('A sincronização ainda está carregando.')}
function createMenu(at,date){openMenu(at,[{t:'Página',icon:'page',run:()=>createPage({date:date||null})},{t:'Página a partir de um modelo',icon:'copy',run:()=>templates(date)},{t:'Tarefa',icon:'task',run:()=>taskForm(null,{due:date})},{t:'Evento',icon:'cal',run:()=>eventForm(null,{date})},{t:'Gasto ou ganho',icon:'wallet',run:()=>Fin.form(null,{date})},{t:'Livro',icon:'book',run:()=>Livros.search()},{t:'Filme ou série',icon:'film',run:()=>Filmes.search()},{t:'Captura rápida',icon:'inbox',run:capture},'-',{t:'Base',icon:'base',run:()=>A['base-create']()},{t:'Quadro',icon:'board',run:()=>A['board-new']()}],{right:true})}
function createPage(p){const tpl=TEMPLATES.find(t=>t.id===S.settings.defaultTemplate);const it=newItem(Object.assign({blocks:[{id:uid(),type:'text',text:''}]},tpl&&!p.parentId?fromTpl(tpl):{},p));openPage(it.id);setTimeout(()=>{const t=$('#title');if(t)t.focus()},60);return it}
const fromTpl=t=>({title:t.title(),icon:t.icon,blocks:t.blocks.map(b=>({id:uid(),type:b[0],text:b[1]}))});
function templates(date){dialog({title:'Modelos',body:TEMPLATES.map(t=>'<button class="lr" data-a="tpl" data-id="'+t.id+'" data-date="'+(date||'')+'"><span class="pi">'+pageIcon(t.icon)+'</span><span class="t">'+esc(t.name)+'</span></button>').join('')})}
A.tpl=(el,e,d)=>{const it=newItem(Object.assign(fromTpl(TEMPLATES.find(t=>t.id===d.id)),{date:d.date||null}));openPage(it.id)};
function trashIt(coll,x,label){const at=NOW(),before=x.updatedAt;x.deletedAt=at;x.updatedAt=at;save();const here=coll==='item'&&UI.view==='pagina'&&same(UI.pageId,x.id)||coll==='board'&&UI.view==='quadro';
 if(here)go(coll==='board'?'quadros':x.parentId&&itemById(x.parentId)?'pagina':'inicio',x.parentId||undefined,{replace:true});else render();
 toast(label+' na lixeira',()=>{const y={item:itemById,task:taskById,event:eventById,board:boardById,inbox:id=>S.inbox.find(i=>same(i.id,id)),book:id=>S.books.find(i=>same(i.id,id)),show:id=>S.shows.find(i=>same(i.id,id))}[coll](x.id);if(y)restore(coll,y);render()})}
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
document.addEventListener('pointerdown',e=>{if(e.button||!e.isPrimary)return;const el=e.target.closest('[data-drag]');if(!el||e.target.closest('input,textarea,select,[contenteditable=true],.ck,.ib,.tw'))return;
 const touch=e.pointerType!=='mouse',x0=e.clientX,y0=e.clientY;let g=null,over=null,timer=null,ready=!touch,ox,oy;const [type,...rest]=el.dataset.drag.split(':'),id=rest.join(':');
 const start=()=>{const r=el.getBoundingClientRect();g=el.cloneNode(true);g.classList.add('dghost');g.removeAttribute('data-drag');Object.assign(g.style,{width:r.width+'px',left:r.left+'px',top:r.top+'px',background:g.style.background||'var(--pop)',borderRadius:'10px'});document.body.append(g);ox=x0-r.left;oy=y0-r.top;document.body.classList.add('dragging');el.style.opacity=.35;if(touch&&navigator.vibrate)navigator.vibrate(12)};
 const mv=ev=>{if(!g){const d=Math.hypot(ev.clientX-x0,ev.clientY-y0);if(!ready){if(d>9)end();return}if(d<5)return;start()}
  ev.preventDefault();g.style.left=ev.clientX-ox+'px';g.style.top=ev.clientY-oy+'px';g.style.display='none';const t=document.elementFromPoint(ev.clientX,ev.clientY);g.style.display='';const n=t&&t.closest('[data-drop]');const sc=t&&t.closest('.kb,.sscroll,#main');
  if(sc){const r=sc.getBoundingClientRect();if(ev.clientX>r.right-40)sc.scrollLeft+=12;if(ev.clientX<r.left+40)sc.scrollLeft-=12;if(ev.clientY>r.bottom-50)sc.scrollTop+=10;if(ev.clientY<r.top+40)sc.scrollTop-=10}
  if(n!==over){if(over)over.classList.remove('over');over=n;if(n)n.classList.add('over')}};
 const tm=ev=>{if(g)ev.preventDefault()};
 const end=()=>{clearTimeout(timer);window.removeEventListener('pointermove',mv);window.removeEventListener('pointerup',up);window.removeEventListener('pointercancel',end);document.removeEventListener('touchmove',tm);el.style.opacity='';if(over)over.classList.remove('over');if(g){g.remove();g=null}document.body.classList.remove('dragging')};
 const up=ev=>{const was=g,t=over;end();if(was){UI.eat=Date.now();if(t&&t!==el){const [k,...r]=t.dataset.drop.split(':'),f=DROP[type+'>'+k];if(f)f(id,r.join(':'),t,ev)}}};
 if(touch)timer=setTimeout(()=>{ready=true;start()},380);
 window.addEventListener('pointermove',mv,{passive:false});window.addEventListener('pointerup',up);window.addEventListener('pointercancel',end);document.addEventListener('touchmove',tm,{passive:false})});
DROP['item>node']=(id,to)=>{if(same(id,to))return;const it=itemById(id);let p=itemById(to),g=0;while(p&&g++<30){if(same(p.id,id))return toast('Uma página não cabe dentro dela mesma.');p=p.parentId!=null?itemById(p.parentId):null}const old=it.parentId;it.parentId=itemById(to).id;touch(it);save();render();toast('Movida para dentro de '+(itemById(to).title||'Sem título'),()=>{const x=itemById(id);x.parentId=old;touch(x);save();render()})};

/* ---------- backup ---------- */
function download(data,name,type){const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([data],{type:type||'application/json'}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),3000)}
function exportJson(){download(JSON.stringify(Object.assign({},S,{exportedAt:NOW(),finance:window.Fin?Fin.all():[]}),null,1),'lidesigner-backup-'+todayStr()+'.json');toast('Backup baixado')}
function importJson(file){file.text().then(txt=>{const d=JSON.parse(txt);if(!d||!Array.isArray(d.items))throw 0;const fin=d.finance;delete d.finance;
  ['tasks','events'].forEach(k=>(d[k]||[]).forEach(x=>{if(!x.googleId){x._origin='import';x._googleUpload='blocked-import';delete x._clientMutationId}}));
  ask('Importar backup','O conteúdo atual será trocado pelo do arquivo. Uma cópia do que existe hoje fica guardada em Configurações.','Importar',()=>{Backups.daily('antes-de-importar-'+Date.now()).then(()=>{S=normalize(d);S._importedAt=Date.now();S._googleSyncPausedUntil=Date.now()+30000;saveNow('import');if(fin&&window.Fin)Fin.merge(fin);go('inicio');render();toast('Backup importado')})})}).catch(()=>toast('Não consegui ler esse arquivo.'))}
/* repetições de séries já apagadas no Google: saem do arquivo depois de 2 dias */
setTimeout(function sweepHidden(){try{if(typeof ready!=='undefined'&&!ready)return setTimeout(sweepHidden,30000);const lim=Date.now()-2*864e5,open=new Set(S.events.filter(e=>e._series&&e.deletedAt&&!e._googleDeleteConfirmedAt).map(e=>e.googleId)),n=S.events.length;S.events=S.events.filter(e=>!(e._hide&&e.deletedAt&&+e._googleDeleteConfirmedAt<lim&&!open.has(e.recurringEventId)));if(S.events.length!==n)save()}catch(e){}},25000);
