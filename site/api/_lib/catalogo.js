// Catálogo que a IA usa para responder. Em produção vem do Supabase (o mesmo que o site mostra),
// com uma memória curta para não consultar o banco a cada mensagem. Sem as variáveis do banco
// (testes, desenvolvimento) ou se o banco falhar, vale o dados/loja.json gerado do site.
import dadosDoArquivo from '../../dados/loja.json' with { type: 'json' };

const VALIDADE_EM_MS = 15_000;
const CONSULTA = '/rest/v1/produtos?select=id,nome,condicao,lancamento,descricao,ficha,' +
  'precos(armazenamento_gb,pix,cartao),cores(nome,bateria,vendido,ordem)&order=ordem';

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

async function lerDoBanco(url, chave) {
  const resposta = await fetch(url + CONSULTA, { headers: { apikey: chave }, signal: AbortSignal.timeout(4000) });
  if (!resposta.ok) throw new Error(`banco respondeu ${resposta.status}`);
  const catalogo = paraCatalogo(await resposta.json());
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
