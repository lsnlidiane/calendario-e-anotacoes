/* LiDesigner — Anexos: arquivos em tarefas e eventos (pedidos de exame, receitas, comprovantes).
   O arquivo fica no Supabase Storage, no balde privado "anexos", dentro da pasta da dona (dono/arquivo).
   Só a própria conta lê (regras em supabase/anexos.sql). Para abrir, o app pede um link que vale 10 minutos.
   A lista de arquivos de cada tarefa ou evento fica em S.settings.anexos, por "t:id" ou "e:id". */
const Anexos=(()=>{
const B='anexos',MAX=20*1024*1024;
const all=()=>S.settings.anexos||{},list=k=>all()[k]||[];
const setL=(k,l)=>{const a=Object.assign({},all());l.length?a[k]=l:delete a[k];S.settings.anexos=a;S.settings.updatedAt=NOW();save()};
const cli=()=>{const c=window.CloudAPI;return c&&c.client?c.client():null};
const safe=n=>normTxt(String(n||'')).replace(/[^a-z0-9._-]+/g,'-').replace(/-+/g,'-').replace(/^-|-$/g,'').slice(-80)||'arquivo';
const size=b=>b<1048576?Math.max(1,Math.round(b/1024))+' KB':(b/1048576).toFixed(1).replace('.',',')+' MB';
const ico=f=>/^image\//.test(f.type||'')?'image':'file';
const isPdf=f=>/pdf/.test(f.type||'')||/\.pdf$/i.test(f.name||''),isImg=f=>/^image\//.test(f.type||'');
const rows=k=>list(k).map(f=>'<div class="anxw"><button type="button" class="anxr" data-f="'+esc(f.id)+'" aria-label="Ver '+esc(f.name)+'"><span class="anxth" data-th="'+esc(f.id)+'">'+(TH[f.path]?'<img src="'+TH[f.path]+'" alt="">':icon(ico(f)))+'</span><span class="sp trunc">'+esc(f.name)+'<small>'+(isPdf(f)?'PDF · ':isImg(f)?'Imagem · ':'')+size(f.size||0)+'</small></span></button><button type="button" class="ib anxs" data-fs="'+esc(f.id)+'" aria-label="Compartilhar '+esc(f.name)+'" title="Compartilhar">'+icon('send')+'</button><button type="button" class="ib" data-fm="'+esc(f.id)+'" aria-label="Mais opções" title="Mais opções">'+icon('dots')+'</button></div>').join('');
/* prévia: o arquivo é baixado da conta só para mostrar aqui; a miniatura fica na memória enquanto o app está aberto */
const BL={},TH={};let PJ=null;
async function blob(f){if(BL[f.path])return BL[f.path];const c=cli();if(!c)throw new Error('login');const r=await c.sb.storage.from(B).download(f.path);if(r.error||!r.data)throw r.error||new Error('download');return BL[f.path]=r.data}
const pdfjs=()=>PJ||(PJ=new Promise((ok,no)=>{if(window.pdfjsLib)return ok(window.pdfjsLib);const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';s.onload=()=>{const l=window.pdfjsLib;if(!l)return no(new Error('pdf'));l.GlobalWorkerOptions.workerSrc='https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';ok(l)};s.onerror=()=>{PJ=null;s.remove();no(new Error('pdf'))};document.head.appendChild(s)}));
async function pdfPage(doc,n,w){const pg=await doc.getPage(n),v1=pg.getViewport({scale:1}),sc=w/v1.width,v=pg.getViewport({scale:sc}),cv=document.createElement('canvas');cv.width=Math.round(v.width);cv.height=Math.round(v.height);await pg.render({canvasContext:cv.getContext('2d'),viewport:v}).promise;return cv}
async function thumb(f){if(TH[f.path])return TH[f.path];const b=await blob(f);if(isImg(f))return TH[f.path]=URL.createObjectURL(b);if(isPdf(f)){const l=await pdfjs(),doc=await l.getDocument({data:await b.arrayBuffer()}).promise,cv=await pdfPage(doc,1,120);return TH[f.path]=cv.toDataURL('image/jpeg',.8)}return null}
function thumbs(box,k){list(k).forEach(f=>{if(TH[f.path]||!(isImg(f)||isPdf(f)))return;thumb(f).then(u=>{const e=box.querySelector('[data-th="'+CSS.escape(f.id)+'"]');if(u&&e)e.innerHTML='<img src="'+u+'" alt="">'}).catch(()=>{})})}
/* visualizar dentro do app, por cima da janela da tarefa, sem fechá-la */
async function look(f){const c=cli();if(!c)return toast('Entre na sua conta para abrir o arquivo.');document.querySelectorAll('.anxv').forEach(x=>x.remove());const v=document.createElement('div');v.className='anxv';v.setAttribute('role','dialog');v.setAttribute('aria-label',f.name);
 v.innerHTML='<div class="anxvb"><header><b class="trunc sp">'+esc(f.name)+'</b><button type="button" class="ib" data-x="close" aria-label="Fechar">'+icon('x')+'</button></header><div class="anxvc"><p class="mut">Abrindo…</p></div><footer><button type="button" class="btn pri" data-x="share">'+icon('send')+'Compartilhar</button><button type="button" class="btn" data-x="save">'+icon('down')+'Baixar</button></footer></div>';document.body.appendChild(v);
 const close=()=>v.remove(),body=v.querySelector('.anxvc');v.addEventListener('click',e=>{if(e.target===v)close()});v.querySelector('[data-x=close]').onclick=close;
 v.querySelector('[data-x=share]').onclick=()=>share(f);v.querySelector('[data-x=save]').onclick=()=>save(f);
 try{const b=await blob(f);if(!v.isConnected)return;if(isImg(f)){body.innerHTML='<img src="'+URL.createObjectURL(b)+'" alt="'+esc(f.name)+'">';return}
  if(isPdf(f)){const l=await pdfjs(),doc=await l.getDocument({data:await b.arrayBuffer()}).promise,w=Math.min(900,body.clientWidth||600)*(window.devicePixelRatio>1?1.6:1);body.innerHTML='';for(let i=1;i<=Math.min(doc.numPages,30)&&v.isConnected;i++){const cv=await pdfPage(doc,i,w);cv.className='anxpg';body.appendChild(cv)}if(doc.numPages>30)body.insertAdjacentHTML('beforeend','<p class="mut small">Mostrando as 30 primeiras páginas. Baixe para ver o resto.</p>');return}
  body.innerHTML='<p class="mut">Este tipo de arquivo não tem prévia aqui. Dá para compartilhar ou baixar.</p>'}catch(e){if(v.isConnected)body.innerHTML='<p class="mut">Não consegui mostrar a prévia agora. Dá para tentar compartilhar ou baixar.</p>'}}
/* compartilhar: manda o próprio arquivo pelo menu do aparelho (onde fica o WhatsApp); nada de link público */
async function share(f){let b;try{b=await blob(f)}catch(e){return toast('Não consegui pegar o arquivo agora.')}
 if(window.LiNativo&&LiNativo.canShare)return LiNativo.share(b,f.name||'arquivo',f.type||b.type);const file=new File([b],f.name||'arquivo',{type:f.type||b.type||'application/octet-stream'});
 if(navigator.canShare&&navigator.canShare({files:[file]})){try{await navigator.share({files:[file],title:f.name})}catch(e){if(e&&e.name!=='AbortError')toast('Não deu para compartilhar agora.')}return}
 save(f,true)}
async function save(f,fromShare){let b;try{b=await blob(f)}catch(e){return toast('Não consegui pegar o arquivo agora.')}download(b,f.name||'arquivo',f.type||b.type);toast(window.LiNativo?(fromShare?'Salvei em Downloads. Para compartilhar direto, instale a versão nova do aplicativo em app.lidesigner.com.br/baixar.':'Salvo em Downloads'):'Arquivo baixado')}
const html=k=>'<div class="anx" data-anx="'+esc(k)+'"><span class="anxt">Arquivos</span><div class="anxl">'+rows(k)+'</div><label class="btn sm anxb">'+icon('plus')+'Anexar arquivo<input type="file" multiple hidden></label><p class="small mut anxh">Pedidos de exame, receitas, comprovantes. Ficam guardados só na sua conta.</p></div>';
const off=e=>/bucket|not.?found|404/i.test(String((e&&(e.message||e.error||e.statusCode))||''));
async function up(k,f,draw){const c=cli();if(!c)return toast('Entre na sua conta para anexar arquivos.');if(f.size>MAX)return toast(f.name+' passa de 20 MB.');
 const id=uid(),path=c.user.id+'/'+id+'-'+safe(f.name),box=draw.box;box.classList.add('busy');toast('Enviando '+f.name+'…');
 let r;try{r=await c.sb.storage.from(B).upload(path,f,{contentType:f.type||'application/octet-stream',upsert:false,cacheControl:'0'})}catch(e){r={error:e}}box.classList.remove('busy');
 if(r.error)return toast(off(r.error)?'Os anexos ainda não foram ligados no servidor do app.':'Não consegui enviar '+f.name+'. Tente de novo.');
 setL(k,[...list(k),{id,name:String(f.name||'arquivo').slice(0,200),type:f.type||'',size:f.size||0,path,at:NOW()}]);draw();toast('Arquivo anexado')}
async function view(f){const c=cli();if(!c)return toast('Entre na sua conta para abrir o arquivo.');const nat=window.LiNativo&&window.LiNativo.open,w=nat?null:window.open('','_blank');
 let r;try{r=await c.sb.storage.from(B).createSignedUrl(f.path,600)}catch(e){r={error:e}}
 if(r.error||!r.data||!r.data.signedUrl){if(w)w.close();return toast('Não consegui abrir o arquivo agora.')}const u=r.data.signedUrl;
 if(nat)window.LiNativo.open(u);else if(w){try{w.opener=null}catch(e){}w.location=u}else location.href=u}
async function del(k,f,draw){const c=cli();if(!c)return toast('Entre na sua conta para apagar o arquivo.');let r;try{r=await c.sb.storage.from(B).remove([f.path])}catch(e){r={error:e}}
 if(r.error&&!off(r.error))return toast('Não consegui apagar agora.');setL(k,list(k).filter(x=>x.id!==f.id));if(draw)draw();toast('Arquivo apagado')}
function bind(x,k){const box=x.querySelector('[data-anx]');if(!box)return;const draw=()=>{box.querySelector('.anxl').innerHTML=rows(k);thumbs(box,k)};draw.box=box;thumbs(box,k);
 box.querySelector('input[type=file]').onchange=async e=>{const fs=[...e.target.files];e.target.value='';for(const f of fs)await up(k,f,draw)};
 box.querySelector('.anxl').onclick=e=>{const g=e.target.closest('[data-f],[data-fs],[data-fm]');if(!g)return;const fid=g.dataset.f||g.dataset.fs||g.dataset.fm,f=list(k).find(z=>z.id===fid);if(!f)return;if(g.dataset.f)return look(f);if(g.dataset.fs)return share(f);const r=g;
  openMenu(r,[{head:f.name},{t:'Ver',icon:'ext',run:()=>look(f)},{t:'Compartilhar',icon:'send',run:()=>share(f)},{t:'Baixar',icon:'down',run:()=>save(f)},{t:'Abrir no navegador',icon:'ext',run:()=>view(f)},'-',{t:'Apagar arquivo',icon:'trash',dan:true,run:()=>del(k,f,draw)}])}}
/* tarefa ou evento novo: os arquivos ficam numa chave provisória até salvar */
const temp=()=>'novo:'+uid();
function claim(from,to){const l=list(from);if(!l.length)return;const a=Object.assign({},all());delete a[from];a[to]=(a[to]||[]).concat(l);S.settings.anexos=a;S.settings.updatedAt=NOW();save()}
function drop(k){if(!/^novo:/.test(k))return;list(k).forEach(f=>del(k,f))}
const count=k=>list(k).length;
return{html,bind,claim,drop,temp,count}})();
