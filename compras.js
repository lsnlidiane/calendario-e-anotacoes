/* LiDesigner — Lista de compras: várias listas, preço e quantidade, soma do que falta e do que já está no carrinho,
   categorias que se preenchem sozinhas e uma miniatura do produto.
   Fica em S.shopLists e S.shop, na conta. A imagem é só o endereço de uma miniatura pequena
   (Wikipédia ou Open Food Facts, sem chave), carregada quando aparece na tela; nada de foto pesada no servidor. */
const Compras=(()=>{
const CATS=[['hort','Hortifrúti','leaf'],['pad','Padaria','cake'],['carne','Carnes e peixes','food'],['latic','Frios, ovos e laticínios','coffee'],['merc','Mercearia','bag'],['bebi','Bebidas','party'],['cong','Congelados','box'],['limp','Limpeza','spark'],['hig','Higiene e beleza','health'],['pet','Pets','paw'],['bebe','Bebê','baby'],['casa','Casa','home'],['out','Outros','cart']];
const CN=Object.fromEntries(CATS.map(c=>[c[0],c[1]])),CI=Object.fromEntries(CATS.map(c=>[c[0],c[2]]));
const KW={"hort": "banana,maca,laranja,limao,tomate,alface,cebola,alho,batata,cenoura,fruta,legume,verdura,mamao,manga,uva,abacate,pepino,abobrinha,abobora,brocolis,couve,cheiro verde,salsinha,cebolinha,coentro,morango,melancia,melao,pera,kiwi,abacaxi,chuchu,beterraba,mandioca,aipim,inhame,pimentao,gengibre,rucula,agriao,espinafre,repolho,berinjela,quiabo,vagem,milho verde,jilo,maracuja,goiaba,tangerina,mexerica,ameixa,coco,batata doce", "pad": "pao,bisnaguinha,bisnaga,baguete,croissant,bolo,sonho,rosca,torrada,pao de queijo,pao frances,pao de forma,broa", "carne": "carne,frango,peixe,bife,picanha,linguica,salsicha,patinho,acem,alcatra,costela,file,tilapia,salmao,camarao,porco,lombo,bacon,hamburguer,peito de frango,coxa,sobrecoxa,asa,carne moida,cupim,fraldinha,maminha,pernil,merluza,bisteca", "latic": "leite,queijo,iogurte,manteiga,requeijao,presunto,mortadela,peito de peru,creme de leite,nata,ovo,margarina,mussarela,ricota,coalhada,salame,leite condensado", "merc": "arroz,feijao,macarrao,massa,farinha,acucar,sal,oleo,azeite,cafe,molho,extrato,biscoito,bolacha,cereal,aveia,granola,ervilha,sardinha,atum,tempero,vinagre,chocolate,achocolatado,fuba,amido,maisena,fermento,gelatina,pipoca,lentilha,grao de bico,maionese,ketchup,mostarda,farofa,tapioca,mel,geleia,leite em po,polvilho,leite condensado", "bebi": "agua,suco,refrigerante,refri,cerveja,vinho,coca,guarana,energetico,cha,agua de coco,isotonico", "cong": "sorvete,congelado,congelada,pizza,lasanha,nuggets,polpa,batata frita,gelo,empanado", "limp": "detergente,sabao,amaciante,desinfetante,agua sanitaria,candida,esponja,vassoura,rodo,saco de lixo,multiuso,alcool,limpa vidro,lustra moveis,papel toalha,alvejante,pano de chao,tira manchas,lava loucas,sabao em po", "hig": "sabonete,shampoo,xampu,condicionador,pasta de dente,creme dental,escova de dente,fio dental,desodorante,papel higienico,absorvente,cotonete,hidratante,protetor solar,barbeador,lamina,enxaguante,lenco umedecido,algodao", "pet": "racao,areia,petisco,sache,areia de gato,antipulgas", "bebe": "fralda,mamadeira,papinha,chupeta", "casa": "pilha,lampada,vela,fosforo,guardanapo,papel aluminio,filme plastico,isqueiro,copo descartavel,prato descartavel"};
const KWL=[];Object.entries(KW).forEach(([c,s])=>s.split(",").forEach(w=>KWL.push([c,w])));
function guessCat(n){const t=' '+normTxt(n).replace(/[^a-z0-9 ]+/g,' ')+' ';let best=null,len=0;KWL.forEach(([c,w])=>{if(w.length>len&&(t.includes(' '+w+' ')||t.includes(' '+w+'s ')))best=c,len=w.length});return best||'out'}
const TYPES=[['mercado','Mercado','cart'],['mes','Do mês','calendar'],['moveis','Móveis','sofa'],['casa','Casa','home'],['farmacia','Farmácia','pill'],['presente','Presentes','gift'],['viagem','Viagem','plane'],['outro','Outra','list']];
const TI=Object.fromEntries(TYPES.map(t=>[t[0],t[2]]));const MES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
const UN=['un','kg','g','l','ml','pct','cx','dz','lata','garrafa'];
const fl={list:null,cartOpen:true,edit:null};
const lists=()=>(S.shopLists=S.shopLists||[]).filter(l=>!isDeleted(l)),allRows=()=>(S.shop=S.shop||[]),rows=id=>allRows().filter(r=>!isDeleted(r)&&same(r.list,id));
const byId=id=>allRows().find(r=>same(r.id,id)),listById=id=>(S.shopLists||[]).find(l=>same(l.id,id));
function cur(){let l=lists();if(!l.length){const n=touch({id:uid(),name:'Mercado',createdAt:NOW()});S.shopLists.push(n);save();l=[n]}const k=UI.shopId||fl.list||localStorage.getItem('ld-shop-list');const x=l.find(y=>same(y.id,k))||l[0];fl.list=x.id;UI.shopId=x.id;return x}
const money=v=>(Math.round(v*100)/100).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const num=s=>{s=String(s||'').trim().replace(/r\$\s*/i,'');if(!s)return null;if(/,/.test(s))s=s.replace(/\./g,'').replace(',','.');const v=parseFloat(s);return isFinite(v)?v:null};
const qtyTxt=r=>{const q=r.qty||1,u=r.unit&&r.unit!=='un'?r.unit:'';return (q%1?String(q).replace('.',','):q)+(u?' '+u:'')};
const tot=r=>r.price!=null?(r.unit==='g'||r.unit==='ml'?(r.qty||0)/1000:(r.qty||1))*r.price:0;/* preço de g e ml é por kg e por litro */
/* o que já foi comprado antes: nome → última categoria, preço, unidade e imagem */
function memo(){const m={};allRows().slice().sort((a,b)=>String(a.updatedAt||'').localeCompare(String(b.updatedAt||''))).forEach(r=>{if(r.name)m[normTxt(r.name)]={name:r.name,cat:r.cat,price:r.price,unit:r.unit,img:r.img}});return m}
/* "2 kg arroz 25,90", "leite x3", "pão" */
function parse(t){t=t.trim().replace(/\s+/g,' ');let qty=1,unit='un',price=null,m;
 if((m=t.match(/\s+(?:r\$\s*)?(\d+[.,]\d{1,2})$/i))||(m=t.match(/\s+r\$\s*(\d+)$/i))){price=num(m[1]);t=t.slice(0,m.index)}
 if((m=t.match(/^(\d+(?:[.,]\d+)?)\s*(kg|g|l|ml|un|und|unid|pct|cx|dz|latas?|garrafas?)?\s+(.+)$/i))){qty=num(m[1])||1;unit=(m[2]||'un').toLowerCase().replace(/^und?$|^unid$/,'un').replace(/s$/,'');t=m[3]}
 else if((m=t.match(/^(.+?)\s*x\s*(\d+)$/i))){t=m[1];qty=+m[2]}
 return{name:t.charAt(0).toUpperCase()+t.slice(1),qty,unit,price}}
function add(txt,ex){const p=parse(txt);if(ex){if(ex.qty)p.qty=ex.qty;if(ex.unit&&ex.unit!=='un')p.unit=ex.unit;if(ex.price!=null)p.price=ex.price}if(!p.name)return;const L=cur(),k=normTxt(p.name),old=memo()[k],same0=rows(L.id).find(r=>normTxt(r.name)===k&&!r.done);
 if(same0){same0.qty=(same0.qty||1)+(p.qty||1);if(p.price!=null)same0.price=p.price;touch(same0);save();paint();toast(p.name+': agora '+qtyTxt(same0));return}
 const r=touch({id:uid(),list:L.id,name:p.name,qty:p.qty,unit:p.unit!=='un'?p.unit:(old&&old.unit)||'un',price:p.price!=null?p.price:old&&old.price!=null?old.price:null,cat:old&&old.cat||guessCat(p.name),img:old&&old.img||'',done:false,createdAt:NOW()});
 S.shop.push(r);save();paint();if(!r.img)Img.want(r.id)}
/* ---------- miniaturas: endereço guardado no aparelho por nome, para não buscar de novo ---------- */
const Img=(()=>{const K='ld-shop-img5';let M={};try{M=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
 const keep=()=>{try{localStorage.setItem(K,JSON.stringify(M))}catch(e){}};let lastOff=0,want=new Set(),t=null,busy=false;
 const title=n=>{n=n.trim().replace(/\s+/g,' ');return n.charAt(0).toUpperCase()+n.slice(1).toLowerCase()};
 /* até 50 nomes numa única pergunta à Wikipédia, já com a miniatura no tamanho certo (250 px, largura padrão deles) */
 async function wikiMany(names){const out={};for(let i=0;i<names.length;i+=50){const l=names.slice(i,i+50),T=l.map(title);
  const r=await fetch('https://pt.wikipedia.org/w/api.php?action=query&format=json&origin=*&redirects=1&prop=pageimages|pageprops&ppprop=disambiguation&piprop=thumbnail&pithumbsize=250&titles='+encodeURIComponent(T.join('|')));if(!r.ok)continue;const j=await r.json(),q=j.query||{};
  const map={};T.forEach(x=>map[x]=x);(q.normalized||[]).forEach(x=>{Object.keys(map).forEach(k=>{if(map[k]===x.from)map[k]=x.to})});(q.redirects||[]).forEach(x=>{Object.keys(map).forEach(k=>{if(map[k]===x.from)map[k]=x.to})});
  const pg={};Object.values(q.pages||{}).forEach(p=>{if(p.thumbnail&&!(p.pageprops&&'disambiguation' in p.pageprops))pg[p.title]=p.thumbnail.source});
  l.forEach((n,k)=>{const u=pg[map[T[k]]];if(u)out[normTxt(n)]=u})}return out}
 async function off(n){const w=lastOff+6500-Date.now();if(w>0)await new Promise(k=>setTimeout(k,w));lastOff=Date.now();/* o Open Food Facts pede no máximo 10 buscas por minuto */
  const r=await fetch('https://br.openfoodfacts.org/cgi/search.pl?search_terms='+encodeURIComponent(n)+'&search_simple=1&action=process&json=1&page_size=5&fields=image_front_small_url,image_front_thumb_url');if(!r.ok)return '';const j=await r.json();const p=(j.products||[]).find(x=>x.image_front_small_url||x.image_front_thumb_url);return p?p.image_front_small_url||p.image_front_thumb_url:''}
 function put(n,u,g){M[normTxt(n)]=u;keep();if(!u)return;allRows().filter(y=>!y.img&&!y.noImg&&normTxt(y.name)===normTxt(n)).forEach(y=>{y.img=u;if(g&&g.code&&!y.ean)y.guess={code:g.code,brand:g.brand,qty:g.qty};touch(y);if(g&&g.code&&!y.ean)setTimeout(()=>estFor(y.id),1500);const el=document.querySelector('.shr[data-id="'+CSS.escape(String(y.id))+'"] .shi');if(el)el.outerHTML=thumb(y,true)});save()}
 /* busca rápida do Open Food Facts (search-a-licious), filtrando o Brasil; o endereço da foto vem de uma leitura só, por código */
 async function offFast(n){const q=n.trim();let h=[];for(const x of[q+' countries_tags:"en:brazil"',q]){const r=await fetch('https://search.openfoodfacts.org/search?q='+encodeURIComponent(x)+'&langs=pt&page_size=6&fields=code,product_name,brands,quantity');if(!r.ok)throw 0;const j=await r.json();h=(j.hits||[]).filter(p=>p.code);if(h.length)break}
  if(!h.length)return null;const r=await fetch('https://world.openfoodfacts.org/api/v2/search?code='+h.map(p=>p.code).join(',')+'&fields=code,image_front_small_url,image_front_url,product_name,brands,quantity');if(!r.ok)throw 0;const j=await r.json(),im={};(j.products||[]).forEach(p=>{if(p.image_front_small_url||p.image_front_url)im[p.code]=p});
  const p=h.find(x=>im[x.code]);if(!p)return '';const o=im[p.code];return{u:(o.image_front_small_url||o.image_front_url).replace(/\.(100|200)\.jpg$/,'.400.jpg'),code:p.code,brand:(o.brands||p.brands||'').split(',')[0].trim(),qty:o.quantity||p.quantity||''}}
 async function pack(n){try{const x=await offFast(n);if(x!==null)return x||null}catch(e){}try{const u=await off(n);return u?{u:u.replace(/\.(100|200)\.jpg$/,'.400.jpg')}:null}catch(e){return null}}
 async function go(){if(busy)return;busy=true;try{const rs=[...want].map(id=>byId(id)).filter(r=>r&&!r.img&&!r.noImg);want.clear();const names=[...new Set(rs.map(r=>r.name))],catOf={};rs.forEach(r=>catOf[r.name]=r.cat);
  const cached=names.filter(n=>M[normTxt(n)]!=null);cached.forEach(n=>put(n,M[normTxt(n)]));const todo=names.filter(n=>M[normTxt(n)]==null);if(!todo.length)return;
  const miss=[];let i=0;await Promise.all([0,1,2].map(async()=>{while(i<todo.length){const n=todo[i++];const x=await pack(n);if(x&&x.u){put(n,x.u,x)}else miss.push(n)}}));
  /* sem embalagem (fruta, verdura, pão): só aí a foto da Wikipédia */
  miss.forEach(n=>put(n,''))}
  finally{busy=false;if(want.size)go()}}
 return{want:id=>{want.add(id);clearTimeout(t);t=setTimeout(go,60)},forget:n=>{delete M[normTxt(n)];keep()}}})();
/* a Wikimedia só entrega miniaturas em larguras padrão (120 sim, 96 não): conserta o que ficou salvo */
const wikiImg=u=>/upload\.wikimedia\.org/.test(String(u||''));
const fixImg=u=>String(u||'').replace(/\/(96|120)px-/,'/250px-').replace(/\.(100|200)\.jpg$/,'.400.jpg');
const thumb=(r,now)=>r.img&&!wikiImg(r.img)?'<span class="shi"><img src="'+esc(fixImg(r.img))+'" alt="" '+(now?'':'loading="lazy" ')+'decoding="async" referrerpolicy="no-referrer" onerror="this.parentNode.classList.add(\'no\');this.remove()"></span>':'<span class="shi no">'+icon(CI[r.cat]||'cart')+'</span>';
function rowHtml(r){const t=tot(r);return '<div class="shr'+(r.done?' done':'')+'" data-id="'+esc(r.id)+'"><button class="shc" data-a="shp-tick" data-id="'+esc(r.id)+'" aria-label="'+(r.done?'Tirar do carrinho':'Colocar no carrinho')+'">'+(r.done?icon('check'):'')+'</button>'+thumb(r)+
 '<button class="shn" data-a="shp-edit" data-id="'+esc(r.id)+'"><b>'+esc(r.name)+'</b><small>'+qtyTxt(r)+(r.price!=null?' · '+money(r.price)+(r.unit==='kg'||r.unit==='g'?'/kg':r.unit==='l'||r.unit==='ml'?'/L':''):'')+'</small>'+(r.est&&r.est.v?'<i class="shest">≈ '+money(r.est.v)+' estimado</i>':'')+'</button>'+(r.link?'<a class="ib shlk" href="'+esc(r.link)+'" target="_blank" rel="noopener" aria-label="Abrir o link do produto">'+icon('link')+'</a>':'')+'<span class="shp-v">'+(r.price!=null?money(t):'<span class="mut">sem preço</span>')+'</span></div>'}
VIEWS.compras=()=>{const L=cur(),all=rows(L.id),todo=all.filter(r=>!r.done),cart=all.filter(r=>r.done),sum=l=>l.reduce((a,r)=>a+tot(r),0),noP=todo.filter(r=>r.price==null).length;
 const grp=CATS.map(c=>[c,todo.filter(r=>(CN[r.cat]?r.cat:'out')===c[0]).sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')))]).filter(g=>g[1].length);
 const dl=Object.values(memo()).filter(x=>!todo.some(r=>normTxt(r.name)===normTxt(x.name))).slice(-300).map(x=>'<option value="'+esc(x.name)+'">').join('');
 return '<div class="pad shp"><div class="ph plh"><h1>Compras</h1><button class="ib" data-a="shp-menu" aria-label="Opções da lista">'+icon('dots')+'</button></div>'+
 '<div class="shls" data-keep="shls">'+lists().map(l=>{const n=rows(l.id).filter(r=>!r.done).length;return '<button class="shl'+(same(l.id,L.id)?' on':'')+'" data-a="shp-list" data-id="'+esc(l.id)+'">'+icon(TI[l.type]||'cart')+esc(l.name)+(n?'<span>'+n+'</span>':'')+'</button>'}).join('')+'<button class="shl add" data-a="shp-newlist">'+icon('plus')+'Nova lista</button></div>'+
 (()=>{const a=agOf(L);return a?'<button class="shag" data-a="'+(a.k==='e'?'shp-ev':'shp-tk')+'" data-id="'+esc(a.x.id)+'">'+icon(a.k==='e'?'cal':'task')+'<span>'+esc(a.when)+'</span><small>'+(a.k==='e'?'Na agenda':'No Planner')+(a.x.googleId?' e no Google':'')+'</small></button>':''})()+'<div class="shadd"><label class="quick">'+icon('plus')+'<input id="shq" autocomplete="off" enterkeyhint="next" list="shdl" placeholder="O que vai comprar?"><datalist id="shdl">'+dl+'</datalist></label>'+
 '<div class="shadx"><label><small>Qtd.</small><input id="shqq" inputmode="decimal" placeholder="1"></label><label><small>Unidade</small><select id="shqu">'+UN.map(x=>'<option>'+x+'</option>').join('')+'</select></label><label class="shpq"><small>Preço</small><input id="shqp" inputmode="decimal" placeholder="R$ 0,00" enterkeyhint="done"></label><button class="btn pri" data-a="shp-add">Adicionar</button></div></div>'+
 (all.length?'':'<p class="mut shempty">Escreva o que precisa comprar e, se quiser, a quantidade, a unidade e o preço. A categoria e a foto vêm sozinhas.</p>')+
 grp.map(([c,l])=>'<section class="shg"><h3>'+icon(c[2])+c[1]+'<span>'+(l.some(r=>r.price!=null)?money(sum(l)):'')+'</span></h3>'+l.map(rowHtml).join('')+'</section>').join('')+
 (cart.length?'<section class="shg cart"><h3><button class="shfold'+(fl.cartOpen?' open':'')+'" data-a="shp-fold">'+icon('chevR')+'</button>'+icon('cart')+'No carrinho · '+cart.length+'<span>'+money(sum(cart))+'</span></h3>'+(fl.cartOpen?cart.map(rowHtml).join(''):'')+'</section>':'')+
 (all.length?'<div class="shsum"><div><small>Falta</small><b>'+money(sum(todo))+'</b>'+(noP?'<em>'+noP+' sem preço</em>':'')+'</div><div><small>No carrinho</small><b>'+money(sum(cart))+'</b></div><div><small>Total</small><b>'+money(sum(all))+'</b></div></div>':'')+'</div>'};
function addNow(){const i=$('#shq');if(!i||!i.value.trim()){if(i)i.focus();return}const q=num($('#shqq').value),u=$('#shqu').value,pr=num($('#shqp').value);fl.focus=1;add(i.value,{qty:q,unit:u,price:pr})}
AFTER.compras=m=>{const i=m.querySelector('#shq');if(!i)return;i.onkeydown=e=>{if(e.key==='Enter'&&i.value.trim()){e.preventDefault();addNow()}};
 const p=m.querySelector('#shqp'),qq=m.querySelector('#shqq');p.onkeydown=qq.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();addNow()}};
 /* ao escolher algo que já comprou, preenche o último preço e a unidade */
 i.onchange=()=>{const o=memo()[normTxt(i.value)];if(o){if(o.price!=null&&!p.value)p.value=String(o.price.toFixed(2)).replace('.',',');if(o.unit)m.querySelector('#shqu').value=o.unit}};
 rows(cur().id).forEach(r=>{if(r.img&&wikiImg(r.img)&&!r.ownImg){r.img='';touch(r)}if(!r.img&&!r.noImg)Img.want(r.id)});if(fl.focus){fl.focus=0;setTimeout(()=>i.focus(),60)}};
function paint(){const m=$('#main'),f=document.activeElement&&document.activeElement.id==='shq';if(f)fl.focus=1;render()}
function waText(){const L=cur(),l=rows(L.id).filter(r=>!r.done);const g=CATS.map(c=>[c,l.filter(r=>(CN[r.cat]?r.cat:'out')===c[0])]).filter(x=>x[1].length);
 return '*'+L.name+'*\n'+g.map(([c,x])=>'\n_'+c[1]+'_\n'+x.map(r=>'- '+r.name+((r.qty||1)!==1||r.unit!=='un'?' ('+qtyTxt(r)+')':'')+(r.price!=null?' · '+money(tot(r)):'')+(r.link?'\n  '+r.link:'')).join('\n')).join('\n')+(l.some(r=>r.price!=null)?'\n\n*Total: '+money(l.reduce((a,r)=>a+tot(r),0))+'*':'')}

/* ---------- características e estimativa de preço (fontes abertas, sem chave) ---------- */
const Web=(()=>{let last=0;const wait=async()=>{const w=last+6500-Date.now();if(w>0)await new Promise(k=>setTimeout(k,w));last=Date.now()};
 async function products(n){await wait();const r=await fetch('https://br.openfoodfacts.org/cgi/search.pl?search_terms='+encodeURIComponent(n)+'&search_simple=1&action=process&json=1&page_size=8&fields=code,product_name,product_name_pt,brands,quantity,image_front_small_url,image_front_thumb_url,generic_name_pt,generic_name,categories');if(!r.ok)throw 0;const j=await r.json();
  return (j.products||[]).filter(p=>p.product_name_pt||p.product_name).map(p=>({code:p.code,name:p.product_name_pt||p.product_name,brand:(p.brands||'').split(',')[0].trim(),qty:p.quantity||'',img:p.image_front_small_url||p.image_front_thumb_url||'',desc:(p.generic_name_pt||p.generic_name||'').trim()}))}
 async function about(n){try{const r=await fetch('https://pt.wikipedia.org/api/rest_v1/page/summary/'+encodeURIComponent(n.trim().replace(/\s+/g,'_')));if(!r.ok)return null;const j=await r.json();if(j.type==='disambiguation'||!j.extract)return null;const d=j.extract.split(/(?<=\.)\s/)[0];return{desc:d.length>180?d.slice(0,177)+'…':d,img:j.thumbnail&&j.thumbnail.source?j.thumbnail.source.replace(/\/(\d+)px-/,'/250px-'):''}}catch(e){return null}}
 /* preços que as pessoas registram no Open Prices (do Open Food Facts): mediana do último ano, em reais */
 async function price(code){const r=await fetch('https://prices.openfoodfacts.org/api/v1/prices?product_code='+encodeURIComponent(code)+'&currency=BRL&order_by=-date&size=30');if(!r.ok)throw 0;const j=await r.json(),y=Date.now()-365*864e5;
  const l=(j.items||[]).filter(x=>x.price>0&&(!x.date||Date.parse(x.date)>y)).map(x=>+x.price).sort((a,b)=>a-b);if(!l.length)return null;const v=l.length%2?l[(l.length-1)/2]:(l[l.length/2-1]+l[l.length/2])/2;
  return{v:Math.round(v*100)/100,n:l.length,src:l.length+(l.length>1?' preços registrados':' preço registrado')+' por pessoas no Open Prices',at:NOW()}}
 return{products,about,price}})();
function estFor(id){const r=byId(id);const code=r&&(r.ean||r.guess&&r.guess.code);if(!code)return;if(r.est&&r.est.at&&Date.now()-Date.parse(r.est.at)<14*864e5)return;Web.price(code).then(e=>{const x=byId(id);if(!x)return;x.est=e?Object.assign(e,{like:!x.ean}):{v:0,at:NOW()};touch(x);save();if(e)render()},()=>{})}

/* ---------- tipos de lista e agenda: o evento ou a tarefa guarda só o id da lista; no Google vai o título e o endereço de volta ---------- */
const appLink=L=>'https://app.lidesigner.com.br/#v=compras&id='+encodeURIComponent(L.id);
/* o id da lista também vai no endereço da descrição: se o Google devolver o evento sem o campo, ele se acha por ali */
const linked=(x,id)=>!isDeleted(x)&&(same(x.shopList,id)||String(x.description||x.notes||'').includes('#v=compras&id='+encodeURIComponent(id)));
const listOfRow=x=>{if(!x)return null;if(x.shopList)return listById(x.shopList);const m=String(x.description||x.notes||'').match(/#v=compras&id=([^\s&]+)/);return m?listById(decodeURIComponent(m[1])):null};
function agOf(L){const e=(S.events||[]).find(x=>linked(x,L.id)),t=!e&&(S.tasks||[]).find(x=>linked(x,L.id));
 if(e){const d=parseDate(e.startAt);return{k:'e',x:e,when:d?d.toLocaleDateString('pt-BR',{weekday:'short',day:'numeric',month:'short'})+(e.allDay?'':' às '+String(e.startAt).slice(11,16)):''}}
 if(t){const d=t.due?parseDate(String(t.due).slice(0,10)+'T12:00'):null;return{k:'t',x:t,when:d?d.toLocaleDateString('pt-BR',{weekday:'short',day:'numeric',month:'short'})+(t.time?' às '+t.time:''):'Sem data'}}return null}
function linkHtml(L){const l=rows(L.id),todo=l.filter(r=>!r.done),s=l.reduce((a,r)=>a+tot(r),0);return '<button class="lr" data-a="shp-open" data-id="'+esc(L.id)+'"><span class="pi">'+icon(TI[L.type]||'cart')+'</span><span class="t">'+esc(L.name)+'<small>Lista de compras · '+todo.length+(todo.length===1?' item':' itens')+(s?' · '+money(s):'')+'</small></span></button>'}
function listForm(L){const t=L?L.type||'mercado':'mercado',n=new Date();
 dialog({title:L?'Editar lista':'Nova lista',body:fd('Tipo','<div class="shtp">'+TYPES.map(x=>'<button type="button" class="shl'+(x[0]===t?' on':'')+'" data-tp="'+x[0]+'">'+icon(x[2])+x[1]+'</button>').join('')+'</div>')+fd('Nome','<input id="sln" value="'+esc(L?L.name:'')+'" placeholder="Mercado da semana">'),
  onOpen:v=>{const inp=v.querySelector('#sln');v.querySelectorAll('[data-tp]').forEach(b=>b.onclick=()=>{v.querySelectorAll('[data-tp]').forEach(x=>x.classList.toggle('on',x===b));const k=b.dataset.tp;
   if(!inp.value.trim()||inp.dataset.auto){const m=n.getDate()>20?(n.getMonth()+1)%12:n.getMonth(),y=n.getFullYear()+(n.getDate()>20&&n.getMonth()===11?1:0);inp.value=k==='mes'?'Compras de '+MES[m]+' '+y:k==='moveis'?'Móveis':k==='farmacia'?'Farmácia':k==='presente'?'Presentes':k==='viagem'?'Viagem':k==='casa'?'Casa':k==='mercado'?'Mercado':'';inp.dataset.auto=inp.value?'1':''}});inp.oninput=()=>{inp.dataset.auto=''}},
  foot:[{t:'Cancelar'},{t:L?'Salvar':'Criar',cls:'pri',run:v=>{const name=v.querySelector('#sln').value.trim(),tp=(v.querySelector('[data-tp].on')||{}).dataset.tp||'outro';if(!name){toast('Falta o nome.');return false}
   if(L){L.name=name;L.type=tp;touch(L)}else{const x=touch({id:uid(),name,type:tp,createdAt:NOW()});S.shopLists.push(x);fl.list=x.id;UI.shopId=x.id;try{localStorage.setItem('ld-shop-list',x.id)}catch(e){}}save();render()}}]})}
function schedule(L,k){const a=agOf(L);if(a){if(a.k==='e')eventForm(a.x);else taskForm(a.x);return}
 const title='Compras: '+L.name,note='Lista de compras no LiDesigner: '+appLink(L);
 const onNew=x=>{x.shopList=L.id;if(k==='e'){if(!x.description)x.description=note}else if(!x.notes)x.notes=note;touch(x);save();setTimeout(render,50)};
 if(k==='e')eventForm(null,{title,noKind:true,onNew});else taskForm(null,{title,noKind:true,onNew})}
const okLink=u=>{u=String(u||'').trim();if(!u)return '';if(!/^https?:\/\//i.test(u))u='https://'+u;try{const x=new URL(u);return /^https?:$/.test(x.protocol)&&x.hostname.includes('.')?x.href:''}catch(e){return ''}};
function edit(id){const r=byId(id);if(!r)return;estFor(id);const o=CATS.map(c=>'<option value="'+c[0]+'"'+(r.cat===c[0]?' selected':'')+'>'+c[1]+'</option>').join(''),u=UN.map(x=>'<option'+((r.unit||'un')===x?' selected':'')+'>'+x+'</option>').join('');
 dialog({title:'Item',body:'<div class="shedt">'+thumb(r)+'<div class="sheb">'+fd('Nome','<input id="sen" value="'+esc(r.name)+'">')+'</div></div><div class="row2">'+fd('Quantidade','<input id="seq" inputmode="decimal" value="'+String(r.qty||1).replace('.',',')+'">')+fd('Unidade','<select id="seu">'+u+'</select>')+'</div>'+
  fd(r.unit==='kg'||r.unit==='g'?'Preço por kg':r.unit==='l'||r.unit==='ml'?'Preço por litro':'Preço de cada','<input id="sep" inputmode="decimal" placeholder="0,00" value="'+(r.price!=null?String(r.price.toFixed(2)).replace('.',','):'')+'">')+fd('Categoria','<select id="sec">'+o+'</select>')+fd('Observação','<input id="seo" value="'+esc(r.note||'')+'" placeholder="Marca, tamanho…">')+fd('Link do produto','<input id="sel" type="url" inputmode="url" value="'+esc(r.link||'')+'" placeholder="https://loja.com.br/produto">')+
  '<div class="shweb"><div class="shwh">'+icon('globe')+'<b>Da internet</b></div>'+(r.info?'<p class="shinfo">'+esc([r.info.brand,r.info.qty].filter(Boolean).join(' · '))+(r.info.desc?'<br><span class="mut">'+esc(r.info.desc)+'</span>':'')+'</p>':'')+
  '<p class="shestl">'+(r.est&&r.est.v?'Estimativa: <b>≈ '+money(r.est.v)+'</b> <span class="mut">('+esc(r.est.src)+(r.est.like?', de um produto parecido':'')+'). Fica fora do total.</span>':'<span class="mut">'+'Ainda sem estimativa de preço para este produto.'+'</span>')+'</p>'+
  '<div class="row shimg"></div></div>'+
  '<div class="row shimg"><button class="btn ghost sm" data-a="shp-img-up" data-id="'+esc(r.id)+'">'+icon('camera')+'Minha foto</button><button class="btn ghost sm" data-a="shp-img-again" data-id="'+esc(r.id)+'">'+icon('refresh')+'Buscar outra</button>'+(r.img?'<button class="btn ghost sm" data-a="shp-img-off" data-id="'+esc(r.id)+'">'+icon('x')+'Sem imagem</button>':'')+'</div>',
  foot:[{t:'Excluir',cls:'dan',left:true,run:()=>{del(id)}},{t:'Cancelar'},{t:'Salvar',cls:'pri',run:ov=>{const v=k=>ov.querySelector(k).value.trim(),n=v('#sen');if(!n){toast('Falta o nome.');return false}const x=byId(id);const nn=n!==x.name;
   Object.assign(x,{name:n,qty:num(v('#seq'))||1,unit:v('#seu'),price:num(v('#sep')),cat:v('#sec'),note:v('#seo'),link:okLink(v('#sel'))});if(nn){x.ean=undefined;x.info=null;x.est=null;if(!x.ownImg){x.img='';x.noImg=false}}touch(x);save();render();if(!x.img&&!x.noImg)Img.want(x.id)}}]})}
function del(id){const r=byId(id);if(!r)return;r.deletedAt=NOW();touch(r);save();render();toast(r.name+' saiu da lista',()=>{const x=byId(id);delete x.deletedAt;touch(x);save();render()})}
async function shrink(f){const u=URL.createObjectURL(f);try{const i=new Image();i.src=u;await i.decode();const s=Math.min(i.naturalWidth,i.naturalHeight),c=document.createElement('canvas');c.width=c.height=96;c.getContext('2d').drawImage(i,(i.naturalWidth-s)/2,(i.naturalHeight-s)/2,s,s,0,0,96,96);return c.toDataURL('image/jpeg',.72)}finally{URL.revokeObjectURL(u)}}
Object.assign(A,{
 'shp-add':()=>addNow(),
 'shp-web':async(el,e,d)=>{const r=byId(d.id),box=$('#shres');if(!r||!box)return;const n=($('#sen')&&$('#sen').value.trim())||r.name;box.innerHTML='<p class="mut">Procurando "'+esc(n)+'"…</p>';
  let l=[],a=null;try{[l,a]=await Promise.all([Web.products(n).catch(()=>[]),Web.about(n)])}catch(x){}
  fl.res=l;fl.about=a;if(!$('#shres'))return;
  $('#shres').innerHTML=(a?'<button class="shpr" data-a="shp-use" data-id="'+esc(r.id)+'" data-k="-1">'+(a.img?'<span class="shi"><img src="'+esc(a.img)+'" alt="" loading="lazy"></span>':'<span class="shi no">'+icon('book')+'</span>')+'<span><b>'+esc(n)+' (geral)</b><small>'+esc(a.desc)+'</small></span></button>':'')+
   l.slice(0,8).map((p,i)=>'<button class="shpr" data-a="shp-use" data-id="'+esc(r.id)+'" data-k="'+i+'">'+(p.img?'<span class="shi"><img src="'+esc(p.img)+'" alt="" loading="lazy" referrerpolicy="no-referrer"></span>':'<span class="shi no">'+icon('box')+'</span>')+'<span><b>'+esc(p.name)+'</b><small>'+esc([p.brand,p.qty].filter(Boolean).join(' · '))+'</small></span></button>').join('')||'<p class="mut">Não achei esse produto nos catálogos abertos. Tente com a marca, como "leite Piracanjuba".</p>'},
 'shp-use':(el,e,d)=>{const r=byId(d.id);if(!r)return;const k=+d.k;
  if(k<0){const a=fl.about;if(!a)return;r.info={desc:a.desc};if(a.img&&!r.ownImg){r.img=a.img;r.noImg=false}delete r.ean;r.est=null}
  else{const p=fl.res[k];if(!p)return;r.info={brand:p.brand,qty:p.qty,desc:p.desc};r.ean=p.code;r.est=null;if(p.img&&!r.ownImg){r.img=p.img;r.noImg=false}if(!r.note)r.note=[p.brand,p.qty].filter(Boolean).join(' ')}
  touch(r);save();closeDialog();render();setTimeout(()=>edit(r.id),200);if(r.ean)Web.price(r.ean).then(x=>{const y=byId(r.id);if(!y)return;y.est=x||{v:0,at:NOW()};touch(y);save();render();if(document.querySelector('.shestl')){closeDialog();setTimeout(()=>edit(r.id),150)};toast(x?'Estimativa: ≈ '+money(x.v):'Esse produto ainda não tem preço registrado no Open Prices')},()=>toast('Não consegui buscar o preço agora'))},
 'shp-price':(el,e,d)=>{const r=byId(d.id);if(!r)return;const n=[r.name,r.info&&r.info.brand,r.info&&r.info.qty].filter(Boolean).join(' ');window.open('https://www.google.com/search?tbm=shop&hl=pt-BR&gl=br&q='+encodeURIComponent(n),'_blank','noopener')},
 'shp-tick':(el,e,d)=>{const r=byId(d.id);if(!r)return;r.done=!r.done;r.doneAt=r.done?NOW():null;touch(r);save();if(navigator.vibrate)navigator.vibrate(8);render()},
 'shp-edit':(el,e,d)=>edit(d.id),
 'shp-fold':()=>{fl.cartOpen=!fl.cartOpen;render()},
 'shp-list':(el,e,d)=>{fl.list=d.id;UI.shopId=d.id;try{localStorage.setItem('ld-shop-list',d.id)}catch(x){}render()},
 'shp-newlist':()=>listForm(null),
 'shp-open':(el,e,d)=>{closeDialog();fl.list=d.id;UI.shopId=d.id;go('compras',d.id)},
 'shp-ev':(el,e,d)=>{const x=eventById(d.id);if(x)eventForm(x)},'shp-tk':(el,e,d)=>{const x=taskById(d.id);if(x)taskForm(x)},
 'shp-img-again':(el,e,d)=>{const r=byId(d.id);if(!r)return;Img.forget(r.name);r.img='';r.noImg=false;r.ownImg=false;touch(r);save();closeDialog();render();Img.want(r.id);toast('Procurando outra imagem…')},
 'shp-img-off':(el,e,d)=>{const r=byId(d.id);if(!r)return;r.img='';r.noImg=true;r.ownImg=false;touch(r);save();closeDialog();render()},
 'shp-img-up':(el,e,d)=>{const f=document.createElement('input');f.type='file';f.accept='image/*';f.onchange=()=>{const x=f.files[0];if(!x)return;shrink(x).then(u=>{const r=byId(d.id);r.img=u;r.ownImg=true;r.noImg=false;touch(r);save();closeDialog();render()},()=>toast('Não consegui abrir essa imagem.'))};f.click()},
 'shp-menu':el=>{const L=cur(),l=rows(L.id),done=l.filter(r=>r.done);openMenu(el,[
  {t:'Copiar para o WhatsApp',icon:'copy',run:()=>{const w=waText();(navigator.clipboard?navigator.clipboard.writeText(w):Promise.reject()).then(()=>toast('Lista copiada, é só colar no WhatsApp'),()=>toast('Não deu para copiar'))}},
  done.length&&{t:'Tirar do carrinho o que já comprei ('+done.length+')',icon:'check',run:()=>{const ids=done.map(r=>r.id);ids.forEach(i=>{const r=byId(i);r.deletedAt=NOW();touch(r)});save();render();toast('Comprados saíram da lista',()=>{ids.forEach(i=>{const r=byId(i);delete r.deletedAt;touch(r)});save();render()})}},
  done.length&&{t:'Voltar tudo para a lista',icon:'undo',run:()=>{done.forEach(r=>{r.done=false;touch(r)});save();render()}},
  '-',(()=>{const a=agOf(L);return a?{t:a.k==='e'?'Abrir o evento da lista':'Abrir a tarefa da lista',icon:a.k==='e'?'cal':'task',run:()=>schedule(L)}:null})(),
  !agOf(L)&&{t:'Pôr na agenda como evento',icon:'cal',run:()=>schedule(L,'e')},!agOf(L)&&{t:'Criar tarefa no Planner',icon:'task',run:()=>schedule(L,'t')},
  '-',{t:'Editar nome e tipo',icon:'edit',run:()=>listForm(L)},
  lists().length>1&&{t:'Apagar esta lista',icon:'trash',dan:true,run:()=>{L.deletedAt=NOW();touch(L);const ids=l.map(r=>r.id);ids.forEach(i=>{const r=byId(i);r.deletedAt=NOW();touch(r)});fl.list=null;save();render();toast('Lista apagada',()=>{delete L.deletedAt;touch(L);ids.forEach(i=>{const r=byId(i);delete r.deletedAt;touch(r)});fl.list=L.id;save();render()})}}])}});
/* tocar no evento ou na tarefa de uma lista abre a lista; a data se muda pelo botão em cima da lista */
{const oe=A.event,ot=A.task,open=L=>{fl.list=L.id;UI.shopId=L.id;go('compras',L.id)};
 if(oe)A.event=(el,e,d)=>{const L=listOfRow(eventById(d.id));if(L&&!isDeleted(L))return open(L);oe(el,e,d)};
 if(ot)A.task=(el,e,d)=>{const L=listOfRow(taskById(d.id));if(L&&!isDeleted(L))return open(L);ot(el,e,d)}}
return{add,guessCat,parse,waText,listById,linkHtml,agOf,listOfRow}})();
