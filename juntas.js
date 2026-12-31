/* Listas de compras compartilhadas com a pessoa da casa (tabela compras_casa).
   Só vai para lá a lista que alguém escolheu compartilhar. Cada conta guarda a própria cópia,
   então funciona sem internet; aqui as cópias são igualadas, linha por linha, pela mais nova. */
const Juntas=(()=>{
const T='compras_casa',BIG=36e4;let busy=false,again=false,last=0,timer=null,lastView='';
const casa=()=>{try{const c=Fin.casa();return c&&c.active&&c.joined?c:null}catch(e){return null}},me=()=>String(currentOwnerId||'');
const nome=()=>{const c=casa();return c?(c.role==='dona'?c.member_name:c.owner_name)||'a outra pessoa':''},eu=()=>{const c=casa();return c?(c.role==='dona'?c.owner_name:c.member_name)||'':''};
const L_=()=>S.shopLists||(S.shopLists=[]),I_=()=>S.shop||(S.shop=[]),listById=id=>L_().find(l=>same(l.id,id)),itemById=id=>I_().find(r=>same(r.id,id));
const shared=L=>!!(L&&L.casa&&!L.saiu),minha=L=>!!L&&same(L.casa,me());
const mem=()=>{try{const m=JSON.parse(localStorage.getItem('ld-juntas:'+me())||'null');if(m&&m.up)return m}catch(e){}return{cur:'',up:{}}},keep=(k,m)=>{try{localStorage.setItem('ld-juntas:'+k,JSON.stringify(m))}catch(e){}};
/* troca o conteúdo sem trocar o objeto: janela ou menu aberto continua valendo */
function put(o,n){for(const f of Object.keys(o))if(!(f in n))delete o[f];return Object.assign(o,n)}
function pack(r){const d=JSON.parse(JSON.stringify(r));delete d.saiu;delete d.fora;if(d.img&&JSON.stringify(d).length>BIG){delete d.img;d.semImg=1}return d}

/* o que está diferente do que a casa já tem */
function pend(m){const out=[],sh=new Set();
 L_().forEach(L=>{const id=String(L.id);if(shared(L)){sh.add(id);if(m.up[id]!==L.updatedAt)out.push({id,kind:'lista',data:pack(L),at:L.updatedAt,mark:L.updatedAt})}
  else if(L.casaFim&&same(L.casaDe,me())&&m.up[id]!=='x'+L.casaFim){out.push({id,kind:'lista',data:{id,out:true,by:me(),updatedAt:L.casaFim},at:L.casaFim,mark:'x'+L.casaFim});
   I_().filter(r=>same(r.list,id)).forEach(r=>{const at=[L.casaFim,r.updatedAt||''].sort().pop();out.push({id:String(r.id),kind:'item',data:{id:String(r.id),out:true,by:me(),updatedAt:at},at,mark:'x'+at})})}});
 I_().forEach(r=>{const id=String(r.id),k=m.up[id];if(r.fora)return;if(sh.has(String(r.list))){if(k!==r.updatedAt)out.push({id,kind:'item',data:pack(r),at:r.updatedAt,mark:r.updatedAt})}
  else if(k&&k[0]!=='x'){const L=listById(r.list);/* saiu de uma lista compartilhada para uma só minha */
   if(L&&!L.casaFim&&!L.saiu&&!L.casaTirou)out.push({id,kind:'item',data:{id,out:true,by:me(),updatedAt:r.updatedAt},at:r.updatedAt,mark:'x'+r.updatedAt})}});
 return out.filter(x=>x.at)}

/* recebe o que mudou do outro lado */
function apply(rows,m){let ch=false;const novas=[];
 for(const x of rows.filter(x=>x.kind==='lista')){const n=x.data,at=n.updatedAt||x.updated_at,id=String(x.id),o=listById(id);
  if(n.out){if(!same(n.by,me())&&o&&shared(o)){o.casa='';o.casaTirou=at;o.deletedAt=NOW();touch(o);I_().forEach(r=>{if(same(r.list,id)&&!r.deletedAt){r.deletedAt=NOW();touch(r)}});ch=true}m.up[id]='x'+at;continue}
  if(o&&o.saiu&&!(String(n.casaAt||'')>o.saiu))continue;
  if(o&&o.casaFim&&!(String(n.casaAt||'')>o.casaFim))continue;
  if(!o){L_().push(n);ch=true;if(!n.deletedAt&&!same(n.casa,me()))novas.push(n)}
  else if(at>(o.updatedAt||'')){if(!shared(o)&&!n.deletedAt&&!same(n.casa,me()))novas.push(n);put(o,n);ch=true}
  m.up[id]=at}
 for(const x of rows.filter(x=>x.kind==='item')){const n=x.data,at=n.updatedAt||x.updated_at,id=String(x.id),o=itemById(id),k=m.up[id];
  if(n.out){if(!same(n.by,me())&&o&&!o.deletedAt&&shared(listById(o.list))){o.deletedAt=NOW();o.fora=true;touch(o);ch=true}m.up[id]='x'+at;continue}
  const L=listById(n.list);if(!shared(L))continue;
  if(!o){I_().push(n);ch=true;m.up[id]=at;continue}
  if(!o.fora&&!shared(listById(o.list)))continue;
  if(at===o.updatedAt){m.up[id]=at;continue}
  if(n.semImg&&o.img)n.img=o.img;
  /* as duas mexeram no mesmo item: vale a edição mais nova, mas o "peguei" de cada uma não se perde */
  const both=!o.fora&&k&&k!==at&&k!==o.updatedAt,win=at>(o.updatedAt||'')?n:o,lose=win===n?o:n,tk=both&&String(lose.doneT||'')>String(win.doneT||'')?{done:lose.done,doneAt:lose.doneAt,doneT:lose.doneT,doneBy:lose.doneBy}:null;
  if(win===n){put(o,n);ch=true}if(tk){Object.assign(o,tk);touch(o);ch=true}
  m.up[id]=at}
 return{ch,novas}}

async function sync(){const c=window.CloudAPI&&CloudAPI.client&&CloudAPI.client(),h=casa(),who=me();
 if(!c||!h||!who||String(c.user.id)!==who||!CloudAPI.ready||!CloudAPI.ready())return;if(busy){again=true;return}busy=true;last=Date.now();
 const ok=()=>me()===who&&casa();
 try{let m=mem();
  /* a cópia daqui voltou no tempo: relê tudo em vez de mandar o velho */
  if(L_().some(L=>shared(L)&&m.up[L.id]&&m.up[L.id][0]!=='x'&&L.updatedAt<m.up[L.id])||I_().some(r=>shared(listById(r.list))&&m.up[r.id]&&m.up[r.id][0]!=='x'&&r.updatedAt<m.up[r.id]))m.cur='';
  let cur=m.cur||'1970-01-01T00:00:00Z',got=[];const t=Date.parse(cur);if(Date.now()-t<3e4)cur=new Date(t-3e3).toISOString();
  let from=cur;for(let p=0;p<40;p++){const r=await c.sb.from(T).select('id,kind,data,updated_at,synced_at').eq('casa_owner',h.owner).gt('synced_at',from).order('synced_at').order('id').limit(400);if(r.error)throw r.error;if(!ok())return;got=got.concat(r.data);if(r.data.length)from=r.data[r.data.length-1].synced_at;if(r.data.length<400)break}
  if(got.length){const z=apply(got,m);m.cur=from;if(z.ch){save();show()}keep(who,m);z.novas.slice(0,1).forEach(L=>toast(nome()+' compartilhou a lista '+L.name+' com você'))}
  const l=pend(m);for(let i=0;i<l.length;i+=60){const part=l.slice(i,i+60),r=await c.sb.from(T).upsert(part.map(x=>({casa_owner:h.owner,id:x.id,kind:x.kind,data:x.data,updated_at:x.at})),{onConflict:'casa_owner,id'}).select('id');if(r.error)throw r.error;if(!ok())return;
   const done=new Set((r.data||[]).map(x=>String(x.id)));part.forEach(x=>{if(done.has(x.id))m.up[x.id]=x.mark});keep(who,m)}
  api.erro=null}
 catch(e){api.erro=String(e&&(e.message||e.code)||e)}
 finally{busy=false;if(again){again=false;soon(400)}}}
const soon=(ms=700)=>{clearTimeout(timer);timer=setTimeout(sync,ms)};
function show(){if(UI.view==='compras')Compras.soft();else if(UI.view==='inicio'&&!document.querySelector('.ov')&&!/^(INPUT|TEXTAREA)$/.test((document.activeElement||{}).tagName||''))renderMain()}

window.addEventListener('app-state-changed',e=>{if(e.detail&&e.detail.source==='cloud'||!casa()||!me())return;if(pend(mem()).length)soon()});
/* na tela de compras confere a cada 10 s; fora dela, só ao abrir ou voltar para o app */
setInterval(()=>{const v=UI.view,came=v!==lastView&&v==='compras';lastView=v;if(document.visibilityState!=='visible'||!casa())return;const age=Date.now()-last;
 if(!last||came&&age>3e3||v==='compras'&&age>(L_().some(l=>shared(l)&&!isDeleted(l))?1e4:6e4)||age>6e5)sync()},2000);
document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible'&&casa()&&Date.now()-last>5e3)soon(500)});window.addEventListener('online',()=>soon(1500));

function share(L){L=listById(L.id);if(!L)return;const n=NOW();delete L.casaFim;delete L.casaDe;delete L.casaTirou;delete L.saiu;L.casa=me();L.casaAt=n;touch(L);I_().forEach(r=>{if(same(r.list,L.id)&&!isDeleted(r)){delete r.fora;touch(r)}});save();render();soon(200);toast('Lista compartilhada com '+nome()+'. Vocês duas podem editar e marcar.')}
function stop(L){L=listById(L.id);if(!L)return;L.casa='';L.casaDe=me();L.casaFim=NOW();touch(L);save();render();soon(200);toast('A lista voltou a ser só sua')}
function leave(L){L=listById(L.id);if(!L)return;const id=L.id,ids=I_().filter(r=>same(r.list,id)&&!isDeleted(r)).map(r=>r.id);L.saiu=NOW();L.deletedAt=NOW();touch(L);save();UI.shopId=null;render();
 toast('Você saiu da lista. Ela continua com '+nome()+'.',()=>{const x=listById(id);if(!x)return;delete x.saiu;delete x.deletedAt;touch(x);const m=mem();m.cur='';keep(me(),m);UI.shopId=id;save();render();soon(200)})}
const api={on:()=>!!casa(),nome,eu,shared:L=>!!casa()&&shared(L),minha,share,stop,leave,sync,_t:{pend,apply,mem}};return api})();
