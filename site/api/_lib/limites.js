// Limite de mensagens por pessoa (identificada pelo IP).
// Com UPSTASH_REDIS_REST_URL e UPSTASH_REDIS_REST_TOKEN configurados, a contagem
// fica num Redis e vale para todas as instâncias do servidor. Sem eles, fica na
// memória da instância: serve para a apresentação, mas zera quando a Vercel
// reinicia a função.

export const JANELAS = [
  { nome: 'curta', segundos: 10 * 60, maximo: 15 },
  { nome: 'dia', segundos: 24 * 60 * 60, maximo: 60 },
];

const memoria = new Map();

async function incrementarNoRedis(chave, segundos) {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const resposta = await fetch(`${url}/multi-exec`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.UPSTASH_REDIS_REST_TOKEN}` },
    body: JSON.stringify([['INCR', chave], ['EXPIRE', chave, String(segundos), 'NX']]),
  });
  if (!resposta.ok) throw new Error(`Redis respondeu ${resposta.status}`);
  const [{ result }] = await resposta.json();
  return result;
}

function incrementarNaMemoria(chave, segundos, agora) {
  const atual = memoria.get(chave);
  if (!atual || atual.expiraEm <= agora) {
    memoria.set(chave, { total: 1, expiraEm: agora + segundos * 1000 });
    return 1;
  }
  atual.total += 1;
  return atual.total;
}

// quem: IP no chat do site, id do usuário no assistente de voz do painel.
export async function registrarMensagem(quem, agora = Date.now(), { prefixo = 'chat', janelas = JANELAS } = {}) {
  const usarRedis = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
  let restantes = Infinity;
  for (const janela of janelas) {
    const chave = `${prefixo}:${janela.nome}:${quem}`;
    const total = usarRedis
      ? await incrementarNoRedis(chave, janela.segundos)
      : incrementarNaMemoria(chave, janela.segundos, agora);
    if (total > janela.maximo) return { liberado: false, janela: janela.nome };
    restantes = Math.min(restantes, janela.maximo - total);
  }
  return { liberado: true, restantes };
}
