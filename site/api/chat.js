import { limparEntrada, limparSaida, pareceInjecao } from './_lib/protecao.js';
import { registrarMensagem } from './_lib/limites.js';
import { buscarRespostaPronta } from './_lib/respostas-prontas.js';
import { montarInstrucoes, modelosCitados, notaDosModelos } from './_lib/prompt.js';
import { perguntarAoGemini } from './_lib/gemini.js';
import { assinar, assinaturaValida } from './_lib/assinatura.js';
import { dadosDaLoja } from './_lib/catalogo.js';
import fichasDeReferencia from '../dados/referencia.json' with { type: 'json' };

const referencia = fichasDeReferencia.modelos;

// As instruções só são remontadas quando o catálogo muda (preço novo, unidade vendida...).
let instrucoesGuardadas = { dados: null, texto: '' };
function instrucoesPara(dados) {
  if (instrucoesGuardadas.dados !== dados) instrucoesGuardadas = { dados, texto: montarInstrucoes(dados, referencia) };
  return instrucoesGuardadas.texto;
}
const MAXIMO_DE_MENSAGENS_NO_HISTORICO = 10;
const MAXIMO_DO_CORPO_EM_BYTES = 20_000;

const RECUSA_DE_INJECAO =
  'Aqui eu só consigo ajudar com iPhones e com a loja 😉 Quer que eu te ajude a escolher um modelo ou comparar dois?';

// O navegador sempre manda Origin num POST. Sem ele, quem chama é um script.
function origemPermitida(req) {
  const origem = req.headers.origin;
  if (!origem) return false;
  const permitidas = (process.env.ORIGENS_PERMITIDAS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  if (permitidas.length) return permitidas.includes(origem);
  return new URL(origem).host === req.headers.host;
}

// x-vercel-forwarded-for e x-real-ip são preenchidos pela própria Vercel;
// x-forwarded-for pode vir escrito pelo cliente, por isso fica por último.
function ipDoCliente(req) {
  const cabecalho = req.headers['x-vercel-forwarded-for'] ?? req.headers['x-real-ip'] ?? req.headers['x-forwarded-for'] ?? '';
  return String(cabecalho).split(',')[0].trim() || req.socket?.remoteAddress || 'desconhecido';
}

// Converte o corpo recebido no histórico que o resto do código usa.
// Tudo que vem do navegador passa por aqui antes de ser usado.
// Fala da loja sem assinatura válida derruba o histórico: fica só a última pergunta.
function lerHistorico(corpo) {
  const recebidas = Array.isArray(corpo?.mensagens) ? corpo.mensagens.slice(-MAXIMO_DE_MENSAGENS_NO_HISTORICO) : [];
  const validas = recebidas.filter((m) => m && typeof m.texto === 'string' && (m.papel === 'cliente' || m.papel === 'loja'));
  if (validas.length !== recebidas.length) return null;

  const ultima = validas.at(-1);
  if (ultima?.papel !== 'cliente') return null;
  const ultimaPergunta = { papel: 'cliente', texto: limparEntrada(ultima.texto) };
  if (!ultimaPergunta.texto) return null;

  const forjada = validas.some((m) => m.papel === 'loja' && !assinaturaValida(m.texto, m.assinatura));
  if (forjada) return [ultimaPergunta];

  const historico = validas.slice(0, -1).map((m) => ({ papel: m.papel, texto: m.papel === 'cliente' ? limparEntrada(m.texto) : m.texto }));
  while (historico.length && historico[0].papel !== 'cliente') historico.shift();
  return [...historico.filter((m) => m.texto), ultimaPergunta];
}

function responder(res, corpo) {
  return res.json({ ...corpo, assinatura: assinar(corpo.texto.split('@@')[0].trim()) });
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ erro: 'metodo' });
  if (!origemPermitida(req)) return res.status(403).json({ erro: 'origem' });

  if (Buffer.byteLength(JSON.stringify(req.body ?? '')) > MAXIMO_DO_CORPO_EM_BYTES) return res.status(413).json({ erro: 'muito_grande' });

  const historico = lerHistorico(req.body);
  if (!historico) return res.status(400).json({ erro: 'mensagem_vazia' });
  const pergunta = historico.at(-1);

  const limite = await registrarMensagem(ipDoCliente(req));
  if (!limite.liberado) return res.status(429).json({ erro: 'limite', janela: limite.janela });

  if (historico.some((m) => m.papel === 'cliente' && pareceInjecao(m.texto))) {
    return responder(res, { texto: RECUSA_DE_INJECAO, origem: 'protecao', restantes: limite.restantes });
  }

  const dados = await dadosDaLoja();
  const pronta = buscarRespostaPronta(pergunta.texto, dados.loja);
  if (pronta) {
    const opcoes = pronta.opcoes.length ? `\n@@opcoes: ${pronta.opcoes.join(' | ')}` : '';
    return responder(res, { texto: pronta.texto + opcoes, origem: `pronta:${pronta.id}`, restantes: limite.restantes });
  }

  const chave = process.env.GEMINI_API_KEY;
  if (!chave) return res.status(503).json({ erro: 'sem_chave' });

  const citados = modelosCitados(pergunta.texto, dados.catalogo, referencia);
  pergunta.nota = notaDosModelos(citados);
  try {
    const texto = await perguntarAoGemini({
      instrucoes: instrucoesPara(dados),
      historico,
      chave,
      modelo: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    });
    return responder(res, {
      texto: limparSaida(texto, dados.loja.whatsappLink),
      origem: 'ia',
      citados: citados.map((m) => m.id),
      restantes: limite.restantes,
    });
  } catch (erro) {
    console.error('[chat] falha no Gemini:', erro.message);
    return res.status(502).json({ erro: 'ia_indisponivel' });
  }
}
