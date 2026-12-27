/* LiDesigner — núcleo: estado, dados e regras.
   O formato do estado é o mesmo da versão anterior; cloud.js depende dele. */
"use strict";
const SEED = /*__SEED__*/{"version":2,"exportedAt":null,"bases":[{"id":1,"name":"Projetos","color":"#171717","icon":null,"properties":[],"views":[],"templates":[]},{"id":2,"name":"Notas","color":"#787774","icon":null,"properties":[],"views":[],"templates":[]},{"id":3,"name":"Áreas e pessoas","color":"#787774","icon":null,"properties":[],"views":[],"templates":[]}],"items":[],"relations":[],"boards":[],"settings":{"autoReview":true,"calendarShow":{"events":true,"notes":true,"tasks":true},"calendarView":"mes","colorMode":"claro","homeCalView":"3dias","homeSections":{"hidden":[],"order":["hoje","calendario","prazos","acessos","revisoes","sugestoes"]},"navOrder":["inicio","notas","calendario","revisoes","tarefas","bases","quadros","grafo","temas"],"navPinned":["inicio","notas","calendario","revisoes","tarefas"],"quickLinks":{"added":[],"order":null,"removed":[]},"viewSavedAt":null},"reviews":{"sets":[],"cards":[],"attempts":[],"topics":[]},"inbox":[],"calendars":[{"id":"cal-padrao","name":"Pessoal","color":"azul"}],"events":[],"taskLists":[{"id":"lista-padrao","title":"Tarefas"}],"tasks":[]};
"use strict";
/* ============ Constantes ============ */
const LS_KEY='calendario-anotacoes-publico-v1';
const PASTEL={cinza:['#787774','#F1F1EF'],marrom:['#9F6B53','#F4EEEE'],laranja:['#D9730D','#FBECDD'],amarelo:['#CB912F','#FBF3DB'],verde:['#448361','#EDF3EC'],azul:['#337EA9','#E7F3F8'],roxo:['#9065B0','#F6F3F9'],rosa:['#C14C8A','#FAF1F5'],vermelho:['#D44C47','#FDEBEC']};
const PASTEL_DARK={cinza:['#B8B8B4','#2E2E2C'],marrom:['#C99B83','#3A2E28'],laranja:['#E89A4E','#3D2C1C'],amarelo:['#DDB45E','#3A331C'],verde:['#6FA98C','#22352B'],azul:['#6AA8C8','#1F3038'],roxo:['#B18FC9','#322A3A'],rosa:['#D484B0','#38242F'],vermelho:['#E07B76','#3D2423']};
const COLOR_ALIAS={gray:'cinza',grey:'cinza',brown:'marrom',orange:'laranja',yellow:'amarelo',green:'verde',blue:'azul',purple:'roxo',pink:'rosa',red:'vermelho',default:null,padrao:null,nenhuma:null};
const NAVS={inicio:'Início',notas:'Páginas',calendario:'Calendário',revisoes:'Revisões',tarefas:'Planner',bases:'Bases',quadros:'Quadros',grafo:'Grafo',temas:'Temas'};
const STATUS_LABEL={sem_status:'Sem status',a_fazer:'A fazer',em_andamento:'Em andamento',concluido:'Concluído'};
const MESES=['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];
const DIAS=['dom','seg','ter','qua','qui','sex','sáb'];
const QL_DEFAULTS=[]; /* nenhum acesso pessoal embutido: cada conta adiciona os seus */
const HOME_SECTIONS={hoje:'Hoje',calendario:'Calendário',prazos:'Próximos prazos',acessos:'Acessos rápidos',revisoes:'Revisões de hoje',sugestoes:'Sugestões de notas'};
const ICON_PATHS={
 home:'M3 11l9-8 9 8M5 9v11h14V9M9 20v-6h6v6',page:'M6 2h9l5 5v15H6zM14 2v6h6',cal:'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
 check:'M4 12l5 5L20 6',task:'M4 6l2 2 4-4M12 6h8M4 13l2 2 4-4M12 13h8M4 20h16',base:'M4 4h16v16H4zM4 9h16M9 9v11',
 board:'M4 4h16v12H4zM12 16v4M8 20h8',graph:'M6 6a3 3 0 1 0 .01 0M18 8a3 3 0 1 0 .01 0M9 18a3 3 0 1 0 .01 0M8 7l7 1M7 9l1 6M16 10l-5 6',
 tag:'M3 3h8l10 10-8 8L3 11zM7 7h.01',moon:'M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z',sun:'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2M12 20v2M2 12h2M20 12h2M4 4l2 2M18 18l2 2M20 4l-2 2M6 18l-2 2',
 dots:'M12 5h.01M12 12h.01M12 19h.01',back:'M15 5l-7 7 7 7',search:'M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12zM16 16l5 5',
 news:'M4 4h13v16H6a2 2 0 0 1-2-2zM17 9h3v9a2 2 0 0 1-2 2M7.5 8h6M7.5 12h6M7.5 16h4',plus:'M12 5v14M5 12h14',star:'M12 3l2.7 5.6 6.1.8-4.5 4.2 1.1 6L12 16.7 6.6 19.6l1.1-6L3.2 9.4l6.1-.8z',
 trash:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6',copy:'M9 9h11v11H9zM5 15H4V4h11v1',
 edit:'M4 20h4L20 8l-4-4L4 16zM14 6l4 4',eye:'M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
 eyeoff:'M3 3l18 18M10 6c.6-.2 1.3-.3 2-.3 6.5 0 10 6.3 10 6.3a17 17 0 0 1-3 3.7M6 8A16 16 0 0 0 2 12s3.5 6.3 10 6.3c1.5 0 2.9-.4 4.1-1',
 gear:'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19 12a7 7 0 0 0-.1-1.2l2-1.5-2-3.4-2.3 1a7 7 0 0 0-2-1.2L14.2 3h-4l-.4 2.7a7 7 0 0 0-2 1.2l-2.3-1-2 3.4 2 1.5A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.5 2 3.4 2.3-1a7 7 0 0 0 2 1.2l.4 2.7h4l.4-2.7a7 7 0 0 0 2-1.2l2.3 1 2-3.4-2-1.5c.1-.4.1-.8.1-1.2z',
 book:'M4 3h13a3 3 0 0 1 3 3v15H7a3 3 0 0 1-3-3zM4 18a3 3 0 0 1 3-3h13',link:'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 1 0-6-6l-1.5 1.5M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 1 0 6 6L12.5 17.5',
 x:'M5 5l14 14M19 5L5 19',chevR:'M9 5l7 7-7 7',chevL:'M15 5l-7 7 7 7',ext:'M14 4h6v6M20 4L11 13M9 5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h13a1 1 0 0 0 1-1v-4',
 save:'M5 3h11l5 5v13H5zM8 3v5h8V3M8 21v-7h8v7',download:'M12 3v12M6 10l6 6 6-6M4 21h16',upload:'M12 15V3M6 8l6-6 6 6M4 21h16',
 sync:'M20 11a8 8 0 0 0-14.3-4L3.5 9.5M3.5 4.5v5h5M4 13a8 8 0 0 0 14.3 4l2.2-2.5M20.5 19.5v-5h-5',refresh:'M20 12a8 8 0 1 1-2.3-5.6M20 3v5h-5',filter:'M3 5h18l-7 8v6l-4-2v-4z',clock:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
 pin:'M9 3h6l-1 7 3 3H7l3-3zM12 13v8',palette:'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2s-.5-1.5.5-2.5S17 16 18.5 16A3.5 3.5 0 0 0 22 12.5C21.8 7.3 17.5 3 12 3zM7 10h.01M11 7h.01M16 8h.01',
 grip:'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01',arrow:'M4 12h15M14 6l6 6-6 6',
 folder:'M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
 note:'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4',heart:'M12 20s-7-4.5-9-9a5 5 0 0 1 9-3 5 5 0 0 1 9 3c-2 4.5-9 9-9 9z',
 light:'M9 18h6M10 21h4M12 3a6 6 0 0 1 4 10c-.7.6-1 1.3-1 2H9c0-.7-.3-1.4-1-2a6 6 0 0 1 4-10z',
 target:'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 13a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
 grad:'M2 9l10-5 10 5-10 5zM6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5M22 9v6',work:'M3 8h18v12H3zM9 8V5h6v3M3 13h18',
 home2:'M3 11l9-8 9 8M5 9v11h14V9',music:'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
 leaf:'M5 19C5 10 12 4 20 4c0 9-5 15-13 15M5 19c3-6 7-10 11-12',code:'M8 6l-6 6 6 6M16 6l6 6-6 6',
 image:'M4 5h16v14H4zM4 16l5-5 3 3 4-4 4 4M9 9h.01',calendar:'M4 5h16v16H4zM4 10h16M8 3v4M16 3v4',
 bell:'M6 9a6 6 0 0 1 12 0c0 5 2 6 2 6H4s2-1 2-6M10 20a2 2 0 0 0 4 0',inbox:'M3 13l3-8h12l3 8v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zM3 13h6l1 2h4l1-2h6',
 share:'M12 3v13M7 8l5-5 5 5M5 13v7h14v-7',menu:'M4 7h16M4 12h16M4 17h16',panel:'M4 4h16v16H4zM9 4v16',sort:'M7 4v13M4 7l3-3 3 3M17 20V7M14 17l3 3 3-3',group:'M4 6h16M4 12h10M4 18h13',sliders:'M5 7h9M18 7h1M5 12h3M12 12h7M5 17h11M20 17h-1M16 5v4M10 10v4M18 15v4',list:'M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01',columns:'M4 4h4v16H4zM10 4h4v16h-4zM16 4h4v16h-4z',week:'M4 5h16v16H4zM4 10h16M9.3 10v11M14.7 10v11M8 3v4M16 3v4',gallery:'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',layers:'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5'};
const NAV_ICON={inicio:'home',notas:'page',calendario:'cal',revisoes:'refresh',tarefas:'task',bases:'base',quadros:'board',grafo:'graph',temas:'tag'};
function icon(name,cls){const p=ICON_PATHS[name]||ICON_PATHS.page;return '<svg class="'+(cls||'')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+p+'"/></svg>'}
function pageIcon(ic){if(!ic)return icon('page');if(typeof ic==='string'&&ic.startsWith('line:'))return icon(ic.slice(5));return '<span>'+esc(ic)+'</span>'}
/* ============ Helpers ============ */
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
function esc(s){return String(s==null?'':s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function uid(){return 'id'+Date.now().toString(36)+Math.random().toString(36).slice(2,9)}
function todayStr(d){d=d||new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
function parseDate(s){if(!s)return null;const d=new Date(s.length<=10?s+'T12:00:00':s);return isNaN(d)?null:d}
function fmtDate(s){const d=parseDate(s);if(!d)return '';const t=todayStr();const ds=todayStr(d);
 if(ds===t)return 'hoje';const tm=new Date();tm.setDate(tm.getDate()+1);if(ds===todayStr(tm))return 'amanhã';
 const y=new Date();y.setDate(y.getDate()-1);if(ds===todayStr(y))return 'ontem';
 return d.getDate()+' de '+MESES[d.getMonth()].slice(0,3)+(d.getFullYear()!==new Date().getFullYear()?' de '+d.getFullYear():'')}
function fmtTime(s){const d=parseDate(s);if(!d||(s&&s.length<=10))return '';return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}
function addDays(d,n){const x=new Date(d);x.setDate(x.getDate()+n);return x}
function colorName(c){if(!c||typeof c!=='string')return null;const k=c.toLowerCase().trim();if(PASTEL[k])return k;return COLOR_ALIAS[k]||null}
function pastel(c){if(typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c.trim())){const h=c.trim();return[h,h+'2b']}const n=colorName(c);if(!n)return null;return (document.documentElement.dataset.theme==='dark'?PASTEL_DARK:PASTEL)[n]}
/* Cores do Google Agenda: o evento usa a cor própria (colorId, quando a
   pessoa pintou o evento no Google) ou a cor do calendário
   (backgroundColor/foregroundColor que vêm na sincronização) — cheia,
   igual ao Google, sem virar pastel nem cartão branco. */
const GOOGLE_EVENT_COLORS={'1':'#7986cb','2':'#33b679','3':'#8e24aa','4':'#e67c73','5':'#f6bf26','6':'#f4511e','7':'#039be5','8':'#616161','9':'#3f51b5','10':'#0b8043','11':'#d50000'};
function hexColor(c){return typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c.trim())?c.trim().toLowerCase():null}
function contrastOn(hex){const r=parseInt(hex.slice(1,3),16),g=parseInt(hex.slice(3,5),16),b=parseInt(hex.slice(5,7),16);return (0.299*r+0.587*g+0.114*b)/255>0.62?'#1d1d1d':'#ffffff'}
function mixHex(hex,target,amt){const c=i=>parseInt(hex.slice(i,i+2),16),t=i=>parseInt(target.slice(i,i+2),16);
 const m=i=>Math.round(c(i)+(t(i)-c(i))*amt).toString(16).padStart(2,'0');
 return '#'+m(1)+m(3)+m(5)}
function googleEventFullColors(ev){if(!ev)return null;const cal=(S.calendars||[]).find(c=>String(c.id)===String(ev.calendarId))||{};
 const own=hexColor(ev.googleColor)||GOOGLE_EVENT_COLORS[String(ev.googleColorId||ev.colorId||'')]||null;
 const bg=own||hexColor(cal.color)||(pastel(cal.color)?pastel(cal.color)[0]:null);
 if(!bg)return null;
 const fg=own?contrastOn(bg):(hexColor(cal.foregroundColor)||contrastOn(bg));
 return [fg,bg]}
/* Versão clarinha da cor do Google (pedido dela): fundo pastel da mesma
   cor, texto num tom escuro dela e borda um pouco mais forte. No tema
   escuro, o pastel vira tom fechado da mesma cor. */
function googleEventColors(ev){const full=googleEventFullColors(ev);if(!full)return null;
 const cor=full[1],dark=document.documentElement.dataset.theme==='dark';
 return dark?[mixHex(cor,'#ffffff',0.38),mixHex(cor,'#191919',0.72),mixHex(cor,'#191919',0.45)]
  :[mixHex(cor,'#000000',0.48),mixHex(cor,'#ffffff',0.62),mixHex(cor,'#ffffff',0.32)]}
function calendarColors(cal){if(!cal)return null;const bg=hexColor(cal.color)||(pastel(cal.color)?pastel(cal.color)[0]:null);if(!bg)return null;return [hexColor(cal.foregroundColor)||contrastOn(bg),bg]}
function plainText(s){return String(s==null?'':s).replace(/<[^>]+>/g,'').replace(/\[\[([^\]]+)\]\]/g,'$1')}
/* ============ Estado ============ */
function emptyState(){return{version:2,exportedAt:null,bases:[],items:[],relations:[],boards:[],
 settings:{autoReview:true,calendarShow:{events:true,notes:true,tasks:true},hiddenCalendars:[],calendarView:'mes',colorMode:'claro',homeCalView:'3dias',homeSections:{hidden:[],order:[]},navOrder:Object.keys(NAVS),navPinned:['inicio','notas','calendario','revisoes','tarefas'],quickLinks:{added:[],order:null,removed:[]},viewSavedAt:null,graph:{force:1,distance:130,nodeSize:1,labels:true,showPages:true,showThemes:true,showBases:true,showTasks:true,showEvents:true,showCalendars:true,local:false},defaultTemplate:'sem-modelo',tasksMode:'lista',baseViews:{},sideCollapsed:{}},
 reviews:{sets:[],cards:[],attempts:[],topics:[]},inbox:[],books:[],
 calendars:[{id:'cal-padrao',name:'Pessoal',color:'azul'}],events:[],
 taskLists:[{id:'lista-padrao',title:'Tarefas'}],tasks:[]}}
function markLocalCreate(x){const now=new Date().toISOString();x._origin='local-create';x._googleUpload='pending';x._clientMutationId=String(x.id);x._localCreatedAt=now;return x}
function isMirrorLocal(x,kind){return !!(x&&!x.googleId&&(x._mirror||x.source==='google'||(kind==='task'?/^(task|gtask)-\d+$/:kind==='event'?/^ev-\d+$/: /^(ev|task|gtask)-\d+$/).test(String(x.id))))}
function normalize(st){
 const e=emptyState();st=st&&typeof st==='object'?st:{};
 for(const k of['bases','items','relations','boards','calendars','events','taskLists','tasks','inbox','books'])if(!Array.isArray(st[k]))st[k]=e[k];
 st.settings=Object.assign({},e.settings,st.settings||{});
 st.settings.calendarShow=Object.assign({},e.settings.calendarShow,st.settings.calendarShow||{});
 st.settings.homeSections=Object.assign({hidden:[],order:[]},st.settings.homeSections||{});
 st.settings.quickLinks=Object.assign({added:[],order:null,removed:[],deletedIds:[]},st.settings.quickLinks||{});
 if(!Array.isArray(st.settings.quickLinks.added))st.settings.quickLinks.added=[];
 if(!Array.isArray(st.settings.quickLinks.removed))st.settings.quickLinks.removed=[];
 if(!Array.isArray(st.settings.quickLinks.deletedIds))st.settings.quickLinks.deletedIds=[];
 st.settings.quickLinks.added=st.settings.quickLinks.added.filter(q=>q&&q.id!=null&&q.url&&!st.settings.quickLinks.deletedIds.map(String).includes(String(q.id)));
 st.settings.graph=Object.assign({force:1,distance:130,nodeSize:1,labels:true,showPages:true,showThemes:true,showBases:true,local:false},st.settings.graph||{});
 if(!st.settings.defaultTemplate)st.settings.defaultTemplate='sem-modelo';
 if(!st.settings.tasksMode)st.settings.tasksMode='lista';
 if(!st.settings.baseViews||typeof st.settings.baseViews!=='object')st.settings.baseViews={};
 if(!st.settings.sideCollapsed||typeof st.settings.sideCollapsed!=='object')st.settings.sideCollapsed={};
 if(!Array.isArray(st.settings.hiddenCalendars))st.settings.hiddenCalendars=[];
 if(!Array.isArray(st.settings.navOrder)||!st.settings.navOrder.length)st.settings.navOrder=e.settings.navOrder;
 if(!Array.isArray(st.settings.navPinned))st.settings.navPinned=e.settings.navPinned;
 st.reviews=Object.assign({sets:[],cards:[],attempts:[],topics:[]},st.reviews||{});
 for(const k of['sets','cards','attempts','topics'])if(!Array.isArray(st.reviews[k]))st.reviews[k]=[];
 st.items.forEach(it=>{it.blocks=Array.isArray(it.blocks)?it.blocks:[];it.props=it.props||{};it.tags=Array.isArray(it.tags)?it.tags:[];it.title=it.title||'';if(!Array.isArray(it.reminders))it.reminders=[]});
 {const u=l=>{const s=new Set();return l.filter(x=>{const k=String(x&&x.id);if(s.has(k))return false;s.add(k);return true})};st.calendars=u(st.calendars);st.taskLists=u(st.taskLists);
  /* agenda antiga importada com o mesmo nome de uma do Google: fica só a do Google */
  const nm=c=>String(c.name||c.title||'').trim().toLowerCase(),g=new Map(st.calendars.filter(c=>c.source==='google'&&nm(c)).map(c=>[nm(c),c.id])),mv=new Map(st.calendars.filter(c=>c.source!=='google'&&!c.googleId&&g.has(nm(c))).map(c=>[String(c.id),g.get(nm(c))]));
  if(mv.size){st.events.forEach(e=>{if(e&&!e.googleId&&mv.has(String(e.calendarId)))e.calendarId=mv.get(String(e.calendarId))});st.calendars=st.calendars.filter(c=>!mv.has(String(c.id)))}}
 st.calendars.forEach(c=>{c.name=c.name||c.title||'Calendário';c.title=c.title||c.name});
 st.taskLists.forEach(l=>{l.title=l.title||l.name||'Tarefas';l.name=l.name||l.title});
 st.tasks.forEach(t=>{if(!Array.isArray(t.reminders))t.reminders=[];if(!Array.isArray(t.tags))t.tags=[];
  if(t.googleId){t.source='google';t._googleUpload=(t.deletedAt&&t._googleDeleteConfirmedAt)?'deleted':'uploaded'}else if(/^(task|gtask)-\d+$/.test(String(t.id))||t.source==='google'){t._mirror=true;t._origin=t._origin||'mirror';t._googleUpload='blocked-mirror'}
  else if(t._origin==='import')t._googleUpload='blocked-import';
  else if(!(t._origin==='local-create'&&t._clientMutationId&&(t._googleUpload==='pending'||t._googleUpload==='sending'))){t._googleUpload='held-unknown-origin'}
  if(!t.due&&t.date)t.due=String(t.date).slice(0,10);
  if(t.status==='concluido'||t.done===true)t.status='completed';else if(t.status==='a_fazer'||t.status==='em_andamento'||!t.status)t.status='needsAction';
  if(!t.kanban)t.kanban=t.status==='completed'?'concluido':'a_fazer';t.done=t.status==='completed';if(t.parentId===undefined)t.parentId=null});
 st.events.forEach(ev=>{if(!Array.isArray(ev.reminders))ev.reminders=[];
  if(ev.googleId){ev.source='google';ev._googleUpload=(ev.deletedAt&&ev._googleDeleteConfirmedAt)?'deleted':'uploaded'}else if(/^ev-\d+$/.test(String(ev.id))||ev.source==='google'){ev._mirror=true;ev._origin=ev._origin||'mirror';ev._googleUpload='blocked-mirror'}
  else if(ev._origin==='import')ev._googleUpload='blocked-import';
  else if(!(ev._origin==='local-create'&&ev._clientMutationId&&(ev._googleUpload==='pending'||ev._googleUpload==='sending'))){ev._googleUpload='held-unknown-origin'}
  if(!ev.startAt&&ev.date)ev.startAt=String(ev.date).slice(0,10)+'T'+(ev.startTime||ev.time||'00:00');
  if(!ev.endAt&&(ev.endDate||ev.date))ev.endAt=String(ev.endDate||ev.date).slice(0,10)+'T'+(ev.endTime||ev.startTime||ev.time||'00:00');
  if(ev.allDay===undefined)ev.allDay=!(ev.startTime||ev.time);
  if(Array.isArray(ev.recurrence)){ev.googleRecurrence=ev.recurrence;ev.recurrence=null}});
 st.inbox.forEach(c=>{c.text=c.text||'';if(!Array.isArray(c.tags))c.tags=[]});
 st.bases.forEach(b=>{b.properties=Array.isArray(b.properties)?b.properties:[];b.views=b.views||[];b.templates=b.templates||[]});
 st.boards.forEach(b=>{b.elements=Array.isArray(b.elements)?b.elements:[]});
 /* Nunca remover bases por itens zerados: isso apagava a evidência e
    impedia restaurar Cursos/Matérias/All In One após sync vazio. */
 if(!st.calendars.length)st.calendars=e.calendars;
 if(!st.taskLists.length)st.taskLists=e.taskLists;
 return st;
}
let S;
/* Isolamento multiusuário: cada conta tem sua própria cópia local
   (LS_KEY:user-<id>) e o modo sem conta usa LS_KEY:guest. A chave antiga
   sem dono (LS_KEY) é ignorada de propósito — ela podia conter dados de
   outra pessoa neste navegador e nunca deve aparecer para visitante ou
   para outra conta. */
let currentOwnerId=null;
function storageKey(ownerId){return LS_KEY+':'+(ownerId?'user-'+ownerId:'guest')}
function loadStateFor(ownerId){
 try{const raw=localStorage.getItem(storageKey(ownerId));
  const st=normalize(raw?JSON.parse(raw):(SEED?JSON.parse(JSON.stringify(SEED)):emptyState()));
  if(!raw)localStorage.setItem(storageKey(ownerId),JSON.stringify(st));
  return st;}
 catch(err){try{const raw=localStorage.getItem(storageKey(ownerId));if(raw)localStorage.setItem(storageKey(ownerId)+':ilegivel',raw)}catch(e){}
  return normalize(SEED?JSON.parse(JSON.stringify(SEED)):emptyState())}
}
/* Quem já entrou neste aparelho abre direto nos próprios dados, sem esperar a
   internet: a sessão guardada diz só de quem é a cópia local. A leitura e a
   gravação na nuvem continuam dependendo do login válido. */
function storedOwner(){try{const u=(window.APP_CONFIG||{}).SUPABASE_URL;if(!u)return null;
 const s=JSON.parse(localStorage.getItem('sb-'+new URL(u).hostname.split('.')[0]+'-auth-token')||'null');
 return s&&s.refresh_token&&s.user&&s.user.id?String(s.user.id):null}catch(e){return null}}
currentOwnerId=storedOwner();
S=loadStateFor(currentOwnerId);
let lastEmittedJson=null;
function emitStateChanged(source){try{const json=JSON.stringify(S);
 /* save/render repetido sem mudança real não avisa a nuvem de novo
    (era parte do ciclo Salvando/reenvio). Fonte cloud sempre emite:
    a camada de nuvem ignora, mas quem escuta pode precisar. */
 const emitKey=(currentOwnerId||'guest')+'|'+json;
 if(source!=='cloud'&&emitKey===lastEmittedJson)return;
 lastEmittedJson=emitKey;
 window.dispatchEvent(new CustomEvent('app-state-changed',{detail:{state:JSON.parse(json),source:source||'local',ownerId:currentOwnerId}}))}catch(e){}}
/* Gravação: as edições mudam S na hora; a cópia no aparelho é agrupada
   enquanto se digita e sempre gravada ao sair, trocar de aba ou de conta. */
let saveTimer=null,saveDirty=false;
function writeLocal(){saveDirty=false;
 try{localStorage.setItem(storageKey(currentOwnerId),JSON.stringify(S))}
 catch(e){toast('Este aparelho está sem espaço para salvar. Exporte um backup em Configurações.')}}
function flushSave(source){clearTimeout(saveTimer);saveTimer=null;if(!saveDirty)return;writeLocal();emitStateChanged(typeof source==='string'?source:'local')}
function save(){registerTombstones();saveDirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(flushSave,220)}
function saveSoon(){saveDirty=true;clearTimeout(saveTimer);saveTimer=setTimeout(flushSave,700)}
function saveNow(source){clearTimeout(saveTimer);registerTombstones();writeLocal();emitStateChanged(source||'local')}
window.addEventListener('pagehide',()=>flushSave());
window.addEventListener('beforeunload',()=>flushSave());
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='hidden')flushSave()});
/* Hooks para a camada de dados (Supabase/Google, outro agente). Sem config, o app segue 100% local. */
window.AppState={
 getState(){return JSON.parse(JSON.stringify(S))},
 /* Para a nuvem comparar conteúdo sem campo derivado virar "mudança" */
 normalizeState(st){return normalize(JSON.parse(JSON.stringify(st||{})))},
 getOwner(){return currentOwnerId},
 /* Troca a conta ativa: grava o estado atual na chave do dono anterior e
    carrega só a cópia local do novo dono (ou o padrão genérico). Logout
    (ownerId null) volta ao modo local limpo, sem mostrar dados da conta. */
 setOwner(ownerId){
  const next=ownerId?String(ownerId):null;
  if(next===currentOwnerId)return false;
  flushSave();
  try{localStorage.setItem(storageKey(currentOwnerId),JSON.stringify(S))}catch(e){}
  currentOwnerId=next;
  S=loadStateFor(next);applyTombstones();
  if(typeof onOwnerChanged==='function')onOwnerChanged();
  return true;
 },
 setState(state,opts){opts=opts||{};
  if(opts.ownerId!==undefined&&(opts.ownerId?String(opts.ownerId):null)!==currentOwnerId)return false;
  S=normalize(JSON.parse(JSON.stringify(state||{})));applyTombstones();saveNow(opts.source||'external');
  if(opts.render!==false&&typeof renderExternal==='function')renderExternal();return true}
};
const itemById=id=>S.items.find(i=>String(i.id)===String(id));
const baseById=id=>S.bases.find(b=>String(b.id)===String(id));
function itemStatus(it){return STATUS_LABEL[it.status]?it.status:'sem_status'}
/* data principal da base: a escolhida em dateKey ou a primeira coluna de data */
function datePropOf(b){return b?b.properties.find(p=>p.type==='date'&&p.key===b.dateKey)||b.properties.find(p=>p.type==='date'):null}
function itemDate(it){if(it.date)return it.date;const b=baseById(it.baseId);if(b){const p=datePropOf(b);if(p&&it.props[p.key])return it.props[p.key]}return null}
function applyTheme(){const dark=S.settings.colorMode==='escuro'||(S.settings.colorMode==='sistema'&&window.matchMedia&&matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.dataset.theme=dark?'dark':'light'}

/* ============ Status, matéria, lembretes, lixeira, caixa de entrada, compartilhar ============ */
const STATUS_COLORS={'em andamento':'azul','nao iniciada':'cinza','nao iniciado':'cinza','a fazer':'azul','rever':'roxo','em exame':'vermelho','concluido':'verde','concluida':'verde','arquivado':'marrom','arquivada':'marrom'};
function normTxt(s){return String(s==null?'':s).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim()}
function statusColorName(s){const k=normTxt(s);if(!k||k==='sem status')return null;return STATUS_COLORS[k]||null}
function itemStatusText(it){if(!it)return '';const v=it.props&&it.props.status;const t=Array.isArray(v)?v[0]:v;if(t)return String(t);return STATUS_LABEL[itemStatus(it)]||''}
function taskStatusText(t){if(!t)return '';if(t.status==='completed'||t.kanban==='concluido')return 'Concluído';if(t.kanban==='em_andamento')return 'Em andamento';return 'A fazer'}
function eventStatusText(ev){if(!ev)return '';if(ev.status&&STATUS_LABEL[ev.status])return STATUS_LABEL[ev.status];if(ev.status&&statusColorName(ev.status))return String(ev.status);const v=ev.props&&ev.props.status;return String(Array.isArray(v)?(v[0]||''):(v||''))}
function statusPastel(text){return pastel(statusColorName(text))}
function statusChipHtml(text){const p=statusPastel(text);if(!p||!text)return '';return '<span class="chip status-pill" style="background:'+p[1]+';color:'+p[0]+'"><span class="status-dot" style="background:'+p[0]+'"></span>'+esc(text)+'</span>'}
function isDeleted(x){return !!(x&&x.deletedAt)}
function liveItems(){return S.items.filter(i=>!isDeleted(i))}
function liveTasks(){return S.tasks.filter(t=>!isDeleted(t))}
function liveEvents(){return S.events.filter(e=>!isDeleted(e))}
function liveBoards(){return S.boards.filter(b=>!isDeleted(b))}
function liveInbox(){return (S.inbox||[]).filter(i=>!isDeleted(i))}
function trashCount(){return S.items.filter(isDeleted).length+S.tasks.filter(x=>isDeleted(x)&&!x._hide).length+S.events.filter(x=>isDeleted(x)&&!x._hide).length+S.boards.filter(isDeleted).length+(S.inbox||[]).filter(isDeleted).length+(S.books||[]).filter(isDeleted).length}
function materiaBase(){return S.bases.find(b=>normTxt(b.name)==='materias')||null}
function materiaItems(){const b=materiaBase();return b?liveItems().filter(i=>String(i.baseId)===String(b.id)&&(i.title||'').trim().length>=4):[]}
function materiaFromIds(ids){const mb=materiaBase();if(!mb)return null;for(const id of(ids||[])){const it=itemById(id);if(it&&!isDeleted(it)&&String(it.baseId)===String(mb.id))return it}return null}
function materiaFromText(text){const t=normTxt(text);if(!t)return null;
 const matches=materiaItems().filter(m=>t.includes(normTxt(m.title)));if(!matches.length)return null;
 const maximal=matches.filter(m=>!matches.some(o=>o!==m&&normTxt(o.title).includes(normTxt(m.title))));
 return maximal.length===1?maximal[0]:null}
function materiaForItem(it){if(!it)return null;const mb=materiaBase();if(mb&&String(it.baseId)===String(mb.id))return null;
 for(const v of Object.values(it.props||{})){const m=materiaFromIds(Array.isArray(v)?v:[v]);if(m)return m}
 const m2=materiaFromIds(S.relations.filter(r=>r.fromItemId===it.id).map(r=>r.toItemId));if(m2)return m2;
 return materiaFromText((it.title||'')+' '+Object.values(it.props||{}).filter(v=>typeof v==='string').join(' '))}
function materiaForLinked(linkedId,text){if(linkedId){const it=itemById(linkedId);const mb=materiaBase();
  if(it&&!isDeleted(it)){if(mb&&it.baseId===mb.id)return it;const m=materiaForItem(it);if(m)return m}}
 return materiaFromText(text||'')}
function materiaForTask(t){return t?materiaForLinked(t.materiaId||t.itemId||t.pageId,(t.title||'')+' '+(t.notes||'')):null}
function materiaForEvent(ev){return ev?materiaForLinked(ev.materiaId||ev.itemId||ev.pageId,(ev.title||'')+' '+(ev.description||'')):null}
function reminderParts(min){min=Math.max(0,Number(min)||0);
 if(min&&min%10080===0)return[null,min/10080,'semanas'];
 if(min&&min%1440===0)return[null,min/1440,'dias'];
 if(min&&min%60===0)return[null,min/60,'horas'];
 return[null,min,'minutos']}
function extractTags(text){const out=[];const re=/(?<![\p{L}\p{N}._\/&])(?:@|#(?=\p{L})(?!(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})(?![\p{L}\p{N}_-])))([\p{L}\p{N}_-]+)/gu;let m;while((m=re.exec(String(text||''))))if(!out.includes(m[1]))out.push(m[1]);return out}
function pageToMarkdown(it){const lines=['# '+(it.title||'Sem título'),''];
 const st=itemStatusText(it);if(st&&normTxt(st)!=='sem status')lines.push('**Status:** '+st);
 if(itemDate(it))lines.push('**Data:** '+fmtDate(itemDate(it)));
 if((it.tags||[]).length)lines.push('**Etiquetas:** '+it.tags.map(t=>'@'+t).join(', '));
 const base=baseById(it.baseId);
 if(base)base.properties.forEach(p=>{if(['title','titulo','nome'].includes(String(p.key).toLowerCase()))return;
  const v=propText(it,p);if(v)lines.push('**'+(p.name||p.key)+':** '+v)});
 if(lines.length>2)lines.push('');
 (it.blocks||[]).forEach(b=>{const t=plainText(b.text||'');
  if(b.type==='h1')lines.push('# '+t);
  else if(b.type==='h2')lines.push('## '+t);
  else if(b.type==='h3')lines.push('### '+t);
  else if(b.type==='bullet')lines.push('- '+t);
  else if(b.type==='numbered')lines.push('1. '+t);
  else if(b.type==='todo')lines.push('- ['+(b.checked?'x':' ')+'] '+t);
  else if(b.type==='quote')lines.push('> '+t);
  else if(b.type==='code')lines.push('```\n'+t+'\n```');
  else if(b.type==='divider')lines.push('---');
  else if(b.type==='link')lines.push('['+(t||b.url||'Link')+']('+(b.url||'')+')');
  else if(b.type==='toggle'){lines.push('**'+t+'**');if(b.text2)lines.push(plainText(b.text2))}
  else if(t)lines.push(t);
  lines.push('')});
 if(it.body&&!(it.blocks||[]).length)lines.push(plainText(it.body));
 return lines.join('\n').replace(/\n{3,}/g,'\n\n').trim()+'\n'}
function pageToReadHtml(it){const md=pageToMarkdown(it);
 const body=(it.blocks||[]).map(b=>{const t=rich(b.text||'');
  if(b.type==='h1')return '<h1>'+t+'</h1>';if(b.type==='h2')return '<h2>'+t+'</h2>';if(b.type==='h3')return '<h3>'+t+'</h3>';
  if(b.type==='bullet'||b.type==='numbered')return '<li>'+t+'</li>';
  if(b.type==='todo')return '<p>'+(b.checked?'☑':'☐')+' '+t+'</p>';
  if(b.type==='quote')return '<blockquote>'+t+'</blockquote>';
  if(b.type==='code')return '<pre>'+esc(b.text||'')+'</pre>';
  if(b.type==='divider')return '<hr>';
  if(b.type==='link')return '<p><a href="'+esc(b.url||'#')+'">'+esc(b.text||b.url||'Link')+'</a></p>';
  if(b.type==='toggle')return '<p><strong>'+t+'</strong></p>'+(b.text2?'<p>'+rich(b.text2)+'</p>':'');
  return t?'<p>'+t+'</p>':''}).join('\n');
 return '<!DOCTYPE html>\n<html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+
  '<title>'+esc(it.title||'Sem título')+'</title><style>body{font-family:"Helvetica Neue",Helvetica,Arial,sans-serif;max-width:760px;margin:40px auto;padding:0 20px;color:#1a1a1a;line-height:1.55}h1{font-size:36px}blockquote{border-left:3px solid #1a1a1a;padding-left:14px}pre{background:#f7f7f5;padding:14px;overflow:auto}.mut{color:#787774;font-size:13px}</style></head><body>'+
  '<h1>'+esc(it.title||'Sem título')+'</h1><p class="mut">Cópia de leitura (só-visualização) · '+esc(fmtDate(it.updatedAt))+'</p>'+body+
  '<!-- markdown:\n'+md.replace(/-->/g,'-- >')+'-->\n</body></html>'}
function dedupeEventsForDisplay(evs){
 /* Exibição sem duplicar: mesmo googleId uma vez; espelho local/importado
    sem googleId com mesmo título+início (minuto) de evento ligado ao
    Google é o mesmo compromisso — fim/lembrete podem diferir entre a
    cópia importada e o Google, por isso não entram na chave. Também
    colapsa duas cópias ligadas ao Google com googleIds diferentes mas
    título+início+fim idênticos (duplicado real criado em rajada antiga):
    só exibição, nada é apagado do estado nem do Google. Eventos
    legítimos distintos (fim diferente, ambos do Google) continuam. */
 const norm=t=>String(t||'').trim().toLowerCase().replace(/\s+/g,' ');
 /* chave pelo relógio de parede (AAAA-MM-DDTHH:MM), ignorando sufixo de
    fuso/segundos: cópia importada e Google gravam o mesmo horário em
    formatos diferentes e precisam colapsar mesmo assim */
 const wall=v=>{const m=String(v||'').match(/^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/);return m?m[1]+'T'+(m[2]||'00:00'):String(v||'')};
 const startKey=ev=>wall(ev.startAt||ev.date);
 const endKey=ev=>wall(ev.endAt||ev.endDate);
 const boundStart=new Set(),seenGoogle=new Set(),seenBoundFull=new Set(),out=[];
 evs.forEach(ev=>{if(ev.googleId)boundStart.add(norm(ev.title)+'|'+startKey(ev))});
 evs.forEach(ev=>{
  const k=norm(ev.title)+'|'+startKey(ev);
  if(ev.googleId){
   if(seenGoogle.has(ev.googleId))return;seenGoogle.add(ev.googleId);
   const full=k+'|'+endKey(ev);
   if(seenBoundFull.has(full))return;seenBoundFull.add(full);
   out.push(ev);return}
  const espelho=isMirrorLocal(ev,'event')||ev._origin==='import'||ev.source==='import'||ev._importedAt;
  if(espelho&&boundStart.has(k))return;
  /* mesma cópia importada duas vezes */
  if(espelho){const full='i|'+k+'|'+endKey(ev);if(seenBoundFull.has(full))return;seenBoundFull.add(full)}
  out.push(ev)});
 return out;
}
/* cópias importadas usam nomes antigos de agenda (cal1, cal5…): descobre a agenda do Google
   correspondente pelos compromissos iguais, para o filtro por agenda valer também para elas */
let _alias=null,_aliasKey='';
function calendarOf(ev){const id=String(ev.calendarId);if((S.calendars||[]).some(c=>String(c.id)===id))return id;
 const key=S.events.length+'|'+S.calendars.length+'|'+(S._googleSyncedAt||0);
 if(!_alias||_aliasKey!==key){_aliasKey=key;_alias={};const k=e=>String(e.title||'').trim().toLowerCase()+'|'+String(e.startAt||e.date||'').slice(0,16),g={},n={};S.events.forEach(e=>{if(e.googleId&&!e.deletedAt)g[k(e)]=String(e.calendarId)});
  S.events.forEach(e=>{const t=!e.googleId&&g[k(e)];if(t){const o=String(e.calendarId);(n[o]=n[o]||{})[t]=(n[o][t]||0)+1}});Object.keys(n).forEach(o=>_alias[o]=Object.keys(n[o]).sort((a,b)=>n[o][b]-n[o][a])[0])}
 return _alias[id]||id}
/* agendas escolhidas na tela do calendário (null = todas) */
let calOnly=null;
function hiddenCalendarIds(){return new Set((S.settings.hiddenCalendars||[]).map(String))}
function calendarVisible(id){return !hiddenCalendarIds().has(String(id))}
function quickLinks(){
 const q=S.settings.quickLinks;
 let all=QL_DEFAULTS.filter(d=>!q.removed.includes(d.id)).concat(q.added||[]);
 if(Array.isArray(q.order)&&q.order.length)all.sort((a,b)=>{const ia=q.order.indexOf(a.id),ib=q.order.indexOf(b.id);return (ia<0?99:ia)-(ib<0?99:ib)});
 return all;
}
function saudacao(){const h=new Date().getHours();return h<6?'Boa madrugada':h<12?'Bom dia':h<18?'Boa tarde':'Boa noite'}
const TEMPLATES=[
 {id:'diario',name:'Diário de hoje',icon:'📔',title:()=>'Diário — '+fmtDate(todayStr()),blocks:[['h2','Como foi o dia'],['text',''],['h2','Gratidão'],['bullet',''],['h2','Amanhã'],['todo','']]},
 {id:'projeto',name:'Projeto',icon:'line:target',title:()=>'Novo projeto',blocks:[['h2','Objetivo'],['text',''],['h2','Etapas'],['todo',''],['todo',''],['h2','Notas'],['text','']]},
 {id:'reuniao',name:'Reunião/aula',icon:'line:note',title:()=>'Reunião/aula — '+fmtDate(todayStr()),blocks:[['h2','Pauta'],['bullet',''],['h2','Anotações'],['text',''],['h2','Próximos passos'],['todo','']]},
 {id:'estudos',name:'Estudos',icon:'line:book',title:()=>'Estudos',blocks:[['h2','Resumo'],['text',''],['h2','Conceitos-chave'],['bullet',''],['h2','Dúvidas'],['bullet','']]},
 {id:'semana',name:'Minha semana',icon:'line:cal',title:()=>'Minha semana',blocks:[['h2','Prioridades'],['todo',''],['todo',''],['todo',''],['h2','Compromissos'],['agenda',''],['h2','Notas'],['text','']]},
 {id:'tarefas',name:'Lista de tarefas',icon:'line:task',title:()=>'Lista de tarefas',blocks:[['todo',''],['todo',''],['todo',''],['h2','Depois'],['bullet','']]}];
function newItem(partial){
 const it=Object.assign({id:uid(),baseId:null,parentId:null,title:'',icon:null,cover:null,body:'',blocks:[{id:uid(),type:'text',text:''}],props:{},status:'sem_status',date:null,tags:[],pinned:false,smallText:false,width:'normal',createdAt:new Date().toISOString(),updatedAt:new Date().toISOString()},partial||{});
 S.items.push(it);save();return it;
}
function computeFormula(it,p){
 const f=String(p.formula||'').toLowerCase();
 /* mesma conta do Notion: divide o tempo entre início e entrega em três partes */
 if(f.includes('sinaliza')){const b=baseById(it.baseId),g=n=>{const q=b&&b.properties.find(x=>x.type==='date'&&normTxt(x.name||x.key)===n);return q?parseDate(String(it.props[q.key]||'').slice(0,10)):null},i=g('inicio'),e=g('entrega');
  if(normTxt([].concat(it.props.status||'')[0])==='concluido')return '✅ Concluída';if(!i||!e)return '⚪ Defina início e entrega';
  const t=new Date();t.setHours(12,0,0,0);const n=(a,z)=>Math.round((a-z)/864e5),total=Math.max(1,n(e,i)),falta=n(e,t);
  return falta<=Math.ceil(total/3)?'🔴 Prazo no limite':falta<=Math.ceil(total*2/3)?'🟡 Prazo ficando apertado':'🟢 Ainda tem muito prazo'}
 const d=parseDate(itemDate(it));
 if(f.includes('bimestre'))return d?(Math.ceil((d.getMonth()+1)/2)+'º bimestre'):'⚪ Defina uma data';
 if(f.includes('prazo')||f.includes('dias')){
  if(!d)return '—';const diff=Math.round((new Date(d.getFullYear(),d.getMonth(),d.getDate())-new Date(new Date().setHours(0,0,0,0)))/864e5);
  return diff===0?'hoje':diff>0?('em '+diff+' dia'+(diff>1?'s':'')):('há '+(-diff)+' dia'+(diff<-1?'s':''));
 }
 return d?fmtDate(itemDate(it)):'—';
}
function computeRollup(it,p){
 const r=p.rollup||{};
 const ids=it.props[r.relationKey||r.relationPropKey||'']||[];
 const arr=Array.isArray(ids)?ids:[ids];
 const linked=arr.map(id=>itemById(id)).filter(x=>x&&!isDeleted(x));
 if(!linked.length)return r.property||r.propKey?'—':'0';
 if(r.property||r.propKey)return linked.map(li=>li.props[r.property||r.propKey]).filter(x=>x!=null&&x!=='').join(', ')||'—';
 return String(linked.length);
}
function selectColorName(v){const known={'estudos':'azul','profissional':'roxo','pessoal':'rosa','referencias':'verde','trabalho':'laranja'};const k=typeof normTxt==='function'?normTxt(v):String(v||'').toLowerCase();if(known[k])return known[k];const names=['azul','verde','roxo','rosa','laranja','amarelo','marrom','vermelho','cinza'];let h=0;const t=String(v||'');for(let i=0;i<t.length;i++)h=(h*31+t.charCodeAt(i))>>>0;return names[h%names.length]}
function statusColor(s){return statusColorName(s)}
const dateText=(it,p)=>{const a=it.props[p.key],z=it.props[p.key+'_fim'];return fmtDate(a)+(a&&z?' → '+fmtDate(z):'')};
function propText(it,p){
 if(p.type==='formula')return computeFormula(it,p);
 if(p.type==='rollup')return computeRollup(it,p);
 const v=it.props[p.key];
 if(p.type==='relation'){const ids=Array.isArray(v)?v:(v?[v]:[]);return ids.map(id=>(itemById(id)||{}).title).filter(Boolean).join(', ')}
 if(p.type==='date')return dateText(it,p);
 return Array.isArray(v)?v.join(', '):String(v==null?'':v);
}
/* ============ Temas ============ */
function extractThemes(excludeBlockId){
 const map={},key={};
 const scan=(text,item)=>{if(!text)return;text=String(text).replace(/<a\s+data-page="[^"]+"[^>]*>[\s\S]*?<\/a>/g,'');const re=/(?<![\p{L}\p{N}._\/&])(?:@|#(?=\p{L})(?!(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})(?![\p{L}\p{N}_-])))([\p{L}\p{N}_-]+)/gu;let m;
  while((m=re.exec(String(text)))){/* Casa, casa e CASA são o mesmo tema */const n=normTxt(m[1]),name=key[n]||(key[n]=m[1]);(map[name]=map[name]||[]).push({item,snippet:plainText(String(text)).slice(Math.max(0,m.index-50),m.index+70)})}};
 liveItems().forEach(it=>{scan(it.title,it);scan(it.body,it);it.blocks.forEach(b=>{if(excludeBlockId&&String(b.id)===String(excludeBlockId))return;scan(b.text,it);scan(b.text2,it)});
  Object.values(it.props||{}).forEach(v=>{if(typeof v==='string')scan(v,it)})});
 /* anotações dos livros também entram nos temas */
 (S.books||[]).forEach(b=>{if(b.notes&&!b.deletedAt)scan(b.notes,{id:'livro:'+b.id,title:b.title,icon:'line:book',updatedAt:b.updatedAt})});
 return map;
}
function themeOf(name){const m=extractThemes(),k=Object.keys(m).find(x=>normTxt(x)===normTxt(name));return k?m[k]:[]}
const themeCount=m=>Object.keys(m).map(t=>({t,n:new Set(m[t].map(x=>String(x.item.id))).size})).sort((a,b)=>b.n-a.n||a.t.localeCompare(b.t,'pt-BR'));
function graphData(){
 const nodes=[],edges=[],seen=new Set();
 liveItems().forEach(it=>{nodes.push({id:it.id,label:it.title||'Sem título',kind:'page',color:colorName(it.bgColor||it.color)});seen.add(it.id)});
 S.bases.forEach(bs=>{const id='base:'+bs.id;nodes.push({id,label:bs.name||'Base',kind:'base',refId:bs.id});seen.add(id);
  liveItems().filter(i=>String(i.baseId)===String(bs.id)).forEach(i=>edges.push([i.id,id]))});
 (S.taskLists||[]).forEach(l=>{const id='list:'+l.id;nodes.push({id,label:l.title||'Lista',kind:'tasklist',refId:l.id});seen.add(id)});
 liveTasks().forEach(t=>{const id='task:'+t.id;nodes.push({id,label:t.title||'Tarefa',kind:'task',refId:t.id});seen.add(id);
  if(t.listId&&seen.has('list:'+t.listId))edges.push([id,'list:'+t.listId]);
  if(t.sourceItemId&&seen.has(t.sourceItemId))edges.push([t.sourceItemId,id]);
  if(t.parentId&&seen.has('task:'+t.parentId))edges.push(['task:'+t.parentId,id])});
 (S.calendars||[]).forEach(c=>{const id='cal:'+c.id;nodes.push({id,label:c.name||'Calendário',kind:'calendar',refId:c.id,color:hexColor(c.color)||colorName(c.color)});seen.add(id)});
 liveEvents().forEach(ev=>{const id='event:'+ev.id;nodes.push({id,label:ev.title||'Evento',kind:'event',refId:ev.id});seen.add(id);
  if(ev.calendarId&&seen.has('cal:'+ev.calendarId))edges.push([id,'cal:'+ev.calendarId]);
  if(ev.sourceItemId&&seen.has(ev.sourceItemId))edges.push([ev.sourceItemId,id])});
 liveBoards().forEach(bd=>{(bd.elements||[]).forEach(e=>{if(e.kind==='cartao'&&e.refId&&seen.has(e.refId)){
  (bd.elements||[]).filter(x=>x.kind==='seta'&&(x.fromId===e.id||x.toId===e.id)).forEach(a=>{
   const other=bd.elements.find(x=>x.id===(a.fromId===e.id?a.toId:a.fromId));
   if(other&&other.kind==='cartao'&&other.refId&&seen.has(other.refId))edges.push([e.refId,other.refId])})}})});
 const themes=extractThemes();
 Object.keys(themes).forEach(n=>{const id='theme:'+n;nodes.push({id,label:'@'+n,kind:'theme',theme:n});seen.add(id);
  themes[n].forEach(m=>seen.has(m.item.id)&&edges.push([m.item.id,id]))});
 S.relations.forEach(r=>{if(seen.has(r.fromItemId)&&seen.has(r.toItemId))edges.push([r.fromItemId,r.toItemId])});
 liveItems().forEach(it=>{
  if(it.parentId&&seen.has(it.parentId))edges.push([it.parentId,it.id]);
  const txt=(it.body||'')+' '+it.blocks.map(b=>(b.text||'')+' '+(b.text2||'')).join(' ');
  const re=/\[\[([^\]]+)\]\]/g;let m;
  while((m=re.exec(txt))){const t=liveItems().find(i=>(i.title||'').toLowerCase()===m[1].trim().toLowerCase());if(t&&t.id!==it.id)edges.push([it.id,t.id])}
  const re2=/data-page="([^"]+)"/g;let m2;while((m2=re2.exec(txt))){if(seen.has(m2[1])&&String(m2[1])!==String(it.id))edges.push([it.id,m2[1]])}
  Object.values(it.props||{}).forEach(v=>{if(Array.isArray(v))v.forEach(id=>{if(seen.has(id)&&id!==it.id)edges.push([it.id,id])})});
 });
 const uniq=[...new Map(edges.map(e=>[e.slice().sort().join('|'),e])).values()];
 return{nodes,edges:uniq};
}
function finishReview(set,answers){
 const ok=answers.filter((a,i)=>a===set.questions[i].correctIndex).length;
 const wrongTopics=[...new Set(set.questions.filter((q,i)=>answers[i]!==q.correctIndex).map(q=>q.topic||'Geral'))];
 S.reviews.attempts.push({id:uid(),setId:set.id,setTitle:set.title,at:new Date().toISOString(),correct:ok,total:set.questions.length,wrongTopics});
 const prev=S.reviews.attempts.filter(a=>a.setId===set.id).length;
 let days;
 if(wrongTopics.length)days=wrongTopics.length>=3?1:2;
 else days=[7,14,30,60][Math.min(prev-1,3)]||7;
 set.dueDate=todayStr(addDays(new Date(),days));
 set.status=wrongTopics.length?'revisar':'dominado';
 saveNow();
}

/* ============ Exclusões lembradas entre aparelhos ============ */
function tombs(){const t=S.settings.tombstones=S.settings.tombstones||{items:{},bases:{}};t.items=t.items||{};t.bases=t.bases||{};return t}
function registerTombstones(){const t=tombs();S.items.forEach(it=>{const k=String(it.id);
 if(it.deletedAt&&!it.mergedInto&&t.items[k]!==it.deletedAt)t.items[k]=it.deletedAt;
 if(!it.deletedAt&&t.items[k]&&String(it.updatedAt||'')>String(t.items[k]))delete t.items[k]})}
function applyTombstones(){const t=tombs();S.items.forEach(it=>{const ts=t.items[String(it.id)];
 if(ts&&!it.deletedAt&&String(it.updatedAt||'')<=String(ts)){it.deletedAt=ts;it.updatedAt=ts}});
 if(Object.keys(t.bases).length)S.bases=S.bases.filter(b=>!t.bases[String(b.id)])}
function touch(x){if(x)x.updatedAt=new Date().toISOString();return x}
const same=(a,b)=>String(a)===String(b);
const taskById=id=>S.tasks.find(t=>same(t.id,id)),eventById=id=>S.events.find(t=>same(t.id,id)),boardById=id=>S.boards.find(t=>same(t.id,id));

/* ============ Calendário: ocorrências ============ */
const day0=d=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
const dayDiff=(a,b)=>Math.round((day0(b)-day0(a))/864e5);
function occurrences(ev,from,to){
 const start=parseDate(String(ev.startAt||'').length<=10?String(ev.startAt||'')+'T00:00':ev.startAt);if(!start)return[];
 let end=parseDate(ev.endAt)||start;if(end<start)end=start;
 const dur=end-start,rec=typeof ev.recurrence==='string'?ev.recurrence:(ev.recurrence&&ev.recurrence.freq)||null;
 const out=[],skip=ev.exdates||[];const push=s=>{const e=new Date(s.getTime()+dur);if(!(skip.length&&skip.includes(todayStr(s)))&&e>=from&&s<to)out.push({s,e})};
 const step={daily:1,diaria:1,weekly:7,semanal:7}[rec];
 if(step){let k=Math.max(0,Math.floor((from-dur-start)/864e5/step)-1),g=0;for(;g++<430;k++){const s=addDays(start,k*step);if(s>=to)break;push(s)}}
 else if(rec==='monthly'||rec==='mensal'||rec==='yearly'){const y=rec==='yearly'?12:1;
  let k=Math.max(0,Math.floor(((from.getFullYear()-start.getFullYear())*12+from.getMonth()-start.getMonth())/y)-2);
  for(let g=0;g<40;g++,k++){const s=new Date(start);s.setDate(1);s.setMonth(start.getMonth()+k*y);if(s>=to)break;
   if(new Date(s.getFullYear(),s.getMonth()+1,0).getDate()<start.getDate())continue;s.setDate(start.getDate());push(s)}}
 else push(start);
 return out;
}
/* Itens entre from (inclui) e to (não inclui), um por dia ocupado. */
let calItems=function(from,to,show){
 show=show||S.settings.calendarShow||{};const out=[],hidden=hiddenCalendarIds();
 if(show.events!==false)dedupeEventsForDisplay(liveEvents().filter(ev=>calOnly?calOnly.has(calendarOf(ev)):!hidden.has(calendarOf(ev)))).forEach(ev=>{
  occurrences(ev,from,to).forEach(({s,e})=>{
   const last=!ev.allDay&&e>s&&e.getHours()===0&&e.getMinutes()===0?addDays(e,-1):e,n=Math.min(60,Math.max(0,dayDiff(s,last)));
   for(let i=0;i<=n;i++){const d=i?addDays(day0(s),i):s;if(d<from||d>=to)continue;
    out.push({kind:'event',id:ev.id,title:ev.title||'Evento',date:d,start:s,end:e,allDay:!!ev.allDay||n>0,span:n,ev})}})});
 if(show.tasks!==false)liveTasks().forEach(t=>{if(!t.due)return;const d=parseDate(String(t.due).slice(0,10)+(t.time?'T'+t.time:'T00:00'));
  if(d&&d>=from&&d<to)out.push({kind:'task',id:t.id,title:t.title||'Tarefa',date:d,allDay:!t.time,task:t})});
 if(show.notes!==false){const tk=new Set(liveTasks().map(t=>String(t.id))),ek=new Set(liveEvents().map(t=>String(t.id)));
  const no=new Set(S.bases.filter(b=>b.noCal).map(b=>String(b.id)));
  liveItems().forEach(it=>{if(no.has(String(it.baseId)))return;const d=parseDate(String(itemDate(it)||'').slice(0,10)+'T00:00');if(!d||d<from||d>=to)return;
   if(it.linkedTaskId&&tk.has(String(it.linkedTaskId))||it.linkedEventId&&ek.has(String(it.linkedEventId)))return;
   out.push({kind:'note',id:it.id,title:it.title||'Sem título',date:d,allDay:true,item:it})})}
 return out.sort((a,b)=>(b.allDay-a.allDay)||a.date-b.date);
};
function itemOptions(p){return (p.options||[]).map(o=>typeof o==='string'?{value:o}:o).filter(o=>o&&o.value!=null)}
function optionColor(p,v){const o=itemOptions(p).find(x=>x.value===v);return pastel((o&&o.color)||statusColorName(v)||(p.type==='status'?'cinza':selectColorName(v)))||pastel('cinza')}
const isTitleProp=p=>p.type==='title'||['title','titulo','nome'].includes(String(p.key).toLowerCase());

/* Quem aponta para esta página: menções, relações e links */
function backlinks(it){const title=(it.title||'').trim().toLowerCase(),id=String(it.id);
 const rel=new Set(S.relations.filter(r=>same(r.toItemId,id)).map(r=>String(r.fromItemId)));
 return liveItems().filter(o=>{if(same(o.id,id)||same(o.parentId,id))return false;if(rel.has(String(o.id)))return true;
  const txt=(o.body||'')+' '+o.blocks.map(b=>(b.text||'')+' '+(b.text2||'')).join(' ');
  if(txt.includes('data-page="'+id+'"')||title&&txt.toLowerCase().includes('[['+title+']]'))return true;
  return Object.values(o.props||{}).some(v=>Array.isArray(v)&&v.some(x=>same(x,id)))})}

/* ============ Cópias automáticas neste aparelho ============
   Uma por dia e por conta, no IndexedDB, por 21 dias. Servem de rede de
   proteção caso algo se perca; não dependem da nuvem. */
const Backups={
 db(){return new Promise((ok,no)=>{const r=indexedDB.open('lidesigner-backups',1);r.onupgradeneeded=()=>r.result.createObjectStore('copias',{keyPath:'key'});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)})},
 async run(mode,fn){const db=await this.db();return new Promise((ok,no)=>{const t=db.transaction('copias',mode),q=fn(t.objectStore('copias'));t.oncomplete=()=>{db.close();ok(q&&q.result)};t.onerror=()=>{db.close();no(t.error)}})},
 owner(){return currentOwnerId||'guest'},
 async daily(tag){try{const day=todayStr(),key=this.owner()+'|'+(tag||day);
  if(!liveItems().length&&!liveTasks().length&&!liveBoards().length)return;
  if(tag&&await this.run('readonly',s=>s.get(key)))return;
  const rec={key,owner:this.owner(),day,tag:tag||null,at:new Date().toISOString(),pages:liveItems().length,tasks:liveTasks().length,data:JSON.stringify(S)};
  await this.run('readwrite',s=>s.put(rec));
  const old=(await this.list()).filter(x=>!x.tag).slice(21);if(old.length)await this.run('readwrite',s=>{old.forEach(o=>s.delete(o.key))})}catch(e){}},
 async list(){try{const all=await this.run('readonly',s=>s.getAll())||[];return all.filter(x=>x.owner===this.owner()).sort((a,b)=>b.at.localeCompare(a.at))}catch(e){return[]}},
 /* Traz de volta só o que falta hoje; nada existente é sobrescrito. */
 recover(copy){const old=normalize(JSON.parse(copy.data));let n=0;const now=new Date().toISOString();
  ['items','boards','inbox','books'].forEach(k=>(old[k]||[]).forEach(x=>{if(x.deletedAt)return;const cur=(S[k]=S[k]||[]).find(y=>same(y.id,x.id));
   if(!cur){S[k].push(Object.assign(x,{updatedAt:now}));n++}else if(cur.deletedAt){cur.deletedAt=null;cur.updatedAt=now;n++}}));
  old.bases.forEach(b=>{if(!baseById(b.id)){delete tombs().bases[String(b.id)];S.bases.push(b);n++}});
  old.relations.forEach(r=>{if(!S.relations.some(y=>same(y.id,r.id)))S.relations.push(r)});
  saveNow('local');return n}
};
