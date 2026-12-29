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
 if(m.t==='info'){info=m;link();permBar();setTimeout(updBar,1500);if(window.PushAPI)PushAPI.renderSettings();window.dispatchEvent(new Event('li-info'))}
 else if(m.t==='ir'){const v=String(m.v||'').replace(/[^a-z]/g,'');if(location.hash==='#v='+v){UI.view=v;render()}else location.hash='#v='+v}
 else if(m.t==='pendentes'){const k=new Set(queue.map(a=>a.k));(m.l||[]).forEach(a=>{if(!k.has(a.k))queue.push(a)});drain()}
 else if(m.t==='voltar'){const p=document.querySelector('.anxv')||document.getElementById('cloud-panel'),x=document.querySelector('#modal-root [data-a="dlg-x"],#modal-root .x');
  if(p)p.remove();else if(document.querySelector('#modal-root').children.length&&typeof closeDialog==='function')closeDialog();else if(document.body.classList.contains('side-open')){const s=document.getElementById('scrim');s&&s.click()}else post({t:'voltar'})}};
window.addEventListener('app-state-changed',()=>setTimeout(send,300));
/* widget da tela inicial (aplicativo 1.5 em diante): desenha os bichinhos em 3 jeitos e manda com a ofensiva e o horário de dormir */
const png=svg=>new Promise((ok,no)=>{const m=/width="(\d+)" height="(\d+)"/.exec(svg),W=m?+m[1]:720,H=m?+m[2]:400,i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=W;c.height=H;c.getContext('2d').drawImage(i,0,0,W,H);ok(c.toDataURL('image/png').split(',')[1])};i.onerror=no;i.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)});
let wkey='',wbusy=false,wt=0;
async function widget(f){if(!(info.v>=6)||wbusy||!ready&&!f||typeof Foco==='undefined'||!Foco.widgetArt||typeof Livros==='undefined'||!Livros.widget)return'sem';let l;try{l=Foco.pets()}catch(e){return}if(!l||!l.length)return;
 const r=Livros.widget(),h=S.settings.sleepHours||null,wx=typeof Tempo!=='undefined'?Tempo.widget():null,k=JSON.stringify([3,l.map(p=>[p.name,p.coat,Foco.stg(p.xp)]),r,h,S.settings.petGlasses,wx&&wx.days.map(d=>d.d+d.k)]);if(k===wkey)return;wbusy=true;
 try{const M=['feliz','normal','dorme'],[a,b,z,aw,bw,zw]=await Promise.all(M.map(m=>png(Foco.widgetArt(m,'t'))).concat(M.map(m=>png(Foco.widgetArt(m,'w')))));post({t:'widget',a,b,z,aw,bw,zw,s:r.s,lh:r.lh,h,wx});wkey=k}catch(e){wbusy=false;return 'erro '+e}wbusy=false;return'ok'}
const wsoon=()=>{clearTimeout(wt);wt=setTimeout(widget,4000)};
window.addEventListener('app-state-changed',wsoon);window.addEventListener('tempo',wsoon);window.addEventListener('li-info',wsoon);document.addEventListener('visibilitychange',()=>{if(document.hidden)widget()});
window.addEventListener('cloud-ready',()=>{link();setTimeout(()=>{ready=true;send();drain();wsoon()},4000)});
setInterval(()=>{link();send()},20000);
/* sem as permissões a ligação toca mas não aparece: avisa uma vez por dia, com o botão que abre o próximo ajuste */
/* aplicativo antigo: avisa uma vez por dia que tem versão nova (2.0 traz o fundo do tempo no widget) */
const APPV=12;
function updBar(){const old=document.getElementById('updbar');if(!info.v||info.v>=APPV||document.getElementById('permbar')){if(old)old.remove();return}if(old)return;
 let k='';try{k=localStorage.getItem('lidesigner-upd-aviso')||''}catch(e){}if(k===todayStr()+':'+APPV)return;
 const b=document.createElement('div');b.id='updbar';b.setAttribute('role','status');b.style.cssText='position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:9998;background:var(--pop,#fff);color:var(--tx,#222);box-shadow:0 6px 28px rgba(0,0,0,.22);border-radius:14px;padding:14px 14px 12px;font-size:14px;line-height:1.45';
 b.innerHTML='<b style="display:block;margin-bottom:4px">Tem aplicativo novo: versão 2.1</b><span style="color:var(--mut,#666)">Com ele, o tempo vem de onde você está e o fundo do widget segue o tempo de agora. Seus dados continuam.</span><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button class="btn ghost sm" data-ub="x">Agora não</button><button class="btn pri sm" data-ub="ok">Baixar</button></div>';
 b.onclick=e=>{const x=e.target.closest('[data-ub]');if(!x)return;try{localStorage.setItem('lidesigner-upd-aviso',todayStr()+':'+APPV)}catch(_){}b.remove();if(x.dataset.ub==='ok')post({t:'abrir',u:location.origin+'/baixar/'})};document.body.appendChild(b)}
function permBar(){const old=document.getElementById('permbar');if(info.ok||!info.f){if(old)old.remove();return}
 let k='';try{k=localStorage.getItem('lidesigner-perm-aviso')||''}catch(e){}if(old){old.querySelector('span').textContent=info.f;return}if(k===todayStr())return;
 const b=document.createElement('div');b.id='permbar';b.setAttribute('role','alert');b.style.cssText='position:fixed;left:12px;right:12px;bottom:calc(14px + env(safe-area-inset-bottom));z-index:9999;background:var(--pop,#fff);color:var(--tx,#222);box-shadow:0 6px 28px rgba(0,0,0,.22);border-radius:14px;padding:14px 14px 12px;font-size:14px;line-height:1.45';
 b.innerHTML='<b style="display:block;margin-bottom:4px">Falta liberar para a ligação aparecer na tela</b><span style="color:var(--mut,#666)">'+esc(info.f)+'</span><div style="display:flex;gap:8px;justify-content:flex-end;margin-top:10px"><button class="btn ghost sm" data-pb="x">Agora não</button><button class="btn pri sm" data-pb="ok">Liberar</button></div>';
 b.onclick=e=>{const x=e.target.closest('[data-pb]');if(!x)return;if(x.dataset.pb==='ok')post({t:'permissoes'});else try{localStorage.setItem('lidesigner-perm-aviso',todayStr())}catch(y){}b.remove()};document.body.appendChild(b)}
/* baixar arquivo: o aplicativo salva em Downloads */
window.download=(data,name,type)=>{const f=new FileReader();f.onload=()=>post({t:'baixar',n:name,d:String(f.result).split(',')[1]||'',m:(type||'application/json').split(';')[0]});f.readAsDataURL(new Blob([data]))};
/* compartilhar (aplicativo 1.4 em diante): abre o menu do Android com o arquivo */
const share=(data,name,type)=>{const f=new FileReader();f.onload=()=>post({t:'compartilhar',n:name,d:String(f.result).split(',')[1]||'',m:(type||'application/octet-stream').split(';')[0]});f.readAsDataURL(new Blob([data]))};
window.LiNativo={open:u=>post({t:'abrir',u}),share,widget:()=>{wkey='';return widget(1)},get canShare(){return info.v>=5},test:()=>post({t:'teste'}),perms:()=>post({t:'permissoes'}),get info(){return info}};
document.documentElement.classList.add('nativo');
post({t:'ola'});
})();
