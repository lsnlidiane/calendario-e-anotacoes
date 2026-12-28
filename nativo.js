/* LiDesigner instalado (Android): conversa com o aplicativo que faz a "ligação" das tarefas.
   No navegador comum window.LiApp não existe e nada daqui roda. */
(function(){'use strict';
const N=window.LiApp;if(!N||!N.postMessage)return;
let info={},sent='',linked='',ready=false,queue=[];
const post=o=>{try{N.postMessage(JSON.stringify(o))}catch(e){}};
const strong=t=>typeof isStrong==='function'&&isStrong(t.reminders);
const at=t=>parseDate(String(t.due).slice(0,10)+'T'+(t.time||'09:00')).getTime();
function list(){const now=Date.now();return (S.tasks||[]).filter(t=>t&&t.due&&!t.deletedAt&&t.status!=='completed'&&t.kanban!=='concluido'&&(t.reminders||[]).length)
 .map(t=>({id:String(t.id),t:String(t.title||'Tarefa').slice(0,140),at:at(t),s:strong(t)?1:0,m:(t.reminders||[]).filter(r=>r&&(r.method||'popup')==='popup').map(r=>+r.minutes||0)}))
 .filter(x=>x.at>now-7*864e5&&x.at<now+90*864e5&&x.m.length).sort((a,b)=>a.at-b.at).slice(0,300)}
/* eventos com aviso (aplicativo 1.2 em diante): próximos 30 dias, com as repetições. Mesma conta do Cloud.java */
function events(){if(!(info.v>=3))return[];const now=Date.now(),a=new Date(now-864e5),b=new Date(now+30*864e5),st=S.settings.eventStage||{},out=[];
 dedupeEventsForDisplay(liveEvents().filter(e=>(e.reminders||[]).some(r=>r&&(r.method||'popup')==='popup'))).forEach(e=>{const m=e.reminders.filter(r=>r&&(r.method||'popup')==='popup').map(r=>+r.minutes||0),s=strong(e)?1:0;
  occurrences(e,a,b).forEach(o=>{const d=new Date(o.s);if(st[e.id+'|'+todayStr(d)]==='concluido')return;if(e.allDay)d.setHours(9,0,0,0);const at=+d;if(at>+a&&at<+b)out.push({id:'ev:'+e.id+'|'+at,t:String(e.title||'Evento').slice(0,140),at,s,m})})});return out}
function send(){if(!currentOwnerId){if(sent!=='vazio'){sent='vazio';post({t:'sair'})}return}
 /* sem a conta carregada, a lista daqui pode estar velha: quem vale é a que o aparelho já tem */
 if(!ready)return;const l=list().concat(events()).sort((a,b)=>a.at-b.at).slice(0,400),j=JSON.stringify(l);if(j!==sent){sent=j;post({t:'tarefas',l})}}
function link(){const c=window.CloudAPI&&CloudAPI.client&&CloudAPI.client();if(!c||!info.h||linked===c.user.id)return;linked=c.user.id;
 c.sb.from('alarm_devices').upsert({token_hash:info.h,owner_id:c.user.id,label:info.m||null},{onConflict:'token_hash'}).then(r=>{if(r.error)linked='';else post({t:'ligado'})},()=>{linked=''})}
function act(a){const t=taskById(a.id);if(!t)return false;
 if(a.a==='feito'){if(t.status!=='completed'){t.status='completed';t.done=true;t.kanban='concluido'}}
 else{const d=new Date(a.at);t.due=todayStr(d);t.time=hm(d)}
 touch(t);return true}
let tries=0;
function drain(){if(!queue.length||!ready||!currentOwnerId)return;const left=[],ok=[];queue.forEach(a=>(act(a)||tries>5?ok:left).push(a));queue=left;tries=left.length?tries+1:0;
 if(ok.length){saveNow('local');gsync();render();
  /* só avisa o aparelho depois que a nuvem guardou */
  let n=0;const i=setInterval(()=>{const d=CloudAPI.diagnostics();if(!d.pendingLocal||++n>40){clearInterval(i);if(!d.pendingLocal)post({t:'ok',l:ok.map(a=>a.k)})}},1000)}
 if(left.length)setTimeout(drain,1500)}
N.onmessage=e=>{let m;try{m=JSON.parse(e.data)}catch(x){return}
 if(m.t==='info'){info=m;link();if(window.PushAPI)PushAPI.renderSettings();window.dispatchEvent(new Event('li-info'))}
 else if(m.t==='pendentes'){const k=new Set(queue.map(a=>a.k));(m.l||[]).forEach(a=>{if(!k.has(a.k))queue.push(a)});drain()}
 else if(m.t==='voltar'){const p=document.querySelector('.anxv')||document.getElementById('cloud-panel'),x=document.querySelector('#modal-root [data-a="dlg-x"],#modal-root .x');
  if(p)p.remove();else if(document.querySelector('#modal-root').children.length&&typeof closeDialog==='function')closeDialog();else if(document.body.classList.contains('side-open')){const s=document.getElementById('scrim');s&&s.click()}else post({t:'voltar'})}};
window.addEventListener('app-state-changed',()=>setTimeout(send,300));
window.addEventListener('cloud-ready',()=>{link();setTimeout(()=>{ready=true;send();drain()},4000)});
setInterval(()=>{link();send()},20000);
/* baixar arquivo: o aplicativo salva em Downloads */
window.download=(data,name,type)=>{const f=new FileReader();f.onload=()=>post({t:'baixar',n:name,d:String(f.result).split(',')[1]||'',m:(type||'application/json').split(';')[0]});f.readAsDataURL(new Blob([data]))};
/* compartilhar (aplicativo 1.4 em diante): abre o menu do Android com o arquivo */
const share=(data,name,type)=>{const f=new FileReader();f.onload=()=>post({t:'compartilhar',n:name,d:String(f.result).split(',')[1]||'',m:(type||'application/octet-stream').split(';')[0]});f.readAsDataURL(new Blob([data]))};
window.LiNativo={open:u=>post({t:'abrir',u}),share,get canShare(){return info.v>=5},test:()=>post({t:'teste'}),perms:()=>post({t:'permissoes'}),get info(){return info}};
document.documentElement.classList.add('nativo');
post({t:'ola'});
})();
