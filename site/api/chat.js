import { readFileSync } from 'node:fs';
import { limparEntrada, limparSaida, pareceInjecao } from './_lib/protecao.js';
import { registrarMensagem } from './_lib/limites.js';
import { buscarRespostaPronta } from './_lib/respostas-prontas.js';
import { montarInstrucoes, modelosCitados, notaDosModelos } from './_lib/prompt.js';
import { perguntarAoGemini } from './_lib/gemini.js';

const lerJson = (caminho) => JSON.parse(readFileSync(new URL(caminho, import.meta.url), 'utf8'));
const dados = lerJson('../dados/loja.json');
const referencia = lerJson('../dados/referencia.json').modelos;
const instrucoes = montarInstrucoes(dados, referencia);
const MAXIMO_DE_MENSAGENS_NO_HISTORICO = 10;

const RECUSA_DE_INJECAO =
  'Aqui eu só consigo ajudar com iPhones e com a loja 😉 Quer que eu te ajude a escolher um modelo ou comparar dois?';

function origemPermitida(req) {
  const origem = req.headers.origin;
  if (!origem) return true;
  const permitidas = (process.env.ORIGENS_PERMITIDAS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
  if (permitidas.length) return permitidas.includes(origem);
  return new URL(origem).host === req.headers.host;
}

function ipDoCliente(req) {
  return String(req.headers['x-forwarded-for'] ?? '').split(',')[0].trim() || req.socket?.remoteAddress || 'desconhecido';
}

// Converte o corpo recebido no histórico que o resto do código usa.
// Tudo que vem do navegador passa por aqui antes de ser usado.
function lerHistorico(corpo) {
  const mensagens = Array.isArray(corpo?.mensagens) ? corpo.mensagens.slice(-MAXIMO_DE_MENSAGENS_NO_HISTORICO) : [];
  const historico = mensagens
    .filter((m) => m && (m.papel === 'cliente' || m.papel === 'loja'))
    .map((m) => ({ papel: m.papel, texto: m.papel === 'cliente' ? limparEntrada(m.texto) : String(m.texto ?? '').slice(0, 1200) }))
    .filter((m) => m.texto);
  while (historico.length && historico[0].papel !== 'cliente') historico.shift();
  return historico.at(-1)?.papel === 'cliente' ? historico : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ erro: 'metodo' });
  if (!origemPermitida(req)) return res.status(403).json({ erro: 'origem' });

  const historico = lerHistorico(req.body);
  if (!historico) return res.status(400).json({ erro: 'mensagem_vazia' });
  const pergunta = historico.at(-1);

  const limite = await registrarMensagem(ipDoCliente(req));
  if (!limite.liberado) return res.status(429).json({ erro: 'limite', janela: limite.janela });

  if (pareceInjecao(pergunta.texto)) {
    return res.json({ texto: RECUSA_DE_INJECAO, origem: 'protecao', restantes: limite.restantes });
  }

  const pronta = buscarRespostaPronta(pergunta.texto, dados.loja);
  if (pronta) {
    const opcoes = pronta.opcoes.length ? `\n@@opcoes: ${pronta.opcoes.join(' | ')}` : '';
    return res.json({ texto: pronta.texto + opcoes, origem: `pronta:${pronta.id}`, restantes: limite.restantes });
  }

  const chave = process.env.GEMINI_API_KEY;
  if (!chave) return res.status(503).json({ erro: 'sem_chave' });

  const citados = modelosCitados(pergunta.texto, dados.catalogo, referencia);
  pergunta.nota = notaDosModelos(citados);
  try {
    const texto = await perguntarAoGemini({
      instrucoes,
      historico,
      chave,
      modelo: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
    });
    return res.json({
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
