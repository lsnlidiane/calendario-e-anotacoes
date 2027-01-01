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
/* Ícones de traço: Lucide (lucide.dev), licença ISC, Copyright (c) Lucide Icons and Contributors. */
const ICON_PATHS={
 skipF:'M21 4v16M6.029 4.285A2 2 0 0 0 3 6v12a2 2 0 0 0 3.029 1.715l9.997-5.998a2 2 0 0 0 .003-3.432z',
 skipB:'M17.971 4.285A2 2 0 0 1 21 6v12a2 2 0 0 1-3.029 1.715l-9.997-5.998a2 2 0 0 1-.003-3.432zM3 20V4',
 home:'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
 page:'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2zM14 2v5a1 1 0 0 0 1 1h5M10 9H8M16 13H8M16 17H8',
 cal:'M8 2v3M16 2v3M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2zM3 9h18',
 check:'M20 6 9 17l-5-5',
 task:'M13 5h8M13 12h8M13 19h8M3 17l2 2 4-4M3 7l2 2 4-4',
 base:'M3 9h18M9 3v18M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2z',
 board:'M2 3h20M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3M7 21l5-5 5 5',
 graph:'M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0zM15 5.764v15M9 3.236v15',
 tag:'M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42zM7 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0',
 moon:'M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401',
 sun:'M8 12a4 4 0 1 0 8 0a4 4 0 1 0 -8 0M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41',
 dots:'M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M11 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M11 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
 back:'M15 18l-6-6 6-6',
 search:'M21 21l-4.34-4.34M3 11a8 8 0 1 0 16 0a8 8 0 1 0 -16 0',
 news:'M15 18h-5M18 14h-8M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-4 0v-9a2 2 0 0 1 2-2h2M11 6h6a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-6a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1z',
 minus:'M5 12h14', plus:'M5 12h14M12 5v14',
 star:'M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z',
 trash:'M10 11v6M14 11v6M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M3 6h18M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2',
 copy:'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2zM4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2',
 edit:'M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497zM15 5l4 4',
 eye:'M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
 eyeoff:'M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.8 10.8 0 0 1-1.444 2.49M14.084 14.158a3 3 0 0 1-4.242-4.242M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143M2 2l20 20',
 gear:'M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915M9 12a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
 book:'M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H19a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H6.5a1 1 0 0 1 0-5H20',
 link:'M11 6l1.5-1.5a5 5 0 0 1 8.415 3.51A5 5 0 0 1 19.5 11.5L18 13M13 18l-1.5 1.5a5 5 0 0 1-8.415-3.51A5 5 0 0 1 4.5 12.5L6 11M9 15l6-6',
 x:'M18 6 6 18M6 6l12 12',
 chevR:'M9 18l6-6-6-6',
 chevL:'M15 18l-6-6 6-6',
 ext:'M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6M21 3l-9 9M15 3h6v6',
 save:'M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7M7 3v4a1 1 0 0 0 1 1h7',
 download:'M12 15V3M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5',
 upload:'M12 3v12M17 8l-5-5-5 5M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4',
 sync:'M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8M21 3v5h-5M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16M8 16H3v5',
 refresh:'M21 12a9 9 0 1 1-9-9c2.52 0 4.93 1 6.74 2.74L21 8M21 3v5h-5',
 filter:'M2 5h20M6 12h12M9 19h6',
 clock:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M12 6v6l4 2',
 pin:'M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z',
 palette:'M12 22a1 1 0 0 1 0-20 10 9 0 0 1 10 9 5 5 0 0 1-5 5h-2.25a1.75 1.75 0 0 0-1.4 2.8l.3.4a1.75 1.75 0 0 1-1.4 2.8zM13 6.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M17 10.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M6 12.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0M8 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0',
 grip:'M8 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M8 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M8 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M14 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M14 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M14 19a1 1 0 1 0 2 0a1 1 0 1 0 -2 0',
 arrow:'M5 12h14M12 5l7 7-7 7',
 folder:'M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z',
 note:'M2 6h4M2 10h4M2 14h4M2 18h4M6 2h12a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2zM9.5 8h5M9.5 12H16M9.5 16H14',
 heart:'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5',
 light:'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4',
 target:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M6 12a6 6 0 1 0 12 0a6 6 0 1 0 -12 0M10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
 grad:'M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0zM22 10v6M6 12.5V16a6 3 0 0 0 12 0v-3.5',
 work:'M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16M4 6h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2z',
 home2:'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z',
 music:'M21 16V3a1 1 0 0 0-1.28-.96l-10 2.917a1 1 0 0 0-.72.96V19M15 16a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M3 19a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
 leaf:'M11 20a10 10 0 0 0 10-10 25.9 25.9 0 0 0-1.04-7.281 1 1 0 0 0-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0 0 11 20M2 21a5 5 0 0 1 2.911-4.544C7.613 15.212 8.351 15.24 11 13',
 code:'M18 16l4-4-4-4M6 8l-4 4 4 4M14.5 4l-5 16',
 image:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2zM7 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M21 15l-3.086-3.086a2 2 0 0 0-2.828 0L6 21',
 calendar:'M8 2v3M16 2v3M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2zM3 9h18',
 bell:'M10.268 21a2 2 0 0 0 3.464 0M3.262 15.326A1 1 0 0 0 4 17h16a1 1 0 0 0 .74-1.673C19.41 13.956 18 12.499 18 8A6 6 0 0 0 6 8c0 4.499-1.411 5.956-2.738 7.326',
 inbox:'M22 12L16 12 14 15 10 15 8 12 2 12M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11',
 share:'M12 2v13M16 6l-4-4-4 4M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8',
 menu:'M4 5h16M4 12h16M4 19h16',
 panel:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2zM9 3v18',
 sort:'M21 16l-4 4-4-4M17 20V4M3 8l4-4 4 4M7 4v16',
 group:'M21 5H3M15 12H3M17 19H3',
 sliders:'M10 5H3M12 19H3M14 3v4M16 17v4M21 12h-9M21 19h-5M21 5h-7M8 10v4M8 12H3',
 list:'M3 5h.01M3 12h.01M3 19h.01M8 5h13M8 12h13M8 19h13',
 columns:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2zM9 3v18M15 3v18',
 week:'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2zM16 2v3M3 9h18M8 2v3M17 13h-6M13 17H7M7 13h.01M17 17h.01',
 gallery:'M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1zM15 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1zM15 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1zM4 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1 -1 1h-5a1 1 0 0 1 -1 -1v-5a1 1 0 0 1 1 -1z',
 layers:'M12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83zM2 12a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 12M2 17a1 1 0 0 0 .58.91l8.6 3.91a2 2 0 0 0 1.65 0l8.58-3.9A1 1 0 0 0 22 17',
 chevD:'M6 9l6 6 6-6',
 wallet:'M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4',
 undo:'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11',
 up:'M5 12l7-7 7 7M12 19V5',
 down:'M12 5v14M19 12l-7 7-7-7',
 scan:'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M8 7v10M12 7v10M17 7v10',
 lock:'M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-7a2 2 0 0 1 2 -2zM7 11V7a5 5 0 0 1 10 0v4',
 cloud:'M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9',
 shield:'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1zM9 12l2 2 4-4',
 goal:'M12 13V2l8 4-8 4M20.561 10.222a9 9 0 1 1-12.55-5.29M8.002 9.997a5 5 0 1 0 8.9 2.02',
 turn:'M2 9l3-3 3 3M13 18H7a2 2 0 0 1-2-2V6M22 15l-3 3-3-3M11 6h6a2 2 0 0 1 2 2v10',
 books:'M16 6l4 14M12 6v14M8 8v12M4 4v16',
 bookopen:'M12 5v16M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z',
 pen:'M18 13l-.654-4.736a4 4 0 0 0-2.756-3.266l-9.163-2.9a2 2 0 0 0-2.017.493l-.82.819a2 2 0 0 0-.492 2.017l2.9 9.163a4 4 0 0 0 3.266 2.756L13 18M18.648 12.352a1.205 1.205 0 0 1 1.704 0l1.296 1.296a1.205 1.205 0 0 1 0 1.704l-6.296 6.296a1.205 1.205 0 0 1-1.704 0l-1.296-1.296a1.205 1.205 0 0 1 0-1.704zM3 3l6.586 6.586M9 11a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
 brush:'M11 10l3 3M6.5 21A3.5 3.5 0 1 0 3 17.5a2.62 2.62 0 0 1-.708 1.792A1 1 0 0 0 3 21zM9.969 17.031 21.378 5.624a1 1 0 0 0-3.002-3.002L6.967 14.031',
 monitor:'M4 3h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2zM8 21L16 21M12 17L12 21',
 laptop:'M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2zM20.054 15.987H3.946',
 phone:'M8 2h8a2 2 0 0 1 2 2v16a2 2 0 0 1 -2 2h-8a2 2 0 0 1 -2 -2v-16a2 2 0 0 1 2 -2zM12 18h.01',
 mouse:'M13.97 15.76a3 3 0 0 1 1.8-1.8l5.71-2.08a1 1 0 0 0-.1-1.8l-17-7a1 1 0 0 0-1.3 1.3l7 17a1 1 0 0 0 1.86-.04z',
 user:'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2M8 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
 users:'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M16 3.128a4 4 0 0 1 0 7.744M22 21v-2a4 4 0 0 0-3-3.87M5 7a4 4 0 1 0 8 0a4 4 0 1 0 -8 0',
 chat:'M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719',
 brain:'M12 18V5M15 13a4.17 4.17 0 0 1-3-4 4.17 4.17 0 0 1-3 4M17.707 6.294A3 3 0 1 0 12 5a3 3 0 1 0-5.707 1.294M17.996 5.125a4 4 0 0 1 2.526 5.77M18 18a4 4 0 0 0 2-7.465M19.967 17.482a4 4 0 1 1-7.967.517 4 4 0 1 1-7.967-.517M6 18a4 4 0 0 1-2-7.465M6.004 5.125a4 4 0 0 0-2.526 5.77',
 school:'M14 21v-3a2 2 0 0 0-4 0v3M18 4.933V21M4 6l7.106-3.79a2 2 0 0 1 1.788 0L20 6M6 11l-3.52 2.147a1 1 0 0 0-.48.854V19a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a1 1 0 0 0-.48-.853L18 11M6 4.933V21M10 9a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
 globe:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20',
 lang:'M5 8l6 6M4 14l6-6 2-3M2 5h12M7 2h1M22 22l-5-10-5 10M14 18h6',
 mic:'M12 19v3M19 10v2a7 7 0 0 1-14 0v-2M12 2h0a3 3 0 0 1 3 3v7a3 3 0 0 1 -3 3h0a3 3 0 0 1 -3 -3v-7a3 3 0 0 1 3 -3z',
 video:'M16 13l5.223 3.482a.5.5 0 0 0 .777-.416V7.87a.5.5 0 0 0-.752-.432L16 10.5M4 6h10a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-10a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2z',
 film:'M12.296 3.464l3.02 3.956M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3zM3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM6.18 5.276l3.1 3.899',
 camera:'M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4zM9 13a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
 head:'M3 14h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a9 9 0 0 1 18 0v7a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3',
 tv:'M17 2l-5 5-5-5M4 7h16a2 2 0 0 1 2 2v11a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-11a2 2 0 0 1 2 -2z',
 game:'M6 11L10 11M8 9L8 13M15 12L15.01 12M18 10L18.01 10M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258q-.01-.075-.017-.151A4 4 0 0 0 17.32 5',
 coffee:'M10 2v2M14 2v2M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1M6 2v2',
 food:'M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2M7 2v20M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2zm0 0v7',
 pizza:'M12 14l-1 1M13.75 18.25l-1.25 1.42M17.775 5.654a15.68 15.68 0 0 0-12.121 12.12M18.8 9.3a1 1 0 0 0 2.1 7.7M21.964 20.732a1 1 0 0 1-1.232 1.232l-18-5a1 1 0 0 1-.695-1.232A19.68 19.68 0 0 1 15.732 2.037a1 1 0 0 1 1.232.695z',
 cart:'M2.05 2.05l1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25M16 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M6 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
 bag:'M16 10a4 4 0 0 1-8 0M3.103 6.034h17.794M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z',
 shirt:'M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23',
 gift:'M12 7v14M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5M4 7h16a1 1 0 0 1 1 1v2a1 1 0 0 1 -1 1h-16a1 1 0 0 1 -1 -1v-2a1 1 0 0 1 1 -1z',
 party:'M10 2.015a3 3 0 0 1 .836 3.216M14.53 8.849c0-.798.37-1.596 1.755-1.596 1.126 0 1.855-.515 1.855-1.684C18.153 2.948 20.6 2 22 2M15 2h.01M21 16h.01M22 11.764a3 3 0 0 0-4.246.247M22 7h.01M3.828 15.828 8.13 20.13M5.46 11.462l7.001 7M6 3h.01M6.591 8.465a1 1 0 0 1 1.585-.249l7.595 7.454a1 1 0 0 1-.341 1.646l-12.134 4.68A1 1 0 0 1 2 20.713L6.54 8.579z',
 cake:'M20 21v-8a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8M4 16s.5-1 2-1 2.5 2 4 2 2.5-2 4-2 2.5 2 4 2 2-1 2-1M2 21h20M7 8v3M12 8v3M17 8v3M7 4h.01M12 4h.01M17 4h.01',
 money:'M4 6h16a2 2 0 0 1 2 2v8a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-8a2 2 0 0 1 2 -2zM10 12a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M6 12h.01M18 12h.01',
 coins:'M13.744 17.736a6 6 0 1 1-7.48-7.48M15 6h1v4M6.134 14.768l.866-.5 2 3.464M10 8a6 6 0 1 0 12 0a6 6 0 1 0 -12 0',
 card:'M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-10a2 2 0 0 1 2 -2zM2 10L22 10M6 14h2',
 bank:'M10 18v-7M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949zM14 18v-7M18 18v-7M3 22h18M6 18v-7',
 receipt:'M12 17V7M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z',
 piggy:'M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1zM16 10h.01M2 8v1a2 2 0 0 0 2 2h1',
 trend:'M16 7h6v6M22 7l-8.5 8.5-5-5L2 17',
 chart:'M3 3v16a2 2 0 0 0 2 2h16M18 17V9M13 17V5M8 17v-3',
 pie:'M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1zM21.21 15.89A10 10 0 1 1 8 2.83',
 car:'M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2M5 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M9 17h6M15 17a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
 bus:'M8 6v6M15 6v6M2 12h19.6M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2s-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3M5 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M9 18h5M14 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
 bike:'M12 17.5v-2.672a2 2 0 0 0-.586-1.414l-2.006-2.006a.5.5 0 0 1 .053-.754l3.116-2.337a.5.5 0 0 1 .716.123l1.113 1.67a2 2 0 0 0 1.664.89H17M15 5a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M15 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0M2 17.5a3.5 3.5 0 1 0 7 0a3.5 3.5 0 1 0 -7 0',
 plane:'M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2',
 local:'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0M9 10a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
 route:'M3 11l19-9-9 19-2-8-8-2z',
 map:'M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0zM15 5.764v15M9 3.236v15',
 place:'M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0M9 10a3 3 0 1 0 6 0a3 3 0 1 0 -6 0',
 health:'M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27',
 pill:'M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7M8.5 8.5l7 7',
 dumb:'M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829zM2.5 21.5l1.4-1.4M20.1 3.9l1.4-1.4M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829zM9.6 14.4l4.8-4.8',
 run:'M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0M16 17h4M4 13h4',
 bed:'M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9',
 paw:'M9 4a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M16 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M18 16a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045q-.64-2.065-2.7-2.705A3.5 3.5 0 0 1 5.5 10Z',
 cat:'M12 5c.67 0 1.35.09 2 .26 1.78-2 5.03-2.84 6.42-2.26 1.4.58-.42 7-.42 7 .57 1.07 1 2.24 1 3.44C21 17.9 16.97 21 12 21s-9-3-9-7.56c0-1.25.5-2.4 1-3.44 0 0-1.89-6.42-.5-7s4.72.23 6.5 2.23A9 9 0 0 1 12 5M8 14v.5M16 14v.5M11.25 16.25h1.5L12 17z',
 dog:'M11.25 16.25h1.5L12 17zM16 14v.5M4.42 11.247A13.2 13.2 0 0 0 4 14.556C4 18.728 7.582 21 12 21s8-2.272 8-6.444a11.7 11.7 0 0 0-.493-3.309M8 14v.5M8.5 8.5c-.384 1.05-1.083 2.028-2.344 2.5-1.931.722-3.576-.297-3.656-1-.113-.994 1.177-6.53 4-7 1.923-.321 3.651.845 3.651 2.235A7.5 7.5 0 0 1 14 5.277c0-1.39 1.844-2.598 3.767-2.277 2.823.47 4.113 6.006 4 7-.08.703-1.725 1.722-3.656 1-1.261-.472-1.855-1.45-2.239-2.5',
 flower:'M12 5a3 3 0 1 1 3 3m-3-3a3 3 0 1 0-3 3m3-3v1M9 8a3 3 0 1 0 3 3M9 8h1m5 0a3 3 0 1 1-3 3m3-3h-1m-2 3v-1M10 8a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M12 10v12M12 22c4.2 0 7-1.667 7-5-4.2 0-7 1.667-7 5M12 22c-4.2 0-7-1.667-7-5 4.2 0 7 1.667 7 5',
 sprout:'M14 9.536V7a4 4 0 0 1 4-4h1.5a.5.5 0 0 1 .5.5V5a4 4 0 0 1-4 4 4 4 0 0 0-4 4c0 2 1 3 1 5a5 5 0 0 1-1 3M4 9a5 5 0 0 1 8 4 5 5 0 0 1-8-4M5 21h14',
 tree:'M17 14l3 3.3a1 1 0 0 1-.7 1.7H4.7a1 1 0 0 1-.7-1.7L7 14h-.3a1 1 0 0 1-.7-1.7L9 9h-.2A1 1 0 0 1 8 7.3L12 3l4 4.3a1 1 0 0 1-.8 1.7H15l3 3.3a1 1 0 0 1-.7 1.7zM12 22v-3',
 fire:'M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4',
 zap:'M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z',
 spark:'M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594zM20 2v4M22 4h-4M2 20a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
 rocket:'M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2zM9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05',
 trophy:'M10 14.66V17a1 1 0 0 1-1 1 2 2 0 0 0-2 2v2M14 14.66V17a1 1 0 0 0 1 1 2 2 0 0 1 2 2v2M17.916 10H19.5A2.5 2.5 0 0 0 22 7.5V5a1 1 0 0 0-1-1h-3M4 22h16M6 9a6 6 0 0 0 12 0V3a1 1 0 0 0-1-1H7a1 1 0 0 0-1 1zM6.084 10H4.5A2.5 2.5 0 0 1 2 7.5V5a1 1 0 0 1 1-1h3',
 flag:'M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528',
 keyy:'M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4zM16 7.5a0.5 0.5 0 1 0 1 0a0.5 0.5 0 1 0 -1 0',
 box:'M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73zM12 22V12M3.29 7L12 12 20.71 7M7.5 4.27l9 5.15',
 archive:'M3 3h18a1 1 0 0 1 1 1v3a1 1 0 0 1 -1 1h-18a1 1 0 0 1 -1 -1v-3a1 1 0 0 1 1 -1zM4 8v11a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8M10 12h4',
 wrench:'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z',
 puzzle:'M15.39 4.39a1 1 0 0 0 1.68-.474 2.5 2.5 0 1 1 3.014 3.015 1 1 0 0 0-.474 1.68l1.683 1.682a2.414 2.414 0 0 1 0 3.414L19.61 15.39a1 1 0 0 1-1.68-.474 2.5 2.5 0 1 0-3.014 3.015 1 1 0 0 1 .474 1.68l-1.683 1.682a2.414 2.414 0 0 1-3.414 0L8.61 19.61a1 1 0 0 0-1.68.474 2.5 2.5 0 1 1-3.014-3.015 1 1 0 0 0 .474-1.68l-1.683-1.682a2.414 2.414 0 0 1 0-3.414L4.39 8.61a1 1 0 0 1 1.68.474 2.5 2.5 0 1 0 3.014-3.015 1 1 0 0 1-.474-1.68l1.683-1.682a2.414 2.414 0 0 1 3.414 0z',
 flask:'M14 2v6a2 2 0 0 0 .245.96l5.51 10.08A2 2 0 0 1 18 22H6a2 2 0 0 1-1.755-2.96l5.51-10.08A2 2 0 0 0 10 8V2M6.453 15h11.094M8.5 2h7',
 ruler:'M21.3 15.3a2.4 2.4 0 0 1 0 3.4l-2.6 2.6a2.4 2.4 0 0 1-3.4 0L2.7 8.7a2.41 2.41 0 0 1 0-3.4l2.6-2.6a2.41 2.41 0 0 1 3.4 0ZM14.5 12.5l2-2M11.5 9.5l2-2M8.5 6.5l2-2M17.5 15.5l2-2',
 type:'M12 4v16M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2M9 20h6',
 scissors:'M3 6a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M8.12 8.12 12 12M20 4 8.12 15.88M3 18a3 3 0 1 0 6 0a3 3 0 1 0 -6 0M14.8 14.8 20 20',
 print:'M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2M6 9V3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v6M7 14h10a1 1 0 0 1 1 1v6a1 1 0 0 1 -1 1h-10a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1z',
 mail:'M22 7l-8.991 5.727a2 2 0 0 1-2.009 0L2 7M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-16a2 2 0 0 1 -2 -2v-12a2 2 0 0 1 2 -2z',
 call:'M13.832 16.568a1 1 0 0 0 1.213-.303l.355-.465A2 2 0 0 1 17 15h3a2 2 0 0 1 2 2v3a2 2 0 0 1-2 2A18 18 0 0 1 2 4a2 2 0 0 1 2-2h3a2 2 0 0 1 2 2v3a2 2 0 0 1-.8 1.6l-.468.351a1 1 0 0 0-.292 1.233 14 14 0 0 0 6.392 6.384',
 file:'M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2zM14 2v5a1 1 0 0 0 1 1h5',
 files:'M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706zM5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1',
 board2:'M5 3v14M12 3v8M19 3v18',
 checkc:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M16 9l-5.5 5.5L8 12',
 help:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5M12 17h.01',
 info:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M12 16v-4M12 8h.01',
 alert:'M21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01',
 smile:'M15 10V9M16.472 15a6 6 0 0 1-8.943 0M9 10V9M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0',
 sofa:'M20 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v3M2 16a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5a2 2 0 0 0-4 0v1.5a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5V11a2 2 0 0 0-4 0zM4 18v2M20 18v2M12 4v9',
 truck:'M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14M15 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0M5 18a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
 store:'M15 21v-5a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v5M17.774 10.31a1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.451 0 1.12 1.12 0 0 0-1.548 0 2.5 2.5 0 0 1-3.452 0 1.12 1.12 0 0 0-1.549 0 2.5 2.5 0 0 1-3.77-3.248l2.889-4.184A2 2 0 0 1 7 2h10a2 2 0 0 1 1.653.873l2.895 4.192a2.5 2.5 0 0 1-3.774 3.244M4 10.95V19a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8.05',
 build:'M10 12h4M10 8h4M14 21v-3a2 2 0 0 0-4 0v3M6 10H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-2M6 21V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v16',
 umbrella:'M12 13v7a2 2 0 0 0 4 0M12 2v2M20.992 13a1 1 0 0 0 .97-1.274 10.284 10.284 0 0 0-19.923 0A1 1 0 0 0 3 13z',
 music2:'M11.9 12.1l4.514-4.514M20.1 2.3a1 1 0 0 0-1.4 0l-1.114 1.114A2 2 0 0 0 17 4.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 17.828 7h1.344a2 2 0 0 0 1.414-.586L21.7 5.3a1 1 0 0 0 0-1.4zM6 16l2 2M8.23 9.85A3 3 0 0 1 11 8a5 5 0 0 1 5 5 3 3 0 0 1-1.85 2.77l-.92.38A2 2 0 0 0 12 18a4 4 0 0 1-4 4 6 6 0 0 1-6-6 4 4 0 0 1 4-4 2 2 0 0 0 1.85-1.23z',
 swap:'M8 3 4 7l4 4M4 7h16M16 21l4-4-4-4M20 17H4',
 more2:'M2 12a10 10 0 1 0 20 0a10 10 0 1 0 -20 0M8 12h8M12 8v8',
 baby:'M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5M15 12h.01M19.38 6.813A9 9 0 0 1 20.8 10.2a2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1M9 12h.01'};
/* ícones que dá para escolher, com as palavras da busca */
const ICON_PICK=[["note","caderno anotação"],["page","página documento texto"],["file","arquivo papel"],["files","arquivos"],["folder","pasta"],["archive","arquivo caixa"],["book","livro caderno"],["bookopen","livro aberto leitura"],["books","biblioteca livros estante"],["grad","formatura faculdade curso"],["school","escola faculdade"],["pen","caneta vetor design"],["brush","pincel pintura arte"],["palette","paleta cores design"],["edit","lápis escrever"],["ruler","régua medida"],["type","letra tipografia fonte"],["scissors","tesoura cortar"],["print","impressora impressão"],["image","imagem foto"],["layers","camadas"],["columns","colunas"],["gallery","galeria grade"],["base","tabela base"],["board2","quadro kanban"],["board","apresentação quadro"],["chart","gráfico barras"],["pie","gráfico pizza"],["trend","crescimento gráfico"],["target","alvo meta foco"],["goal","meta gol"],["flag","bandeira"],["trophy","troféu prêmio"],["star","estrela favorito"],["heart","coração amor"],["light","lâmpada ideia"],["brain","cérebro mente"],["spark","brilho mágica ia"],["zap","raio energia"],["fire","fogo"],["rocket","foguete projeto"],["puzzle","quebra-cabeça"],["flask","laboratório ciência"],["globe","mundo site internet"],["lang","idioma inglês tradução"],["chat","conversa balão"],["mail","e-mail carta"],["call","telefone"],["phone","celular"],["laptop","notebook computador"],["monitor","monitor tela computador"],["mouse","cursor mouse"],["code","código programação"],["link","link"],["cloud","nuvem"],["cal","calendário data"],["week","semana"],["clock","relógio hora"],["bell","sino aviso"],["task","tarefas lista"],["checkc","concluído check"],["list","lista"],["inbox","caixa de entrada"],["tag","etiqueta"],["pin","alfinete"],["place","lugar local"],["map","mapa"],["home","casa início"],["sofa","sofá móveis"],["bed","cama sono"],["build","prédio empresa"],["store","loja"],["work","trabalho maleta"],["wrench","ferramenta ajuste"],["gear","configurações engrenagem"],["box","pacote caixa"],["truck","caminhão mudança entrega"],["keyy","chave"],["lock","cadeado senha"],["shield","escudo segurança"],["user","pessoa"],["users","pessoas amigos"],["baby","bebê"],["smile","sorriso feliz"],["paw","pata pet"],["cat","gato"],["dog","cachorro"],["flower","flor"],["leaf","folha natureza"],["sprout","planta broto"],["tree","árvore"],["sun","sol"],["moon","lua noite"],["umbrella","guarda-chuva praia"],["coffee","café"],["food","comida restaurante talheres"],["pizza","pizza"],["cake","bolo aniversário"],["cart","mercado carrinho"],["bag","sacola compras"],["shirt","roupa camiseta"],["gift","presente"],["party","festa lazer"],["music","música"],["head","fone"],["music2","violão"],["mic","microfone podcast"],["video","vídeo aula"],["film","filme cinema"],["tv","tv série assinatura"],["camera","câmera foto"],["game","jogo"],["money","dinheiro nota"],["coins","moedas"],["card","cartão"],["bank","banco"],["wallet","carteira"],["receipt","recibo conta"],["piggy","cofrinho poupança"],["health","saúde coração"],["pill","remédio"],["dumb","academia treino"],["run","corrida passos"],["car","carro"],["bus","ônibus transporte"],["bike","bicicleta"],["plane","avião viagem"],["news","jornal notícia"],["search","busca"],["help","dúvida ajuda"],["info","informação"],["alert","atenção"],["refresh","revisão repetir"],["swap","troca transferência"]];
/* emojis guardados antes viram ícone de traço só na hora de mostrar */
const EMO_LINE=new Map(Object.entries({"note":"📝🗒📋📓📔📒","page":"📄📃📑","folder":"📁📂🗂","archive":"🗄🗃","book":"📕📗📘📙","bookopen":"📖","books":"📚","grad":"🎓","school":"🏫","pen":"🖊🖋✒","brush":"🖌🖍","palette":"🎨","edit":"✏","ruler":"📐📏","scissors":"✂","print":"🖨","image":"🖼🌄","chart":"📊","trend":"📈📉","target":"🎯","flag":"🚩🏁","trophy":"🏆🥇🏅","star":"⭐🌟","heart":"❤🧡💛💚💙💜🖤🤍💕💖💗💘💞🩷","light":"💡","brain":"🧠","spark":"✨","zap":"⚡","fire":"🔥","rocket":"🚀","puzzle":"🧩","flask":"🔬🧪⚗","globe":"🌍🌎🌏🌐","lang":"🗣🔤","chat":"💬💭🗨","mail":"✉📧📩📨","call":"📞☎","phone":"📱📲","laptop":"💻","monitor":"🖥","mouse":"🖱","link":"🔗","cloud":"☁","cal":"📅📆🗓","clock":"⏰🕐⏳⌛⏱","bell":"🔔","checkc":"✅☑✔","tag":"🏷🔖","pin":"📌","place":"📍","map":"🗺","home":"🏠🏡","sofa":"🛋","bed":"🛏😴","build":"🏢","store":"🏪🏬","work":"💼","wrench":"🔧🔨🛠","gear":"⚙","box":"📦","truck":"🚚","keyy":"🔑🗝","lock":"🔒🔐","shield":"🛡","user":"👤👩👨🧑","users":"👥👭👫👬👪","baby":"👶","smile":"😀😃😄😊🙂😍","paw":"🐾","cat":"🐱🐈","dog":"🐶🐕","flower":"🌸🌷🌹🌺🌻🌼💐","leaf":"🌿🍃🍂","sprout":"🌱🪴","tree":"🌳🌲🎄","sun":"☀🌞","moon":"🌙🌛","umbrella":"🏖☂","coffee":"☕","food":"🍽🍴🍳🍔🍲","pizza":"🍕","cake":"🎂🍰","cart":"🛒","bag":"🛍","shirt":"👗👕👚","gift":"🎁","party":"🎉🎊🥳","music":"🎵🎶","head":"🎧","music2":"🎸","mic":"🎤🎙","video":"🎥📹","film":"🎬","tv":"📺","camera":"📷📸","game":"🎮🕹","money":"💵💰💸","coins":"🪙","card":"💳","bank":"🏦🏛","receipt":"🧾","piggy":"🐷🐖","health":"🏥🩺","pill":"💊","dumb":"🏋💪","run":"🏃","car":"🚗🚙","bus":"🚌","bike":"🚲🚴","plane":"✈","news":"📰🗞","search":"🔍🔎","help":"❓","alert":"⚠❗","refresh":"🔄🔃","swap":"🔁↔","eye":"👁👀","code":"👾🤖","x":"❌","more2":"➕"}).flatMap(([k,v])=>[...v].map(c=>[c,k])));
const NAV_ICON={inicio:'home',notas:'page',calendario:'cal',revisoes:'refresh',tarefas:'task',bases:'base',quadros:'board',grafo:'graph',temas:'tag'};
function icon(name,cls){const p=ICON_PATHS[name]||ICON_PATHS.page;return '<svg class="'+(cls||'')+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+p+'"/></svg>'}
function iconOf(ic,fb){const none={n:fb||'page',c:'',b:''};if(typeof ic!=='string'||!ic)return none;
 if(ic.startsWith('line:')){const[n,c,b]=ic.slice(5).split(':');return{n:ICON_PATHS[n]?n:none.n,c:PASTEL[c]?c:'',b:PASTEL[b]?b:''}}
 const h=[...ic].map(x=>EMO_LINE.get(x)).find(Boolean);return{n:h||none.n,c:'',b:''}}
const iconStr=o=>'line:'+o.n+(o.c||o.b?':'+(o.c||''):'')+(o.b?':'+o.b:'');
/* só traço: o que muda é a cor do ícone e a corzinha do fundo */
function pageIcon(ic,fb){const o=iconOf(ic,fb);return '<span class="pic'+(o.b?' bg':'')+'"'+(o.c||o.b?' style="'+(o.c?'color:'+pastel(o.c)[0]:'')+(o.b?';background:'+pastel(o.b)[1]:'')+'"':'')+'>'+icon(o.n)+'</span>'}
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
 reviews:{sets:[],cards:[],attempts:[],topics:[]},inbox:[],books:[],shows:[],pets:[],shop:[],shopLists:[],food:[],diario:[],places:[],estudo:[],ciclo:[],
 calendars:[{id:'cal-padrao',name:'Pessoal',color:'azul'}],events:[],
 taskLists:[{id:'lista-padrao',title:'Tarefas'}],tasks:[]}}
function markLocalCreate(x){const now=new Date().toISOString();x._origin='local-create';x._googleUpload='pending';x._clientMutationId=String(x.id);x._localCreatedAt=now;return x}
function isMirrorLocal(x,kind){return !!(x&&!x.googleId&&(x._mirror||x.source==='google'||(kind==='task'?/^(task|gtask)-\d+$/:kind==='event'?/^ev-\d+$/: /^(ev|task|gtask)-\d+$/).test(String(x.id))))}
function normalize(st){
 const e=emptyState();st=st&&typeof st==='object'?st:{};
 for(const k of['bases','items','relations','boards','calendars','events','taskLists','tasks','inbox','books','shows','pets','shop','shopLists','food','diario','places','estudo','ciclo'])if(!Array.isArray(st[k]))st[k]=e[k];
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
let saveTimer=null,saveDirty=false,semEspaco=0;
/* O navegador dá uns 5 MB por site. Se encher, solta o que é só cópia e pode ser buscado de novo
   (notícias, capas, preços, tempo) e grava outra vez. Nunca mexe no que ela escreveu. */
function LDguarda(k,v){try{localStorage.setItem(k,v);return}catch(e){
  const l=Object.keys(localStorage).filter(x=>/^(ld-noticias:|ld-pubr|ld-lv-|ld-shop-img|ld-shop-op|ld-tempo$|lidesigner-livros-|lidesigner-rel:|lidesigner-alta|lidesigner-indicados)/.test(x)&&x!==k);
  for(const x of l){localStorage.removeItem(x);try{localStorage.setItem(k,v);return}catch(z){}}
  throw e}}
window.LDguarda=LDguarda;
function writeLocal(){saveDirty=false;
 try{LDguarda(storageKey(currentOwnerId),JSON.stringify(S));semEspaco=0}
 catch(e){if(Date.now()-semEspaco<18e5)return;semEspaco=Date.now();
  toast(currentOwnerId?'A memória deste aparelho encheu. O que você faz continua indo para a sua conta quando há internet.':'Este aparelho está sem espaço para salvar. Exporte um backup em Configurações.')}}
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
  try{LDguarda(storageKey(currentOwnerId),JSON.stringify(S))}catch(e){}
  currentOwnerId=next;
  S=loadStateFor(next);applyTombstones();
  if(typeof onOwnerChanged==='function')onOwnerChanged();
  return true;
 },
 setState(state,opts){opts=opts||{};
  if(opts.ownerId!==undefined&&(opts.ownerId?String(opts.ownerId):null)!==currentOwnerId)return false;
  S=mesmasLinhas(S,normalize(JSON.parse(JSON.stringify(state||{}))));applyTombstones();saveNow(opts.source||'external');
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
function taskStatusText(t){if(!t)return '';if(t.status==='completed'||t.kanban==='concluido')return 'Concluído';return statTxt(taskStage(t))}
function eventStatusText(ev){if(!ev)return '';if(ev.status&&STATUS_LABEL[ev.status])return STATUS_LABEL[ev.status];if(ev.status&&statusColorName(ev.status))return String(ev.status);const v=ev.props&&ev.props.status;return String(Array.isArray(v)?(v[0]||''):(v||''))}
function statusPastel(text){return pastel(statusColorName(text))}
function statusChipHtml(text){const p=statusPastel(text);if(!p||!text)return '';return '<span class="chip status-pill" style="background:'+p[1]+';color:'+p[0]+'"><span class="status-dot" style="background:'+p[0]+'"></span>'+esc(text)+'</span>'}
function isDeleted(x){return !!(x&&x.deletedAt)}
/* linha vazia que sobrou de uma base apagada: sem título, texto nem propriedade. Continua guardada, só não polui as listas */
function isGhost(i){return !!i.baseId&&!String(i.title||'').trim()&&!baseById(i.baseId)&&!i.icon&&!i.cover&&!String(i.body||'').trim()&&!Object.keys(i.props||{}).some(k=>{const v=i.props[k];return v!=null&&v!==''&&!(Array.isArray(v)&&!v.length)})&&!(i.blocks||[]).some(b=>b&&(String(b.text||'').trim()||b.type!=='text'))}
function liveItems(){return S.items.filter(i=>!isDeleted(i)&&!isGhost(i))}
function liveTasks(){return S.tasks.filter(t=>!isDeleted(t))}
function liveEvents(){return S.events.filter(e=>!isDeleted(e))}
function liveBoards(){return S.boards.filter(b=>!isDeleted(b))}
function liveInbox(){return (S.inbox||[]).filter(i=>!isDeleted(i))}
function trashCount(){return S.items.filter(isDeleted).length+S.tasks.filter(x=>isDeleted(x)&&!x._hide).length+S.events.filter(x=>isDeleted(x)&&!x._hide).length+S.boards.filter(isDeleted).length+(S.inbox||[]).filter(isDeleted).length+(S.books||[]).filter(isDeleted).length+(S.places||[]).filter(isDeleted).length+(S.shows||[]).filter(isDeleted).length}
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
 if(itemDate(it))lines.push('**Data:** '+fmtWhen(itemDate(it)));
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
 {id:'diario',name:'Diário de hoje',icon:'line:note',title:()=>'Diário — '+fmtDate(todayStr()),blocks:[['h2','Como foi o dia'],['text',''],['h2','Gratidão'],['bullet',''],['h2','Amanhã'],['todo','']]},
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
/* data com hora só quando a pessoa pôs hora: AAAA-MM-DDTHH:MM */
const fmtWhen=s=>fmtDate(s)+(/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(String(s||''))?', '+String(s).slice(11):'');
const dateText=(it,p)=>{const a=it.props[p.key],z=it.props[p.key+'_fim'];return fmtWhen(a)+(a&&z?' → '+fmtDate(z):'')};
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
 /* livros, filmes e séries entram pelo campo Temas e pelas anotações */
 const tg=b=>(b.tags||[]).map(t=>'#'+t).join(' ')+(b.tags&&b.tags.length&&b.notes?' · ':'')+(b.notes||'');
 (S.books||[]).forEach(b=>{if(!b.deletedAt)scan(tg(b),{id:'livro:'+b.id,title:b.title,icon:'line:book',updatedAt:b.updatedAt})});
 (S.shows||[]).forEach(b=>{if(!b.deletedAt)scan(tg(b),{id:'filme:'+b.id,title:b.title,icon:b.kind==='serie'?'line:tv':'line:film',updatedAt:b.updatedAt})});
 return map;
}
function themeOf(name){const m=extractThemes(),k=Object.keys(m).find(x=>normTxt(x)===normTxt(name));return k?m[k]:[]}
const themeCount=m=>Object.keys(m).map(t=>({t,n:new Set(m[t].map(x=>String(x.item.id))).size})).sort((a,b)=>b.n-a.n||a.t.localeCompare(b.t,'pt-BR'));
function graphData(){
 const nodes=[],edges=[],seen=new Set();
 liveItems().forEach(it=>{nodes.push({id:it.id,label:it.title||'Sem título',kind:'page',color:colorName(it.bgColor||it.color)});seen.add(it.id)});
 S.bases.forEach(bs=>{const id='base:'+bs.id;nodes.push({id,label:bs.name||'Base',kind:'base',refId:bs.id});seen.add(id);
  liveItems().filter(i=>String(i.baseId)===String(bs.id)).forEach(i=>edges.push([i.id,id]))});
 /* livros, filmes e séries entram pelos temas */
 [[S.books,'livro:','book'],[S.shows,'filme:','show']].forEach(([l,p,kind])=>(l||[]).forEach(b=>{if(b.deletedAt)return;const id=p+b.id;nodes.push({id,label:b.title||'Sem título',kind,refId:b.id});seen.add(id)}));
 (S.taskLists||[]).forEach(l=>{const id='list:'+l.id;nodes.push({id,label:l.title||'Lista',kind:'tasklist',refId:l.id});seen.add(id)});
 liveTasks().forEach(t=>{const id='task:'+t.id;nodes.push({id,label:t.title||'Tarefa',kind:'task',refId:t.id});seen.add(id);
  if(t.listId&&seen.has('list:'+t.listId))edges.push([id,'list:'+t.listId]);
  if(t.sourceItemId&&seen.has(t.sourceItemId))edges.push([t.sourceItemId,id]);
  if(t.parentId&&seen.has('task:'+t.parentId))edges.push(['task:'+t.parentId,id])});
 (S.calendars||[]).forEach(c=>{const id='cal:'+c.id;nodes.push({id,label:c.name||'Calendário',kind:'calendar',refId:c.id,color:hexColor(c.color)||colorName(c.color)});seen.add(id)});
 liveEvents().forEach(ev=>{const id='event:'+ev.id;nodes.push({id,label:ev.title||'Evento',kind:'event',refId:ev.id});seen.add(id);
  if(ev.calendarId&&seen.has('cal:'+ev.calendarId))edges.push([id,'cal:'+ev.calendarId]);
  if(ev.sourceItemId&&seen.has(ev.sourceItemId))edges.push([ev.sourceItemId,id])});
/* quadros: ligados às páginas que citam e às páginas onde estão */
 liveBoards().forEach(bd=>{const id='board:'+bd.id;nodes.push({id,label:bd.name||'Quadro',kind:'board',refId:bd.id});seen.add(id)});
 liveItems().forEach(it=>{(it.blocks||[]).forEach(b=>{if(b.type==='quadro'&&b.refId&&seen.has('board:'+b.refId))edges.push([it.id,'board:'+b.refId])});boardMentions(it).forEach(bd=>edges.push(['board:'+bd.id,it.id]))});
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
/* A sincronização troca o estado inteiro. Menus e janelas abertos guardam a linha que mostram; se ela virasse outra,
   apagar ou renomear mexeria numa cópia solta e nada mudaria na tela. Por isso a linha de mesmo id continua sendo o mesmo objeto, só com o conteúdo novo. */
function mesmasLinhas(old,nw){if(!old||!nw)return nw;for(const k of ['bases','items','relations','boards','calendars','events','taskLists','tasks','inbox','books','shows','pets','shop','shopLists','food','diario','places','estudo','ciclo']){if(!Array.isArray(old[k])||!Array.isArray(nw[k]))continue;const m=new Map();old[k].forEach(r=>{if(r&&r.id!=null)m.set(String(r.id),r)});
 nw[k]=nw[k].map(r=>{const o=r&&r.id!=null&&m.get(String(r.id));if(!o||o===r)return r;m.delete(String(r.id));for(const f of Object.keys(o))if(!(f in r))delete o[f];return Object.assign(o,r)})}return nw}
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
  liveItems().forEach(it=>{if(no.has(String(it.baseId)))return;const ds=String(itemDate(it)||''),h=/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(ds),d=parseDate(ds.slice(0,10)+(h?ds.slice(10):'T00:00'));if(!d||d<from||d>=to)return;
   if(it.linkedTaskId&&tk.has(String(it.linkedTaskId))||it.linkedEventId&&ek.has(String(it.linkedEventId)))return;
   out.push({kind:'note',id:it.id,title:it.title||'Sem título',date:d,allDay:!h,item:it})})}
 return out.sort((a,b)=>(b.allDay-a.allDay)||a.date-b.date);
};
function itemOptions(p){return (p.options||[]).map(o=>typeof o==='string'?{value:o}:o).filter(o=>o&&o.value!=null)}
function optionColor(p,v){const o=itemOptions(p).find(x=>x.value===v);return pastel((o&&o.color)||statusColorName(v)||(p.type==='status'?'cinza':selectColorName(v)))||pastel('cinza')}
const isTitleProp=p=>p.type==='title'||['title','titulo','nome'].includes(String(p.key).toLowerCase());

/* Quem aponta para esta página: menções, relações e links */
/* quadros que citam a página: cartão da página no quadro, ou o nome dela num adesivo como [[Nome]] ou @Nome */
function boardMentions(it){if(!it)return[];const t=String(it.title||'').trim(),lt=normTxt(t),id=String(it.id),re=t.length>=2?new RegExp('(?:\\[\\[\\s*'+lt.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\s*\\]\\]|@'+lt.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'(?![\\p{L}\\p{N}]))','u'):null;
 return liveBoards().filter(bd=>(bd.elements||[]).some(e=>e.kind==='cartao'&&!['task','event'].includes(e.refKind)&&same(e.refId,id)||re&&e.text&&re.test(normTxt(plainText(String(e.text))))))}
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
  ['items','boards','inbox','books','shows','places'].forEach(k=>(old[k]||[]).forEach(x=>{if(x.deletedAt)return;const cur=(S[k]=S[k]||[]).find(y=>same(y.id,x.id));
   if(!cur){S[k].push(Object.assign(x,{updatedAt:now}));n++}else if(cur.deletedAt){cur.deletedAt=null;cur.updatedAt=now;n++}}));
  /* diário e alimentação: só os dias que sumiram. Compras: só listas que sumiram inteiras, com os produtos delas. */
  const falta=(k,f)=>(old[k]||[]).filter(x=>!x.deletedAt&&!(S[k]||[]).some(y=>same(y.id,x.id))&&(!f||f(x))).map(x=>{(S[k]=S[k]||[]).push(Object.assign(x,{updatedAt:now}));n++;return x});
  falta('diario');falta('food');falta('estudo');falta('ciclo');{const l=falta('shopLists');falta('shop',x=>l.some(y=>same(y.id,x.list)))}
  old.bases.forEach(b=>{if(!baseById(b.id)){delete tombs().bases[String(b.id)];S.bases.push(b);n++}});
  old.relations.forEach(r=>{if(!S.relations.some(y=>same(y.id,r.id)))S.relations.push(r)});
  saveNow('local');return n}
};
