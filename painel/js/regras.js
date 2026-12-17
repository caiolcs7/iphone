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

// Chave de cada tabela, para achar a linha certa ao desfazer.
const CHAVES = { produtos: ['id'], precos: ['produto_id', 'armazenamento_gb'], cores: ['id'], promocoes: ['id'] };
// Colunas que o banco preenche sozinho e não podem ser escritas de volta.
const AUTOMATICAS = { produtos: ['atualizado_em'], cores: ['id'], promocoes: ['id', 'criada_em'] };

const escolher = (linha, campos) => Object.fromEntries(campos.map((c) => [c, linha[c]]));
const semAutomaticas = (tabela, linha) =>
  Object.fromEntries(Object.entries(linha).filter(([c]) => !(AUTOMATICAS[tabela] ?? []).includes(c)));

// O que fazer para voltar ao estado anterior a uma alteração do histórico.
export function planoDeDesfazer({ tabela, acao, antes, depois }) {
  const chaves = CHAVES[tabela];
  if (!chaves) return null;
  if (acao === 'INSERT') return { tabela, tipo: 'apagar', filtro: escolher(depois, chaves) };
  if (acao === 'DELETE') return { tabela, tipo: 'inserir', valores: semAutomaticas(tabela, antes) };
  if (acao === 'UPDATE') {
    const mudou = Object.keys(antes).filter((c) => JSON.stringify(antes[c]) !== JSON.stringify(depois[c]));
    const valores = semAutomaticas(tabela, escolher(antes, mudou));
    if (!Object.keys(valores).length) return null;
    return { tabela, tipo: 'atualizar', filtro: escolher(antes, chaves), valores };
  }
  return null;
}

const ROTULOS = {
  nome: 'nome', linha: 'linha', descricao: 'descrição', ficha: 'ficha técnica', visivel: 'visibilidade',
  lancamento: 'selo de lançamento', tamanho: 'tamanho', ordem: 'ordem', notas_quiz: 'notas do quiz',
  hex: 'cor', fotos: 'fotos', bateria: 'bateria', vendido: 'vendido',
};

// Frase curta para o histórico, ex.: "iPhone 17 Pro 256 GB: Pix R$ 9.499 → R$ 8.999".
export function descrever({ tabela, acao, antes, depois }, nomeDoModelo = (id) => id) {
  const linha = depois ?? antes;
  if (tabela === 'precos') {
    const alvo = `${nomeDoModelo(linha.produto_id)} ${nomeGb(linha.armazenamento_gb)}`;
    if (acao === 'INSERT') return `${alvo}: preço criado (Pix ${brl(depois.pix)})`;
    if (acao === 'DELETE') return `${alvo}: opção de armazenamento removida`;
    const partes = [];
    if (Number(antes.pix) !== Number(depois.pix)) partes.push(`Pix ${brl(antes.pix)} → ${brl(depois.pix)}`);
    if (Number(antes.cartao) !== Number(depois.cartao)) partes.push(`cartão ${brl(antes.cartao)} → ${brl(depois.cartao)}`);
    return `${alvo}: ${partes.join(', ') || 'sem mudança'}`;
  }
  if (tabela === 'cores') {
    const alvo = `${nomeDoModelo(linha.produto_id)} ${linha.nome}`;
    if (acao === 'INSERT') return `${alvo}: unidade adicionada`;
    if (acao === 'DELETE') return `${alvo}: unidade removida`;
    if (antes.vendido !== depois.vendido) return `${alvo}: ${depois.vendido ? 'marcado como vendido' : 'voltou para a vitrine'}`;
    if (antes.fotos.length !== depois.fotos.length) {
      return `${alvo}: ${depois.fotos.length > antes.fotos.length ? 'foto adicionada' : 'foto removida'}`;
    }
    return `${alvo}: ${camposMudados(antes, depois).join(', ')} alterado`;
  }
  if (tabela === 'produtos') {
    if (acao === 'INSERT') return `${linha.nome}: modelo criado`;
    if (acao === 'DELETE') return `${linha.nome}: modelo apagado`;
    if (antes.visivel !== depois.visivel) return `${linha.nome}: ${depois.visivel ? 'voltou a aparecer no site' : 'escondido do site'}`;
    return `${linha.nome}: ${camposMudados(antes, depois).join(', ')} alterado`;
  }
  if (tabela === 'promocoes') {
    if (acao === 'INSERT') return `Promoção "${linha.titulo}" criada`;
    if (acao === 'DELETE') return `Promoção "${linha.titulo}" apagada`;
    return `Promoção "${linha.titulo}" alterada`;
  }
  return `${tabela}: ${acao}`;
}

function camposMudados(antes, depois) {
  return Object.keys(ROTULOS).filter((c) => c in antes && JSON.stringify(antes[c]) !== JSON.stringify(depois[c])).map((c) => ROTULOS[c]);
}

/* ---------- promoções relâmpago ---------- */

// Cores escuras o bastante para o texto branco da faixa ficar legível (contraste AA).
export const CORES_DE_DESTAQUE = [
  ['#d70015', 'Vermelho'], ['#c2410c', 'Laranja'], ['#141414', 'Preto'],
  ['#1f6f3d', 'Verde'], ['#0059b3', 'Azul'], ['#6b2fbf', 'Roxo'],
];

export const DURACOES = [['1', '1 hora'], ['3', '3 horas'], ['6', '6 horas'], ['24', '24 horas'], ['hoje', 'Até 23:59 de hoje']];

const HORA = 60 * 60 * 1000;

// Fim a partir do início e da duração escolhida. "hoje" fecha às 23:59 do dia em que começa.
export function fimDaPromocao(inicio, duracao) {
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
