/* Página que também é tarefa ou evento, e tarefas ou eventos criados dentro da página.
   A página guarda as anotações; a tarefa ou o evento é o registro que vai para o Google.
   it.link = {k:'task'|'event', refId, m, g, t, d}: t e d são o último título e a última data combinados
   entre os dois, e mostram de que lado veio a mudança. */
const Liga=(()=>{
let of=new Map();
const list=k=>k==='task'?S.tasks:S.events,ISO=/^\d{4}-\d\d-\d\dT\d\d:\d\d$/;
/* o id muda quando o item chega ao Google: procura também pela marca de criação, pelo id de lá e pela origem */
const find=(k,r,src,t)=>{const l=list(k).filter(x=>!isDeleted(x));return l.find(x=>same(x.id,r.refId))||r.m&&l.find(x=>x._clientMutationId===r.m)||r.g&&l.find(x=>x.googleId===r.g)||src!=null&&l.find(x=>same(x.sourceItemId,src)&&(x.title||'')===t)||null};
const mark=(r,x)=>{r.refId=x.id;if(x._clientMutationId)r.m=x._clientMutationId;if(x.googleId)r.g=x.googleId};
const live=it=>it&&it.link?find(it.link.k,it.link,it.id,it.link.t):null;
const kindOf=it=>live(it)?it.link.k:'';
const dOf=(k,x)=>k==='task'?(x.due?String(x.due).slice(0,10)+(x.time?'T'+x.time:''):''):String(x.startAt||'').slice(0,x.allDay?10:16);
const pd=it=>{const s=String(itemDate(it)||'');return ISO.test(s)?s:s.slice(0,10)};
function putD(k,x,d){if(k==='task'){x.due=d.slice(0,10)||null;x.time=d.slice(11)||null;return}
 const s=parseDate(x.startAt),e=parseDate(x.endAt)||s,all=d.length<=10,was=!!x.allDay,ns=parseDate(d+(all?'T00:00':'')),f=v=>todayStr(v)+'T'+hm(v),ne=all?addDays(ns,Math.max(0,dayDiff(s,e))):new Date(ns.getTime()+(was?36e5:Math.max(0,e-s)));
 x.startAt=f(ns);x.endAt=all?todayStr(ne)+'T00:00':f(ne);x.allDay=all;if('date' in x){x.date=x.startAt.slice(0,10);x.startTime=all?null:hm(ns);x.endTime=all?null:hm(ne);x.endDate=x.source==='google'&&all?todayStr(addDays(ne,1)):todayStr(ne)}}
function sync(){of=new Map();let push=false;liveItems().forEach(it=>{const L=it.link;
 if(L){const x=find(L.k,L,it.id,L.t);it.linkedTaskId=it.linkedEventId=undefined;if(x){mark(L,x);it[L.k==='task'?'linkedTaskId':'linkedEventId']=x.id;of.set(L.k+':'+x.id,it.id);
  const xt=x.title||'';if(xt!==L.t)it.title=xt;else if((it.title||'')!==L.t){const n=it.title||'Sem título';if(n!==xt){x.title=n;touch(x);push=true}}L.t=x.title||'';
  const xd=dOf(L.k,x),d=pd(it);if(xd!==L.d){if(d!==xd)setDate(it,xd)}else if(d!==L.d){if(!d&&L.k==='event')setDate(it,xd);else{putD(L.k,x,d);touch(x);push=true}}L.d=dOf(L.k,x)}}
 (it.blocks||[]).forEach(b=>{if(b.type!=='tarefa'&&b.type!=='evento')return;const x=find(b.type==='tarefa'?'task':'event',b,it.id,plainText(b.text));if(x){mark(b,x);b.text=esc(x.title||'')}})});
 if(push){save();gsync()}}
const calId=()=>(S.calendars.find(c=>c.writable!==false)||S.calendars[0]||{}).id;
function make(id,k){const it=itemById(id);if(!it)return;const old=live(it),ok=it.link&&it.link.k;if(old&&ok===k)return;let d=pd(it),x;const text=old?old.notes||old.description||'':'',rem=old?old.reminders||[]:it.reminders||[],base={title:it.title||'Sem título',itemId:it.id,sourceItemId:it.id,reminders:rem};
 if(k==='event'&&!d){d=todayStr();setDate(it,d)}
 if(k==='task')x=addTask(Object.assign(base,{due:d.slice(0,10)||null,time:d.slice(11)||null,notes:text}));
 else{const all=d.length<=10,e=all?d:(()=>{const v=new Date(parseDate(d).getTime()+36e5);return todayStr(v)+'T'+hm(v)})(),p=datePropOf(baseById(it.baseId)),z=p&&String(it.props[p.key+'_fim']||'').slice(0,10);x=markLocalCreate(Object.assign({id:uid(),tags:[],createdAt:NOW(),updatedAt:NOW(),calendarId:calId(),location:'',description:text,recurrence:null},base,{startAt:all?d+'T00:00':d,endAt:all?(z>d?z:d)+'T00:00':e,allDay:all}));S.events.push(x)}
 it.link={k,refId:x.id,t:x.title,d:dOf(k,x)};mark(it.link,x);it.reminders=[];if(!it.baseId&&!(it.shown||[]).includes('__date'))it.shown=[...(it.shown||[]),'__date'];
 if(old){old.deletedAt=NOW();old.updatedAt=old.deletedAt}touch(it);save();gsync();render();toast(k==='task'?'Agora esta página é uma tarefa':'Agora esta página é um evento')}
function undo(id){const it=itemById(id),x=live(it),L=it.link;if(!x)return;const go=()=>{const i=itemById(id);i.link=null;touch(i)};if(x.recurringEventId||x.recurrence&&x.recurrence!=='none'){go();return delEvent(x)}
 go();x.deletedAt=NOW();x.updatedAt=x.deletedAt;save();gsync();render();toast('Voltou a ser só página',()=>{const y=list(L.k).find(v=>same(v.id,x.id)),i=itemById(id);if(!y||!i)return;restore(L.k,y);i.link=L;touch(i);save();gsync();render()})}
/* ocorrência mais próxima, para o check do evento */
function occ(ev){const n=day0(new Date()),o=occurrences(ev,n,addDays(n,370))[0]||{s:parseDate(ev.startAt)||new Date(),e:parseDate(ev.endAt)||parseDate(ev.startAt)||new Date()};return{kind:'event',id:ev.id,title:ev.title||'Evento',date:o.s,start:o.s,end:o.e,allDay:!!ev.allDay,span:0,ev}}
const form=it=>{const x=live(it);if(!x)return;it.link.k==='task'?taskForm(x):eventForm(x,{k:evKey(occ(x))})};
function row(it){const x=live(it);if(!x)return '';const T=it.link.k==='task',c=T?null:occ(x),done=T?x.status==='completed':evDone(c);
 return '<div class="pr"><button class="pl" data-a="prop-menu" data-k="__link" aria-label="Opções">'+icon(T?'task':'cal')+'<span>'+(T?'Tarefa':'Evento')+'</span></button><div class="pv lgr">'+(T?'<button class="ck round'+(done?' on':'')+'" data-a="task-done" data-id="'+esc(x.id)+'" aria-label="Concluir">'+icon('check')+'</button>':evCheck(c))+'<button class="lgd" data-a="prop" data-k="__link">'+(done?(T?'Concluída':'Concluído'):T?'A fazer':esc((S.calendars.find(k=>same(k.id,x.calendarId))||{}).name||'Na agenda'))+'<span>Detalhes'+icon('chevR')+'</span></button></div></div>'}
function menu(el,it){const k=kindOf(it),id=it.id,T=k==='task';openMenu(el,[{head:T?'Esta página é uma tarefa':'Esta página é um evento'},{t:'Abrir detalhes',icon:'edit',run:()=>form(itemById(id))},{t:T?'Trocar para evento':'Trocar para tarefa',icon:T?'cal':'task',run:()=>make(id,T?'event':'task')},{t:'Voltar a ser só página',icon:'page',run:()=>undo(id)}])}
/* tarefa ou evento criado dentro da página, no lugar da linha escolhida */
function put(id,bid,k,x){const it=itemById(id);if(!it)return;const i=it.blocks.findIndex(b=>same(b.id,bid)),o=it.blocks[i],nb={id:uid(),type:k==='task'?'tarefa':'evento',text:esc(x.title||''),indent:o&&o.indent||0};mark(nb,x);
 if(i>=0)it.blocks.splice(i,1,nb);else{let e=it.blocks.length;const z=it.blocks[e-1];if(z&&z.type==='text'&&!plainText(z.text).trim())e--;it.blocks.splice(e,0,nb)}
 if(it.blocks[it.blocks.length-1]===nb)it.blocks.push({id:uid(),type:'text',text:''});touch(it);save()}
function inside(id,k,b){const t=b?plainText(b.text).trim():'',o={itemId:id,title:t,onNew:x=>put(id,b&&b.id,k,x)};if(b&&b.checked&&k==='task')o.kanban='concluido';k==='task'?taskForm(null,o):eventForm(null,o)}
function many(ids){snap(true);const it=page();ids.forEach(i=>{const b=blkOf(i);if(!b||!TEXTY.includes(b.type)||!plainText(b.text).trim())return;const c=b.checked,x=addTask({title:plainText(b.text).trim(),itemId:it.id,sourceItemId:it.id,status:c?'completed':'needsAction',done:!!c,kanban:c?'concluido':'a_fazer'});put(it.id,b.id,'task',x)});SEL.clear();render();toast('Viraram tarefas')}
/* a página vira tarefa e cada caixinha vira subtarefa; as recuadas ficam embaixo da caixinha de cima */
function todos(it){return (it&&it.blocks||[]).filter(b=>b.type==='todo'&&plainText(b.text).trim())}
function withSubs(id){let it=itemById(id);const l=todos(it);if(!l.length)return toast('Esta página não tem caixinhas para virar subtarefas.');
 if(!kindOf(it))make(id,'task');it=itemById(id);let top=kindOf(it)==='task'?live(it):null;
 if(!top)top=addTask({title:it.title||'Sem título',itemId:it.id,sourceItemId:it.id});
 const st=[];let n=0;l.forEach(b=>{const lv=b.indent||0;while(st.length&&st[st.length-1].lv>=lv)st.pop();const par=st.length?st[st.length-1].x:top,c=!!b.checked;
  const x=addTask({title:plainText(b.text).trim(),parentId:par.id,parentM:par._clientMutationId,listId:top.listId,itemId:it.id,sourceItemId:it.id,due:null,status:c?'completed':'needsAction',done:c,kanban:c?'concluido':'a_fazer'});
  put(id,b.id,'task',x);st.push({lv,x});n++});
 render();toast('Tarefa criada com '+n+(n===1?' subtarefa':' subtarefas'))}
function blk(b){const T=b.type==='tarefa',x=find(T?'task':'event',b,UI.pageId,plainText(b.text));return '<div class="lgb">'+(x?T?pageCard('task',x):pageCard('event',x.ev||x,occ(x)):'<div class="lr mut">'+icon(T?'task':'cal')+'<span class="t">'+esc(plainText(b.text)||'Item')+'<small>'+(T?'Tarefa apagada':'Evento apagado')+'</small></span></div>')+'</div>'}
function rest(it){const u=new Set(),x0=live(it);(it.blocks||[]).forEach(b=>{if(b.type==='tarefa'||b.type==='evento')u.add(String(b.refId))});if(x0)u.add(String(x0.id));const f=x=>same(x.sourceItemId||x.itemId||'',it.id)&&!u.has(String(x.id)),t=liveTasks().filter(f),e=liveEvents().filter(f);return{n:t.length+e.length,h:t.map(x=>taskRow(x,{noList:1})).join('')+e.map(x=>eventRow(occ(x))).join('')}}
/* data, hora e o que a página é, no mesmo lugar */
function when(at,o,set){let d=o.d.slice(0,10),h=o.d.slice(11),z=o.z||'',k=o.k||'',done=false;const was=[d,h,z,o.k0==null?k:o.k0].join('|');
 openMenu(at,'<div class="lgw"><div class="f2 b"><label class="small mut">Data<input id="lw1" type="date" value="'+esc(d)+'"></label><label class="small mut">Hora<input id="lw2" type="time" value="'+esc(h)+'"></label></div>'+(o.range?'<label class="small mut">Até (opcional)<input id="lw3" type="date" value="'+esc(z)+'"></label>':'')+(o.kinds?'<div class="seg" role="group" aria-label="O que esta página é">'+[['','Só página'],['task','Tarefa'],['event','Evento']].map(x=>'<button type="button" data-lk="'+x[0]+'" class="'+(k===x[0]?'on':'')+'" aria-pressed="'+(k===x[0])+'">'+x[1]+'</button>').join('')+'</div>':'')+'<div class="row"><button class="btn ghost sm" id="lwx">Limpar</button><span class="sp"></span><button class="btn pri sm" id="lwk">Pronto</button></div></div>',{w:300,onOpen:m=>{const q=s=>m.querySelector(s),need=()=>{if(!d){d=todayStr();q('#lw1').value=d}};
  q('#lw1').oninput=e=>d=e.target.value;q('#lw2').oninput=e=>{h=e.target.value;if(h)need()};if(q('#lw3'))q('#lw3').oninput=e=>z=e.target.value;m.querySelectorAll('[data-lk]').forEach(b=>b.onclick=()=>{k=b.dataset.lk;if(k==='event')need();m.querySelectorAll('[data-lk]').forEach(y=>{y.classList.toggle('on',y===b);y.setAttribute('aria-pressed',y===b)})});
  q('#lwk').onclick=closeMenu;q('#lwx').onclick=()=>{d=h=z='';if(k==='event')k='';closeMenu()}},onClose:()=>{if(done)return;done=true;if([d,h,z,k].join('|')===was)return;if(d&&z&&z<d)[d,z]=[z,d];set(d?d+(h?'T'+h:''):'',z,k)}})}
function pageWhen(at,id,k){const it=itemById(id),p=datePropOf(baseById(it.baseId)),c=kindOf(it);when(at,{d:pd(it),z:p?String(it.props[p.key+'_fim']||'').slice(0,10):'',k:k||c,k0:c,kinds:1,range:!!p},(d,z,nk)=>{const x=itemById(id);if(!x)return;if(!nk&&c)undo(id);setDate(x,d);if(p){if(z&&z!==d.slice(0,10))x.props[p.key+'_fim']=z;else delete x.props[p.key+'_fim']}touch(x);save();if(nk&&nk!==c)make(id,nk);else render()})}
A['pg-kind']=(el,e,d)=>{const id=d.id,k=kindOf(itemById(id));openMenu(el,[...(k?[]:[{head:'Transformar esta página em'},{t:'Tarefa',icon:'task',sub:'As anotações continuam aqui',run:()=>make(id,'task')},{t:'Evento',icon:'cal',sub:'Com dia e hora na agenda',run:()=>{const i=itemById(id);if(pd(i).length>10)return make(id,'event');setTimeout(()=>pageWhen($('[data-a="pg-kind"]')||el,id,'event'),190)}}]),...(todos(itemById(id)).length?[{head:'Criar a partir das caixinhas'},{t:k==='task'?'Caixinhas como subtarefas':'Tarefa com as caixinhas como subtarefas',icon:'task',sub:todos(itemById(id)).length+' caixinhas',run:()=>withSubs(id)}]:[]),{head:'Criar dentro da página'},{t:'Nova tarefa',icon:'plus',run:()=>inside(id,'task')},{t:'Novo evento',icon:'plus',run:()=>inside(id,'event')}])};
/* tocar na tarefa ou no evento abre a página; dentro da própria página, abre os detalhes */
['task','event'].forEach(k=>{const f=A[k];A[k]=(el,e,d)=>{const p=of.get(k+':'+d.id);if(p!=null&&itemById(p)&&!(UI.view==='pagina'&&same(UI.pageId,p)))return A.page(el,e,{id:p});f(el,e,d)}});
{const r=render,m=renderMain;let on=false;render=function(){sync();on=true;try{r()}finally{on=false}};renderMain=function(){if(!on)sync();m()}}
document.addEventListener('focusout',e=>{if(e.target.id==='title')sync()});
const badge=(k,id)=>of.has(k+':'+id)?'<span class="mut lgi" title="Tem página">'+icon('page')+'</span>':'';
return{sync,live,kindOf,make,undo,row,menu,form,inside,many,blk,rest,when,pageWhen,badge,withSubs,todos}})();
