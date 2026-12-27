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
const rows=k=>list(k).map(f=>'<button type="button" class="anxr" data-f="'+esc(f.id)+'">'+icon(ico(f))+'<span class="sp trunc">'+esc(f.name)+'</span><small>'+size(f.size||0)+'</small></button>').join('');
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
function bind(x,k){const box=x.querySelector('[data-anx]');if(!box)return;const draw=()=>{box.querySelector('.anxl').innerHTML=rows(k)};draw.box=box;
 box.querySelector('input[type=file]').onchange=async e=>{const fs=[...e.target.files];e.target.value='';for(const f of fs)await up(k,f,draw)};
 box.querySelector('.anxl').onclick=e=>{const r=e.target.closest('[data-f]');if(!r)return;const f=list(k).find(z=>z.id===r.dataset.f);if(!f)return;
  openMenu(r,[{head:f.name},{t:'Abrir',icon:'ext',run:()=>view(f)},'-',{t:'Apagar arquivo',icon:'trash',dan:true,run:()=>del(k,f,draw)}])}}
/* tarefa ou evento novo: os arquivos ficam numa chave provisória até salvar */
const temp=()=>'novo:'+uid();
function claim(from,to){const l=list(from);if(!l.length)return;const a=Object.assign({},all());delete a[from];a[to]=(a[to]||[]).concat(l);S.settings.anexos=a;S.settings.updatedAt=NOW();save()}
function drop(k){if(!/^novo:/.test(k))return;list(k).forEach(f=>del(k,f))}
const count=k=>list(k).length;
return{html,bind,claim,drop,temp,count}})();
