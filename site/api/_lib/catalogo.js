// Catálogo que a IA usa para responder. Em produção vem do Supabase (o mesmo que o site mostra),
// com uma memória curta para não consultar o banco a cada mensagem. Sem as variáveis do banco
// (testes, desenvolvimento) ou se o banco falhar, vale o dados/loja.json gerado do site.
import dadosDoArquivo from '../../dados/loja.json' with { type: 'json' };

const VALIDADE_EM_MS = 15_000;
const CONSULTA = '/rest/v1/produtos?select=id,nome,condicao,lancamento,descricao,ficha,' +
  'precos(armazenamento_gb,pix,cartao),cores(nome,bateria,vendido,ordem)&order=ordem';

const CONSULTA_PROMOCOES = '/rest/v1/promocoes?select=produto_id,armazenamento_gb,preco_pix,preco_cartao,inicio,fim,ativa' +
  '&preco_pix=not.is.null&ativa=is.true';

let guardado = null;

const nomeGb = (g) => (g >= 1024 ? `${g / 1024} TB` : `${g} GB`);

function condicaoPorExtenso(linha) {
  if (linha.condicao === 'seminovo') return 'seminovo revisado';
  return linha.lancamento ? 'lacrado, lançamento' : 'lacrado';
}

// Mesmo formato que scripts/gerar-dados.mjs grava, para o prompt não precisar saber a origem.
export function paraCatalogo(linhas) {
  return linhas
    .map((linha) => ({
      id: linha.id,
      nome: linha.nome,
      condicao: condicaoPorExtenso(linha),
      descricao: linha.descricao,
      precos: [...linha.precos]
        .sort((a, b) => a.armazenamento_gb - b.armazenamento_gb)
        .map((p) => ({ armazenamento: nomeGb(p.armazenamento_gb), pix: Number(p.pix), cartao12x: Number(p.cartao) })),
      cores: linha.cores
        .filter((c) => !c.vendido)
        .sort((a, b) => a.ordem - b.ordem)
        .map((c) => (c.bateria ? `${c.nome} (bateria ${c.bateria}%)` : c.nome)),
      ficha: linha.ficha.map(([nome, valor]) => `${nome}: ${valor}`),
    }))
    .filter((m) => m.precos.length && m.cores.length);
}

const quando = (ms) => new Date(ms).toLocaleString('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit',
});

// Aplica as promoções relâmpago que estão valendo agora. Só preço e prazo entram no prompt:
// o título e o texto que o dono escreve ficam fora, a IA não recebe texto livre.
export function aplicarPromocoes(catalogo, promocoes, agora = Date.now()) {
  return catalogo.map((modelo) => {
    const promo = promocoes.find((p) => p.produto_id === modelo.id && p.ativa
      && Date.parse(p.inicio) <= agora && agora < Date.parse(p.fim));
    if (!promo) return modelo;
    const armazenamento = nomeGb(promo.armazenamento_gb);
    const original = modelo.precos.find((p) => p.armazenamento === armazenamento);
    const pix = Number(promo.preco_pix);
    if (!original || !(pix < original.pix)) return modelo;
    const cartao12x = promo.preco_cartao ? Number(promo.preco_cartao) : Math.round((original.cartao12x * pix) / original.pix);
    return {
      ...modelo,
      precos: modelo.precos.map((p) => (p === original ? { ...p, pix, cartao12x } : p)),
      promocao: { armazenamento, de: original.pix, por: pix, ate: quando(Date.parse(promo.fim)) },
    };
  });
}

async function lerJson(url, chave, caminho) {
  const resposta = await fetch(url + caminho, { headers: { apikey: chave }, signal: AbortSignal.timeout(4000) });
  if (!resposta.ok) throw new Error(`banco respondeu ${resposta.status}`);
  return resposta.json();
}

async function lerDoBanco(url, chave) {
  const [linhas, promocoes] = await Promise.all([
    lerJson(url, chave, CONSULTA),
    lerJson(url, chave, CONSULTA_PROMOCOES).catch(() => []),
  ]);
  const catalogo = aplicarPromocoes(paraCatalogo(linhas), promocoes);
  if (!catalogo.length) throw new Error('catálogo vazio');
  return catalogo;
}

export async function dadosDaLoja(agora = Date.now()) {
  const url = process.env.SUPABASE_URL;
  const chave = process.env.SUPABASE_CHAVE_PUBLICA;
  if (!url || !chave) return dadosDoArquivo;
  if (guardado && agora - guardado.em < VALIDADE_EM_MS) return guardado.dados;

  try {
    const dados = { ...dadosDoArquivo, catalogo: await lerDoBanco(url, chave) };
    guardado = { dados, em: agora };
    return dados;
  } catch (erro) {
    console.error('[catalogo] usando o arquivo local:', erro.message);
    return guardado?.dados ?? dadosDoArquivo;
  }
}
