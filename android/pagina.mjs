// executa um comando na página do app (só na versão de teste)
const l=await (await fetch('http://127.0.0.1:9333/json')).json(),p=l.find(x=>x.type==='page'&&x.url.includes('lidesigner'))||l[0];
const w=new WebSocket(p.webSocketDebuggerUrl);w.onopen=()=>w.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:process.argv[2],awaitPromise:false,returnByValue:true,userGesture:true}}));
w.onmessage=e=>{const m=JSON.parse(e.data);if(m.id===1){console.log(JSON.stringify(m.result.result?.value??m.result));process.exit(0)}};setTimeout(()=>{console.log('sem resposta');process.exit(1)},8000);
