// Comandos de voz do dono. O Gemini escolhe uma das ferramentas abaixo; aqui o pedido é
// conferido contra o catálogo real e vira uma proposta que o painel mostra para confirmar.
// Nada é gravado aqui: quem grava é o painel, depois do toque do dono.

const reais = (v) => Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const nomeGb = (g) => (g >= 1024 ? `${g / 1024} TB` : `${g} GB`);
const LIMITE_DE_MUDANCA = 0.3;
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
- Em "ouvi", escreva o que ele falou, palavra por palavra.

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
export function validarComando(chamada, catalogo, promocoes, agora = Date.now()) {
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

    default:
      return recusa('Isso eu ainda não sei fazer. Tente pelo painel.', ouvido);
  }
}
