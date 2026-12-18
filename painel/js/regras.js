// Regras do painel que não dependem da tela. Ficam aqui para serem testadas sem navegador.

export const INATIVIDADE_MAXIMA_MS = 2 * 24 * 60 * 60 * 1000;
export const LIMITE_DE_MUDANCA_DE_PRECO = 0.3;

export const sessaoExpirada = (ultimoUso, agora = Date.now()) =>
  !Number.isFinite(ultimoUso) || agora - ultimoUso > INATIVIDADE_MAXIMA_MS;

// Mudança de preço acima de 30% pede confirmação: protege de um zero a mais ou a menos.
export function mudancaGrande(antigo, novo) {
  if (!(antigo > 0)) return false;
  return Math.abs(novo - antigo) / antigo > LIMITE_DE_MUDANCA_DE_PRECO;
}

export const brl = (n) => Number(n).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
export const nomeGb = (g) => (g >= 1024 ? `${g / 1024} TB` : `${g} GB`);

// Lê "1.234,56", "1234.56", "R$ 9.499" e devolve número; texto inválido vira NaN.
export function lerPreco(texto) {
  const limpo = String(texto).replace(/[^\d,.]/g, '');
  if (!limpo) return NaN;
  const decimal = /,\d{1,2}$/.test(limpo) ? ',' : /\.\d{1,2}$/.test(limpo) ? '.' : null;
  const [inteiro, centavos = ''] = decimal ? [limpo.slice(0, limpo.lastIndexOf(decimal)), limpo.slice(limpo.lastIndexOf(decimal) + 1)] : [limpo];
  return Number(inteiro.replace(/[.,]/g, '') + (centavos ? `.${centavos}` : ''));
}

// Texto livre não pode levar < nem >: o banco recusa, então o painel avisa antes.
export const textoLimpo = (t) => !/[<>]/.test(t);

export function idDoModelo(nome, existentes = []) {
  const base = nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/iphone/g, '').replace(/pro max/g, 'pm').replace(/pro/g, 'p')
    .replace(/[^a-z0-9]+/g, '').slice(0, 12) || 'modelo';
  let id = base;
  for (let n = 2; existentes.includes(id); n++) id = `${base}-${n}`;
  return id;
}

// A ficha técnica é editada como texto, uma linha por item: "Tela: 6,3 polegadas".
export const textoDaFicha = (ficha) => ficha.map(([nome, valor]) => `${nome}: ${valor}`).join('\n');
export function fichaDoTexto(texto) {
  return texto.split('\n').map((l) => l.trim()).filter(Boolean).map((l) => {
    const i = l.indexOf(':');
    return i > 0 ? [l.slice(0, i).trim(), l.slice(i + 1).trim()] : ['Extra', l];
  });
}

// Fotos enviadas pelo painel são URLs do bucket; as antigas são nomes de arquivo do site.
export const fotoEnviada = (f) => /^https:\/\//.test(f);
export const miniaturaDe = (f) => f.replace(/\.(webp|jpg)$/, '-t.$1');
export function caminhoNoBucket(url, base) {
  const prefixo = `${base}/storage/v1/object/public/fotos/`;
  return url.startsWith(prefixo) ? decodeURIComponent(url.slice(prefixo.length)) : null;
}

/* ---------- histórico ---------- */

const pixDe = (v) => (v == null ? null : brl(v));

// Uma alteração do banco vira uma entrada legível: o que mudou, onde, de quanto para quanto.
// modelo(id) devolve { nome, condicao } do catálogo atual (ou undefined se o modelo sumiu).
export function entradaDoHistorico(a, modelo = () => undefined) {
  const linha = a.depois ?? a.antes ?? {};
  const antes = a.antes ?? {};
  const depois = a.depois ?? {};
  const nome = (id) => modelo(id)?.nome ?? id;
  const base = { id: a.id, origem: a.origem, quando: new Date(a.criada_em), desfeita: Boolean(a.desfeita_em), mudancas: [],
    modelo: a.tabela === 'produtos' ? linha.nome : nome(linha.produto_id) ?? linha.titulo };
  const mudou = (c) => JSON.stringify(antes[c]) !== JSON.stringify(depois[c]);

  if (a.tabela === 'precos') {
    const alvo = `${nome(linha.produto_id)} ${nomeGb(linha.armazenamento_gb)}`;
    if (a.acao === 'INSERT') return { ...base, tipo: 'preco', alvo, acao: 'Armazenamento adicionado', mudancas: [{ rotulo: 'Pix', para: pixDe(depois.pix) }] };
    if (a.acao === 'DELETE') return { ...base, tipo: 'preco', alvo, acao: 'Armazenamento removido', mudancas: [{ rotulo: 'Pix', de: pixDe(antes.pix) }] };
    const mudancas = [];
    if (Number(antes.pix) !== Number(depois.pix)) mudancas.push({ rotulo: 'Pix', de: pixDe(antes.pix), para: pixDe(depois.pix) });
    if (Number(antes.cartao) !== Number(depois.cartao)) mudancas.push({ rotulo: 'Cartão', de: pixDe(antes.cartao), para: pixDe(depois.cartao) });
    const subiu = Number(depois.pix) > Number(antes.pix);
    return { ...base, tipo: 'preco', alvo, acao: subiu ? 'Preço subiu' : 'Preço baixou', mudancas };
  }

  if (a.tabela === 'cores') {
    const seminovo = modelo(linha.produto_id)?.condicao === 'seminovo';
    const alvo = `${nome(linha.produto_id)}, ${linha.nome}`;
    const coisa = seminovo ? 'Unidade' : 'Cor';
    if (a.acao === 'INSERT') return { ...base, tipo: 'estoque', alvo, acao: `${coisa} adicionada` };
    if (a.acao === 'DELETE') return { ...base, tipo: 'estoque', alvo, acao: `${coisa} removida` };
    if (mudou('vendido')) return { ...base, tipo: 'estoque', alvo, acao: depois.vendido ? 'Vendido' : 'Voltou para a vitrine' };
    if (mudou('fotos')) {
      const n = (depois.fotos?.length ?? 0) - (antes.fotos?.length ?? 0);
      return { ...base, tipo: 'estoque', alvo, acao: n > 0 ? (n > 1 ? `${n} fotos adicionadas` : 'Foto adicionada') : n < 0 ? 'Foto removida' : 'Capa trocada' };
    }
    const mudancas = [];
    if (mudou('nome')) mudancas.push({ rotulo: 'Nome', de: antes.nome, para: depois.nome });
    if (mudou('bateria')) mudancas.push({ rotulo: 'Bateria', de: antes.bateria && `${antes.bateria}%`, para: depois.bateria && `${depois.bateria}%` });
    if (mudou('hex')) mudancas.push({ rotulo: 'Cor', de: antes.hex, para: depois.hex, cor: true });
    return { ...base, tipo: 'estoque', alvo, acao: 'Detalhes editados', mudancas };
  }

  if (a.tabela === 'produtos') {
    const alvo = linha.nome;
    if (a.acao === 'INSERT') return { ...base, tipo: 'modelo', alvo, acao: 'Modelo criado' };
    if (a.acao === 'DELETE') return { ...base, tipo: 'modelo', alvo, acao: 'Modelo apagado' };
    if (mudou('visivel')) return { ...base, tipo: 'modelo', alvo, acao: depois.visivel ? 'Voltou para o site' : 'Escondido do site' };
    if (mudou('lancamento')) return { ...base, tipo: 'modelo', alvo, acao: depois.lancamento ? 'Selo de lançamento ligado' : 'Selo de lançamento desligado' };
    const mudancas = [];
    if (mudou('nome')) mudancas.push({ rotulo: 'Nome', de: antes.nome, para: depois.nome });
    if (mudou('descricao')) mudancas.push({ rotulo: 'Descrição', para: depois.descricao });
    if (mudou('ficha')) mudancas.push({ rotulo: 'Ficha técnica', para: 'atualizada' });
    if (mudou('tamanho') || mudou('linha')) mudancas.push({ rotulo: 'Classificação', para: 'atualizada' });
    return { ...base, tipo: 'modelo', alvo, acao: 'Detalhes editados', mudancas };
  }

  if (a.tabela === 'promocoes') {
    const alvo = linha.produto_id ? `${nome(linha.produto_id)} ${linha.armazenamento_gb ? nomeGb(linha.armazenamento_gb) : ''}`.trim() : linha.titulo;
    if (a.acao === 'INSERT') {
      return { ...base, tipo: 'promocao', alvo, acao: 'Promoção criada', mudancas: depois.preco_pix ? [{ rotulo: 'Pix', para: pixDe(depois.preco_pix) }] : [] };
    }
    if (a.acao === 'DELETE') return { ...base, tipo: 'promocao', alvo, acao: 'Promoção apagada' };
    if (antes.ativa && !depois.ativa) return { ...base, tipo: 'promocao', alvo, acao: 'Promoção encerrada' };
    return { ...base, tipo: 'promocao', alvo, acao: 'Promoção alterada' };
  }

  return { ...base, tipo: 'modelo', alvo: a.tabela, acao: a.acao };
}

const DIA = 24 * 60 * 60 * 1000;
const inicioDoDia = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };

export function rotuloDoDia(data, agora = Date.now()) {
  const dias = Math.round((inicioDoDia(agora) - inicioDoDia(data)) / DIA);
  if (dias === 0) return 'Hoje';
  if (dias === 1) return 'Ontem';
  const texto = new Date(data).toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  return texto.charAt(0).toUpperCase() + texto.slice(1);
}

export function haQuanto(data, agora = Date.now()) {
  const s = Math.max(0, Math.round((agora - data) / 1000));
  if (s < 45) return 'agora';
  if (s < 3600) return `há ${Math.max(1, Math.round(s / 60))} min`;
  if (s < 6 * 3600) return `há ${Math.round(s / 3600)} h`;
  return new Date(data).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
}

// Dias, e dentro de cada dia, lotes: mudanças seguidas no mesmo item, pela mesma origem,
// com menos de 3 minutos entre uma e outra (ex.: salvar os 3 preços de um modelo).
export function agruparHistorico(entradas, agora = Date.now()) {
  const dias = [];
  for (const e of [...entradas].sort((a, b) => b.quando - a.quando)) {
    const rotulo = rotuloDoDia(e.quando, agora);
    let dia = dias.at(-1);
    if (!dia || dia.rotulo !== rotulo) dias.push((dia = { rotulo, lotes: [] }));
    const lote = dia.lotes.at(-1);
    const ultimo = lote?.itens.at(-1);
    const base = e.modelo ?? e.alvo;
    const mesmoAlvo = lote && lote.alvoBase === base && lote.origem === e.origem && lote.tipo === e.tipo;
    if (mesmoAlvo && ultimo.quando - e.quando < 3 * 60 * 1000) lote.itens.push(e);
    else dia.lotes.push({ alvoBase: base, origem: e.origem, tipo: e.tipo, itens: [e] });
  }
  return dias;
}

export const FILTROS_DO_HISTORICO = [
  ['todos', 'Tudo'], ['preco', 'Preços'], ['estoque', 'Estoque'], ['promocao', 'Promoções'], ['modelo', 'Modelos'], ['voz', 'Por voz'],
];

export function filtrarHistorico(entradas, filtro = 'todos', busca = '') {
  const termo = busca.trim().toLowerCase();
  return entradas.filter((e) => (filtro === 'todos' || (filtro === 'voz' ? e.origem === 'voz' : e.tipo === filtro))
    && (!termo || `${e.alvo} ${e.acao}`.toLowerCase().includes(termo)));
}

/* ---------- promoções relâmpago ---------- */

// Cores escuras o bastante para o texto branco da faixa ficar legível (contraste AA).
export const CORES_DE_DESTAQUE = [
  ['#d70015', 'Vermelho'], ['#c2410c', 'Laranja'], ['#141414', 'Preto'],
  ['#1f6f3d', 'Verde'], ['#0059b3', 'Azul'], ['#6b2fbf', 'Roxo'],
];

export const DURACOES = [['1', '1 hora'], ['3', '3 horas'], ['6', '6 horas'], ['hoje', 'Até 23:59 de hoje'], ['24', '1 dia'], ['72', '3 dias'], ['168', '7 dias'], ['ate', 'Até uma data']];

const HORA = 60 * 60 * 1000;

// Fim a partir do início e da duração escolhida. "hoje" fecha às 23:59 do dia em que começa.
export function fimDaPromocao(inicio, duracao, fimEscolhido) {
  if (duracao === 'ate') return fimEscolhido ? new Date(fimEscolhido).getTime() : NaN;
  if (duracao === 'hoje') {
    const d = new Date(inicio);
    d.setHours(23, 59, 0, 0);
    return d.getTime() > inicio ? d.getTime() : inicio + HORA;
  }
  return inicio + Number(duracao) * HORA;
}

export function estadoDaPromocao(pr, agora = Date.now()) {
  if (!pr.ativa || Date.parse(pr.fim) <= agora) return 'encerrada';
  return Date.parse(pr.inicio) > agora ? 'agendada' : 'no ar';
}

export function restante(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60);
  const z = (n) => String(n).padStart(2, '0');
  return d ? `${d}d ${h}h` : h ? `${h}h ${z(m)}min` : `${z(m)}:${z(s % 60)}`;
}

// Sem preço de cartão próprio, o cartão cai na mesma proporção do Pix (igual ao site).
export const cartaoProporcional = (pix, pixOriginal, cartaoOriginal) => Math.round((cartaoOriginal * pix) / pixOriginal);

export const desconto = (de, por) => Math.round((1 - por / de) * 100);

export const textoDaOferta = (nomeModelo, gb, pix) => `${nomeModelo} ${nomeGb(gb)} por ${brl(pix)} no Pix`;
