// Antes de cadastrar um iPhone, o servidor confere o aparelho na internet (Google Search pelo Gemini).
// Nome, armazenamentos, cores e ficha técnica vêm dessa busca, não da memória da IA.
// Se a busca falhar ou não achar o aparelho, nada é cadastrado.
import { gerarConteudo } from './gemini.js';

const GBS = [64, 128, 256, 512, 1024, 2048];
const limpar = (v, max) => String(v ?? '').replace(/[<>]/g, '').trim().slice(0, max);

function lerJson(texto) {
  const bloco = texto.match(/\{[\s\S]*\}/)?.[0];
  if (!bloco) return null;
  try { return JSON.parse(bloco); } catch { return null; }
}

export async function buscarFichaOficial({ nome, chave, modelo, hoje = new Date() }) {
  const pedido = `Hoje é ${hoje.toISOString().slice(0, 10)}. Pesquise o aparelho "${limpar(nome, 60)}" da Apple na internet, de preferência em apple.com/br e apple.com.
Responda só com um JSON, sem texto em volta, neste formato:
{"existe": true, "nome_oficial": "iPhone 17e", "lancamento": "fevereiro de 2026", "armazenamentos_gb": [256, 512],
 "cores": [{"nome": "nome oficial da cor em português do Brasil, como a Apple Brasil escreve", "hex": "#rrggbb aproximado"}],
 "ficha": [["Tela", "..."], ["Chip", "..."], ["Câmeras traseiras", "..."], ["Câmera frontal", "..."], ["Bateria", "até X h de reprodução de vídeo"], ["Material", "..."], ["Conector", "..."]],
 "descricao": "uma frase curta e factual sobre o aparelho"}
Regras: use só o que as fontes confirmam. Se o aparelho não existe ou não foi lançado, responda {"existe": false}. Se não achar um campo com certeza, deixe-o vazio. 1 TB = 1024.`;
  const resposta = await gerarConteudo({
    chave, modelo, limiteEmMs: 30000,
    corpo: {
      contents: [{ role: 'user', parts: [{ text: pedido }] }],
      tools: [{ google_search: {} }],
      generationConfig: { temperature: 0, maxOutputTokens: 2000 },
    },
  });
  const candidato = resposta.candidates?.[0];
  const dados = lerJson(candidato?.content?.parts?.map((p) => p.text ?? '').join('') ?? '');
  const fontes = [...new Set((candidato?.groundingMetadata?.groundingChunks ?? []).map((c) => c.web?.title || c.web?.uri).filter(Boolean))].slice(0, 4);
  if (!dados) throw new Error('busca sem JSON');
  if (!dados.existe) return { existe: false, fontes };
  return {
    existe: true,
    fontes,
    nome: limpar(dados.nome_oficial || nome, 60),
    lancamento: limpar(dados.lancamento, 40),
    armazenamentos: (dados.armazenamentos_gb ?? []).map(Number).filter((g) => GBS.includes(g)),
    cores: (dados.cores ?? []).map((c) => ({ nome: limpar(c?.nome, 40), hex: /^#[0-9a-f]{6}$/i.test(c?.hex ?? '') ? c.hex : '#888888' })).filter((c) => c.nome).slice(0, 12),
    ficha: (dados.ficha ?? []).filter((f) => Array.isArray(f) && f[0] && f[1]).map(([i, v]) => [limpar(i, 40), limpar(v, 160)]).slice(0, 10),
    descricao: limpar(dados.descricao, 120),
  };
}

const normalizar = (t) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();

// Junta a proposta da IA com os dados conferidos. Devolve a proposta pronta ou uma pergunta ao dono.
export function aplicarFichaOficial(proposta, oficial, nomeGb) {
  const pergunta = (fala) => ({ tipo: 'resposta', ouvi: proposta.ouvi, fala });
  if (!oficial.existe) return pergunta(`Não encontrei o ${proposta.dados.nome} nas fontes oficiais da Apple. Confere o nome do modelo?`);
  const d = { ...proposta.dados, nome: oficial.nome };
  if (oficial.armazenamentos.length) {
    const fora = d.precos.filter((p) => !oficial.armazenamentos.includes(p.armazenamento_gb));
    if (fora.length) return pergunta(`O ${oficial.nome} vem em ${oficial.armazenamentos.map(nomeGb).join(', ')}. ${fora.map((p) => nomeGb(p.armazenamento_gb)).join(' e ')} não existe nesse modelo. Qual armazenamento e preço você quer?`);
  }
  if (oficial.cores.length) {
    const casadas = [];
    for (const c of d.cores) {
      const o = oficial.cores.find((x) => normalizar(x.nome) === normalizar(c.nome)) ?? oficial.cores.find((x) => normalizar(x.nome).includes(normalizar(c.nome)) || normalizar(c.nome).includes(normalizar(x.nome)));
      if (!o) return pergunta(`O ${oficial.nome} não tem a cor ${c.nome}. As cores oficiais são: ${oficial.cores.map((x) => x.nome).join(', ')}. Qual delas?`);
      casadas.push({ ...c, nome: o.nome, hex: o.hex });
    }
    d.cores = casadas;
  }
  if (oficial.ficha.length) d.ficha = oficial.ficha;
  if (!d.descricao && oficial.descricao) d.descricao = oficial.descricao;
  const linhas = proposta.linhas.filter((l) => !l.startsWith('Cores:') && !l.startsWith('Ficha e fotos'));
  linhas.push(`Cores: ${d.cores.map((c) => (c.bateria ? `${c.nome} (${c.bateria}%)` : c.nome)).join(', ')}`);
  if (oficial.ficha.length) linhas.push(...oficial.ficha.slice(0, 3).map(([i, v]) => `${i}: ${v}`));
  linhas.push(d.copiar_de ? 'Fotos provisórias de um modelo parecido; troque depois no painel' : 'Sem fotos ainda: envie pelo painel');
  if (oficial.fontes.length) linhas.push(`Conferido em: ${oficial.fontes.join(', ')}`);
  return { ...proposta, dados: d, linhas, resumo: `Cadastrar ${d.nome} ${d.condicao}${oficial.lancamento ? `, lançado em ${oficial.lancamento}` : ''}` };
}
