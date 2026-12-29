/* LiDesigner — Tempo: previsão do dia no início e no widget do celular.
   Fonte: Open-Meteo (gratuita, sem chave). Lugar: a localização do aparelho, quando ela deixa;
   se não deixar ou não der, Santo Amaro, perto da Estação Borba Gato. A localização fica só neste aparelho. */
const Tempo=(()=>{
const LOC={lat:-23.6497,lon:-46.6996,name:'Santo Amaro, São Paulo'},K='ld-tempo';
let D=null,busy=false,fail=0;
const LK='ld-tempo-loc';let GEO=null;try{GEO=JSON.parse(localStorage.getItem(LK)||'null')}catch(e){}
const loc=()=>GEO&&GEO.lat!=null?GEO:Object.assign({},LOC,S.settings.weatherLoc||{});
/* pede a localização uma vez; depois atualiza em silêncio se ela já deixou, no máximo a cada 30 min */
let geoBusy=false;
function geo(ask){if(geoBusy||!navigator.geolocation)return;if(GEO&&GEO.no&&!ask)return;if(GEO&&GEO.lat!=null&&Date.now()-(GEO.at||0)<30*6e4&&!ask)return;
 const go=()=>{geoBusy=true;navigator.geolocation.getCurrentPosition(async p=>{geoBusy=false;const lat=Math.round(p.coords.latitude*100)/100,lon=Math.round(p.coords.longitude*100)/100,moved=!GEO||GEO.lat==null||Math.abs(GEO.lat-lat)+Math.abs(GEO.lon-lon)>.02;let name=moved?'':GEO.name;
   if(!name)try{const r=await fetch('https://api.bigdatacloud.net/data/reverse-geocode-client?latitude='+lat+'&longitude='+lon+'&localityLanguage=pt');if(r.ok){const j=await r.json();name=[j.locality||j.city,j.city&&j.locality&&j.city!==j.locality?j.city:j.principalSubdivision].filter(Boolean).join(', ')}}catch(e){}
   GEO={lat,lon,name:name||'Sua localização',at:Date.now()};try{localStorage.setItem(LK,JSON.stringify(GEO))}catch(e){}if(moved)load(true)},
  err=>{geoBusy=false;if(err&&err.code===1){GEO={no:1,at:Date.now()};try{localStorage.setItem(LK,JSON.stringify(GEO))}catch(e){}}},{enableHighAccuracy:false,timeout:15000,maximumAge:30*6e4})};
 if(navigator.permissions&&navigator.permissions.query)navigator.permissions.query({name:'geolocation'}).then(r=>{if(r.state==='denied'&&!ask)return;go()}).catch(go);else go()}
try{D=JSON.parse(localStorage.getItem(K)||'null')}catch(e){}
const CODES=[[[0],'Céu limpo','sol'],[[1],'Quase sem nuvens','sol'],[[2],'Algumas nuvens','parcial'],[[3],'Nublado','nuvem'],[[45,48],'Neblina','nuvem'],[[51,53,55,56,57],'Garoa','chuva'],[[61,63,66,80,81],'Chuva','chuva'],[[65,67,82],'Chuva forte','chuva'],[[71,73,75,77,85,86],'Neve','nuvem'],[[95,96,99],'Tempestade','tempo']];
const info=c=>{const x=CODES.find(r=>r[0].includes(+c));return x?{t:x[1],k:x[2]}:{t:'',k:'nuvem'}};
const day=(d)=>{d=d||new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
async function load(force){const l=loc(),k=l.lat+','+l.lon;if(busy)return;if(!force&&D&&D.k===k&&Date.now()-D.at<30*6e4&&D.daily&&D.daily.time[0]===day())return;if(!force&&Date.now()-fail<5*6e4)return;busy=true;
 try{const u='https://api.open-meteo.com/v1/forecast?latitude='+l.lat+'&longitude='+l.lon+'&current=temperature_2m,weather_code,is_day&hourly=temperature_2m,precipitation_probability,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset&timezone=America%2FSao_Paulo&forecast_days=7';
  const r=await fetch(u);if(!r.ok)throw 0;const j=await r.json();D={k,at:Date.now(),cur:j.current,hourly:j.hourly,daily:j.daily};try{localStorage.setItem(K,JSON.stringify(D))}catch(e){}paint();window.dispatchEvent(new Event('tempo'))}catch(e){fail=Date.now()}busy=false}
/* horas de chuva de hoje: trechos seguidos com chance de 40% ou mais, a partir de agora */
function rain(){if(!D||!D.hourly)return null;const h=D.hourly,t=day(),now=new Date().getHours(),l=[];h.time.forEach((x,i)=>{if(x.slice(0,10)===t&&+x.slice(11,13)>=now)l.push([+x.slice(11,13),h.precipitation_probability[i]||0])});
 const max=l.reduce((m,x)=>Math.max(m,x[1]),0),r=[];let cur=null;l.forEach(([hh,p])=>{if(p>=40){if(cur&&cur[1]===hh-1)cur[1]=hh;else r.push(cur=[hh,hh])}else cur=null});return{max,r}}
const hrs=r=>r.map(([a,b])=>a===b?a+'h':a+'h às '+(b+1)+'h').slice(0,2).join(' e ');
function today(){if(!D||!D.daily)return null;const i=D.daily.time.indexOf(day());if(i<0)return null;const d=D.daily,c=D.cur&&D.cur.time&&D.cur.time.slice(0,10)===day()?D.cur:null;
 return{code:d.weather_code[i],max:Math.round(d.temperature_2m_max[i]),min:Math.round(d.temperature_2m_min[i]),p:d.precipitation_probability_max[i]||0,now:c?Math.round(c.temperature_2m):null,nowCode:c?c.weather_code:null,day:c?c.is_day:1}}
const ICO={sol:'<circle cx="12" cy="12" r="4.6" fill="#F6B73C"/><path d="M12 2.5v2.4M12 19.1v2.4M2.5 12h2.4M19.1 12h2.4M5.3 5.3 7 7M17 17l1.7 1.7M5.3 18.7 7 17M17 7l1.7-1.7" stroke="#F6B73C" stroke-width="1.8" stroke-linecap="round"/>',
 parcial:'<circle cx="9" cy="9" r="4" fill="#F6B73C"/><path d="M9 2v1.8M2 9h1.8M4 4l1.3 1.3M14 4l-1.3 1.3" stroke="#F6B73C" stroke-width="1.6" stroke-linecap="round"/><path d="M8 20h9.5a3.6 3.6 0 0 0 .4-7.2A5 5 0 0 0 8.4 14 3 3 0 0 0 8 20z" fill="#B9C6D3"/>',
 nuvem:'<path d="M6.5 19h11a4 4 0 0 0 .5-8 5.6 5.6 0 0 0-10.8 1.4A3.3 3.3 0 0 0 6.5 19z" fill="#A9B7C6"/>',
 chuva:'<path d="M6.5 15h11a4 4 0 0 0 .5-8 5.6 5.6 0 0 0-10.8 1.4A3.3 3.3 0 0 0 6.5 15z" fill="#93A4B6"/><path d="M8 17.5l-1 3M12 17.5l-1 3M16 17.5l-1 3" stroke="#4E8FD6" stroke-width="1.8" stroke-linecap="round"/>',
 tempo:'<path d="M6.5 14h11a4 4 0 0 0 .5-8 5.6 5.6 0 0 0-10.8 1.4A3.3 3.3 0 0 0 6.5 14z" fill="#7D8A99"/><path d="M12.5 14l-2.5 4h3l-2 4.5" fill="none" stroke="#F2B634" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
 lua:'<path d="M15.5 3.5a8.5 8.5 0 1 0 5 13.6A7 7 0 0 1 15.5 3.5z" fill="#C9C6E8"/>'};
const svg=k=>'<svg class="wxi" viewBox="0 0 24 24" aria-hidden="true">'+(ICO[k]||ICO.nuvem)+'</svg>';
function chip(){const t=today();if(!t){load();return D?'':'<span class="wxc wxl">Carregando o tempo…</span>'}
 const i=info(t.code),ni=t.nowCode!=null?info(t.nowCode):i,k=!t.day&&(ni.k==='sol'||ni.k==='parcial')?'lua':ni.k,r=rain();
 const ch=r&&r.r.length?'Chuva '+r.max+'% · '+hrs(r.r):t.p>=20?'Chuva '+t.p+'% hoje':'Sem chuva hoje';
 const sep='<i class="wxs">·</i>';
 return '<button class="wxc" data-a="tempo-open" title="Previsão de hoje">'+svg(k)+'<span class="wxt"><span class="wx1"><b>'+(t.now!=null?t.now:t.max)+'°</b>'+sep+'<span>'+t.max+'° / '+t.min+'°</span>'+sep+'<span>'+esc(i.t)+'</span></span><span class="wx2'+(r&&r.r.length||t.p>=20?' wxr':'')+'">'+esc(ch)+'</span></span></button>'}
function paint(){const e=document.getElementById('wxh');if(e)e.innerHTML=chip()}
function open(){if(!D||!D.hourly)return;const h=D.hourly,n=Date.now(),l=[];h.time.forEach((x,i)=>{const t=new Date(x).getTime();if(t>=n-36e5&&l.length<16)l.push([x,h.temperature_2m[i],h.precipitation_probability[i]||0,h.weather_code[i]])});const L=loc();
 const d=D.daily,wd=t=>{const x=new Date(t+'T12:00'),td=day(),tm=day(new Date(Date.now()+864e5));return t===td?'Hoje':t===tm?'Amanhã':x.toLocaleDateString('pt-BR',{weekday:'short',day:'numeric'}).replace('.','').replace(/^./,c=>c.toUpperCase())},
  days=d.time.map((t,i)=>{if(t<day())return '';const x=info(d.weather_code[i]),p=d.precipitation_probability_max[i]||0;return '<div class="wxh wxd"><span class="wxhh">'+esc(wd(t))+'</span>'+svg(x.k)+'<span class="sp">'+esc(x.t)+'</span><span class="wxp'+(p>=40?' wxr':'')+'">'+p+'%</span><b>'+Math.round(d.temperature_2m_max[i])+'°</b><span class="wxmn">'+Math.round(d.temperature_2m_min[i])+'°</span></div>'}).join('');
 dialog({title:'Previsão',body:'<p class="mut small" style="margin-bottom:10px">'+esc(L.name)+' · Open-Meteo</p><div class="gh" style="margin-top:0">Próximos dias</div>'+days+'<div class="gh">Hora a hora</div>'+l.map(([x,te,p,c])=>{const hh=+x.slice(11,13),d=info(c),nt=hh<6||hh>=19;return '<div class="wxh">'+'<span class="wxhh">'+(x.slice(0,10)===day()?'':'amanhã ')+hh+'h</span>'+svg(nt&&(d.k==='sol'||d.k==='parcial')?'lua':d.k)+'<span class="sp">'+esc(d.t)+'</span><span class="wxp'+(p>=40?' wxr':'')+'">'+p+'%</span><b>'+Math.round(te)+'°</b></div>'}).join(''),foot:[{t:GEO&&GEO.lat!=null?'Atualizar o lugar':'Usar minha localização',left:1,run:()=>{if(!navigator.geolocation){toast('Este aparelho não deixa ver a localização.');return}toast('Procurando onde você está…');geo(true)}},{t:'Fechar',cls:'pri'}]})}
A['tempo-open']=open;
/* para o widget: os dois dias com tipo de tempo, nascer e pôr do sol */
function widget(){if(!D||!D.daily)return null;const d=D.daily,h=D.hourly||{time:[]};return{days:d.time.map((t,i)=>({d:t,k:info(d.weather_code[i]).k,sr:d.sunrise[i],ss:d.sunset[i],p:d.precipitation_probability_max[i]||0})),hours:h.time.map((t,i)=>[t,info(h.weather_code[i]).k]),lat:loc().lat,lon:loc().lon}}
document.addEventListener('visibilitychange',()=>{if(!document.hidden){geo();load()}});setTimeout(()=>{geo();load()},800);setInterval(()=>{if(!document.hidden)load()},15*6e4);
return{chip,load,widget,info}})();
