/* LiDesigner — tamanho dos ícones e das letras, escolhido em Configurações. Vale por aparelho.
   As medidas do app.css passam a depender de --iz (ícones) e --fz (letras); o resto do desenho não muda. */
const Tam=(()=>{const K='ld-tamanho',IC=[['1','Pequeno'],['1.2','Médio'],['1.4','Grande'],['1.6','Maior']],FT=[['1','Normal'],['1.1','Média'],['1.2','Grande'],['1.32','Maior']];
 let v={i:'1.2',f:'1'};try{const x=JSON.parse(localStorage.getItem(K)||'null');if(x){if(IC.some(o=>o[0]===x.i))v.i=x.i;if(FT.some(o=>o[0]===x.f))v.f=x.f}}catch(e){}
 const px=s=>/^[\d.]+px$/.test(s||'')?parseFloat(s):0,svg=/(^|[\s>+~])(svg|\.ib)(:[\w-]+(\([^)]*\))?|\.[\w-]+)*$/;
 function regra(r){if(r.cssRules&&r.cssRules.length&&!r.selectorText){for(const x of r.cssRules)regra(x);return}const s=r.style;if(!s||!r.selectorText)return;
  let f=px(s.fontSize);if(!f&&/(^|[\s;{])font:/.test(s.cssText)){const m=/font:[^;]*?([\d.]+)px/.exec(s.cssText);if(m)f=parseFloat(m[1])}
  if(f)s.setProperty('font-size','calc('+f+'px * var(--fz))',s.getPropertyPriority('font-size'));
  const ps=r.selectorText.split(',').map(p=>p.trim());if(ps.every(p=>svg.test(p))||ps.some(p=>/svg$|\.pi$/.test(p)))['width','height'].forEach(k=>{const n=px(s.getPropertyValue(k));if(n&&n<=48)s.setProperty(k,n<=30&&/svg|\.pi/.test(r.selectorText)?'calc('+n+'px * var(--iz))':'max('+n+'px, calc('+Math.min(n,32)+'px * var(--iz)))',s.getPropertyPriority(k))})}
 function poe(){const d=document.documentElement.style;d.setProperty('--iz',v.i);d.setProperty('--fz',v.f)}
 poe();try{for(const s of document.styleSheets)if(/\/app\.css/.test(s.href||''))for(const r of s.cssRules)regra(r)}catch(e){console.error(e)}
 const seg=(k,l)=>'<div class="seg tamg" role="group">'+l.map(x=>'<button class="'+(v[k]===x[0]?'on':'')+'" aria-pressed="'+(v[k]===x[0])+'" data-a="tam" data-k="'+k+'" data-v="'+x[0]+'">'+x[1]+'</button>').join('')+'</div>';
 A.tam=(el,e,d)=>{v[d.k]=d.v;try{localStorage.setItem(K,JSON.stringify(v))}catch(x){}poe();render()};
 return{html:()=>'<div class="tamb"><b>Tamanho dos ícones</b>'+seg('i',IC)+'</div><div class="tamb"><b>Tamanho das letras</b>'+seg('f',FT)+'<small>Muda na hora e vale só neste aparelho.</small></div>',get:()=>v}})();
