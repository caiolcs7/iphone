(()=>{
const WA='5521971540785';
const brl=n=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL',maximumFractionDigits:0});
const brl2=n=>n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const wa=t=>`https://wa.me/${WA}?text=${encodeURIComponent(t)}`;
const $=id=>document.getElementById(id);
const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
const G=()=>window.gsap&&!reduce;
const gbl=g=>g>=1024?'1 TB':g+' GB';
const daLoja=f=>/^https:\/\//.test(f);
const img=f=>daLoja(f)?f:`img/${f}.webp`,tm=f=>daLoja(f)?f.replace(/\.(webp|jpg)$/,'-t.$1'):`img/t-${f}.webp`; // o painel grava a miniatura ao lado, com -t
let lenis=null;
let calmo=false; // true enquanto o catálogo se atualiza sozinho: sem animação nem rolagem

/* catálogo. cores: [nome, hex, foto, bateria (seminovo)] */
const P=[
 {id:'18p',ln:'18',sp:[["Tela", "6,3\" Super Retina XDR OLED, ProMotion 120 Hz, sempre ativa"], ["Chip", "A20 Pro"], ["Câmeras traseiras", "48 MP Fusion principal com abertura variável, 48 MP ultra-angular, 48 MP teleobjetiva 4x (zoom de até 8x com qualidade óptica)"], ["Câmera frontal", "18 MP Center Stage"], ["Vídeo", "4K a 120 qps com Dolby Vision, ProRes RAW"], ["Bateria", "até 34 h de reprodução de vídeo"], ["Material", "alumínio unibody, Ceramic Shield 2"], ["Conector", "USB-C (USB 3)"], ["Resistência", "IP68 (até 6 m por 30 min)"], ["Extra", "Apple Intelligence com Siri AI, Controle da Câmera"]],n:'iPhone 18 Pro',c:'lacrado',novo:1,a:{cam:5,bat:5,leve:2,perf:5},sz:'n',d:'Câmera principal com abertura variável e chip A20 Pro.',gb:[[256,11499,12649],[512,12999,14299],[1024,14999,16499]],cores:[["Bordô", "#6e2b35", ["p-18p-bordo", "a-18-bordo"]], ["Glacial", "#b9cfe3", ["p-18p-glacial", "a-18-glacial"]], ["Prateado", "#dcdddf", ["p-18p-prata", "a-18-prata"]], ["Preto", "#262628", ["p-18p-preto", "a-18-preto"]]]},
 {id:'18pm',ln:'18',sp:[["Tela", "6,9\" Super Retina XDR OLED, ProMotion 120 Hz, sempre ativa"], ["Chip", "A20 Pro"], ["Câmeras traseiras", "48 MP Fusion principal com abertura variável, 48 MP ultra-angular, 48 MP teleobjetiva 4x (zoom de até 8x com qualidade óptica)"], ["Câmera frontal", "18 MP Center Stage"], ["Vídeo", "4K a 120 qps com Dolby Vision, ProRes RAW"], ["Bateria", "até 43 h de reprodução de vídeo"], ["Material", "alumínio unibody, Ceramic Shield 2"], ["Conector", "USB-C (USB 3)"], ["Resistência", "IP68 (até 6 m por 30 min)"], ["Extra", "Apple Intelligence com Siri AI, Controle da Câmera"]],n:'iPhone 18 Pro Max',c:'lacrado',novo:1,a:{cam:5,bat:5,leve:1,perf:5},sz:'g',d:'Tela de 6,9" e até 43 h de reprodução de vídeo.',gb:[[256,12999,14299],[512,14499,15949],[1024,16499,18149]],cores:[["Bordô", "#6e2b35", ["p-18pm-bordo", "a-18-bordo"]], ["Glacial", "#b9cfe3", ["p-18pm-glacial", "a-18-glacial"]], ["Prateado", "#dcdddf", ["p-18pm-prata", "a-18-prata"]], ["Preto", "#262628", ["p-18pm-preto", "a-18-preto"]]]},
 {id:'17p',ln:'17',sp:[["Tela", "6,3\" Super Retina XDR OLED, ProMotion 120 Hz, sempre ativa"], ["Chip", "A19 Pro"], ["Câmeras traseiras", "48 MP Fusion, 48 MP ultra-angular, 48 MP teleobjetiva (zoom de até 8x com qualidade óptica)"], ["Câmera frontal", "18 MP Center Stage"], ["Vídeo", "4K a 120 qps com Dolby Vision"], ["Bateria", "até 31 h de reprodução de vídeo"], ["Material", "alumínio unibody, vidro Ceramic Shield 2"], ["Conector", "USB-C (USB 3)"], ["Resistência", "IP68"], ["Segurança", "Face ID"]],n:'iPhone 17 Pro',c:'lacrado',a:{cam:5,bat:4,leve:2,perf:5},sz:'n',d:'Câmeras de 48 MP nas três lentes e chip A19 Pro.',gb:[[256,9499,10499],[512,10999,12199],[1024,12999,14399]],cores:[["Laranja-cósmico", "#C8692E", ["p-17p-laranja", "a-17p-laranja", "a-17p-camera"]], ["Azul-profundo", "#2b3a5c", ["p-17p-azul"]], ["Prateado", "#dcdcda", ["p-17p-prata"]]]},
 {id:'air',ln:'Air',sp:[["Tela", "6,5\" Super Retina XDR OLED, ProMotion 120 Hz, sempre ativa"], ["Chip", "A19 Pro"], ["Câmera traseira", "48 MP Fusion"], ["Câmera frontal", "18 MP Center Stage"], ["Espessura", "5,6 mm"], ["Bateria", "até 27 h de reprodução de vídeo"], ["Material", "titânio, Ceramic Shield 2"], ["Conector", "USB-C"], ["SIM", "só eSIM"], ["Resistência", "IP68"]],n:'iPhone Air',c:'lacrado',a:{cam:3,bat:3,leve:5,perf:4},sz:'g',d:'O iPhone mais fino até hoje. Leve no bolso, tela grande.',gb:[[256,7999,8899],[512,9499,10499]],cores:[["Azul-céu", "#c9d9e9", ["p-air-azul", "a-air-azul"]], ["Dourado-claro", "#e6d6b8", ["p-air-dourado", "a-air-dourado"]], ["Branco-nuvem", "#efeeea", ["p-air-branco", "a-air-branco"]], ["Preto-espacial", "#2a2b2e", ["p-air-preto", "a-air-preto"]]]},
 {id:'16pm',ln:'16',sp:[["Tela", "6,9\" Super Retina XDR OLED, ProMotion 120 Hz, sempre ativa"], ["Chip", "A18 Pro"], ["Câmeras traseiras", "48 MP Fusion, 48 MP ultra-angular, 12 MP teleobjetiva 5x"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 120 qps com Dolby Vision"], ["Bateria", "até 33 h de reprodução de vídeo"], ["Material", "titânio"], ["Conector", "USB-C (USB 3)"], ["Resistência", "IP68"], ["Extra", "Controle da Câmera, Botão de Ação"]],n:'iPhone 16 Pro Max',c:'seminovo',a:{cam:5,bat:5,leve:1,perf:5},sz:'g',d:'Tela de 6,9" e a bateria mais longa da linha 16.',gb:[[256,6299,6999]],cores:[["Titânio deserto", "#bfa48c", ["p-16pm-deserto", "a-16pm-deserto", "a-16p-camera"], 95], ["Titânio preto", "#3c3c3d", ["p-16pm-preto"], 92]]},
 {id:'16p',ln:'16',sp:[["Tela", "6,3\" Super Retina XDR OLED, ProMotion 120 Hz, sempre ativa"], ["Chip", "A18 Pro"], ["Câmeras traseiras", "48 MP Fusion, 48 MP ultra-angular, 12 MP teleobjetiva 5x"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 120 qps com Dolby Vision"], ["Bateria", "até 27 h de reprodução de vídeo"], ["Material", "titânio"], ["Conector", "USB-C (USB 3)"], ["Resistência", "IP68"], ["Extra", "Controle da Câmera, Botão de Ação"]],n:'iPhone 16 Pro',c:'seminovo',a:{cam:5,bat:4,leve:3,perf:5},sz:'n',d:'Controle da Câmera e zoom óptico de 5x num tamanho confortável.',gb:[[128,5399,5999]],cores:[["Titânio natural", "#9a958c", ["p-16p-natural"], 93], ["Titânio branco", "#e5e3de", ["p-16p-branco"], 90]]},
 {id:'16',ln:'16',sp:[["Tela", "6,1\" Super Retina XDR OLED, 60 Hz"], ["Chip", "A18"], ["Câmeras traseiras", "48 MP Fusion, 12 MP ultra-angular"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 60 qps com Dolby Vision"], ["Bateria", "até 22 h de reprodução de vídeo"], ["Material", "alumínio"], ["Conector", "USB-C"], ["Resistência", "IP68"], ["Extra", "Controle da Câmera, Botão de Ação, Dynamic Island"]],n:'iPhone 16',c:'seminovo',a:{cam:3,bat:4,leve:3,perf:4},sz:'n',d:'Câmera de 48 MP, Controle da Câmera e chip A18.',gb:[[128,4199,4699]],cores:[["Ultramarino", "#5c70d4", ["p-16-ultramarino", "a-16-azul", "a-16-lateral"], 97], ["Preto", "#2e2e30", ["p-16-preto"], 94], ["Rosa", "#f1b5cf", ["p-16-rosa"], 96]]},
 {id:'16e',ln:'16',sp:[["Tela", "6,1\" Super Retina XDR OLED, 60 Hz"], ["Chip", "A18"], ["Câmera traseira", "48 MP Fusion"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 60 qps com Dolby Vision"], ["Bateria", "até 26 h de reprodução de vídeo"], ["Material", "alumínio"], ["Conector", "USB-C"], ["Resistência", "IP68"], ["Extra", "Botão de Ação, Face ID"]],n:'iPhone 16e',c:'seminovo',a:{cam:3,bat:4,leve:4,perf:4},sz:'n',d:'Chip A18 e bateria que vai longe, pelo menor preço da linha 16.',gb:[[128,3299,3699]],cores:[["Branco", "#f2f2f0", ["p-16e-branco", "a-16e-branco", "a-16e-frente"], 99], ["Preto", "#2a2a2c", ["p-16e-preto"], 98]]},
 {id:'15p',ln:'15',sp:[["Tela", "6,1\" Super Retina XDR OLED, ProMotion 120 Hz, sempre ativa"], ["Chip", "A17 Pro"], ["Câmeras traseiras", "48 MP principal, 12 MP ultra-angular, 12 MP teleobjetiva 3x"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 60 qps, ProRes"], ["Bateria", "até 23 h de reprodução de vídeo"], ["Material", "titânio"], ["Conector", "USB-C (USB 3)"], ["Resistência", "IP68"], ["Extra", "Botão de Ação, Dynamic Island"]],n:'iPhone 15 Pro',c:'seminovo',a:{cam:4,bat:3,leve:3,perf:4},sz:'n',d:'Titânio, câmera Pro e USB-C por preço de seminovo.',gb:[[256,5199,5799]],cores:[["Titânio natural", "#a9a398", ["p-15p-natural", "a-15p-natural", "a-15p-camera"], 92], ["Titânio azul", "#3f4a5c", ["p-15p-azul"], 89], ["Titânio preto", "#3b3b3c", ["p-15p-preto"], 90]]},
 {id:'14pm',ln:'14',sp:[["Tela", "6,7\" Super Retina XDR OLED, ProMotion 120 Hz, sempre ativa"], ["Chip", "A16 Bionic"], ["Câmeras traseiras", "48 MP principal, 12 MP ultra-angular, 12 MP teleobjetiva 3x"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 60 qps, ProRes"], ["Bateria", "até 29 h de reprodução de vídeo"], ["Material", "aço inoxidável"], ["Conector", "Lightning"], ["Resistência", "IP68"], ["Extra", "Dynamic Island"]],n:'iPhone 14 Pro Max',c:'seminovo',a:{cam:4,bat:5,leve:1,perf:3},sz:'g',d:'Tela de 6,7" e bateria que segura o dia inteiro.',gb:[[256,4499,4999]],cores:[["Preto-espacial", "#2b2b2d", ["p-14pm-preto", "a-14-preto"], 87], ["Dourado", "#f1e2c6", ["p-14pm-dourado"], 89]]},
 {id:'14p',ln:'14',sp:[["Tela", "6,1\" Super Retina XDR OLED, ProMotion 120 Hz, sempre ativa"], ["Chip", "A16 Bionic"], ["Câmeras traseiras", "48 MP principal, 12 MP ultra-angular, 12 MP teleobjetiva 3x"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 60 qps, ProRes"], ["Bateria", "até 23 h de reprodução de vídeo"], ["Material", "aço inoxidável"], ["Conector", "Lightning"], ["Resistência", "IP68"], ["Extra", "Dynamic Island"]],n:'iPhone 14 Pro',c:'seminovo',a:{cam:4,bat:3,leve:3,perf:3},sz:'n',d:'Dynamic Island e câmera de 48 MP.',gb:[[128,3899,4349]],cores:[["Roxo-profundo", "#4b3f5c", ["p-14p-roxo", "a-14-roxo", "a-14-camera", "a-14-hero"], 90], ["Prateado", "#e3e4e5", ["p-14p-prata"], 88]]},
 {id:'13p',ln:'13',sp:[["Tela", "6,1\" Super Retina XDR OLED, ProMotion 120 Hz"], ["Chip", "A15 Bionic"], ["Câmeras traseiras", "12 MP principal, 12 MP ultra-angular, 12 MP teleobjetiva 3x"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 60 qps, modo Cinema"], ["Bateria", "até 22 h de reprodução de vídeo"], ["Material", "aço inoxidável"], ["Conector", "Lightning"], ["Resistência", "IP68"], ["Segurança", "Face ID"]],n:'iPhone 13 Pro',c:'seminovo',a:{cam:3,bat:3,leve:3,perf:3},sz:'n',d:'Três câmeras e tela de 120 Hz. Ainda na caixa.',gb:[[128,3199,3599]],cores:[["Azul-sierra", "#9bb5ce", ["p-13p-azul", "a-13p-azul", "a-13p-camera"], 96], ["Grafite", "#54524f", ["p-13p-grafite"], 91]]},
 {id:'13',ln:'13',sp:[["Tela", "6,1\" Super Retina XDR OLED, 60 Hz"], ["Chip", "A15 Bionic"], ["Câmeras traseiras", "12 MP principal, 12 MP ultra-angular"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 60 qps, modo Cinema"], ["Bateria", "até 19 h de reprodução de vídeo"], ["Material", "alumínio"], ["Conector", "Lightning"], ["Resistência", "IP68"], ["Segurança", "Face ID"]],n:'iPhone 13',c:'seminovo',a:{cam:2,bat:3,leve:4,perf:2},sz:'n',d:'O básico bem feito, com câmera dupla e Face ID.',gb:[[128,2399,2699]],cores:[["Rosa", "#f5d9d5", ["p-13-rosa", "a-13-rosa"], 88], ["Meia-noite", "#232a31", ["p-13-meianoite"], 90], ["Azul", "#2f6c8f", ["p-13-azul"], 86]]},
 {id:'12pm',ln:'12',sp:[["Tela", "6,7\" Super Retina XDR OLED, 60 Hz"], ["Chip", "A14 Bionic"], ["Câmeras traseiras", "12 MP principal, 12 MP ultra-angular, 12 MP teleobjetiva 2,5x, scanner LiDAR"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 60 qps com Dolby Vision"], ["Bateria", "até 20 h de reprodução de vídeo"], ["Material", "aço inoxidável"], ["Conector", "Lightning"], ["Resistência", "IP68"], ["Extra", "MagSafe, 5G"]],n:'iPhone 12 Pro Max',c:'seminovo',a:{cam:3,bat:4,leve:1,perf:2},sz:'g',d:'Tela de 6,7", LiDAR e MagSafe por preço de entrada.',gb:[[128,2299,2599]],cores:[["Azul-pacífico", "#2f4f6f", ["p-12pm-azul", "a-12p-azul"], 86], ["Grafite", "#52514f", ["p-12pm-grafite"], 84]]},
 {id:'12p',ln:'12',sp:[["Tela", "6,1\" Super Retina XDR OLED, 60 Hz"], ["Chip", "A14 Bionic"], ["Câmeras traseiras", "12 MP principal, 12 MP ultra-angular, 12 MP teleobjetiva 2x, scanner LiDAR"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 60 qps com Dolby Vision"], ["Bateria", "até 17 h de reprodução de vídeo"], ["Material", "aço inoxidável"], ["Conector", "Lightning"], ["Resistência", "IP68"], ["Extra", "MagSafe, 5G"]],n:'iPhone 12 Pro',c:'seminovo',a:{cam:3,bat:3,leve:3,perf:2},sz:'n',d:'Três câmeras, LiDAR e acabamento em aço inoxidável.',gb:[[128,1999,2299]],cores:[["Dourado", "#f2e3c9", ["p-12p-dourado", "a-12p-dourado"], 85], ["Prateado", "#e3e4e5", ["p-12p-prata"], 87]]},
 {id:'12',ln:'12',sp:[["Tela", "6,1\" Super Retina XDR OLED, 60 Hz"], ["Chip", "A14 Bionic"], ["Câmeras traseiras", "12 MP principal, 12 MP ultra-angular"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 60 qps com Dolby Vision"], ["Bateria", "até 17 h de reprodução de vídeo"], ["Material", "alumínio"], ["Conector", "Lightning"], ["Resistência", "IP68"], ["Extra", "MagSafe, 5G"]],n:'iPhone 12',c:'seminovo',a:{cam:2,bat:3,leve:4,perf:2},sz:'n',d:'Tela OLED, 5G e MagSafe pelo menor preço.',gb:[[64,1399,1599]],cores:[["Azul", "#1f4fb0", ["p-12-azul", "a-12-azul", "a-12-duo"], 87], ["Preto", "#26272b", ["p-12-preto", "a-12-camera"], 85], ["Branco", "#f5f5f0", ["p-12-branco"], 89]]},
 {id:'11p',ln:'11',sp:[["Tela", "5,8\" Super Retina XDR OLED, 60 Hz"], ["Chip", "A13 Bionic"], ["Câmeras traseiras", "12 MP principal, 12 MP ultra-angular, 12 MP teleobjetiva 2x"], ["Câmera frontal", "12 MP"], ["Vídeo", "4K a 60 qps"], ["Bateria", "até 18 h de reprodução de vídeo"], ["Material", "aço inoxidável"], ["Conector", "Lightning"], ["Resistência", "IP68"], ["Segurança", "Face ID"]],n:'iPhone 11 Pro',c:'seminovo',a:{cam:2,bat:2,leve:4,perf:2},sz:'c',d:'Compacto, três câmeras, o mais em conta da loja.',gb:[[64,1499,1699]],cores:[["Verde-meia-noite", "#4e5851", ["p-11p-verde", "a-11p-verde", "a-11p-traseira"], 84], ["Cinza-espacial", "#535150", ["p-11p-cinza"], 82]]}
];
P.forEach(p=>p.g=p.cores[0][2]);
const S={id:'18p',ci:0,gi:0};
let dlgOpen=0;
const cur=()=>P.find(p=>p.id===S.id);
const bat=(p,ci=0)=>p.cores[ci][3];
const tag=p=>p.c==='lacrado'?'Lacrado':'Seminovo';
const msg=(p,ci,gi)=>{const[g,pix]=p.gb[gi];const b=bat(p,ci);return `Olá, LCA Store! Quero reservar o ${p.n} ${gbl(g).replace(' ','')} ${p.cores[ci][0]}, ${p.c}${b?`, bateria ${b}%`:''}, por ${brl(pix)} no Pix${p.gb[gi].de?' (oferta relâmpago)':''}. Está disponível?`};
/* promoção relâmpago: o banco.js troca o preço de um armazenamento e guarda o original em gb[i].de */
const pi=p=>p.promo?p.promo.i:0;
const riscado=(p,i=pi(p))=>p.gb[i].de?`<s class="de">${brl(p.gb[i].de[0])}</s>`:'';
const selo=p=>p.promo?`<span class="tg oferta" style="--promo:${p.promo.cor}">Oferta · <span data-fim="${p.promo.fim}"></span></span>`:'';
function restante(ms){
 const s=Math.max(0,Math.floor(ms/1000)),d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60),z=n=>String(n).padStart(2,'0');
 return d?`${d}d ${h}h`:h?`${h}h ${z(m)}min`:`${z(m)}:${z(s%60)}`;
}
// Só mexe no texto que mudou e para quando a aba está escondida: o contador não força o navegador a recalcular a página toda.
setInterval(()=>{if(document.hidden)return;document.querySelectorAll('[data-fim]').forEach(e=>{const t=restante(+e.dataset.fim-Date.now());if(e.textContent!==t)e.textContent=t})},1000);
['navwa','sheetWa','closeWa','ftWa','mbarWa'].forEach(i=>$(i).href=wa('Olá, LCA Store! Vim pelo site e queria tirar uma dúvida.'));

/* menu do celular */
const burger=$('burger'),sheet=$('sheet');
function menu(open){burger.setAttribute('aria-expanded',open);sheet.classList.toggle('open',open);sheet.setAttribute('aria-hidden',!open);document.body.style.overflow=open?'hidden':'';
 if(open&&G())gsap.from('#sheet a',{y:24,opacity:0,duration:.6,ease:'expo.out',stagger:.04});
 if(lenis)open?lenis.stop():lenis.start()}
burger.addEventListener('click',()=>menu(burger.getAttribute('aria-expanded')!=='true'));
sheet.addEventListener('click',e=>{if(e.target.closest('a'))menu(false)});

/* vitrine por modelo */
let SF='todos';
function shelf(){
 $('shelf').innerHTML=P.filter(p=>SF==='todos'||p.c===SF).map(p=>`<button data-go="${p.id}"><div class="th"><img src="${tm(p.g[0])}" alt="" loading="lazy" decoding="async"></div>${p.promo?selo(p):`<span class="tg${p.c==='seminovo'?' s':''}">${p.novo?'Novo · ':''}${tag(p)}</span>`}<b>${p.n}</b><span class="pr">${p.promo?riscado(p)+brl(p.gb[pi(p)][1]):'a partir de '+brl(p.gb[0][1])}</span></button>`).join('');
 if(calmo)return;
 $('shelf').scrollLeft=0;
 if(G())gsap.from('#shelf button',{y:20,opacity:0,duration:.6,ease:'expo.out',stagger:.035,clearProps:'transform,opacity'});
}
function segBind(id,fn){$(id).addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;$(id).querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));fn(b.dataset.c)})}
segBind('shSeg',v=>{SF=v;shelf()});

/* catálogo */
let F='todos';
let FL='todas';
function colLines(){const ls=[...new Set(P.filter(p=>F==='todos'||p.c===F).map(p=>p.ln))];if(FL!=='todas'&&!ls.includes(FL))FL='todas';
 $('colLines').innerHTML=['todas',...ls].map(l=>`<button data-l="${l}" aria-pressed="${l===FL}">${l==='todas'?'Todas as linhas':(l==='Air'?'iPhone Air':'iPhone '+l)}</button>`).join('')}
function grid(){
 colLines();
 $('grid').innerHTML=P.filter(p=>(F==='todos'||p.c===F)&&(FL==='todas'||p.ln===FL)).map(p=>`<article class="card">
  <div class="shot" data-go="${p.id}" role="button" tabindex="0" aria-label="Montar ${p.n}"><img src="${img(p.g[0])}" alt="${p.n}" loading="lazy" decoding="async"><div class="gd" role="group" aria-label="Fotos do ${p.n}">${gdots(p.g)}</div>${p.promo?selo(p):`<span class="tg${p.novo?' n':''}">${p.novo?'Novo · ':''}${tag(p)}</span>`}</div>
  <div class="bd"><div class="dots" role="group" aria-label="Cores">${p.cores.map(([n,h],i)=>`<button data-ci="${i}" style="--c:${h}" title="${n}" aria-label="${n}" aria-pressed="${i===0}"></button>`).join('')}<span class="cn">${p.cores[0][0]}</span></div>
  <h3>${p.n}</h3><p class="d">${p.d}</p>
  <p class="pr num"><b>${riscado(p)}${brl(p.gb[pi(p)][1])}</b><span>${p.promo?gbl(p.gb[pi(p)][0])+' · ':''}no Pix ou 12x de ${brl2(p.gb[pi(p)][2]/12)}</span></p>
  <div class="ac"><a class="pill" href="${wa(msg(p,0,pi(p)))}" target="_blank" rel="noopener"><svg><use href="#wa"/></svg>Reservar</a><button class="more" data-spec="${p.id}">Especificações</button></div></div>
 </article>`).join('');
 arrows();if(calmo)return;$('grid').scrollLeft=0;
 if(G())gsap.from('#grid .card',{y:36,opacity:0,duration:.8,ease:'expo.out',stagger:.06,clearProps:'transform,opacity'});
}
segBind('colSeg',v=>{F=v;grid()});
$('colLines').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;FL=b.dataset.l;grid()});
$('grid').addEventListener('click',e=>{const c=e.target.closest('.dots button');if(c){e.stopPropagation();cardColor(c.closest('.card'),+c.dataset.ci);return}
 const d=e.target.closest('.gd button');if(d){e.preventDefault();e.stopPropagation();cardPhoto(d.closest('.shot'),+d.dataset.gi);return}
 const b=e.target.closest('[data-spec]');if(b){e.stopPropagation();showSpec(b.dataset.spec,b.closest('.card').querySelector('.shot')._ci||0)}});
/* galeria do card: pontos no toque, deslizar o mouse troca a foto */
function xfade(box,base,src){if(base.dataset.src===src)return;base.dataset.src=src;
 box.querySelectorAll('img.xf').forEach(x=>x.remove());
 const nx=new Image();nx.className='xf';nx.alt='';nx.decoding='async';nx.src=src;
 (nx.decode?nx.decode():Promise.resolve()).catch(()=>{}).then(()=>{if(base.dataset.src!==src)return;base.after(nx);
  requestAnimationFrame(()=>{nx.classList.add('on');setTimeout(()=>{if(base.dataset.src===src){base.src=src;nx.remove()}},380)})})}
const gdots=g=>g.length>1?g.map((k,i)=>`<button data-gi="${i}" aria-label="Foto ${i+1} de ${g.length}" aria-pressed="${i===0}"></button>`).join(''):'';
const cardPh=(sh,p)=>p.cores[sh._ci||0][2];
function cardColor(card,ci){const sh=card.querySelector('.shot'),p=P.find(x=>x.id===sh.dataset.go);if(!p||!p.cores[ci])return;
 sh._ci=ci;sh._gi=0;card.querySelectorAll('.dots button').forEach((x,k)=>x.setAttribute('aria-pressed',k===ci));
 card.querySelector('.dots .cn').textContent=p.cores[ci][0];sh.querySelector('.gd').innerHTML=gdots(p.cores[ci][2]);
 const a=card.querySelector('.ac .pill');if(a)a.href=wa(msg(p,ci,0));
 xfade(sh,sh.querySelector('img'),img(p.cores[ci][2][0]))}
function cardPhoto(shot,i){const p=P.find(x=>x.id===shot.dataset.go);if(!p||!cardPh(shot,p)[i])return;
 shot.querySelectorAll('.gd button').forEach((x,k)=>x.setAttribute('aria-pressed',k===i));
 xfade(shot,shot.querySelector('img'),img(cardPh(shot,p)[i]))}
$('grid').addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;const sh=e.target.closest('.shot');if(!sh)return;
 const p=P.find(x=>x.id===sh.dataset.go);if(!p)return;const g=cardPh(sh,p);if(g.length<2)return;const r=sh.getBoundingClientRect();
 const i=Math.min(g.length-1,Math.max(0,Math.floor((e.clientX-r.left)/r.width*g.length)));
 if(sh._gi!==i){sh._gi=i;cardPhoto(sh,i)}});
$('grid').addEventListener('pointerout',e=>{const sh=e.target.closest('.shot');if(!sh||sh.contains(e.relatedTarget))return;if(sh._gi){sh._gi=0;cardPhoto(sh,0)}});
function arrows(){document.querySelectorAll('.arrows').forEach(a=>{const t=$(a.dataset.for),[p,n]=a.querySelectorAll('button');p.disabled=t.scrollLeft<8;n.disabled=t.scrollLeft+t.clientWidth>=t.scrollWidth-8})}
document.querySelectorAll('.arrows').forEach(a=>{const t=$(a.dataset.for);t.addEventListener('scroll',arrows,{passive:true});a.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const c=t.firstElementChild;t.scrollBy({left:+b.dataset.d*(c.offsetWidth+20),behavior:reduce?'auto':'smooth'})})});
addEventListener('resize',arrows);
function setFilter(v){F=v;$('colSeg').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x.dataset.c===v));grid();scrollToEl($('catalogo'))}
document.querySelectorAll('[data-filter]').forEach(b=>b.addEventListener('click',()=>setFilter(b.dataset.filter)));
$('grid').addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.dataset.go)goBuild(e.target.dataset.go)});

/* configurador */
let OC='lacrado',OL='todas';
const linesOf=c=>[...new Set(P.filter(x=>x.c===c).map(x=>x.ln))];
function renderModels(){
 const ls=linesOf(OC);if(OL!=='todas'&&!ls.includes(OL))OL='todas';
 $('oCond').querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.c===OC));
 $('oLines').innerHTML=ls.length>1?['todas',...ls].map(l=>`<button data-l="${l}" aria-pressed="${l===OL}">${l==='todas'?'Todas':(l==='Air'?'Air':'iPhone '+l)}</button>`).join(''):'';
 $('oModels').innerHTML=P.filter(x=>x.c===OC&&(OL==='todas'||x.ln===OL)).map(x=>`<button data-id="${x.id}" aria-pressed="${x.id===S.id}"><img src="${tm(x.g[0])}" alt="" decoding="async"><span><b>${x.n}</b><small>${x.c==='lacrado'?'Lacrado':'Seminovo'}${bat(x)?' · bateria '+bat(x)+'%':''}</small></span><span class="pr num"><small>${x.promo?'oferta':'a partir de'}</small>${riscado(x)}${brl(x.gb[pi(x)][1])}</span></button>`).join('');
}
function opts(swap){
 const p=cur(),[g,pix,par]=p.gb[S.gi],cor=p.cores[S.ci],b=bat(p,S.ci);
 $('oBadge').textContent=p.gb[S.gi].de?'Oferta relâmpago':p.novo?'Novo · lacrado':p.c==='lacrado'?'Lacrado':'Seminovo revisado';
 $('oBadge').className='tg'+(p.c==='seminovo'?' s':'')+(p.gb[S.gi].de?' oferta':'');if(p.promo)$('oBadge').style.setProperty('--promo',p.promo.cor);
 $('oName').textContent=p.n;$('oLead').textContent=p.d;
 OC=p.c;renderModels();
 $('oColHint').textContent=p.c==='lacrado'?'Escolha a cor.':(p.cores.length>1?'Escolha a unidade.':'Unidade disponível.');
 $('oSw').innerHTML=p.cores.map(([n,h],i)=>`<button role="radio" style="--c:${h}" data-name="${n}" aria-label="${n}" aria-pressed="${i===S.ci}" aria-checked="${i===S.ci}" data-i="${i}"><i></i></button>`).join('');
 $('oColor').innerHTML=`<b>${cor[0]}</b>${cor[3]?`<span>· bateria ${cor[3]}%</span>`:''}`;
 $('oGbWrap').style.display=p.gb.length>1?'':'none';
 $('oGb').innerHTML=p.gb.map(([g,px],i)=>`<button aria-pressed="${i===S.gi}" data-i="${i}">${gbl(g)}<small>${brl(px)}</small></button>`).join('');
 $('oBatWrap').style.display=b?'':'none';
 if(b){$('oBat').textContent=b+'%';$('oBatBar').style.width=b+'%'}
 $('oPix').innerHTML=riscado(p,S.gi)+brl(pix);$('oPar').textContent=`ou 12x de ${brl2(par/12)}`;
 $('oWa').href=wa(msg(p,S.ci,S.gi));
 $('stCap').textContent=`${p.n} · ${cor[0]}`;$('stDot').style.background=cor[1];
 showImg(img(cor[2][0]),`${p.n} ${cor[0]}`,swap);stThumbs(cor[2][0]);
}
function stThumbs(on){const p=cur(),ks=p.cores[S.ci][2];
 $('stTh').innerHTML=ks.length>1?ks.map(k=>`<button data-k="${k}" aria-pressed="${k===on}" aria-label="Ver foto"><img src="${tm(k)}" alt="" decoding="async"></button>`).join(''):''}
$('stTh').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;$('stTh').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));showImg(img(b.dataset.k),cur().n,true)});
let curSrc='',swapTok=0;
function showImg(src,alt,anim){
 const stage=$('stage'),im=$('stImg');
 if(src===curSrc)return;curSrc=src;const tok=++swapTok;
 stage.querySelectorAll('img.nx').forEach(x=>{window.gsap&&gsap.killTweensOf(x);x.remove()});
 if(!anim||!G()){im.src=src;im.alt=alt;return}
 const nx=new Image();nx.className='nx';nx.alt=alt;nx.src=src;
 (nx.decode?nx.decode():Promise.resolve()).catch(()=>{}).then(()=>{
  if(tok!==swapTok)return;
  stage.insertBefore(nx,stage.querySelector('.cap'));
  gsap.fromTo(nx,{opacity:0,scale:1.05},{opacity:1,scale:1,duration:.7,ease:'expo.out',onComplete:()=>{
   if(tok!==swapTok)return;im.src=src;im.alt=alt;(im.decode?im.decode():Promise.resolve()).catch(()=>{}).then(()=>{if(tok===swapTok)nx.remove()})}});
 });
}
function setColor(i){
 const p=cur();S.ci=i;const cor=p.cores[i],b=bat(p,i);
 $('oSw').querySelectorAll('button').forEach((x,k)=>x.setAttribute('aria-pressed',k===i));
 $('oColor').innerHTML=`<b>${cor[0]}</b>${cor[3]?`<span>· bateria ${cor[3]}%</span>`:''}`;
 if(b){$('oBat').textContent=b+'%';$('oBatBar').style.width=b+'%'}
 $('oWa').href=wa(msg(p,S.ci,S.gi));
 $('stCap').textContent=`${p.n} · ${cor[0]}`;$('stDot').style.background=cor[1];
 showImg(img(cor[2][0]),`${p.n} ${cor[0]}`,true);stThumbs(cor[2][0]);
 if(G())gsap.from('#oColor',{y:6,opacity:0,duration:.35,ease:'power3.out'});
}
function pick(id,ci=0){S.id=id;S.ci=ci;S.gi=pi(P.find(x=>x.id===id));opts(true)}
function scrollToEl(t){lenis?lenis.scrollTo(t,{offset:-60,duration:1.3}):t.scrollIntoView({behavior:reduce?'auto':'smooth'})}
const goBuild=(id,ci=0)=>{pick(id,ci);scrollToEl($('monte'))};
document.addEventListener('click',e=>{const b=e.target.closest('[data-go]');if(b){e.preventDefault();goBuild(b.dataset.go,b._ci||0)}});
$('oModels').addEventListener('click',e=>{const b=e.target.closest('button');if(b)pick(b.dataset.id)});
$('oCond').addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.dataset.c===OC)return;OC=b.dataset.c;OL='todas';pick(P.find(x=>x.c===OC).id)});
$('oLines').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;OL=b.dataset.l;renderModels();
 const first=P.find(x=>x.c===OC&&(OL==='todas'||x.ln===OL));if(first&&cur().ln!==OL&&OL!=='todas')pick(first.id);if(G())gsap.from('#oModels button',{y:10,opacity:0,duration:.4,stagger:.04,ease:'power3.out'})});
function specColor(p,ci,first){const g=p.cores[ci][2],si=$('specImg');
 if(first){si.dataset.src=img(g[0]);si.src=img(g[0]);$('specV').querySelectorAll('img.xf').forEach(x=>x.remove())}else xfade($('specV'),si,img(g[0]));
 si.alt=p.n+' '+p.cores[ci][0];$('specCor').textContent=p.cores[ci][0]+(p.cores[ci][3]?' · bateria '+p.cores[ci][3]+'%':'');
 $('specSw').querySelectorAll('button').forEach((x,k)=>x.setAttribute('aria-pressed',k===ci));
 $('specTh').innerHTML=g.length>1?g.map((k,i)=>`<button data-k="${k}" aria-label="Foto ${i+1} de ${g.length}" aria-pressed="${i===0}"><img src="${tm(k)}" alt="" decoding="async"></button>`).join(''):'';
 $('specWa').href=wa(msg(p,ci,0))}
function showSpec(id,ci=0){const p=P.find(x=>x.id===id);$('specT').textContent=p.n;$('spec').dataset.id=id;
 $('specSw').innerHTML=p.cores.map(([n,h],i)=>`<button data-ci="${i}" style="--c:${h}" title="${n}" aria-label="${n}"></button>`).join('');
 specColor(p,ci,true);
 $('spec').querySelector('.db').scrollTop=0;
 $('specTag').textContent=(p.novo?'Novo · ':'')+(p.c==='lacrado'?'Lacrado':'Seminovo');$('specTag').className='tg'+(p.c==='seminovo'?' s':'');
 $('specD').textContent=p.d;$('specP').textContent='a partir de '+brl(p.gb[0][1])+' no Pix';
 $('specL').innerHTML=p.sp.map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join('')+`<dt>Armazenamento</dt><dd>${p.gb.map(g=>gbl(g[0])).join(', ')}</dd><dt>Cores</dt><dd>${p.cores.map(c=>c[0]+(c[3]?' (bateria '+c[3]+'%)':'')).join(', ')}</dd>`;
 $('spec').showModal()}
$('oSpec').addEventListener('click',()=>showSpec(S.id,S.ci));
$('spec').addEventListener('click',e=>{if(e.target===$('spec'))$('spec').close()});
$('specSw').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;specColor(P.find(x=>x.id===$('spec').dataset.id),+b.dataset.ci)});
$('specTh').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;$('specTh').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));xfade($('specV'),$('specImg'),img(b.dataset.k))});
$('oSw').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;const i=+b.dataset.i;if(i===S.ci)return;setColor(i)});
$('oGb').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;S.gi=+b.dataset.i;opts();if(G())gsap.from('#oPix',{y:8,opacity:0,duration:.4,ease:'power3.out'})});
opts();

/* quiz passo a passo */
const IC={
 sun:'<path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4"/><circle cx="12" cy="12" r="4"/>',
 clock:'<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
 fire:'<path d="M12 21c4 0 6-2.7 6-6 0-4-3-6-4-9-1 2-3 3-3 5-1-1-2-2-2-3-2 2-3 4-3 7 0 3.3 2 6 6 6z"/>',
 cam:'<rect x="3" y="6" width="18" height="14" rx="3"/><circle cx="12" cy="13" r="3.5"/><path d="M8 6l1.5-2h5L16 6"/>',
 bat:'<rect x="3" y="8" width="16" height="9" rx="2"/><path d="M21 11v3M6 11v3M9 11v3"/>',
 big:'<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 19h4"/>',
 fe:'<path d="M20 4C10 4 4 10 4 20c4-6 8-8 12-8M4 20l6-6"/>',
 game:'<rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 10v5M4.5 12.5h5M16 11h.01M18 14h.01"/>',
 heart:'<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>',
 home:'<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/>',
 brief:'<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2"/>',
 none:'<circle cx="12" cy="12" r="8"/><path d="M8 12h8"/>',
 coin:'<circle cx="12" cy="12" r="8"/><path d="M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5M12 6.5v1.5M12 16v1.5"/>',
 star:'<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
 box:'<path d="M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10"/>',
 leaf:'<path d="M5 19c0-8 6-14 15-14 0 9-6 15-14 15M5 19l7-7"/>',
 eq:'<path d="M5 9h14M5 15h14"/>'
};
const QQ=[
 {k:'tempo',t:'Quanto tempo por dia você passa no celular?',h:'Seja sincero, ninguém está olhando.',o:[['pouco','Pouco','até 2 horas','sun'],['medio','Um tempo bom','de 2 a 5 horas','clock'],['muito','Muito','mais de 5 horas','fire']]},
 {k:'prior',multi:1,t:'O que não pode faltar no seu próximo iPhone?',h:'Pode escolher mais de uma.',o:[['cam','Câmera incrível','fotos e vídeos','cam'],['bat','Bateria que dura','chegar ao fim do dia','bat'],['tela','Tela grande','vídeos e séries','big'],['leve','Leveza','esquecer que está no bolso','fe'],['perf','Desempenho','jogos e apps pesados','game']]},
 {k:'fotos',t:'Para onde vão as suas fotos?',h:'Isso diz muito sobre a câmera que você precisa.',o:[['social','Instagram e TikTok','posto quase todo dia','heart'],['familia','Álbum da família','momentos e viagens','home'],['trab','Trabalho','produto, clientes, documentos','brief'],['nada','Quase não tiro foto','câmera é detalhe','none']]},
 {k:'grana',t:'Quanto você quer investir?',h:'No Pix. Dá para parcelar em 12x sem juros.',o:[['2500','Até R$ 2.500','o melhor custo','coin'],['4500','Até R$ 4.500','equilíbrio','coin'],['7000','Até R$ 7.000','um Pro recente','coin'],['99999','Quero o melhor','sem limite','star']]},
 {k:'cond',t:'Lacrado ou seminovo?',h:'Os dois saem daqui com garantia e nota fiscal.',o:[['lacrado','Lacrado','primeira mão, na caixa','box'],['seminovo','Seminovo revisado','mais iPhone pelo preço','leaf'],['x','Tanto faz','quero o melhor negócio','eq']]}
];
const QA={};let qi=-1;
function qset(k,v){const q=QQ.find(q=>q.k===k);if(q.multi){QA[k]=QA[k]||new Set();QA[k].has(v)?QA[k].delete(v):QA[k].add(v)}else QA[k]=v}
function qscore(p){
 const pr=p.gb[0][1],max=+QA.grana||99999,why=[];let s=0;const a=p.a;
 if(pr<=max){s+=30;why.push('Cabe no orçamento')}else s-=Math.min(90,(pr-max)/max*150);
 const pri=QA.prior||new Set();
 if(pri.has('cam')){s+=a.cam*6;if(a.cam>=4)why.push('Câmera de nível Pro')}
 if(pri.has('bat')){s+=a.bat*6;if(a.bat>=4)why.push('Bateria de sobra')}
 if(pri.has('tela')){s+=p.sz==='g'?24:p.sz==='n'?8:-6;if(p.sz==='g')why.push('Tela grande')}
 if(pri.has('leve')){s+=a.leve*6;if(a.leve>=4)why.push('Leve no bolso')}
 if(pri.has('perf')){s+=a.perf*6;if(a.perf>=4)why.push('Roda tudo liso')}
 s+=({pouco:0,medio:a.bat*2,muito:a.bat*4})[QA.tempo]||0;
 s+=a.cam*({social:4,familia:2,trab:3,nada:0}[QA.fotos]||0);
 if(QA.fotos==='social'&&a.cam>=4)why.push('Fotos prontas para postar');
 if(QA.cond&&QA.cond!=='x'){s+=p.c===QA.cond?20:-30}
 s+=Math.min(pr,max)/Math.min(max,15000)*8;
 const b=bat(p);if(b)why.push(`Bateria em ${b}%`);
 return {p,s,why:[...new Set(why)]};
}
function qrender(){
 const box=$('qs');
 if(qi<0){
  box.innerHTML=`<div class="qintro"><div><h3>Descubra seu iPhone em 30 segundos.</h3><p class="qh">Responda cinco perguntas e veja qual aparelho do catálogo combina com o seu jeito de usar.</p><ul><li>Sem cadastro</li><li>Resultado na hora</li><li>Pode refazer quantas vezes quiser</li></ul><button class="pill light qnext" id="qgo">Começar o quiz</button></div><div class="stack"><img src="img/q-14p-roxo.webp" alt=""><img src="img/q-17p-laranja.webp" alt=""><img src="img/q-15p-azul.webp" alt=""></div></div>`;
  $('qgo').onclick=()=>{qi=0;qanim()};return}
 if(qi>=QQ.length){qresult(box);return}
 const q=QQ[qi],sel=QA[q.k];
 box.innerHTML=`<div class="qtop"><button class="qback" id="qback">‹ ${qi?'Voltar':'Início'}</button><div class="qbar"><i style="width:${qi/QQ.length*100}%"></i></div><span class="num">${qi+1} de ${QQ.length}</span></div>
  <h3>${q.t}</h3><p class="qh">${q.h}</p>
  <div class="qo">${q.o.map(([v,l,s,ic])=>`<button data-v="${v}" aria-pressed="${q.multi?!!(sel&&sel.has(v)):sel===v}"><span class="ic"><svg viewBox="0 0 24 24">${IC[ic]}</svg></span><span>${l}<small>${s}</small></span></button>`).join('')}</div>
  ${q.multi?`<button class="pill light qnext" id="qnext" ${sel&&sel.size?'':'disabled'}>Continuar</button>`:''}`;
 requestAnimationFrame(()=>requestAnimationFrame(()=>{const bar=box.querySelector('.qbar i');if(bar)bar.style.width=((qi+1)/QQ.length*100)+'%'}));
 $('qback').onclick=()=>{qi--;qanim(-1)};
 box.querySelectorAll('.qo button').forEach(b=>b.onclick=()=>{
  qset(q.k,b.dataset.v);
  if(q.multi){b.setAttribute('aria-pressed',QA[q.k].has(b.dataset.v));$('qnext').disabled=!QA[q.k].size;if(G())gsap.fromTo(b.querySelector('.ic'),{scale:.75},{scale:1,duration:.7,ease:'elastic.out(1,.45)'})}
  else{box.querySelectorAll('.qo button').forEach(x=>x.setAttribute('aria-pressed',x===b));if(G())gsap.fromTo(b.querySelector('.ic'),{scale:.75},{scale:1,duration:.5,ease:'elastic.out(1,.45)'});setTimeout(()=>{qi++;qanim()},300)}
 });
 if(q.multi)$('qnext').onclick=()=>{qi++;qanim()};
}
function qanim(dir=1){
 const box=$('qs');
 if(!G()){qrender();return}
 gsap.to(box.children,{x:-30*dir,opacity:0,duration:.2,ease:'power2.in',onComplete:()=>{qrender();gsap.from(box.querySelectorAll('h3,.qh,.qo button,.qnext,.qintro>*'),{x:30*dir,opacity:0,duration:.6,ease:'expo.out',stagger:.04,clearProps:'transform,opacity'})}});
}
function qresult(box){
 box.innerHTML=`<div class="qload"><div class="ring"></div><ul><li>Cruzando com o seu orçamento</li><li>Pesando câmera, bateria e tela</li><li>Escolhendo o seu match</li></ul></div>`;
 const li=box.querySelectorAll('li');li.forEach((l,i)=>setTimeout(()=>l.classList.add('ok'),300+i*380));
 setTimeout(()=>{
  const r=P.map(qscore).sort((a,b)=>b.s-a.s),top=r[0],mx=top.s,mn=r[r.length-1].s;
  const pct=x=>Math.round(68+30*((x.s-mn)/Math.max(1,mx-mn)));
  const p=top.p;
  box.innerHTML=`<div class="qtop"><button class="qback" id="qre">↺ Refazer</button><div class="qbar"><i style="width:100%"></i></div><span>Resultado</span></div>
  <div class="qres"><div class="big"><img src="${img(p.g[0])}" alt="${p.n}"></div><div>
   <div class="m"><b class="num" id="qpct">0</b>% de match</div><h4>Seu iPhone é o ${p.n}.</h4>
   <div class="why">${top.why.slice(0,4).map(w=>`<em>${w}</em>`).join('')}</div>
   <p class="price"><b>${brl(p.gb[0][1])}</b> no Pix ou 12x de ${brl2(p.gb[0][2]/12)} · ${tag(p).toLowerCase()}</p>
   <div class="ac"><a class="pill light" href="${wa(msg(p,0,0)+' (resultado do quiz)')}" target="_blank" rel="noopener"><svg><use href="#wa"/></svg>Quero esse</a><button class="more" data-go="${p.id}">Ver detalhes</button></div>
   <div class="alts">${r.slice(1,3).map(x=>`<button data-go="${x.p.id}"><img src="${tm(x.p.g[0])}" alt=""><span><b>${x.p.n}</b><span>${pct(x)}% de match</span></span></button>`).join('')}</div>
  </div></div>`;
  $('qre').onclick=()=>{for(const k in QA)delete QA[k];qi=0;qanim(-1)};
  const t={v:0},el=$('qpct');
  if(G()){gsap.from(box.querySelectorAll('.qres>*'),{y:30,opacity:0,duration:.9,ease:'expo.out',stagger:.1});gsap.to(t,{v:pct(top),duration:1.4,ease:'power3.out',onUpdate:()=>el.textContent=Math.round(t.v)})}else el.textContent=pct(top);
 },reduce?200:1600);
}
qrender();

/* avaliador do usado */
const U=[['iPhone 16 Pro Max',4600],['iPhone 16 Pro',4000],['iPhone 16',3000],['iPhone 15 Pro Max',3700],['iPhone 15 Pro',3100],['iPhone 15',2400],['iPhone 14 Pro Max',2900],['iPhone 14 Pro',2500],['iPhone 14',1800],['iPhone 13 Pro Max',2100],['iPhone 13 Pro',1800],['iPhone 13',1450],['iPhone 12',1050],['iPhone 11',750]];
$('uM').innerHTML=U.map(([n],i)=>`<option value="${i}"${i===11?' selected':''}>${n}</option>`).join('');
const opcoesDeTroca=()=>{$('uT').innerHTML=P.map(p=>`<option value="${p.id}">${p.n} · ${brl(p.gb[0][1])}</option>`).join('')};
opcoesDeTroca();
const st={s:0};
function trade(){
 const[n,base]=U[+$('uM').value],gb=[1,1.08,1.15][+$('uG').value],b=+$('uB').value;
 const v=base*gb*(b>=90?1:b>=85?.95:b>=80?.9:.8)*[1,.9,.65][st.s],lo=Math.round(v*.93/50)*50,hi=Math.round(v*1.05/50)*50;
 $('uBv').textContent=b+'%';$('uV').textContent=`${brl(lo)} a ${brl(hi)}`;
 const t=P.find(p=>p.id===$('uT').value),pix=t.gb[0][1];
 $('uP').textContent=brl(pix);$('uA').textContent='− '+brl(hi);$('uR').textContent=brl(Math.max(0,pix-hi));
 $('uWa').href=wa(`Olá, LCA Store! Quero dar meu ${n} (${$('uG').selectedOptions[0].text}, bateria ${b}%, ${['sem marcas','com marcas leves','com tela ou traseira trincada'][st.s]}) de entrada no ${t.n}. O site estimou ${brl(lo)} a ${brl(hi)}. Podemos agendar a avaliação?`);
}
['uM','uG','uB','uT'].forEach(i=>$(i).addEventListener('input',trade));
$('uS').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;st.s=+b.dataset.v;$('uS').querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed',x===b));trade()});
$('uT').value='15p';trade();

/* avaliações */
const R=[
 ['Juliana Martins','Centro, Itaguaí','iPhone 15 Pro',5,'Comprei o 15 Pro e veio com 92% de bateria, igualzinho ao print que me mandaram antes. Chegou no mesmo dia, umas 4 da tarde.'],
 ['Rafael Oliveira','Seropédica','iPhone 14 Pro Max',5,'Tinha medo de comprar seminovo pela internet. Me mandaram vídeo do aparelho ligando e explicaram a garantia direitinho antes de eu pagar.'],
 ['Camila Souza','Brisamar, Itaguaí','iPhone 13 Pro',5,'Dei meu 11 de entrada e paguei a diferença no pix. A avaliação levou uns 10 minutos.'],
 ['Thiago Ramos','Santa Cruz, Rio de Janeiro','iPhone 13',4,'atendimento muito bom e preço melhor que em loja de shopping. no sábado demoraram um pouco pra responder, mas resolveram'],
 ['Fernanda Lima','Coroa Grande, Itaguaí','iPhone 13',5,'Foi presente pro meu filho. Veio com nota fiscal, película aplicada e capinha. Ele amou.'],
 ['Bruno Carvalho','Mangaratiba','iPhone 17 Pro',5,'Segundo iPhone que compro com eles. Lacrado, com nota, parcelei em 12x sem juros.'],
 ['Patrícia Gomes','Engenho, Itaguaí','iPhone 14 Pro',5,'Quase comprei num marketplace por 300 reais a menos. Ainda bem que não. Aqui a bateria vem medida e tem garantia.'],
 ['Diego Ferreira','Campo Grande, Rio de Janeiro','iPhone 15 Pro',5,'Moro em Campo Grande e o motoboy entregou no dia seguinte. Aparelho sem um risco.'],
 ['Larissa Teixeira','Vila Margarida, Itaguaí','iPhone Air',5,'fiz o quiz do site meio sem compromisso e ele indicou o Air. era exatamente o que eu queria, leve e com bateria boa'],
 ['Marcelo Andrade','Paracambi','iPhone 14 Pro Max',5,'Fui retirar pessoalmente e testei tudo com calma. Ninguém me apressou, e ainda me ajudaram a passar os dados do celular antigo.'],
 ['Aline Rocha','Chaperó, Itaguaí','iPhone 13',5,'Pedi de manhã, de tarde já estava com ele.'],
 ['Gustavo Nunes','Itacuruçá, Mangaratiba','iPhone 15 Pro',5,'Mandaram foto de todos os lados antes de eu fechar. Preço justo.']
];
const COL=['#8a5a1c','#2f7a4f','#3b5b8a','#7a3b5b','#5b5b5f','#a0522d','#2f5f6f','#6b4f8a'];
const ini=n=>n.split(' ').map(w=>w[0]).slice(0,2).join('');
const rcard=([n,c,m,s,t],i)=>`<article class="rv"><header><span class="av" style="background:${COL[i%COL.length]}">${ini(n)}</span><div><b>${n}</b><small>${c}</small></div></header><div class="stars" aria-label="${s} de 5 estrelas" style="margin-top:12px">${'★'.repeat(s)}<span style="color:#d2d2d7">${'★'.repeat(5-s)}</span></div><p>${t}</p><div class="bought">Comprou: ${m}</div></article>`;
const half=R.length/2,ra=R.slice(0,half),rb=R.slice(half);
$('mq1').innerHTML=[...ra,...ra,...ra].map((r,i)=>rcard(r,i)).join('');
$('mq2').innerHTML=[...rb,...rb,...rb].map((r,i)=>rcard(r,i+3)).join('');
// rolagem contínua: nunca para, no hover só desacelera
function marquee(el,dir){
 if(reduce){el.parentElement.style.overflowX='auto';return}
 let third=el.scrollWidth/3,x=dir>0?0:-third,speed=36,target=36,last=0,vis=false,raf=0;
 addEventListener('resize',()=>{third=el.scrollWidth/3});
 el.addEventListener('pointerenter',e=>{if(e.pointerType==='mouse')target=9});el.addEventListener('pointerleave',()=>target=36);
 function tick(t){raf=0;if(!vis||dlgOpen||document.hidden){return}
  const dt=last?Math.min(.05,Math.max(0,(t-last)/1000)):0;last=t;speed+=(target-speed)*.08;x-=dir*speed*dt;
  if(x<=-third*2)x+=third;if(x>=0)x-=third;el.style.transform=`translate3d(${x}px,0,0)`;raf=requestAnimationFrame(tick)}
 const go=()=>{if(!raf&&vis&&!dlgOpen&&!document.hidden){last=0;raf=requestAnimationFrame(tick)}};
 new IntersectionObserver(([en])=>{vis=en.isIntersecting;go()},{rootMargin:'100px'}).observe(el.parentElement);
 setInterval(go,500);document.addEventListener('visibilitychange',go);
}
marquee($('mq1'),1);marquee($('mq2'),-1);

/* fichas: pausa a rolagem da página enquanto abertas */
/* Sem mexer no overflow do <html>: tirar a barra de rolagem muda a largura da página,
   dispara resize e o ScrollTrigger recalcula todos os pins (era isso que travava). */
/* Vidro estilo Liquid Glass: mapa de deslocamento gerado por código (refração nas bordas)
   aplicado via backdrop-filter:url() no Chromium; nos outros navegadores fica o vidro fosco. */
(function(){
 const chips=[...document.querySelectorAll('.trust>div')];if(!chips.length)return;
 const ua=navigator.userAgent,canSVG=/Chrome\/|Chromium\//.test(ua)&&!/CriOS|FxiOS|EdgiOS/.test(ua)&&!reduce&&!matchMedia('(prefers-reduced-transparency: reduce)').matches;
 const NS='http://www.w3.org/2000/svg';let svg;
 function sdf(px,py,hw,hh,r){const qx=Math.abs(px)-hw+r,qy=Math.abs(py)-hh+r;return Math.min(Math.max(qx,qy),0)+Math.hypot(Math.max(qx,0),Math.max(qy,0))-r}
 function build(el,k){const w=Math.round(el.offsetWidth),h=Math.round(el.offsetHeight);if(!w||!h)return;
  if(el._lg===w+'x'+h)return;el._lg=w+'x'+h;
  const r=Math.min(parseFloat(getComputedStyle(el).borderTopLeftRadius)||h/2,h/2),band=Math.min(22,h*.5),cv=document.createElement('canvas');cv.width=w;cv.height=h;
  const ctx=cv.getContext('2d'),img=ctx.createImageData(w,h),d=img.data,M=band*1.25;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){const px=x+.5-w/2,py=y+.5-h/2,dist=sdf(px,py,w/2,h/2,r);
   let dx=0,dy=0;if(dist<0&&-dist<band){const nx=sdf(px+1,py,w/2,h/2,r)-sdf(px-1,py,w/2,h/2,r),ny=sdf(px,py+1,w/2,h/2,r)-sdf(px,py-1,w/2,h/2,r),l=Math.hypot(nx,ny)||1;
    const t=1+dist/band,e=t*t*(3-2*t);dx=-nx/l*e*M;dy=-ny/l*e*M}
   const i=(y*w+x)*4;d[i]=128+dx/M*127;d[i+1]=128+dy/M*127;d[i+2]=128;d[i+3]=255}
  ctx.putImageData(img,0,0);
  let f=svg.querySelector('#lg'+k);if(!f){f=document.createElementNS(NS,'filter');f.id='lg'+k;f.setAttribute('color-interpolation-filters','sRGB');f.setAttribute('filterUnits','userSpaceOnUse');
   f.innerHTML='<feImage result="m" preserveAspectRatio="none"/><feDisplacementMap in="SourceGraphic" in2="m" xChannelSelector="R" yChannelSelector="G"/>';svg.appendChild(f)}
  ['x','y'].forEach(a=>f.setAttribute(a,0));f.setAttribute('width',w);f.setAttribute('height',h);
  const im=f.querySelector('feImage');im.setAttribute('width',w);im.setAttribute('height',h);im.setAttribute('href',cv.toDataURL());
  f.querySelector('feDisplacementMap').setAttribute('scale',M*2);
  const v=`url(#lg${k}) blur(.6px) saturate(170%) brightness(1.18)`;el.style.backdropFilter=v;el.style.webkitBackdropFilter=v}
 if(canSVG){svg=document.createElementNS(NS,'svg');svg.setAttribute('width',0);svg.setAttribute('height',0);svg.setAttribute('aria-hidden','true');svg.style.cssText='position:absolute;width:0;height:0';document.body.appendChild(svg);
  document.documentElement.classList.add('lg-svg');
  const run=()=>chips.forEach(build);run();addEventListener('resize',()=>{clearTimeout(run.t);run.t=setTimeout(run,150)});
  if(document.fonts&&document.fonts.ready)document.fonts.ready.then(run)}
 // luz: o reflexo e o ângulo das bordas acompanham o cursor
 chips.forEach(el=>{el.addEventListener('pointermove',e=>{if(e.pointerType!=='mouse')return;const r=el.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  el.style.setProperty('--mx',x*100+'%');el.style.setProperty('--my',y*100+'%');el.style.setProperty('--ang',(135+(x-.5)*60)+'deg')});
  el.addEventListener('pointerleave',()=>{['--mx','--my','--ang'].forEach(p=>el.style.removeProperty(p))})});
})();
['doc','spec'].forEach(id=>{const d=$(id);new MutationObserver(()=>{const o=d.open;dlgOpen=Math.max(0,dlgOpen+(o?1:-1));
 if(lenis)o?lenis.stop():lenis.start();else document.body.style.overflow=o?'hidden':''}).observe(d,{attributes:true,attributeFilter:['open']})});


/* ===== Chat com IA: conversa com /api/chat (Gemini no servidor, a chave nunca vem para o navegador) ===== */
(function(){
 const fab=$('aiFab'),box=$('ai'),body=$('aiB'),form=$('aiF'),ta=$('aiT'),send=$('aiS'),sug=$('aiSug');
 const LOJA={nome:'LCA Store'};
 const SUGS=['Me ajuda a escolher','iPhone 15 Pro vs 16','Por que comprar aqui?','Aceitam meu usado?'];
 let turns=[],busy=null;
 function scroll(){body.scrollTop=body.scrollHeight}
 function bubble(cls,text){const m=document.createElement('div');m.className='ai-m '+cls;m.textContent=text;body.append(m);scroll();return m}
 function actions(ids){ids=ids.filter(id=>P.some(p=>p.id===id)).slice(0,2);if(!ids.length)return;
  const w=document.createElement('div');w.className='ai-acts';
  ids.forEach(id=>{const p=P.find(x=>x.id===id);
   const a=document.createElement('a');a.href=wa(msg(p,0,0));a.target='_blank';a.rel='noopener';a.innerHTML='<svg><use href="#wa"/></svg>';a.append('Reservar '+p.n);w.append(a);
   const b=document.createElement('button');b.type='button';b.textContent='Ver no configurador';b.onclick=()=>{open(false);goBuild(id)};w.append(b)});
  body.append(w);scroll()}
 let REF=[];
 fetch('dados/referencia.json').then(r=>r.json()).then(d=>{REF=d.modelos.map(m=>({id:m.id,n:m.nome,sp:m.ficha.map(l=>{const i=l.indexOf(': ');return[l.slice(0,i),l.slice(i+2)]})}))}).catch(()=>{});
 const acharModelo=id=>P.find(p=>p.id===id)||REF.find(p=>p.id===id);
 function compare(ids){const ps=[...new Set(ids)].map(acharModelo).filter(Boolean).slice(0,2);if(ps.length<2)return;
  const sp=(p,k)=>{const r=p.sp.find(([a])=>a.toLowerCase().startsWith(k));return r?r[1]:'—'};
  const short=t=>t.replace(/Super Retina XDR OLED,?\s*/,'').replace(/ de reprodução de vídeo/,'');
  const rows=[['Preço no site',p=>p.gb?'a partir de '+brl(p.gb[0][1])+' Pix':'não temos agora'],['Tela',p=>short(sp(p,'tela'))],['Chip',p=>sp(p,'chip')],['Câmeras',p=>sp(p,'câmeras traseiras')!=='—'?sp(p,'câmeras traseiras'):sp(p,'câmera traseira')],['Câmera frontal',p=>sp(p,'câmera frontal')],['Autonomia',p=>short(sp(p,'bateria'))],['Material',p=>sp(p,'material')]];
  const w=document.createElement('div');w.className='ai-cmp';const t=document.createElement('table');
  const hr=t.insertRow();hr.insertCell().textContent='';ps.forEach(p=>{const c=document.createElement('th');if(p.g){const im=new Image();im.src=tm(p.g[0]);im.alt='';c.append(im)}c.append(document.createTextNode(p.n));hr.append(c)});
  rows.forEach(([k,fn])=>{const r=t.insertRow();const h=document.createElement('th');h.scope='row';h.textContent=k;r.append(h);ps.forEach(p=>{r.insertCell().textContent=fn(p)})});
  w.append(t);body.append(w);scroll()}
 function quick(opts){opts=opts.map(o=>o.trim()).filter(Boolean).slice(0,4);if(!opts.length)return;sug.innerHTML='';
  opts.forEach(o=>{const b=document.createElement('button');b.type='button';b.textContent=o.slice(0,40);b.onclick=()=>ask(o);sug.append(b)})}
 function renderSug(){sug.innerHTML='';if(turns.length)return;SUGS.forEach(t=>{const b=document.createElement('button');b.type='button';b.textContent=t;b.onclick=()=>ask(t);sug.append(b)})}
 function open(v){box.classList.toggle('open',v);box.setAttribute('aria-hidden',!v);fab.setAttribute('aria-expanded',v);fab.classList.toggle('hide',v);
  if(v){if(!body.childElementCount)bubble('a',`Oi! 👋 Aqui é o assistente da ${LOJA.nome}. Bora achar seu próximo iPhone? Me conta o que você procura, ou compara dois modelos tipo "15 Pro vs 16".`);renderSug();setTimeout(()=>ta.focus({preventScroll:true}),250)}
  else if(busy)busy.abort()}
 function setBusy(c){busy=c;send.classList.toggle('stop',!!c);send.setAttribute('aria-label',c?'Parar':'Enviar');send.innerHTML=c?'<svg viewBox="0 0 24 24"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>':'<svg viewBox="0 0 24 24"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10.2 15 12 3.4 13.8z"/></svg>';send.disabled=!c&&!ta.value.trim()}
 const ERROS={
  limite:'Você mandou muitas perguntas seguidas. Espere uns minutinhos ou fale direto com a gente no WhatsApp.',
  sem_chave:'O assistente está em manutenção. Fale com a gente no WhatsApp.',
  ia_indisponivel:'Não consegui responder agora. Tente de novo ou fale com a gente no WhatsApp.',
  origem:'O assistente só funciona no site oficial da loja.'
 };
 async function ask(q){q=q.trim().slice(0,500);if(!q||busy)return;
  bubble('u',q);ta.value='';ta.style.height='';sug.innerHTML='';turns.push({papel:'cliente',texto:q});
  const t=document.createElement('div');t.className='ai-m a typing';t.innerHTML='<i></i><i></i><i></i>';body.append(t);scroll();
  const ctl=new AbortController();setBusy(ctl);
  try{
   const r=await fetch('/api/chat',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({mensagens:turns.slice(-10)}),signal:ctl.signal});
   const dados=await r.json().catch(()=>({erro:'ia_indisponivel'}));
   t.remove();
   if(!r.ok||dados.erro)throw new Error(dados.erro||'ia_indisponivel');
   const texto=dados.texto,limpo=texto.split('@@')[0].trim();
   bubble('a',limpo);turns.push({papel:'loja',texto:limpo,assinatura:dados.assinatura});
   const cm=texto.match(/@@comparar:\s*([a-z0-9, ]+)/i);if(cm){const ids=cm[1].split(',').map(x=>x.trim());const cit=dados.citados||[];if(!cit.length||ids.every(i=>cit.includes(i)))compare(ids)}
   const mm=texto.match(/@@modelos:\s*([a-z0-9, ]+)/i);if(mm)actions(mm[1].split(',').map(x=>x.trim()));
   const om=texto.match(/@@opcoes:\s*([^\n]+)/i);if(om)quick(om[1].split('|'));
  }catch(e){t.remove();turns.pop();
   if(e.name!=='AbortError')bubble('a err',ERROS[e.message]||ERROS.ia_indisponivel)}
  finally{setBusy(null)}}
 fab.onclick=()=>open(true);$('aiX').onclick=()=>open(false);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&box.classList.contains('open'))open(false)});
 form.addEventListener('submit',e=>{e.preventDefault();if(busy){busy.abort();return}ask(ta.value)});
 ta.addEventListener('input',()=>{send.disabled=!busy&&!ta.value.trim();ta.style.height='';ta.style.height=Math.min(110,ta.scrollHeight)+'px'});
 ta.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();form.requestSubmit()}});
 fab.classList.add('on');
})();

/* mascote: gestos aleatórios, olhos seguem o cursor */
(()=>{const fab=document.getElementById('aiFab');if(!fab)return;
 const K={};fab.querySelectorAll('[data-k]').forEach(e=>K[e.dataset.k]=e);
 const P={rest:[-18,0,'Open'],tchau:[-152,-22,'Open'],joia:[-104,-74,'Fist'],dois:[-138,-38,'Peace'],olha:[-82,-12,'Open'],ideia:[-132,-44,'Point']};
 const G={tchau:['tchau','rest',2900],tchauEsq:['rest','tchau',2900],joia:['joia','rest',2200],doisJoias:['joia','joia',2300],dois:['dois','rest',2200],olha:['olha','rest',2300],olhaJoia:['joia','olha',2400],ideia:['ideia','rest',2100]};
 const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;
 function pose(side,p){const [a,w,h]=P[p]||P.rest;K[side+'Arm'].style.transform=`rotate(${a}deg)`;K[side+'Wrist'].style.transform=`rotate(${w}deg)`;
  K[side+'Wag'].classList.toggle('wag',p==='tchau');['Open','Fist','Peace','Point'].forEach(n=>K[side+n].style.opacity=n===h?1:0)}
 let last,t=null;const rnd=(a,b)=>a+Math.random()*(b-a);
 const live=()=>fab.classList.contains('on')&&!fab.classList.contains('hide')&&!fab.classList.contains('gate')&&!document.hidden;
 function gesture(k){const [r,l,ms]=G[k];pose('r',r);pose('l',l);clearTimeout(t);t=setTimeout(()=>{pose('r','rest');pose('l','rest');t=setTimeout(next,rnd(2600,6500))},ms)}
 function next(){if(!live()){t=setTimeout(next,1500);return}const ks=Object.keys(G);let k;do{k=ks[Math.floor(Math.random()*ks.length)]}while(k===last);last=k;gesture(k)}
 if(!reduce)t=setTimeout(function hi(){if(!live()){t=setTimeout(hi,800);return}gesture('tchau')},1600);
 fab.addEventListener('pointerenter',()=>{fab.classList.add('happy');if(!reduce){last='tchau';gesture('tchau')}});
 fab.addEventListener('pointerleave',()=>fab.classList.remove('happy'));
 fab.addEventListener('click',()=>{fab.classList.remove('hop');void fab.offsetWidth;fab.classList.add('hop')});
 let raf=0;addEventListener('pointermove',e=>{if(raf||!live())return;raf=requestAnimationFrame(()=>{raf=0;const r=fab.getBoundingClientRect();
  const dx=(e.clientX-(r.left+r.width-48))/300,dy=(e.clientY-(r.top+r.height*.3))/300;
  K.pupil.style.transform=`translate(${Math.max(-1,Math.min(1,dx))*7}px,${Math.max(-1,Math.min(1,dy))*8}px)`})},{passive:true});
})();
/* páginas institucionais */
const DOC={
 sobre:['Sobre a LCA','<p>A LCA Store vende iPhones lacrados e seminovos revisados, com atendimento feito por pessoas e entrega rápida em Itaguaí e região.</p><p>Cada seminovo passa por revisão de funcionamento antes de ir para a vitrine, e a saúde da bateria aparece no anúncio.</p>'],
 termos:['Termos de uso','<h4>1. Sobre o site</h4><p>Este site apresenta produtos da LCA Store e facilita o contato pelo WhatsApp. Preços e estoque são confirmados no atendimento antes da venda.</p><h4>2. Preços</h4><p>Os valores podem mudar sem aviso. O preço válido é o confirmado na conversa com a loja.</p><h4>3. Pedidos</h4><p>A reserva é feita pelo WhatsApp e só é concluída após a confirmação do pagamento.</p><h4>4. Propriedade</h4><p>Textos e layout deste site pertencem à LCA Store. Apple e iPhone são marcas da Apple Inc.</p>'],
 privacidade:['Política de privacidade','<h4>Dados que coletamos</h4><p>Nome, telefone e endereço de entrega, informados por você no atendimento.</p><h4>Para que usamos</h4><p>Para concluir a venda, emitir nota fiscal, entregar o produto e prestar suporte de garantia.</p><h4>Compartilhamento</h4><p>Só com transportadoras e meios de pagamento, quando necessário para a compra.</p><h4>Seus direitos (LGPD)</h4><p>Você pode pedir acesso, correção ou exclusão dos seus dados a qualquer momento pelo WhatsApp.</p>'],
 cookies:['Política de cookies','<p>Usamos cookies essenciais para o site funcionar e cookies de medição para entender quais páginas são mais visitadas. Você pode desativá-los nas configurações do navegador.</p>'],
 garantia:['Garantia','<h4>Lacrados</h4><p>1 ano de garantia Apple a partir da data da nota fiscal.</p><h4>Seminovos</h4><p>90 dias de garantia da loja para defeitos de funcionamento. Não cobre quedas, contato com líquidos ou mau uso.</p><h4>Como acionar</h4><p>Chame no WhatsApp com o número da nota. Respondemos no mesmo dia útil.</p>'],
 creditos:['Créditos das imagens','<p>As fotos dos aparelhos são imagens oficiais da Apple Inc., publicadas no <a href=\'https://www.apple.com/newsroom/\' target=\'_blank\' rel=\'noopener\'>Apple Newsroom</a>. Foram apenas reenquadradas para o catálogo.</p><p>As fotos de ambiente (abertura, seminovos e avaliador) são do Pexels, com licença de uso livre.</p><p>Apple, iPhone e os nomes dos modelos são marcas da Apple Inc. A LCA Store é uma loja independente e não tem vínculo com a Apple.</p>'],
 trocas:['Trocas e devoluções','<p>Compras feitas à distância podem ser devolvidas em até 7 dias corridos após o recebimento, conforme o Código de Defesa do Consumidor.</p><p>O aparelho deve voltar nas mesmas condições, com acessórios e nota fiscal. O reembolso é feito pelo mesmo meio de pagamento.</p>']
};
document.querySelectorAll('[data-doc]').forEach(b=>b.addEventListener('click',()=>{const[t,h]=DOC[b.dataset.doc];$('docT').textContent=t;$('docB').innerHTML=h;$('doc').showModal()}));
$('doc').addEventListener('click',e=>{if(e.target===$('doc'))$('doc').close()});

/* frase palavra por palavra */
const sp=$('stmt');sp.innerHTML=sp.textContent.split(' ').map(w=>`<span class="w${/bateria|garantia|nota/.test(w)?' hl':''}">${w}</span>`).join(' ');

/* nav sobre seções escuras + barra do celular */
const nav=$('nav'),mbar=$('mbar'),hero=document.querySelector('.hx'),closeS=document.querySelector('.close');
function onScroll(){const y=nav.getBoundingClientRect().bottom;let dark=false;document.querySelectorAll('.dark').forEach(s=>{const r=s.getBoundingClientRect();if(r.top<=y&&r.bottom>=y)dark=true});nav.classList.toggle('on-dark',dark);
 const hb=hero.getBoundingClientRect().bottom,ct=closeS.getBoundingClientRect().top;mbar.classList.toggle('show',hb<0&&ct>innerHeight*.6);const sp=hero.closest('.pin-spacer')||hero,fb=document.getElementById('aiFab');if(fb)fb.classList.toggle('gate',sp.getBoundingClientRect().bottom>innerHeight+4)}
addEventListener('scroll',onScroll,{passive:true});onScroll();

/* abertura: sequência presa à rolagem */
function heroFx(desk){
 document.documentElement.classList.add('anim');
 // estado inicial: só a logo aberta sobre a foto; o título espera a travessia
 gsap.set('#hxC1 .ln>span',{yPercent:110});
 gsap.set('#hxC1 .eyebrow,#hxC1 .lead,#hxC1 .cta,#hxC1 .trust>div',{y:24,autoAlpha:0});
 gsap.set('#hxShade',{opacity:0});
 const win=$('hxWin'),wimg=win.querySelector('img'),mw=Math.min(innerWidth*(desk?.74:.88),1080),mh=mw*180/520,W=win.offsetWidth,H=win.offsetHeight;
 const org=`${W/2-.177*mw}px ${.46*(H-mh)+.5*mh}px`;win.style.transformOrigin=wimg.style.transformOrigin=org;
 // só a máscara cresce: a foto recebe a escala inversa e fica sempre na resolução real
 const zoom={s:1,d:1.18},applyZoom=()=>{win.style.transform=`scale(${zoom.s})`;wimg.style.transform=`scale(${zoom.d/zoom.s})`};applyZoom();
 gsap.from(win,{autoAlpha:0,duration:1.4,ease:'expo.out',delay:.1});
 gsap.from(zoom,{s:.9,duration:1.6,ease:'expo.out',delay:.1,onUpdate:applyZoom});
 gsap.from('#hxTag span',{y:14,autoAlpha:0,duration:1.2,ease:'expo.out',stagger:.08,delay:.5});
 const tl=gsap.timeline({scrollTrigger:{trigger:'.hx',start:'top top',end:desk?'+=140%':'+=120%',pin:true,scrub:lenis?true:.4,anticipatePin:1}});
 tl.to('#hxTag,#hxScroll',{autoAlpha:0,duration:.12,ease:'none'},0)
   // a câmera atravessa o C da logo
   .to(zoom,{s:desk?34:30,d:1,duration:.6,ease:'power3.in',onUpdate:applyZoom},0)
   .to('#hxGate',{autoAlpha:0,duration:.1,ease:'none'},.5)
   .to('#hxShade',{opacity:1,duration:.25,ease:'none'},.5)
   .to('#hxC1 .ln>span',{yPercent:0,duration:.3,stagger:.05,ease:'power3.out'},.56)
   .to('#hxC1 .eyebrow,#hxC1 .lead,#hxC1 .cta,#hxC1 .trust>div',{y:0,autoAlpha:1,duration:.25,stagger:.03,ease:'power3.out'},.66)
   .to({},{duration:.12});
 if(desk&&matchMedia('(pointer:fine)').matches){
  const qx=gsap.quickTo('#hxPar','x',{duration:1.2,ease:'power3.out'}),qy=gsap.quickTo('#hxPar','y',{duration:1.2,ease:'power3.out'});
  $('topo').addEventListener('pointermove',e=>{const r=e.currentTarget.getBoundingClientRect();qx(((e.clientX-r.left)/r.width-.5)*-26);qy(((e.clientY-r.top)/r.height-.5)*-18)});
 }
}

/* ícones: o traço se desenha ao aparecer; cada objeto tem um gesto no hover */
function iconFx(){
 const icons=[...document.querySelectorAll('.feat .hl')];
 icons.forEach(svg=>{const ss=svg.querySelectorAll('.s,.c');gsap.set(ss,{strokeDasharray:1,strokeDashoffset:1});
  svg.querySelectorAll('.c').forEach(c=>c.setAttribute('pathLength','1'))});
 ScrollTrigger.batch('.feat article',{start:'top 88%',once:true,onEnter:arts=>arts.forEach((a,i)=>{
  const svg=a.querySelector('.hl');gsap.to(svg.querySelectorAll('.s,.c'),{strokeDashoffset:0,duration:1.1,ease:'power2.inOut',stagger:.05,delay:.15+i*.08});
  gsap.from(svg.querySelectorAll('.d'),{scale:0,duration:.5,ease:'back.out(3)',stagger:.08,delay:.9+i*.08,transformOrigin:'50% 50%'})})});
 const G={
  card:s=>gsap.timeline().to(s.querySelector('.p'),{y:-2.2,duration:.35,ease:'power2.out'}).to(s.querySelector('.p'),{y:0,duration:.6,ease:'elastic.out(1,.45)'}),
  cam:s=>gsap.timeline().to(s.querySelector('.p'),{x:-2.4,y:1.4,duration:.3,ease:'power2.out'}).to(s.querySelector('.p'),{x:0,y:0,duration:.7,ease:'elastic.out(1,.4)'}),
  truck:s=>gsap.timeline().to(s.querySelector('.p'),{x:3,y:1.6,duration:.45,ease:'power2.inOut'}).to(s.querySelector('.p'),{x:0,y:0,duration:.8,ease:'elastic.out(1,.5)'})
   .to(s.querySelectorAll('.w'),{y:-.8,duration:.12,yoyo:true,repeat:3,ease:'sine.inOut'},0),
  shield:s=>gsap.fromTo(s.querySelector('.k'),{strokeDashoffset:1},{strokeDashoffset:0,duration:.6,ease:'power2.out'}),
  chat:s=>gsap.to(s.querySelectorAll('.d'),{y:-1.6,duration:.22,yoyo:true,repeat:1,stagger:.1,ease:'sine.inOut'})
 };
 icons.forEach(svg=>{const a=svg.closest('article');let busy=null;
  a.addEventListener('pointerenter',()=>{if(busy&&busy.isActive())return;busy=G[svg.dataset.k](svg)})});
}

/* movimento */
if(window.gsap&&window.ScrollTrigger){
 gsap.registerPlugin(ScrollTrigger);ScrollTrigger.config({ignoreMobileResize:true});
 const touch=matchMedia('(pointer: coarse)').matches;
 if(!reduce&&!touch&&window.Lenis){lenis=new Lenis({duration:1.1,smoothWheel:true});lenis.on('scroll',ScrollTrigger.update);lenis.on('scroll',onScroll);gsap.ticker.add(t=>lenis.raf(t*1000));gsap.ticker.lagSmoothing(0)}
 shelf();grid();
 const mm=gsap.matchMedia();
 mm.add({motion:'(prefers-reduced-motion: no-preference)',desk:'(min-width: 861px)'},ctx=>{
  const {motion,desk}=ctx.conditions;
  if(!motion){gsap.set('.stmt .w',{opacity:1});return}
  heroFx(desk);
  gsap.to('.stmt .w',{opacity:1,ease:'none',stagger:.1,scrollTrigger:{trigger:'.stmt',start:'top 78%',end:'bottom 55%',scrub:.6}});
  gsap.fromTo('.why2 .pic img',{scale:1.2},{scale:1,ease:'none',scrollTrigger:{trigger:'.why2',start:'top bottom',end:'bottom top',scrub:true}});
  gsap.utils.toArray('.why2 .r').forEach(r=>{
   gsap.from(r,{y:40,opacity:0,duration:.9,ease:'expo.out',scrollTrigger:{trigger:r,start:'top 90%'}});
   ScrollTrigger.create({trigger:r,start:'top 62%',end:'bottom 38%',toggleClass:'on'});
   const c=r.querySelector('.cnt'),to=+c.dataset.to;c.textContent='0';
   ScrollTrigger.create({trigger:r,start:'top 85%',once:true,onEnter:()=>{const o={v:0};gsap.to(o,{v:to,duration:1.3,ease:'power3.out',onUpdate:()=>c.textContent=Math.round(o.v)})}});
  });
  iconFx();
  ScrollTrigger.batch('.sh,.feat article,.tpic,.tform,.opts .step,.sum,.qz',{start:'top 90%',once:true,onEnter:b=>gsap.from(b,{y:32,opacity:0,duration:.9,ease:'expo.out',stagger:.06,clearProps:'transform,opacity'})});
  gsap.from('#stage',{clipPath:'inset(8% 8% 8% 8% round 40px)',duration:1.4,ease:'expo.out',scrollTrigger:{trigger:'#stage',start:'top 85%'}});
  gsap.fromTo('.tpic img',{scale:1.15},{scale:1,ease:'none',scrollTrigger:{trigger:'.trade',start:'top bottom',end:'bottom top',scrub:true}});
  gsap.fromTo('.close .bg',{yPercent:-8},{yPercent:8,ease:'none',scrollTrigger:{trigger:'.close',start:'top bottom',end:'bottom top',scrub:true}});
  gsap.from('.close h2,.close p,.close .pill',{y:30,opacity:0,duration:1,ease:'expo.out',stagger:.08,scrollTrigger:{trigger:'.close',start:'top 70%'}});
 });
}else{shelf();grid();sp.querySelectorAll('.w').forEach(w=>w.style.opacity=1)}
/* faixa do topo: vira o aviso da promoção relâmpago enquanto ela vale */
const faixaEl=document.querySelector('.promo'),faixaOriginal=faixaEl.innerHTML;
function desenharFaixa(f){
 faixaEl.classList.toggle('relampago',!!f);
 if(!f){faixaEl.innerHTML=faixaOriginal;faixaEl.style.removeProperty('--promo');return}
 faixaEl.style.setProperty('--promo',f.cor_destaque);
 const t=document.createElement('b'),x=document.createElement('span'),r=document.createElement('span'),c=document.createElement('span');
 t.textContent=f.titulo;x.textContent=f.texto;c.dataset.fim=f.fim;c.textContent=restante(f.fim-Date.now());
 r.className='rel';r.append('termina em ',c);
 faixaEl.replaceChildren(t,x,r);
 if(f.produto_id&&P.some(p=>p.id===f.produto_id)){
  const b=document.createElement('button');b.type='button';b.textContent='Ver oferta';
  b.addEventListener('click',()=>goBuild(f.produto_id));faixaEl.append(b);
 }
}
/* catálogo ao vivo: o embutido acima aparece na hora; o do banco substitui assim que chega
   e de novo a cada mudança feita pelo dono no painel */
let assinaturaAtual='';
function aplicarCatalogo(novo,faixa){
 // Redesenha só quando algo visível mudou de verdade (preço, cor, estoque, promoção).
 const assinatura=JSON.stringify([novo,novo.map(p=>p.gb.map(x=>x.de)),faixa&&[faixa.id,faixa.titulo,faixa.texto,faixa.cor_destaque,faixa.fim]]);
 if(assinatura===assinaturaAtual)return;
 assinaturaAtual=assinatura;
 const faixaAntes=faixaEl.classList.contains('relampago');
 desenharFaixa(faixa);
 // A faixa muda a altura do topo: as seções animadas na rolagem precisam recalcular as posições.
 if(faixaAntes!==!!faixa&&window.ScrollTrigger)requestAnimationFrame(()=>ScrollTrigger.refresh());
 if(!novo.length)return;
 P.splice(0,P.length,...novo);P.forEach(p=>p.g=p.cores[0][2]);
 const p=cur();
 if(!p){S.id=P[0].id;S.ci=0;S.gi=0}
 else{if(!p.cores[S.ci])S.ci=0;if(!p.gb[S.gi])S.gi=0}
 const troca=$('uT').value;
 calmo=true;
 try{shelf();grid();opts();opcoesDeTroca();$('uT').value=P.some(x=>x.id===troca)?troca:P[0].id;trade()}
 finally{calmo=false}
}
if(typeof Banco!=='undefined')Banco.acompanhar(aplicarCatalogo);

})();

// botões que fecham o diálogo em que estão
document.querySelectorAll('[data-fechar]').forEach(b=>b.addEventListener('click',()=>b.closest('dialog').close()));
