/* Leitura do catálogo no Supabase e aviso instantâneo quando o dono muda algo.
   A chave abaixo é a publicável: só lê o que as regras do banco liberam ao público. */
const Banco=(()=>{
 const URL_BANCO='https://mndmbokyptnpzhvsigvp.supabase.co';
 const CHAVE='sb_publishable_eEXzmbKW6LrekUtFkGHaTQ_GHLgoQN0';
 const TABELAS=['produtos','precos','cores','promocoes'];
 const CONSULTA='/rest/v1/produtos?select=id,linha,nome,condicao,lancamento,descricao,tamanho,notas_quiz,ficha,'+
  'precos(armazenamento_gb,pix,cartao),cores(nome,hex,fotos,bateria,vendido,ordem)&order=ordem';

 async function lerProdutos(){
  const r=await fetch(URL_BANCO+CONSULTA,{headers:{apikey:CHAVE}});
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

 async function catalogo(){return (await lerProdutos()).map(paraVitrine).filter(Boolean)}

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
 function acompanhar(aplicar){
  let espera;
  const recarregar=()=>{clearTimeout(espera);espera=setTimeout(()=>catalogo().then(aplicar).catch(()=>{}),250)};
  recarregar();
  escutar(recarregar);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)recarregar()});
 }

 return {catalogo,acompanhar,paraVitrine};
})();
