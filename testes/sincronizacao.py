"""Dois aparelhos na mesma conta, com servidor de mentira: nada pode se perder, voltar no tempo nem ficar em briga de envio.
Rodar: python3 testes/sincronizacao.py (precisa do playwright)."""
import json,sys,time,threading
from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
from playwright.sync_api import sync_playwright
import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DB={'row':None,'rev':0,'patch':[],'full':[]};LK=threading.Lock()
class H(SimpleHTTPRequestHandler):
    def __init__(s,*a,**k):super().__init__(*a,directory=ROOT,**k)
    def log_message(s,*a):pass
    def out(s,o):
        b=json.dumps(o).encode();s.send_response(200);s.send_header('Content-Type','application/json');s.end_headers();s.wfile.write(b)
    def do_POST(s):
        q=json.loads(s.rfile.read(int(s.headers['Content-Length'])))
        with LK:
            if q['op']=='get' and q.get('leve'):return s.out({'data':None if not DB['row'] else {'state_revision':DB['rev']},'error':None})
            if q['op']=='get':DB['full'].append(q['dev']);return s.out({'data':None if not DB['row'] else {'data':DB['row'],'state_revision':DB['rev'],'updated_at':''},'error':None})
            if q['op']=='rev':return s.out(DB['rev'])
            if q['op']=='put':
                if q.get('rev') is not None and q['rev']!=DB['rev']:return s.out({'data':None,'error':None})
                DB['row']=q['data'];DB['rev']+=1;DB['patch'].append((q['dev'],time.time()));return s.out({'data':{'state_revision':DB['rev'],'updated_at':''},'error':None})
MOCK='''
(function(){const U={id:'u1',email:'a@a',app_metadata:{},identities:[]},S={user:U,refresh_token:'x',access_token:'y'};const dev=window.__dev;
const call=o=>window.__off?Promise.reject(new Error('Failed to fetch')):fetch('/__db',{method:'POST',body:JSON.stringify(Object.assign({dev},o))}).then(r=>r.json());
function B(t){const q={t,op:'get',w:{}};const b={select(x){if(x)q.leve=x==='state_revision';return b},eq(k,v){q.w[k]=v;return b},neq(){return b},is(){return b},order(){return b},limit(){return b},in(){return b},gt(){return b},gte(){return b},maybeSingle(){return b},single(){return b},abortSignal(){return b},update(p){q.op='put';q.p=p;return b},upsert(p){q.op='put';q.p=p;return b},insert(){q.op='x';return b},delete(){q.op='x';return b},
then(a,c){let p;if(t!=='settings')p=Promise.resolve({data:null,error:null});else if(q.op==='put')p=call({op:'put',data:q.p.data,rev:q.w.state_revision});else p=call({op:'get',leve:q.leve});return p.then(a,c)},catch(c){return b.then(x=>x,c)}};return b}
window.supabase={createClient(){return{from:B,rpc(){return Promise.resolve({data:null,error:null})},functions:{invoke(){return Promise.resolve({data:null,error:new Error('x')})}},storage:{from(){return{}}},
auth:{getSession(){return Promise.resolve({data:{session:S}})},onAuthStateChange(){return{data:{subscription:{unsubscribe(){}}}}},getUser(){return Promise.resolve({data:{user:U}})}},
channel(){let h;const c={on(a,b,f){if(b.event==='rev')h=f;return c},subscribe(f){setTimeout(()=>f('SUBSCRIBED'),10);let l=null;setInterval(()=>{call({op:'rev'}).then(r=>{if(l!=null&&r!==l&&h)h({payload:{rev:r,dev:'o'}});l=r}).catch(()=>{})},200);return c},send(){return Promise.resolve()}};return c},removeChannel(){}}}}})();'''
def dev(b,name,**k):
    c=b.new_context(viewport={'width':400,'height':860},service_workers='block',timezone_id='America/Sao_Paulo',**k)
    c.add_init_script("window.__dev='%s';localStorage.setItem('sb-ttjhchhbhcaqkjkedzls-auth-token',JSON.stringify({refresh_token:'x',user:{id:'u1'}}))"%name)
    p=c.new_page();p.route('**/supabase.js*',lambda r:r.fulfill(content_type='text/javascript',body=MOCK));p.errs=[];p.on('pageerror',lambda e:p.errs.append(str(e)[:200]))
    p.goto('http://localhost:8124/index.html');p.wait_for_timeout(2500);return p
sv=ThreadingHTTPServer(('127.0.0.1',8124),H);threading.Thread(target=sv.serve_forever,daemon=True).start()
def it(i,t,u,**k):return dict(dict(id=i,title=t,body='',blocks=[{'id':'b'+i,'type':'text','text':''}],props={},tags=[],baseId=None,createdAt='2026-12-01T00:00:00.000Z',updatedAt=u),**k)
U='2026-12-0%dT00:00:00.000Z';RUINS=[]
def ok(n,v):
    print(('OK   ' if v else 'FALHA'),n,flush=True)
    if not v:RUINS.append(n)
with sync_playwright() as pw:
    b=pw.chromium.launch()
    old={'version':2,'items':[it('n1','Nota',U%1)]+[it('c%d'%i,'',U%2,baseId='P') for i in range(5)],'bases':[{'id':'P','name':'Nova base','properties':[],'views':[],'updatedAt':U%2}],'settings':{'updatedAt':U%2}}
    new=json.loads(json.dumps(old));[x.update(title='Cliente '+x['id'],updatedAt=U%3,props={'contato':'9'}) for x in new['items'][1:]];new['bases'][0].update(name='Prospects',updatedAt=U%3)
    DB['row']={'appState':new,'savedAt':1};DB['rev']=5
    # celular com fila velha gravada pela versao antiga (o caso real)
    c=b.new_context(service_workers='block');p0=c.new_page();p0.goto('http://localhost:8124/config.js')
    p0.evaluate("st=>{localStorage.setItem('ca-pending-state:user-u1',JSON.stringify({ownerId:'u1',seq:1,savedAt:1,hash:'zz',state:st}))}",old);ss=c.storage_state();c.close()
    B=dev(b,'fone',storage_state=ss);A=dev(b,'pc');A.wait_for_timeout(3000)
    T="S.items.filter(x=>x.baseId==='P'&&!x.title).length"
    ok('celular com fila velha recebe os clientes',B.evaluate(T)==0 and B.evaluate("baseById('P').name")=='Prospects');ok('servidor intacto',all(x['title'] for x in DB['row']['appState']['items'] if x['id'][0]=='c'))
    # offline dos dois lados em linhas e ajustes diferentes
    for q in(A,B):q.evaluate("window.__off=1")
    A.evaluate("()=>{const x=itemById('c0');x.title='PC';touch(x);S.settings.homeCalView='pc';S.settings.updatedAt=new Date().toISOString();newItem({title:'nova pc'});S.reviews.sets.push({id:'r1',title:'rev'});save()}")
    B.evaluate("()=>{const x=itemById('c1');x.title='FONE';touch(x);S.settings.weekOnly=false;S.settings.updatedAt=new Date().toISOString();newItem({title:'nova fone'});const d=itemById('n1');d.deletedAt=new Date().toISOString();touch(d);save()}")
    A.wait_for_timeout(1500);A.evaluate("window.__off=0");A.wait_for_timeout(4000);B.evaluate("window.__off=0");B.wait_for_timeout(14000)
    for n,q in(('pc',A),('celular',B)):
        ok(n+': edicoes dos dois',q.evaluate("itemById('c0').title==='PC'&&itemById('c1').title==='FONE'"));ok(n+': notas novas dos dois',q.evaluate("['nova pc','nova fone'].every(t=>S.items.filter(i=>i.title===t).length===1)"));ok(n+': ajustes dos dois',q.evaluate("S.settings.homeCalView==='pc'&&S.settings.weekOnly===false"));ok(n+': exclusao vale',q.evaluate("!!itemById('n1').deletedAt"));ok(n+': revisao',q.evaluate("S.reviews.sets.some(r=>r.id==='r1')"))
    A.evaluate("()=>{S.shopLists=[{id:'L',name:'M',updatedAt:new Date().toISOString()}];S.shop=['s1','s2'].map(i=>({id:i,name:i,list:'L',updatedAt:new Date().toISOString()}));save()}");A.wait_for_timeout(5000)
    B.evaluate("()=>{window.__off=1;S.shop=S.shop.filter(x=>x.id!=='s1');save()}");A.evaluate("()=>{S.shop.push({id:'s3',name:'s3',list:'L',updatedAt:new Date().toISOString()});save()}");A.wait_for_timeout(2500);B.evaluate("window.__off=0");A.wait_for_timeout(9000)
    for n,q in(('pc',A),('celular',B)):v=q.evaluate("S.shop.map(x=>x.id).sort().join()");ok(n+': compras apagar+adicionar '+v,v=='s2,s3')
    A.evaluate("()=>{const n=new Date().toISOString();S.diario=[{id:'g:2026-01-01',d:'2026-01-01',a:['sol','',''],t:'',s:'',updatedAt:n}];S.food=['f1','f2'].map(i=>({id:i,t:'c',d:'2026-01-01',r:'cafe',n:i,b:[1,1,1,1],g:1,updatedAt:n}));save()}");A.wait_for_timeout(5000)
    B.evaluate("()=>{window.__off=1;const x=S.food.find(r=>r.id==='f1');x.deletedAt=new Date().toISOString();touch(x);save()}");A.evaluate("()=>{S.food.push({id:'f3',t:'c',d:'2026-01-01',r:'cafe',n:'f3',b:[1,1,1,1],g:1,updatedAt:new Date().toISOString()});save()}");A.wait_for_timeout(2500);B.evaluate("window.__off=0");A.wait_for_timeout(9000)
    for n,q in(('pc',A),('celular',B)):v=q.evaluate("S.food.filter(x=>!x.deletedAt).map(x=>x.id).sort().join()");ok(n+': alimentacao apagar+adicionar '+v,v=='f2,f3')
    v=B.evaluate("((S.diario||[])[0]||{a:[]}).a[0]");ok('celular: diario chegou '+str(v),v=='sol')
    A.evaluate("()=>{const n=new Date().toISOString();S.places=['l1','l2'].map(i=>({id:i,name:i,cats:['Lazer','Estudos'],st:'quero',createdAt:n,updatedAt:n,deletedAt:null}));save()}");A.wait_for_timeout(4000);B.wait_for_timeout(6000)
    B.evaluate("()=>{window.__off=1;const x=S.places.find(r=>r.id==='l1');x.st='fui';touch(x);save()}");A.evaluate("()=>{const n=new Date().toISOString();S.places.push({id:'l3',name:'l3',cats:['Bares'],st:'quero',createdAt:n,updatedAt:n,deletedAt:null});const x=S.places.find(r=>r.id==='l2');x.deletedAt=n;touch(x);save()}");A.wait_for_timeout(3000);B.evaluate("window.__off=0");B.wait_for_timeout(14000);A.wait_for_timeout(4000)
    for n,q in(('pc',A),('celular',B)):v=q.evaluate("S.places.filter(x=>!x.deletedAt).map(x=>x.id+x.st+x.cats.length).sort().join()");ok(n+': lugares dos dois '+v,v=='l1fui2,l3quero1')
    # baixar so quando mudou
    abre=lambda q:(q.goto('http://localhost:8124/index.html'),q.wait_for_timeout(4500))
    A.wait_for_timeout(3000);DB['full'].clear();r0=DB['rev'];abre(A);ok('reabrir sem novidade nao baixa tudo '+str(DB['full']),DB['full']==[] and DB['rev']==r0)
    ok('reabrir sem novidade mostra os dados',A.evaluate("S.items.length")>5)
    A.goto('http://localhost:8124/config.js');B.evaluate("()=>{S.items.push({id:'fechado1',title:'Feita com o pc fechado',body:'',blocks:[],props:{},tags:[],createdAt:NOW(),updatedAt:NOW()});save()}");B.wait_for_timeout(4000);DB['full'].clear();abre(A)
    ok('reabrir com novidade baixa e mostra',A.evaluate("S.items.some(i=>i.id==='fechado1')") and 'pc' in DB['full'])
    DB['full'].clear();A.evaluate("()=>{const x=S.items.find(i=>i.id==='fechado1');x.title='Editada no pc';touch(x);save()}");A.wait_for_timeout(5000)
    ok('editar aqui nao baixa tudo de novo aqui '+str(DB['full'].count('pc')),DB['full'].count('pc')==0);ok('edicao chega no outro',B.evaluate("S.items.find(i=>i.id==='fechado1').title")=='Editada no pc')
    A.wait_for_timeout(1500);A.evaluate("()=>{const k=storageKey(currentOwnerId),v=JSON.parse(localStorage.getItem(k));v.items=v.items.filter(i=>i.id!=='fechado1');window.__v=JSON.stringify(v);addEventListener('pagehide',()=>localStorage.setItem(k,window.__v))}");DB['full'].clear();abre(A)
    ok('guardado incompleto no aparelho: baixa tudo e nao apaga',A.evaluate("S.items.some(i=>i.id==='fechado1'&&!i.deletedAt)") and any(i['id']=='fechado1' and not i.get('deletedAt') for i in DB['row']['appState']['items']))
    # recarregar offline->perde nada
    B.evaluate("()=>{window.__off=1;const x=itemById('c2');x.title='sem internet';touch(x);saveNow()}");B.reload();B.wait_for_timeout(4000);A.wait_for_timeout(2000);ok('fechar e abrir sem internet nao perde',A.evaluate("itemById('c2').title")=='sem internet')
    # base apagada: linhas vazias nao aparecem
    A.evaluate("()=>{S.items.push(Object.assign({},itemById('c4'),{id:'g1',title:'',props:{},baseId:'sumiu'}));S.items.push(Object.assign({},itemById('c4'),{id:'g2',title:'fica',baseId:'sumiu'}));}");ok('linha vazia de base apagada some da lista',A.evaluate("!liveItems().some(i=>i.id==='g1')&&liveItems().some(i=>i.id==='g2')"))
    A.wait_for_timeout(6000);n0=len(DB['patch']);A.wait_for_timeout(12000);ok('parado = zero envios (%d)'%(len(DB['patch'])-n0),len(DB['patch'])==n0);ok('sem erros %s'%(A.errs+B.errs),not(A.errs+B.errs))

sys.exit(1 if RUINS else 0)
