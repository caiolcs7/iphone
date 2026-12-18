/* Leitura do catálogo e das promoções no Supabase, com aviso instantâneo quando o dono muda algo.
   A chave abaixo é a publicável: só lê o que as regras do banco liberam ao público. */
const Banco=(()=>{
 const URL_BANCO='https://mndmbokyptnpzhvsigvp.supabase.co';
 const CHAVE='sb_publishable_eEXzmbKW6LrekUtFkGHaTQ_GHLgoQN0';
 const TABELAS=['produtos','precos','cores','promocoes'];
 const CONSULTA='/rest/v1/produtos?select=id,linha,nome,condicao,lancamento,descricao,tamanho,notas_quiz,ficha,'+
  'precos(armazenamento_gb,pix,cartao),cores(nome,hex,fotos,bateria,vendido,ordem)&order=ordem';
 const CONSULTA_PROMOCOES='/rest/v1/promocoes?select=id,titulo,texto,produto_id,armazenamento_gb,preco_pix,preco_cartao,'+
  'cor_destaque,inicio,fim,ativa&order=fim';

 async function ler(caminho){
  const r=await fetch(URL_BANCO+caminho,{headers:{apikey:CHAVE}});
  if(!r.ok)throw new Error('banco '+r.status);
  return r.json();
 }

 // Converte a linha do banco no formato que a vitrine já usa (o mesmo do catálogo embutido).
 function paraVitrine(linha){
  const cores=linha.cores.filter(c=>!c.vendido).sort((a,b)=>a.ordem-b.ordem)
   .map(c=>{const cor=[c.nome,c.hex,c.fotos];if(c.bateria)cor.push(c.bateria);return cor});
  const gb=linha.precos.sort((a,b)=>a.armazenamento_gb-b.armazenamento_gb)
   .map(p=>[p.armazenamento_gb,Number(p.pix),Number(p.cartao)]);
  if(!cores.length||!gb.length)return null;
  const p={id:linha.id,ln:linha.linha,sp:linha.ficha,n:linha.nome,c:linha.condicao,a:linha.notas_quiz,
   sz:linha.tamanho,d:linha.descricao,gb,cores};
  if(linha.lancamento)p.novo=1;
  return p;
 }

 const valendo=(pr,agora)=>pr.ativa&&Date.parse(pr.inicio)<=agora&&agora<Date.parse(pr.fim);

 // Troca o preço do armazenamento em promoção e guarda o original (gb[i].de) para riscar na tela.
 // Sem preço de cartão próprio, o cartão cai na mesma proporção do Pix.
 function comPromocoes(produtos,promocoes,agora){
  const vigentes=promocoes.filter(pr=>valendo(pr,agora));
  const lista=produtos.map(p=>{
   const pr=vigentes.find(x=>x.produto_id===p.id&&x.preco_pix);
   if(!pr)return p;
   const i=p.gb.findIndex(([g])=>g===pr.armazenamento_gb);
   const [g,pix,cartao]=p.gb[i]||[];
   const novoPix=Number(pr.preco_pix);
   if(i<0||!(novoPix<pix))return p;
   const novoCartao=pr.preco_cartao?Number(pr.preco_cartao):Math.round(cartao*novoPix/pix);
   const gbs=p.gb.map(x=>x.slice());
   gbs[i]=[g,novoPix,novoCartao];gbs[i].de=[pix,cartao];
   return {...p,gb:gbs,promo:{i,fim:Date.parse(pr.fim),titulo:pr.titulo,cor:pr.cor_destaque}};
  });
  const faixa=vigentes[0]?{...vigentes[0],fim:Date.parse(vigentes[0].fim)}:null; // a que termina primeiro
  return {produtos:lista,faixa};
 }

 // Próximo instante em que algo muda sozinho: uma promoção começa ou termina.
 function proximaVirada(promocoes,agora){
  const tempos=promocoes.filter(pr=>pr.ativa).flatMap(pr=>[Date.parse(pr.inicio),Date.parse(pr.fim)]).filter(t=>t>agora);
  return tempos.length?Math.min(...tempos):null;
 }

 // Canal do Supabase Realtime (protocolo Phoenix): avisa a cada insert/update/delete.
 function escutar(aoMudar){
  let ws,pulso,tentativa=0,ref=0;
  const enviar=(topic,event,payload)=>ws.readyState===1&&ws.send(JSON.stringify({topic,event,payload,ref:String(++ref)}));
  function abrir(){
   ws=new WebSocket(URL_BANCO.replace('https','wss')+'/realtime/v1/websocket?apikey='+CHAVE+'&vsn=1.0.0');
   ws.onopen=()=>{
    tentativa=0;
    enviar('realtime:vitrine','phx_join',{config:{broadcast:{self:false},presence:{key:''},
     postgres_changes:TABELAS.map(table=>({event:'*',schema:'public',table}))},access_token:CHAVE});
    pulso=setInterval(()=>enviar('phoenix','heartbeat',{}),25000);
   };
   ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.event==='postgres_changes')aoMudar()};
   ws.onclose=()=>{clearInterval(pulso);setTimeout(abrir,Math.min(30000,1000*2**tentativa++))};
  }
  abrir();
 }

 // Várias mudanças seguidas (ex.: trocar 3 preços) viram uma só releitura.
 // Entre uma releitura e outra, o relógio liga e desliga as promoções no segundo certo.
 function acompanhar(aplicar){
  let espera,virada,base=null;
  function publicar(){
   if(!base)return;
   const agora=Date.now();
   const {produtos,faixa}=comPromocoes(base.produtos,base.promocoes,agora);
   aplicar(produtos,faixa);
   clearTimeout(virada);
   const t=proximaVirada(base.promocoes,agora);
   if(t)virada=setTimeout(publicar,Math.min(t-agora+50,2**31-1));
  }
  const recarregar=()=>{clearTimeout(espera);espera=setTimeout(async()=>{
   try{
    const [linhas,promocoes]=await Promise.all([ler(CONSULTA),ler(CONSULTA_PROMOCOES).catch(()=>[])]);
    base={produtos:linhas.map(paraVitrine).filter(Boolean),promocoes};
    publicar();
   }catch{}
  },250)};
  recarregar();
  escutar(recarregar);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)recarregar()});
  addEventListener('focus',recarregar);
  addEventListener('online',recarregar);
  // Reserva: se o celular derrubar a conexão em tempo real, a página confere sozinha a cada 40 s.
  setInterval(()=>{if(!document.hidden)recarregar()},40000);
  vigiarVersaoNova();
 }

 // Site publicado de novo (código novo): recarrega sozinho quando o visitante não está no meio de algo.
 function vigiarVersaoNova(){
  const arquivos=['/','/js/app.js','/js/banco.js','/css/site.css'];
  let marca=null;
  const conferir=async()=>{
   if(document.hidden)return;
   try{
    const etags=await Promise.all(arquivos.map(a=>fetch(a,{method:'HEAD',cache:'no-store'}).then(r=>r.headers.get('etag')||'')));
    const atual=etags.join('|');
    if(marca===null){marca=atual;return}
    if(atual!==marca&&!document.querySelector('dialog[open]')&&!/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName))location.reload();
   }catch{}
  };
  conferir();
  setInterval(conferir,120000);
  document.addEventListener('visibilitychange',conferir);
 }

 return {acompanhar,paraVitrine,comPromocoes,proximaVirada};
})();
