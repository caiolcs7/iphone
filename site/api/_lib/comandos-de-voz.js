// Comandos de voz do dono. O Gemini escolhe uma das ferramentas abaixo; aqui o pedido é
// conferido contra o catálogo real e vira uma proposta que o painel mostra para confirmar.
// Nada é gravado aqui: quem grava é o painel, depois do toque do dono.

const reais = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const nomeGb = (g) => (g >= 1024 ? `${g / 1024} TB` : `${g} GB`);
const LIMITE_DE_MUDANCA = 0.3;

// Números que o dono realmente disse ou mandou. Serve para barrar preço inventado pela IA.
const UNIDADES = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, trezentos: 300, quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900 };
export function numerosDe(texto) {
  const t = String(texto ?? '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const achados = new Set();
  for (const m of t.matchAll(/\d[\d.]*(?:,\d+)?(?:\s*mil)?/g)) {
    let bruto = m[0];
    const mil = /mil$/.test(bruto);
    bruto = bruto.replace(/\s*mil$/, '');
    let n = bruto.includes(',') ? Number(bruto.replace(/\./g, '').replace(',', '.')) : Number(bruto.replace(/\./g, ''));
    if (mil) n *= 1000;
    if (Number.isFinite(n)) achados.add(Math.round(n));
  }
  // por extenso: "cinco mil e duzentos", "5 mil e 200", "oito e novecentos" (= 8900)
  const palavras = t.replace(/[^a-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  let total = 0, parcial = 0, viu = false;
  const fechar = () => { if (viu) achados.add(total + parcial); total = 0; parcial = 0; viu = false; };
  for (let i = 0; i < palavras.length; i++) {
    const w = palavras[i];
    const v = UNIDADES[w] ?? (/^\d+$/.test(w) ? Number(w) : null);
    if (v !== null) { parcial += v; viu = true; }
    else if (w === 'mil' && viu) { total += (parcial || 1) * 1000; parcial = 0; }
    else if (w === 'e' && viu) {
      const prox = UNIDADES[palavras[i + 1]] ?? (/^\d+$/.test(palavras[i + 1] ?? '') ? Number(palavras[i + 1]) : null);
      if (prox !== null && !total && parcial < 100 && prox >= 100) { total = parcial * 1000; parcial = 0; } // "oito e novecentos"
    } else fechar();
  }
  fechar();
  return achados;
}
const foiDito = (valor, fonte) => !fonte || numerosDe(fonte).has(Math.round(Number(valor)));
const MAXIMO_DE_ITENS = 200;
const GBS = [64, 128, 256, 512, 1024, 2048];
const cartaoPadrao = (pix) => Math.round((pix * 1.105) / 100) * 100 - 1;
const limpar = (v, max) => String(v ?? '').replace(/[<>]/g, '').trim().slice(0, max);
function idNovo(nome, condicao, existentes) {
  const base = nome.toLowerCase().replace(/^iphone\s*/, '').replace(/pro max/g, 'pm').replace(/pro/g, 'p').replace(/plus/g, 'plus').replace(/[^a-z0-9]/g, '') + (condicao === 'seminovo' ? 's' : '');
  let id = base || 'modelo';
  for (let i = 2; existentes.includes(id); i++) id = `${base}${i}`;
  return id;
}
const HORA = 3600_000;
const FUSO_DE_BRASILIA = -3 * HORA; // o Brasil não tem horário de verão desde 2019

const ouvi = { type: 'string', description: 'Transcrição literal do que o dono falou.' };

export const FERRAMENTAS = [
  {
    name: 'alterar_preco',
    description: 'Muda o preço de um armazenamento de um modelo. Use para "baixa", "sobe", "muda o preço", "coloca por".',
    parameters: {
      type: 'object',
      properties: {
        ouvi,
        produto_id: { type: 'string', description: 'id entre colchetes no catálogo, ex.: 17p' },
        armazenamento_gb: { type: 'integer', description: '64, 128, 256, 512 ou 1024 (1 TB)' },
        pix: { type: 'number', description: 'novo preço no Pix em reais' },
        cartao: { type: 'number', description: 'novo preço total no cartão em reais, só se o dono falou' },
      },
      required: ['ouvi', 'produto_id', 'armazenamento_gb', 'pix'],
    },
  },
  {
    name: 'marcar_vendido',
    description: 'Marca uma unidade ou cor como vendida (sai do site) ou devolve para a vitrine.',
    parameters: {
      type: 'object',
      properties: {
        ouvi,
        unidade_id: { type: 'integer', description: 'número depois de # na lista de unidades' },
        vendido: { type: 'boolean' },
      },
      required: ['ouvi', 'unidade_id', 'vendido'],
    },
  },
  {
    name: 'mostrar_ou_esconder_modelo',
    description: 'Esconde um modelo inteiro do site ou volta a mostrar.',
    parameters: {
      type: 'object',
      properties: { ouvi, produto_id: { type: 'string' }, visivel: { type: 'boolean' } },
      required: ['ouvi', 'produto_id', 'visivel'],
    },
  },
  {
    name: 'criar_promocao',
    description: 'Cria uma promoção relâmpago: preço menor por tempo limitado, com faixa e contagem regressiva no site.',
    parameters: {
      type: 'object',
      properties: {
        ouvi,
        produto_id: { type: 'string' },
        armazenamento_gb: { type: 'integer' },
        preco_pix: { type: 'number', description: 'preço promocional no Pix em reais' },
        duracao_horas: { type: 'number', description: 'quantas horas dura, se o dono falou' },
        ate_fim_do_dia: { type: 'boolean', description: 'true se o dono falou "até o fim do dia", "só hoje" ou "até meia-noite"' },
      },
      required: ['ouvi', 'produto_id', 'armazenamento_gb', 'preco_pix'],
    },
  },
  {
    name: 'encerrar_promocao',
    description: 'Encerra agora uma promoção que está no ar.',
    parameters: {
      type: 'object',
      properties: { ouvi, promocao_id: { type: 'integer', description: 'número depois de # na lista de promoções' } },
      required: ['ouvi', 'promocao_id'],
    },
  },
  {
    name: 'atualizar_precos',
    description: 'Muda vários preços de uma vez, por exemplo vindos de uma planilha ou lista de preços. Também serve para adicionar um armazenamento novo a um modelo.',
    parameters: {
      type: 'object',
      properties: {
        ouvi,
        itens: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              produto_id: { type: 'string' },
              armazenamento_gb: { type: 'integer' },
              pix: { type: 'number' },
              cartao: { type: 'number', description: 'total no cartão, só se a planilha ou o dono trouxe' },
            },
            required: ['produto_id', 'armazenamento_gb', 'pix'],
          },
        },
      },
      required: ['ouvi', 'itens'],
    },
  },
  {
    name: 'atualizar_estoque',
    description: 'Marca várias unidades ou cores como vendidas/esgotadas ou de volta ao estoque, por exemplo vindas de uma planilha de estoque.',
    parameters: {
      type: 'object',
      properties: {
        ouvi,
        itens: {
          type: 'array',
          items: {
            type: 'object',
            properties: { unidade_id: { type: 'integer' }, vendido: { type: 'boolean', description: 'true = esgotado/vendido, false = tem em estoque' } },
            required: ['unidade_id', 'vendido'],
          },
        },
      },
      required: ['ouvi', 'itens'],
    },
  },
  {
    name: 'cadastrar_modelo',
    description: 'Cadastra um modelo novo no site (lacrado ou seminovo), com preços e cores. Use também para pôr um modelo que já existe como lacrado na lista de seminovos, ou o contrário.',
    parameters: {
      type: 'object',
      properties: {
        ouvi,
        nome: { type: 'string', description: 'nome oficial, ex.: iPhone 17e' },
        condicao: { type: 'string', enum: ['lacrado', 'seminovo'] },
        linha: { type: 'string', description: 'número da geração, ex.: 17' },
        descricao: { type: 'string', description: 'uma frase curta e factual sobre o modelo' },
        copiar_de: { type: 'string', description: 'id de um modelo do catálogo com o mesmo desenho, para copiar ficha técnica e fotos' },
        ficha: {
          type: 'array', description: 'ficha técnica real do aparelho, só se não houver copiar_de do mesmo aparelho',
          items: { type: 'object', properties: { item: { type: 'string' }, valor: { type: 'string' } }, required: ['item', 'valor'] },
        },
        precos: {
          type: 'array',
          items: { type: 'object', properties: { armazenamento_gb: { type: 'integer' }, pix: { type: 'number' }, cartao: { type: 'number' } }, required: ['armazenamento_gb', 'pix'] },
        },
        cores: {
          type: 'array',
          items: { type: 'object', properties: { nome: { type: 'string' }, hex: { type: 'string', description: '#rrggbb aproximado da cor oficial' }, bateria: { type: 'integer', description: 'só seminovo, % de saúde' } }, required: ['nome'] },
        },
      },
      required: ['ouvi', 'nome', 'condicao', 'precos', 'cores'],
    },
  },
  {
    name: 'responder',
    description: 'Responde uma pergunta sobre o catálogo, pede o que faltou (modelo, armazenamento, valor) ou avisa que não entendeu. Não muda nada.',
    parameters: {
      type: 'object',
      properties: { ouvi, resposta: { type: 'string', description: 'frase curta, falada, em português do Brasil' } },
      required: ['ouvi', 'resposta'],
    },
  },
];

export function montarInstrucoesDeVoz(catalogo, promocoes) {
  const modelos = catalogo.map((p) => {
    const precos = p.precos.map((x) => `${nomeGb(x.armazenamento_gb)}: Pix ${reais(x.pix)}, cartão ${reais(x.cartao)}`).join('; ');
    const unidades = p.cores.map((c) => `#${c.id} ${c.nome}${c.bateria ? ` bateria ${c.bateria}%` : ''}${c.vendido ? ' (vendido)' : ''}`).join(', ');
    return `[${p.id}] ${p.nome}, ${p.condicao}${p.visivel ? '' : ', escondido do site'}. Preços: ${precos}. Unidades: ${unidades}.`;
  }).join('\n');
  const promos = promocoes.length
    ? promocoes.map((pr) => `#${pr.id} ${pr.produto_id ?? 'aviso'} ${pr.armazenamento_gb ? nomeGb(pr.armazenamento_gb) : ''} por ${pr.preco_pix ? reais(pr.preco_pix) : '-'}`).join('\n')
    : 'nenhuma';

  return `Você é o assistente de voz do dono de uma loja de iPhone. Ele fala um pedido curto e você escolhe UMA ferramenta.

Regras:
- Use somente ids e números das listas abaixo. Nunca invente modelo, unidade ou promoção.
- Modelo exato: "17 Pro" não é "17 Pro Max". Se o modelo tem um armazenamento só, use esse. Se tem vários e o dono não disse qual, use responder para perguntar.
- Valores em reais. "oito e novecentos", "8.900" e "oito mil e novecentos" são 8900. "baixa 500" é o preço atual menos 500. "10% de desconto" é o preço atual vezes 0,9.
- Unidade vendida: ache pela cor e, no seminovo, pela bateria se ele falar.
- Promoção sem prazo falado: deixe duracao_horas vazio.
- Perguntas ("quanto tá o 16 Pro?", "o que tem de seminovo?"): responder com a informação da lista.
- Pedido fora da loja, áudio vazio ou confuso: responder dizendo o que não entendeu.
- Em "ouvi", escreva o que ele falou, palavra por palavra. Se ele mandou um arquivo, resuma em poucas palavras o que veio.
- Planilha ou lista de preços (texto, CSV ou foto): use atualizar_precos com todas as linhas que você reconhecer no catálogo. Ligue cada linha ao modelo e armazenamento certos; lacrado e seminovo são modelos diferentes (se a planilha não disser, é lacrado quando existir lacrado). Ignore linhas que não estão no catálogo, a menos que o dono peça para cadastrar.
- Planilha de estoque: use atualizar_estoque. Quantidade 0, "esgotado", "vendido" ou "não" é vendido true. Quantidade maior que 0 ou "sim" é vendido false. Inclua só as unidades que aparecem na planilha.
- Modelo novo ("adiciona o 17e", "põe o 17 nos seminovos"): use cadastrar_modelo. O servidor confere nome, armazenamentos, cores e ficha técnica na internet; você só precisa acertar o nome e o que o dono pediu. Em copiar_de use o mesmo aparelho em outra condição, se existir no catálogo, ou o de desenho mais parecido (só para as fotos provisórias).
- Preço de modelo novo: só o que o dono falou. Nunca estime nem copie preço. Se ele não disse o preço de algum armazenamento, use responder e pergunte.
- Seminovo: uma cor por unidade. Se ele não disse a cor ou a bateria de cada unidade, pergunte. Lacrado sem cores faladas: pergunte quais cores ele tem.

Dúvida:
- Você nunca decide sozinho quando há dúvida. Pergunte com responder, numa frase curta, dando as opções. Exemplos de dúvida: modelo ou armazenamento que pode ser mais de um, cor que não existe no catálogo, valor que não ficou claro, linha de planilha que bate com dois modelos, pedido que mudaria muita coisa de uma vez sem ele ter dito.
- Use a conversa anterior para entender respostas curtas como "o de 256", "sim", "os dois" ou "5.200".
- Não invente nada: preço, bateria, cor, quantidade e ids saem só do que o dono disse, da planilha ou do catálogo abaixo.
- Nunca cadastre um modelo que já existe com a mesma condição; nesse caso responda que ele já está no catálogo.

Catálogo:
${modelos}

Promoções no ar:
${promos}`;
}

function fimDoDiaEmBrasilia(agora) {
  const dia = 24 * HORA;
  const inicioDoDia = Math.floor((agora + FUSO_DE_BRASILIA) / dia) * dia - FUSO_DE_BRASILIA;
  return inicioDoDia + dia - 60_000; // 23:59
}

const recusa = (texto, ouvido = '') => ({ tipo: 'resposta', ouvi: ouvido, fala: texto });

// Transforma a chamada do Gemini numa proposta conferida. Qualquer coisa estranha vira uma resposta falada.
export function validarComando(chamada, catalogo, promocoes, agora = Date.now(), fontes = {}) {
  if (!chamada?.name) return recusa('Não consegui entender. Pode repetir?');
  const a = chamada.args ?? {};
  const ouvido = String(a.ouvi ?? '').slice(0, 300);
  const produto = catalogo.find((p) => p.id === a.produto_id);
  const preco = produto?.precos.find((x) => x.armazenamento_gb === Number(a.armazenamento_gb));
  const nome = (p, g) => `${p.nome} ${nomeGb(g)}`;

  switch (chamada.name) {
    case 'responder':
      return recusa(String(a.resposta ?? 'Não entendi. Pode repetir?').slice(0, 400), ouvido);

    case 'alterar_preco': {
      if (!produto || !preco) return recusa('Não achei esse modelo ou armazenamento. Pode falar de novo?', ouvido);
      const pix = Math.round(Number(a.pix));
      if (!(pix > 0)) return recusa('Não entendi o valor. Quanto fica no Pix?', ouvido);
      const pixAtual = Number(preco.pix);
      const cartaoAtual = Number(preco.cartao);
      const cartao = a.cartao > 0 ? Math.round(Number(a.cartao)) : Math.round((cartaoAtual * pix) / pixAtual);
      if (pix === pixAtual && cartao === cartaoAtual) return recusa(`O ${nome(produto, preco.armazenamento_gb)} já está ${reais(pix)} no Pix.`, ouvido);
      return {
        tipo: 'proposta', ouvi: ouvido, acao: 'alterar_preco',
        dados: { produto_id: produto.id, armazenamento_gb: preco.armazenamento_gb, pix, cartao },
        resumo: `${nome(produto, preco.armazenamento_gb)}: Pix ${reais(pixAtual)} → ${reais(pix)}, cartão ${reais(cartaoAtual)} → ${reais(cartao)}`,
        fala: `Mudar o ${nome(produto, preco.armazenamento_gb)} para ${reais(pix)} no Pix. Confirma?`,
        grande: Math.abs(pix - pixAtual) / pixAtual > LIMITE_DE_MUDANCA,
      };
    }

    case 'marcar_vendido': {
      const dono = catalogo.find((p) => p.cores.some((c) => c.id === Number(a.unidade_id)));
      const unidade = dono?.cores.find((c) => c.id === Number(a.unidade_id));
      if (!unidade) return recusa('Não achei essa unidade. Fala o modelo e a cor de novo?', ouvido);
      const vendido = a.vendido !== false;
      const alvo = `${dono.nome} ${unidade.nome}${unidade.bateria ? ` (bateria ${unidade.bateria}%)` : ''}`;
      if (unidade.vendido === vendido) return recusa(`O ${alvo} já está ${vendido ? 'como vendido' : 'na vitrine'}.`, ouvido);
      return {
        tipo: 'proposta', ouvi: ouvido, acao: 'marcar_vendido',
        dados: { cor_id: unidade.id, vendido },
        resumo: `${alvo}: ${vendido ? 'vendido, sai do site' : 'volta para a vitrine'}`,
        fala: `${vendido ? 'Marcar como vendido' : 'Voltar para a vitrine'} o ${alvo}. Confirma?`,
        grande: false,
      };
    }

    case 'mostrar_ou_esconder_modelo': {
      if (!produto) return recusa('Não achei esse modelo. Pode repetir?', ouvido);
      const visivel = a.visivel !== false;
      if (produto.visivel === visivel) return recusa(`O ${produto.nome} já está ${visivel ? 'no site' : 'escondido'}.`, ouvido);
      return {
        tipo: 'proposta', ouvi: ouvido, acao: 'visibilidade',
        dados: { produto_id: produto.id, visivel },
        resumo: `${produto.nome}: ${visivel ? 'volta a aparecer no site' : 'escondido do site'}`,
        fala: `${visivel ? 'Mostrar' : 'Esconder'} o ${produto.nome} no site. Confirma?`,
        grande: !visivel,
      };
    }

    case 'criar_promocao': {
      if (!produto || !preco) return recusa('Para qual modelo e armazenamento é a promoção?', ouvido);
      const pix = Math.round(Number(a.preco_pix));
      const pixAtual = Number(preco.pix);
      if (!(pix > 0) || pix >= pixAtual) return recusa(`A promoção precisa ser menor que o preço de hoje, ${reais(pixAtual)}.`, ouvido);
      const horas = Number(a.duracao_horas);
      const fim = a.ate_fim_do_dia ? fimDoDiaEmBrasilia(agora) : agora + (horas > 0 && horas <= 72 ? horas : 3) * HORA;
      const ate = new Date(fim).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      const texto = `${nome(produto, preco.armazenamento_gb)} por ${reais(pix)} no Pix`;
      return {
        tipo: 'proposta', ouvi: ouvido, acao: 'criar_promocao',
        dados: { titulo: 'Promoção relâmpago', texto, produto_id: produto.id, armazenamento_gb: preco.armazenamento_gb, preco_pix: pix, fim: new Date(fim).toISOString() },
        resumo: `Relâmpago: ${nome(produto, preco.armazenamento_gb)} de ${reais(pixAtual)} por ${reais(pix)} no Pix, agora até ${ate}`,
        fala: `Promoção do ${nome(produto, preco.armazenamento_gb)} por ${reais(pix)} até ${ate.split(', ')[1]}. Confirma?`,
        grande: (pixAtual - pix) / pixAtual > LIMITE_DE_MUDANCA,
      };
    }

    case 'encerrar_promocao': {
      const pr = promocoes.find((x) => x.id === Number(a.promocao_id));
      if (!pr) return recusa('Não achei essa promoção no ar.', ouvido);
      const alvo = pr.produto_id ? catalogo.find((p) => p.id === pr.produto_id)?.nome ?? pr.titulo : pr.titulo;
      return {
        tipo: 'proposta', ouvi: ouvido, acao: 'encerrar_promocao',
        dados: { promocao_id: pr.id },
        resumo: `Encerrar a promoção do ${alvo}`,
        fala: `Encerrar a promoção do ${alvo}. Confirma?`,
        grande: false,
      };
    }

    case 'atualizar_precos': {
      const itens = Array.isArray(a.itens) ? a.itens.slice(0, MAXIMO_DE_ITENS) : [];
      const mudancas = [];
      const vistos = new Set();
      let grande = false;
      for (const it of itens) {
        const p = catalogo.find((x) => x.id === it?.produto_id);
        const gb = Number(it?.armazenamento_gb);
        const pix = Math.round(Number(it?.pix));
        if (!p || !GBS.includes(gb) || !(pix > 0) || pix > 100000 || vistos.has(`${p.id}:${gb}`)) continue;
        if (fontes.planilha && !foiDito(pix, fontes.planilha)) continue; // valor que não está na planilha não entra
        vistos.add(`${p.id}:${gb}`);
        const atual = p.precos.find((x) => x.armazenamento_gb === gb);
        const cartao = it.cartao > 0 && it.cartao >= pix ? Math.round(Number(it.cartao)) : atual ? Math.round((Number(atual.cartao) * pix) / Number(atual.pix)) : cartaoPadrao(pix);
        if (atual && pix === Number(atual.pix) && cartao === Number(atual.cartao)) continue;
        if (atual && Math.abs(pix - Number(atual.pix)) / Number(atual.pix) > LIMITE_DE_MUDANCA) grande = true;
        mudancas.push({ item: { produto_id: p.id, armazenamento_gb: gb, pix, cartao }, linha: atual ? `${nome(p, gb)}: ${reais(atual.pix)} → ${reais(pix)}` : `${nome(p, gb)}: novo, ${reais(pix)}` });
      }
      if (!mudancas.length) return recusa(itens.length ? 'Os preços que reconheci já estão iguais no site.' : 'Não achei preços do catálogo nesse pedido.', ouvido);
      return {
        tipo: 'proposta', ouvi: ouvido, acao: 'precos_lote',
        dados: { itens: mudancas.map((m) => m.item) },
        resumo: `${mudancas.length} ${mudancas.length > 1 ? 'preços' : 'preço'} no Pix`,
        linhas: mudancas.map((m) => m.linha),
        fala: `Achei ${mudancas.length} ${mudancas.length > 1 ? 'preços para mudar' : 'preço para mudar'}. Confere e confirma?`,
        grande,
      };
    }

    case 'atualizar_estoque': {
      const itens = Array.isArray(a.itens) ? a.itens.slice(0, MAXIMO_DE_ITENS) : [];
      const mudancas = [];
      for (const it of itens) {
        const p = catalogo.find((x) => x.cores.some((c) => c.id === Number(it?.unidade_id)));
        const c = p?.cores.find((x) => x.id === Number(it?.unidade_id));
        const vendido = it?.vendido !== false;
        if (!c || c.vendido === vendido || mudancas.some((m) => m.item.cor_id === c.id)) continue;
        mudancas.push({ item: { cor_id: c.id, vendido }, linha: `${p.nome} ${c.nome}${c.bateria ? ` (${c.bateria}%)` : ''}: ${vendido ? 'esgotado' : 'em estoque'}` });
      }
      if (!mudancas.length) return recusa(itens.length ? 'O estoque já está igual ao que você mandou.' : 'Não achei unidades do catálogo nesse pedido.', ouvido);
      return {
        tipo: 'proposta', ouvi: ouvido, acao: 'estoque_lote',
        dados: { itens: mudancas.map((m) => m.item) },
        resumo: `${mudancas.length} ${mudancas.length > 1 ? 'mudanças' : 'mudança'} no estoque`,
        linhas: mudancas.map((m) => m.linha),
        fala: `Achei ${mudancas.length} ${mudancas.length > 1 ? 'mudanças' : 'mudança'} no estoque. Confere e confirma?`,
        grande: false,
      };
    }

    case 'cadastrar_modelo': {
      const nomeNovo = limpar(a.nome, 60);
      const condicao = a.condicao === 'seminovo' ? 'seminovo' : 'lacrado';
      if (!/^iphone\s/i.test(nomeNovo)) return recusa('Qual o nome do modelo? Por exemplo, iPhone 17e.', ouvido);
      if (catalogo.some((p) => p.nome.toLowerCase() === nomeNovo.toLowerCase() && p.condicao === condicao)) return recusa(`O ${nomeNovo} ${condicao} já está no catálogo.`, ouvido);
      const precos = [];
      for (const x of Array.isArray(a.precos) ? a.precos.slice(0, 6) : []) {
        const gb = Number(x?.armazenamento_gb); const pix = Math.round(Number(x?.pix));
        if (!GBS.includes(gb) || !(pix > 0) || pix > 100000 || precos.some((y) => y.armazenamento_gb === gb)) continue;
        precos.push({ armazenamento_gb: gb, pix, cartao: x.cartao >= pix ? Math.round(Number(x.cartao)) : cartaoPadrao(pix) });
      }
      precos.sort((x, y) => x.armazenamento_gb - y.armazenamento_gb);
      const cores = (Array.isArray(a.cores) ? a.cores.slice(0, 12) : []).map((c) => ({
        nome: limpar(c?.nome, 40),
        hex: /^#[0-9a-f]{6}$/i.test(c?.hex ?? '') ? c.hex : '#888888',
        bateria: condicao === 'seminovo' ? Math.min(100, Math.max(1, Math.round(Number(c?.bateria) || 100))) : null,
      })).filter((c) => c.nome);
      if (!precos.length || !cores.length) return recusa('Para cadastrar, preciso do preço no Pix de cada armazenamento e das cores. Quais são?', ouvido);
      if (fontes.dono !== undefined && precos.some((x) => !foiDito(x.pix, fontes.dono))) {
        return recusa(`Qual o preço no Pix do ${nomeNovo} ${condicao}${precos.length > 1 ? ` em cada armazenamento (${precos.map((x) => nomeGb(x.armazenamento_gb)).join(', ')})` : ''}? Não coloco preço que você não falou.`, ouvido);
      }
      const copiar = catalogo.find((p) => p.id === a.copiar_de)?.id ?? null;
      const ficha = (Array.isArray(a.ficha) ? a.ficha.slice(0, 10) : []).map((f) => [limpar(f?.item, 40), limpar(f?.valor, 160)]).filter(([i, v]) => i && v);
      const id = idNovo(nomeNovo, condicao, catalogo.map((p) => p.id));
      const linhas = [
        ...precos.map((x) => `${nomeGb(x.armazenamento_gb)}: ${reais(x.pix)} no Pix, ${reais(x.cartao)} no cartão`),
        `Cores: ${cores.map((c) => (c.bateria ? `${c.nome} (${c.bateria}%)` : c.nome)).join(', ')}`,
        copiar ? `Ficha e fotos copiadas do ${catalogo.find((p) => p.id === copiar).nome}` : 'Sem fotos ainda: envie pelo painel',
      ];
      return {
        tipo: 'proposta', ouvi: ouvido, acao: 'cadastrar_modelo',
        dados: { id, nome: nomeNovo, condicao, linha: limpar(a.linha, 10) || (nomeNovo.match(/\d+/)?.[0] ?? ''), descricao: limpar(a.descricao, 120), copiar_de: copiar, ficha, precos, cores },
        resumo: `Cadastrar ${nomeNovo} ${condicao}`,
        linhas,
        fala: `Cadastrar o ${nomeNovo} ${condicao}. Confere os preços e confirma?`,
        grande: false,
      };
    }

    default:
      return recusa('Isso eu ainda não sei fazer. Tente pelo painel.', ouvido);
  }
}
