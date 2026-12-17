import * as R from './regras.js';
import { ligarVoz } from './voz.js';

const URL_BANCO = 'https://mndmbokyptnpzhvsigvp.supabase.co';
const CHAVE_PUBLICA = 'sb_publishable_eEXzmbKW6LrekUtFkGHaTQ_GHLgoQN0';
const SITE = 'https://lca-store.vercel.app';
// Chave pública do Cloudflare Turnstile. Vazia = sem CAPTCHA na tela (o Supabase também não exige).
const TURNSTILE_SITE_KEY = '';

const LADO_MAXIMO_DA_FOTO = 2400;
const LADO_DA_MINIATURA = 640;
const LIMITE_POR_ARQUIVO = 5 * 1024 * 1024;
const LIMITE_DA_PASTA = 700 * 1024 * 1024;
const CHAVE_ULTIMO_USO = 'lca-painel-ultimo-uso';
const ARMAZENAMENTOS = [64, 128, 256, 512, 1024, 2048];

const banco = window.supabase.createClient(URL_BANCO, CHAVE_PUBLICA, { auth: { persistSession: true, autoRefreshToken: true } });
const $ = (id) => document.getElementById(id);
const conteudo = $('conteudo');

const estado = {
  produtos: [], promocoes: [], alteracoes: [], espaco: 0, carregado: false,
  filtroCatalogo: 'todos', buscaCatalogo: '',
  filtroHistorico: 'todos', buscaHistorico: '', limiteHistorico: 120,
};
let editor = null; // rascunho do modelo aberto
let canal = null;

/* ================= utilidades de tela ================= */

// Monta elementos sem innerHTML: texto do banco nunca vira HTML.
export function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style') for (const [p, val] of Object.entries(v)) e.style.setProperty(p, val);
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat(Infinity)) if (f != null && f !== false) e.append(f);
  return e;
}

export function icone(nome, classe) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  if (classe) svg.setAttribute('class', classe);
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${nome}`);
  svg.append(use);
  return svg;
}

export function aviso(texto, { tipo = 'ok', acao } = {}) {
  const caixa = $('avisos');
  caixa.replaceChildren();
  const item = el('div', { class: `aviso ${tipo}`, role: tipo === 'erro' ? 'alert' : 'status' },
    icone(tipo === 'erro' ? 'i-alerta' : 'i-check'), el('span', {}, texto),
    acao && el('button', { onclick: () => { fechar(); acao.fn(); } }, acao.rotulo));
  caixa.append(item);
  let tempo = setTimeout(fechar, acao ? 7000 : tipo === 'erro' ? 6500 : 3800);
  item.addEventListener('pointerenter', () => clearTimeout(tempo));
  item.addEventListener('pointerleave', () => { tempo = setTimeout(fechar, 2500); });
  function fechar() { clearTimeout(tempo); item.classList.add('sai'); setTimeout(() => item.remove(), 260); }
}

export function confirmar(titulo, texto, rotulo = 'Confirmar', perigo = false) {
  const d = $('dialogoConfirmar');
  $('confirmarTitulo').textContent = titulo;
  $('confirmarTexto').textContent = texto;
  $('confirmarSim').textContent = rotulo;
  d.classList.toggle('perigo', perigo);
  d.returnValue = '';
  d.showModal();
  return new Promise((ok) => d.addEventListener('close', () => ok(d.returnValue === 'sim'), { once: true }));
}

export function mensagemDeErro(erro) {
  const m = String(erro?.message ?? erro);
  if (/texto_limpo/.test(m)) return 'Não use os sinais < ou > nos textos.';
  if (/já foi desfeita/.test(m)) return 'Essa alteração já tinha sido desfeita.';
  if (/duplicate key|already exists/.test(m)) return 'Isso já existe.';
  if (/row-level security|permission|sem permissão/i.test(m)) return 'Sua conta não tem permissão. Entre de novo.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem conexão. Confira a internet e tente de novo.';
  return 'Não deu certo: ' + m;
}

async function rodar(acao) {
  try {
    const r = await acao();
    if (r?.error) throw r.error;
    return r ?? true;
  } catch (erro) {
    console.error(erro);
    aviso(mensagemDeErro(erro), { tipo: 'erro' });
    return null;
  }
}

// Executa e oferece "Desfazer" no aviso: as alterações geradas são desfeitas pelo próprio banco.
async function comDesfazer(acao, texto) {
  const ultima = await banco.from('alteracoes').select('id').order('id', { ascending: false }).limit(1);
  const desde = ultima.data?.[0]?.id ?? 0;
  const ok = await rodar(acao);
  if (!ok) return false;
  const novas = (await banco.from('alteracoes').select('id').gt('id', desde).neq('origem', 'desfazer').order('id', { ascending: false })).data ?? [];
  aviso(texto, novas.length ? { acao: { rotulo: 'Desfazer', fn: () => desfazer(novas.map((a) => a.id)) } } : {});
  return true;
}

export async function desfazer(ids) {
  for (const id of ids) {
    const { error } = await banco.rpc('desfazer_alteracao', { alteracao_id: id });
    if (error && !/já foi desfeita/.test(error.message)) { aviso(mensagemDeErro(error), { tipo: 'erro' }); return false; }
  }
  aviso('Desfeito. O site já voltou ao que era.');
  await carregar();
  return true;
}

const fotoParaTela = (f, mini = true) =>
  R.fotoEnviada(f) ? (mini ? R.miniaturaDe(f) : f) : `${SITE}/img/${mini ? 't-' : ''}${f}.webp`;
const produto = (id) => estado.produtos.find((p) => p.id === id);
const capaDe = (p) => (p.cores.find((c) => !c.vendido && c.fotos.length) ?? p.cores.find((c) => c.fotos.length))?.fotos[0];
const disponiveis = (p) => p.cores.filter((c) => !c.vendido);
const noSite = (p) => p.visivel && p.precos.length && disponiveis(p).length;
const promoDe = (id) => estado.promocoes.find((x) => x.produto_id === id && R.estadoDaPromocao(x) === 'no ar');
const corDaBateria = (b) => (b >= 90 ? 'var(--ok)' : b >= 80 ? 'var(--latao)' : 'var(--erro)');

function miniatura(f, alt = '') {
  return el('span', { class: 'miniatura' }, f ? el('img', { src: fotoParaTela(f), alt, loading: 'lazy', decoding: 'async' }) : icone('i-catalogo'));
}

function amostras(p, maximo = 6) {
  const lista = p.cores.slice(0, maximo).map((c) => el('i', { class: `amostra${c.vendido ? ' vendida' : ''}`, style: { '--c': c.hex }, title: `${c.nome}${c.vendido ? ' (vendido)' : ''}` }));
  return el('span', { class: 'amostras' }, lista, p.cores.length > maximo && el('span', { class: 'mais' }, `+${p.cores.length - maximo}`));
}

/* ================= sessão ================= */

const marcarUso = () => localStorage.setItem(CHAVE_ULTIMO_USO, String(Date.now()));
let ultimaMarca = 0;
function registrarAtividade() {
  if (Date.now() - ultimaMarca < 60_000) return;
  ultimaMarca = Date.now();
  marcarUso();
}

async function verificarInatividade() {
  const { data } = await banco.auth.getSession();
  if (data.session && R.sessaoExpirada(Number(localStorage.getItem(CHAVE_ULTIMO_USO)))) {
    await sair('Sua sessão terminou depois de 2 dias sem uso. Entre de novo.');
    return true;
  }
  return false;
}

async function sair(motivo) {
  $('telaPainel').hidden = true;
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  if (canal) { banco.removeChannel(canal); canal = null; }
  await banco.auth.signOut();
  localStorage.removeItem(CHAVE_ULTIMO_USO);
  editor = null;
  mostrarEntrar(motivo);
}

let tokenDoCaptcha = null;
function mostrarEntrar(motivo = '') {
  $('telaEntrar').hidden = false;
  $('erroEntrar').textContent = motivo;
  document.title = 'Entrar · Balcão';
  if (TURNSTILE_SITE_KEY && !window.turnstile) {
    window.aoCarregarTurnstile = () => window.turnstile.render('#captcha', {
      sitekey: TURNSTILE_SITE_KEY, language: 'pt-br',
      callback: (t) => { tokenDoCaptcha = t; }, 'expired-callback': () => { tokenDoCaptcha = null; },
    });
    document.head.append(el('script', { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=aoCarregarTurnstile', async: true }));
  }
  setTimeout(() => ($('email').value ? $('senha') : $('email')).focus(), 50);
}

$('verSenha').addEventListener('click', () => {
  const ver = $('senha').type === 'password';
  $('senha').type = ver ? 'text' : 'password';
  $('verSenha').setAttribute('aria-pressed', ver);
  $('verSenha').setAttribute('aria-label', ver ? 'Esconder senha' : 'Mostrar senha');
  $('verSenha').querySelector('use').setAttribute('href', ver ? '#i-olho-off' : '#i-olho');
});
['keydown', 'keyup'].forEach((t) => $('senha').addEventListener(t, (e) => {
  if (e.getModifierState) $('capsLock').hidden = !e.getModifierState('CapsLock');
}));

$('formEntrar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const botao = $('botaoEntrar');
  const erro = $('erroEntrar');
  const email = $('email').value.trim();
  erro.textContent = '';
  if (!email || !$('senha').value) { erro.textContent = 'Preencha e-mail e senha.'; return; }
  if (TURNSTILE_SITE_KEY && !tokenDoCaptcha) { erro.textContent = 'Confirme que você não é um robô.'; return; }
  botao.classList.add('carregando');
  const { error } = await banco.auth.signInWithPassword({
    email, password: $('senha').value, options: tokenDoCaptcha ? { captchaToken: tokenDoCaptcha } : undefined,
  });
  botao.classList.remove('carregando');
  if (window.turnstile) { window.turnstile.reset('#captcha'); tokenDoCaptcha = null; }
  if (error) {
    erro.textContent = /invalid login/i.test(error.message) ? 'E-mail ou senha incorretos.'
      : error.status === 429 ? 'Muitas tentativas. Espere alguns minutos e tente de novo.'
      : /captcha/i.test(error.message) ? 'A verificação de robô falhou. Tente de novo.'
      : 'Não foi possível entrar agora. Tente de novo.';
    $('formEntrar').classList.remove('tremer');
    void $('formEntrar').offsetWidth;
    $('formEntrar').classList.add('tremer');
    $('senha').select();
    return;
  }
  $('senha').value = '';
  marcarUso();
  await abrirPainel();
});

let vozLigada = false;
async function abrirPainel() {
  const { data, error } = await banco.from('admins').select('usuario').maybeSingle();
  if (error || !data) { await sair('Esta conta não tem acesso ao painel.'); return; }
  $('telaEntrar').hidden = true;
  $('telaPainel').hidden = false;
  if (!location.hash) history.replaceState(null, '', '#/inicio');
  desenhar();
  await carregar();
  escutarMudancas();
  if (!vozLigada) {
    vozLigada = true;
    ligarVoz({ banco, el, icone, aviso, mensagemDeErro, desfazer, aoMudar: carregar, produtos: () => estado.produtos });
  }
}

/* ================= dados ================= */

async function carregar() {
  const [{ data, error }, espaco, promos, alteracoes] = await Promise.all([
    banco.from('produtos').select('*, precos(*), cores(*)').order('ordem'),
    banco.rpc('espaco_das_fotos'),
    banco.from('promocoes').select('*').order('inicio', { ascending: false }).limit(60),
    banco.from('alteracoes').select('*').neq('origem', 'desfazer').order('id', { ascending: false }).limit(estado.limiteHistorico),
  ]);
  if (error) { aviso(mensagemDeErro(error), { tipo: 'erro' }); return; }
  estado.produtos = data.map((p) => ({
    ...p,
    precos: p.precos.sort((a, b) => a.armazenamento_gb - b.armazenamento_gb),
    cores: p.cores.sort((a, b) => a.ordem - b.ordem || a.id - b.id),
  }));
  estado.espaco = Number(espaco.data ?? 0);
  estado.promocoes = promos.data ?? [];
  estado.alteracoes = alteracoes.data ?? [];
  estado.carregado = true;
  atualizarContagens();
  // Com mudanças não salvas no editor, a tela do editor fica como está para não perder o que foi digitado.
  if (!(rotaAtual().nome === 'modelo' && editor && contarMudancas() > 0)) desenhar();
}

function escutarMudancas() {
  if (canal) return;
  let espera;
  const recarregar = () => { clearTimeout(espera); espera = setTimeout(carregar, 300); };
  canal = banco.channel('painel');
  for (const table of ['produtos', 'precos', 'cores', 'promocoes']) canal.on('postgres_changes', { event: '*', schema: 'public', table }, recarregar);
  canal.subscribe((s) => {
    const on = s === 'SUBSCRIBED';
    document.querySelectorAll('[data-ao-vivo]').forEach((x) => {
      x.classList.toggle('on', on);
      x.querySelector('span').textContent = on ? 'site ao vivo' : 'reconectando';
    });
  });
}

function atualizarContagens() {
  const c = document.querySelector('[data-contagem="catalogo"]');
  if (c) c.textContent = estado.produtos.length || '';
  const p = document.querySelector('[data-contagem="promocoes"]');
  if (p) p.textContent = estado.promocoes.filter((x) => R.estadoDaPromocao(x) === 'no ar').length || '';
}

/* ================= rotas ================= */

function rotaAtual() {
  const [, nome = 'inicio', id] = location.hash.split('/');
  return { nome, id: id && decodeURIComponent(id) };
}

let rotaAnterior = location.hash;
window.addEventListener('hashchange', async () => {
  if (editor && contarMudancas() > 0 && !location.hash.startsWith(`#/modelo/${editor.id}`)) {
    const sim = await confirmar('Sair sem salvar?', 'Há mudanças neste modelo que ainda não foram salvas.', 'Sair sem salvar', true);
    if (!sim) { history.replaceState(null, '', rotaAnterior); return; }
  }
  rotaAnterior = location.hash;
  editor = null;
  desenhar();
  window.scrollTo({ top: 0 });
});

const TITULOS = { inicio: 'Início', catalogo: 'Catálogo', modelo: 'Modelo', promocoes: 'Promoções', historico: 'Histórico' };

function desenhar() {
  if ($('telaPainel').hidden) return;
  const { nome, id } = rotaAtual();
  document.querySelectorAll('[data-rota]').forEach((a) => {
    const atual = a.dataset.rota === nome || (nome === 'modelo' && a.dataset.rota === 'catalogo');
    atual ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  });
  document.title = `${TITULOS[nome] ?? 'Balcão'} · Balcão`;
  const tela = { inicio: telaInicio, catalogo: telaCatalogo, modelo: () => telaModelo(id), promocoes: telaPromocoes, historico: telaHistorico }[nome] ?? telaInicio;
  conteudo.replaceChildren(tela());
  if (nome !== 'modelo') $('barraSalvar').hidden = true;
}

/* ================= início ================= */

function saudacao() {
  const h = new Date().getHours();
  return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
}

function telaInicio() {
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  if (!estado.carregado) return esqueletoInicio();
  const visiveis = estado.produtos.filter(noSite);
  const unidadesSeminovas = estado.produtos.filter((p) => p.condicao === 'seminovo').reduce((n, p) => n + disponiveis(p).length, 0);
  const noAr = estado.promocoes.filter((x) => R.estadoDaPromocao(x) === 'no ar');

  return el('div', { class: 'pagina' },
    el('header', { class: 'saudacao' }, el('h1', {}, `${saudacao()}.`), el('p', {}, `${hoje.charAt(0).toUpperCase() + hoje.slice(1)} · ${visiveis.length} modelos aparecendo no site`)),
    el('div', { class: 'grade-inicio' },
      el('div', { class: 'coluna' },
        el('section', { class: 'secao' },
          el('div', { class: 'secao-cabeca' }, el('h2', {}, 'Agora no site'), el('a', { class: 'link', href: '#/promocoes' }, 'Promoções', icone('i-seta'))),
          noAr.length ? noAr.map(cartaoNoAr) : cartaoSemPromo()),
        el('section', { class: 'secao' },
          el('div', { class: 'secao-cabeca' }, el('h2', {}, 'Atalhos')),
          el('div', { class: 'atalhos' },
            el('button', { class: 'atalho escuro', 'data-abrir-voz': true }, icone('i-mic'), el('b', {}, 'Falar com o assistente')),
            el('a', { class: 'atalho', href: '#/catalogo' }, icone('i-etiqueta'), el('b', {}, 'Mudar um preço')),
            el('a', { class: 'atalho', href: '#/catalogo', onclick: () => { estado.filtroCatalogo = 'seminovo'; } }, icone('i-caixa'), el('b', {}, 'Marcar vendido')),
            el('button', { class: 'atalho', onclick: abrirNovaPromocao }, icone('i-raio'), el('b', {}, 'Nova relâmpago')))),
        el('section', { class: 'secao' },
          el('div', { class: 'secao-cabeca' }, el('h2', {}, 'Precisa de atenção')),
          listaDeAtencao())),
      el('div', { class: 'coluna' },
        el('section', { class: 'secao' },
          el('div', { class: 'secao-cabeca' }, el('h2', {}, 'Estoque')),
          el('div', { class: 'cartao' },
            el('div', { class: 'resumo' },
              el('div', {}, el('b', {}, String(visiveis.length)), el('small', {}, 'modelos no site')),
              el('div', {}, el('b', {}, String(unidadesSeminovas)), el('small', {}, 'seminovos à venda')),
              el('div', {}, el('b', {}, String(noAr.length)), el('small', {}, noAr.length === 1 ? 'promoção no ar' : 'promoções no ar'))),
            barraDeFotos())),
        el('section', { class: 'secao' },
          el('div', { class: 'secao-cabeca' }, el('h2', {}, 'Últimas alterações'), el('a', { class: 'link', href: '#/historico' }, 'Histórico', icone('i-seta'))),
          ultimasAlteracoes()))));
}

function esqueletoInicio() {
  const bloco = (h) => el('div', { class: 'esqueleto', style: { height: `${h}px`, 'border-radius': '20px' } });
  return el('div', { class: 'pagina' }, el('div', { class: 'esqueleto', style: { height: '44px', width: '220px' } }),
    el('div', { class: 'grade-inicio' }, el('div', { class: 'coluna' }, bloco(120), bloco(96), bloco(180)), el('div', { class: 'coluna' }, bloco(140), bloco(220))));
}

function faixaPrevia({ titulo, texto, fim, cor_destaque: cor, produto_id: produtoId }) {
  return el('div', { class: 'faixa-previa', style: { '--promo': cor } },
    el('b', {}, icone('i-raio'), titulo || 'Promoção relâmpago'),
    texto && el('span', {}, texto),
    fim && el('span', { class: 'tempo' }, 'termina em ', el('span', { 'data-fim': Date.parse(fim) }, R.restante(Date.parse(fim) - Date.now()))),
    produtoId && el('span', { class: 'ver' }, 'Ver oferta'));
}

function cartaoNoAr(pr) {
  const p = produto(pr.produto_id);
  const original = p?.precos.find((x) => x.armazenamento_gb === pr.armazenamento_gb);
  return el('article', { class: 'cartao no-ar' },
    faixaPrevia(pr),
    el('div', { class: 'no-ar-corpo' },
      p && miniatura(capaDe(p)),
      el('div', { class: 'texto' },
        el('b', {}, p ? `${p.nome} ${R.nomeGb(pr.armazenamento_gb)}` : pr.titulo),
        el('small', {}, original && pr.preco_pix ? `De ${R.brl(original.pix)} por ${R.brl(pr.preco_pix)} no Pix (−${R.desconto(original.pix, pr.preco_pix)}%)` : 'Aviso no topo do site')),
      el('button', { class: 'botao perigo pequeno', onclick: () => encerrarPromocao(pr) }, 'Encerrar agora')));
}

function cartaoSemPromo() {
  return el('div', { class: 'cartao no-ar-vazio' },
    el('span', { class: 'icone-grande' }, icone('i-raio')),
    el('div', {}, el('b', {}, 'Nenhuma promoção no ar'), el('p', {}, 'Uma relâmpago coloca faixa, preço riscado e contagem regressiva no site.')),
    el('button', { class: 'botao primario pequeno', onclick: abrirNovaPromocao }, icone('i-mais'), 'Criar'));
}

function listaDeAtencao() {
  const itens = [];
  for (const p of estado.produtos) {
    const capa = capaDe(p);
    if (!p.visivel) itens.push([p, capa, 'Escondido do site', 'Ligue "Aparece no site" para voltar.']);
    else if (!p.precos.length) itens.push([p, capa, 'Sem preço', 'Só aparece no site depois de ter preço.']);
    else if (!disponiveis(p).length) itens.push([p, capa, 'Esgotado', 'Saiu do site. Adicione uma unidade ou cor.']);
    else if (p.condicao === 'seminovo' && disponiveis(p).length === 1) itens.push([p, capa, 'Última unidade', 'Quando vender, ele sai do site.']);
  }
  if (!itens.length) return el('div', { class: 'cartao tudo-certo' }, icone('i-check'), 'Tudo certo com o estoque.');
  return el('div', { class: 'cartao' }, itens.slice(0, 6).map(([p, capa, titulo, dica]) =>
    el('a', { class: 'atencao-item', href: `#/modelo/${encodeURIComponent(p.id)}` },
      miniatura(capa), el('div', {}, el('b', {}, `${p.nome} · ${titulo}`), el('small', {}, dica)), icone('i-seta'))));
}

function barraDeFotos() {
  const mb = (n) => (n / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: n > 1024 * 1024 * 10 ? 0 : 1 });
  const p = Math.min(100, (estado.espaco / LIMITE_DA_PASTA) * 100);
  return el('div', { class: 'armazenamento' },
    el('div', { class: 'armazenamento-texto' }, el('span', {}, 'Pasta de fotos'), el('span', {}, `${mb(estado.espaco)} MB de 700 MB`)),
    el('div', { class: 'barra' }, el('i', { style: { '--p': `${Math.max(p, 0.8)}%` } })));
}

function ultimasAlteracoes() {
  const entradas = estado.alteracoes.slice(0, 4).map((a) => R.entradaDoHistorico(a, produto));
  if (!entradas.length) return el('div', { class: 'cartao vazio' }, icone('i-historico'), el('b', {}, 'Nada mudou ainda'), 'Cada preço, venda ou promoção aparece aqui.');
  return el('div', { class: 'cartao recentes' }, entradas.map((e) => registro(e, false)));
}

/* ================= catálogo ================= */

function telaCatalogo() {
  const contagem = { todos: estado.produtos.length, lacrado: 0, seminovo: 0 };
  for (const p of estado.produtos) contagem[p.condicao]++;
  const busca = el('input', { type: 'search', placeholder: 'Buscar modelo', 'aria-label': 'Buscar modelo', value: estado.buscaCatalogo, oninput: (e) => { estado.buscaCatalogo = e.target.value; lista.replaceChildren(...itensDoCatalogo()); } });
  const lista = el('div', { class: 'lista-modelos' }, itensDoCatalogo());
  const segmento = el('div', { class: 'segmento', role: 'group', 'aria-label': 'Condição' },
    [['todos', 'Todos'], ['lacrado', 'Lacrados'], ['seminovo', 'Seminovos']].map(([v, t]) =>
      el('button', { 'aria-pressed': String(estado.filtroCatalogo === v), onclick: (e) => {
        estado.filtroCatalogo = v;
        segmento.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
        lista.replaceChildren(...itensDoCatalogo());
      } }, t, el('span', { class: 'n' }, String(contagem[v])))));
  return el('div', { class: 'pagina' },
    el('header', { class: 'cabeca' },
      el('div', {}, el('h1', {}, 'Catálogo'), el('p', {}, `${estado.produtos.length} modelos · ${estado.produtos.filter(noSite).length} aparecendo no site`)),
      el('div', { class: 'cabeca-acoes' }, el('button', { class: 'botao primario', onclick: abrirNovoModelo }, icone('i-mais'), 'Novo modelo'))),
    el('div', { class: 'ferramentas' }, el('label', { class: 'busca' }, icone('i-busca'), busca, el('kbd', {}, '/')), segmento),
    lista);
}

function itensDoCatalogo() {
  if (!estado.carregado) return Array.from({ length: 6 }, () => el('div', { class: 'modelo' }, el('div', { class: 'modelo-foto esqueleto' }), el('div', { class: 'modelo-info' }, el('div', { class: 'esqueleto', style: { height: '16px', width: '60%' } }), el('div', { class: 'esqueleto', style: { height: '12px', width: '40%' } })), el('div', { class: 'esqueleto', style: { height: '20px', width: '70px' } })));
  const termo = estado.buscaCatalogo.trim().toLowerCase();
  const lista = estado.produtos.filter((p) => (estado.filtroCatalogo === 'todos' || p.condicao === estado.filtroCatalogo) && p.nome.toLowerCase().includes(termo));
  if (!lista.length) return [el('div', { class: 'vazio' }, icone('i-busca'), el('b', {}, 'Nenhum modelo encontrado'), termo ? `Nada com "${estado.buscaCatalogo}".` : 'Crie o primeiro modelo.')];
  return lista.map((p) => {
    const promo = promoDe(p.id);
    const livres = disponiveis(p).length;
    const preco = promo ? p.precos.find((x) => x.armazenamento_gb === promo.armazenamento_gb) : p.precos[0];
    return el('a', { class: `modelo${noSite(p) ? '' : ' apagado'}`, href: `#/modelo/${encodeURIComponent(p.id)}` },
      el('span', { class: 'modelo-foto' }, capaDe(p) ? el('img', { src: fotoParaTela(capaDe(p)), alt: '', loading: 'lazy', decoding: 'async' }) : icone('i-catalogo')),
      el('span', { class: 'modelo-info' },
        el('b', {}, p.nome),
        el('span', { class: 'modelo-linha' },
          el('span', { class: `selo ${p.condicao}` }, p.condicao === 'lacrado' ? 'Lacrado' : 'Seminovo'),
          promo && el('span', { class: 'selo oferta', style: { '--promo': promo.cor_destaque } }, icone('i-raio'), 'Oferta'),
          p.lancamento && el('span', { class: 'selo' }, 'Lançamento'),
          !p.visivel ? el('span', { class: 'selo erro' }, 'Escondido') : !noSite(p) && el('span', { class: 'selo alerta' }, livres ? 'Sem preço' : 'Esgotado')),
        el('span', { class: 'modelo-linha' }, amostras(p), `${livres} ${p.condicao === 'seminovo' ? (livres === 1 ? 'unidade' : 'unidades') : (livres === 1 ? 'cor' : 'cores')}`)),
      el('span', { class: `etiqueta-preco${promo ? ' oferta' : ''}` },
        preco ? [el('small', {}, promo ? `oferta ${R.nomeGb(promo.armazenamento_gb)}` : 'a partir de'), promo && el('s', {}, R.brl(preco.pix)), el('b', {}, R.brl(promo ? promo.preco_pix : preco.pix))] : el('small', {}, 'sem preço')));
  });
}

document.addEventListener('keydown', (e) => {
  if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) && !document.querySelector('dialog[open]')) {
    const busca = conteudo.querySelector('.busca input');
    if (busca) { e.preventDefault(); busca.focus(); }
  }
});

/* ================= editor do modelo ================= */

function novoRascunho(p) {
  return {
    id: p.id,
    precos: p.precos.map((x) => ({ gb: x.armazenamento_gb, pix: String(Number(x.pix)), cartao: String(Number(x.cartao)), origPix: Number(x.pix), origCartao: Number(x.cartao), nova: false })),
    removidos: new Set(),
    unidades: Object.fromEntries(p.cores.map((c) => [c.id, { nome: c.nome, hex: c.hex, bateria: c.bateria == null ? '' : String(c.bateria) }])),
    detalhes: { nome: p.nome, linha: p.linha, tamanho: p.tamanho, descricao: p.descricao, ficha: R.textoDaFicha(p.ficha) },
  };
}

function contarMudancas() {
  if (!editor) return 0;
  const p = produto(editor.id);
  if (!p) return 0;
  let n = editor.removidos.size;
  for (const x of editor.precos) if (x.nova || R.lerPreco(x.pix) !== x.origPix || R.lerPreco(x.cartao) !== x.origCartao) n++;
  for (const c of p.cores) {
    const u = editor.unidades[c.id];
    if (u && (u.nome !== c.nome || u.hex.toLowerCase() !== c.hex.toLowerCase() || (p.condicao === 'seminovo' && Number(u.bateria) !== c.bateria))) n++;
  }
  const d = editor.detalhes;
  if (d.nome !== p.nome || d.linha !== p.linha || d.tamanho !== p.tamanho || d.descricao !== p.descricao || d.ficha !== R.textoDaFicha(p.ficha)) n++;
  return n;
}

function atualizarBarraSalvar() {
  const n = contarMudancas();
  $('barraSalvar').hidden = n === 0;
  $('barraSalvarTexto').textContent = n === 1 ? '1 alteração não salva' : `${n} alterações não salvas`;
}

$('descartar').addEventListener('click', () => { editor = null; desenhar(); });
$('salvarTudo').addEventListener('click', salvarModelo);
window.addEventListener('beforeunload', (e) => { if (editor && contarMudancas() > 0) e.preventDefault(); });

function telaModelo(id) {
  const p = produto(id);
  if (!estado.carregado) return el('div', { class: 'pagina' }, el('div', { class: 'esqueleto', style: { height: '280px', 'border-radius': '26px' } }));
  if (!p) return el('div', { class: 'pagina' }, el('div', { class: 'vazio' }, icone('i-catalogo'), el('b', {}, 'Modelo não encontrado'), el('a', { class: 'botao secundario', href: '#/catalogo' }, 'Voltar ao catálogo')));
  // Sem nada pendente, o rascunho nasce de novo do banco (pode ter mudado em outro aparelho).
  if (!editor || editor.id !== p.id || contarMudancas() === 0) editor = novoRascunho(p);
  document.title = `${p.nome} · Balcão`;
  const promo = promoDe(p.id);
  const pagina = el('div', { class: 'pagina', oninput: atualizarBarraSalvar },
    el('a', { class: 'voltar', href: '#/catalogo' }, icone('i-voltar'), 'Catálogo'),
    el('section', { class: 'ficha-topo' },
      el('div', { class: 'vitrine-foto' }, capaDe(p) ? el('img', { src: fotoParaTela(capaDe(p), false), alt: p.nome, decoding: 'async' }) : icone('i-camera')),
      el('div', { class: 'ficha-titulo' },
        el('div', { class: 'selos' },
          el('span', { class: `selo ${p.condicao}` }, p.condicao === 'lacrado' ? 'Lacrado' : 'Seminovo'),
          promo && el('span', { class: 'selo oferta', style: { '--promo': promo.cor_destaque } }, icone('i-raio'), 'Oferta no ar'),
          noSite(p) ? el('span', { class: 'selo seminovo' }, 'No site') : el('span', { class: 'selo alerta' }, 'Fora do site')),
        el('h1', {}, p.nome),
        el('p', {}, p.descricao)),
      el('div', { class: 'cartao chaves' },
          chave('Aparece no site', 'Desligado, some do site e do chat.', p.visivel, (v) => comDesfazer(() => banco.from('produtos').update({ visivel: v }).eq('id', p.id), v ? 'Voltou para o site.' : 'Escondido do site.')),
          p.condicao === 'lacrado' && chave('Selo de lançamento', 'Mostra "Novo" no card do site.', p.lancamento, (v) => comDesfazer(() => banco.from('produtos').update({ lancamento: v }).eq('id', p.id), v ? 'Selo de lançamento ligado.' : 'Selo desligado.')))),
    blocoPrecos(p),
    blocoUnidades(p),
    blocoDetalhes(p));
  queueMicrotask(atualizarBarraSalvar);
  return pagina;
}

function chave(rotulo, ajuda, ligada, aoMudar) {
  const input = el('input', { type: 'checkbox', role: 'switch', checked: ligada });
  input.addEventListener('change', async () => {
    input.disabled = true;
    const ok = await aoMudar(input.checked);
    input.disabled = false;
    if (!ok) input.checked = !input.checked;
  });
  return el('label', { class: 'chave' }, el('span', {}, el('b', {}, rotulo), ajuda && el('small', {}, ajuda)), input);
}

function blocoPrecos(p) {
  const linhas = el('div', { class: 'precos' });
  const desenharLinhas = () => linhas.replaceChildren(...editor.precos.map(linhaDePreco));
  function linhaDePreco(x) {
    const variacao = el('span', { class: 'variacao' });
    const parcela = el('span', { class: 'parcela' });
    const linha = el('div', { class: 'preco-linha' });
    const atualizar = () => {
      const pix = R.lerPreco(x.pix);
      const cartao = R.lerPreco(x.cartao);
      const mudou = x.nova || pix !== x.origPix || cartao !== x.origCartao;
      linha.classList.toggle('mudou', mudou);
      if (!x.nova && pix > 0 && pix !== x.origPix) {
        const pct = Math.round(((pix - x.origPix) / x.origPix) * 100);
        variacao.textContent = `${pct > 0 ? '+' : ''}${pct}%`;
        variacao.className = `variacao ${R.mudancaGrande(x.origPix, pix) ? 'grande' : pct < 0 ? 'desce' : 'sobe'}`;
      } else { variacao.textContent = ''; variacao.className = 'variacao'; }
      parcela.textContent = cartao > 0 ? `12x de ${(cartao / 12).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : '';
    };
    const campo = (rotulo, chaveX, extra) => {
      const input = el('input', { inputmode: 'decimal', value: x[chaveX], 'aria-label': `${rotulo} ${R.nomeGb(x.gb)}`, oninput: (e) => { x[chaveX] = e.target.value; atualizar(); } });
      return el('label', { class: 'campo' }, el('span', {}, rotulo, extra), el('span', { class: 'campo-moeda' }, input), chaveX === 'cartao' ? parcela : el('span', { class: 'parcela' }, 'à vista'));
    };
    linha.append(
      el('span', { class: 'preco-gb' }, R.nomeGb(x.gb)),
      campo('Pix', 'pix', variacao),
      campo('Cartão (total)', 'cartao'),
      el('button', { class: 'remover', 'aria-label': `Remover ${R.nomeGb(x.gb)}`, title: 'Remover', onclick: () => {
        editor.precos = editor.precos.filter((y) => y !== x);
        if (!x.nova) editor.removidos.add(x.gb);
        desenharLinhas(); desenharAdicionar(); atualizarBarraSalvar();
      } }, icone('i-lixo')));
    atualizar();
    return linha;
  }
  const adicionar = el('div', { class: 'adicionar-linha' });
  function desenharAdicionar() {
    const livres = ARMAZENAMENTOS.filter((g) => !editor.precos.some((x) => x.gb === g));
    if (!livres.length) { adicionar.replaceChildren(); return; }
    const escolha = el('select', { 'aria-label': 'Armazenamento' }, livres.map((g) => el('option', { value: g }, R.nomeGb(g))));
    adicionar.replaceChildren(escolha, el('button', { class: 'botao secundario pequeno', onclick: () => {
      const g = Number(escolha.value);
      editor.removidos.delete(g);
      editor.precos.push({ gb: g, pix: '', cartao: '', origPix: NaN, origCartao: NaN, nova: true });
      editor.precos.sort((a, b) => a.gb - b.gb);
      desenharLinhas(); desenharAdicionar(); atualizarBarraSalvar();
      linhas.querySelector('.preco-linha.mudou input')?.focus();
    } }, icone('i-mais'), 'Adicionar armazenamento'));
  }
  desenharLinhas(); desenharAdicionar();
  return el('section', { class: 'cartao bloco' },
    el('div', { class: 'bloco-cabeca' }, el('h2', {}, icone('i-etiqueta'), 'Preços'), el('p', {}, 'Pix à vista e total no cartão. O site e o chat usam o novo valor assim que você salva.')),
    linhas, adicionar);
}

function blocoUnidades(p) {
  const seminovo = p.condicao === 'seminovo';
  return el('section', { class: 'cartao bloco' },
    el('div', { class: 'bloco-cabeca' },
      el('h2', {}, icone('i-caixa'), seminovo ? 'Unidades em estoque' : 'Cores'),
      el('button', { class: 'botao secundario pequeno', onclick: async () => {
        const ordem = Math.max(-1, ...p.cores.map((c) => c.ordem)) + 1;
        await comDesfazer(() => banco.from('cores').insert({ produto_id: p.id, nome: seminovo ? 'Nova unidade' : 'Nova cor', ordem, bateria: seminovo ? 100 : null }), seminovo ? 'Unidade criada. Dê nome, bateria e fotos.' : 'Cor criada. Dê nome e fotos.');
      } }, icone('i-mais'), seminovo ? 'Adicionar unidade' : 'Adicionar cor'),
      el('p', {}, seminovo ? 'Cada seminovo é uma unidade com cor, bateria e fotos próprias. Vendeu? Ligue "Vendido" e ele sai do site na hora.' : 'Cada cor aparece como uma bolinha no site. Esgotou? Ligue "Esgotado".')),
    p.cores.length ? el('div', { class: 'unidades' }, p.cores.map((c) => cartaoDaUnidade(p, c)))
      : el('div', { class: 'vazio' }, icone('i-caixa'), el('b', {}, seminovo ? 'Nenhuma unidade' : 'Nenhuma cor'), 'Sem unidade disponível o modelo não aparece no site.'));
}

function cartaoDaUnidade(p, c) {
  const seminovo = p.condicao === 'seminovo';
  const u = editor.unidades[c.id] ?? (editor.unidades[c.id] = { nome: c.nome, hex: c.hex, bateria: c.bateria == null ? '' : String(c.bateria) });
  const bola = el('span', { class: 'bola', style: { '--c': u.hex } });
  const titulo = el('b', {}, u.nome);
  const cartao = el('article', { class: `unidade${c.vendido ? ' vendida' : ''}` });
  const marcar = () => cartao.classList.toggle('mudou', u.nome !== c.nome || u.hex.toLowerCase() !== c.hex.toLowerCase() || (seminovo && Number(u.bateria) !== c.bateria));
  const barraBateria = el('div', { class: 'bateria-barra' });
  const textoBateria = el('b', {});
  const desenharBateria = () => {
    const b = Number(u.bateria) || 0;
    barraBateria.style.setProperty('--cor-bateria', corDaBateria(b));
    barraBateria.replaceChildren(...Array.from({ length: 10 }, (_, i) => el('i', { class: i < Math.round(b / 10) ? 'on' : '' })));
    textoBateria.textContent = `${b}%`;
  };
  const campos = el('div', { class: `unidade-campos${seminovo ? ' com-bateria' : ''}` },
    el('label', { class: 'campo' }, el('span', {}, 'Nome da cor'), el('input', { value: u.nome, maxlength: 40, oninput: (e) => { u.nome = e.target.value; titulo.textContent = u.nome || '—'; marcar(); } })),
    el('label', { class: 'campo' }, el('span', {}, 'Cor'), el('input', { type: 'color', value: u.hex, oninput: (e) => { u.hex = e.target.value; bola.style.setProperty('--c', u.hex); marcar(); } })),
    seminovo && el('label', { class: 'campo' }, el('span', {}, 'Bateria'), el('input', { type: 'number', min: 1, max: 100, inputmode: 'numeric', value: u.bateria, class: 'num', oninput: (e) => { u.bateria = e.target.value; desenharBateria(); marcar(); } })));
  if (seminovo) desenharBateria();
  cartao.append(
    el('div', { class: 'unidade-topo' }, bola, titulo, c.vendido && el('span', { class: 'selo' }, seminovo ? 'Vendido' : 'Esgotado')),
    campos,
    seminovo && el('div', { class: 'bateria' }, barraBateria, el('div', { class: 'bateria-texto' }, el('span', {}, 'Saúde da bateria'), textoBateria)),
    galeria(p, c),
    el('div', { class: 'unidade-pe' },
      chave(seminovo ? 'Vendido' : 'Esgotado', null, c.vendido, (v) => comDesfazer(() => banco.from('cores').update({ vendido: v }).eq('id', c.id), v ? `${c.nome} saiu do site.` : `${c.nome} voltou para o site.`)),
      el('button', { class: 'icone-botao', 'aria-label': `Remover ${c.nome}`, title: 'Remover', onclick: async () => {
        if (!(await confirmar(`Remover ${c.nome}?`, 'Sai do site e do painel. Dá para desfazer logo em seguida ou pelo histórico.', 'Remover', true))) return;
        await comDesfazer(() => banco.from('cores').delete().eq('id', c.id), `${c.nome} removida.`);
      } }, icone('i-lixo'))));
  marcar();
  return cartao;
}

async function salvarModelo() {
  const p = produto(editor?.id);
  if (!p) return;
  const botao = $('salvarTudo');
  const lidas = editor.precos.map((x) => ({ ...x, novoPix: R.lerPreco(x.pix), novoCartao: R.lerPreco(x.cartao) }));
  const invalida = lidas.find((x) => !(x.novoPix > 0) || !(x.novoCartao > 0));
  if (invalida) { aviso(`Preencha Pix e cartão do ${R.nomeGb(invalida.gb)}.`, { tipo: 'erro' }); return; }
  const grandes = lidas.filter((x) => !x.nova && (R.mudancaGrande(x.origPix, x.novoPix) || R.mudancaGrande(x.origCartao, x.novoCartao)));
  if (grandes.length && !(await confirmar('Mudança grande de preço', `Confira antes de publicar: ${grandes.map((x) => `${R.nomeGb(x.gb)} de ${R.brl(x.origPix)} para ${R.brl(x.novoPix)}`).join('; ')}.`, 'Publicar mesmo assim'))) return;
  if (editor.removidos.size && !(await confirmar('Remover armazenamento?', `${[...editor.removidos].map(R.nomeGb).join(', ')} sai do site.`, 'Remover', true))) return;
  const d = editor.detalhes;
  if (!d.nome.trim() || !d.linha.trim()) { aviso('Nome e linha são obrigatórios.', { tipo: 'erro' }); return; }
  if (![d.nome, d.linha, d.descricao, d.ficha].every(R.textoLimpo)) { aviso('Não use os sinais < ou > nos textos.', { tipo: 'erro' }); return; }
  for (const c of p.cores) {
    const u = editor.unidades[c.id];
    if (!u.nome.trim() || !R.textoLimpo(u.nome)) { aviso('Toda cor precisa de um nome, sem < ou >.', { tipo: 'erro' }); return; }
    if (p.condicao === 'seminovo' && !(Number(u.bateria) >= 1 && Number(u.bateria) <= 100)) { aviso(`A bateria de ${u.nome} vai de 1 a 100%.`, { tipo: 'erro' }); return; }
  }

  const ops = [];
  for (const x of lidas) {
    const valores = { pix: x.novoPix, cartao: x.novoCartao };
    if (x.nova) ops.push(() => banco.from('precos').insert({ produto_id: p.id, armazenamento_gb: x.gb, ...valores }));
    else if (x.novoPix !== x.origPix || x.novoCartao !== x.origCartao) ops.push(() => banco.from('precos').update(valores).match({ produto_id: p.id, armazenamento_gb: x.gb }));
  }
  for (const g of editor.removidos) ops.push(() => banco.from('precos').delete().match({ produto_id: p.id, armazenamento_gb: g }));
  for (const c of p.cores) {
    const u = editor.unidades[c.id];
    const valores = { nome: u.nome.trim(), hex: u.hex };
    if (p.condicao === 'seminovo') valores.bateria = Number(u.bateria);
    if (valores.nome !== c.nome || valores.hex.toLowerCase() !== c.hex.toLowerCase() || (p.condicao === 'seminovo' && valores.bateria !== c.bateria)) {
      ops.push(() => banco.from('cores').update(valores).eq('id', c.id));
    }
  }
  const detalhes = { nome: d.nome.trim(), linha: d.linha.trim(), tamanho: d.tamanho, descricao: d.descricao.trim(), ficha: R.fichaDoTexto(d.ficha) };
  if (detalhes.nome !== p.nome || detalhes.linha !== p.linha || detalhes.tamanho !== p.tamanho || detalhes.descricao !== p.descricao || JSON.stringify(detalhes.ficha) !== JSON.stringify(p.ficha)) {
    ops.push(() => banco.from('produtos').update(detalhes).eq('id', p.id));
  }

  botao.classList.add('carregando');
  const ok = await comDesfazer(async () => {
    for (const op of ops) { const r = await op(); if (r.error) return r; }
    return true;
  }, 'Salvo. Já está no site.');
  botao.classList.remove('carregando');
  if (ok) { editor = null; await carregar(); }
}

/* ---------- fotos ---------- */

function galeria(p, c) {
  const entrada = el('input', { type: 'file', accept: 'image/*', multiple: true });
  const adicionar = el('label', { class: 'adicionar-foto', title: 'Adicionar fotos' }, entrada, icone('i-camera'), el('span', {}, 'Adicionar'));
  entrada.addEventListener('change', async () => {
    const arquivos = [...entrada.files];
    entrada.value = '';
    if (!arquivos.length) return;
    adicionar.classList.add('enviando');
    adicionar.querySelector('span').textContent = 'Enviando';
    await enviarFotos(p, c, arquivos);
    adicionar.classList.remove('enviando');
    adicionar.querySelector('span').textContent = 'Adicionar';
  });
  return el('div', { class: 'fotos' },
    c.fotos.map((f, i) => el('div', { class: 'foto' },
      el('img', { src: fotoParaTela(f), alt: `${c.nome}, foto ${i + 1}`, loading: 'lazy', decoding: 'async' }),
      i === 0 && el('span', { class: 'capa' }, 'Capa'),
      el('div', { class: 'foto-acoes' },
        i > 0 ? el('button', { onclick: () => comDesfazer(() => banco.from('cores').update({ fotos: [f, ...c.fotos.filter((x) => x !== f)] }).eq('id', c.id), 'Nova capa definida.') }, 'Capa') : el('span'),
        el('button', { class: 'tirar', onclick: () => tirarFoto(c, f) }, 'Remover')))),
    adicionar);
}

async function tirarFoto(c, f) {
  if (!(await confirmar('Remover esta foto?', 'Ela sai do site na hora.', 'Remover', true))) return;
  const ok = await rodar(() => banco.from('cores').update({ fotos: c.fotos.filter((x) => x !== f) }).eq('id', c.id));
  if (!ok) return;
  aviso('Foto removida.');
  const caminho = R.caminhoNoBucket(f, URL_BANCO);
  if (caminho) await banco.storage.from('fotos').remove([caminho, R.miniaturaDe(caminho)]);
}

// Foto do celular vira no máximo 2400 px no lado maior, em WebP 92% (JPEG 92% no Safari antigo).
const paraBlob = (canvas, tipo, q) => new Promise((ok) => canvas.toBlob(ok, tipo, q));
async function redimensionar(imagem, lado, qualidades) {
  const escala = Math.min(1, lado / Math.max(imagem.width, imagem.height));
  const canvas = el('canvas', { width: Math.round(imagem.width * escala), height: Math.round(imagem.height * escala) });
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(imagem, 0, 0, canvas.width, canvas.height);
  for (const q of qualidades) {
    let blob = await paraBlob(canvas, 'image/webp', q);
    if (!blob || blob.type !== 'image/webp') blob = await paraBlob(canvas, 'image/jpeg', q);
    if (blob && blob.size <= LIMITE_POR_ARQUIVO) return blob;
  }
  throw new Error('a foto continua grande demais mesmo comprimida');
}

async function enviarFotos(p, c, arquivos) {
  const novas = [];
  for (const arquivo of arquivos) {
    let imagem;
    try { imagem = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); }
    catch { aviso(`Não consegui abrir "${arquivo.name}". Use JPG, PNG ou WebP.`, { tipo: 'erro' }); continue; }
    try {
      const grande = await redimensionar(imagem, LADO_MAXIMO_DA_FOTO, [0.92, 0.88, 0.82]);
      const mini = await redimensionar(imagem, LADO_DA_MINIATURA, [0.85]);
      if (estado.espaco + grande.size + mini.size > LIMITE_DA_PASTA) { aviso('A pasta de fotos chegou a 700 MB. Remova fotos antigas.', { tipo: 'erro' }); break; }
      const ext = grande.type === 'image/webp' ? 'webp' : 'jpg';
      const caminho = `${p.id}/${crypto.randomUUID()}.${ext}`;
      const opcoes = { contentType: grande.type, cacheControl: '31536000', upsert: false };
      const envio = await banco.storage.from('fotos').upload(caminho, grande, opcoes);
      if (envio.error) throw envio.error;
      const envioMini = await banco.storage.from('fotos').upload(R.miniaturaDe(caminho), mini, { ...opcoes, contentType: mini.type });
      if (envioMini.error) throw envioMini.error;
      estado.espaco += grande.size + mini.size;
      novas.push(banco.storage.from('fotos').getPublicUrl(caminho).data.publicUrl);
    } catch (erro) {
      aviso(mensagemDeErro(erro), { tipo: 'erro' });
    } finally {
      imagem.close?.();
    }
  }
  if (novas.length) await comDesfazer(() => banco.from('cores').update({ fotos: [...c.fotos, ...novas] }).eq('id', c.id), novas.length > 1 ? `${novas.length} fotos adicionadas.` : 'Foto adicionada. Já está no site.');
}

function blocoDetalhes(p) {
  const d = editor.detalhes;
  const campo = (rotulo, chaveD, attrs = {}) => el('label', { class: 'campo' }, el('span', {}, rotulo), el('input', { value: d[chaveD], ...attrs, oninput: (e) => { d[chaveD] = e.target.value; } }));
  return el('section', { class: 'cartao bloco' },
    el('div', { class: 'bloco-cabeca' }, el('h2', {}, icone('i-lapis'), 'Nome, descrição e ficha')),
    el('div', { class: 'grade-2 empilha' },
      campo('Nome', 'nome', { maxlength: 60 }),
      el('div', { class: 'grade-2' },
        campo('Linha', 'linha', { maxlength: 10 }),
        el('label', { class: 'campo' }, el('span', {}, 'Tamanho'), el('select', { onchange: (e) => { d.tamanho = e.target.value; atualizarBarraSalvar(); } },
          [['c', 'Compacto'], ['n', 'Normal'], ['g', 'Grande']].map(([v, t]) => el('option', { value: v, selected: d.tamanho === v }, t)))))),
    el('label', { class: 'campo' }, el('span', {}, 'Descrição no card do site'), el('textarea', { maxlength: 160, rows: 2, oninput: (e) => { d.descricao = e.target.value; } }, d.descricao), el('small', {}, 'Uma frase. Aparece embaixo do nome no site.')),
    el('label', { class: 'campo' }, el('span', {}, 'Ficha técnica'), el('textarea', { rows: 10, oninput: (e) => { d.ficha = e.target.value; } }, d.ficha), el('small', {}, 'Uma linha por item, no formato "Tela: 6,3 polegadas".')));
}

/* ================= novo modelo ================= */

function abrirFolha(titulo, corpo) {
  $('folhaTitulo').textContent = titulo;
  $('folhaCorpo').replaceChildren(corpo);
  $('folha').showModal();
}
document.querySelectorAll('[data-fechar-folha]').forEach((b) => b.addEventListener('click', () => $('folha').close()));

function abrirNovoModelo() {
  const erro = el('p', { class: 'erro', role: 'alert' });
  const form = el('form', { class: 'formulario', novalidate: true },
    el('label', { class: 'campo' }, el('span', {}, 'Nome'), el('input', { name: 'nome', placeholder: 'iPhone 17 Pro Max', maxlength: 60, required: true })),
    el('div', { class: 'grade-2' },
      el('label', { class: 'campo' }, el('span', {}, 'Linha'), el('input', { name: 'linha', placeholder: '17', maxlength: 10 })),
      el('label', { class: 'campo' }, el('span', {}, 'Condição'), el('select', { name: 'condicao' }, el('option', { value: 'lacrado' }, 'Lacrado'), el('option', { value: 'seminovo' }, 'Seminovo')))),
    el('label', { class: 'campo' }, el('span', {}, 'Descrição curta'), el('input', { name: 'descricao', maxlength: 120, placeholder: 'O que faz esse modelo valer a pena' }), el('small', {}, 'Ele só aparece no site depois de ter preço e pelo menos uma cor ou unidade.')),
    erro,
    el('div', { class: 'acoes' }, el('button', { type: 'button', class: 'botao fantasma', onclick: () => $('folha').close() }, 'Cancelar'), el('button', { class: 'botao primario' }, 'Criar modelo')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = new FormData(form);
    const nome = String(f.get('nome')).trim();
    const linha = String(f.get('linha')).trim() || (nome.match(/\d+/)?.[0] ?? '');
    const descricao = String(f.get('descricao')).trim();
    if (!nome || !linha) { erro.textContent = 'Preencha o nome e a linha (ex.: 17).'; return; }
    if (![nome, linha, descricao].every(R.textoLimpo)) { erro.textContent = 'Não use os sinais < ou > nos textos.'; return; }
    const id = R.idDoModelo(nome, estado.produtos.map((p) => p.id));
    const ordem = Math.max(-1, ...estado.produtos.map((p) => p.ordem)) + 1;
    const ok = await comDesfazer(() => banco.from('produtos').insert({ id, nome, linha, descricao, condicao: f.get('condicao'), ordem, notas_quiz: { cam: 3, bat: 3, leve: 3, perf: 3 } }), 'Modelo criado. Agora coloque preço e cores.');
    if (ok) { $('folha').close(); await carregar(); location.hash = `#/modelo/${encodeURIComponent(id)}`; }
  });
  abrirFolha('Novo modelo', form);
}

/* ================= promoções ================= */

function telaPromocoes() {
  const agora = Date.now();
  const porEstado = { 'no ar': [], agendada: [], encerrada: [] };
  for (const pr of estado.promocoes) porEstado[R.estadoDaPromocao(pr, agora)].push(pr);
  const item = (pr, estadoPr) => {
    const p = produto(pr.produto_id);
    const original = p?.precos.find((x) => x.armazenamento_gb === pr.armazenamento_gb);
    const quando = (d) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    return el('div', { class: `promo-item${estadoPr === 'encerrada' ? ' encerrada' : ''}`, style: { '--promo': pr.cor_destaque } },
      el('span', { class: 'cor' }),
      el('div', {},
        el('b', {}, p ? `${p.nome} ${R.nomeGb(pr.armazenamento_gb)}` : pr.titulo),
        el('div', { class: 'detalhe' },
          original && pr.preco_pix ? el('span', {}, `${R.brl(original.pix)} → ${R.brl(pr.preco_pix)}`) : el('span', {}, 'Aviso no topo'),
          estadoPr === 'agendada' && el('span', {}, `começa ${quando(pr.inicio)}`),
          estadoPr === 'encerrada' && el('span', {}, pr.ativa ? `terminou ${quando(pr.fim)}` : 'encerrada antes do prazo'))),
      estadoPr !== 'encerrada' ? el('button', { class: 'botao perigo pequeno', onclick: () => encerrarPromocao(pr) }, estadoPr === 'agendada' ? 'Cancelar' : 'Encerrar') : el('span'));
  };
  return el('div', { class: 'pagina' },
    el('header', { class: 'cabeca' },
      el('div', {}, el('h1', {}, 'Promoções'), el('p', {}, 'Faixa no topo, preço riscado e contagem regressiva. Sai sozinha no fim do prazo.')),
      el('div', { class: 'cabeca-acoes' }, el('button', { class: 'botao primario', onclick: abrirNovaPromocao }, icone('i-raio'), 'Nova relâmpago'))),
    el('section', { class: 'secao' }, el('div', { class: 'secao-cabeca' }, el('h2', {}, 'No ar')),
      porEstado['no ar'].length ? porEstado['no ar'].map(cartaoNoAr) : cartaoSemPromo()),
    porEstado.agendada.length > 0 && el('section', { class: 'secao' }, el('div', { class: 'secao-cabeca' }, el('h2', {}, 'Agendadas')),
      el('div', { class: 'cartao promo-lista' }, porEstado.agendada.map((pr) => item(pr, 'agendada')))),
    porEstado.encerrada.length > 0 && el('section', { class: 'secao' }, el('div', { class: 'secao-cabeca' }, el('h2', {}, 'Encerradas')),
      el('div', { class: 'cartao promo-lista' }, porEstado.encerrada.slice(0, 12).map((pr) => item(pr, 'encerrada')))));
}

async function encerrarPromocao(pr) {
  if (!(await confirmar('Encerrar a promoção?', 'Ela sai do site agora e o preço volta ao normal.', 'Encerrar', true))) return;
  await comDesfazer(() => banco.from('promocoes').update({ ativa: false }).eq('id', pr.id), 'Promoção encerrada. O site voltou ao preço normal.');
}

function abrirNovaPromocao() {
  const comPreco = estado.produtos.filter((p) => p.precos.length);
  const st = { produto: comPreco.find((p) => noSite(p))?.id ?? '', gb: null, pix: '', cartao: '', titulo: 'Promoção relâmpago', texto: '', textoEditado: false, cor: R.CORES_DE_DESTAQUE[0][0], duracao: '3', agora: true, inicio: '' };
  const erro = el('p', { class: 'erro', role: 'alert' });
  const previa = el('div', { class: 'previa' });
  const gbSelect = el('select', { 'aria-label': 'Armazenamento', onchange: (e) => { st.gb = Number(e.target.value); st.pix = ''; pixInput.value = ''; atualizar(); } });
  const pixInput = el('input', { inputmode: 'decimal', placeholder: '8.999', oninput: (e) => { st.pix = e.target.value; atualizar(); } });
  const cartaoInput = el('input', { inputmode: 'decimal', oninput: (e) => { st.cartao = e.target.value; atualizar(); } });
  const ajudaPix = el('small', {});
  const ajudaCartao = el('small', {}, 'Vazio = cai na mesma proporção do Pix.');
  const textoInput = el('input', { maxlength: 200, oninput: (e) => { st.texto = e.target.value; st.textoEditado = true; atualizar(); } });
  const camposPreco = el('div', { class: 'grade-2' },
    el('label', { class: 'campo' }, el('span', {}, 'Preço no Pix'), el('span', { class: 'campo-moeda' }, pixInput), ajudaPix),
    el('label', { class: 'campo' }, el('span', {}, 'Cartão (total)'), el('span', { class: 'campo-moeda' }, cartaoInput), ajudaCartao));
  const campoGb = el('label', { class: 'campo' }, el('span', {}, 'Armazenamento'), gbSelect);
  const inicioCampo = el('label', { class: 'campo', hidden: true }, el('span', {}, 'Começa em'), el('input', { type: 'datetime-local', oninput: (e) => { st.inicio = e.target.value; } }));

  const original = () => produto(st.produto)?.precos.find((x) => x.armazenamento_gb === st.gb);
  function atualizar() {
    const p = produto(st.produto);
    camposPreco.hidden = !p; campoGb.hidden = !p;
    if (p && !p.precos.some((x) => x.armazenamento_gb === st.gb)) {
      st.gb = p.precos[0]?.armazenamento_gb;
      gbSelect.replaceChildren(...p.precos.map((x) => el('option', { value: x.armazenamento_gb, selected: x.armazenamento_gb === st.gb }, R.nomeGb(x.armazenamento_gb))));
    }
    const o = original();
    const pix = R.lerPreco(st.pix);
    ajudaPix.textContent = o ? `Hoje ${R.brl(o.pix)}${pix > 0 && pix < o.pix ? ` · −${R.desconto(o.pix, pix)}%` : ''}` : '';
    cartaoInput.placeholder = o && pix > 0 ? String(R.cartaoProporcional(pix, Number(o.pix), Number(o.cartao))) : '';
    if (!st.textoEditado) { st.texto = p && pix > 0 ? R.textoDaOferta(p.nome, st.gb, pix) : ''; textoInput.value = st.texto; }
    const fim = Date.now() + 1000 * 60 * 60 * (st.duracao === 'hoje' ? 1 : Number(st.duracao));
    previa.replaceChildren(
      el('div', { class: 'previa-rotulo' }, el('i'), 'Como aparece no site'),
      faixaPrevia({ titulo: st.titulo, texto: st.texto, fim: st.duracao === 'hoje' ? new Date(R.fimDaPromocao(Date.now(), 'hoje')).toISOString() : new Date(fim).toISOString(), cor_destaque: st.cor, produto_id: st.produto }),
      p && o && el('div', { class: 'previa-site' }, miniatura(capaDe(p)), el('div', {}, el('b', {}, `${p.nome} ${R.nomeGb(st.gb)}`), pix > 0 && pix < o.pix ? [el('s', {}, R.brl(o.pix)), el('strong', {}, R.brl(pix))] : el('span', { class: 'parcela' }, R.brl(o.pix)))));
  }

  const form = el('form', { class: 'formulario', novalidate: true },
    previa,
    el('label', { class: 'campo' }, el('span', {}, 'Modelo'), el('select', { onchange: (e) => { st.produto = e.target.value; st.gb = null; st.pix = ''; pixInput.value = ''; atualizar(); } },
      el('option', { value: '' }, 'Nenhum: só um aviso no topo'), comPreco.map((p) => el('option', { value: p.id, selected: p.id === st.produto }, p.nome)))),
    campoGb, camposPreco,
    el('div', { class: 'grade-2 empilha' },
      el('label', { class: 'campo' }, el('span', {}, 'Título'), el('input', { maxlength: 80, value: st.titulo, oninput: (e) => { st.titulo = e.target.value; atualizar(); } })),
      el('label', { class: 'campo' }, el('span', {}, 'Texto da faixa'), textoInput)),
    el('fieldset', { class: 'grupo' }, el('legend', {}, 'Cor da faixa'),
      el('div', { class: 'opcoes-cor' }, R.CORES_DE_DESTAQUE.map(([hex, nome]) => el('label', { title: nome },
        el('input', { type: 'radio', name: 'cor', value: hex, checked: hex === st.cor, 'aria-label': nome, onchange: () => { st.cor = hex; atualizar(); } }), el('span', { style: { '--c': hex } }))))),
    el('fieldset', { class: 'grupo' }, el('legend', {}, 'Duração'),
      el('div', { class: 'fichas' }, R.DURACOES.map(([v, nome]) => el('label', {},
        el('input', { type: 'radio', name: 'duracao', value: v, checked: v === st.duracao, onchange: () => { st.duracao = v; atualizar(); } }), el('span', {}, nome))))),
    chave('Começar agora', 'Desligado, escolha data e hora para agendar.', true, async (v) => { st.agora = v; inicioCampo.hidden = v; return true; }),
    inicioCampo, erro,
    el('div', { class: 'acoes' }, el('button', { type: 'button', class: 'botao fantasma', onclick: () => $('folha').close() }, 'Cancelar'), el('button', { class: 'botao primario' }, icone('i-raio'), 'Publicar')));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    erro.textContent = '';
    const p = produto(st.produto);
    const o = original();
    const pix = R.lerPreco(st.pix);
    const cartao = st.cartao.trim() ? R.lerPreco(st.cartao) : null;
    const titulo = st.titulo.trim();
    const texto = st.texto.trim();
    if (!titulo) { erro.textContent = 'Dê um título para a promoção.'; return; }
    if (![titulo, texto].every(R.textoLimpo)) { erro.textContent = 'Não use os sinais < ou > nos textos.'; return; }
    if (p && !(pix > 0)) { erro.textContent = 'Digite o preço promocional no Pix.'; pixInput.focus(); return; }
    if (p && pix >= Number(o.pix)) { erro.textContent = `O preço da promoção precisa ser menor que o de hoje (${R.brl(o.pix)}).`; pixInput.focus(); return; }
    if (p && cartao !== null && !(cartao > 0 && cartao < Number(o.cartao))) { erro.textContent = `O cartão precisa ser menor que o de hoje (${R.brl(o.cartao)}).`; return; }
    const inicio = st.agora ? Date.now() : new Date(st.inicio).getTime();
    if (!Number.isFinite(inicio)) { erro.textContent = 'Escolha quando a promoção começa.'; return; }
    const fim = R.fimDaPromocao(inicio, st.duracao);
    if (fim <= Date.now()) { erro.textContent = 'Esse horário já passou.'; return; }
    const resumo = p ? `${p.nome} ${R.nomeGb(o.armazenamento_gb)} de ${R.brl(o.pix)} por ${R.brl(pix)} no Pix (−${R.desconto(o.pix, pix)}%).` : `Aviso no topo: "${titulo}".`;
    const ate = new Date(fim).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    if (!(await confirmar(p && R.mudancaGrande(Number(o.pix), pix) ? 'Desconto grande, confira' : 'Publicar promoção?', `${resumo} ${st.agora ? 'Aparece agora para todo mundo' : `Começa ${new Date(inicio).toLocaleString('pt-BR')}`} e termina ${ate}.`, 'Publicar'))) return;
    const anteriores = p ? estado.promocoes.filter((x) => x.produto_id === p.id && R.estadoDaPromocao(x) !== 'encerrada') : [];
    const ok = await comDesfazer(async () => {
      for (const x of anteriores) { const r = await banco.from('promocoes').update({ ativa: false }).eq('id', x.id); if (r.error) return r; }
      return banco.from('promocoes').insert({
        titulo, texto, cor_destaque: st.cor, produto_id: p?.id ?? null, armazenamento_gb: p ? o.armazenamento_gb : null,
        preco_pix: p ? pix : null, preco_cartao: p ? cartao : null, inicio: new Date(inicio).toISOString(), fim: new Date(fim).toISOString(), ativa: true,
      });
    }, st.agora ? 'Promoção no ar. Já aparece no site.' : 'Promoção agendada.');
    if (ok) { $('folha').close(); await carregar(); }
  });
  atualizar();
  abrirFolha('Nova promoção relâmpago', form);
}

/* ================= histórico ================= */

const ICONE_DO_TIPO = { preco: 'i-etiqueta', estoque: 'i-caixa', promocao: 'i-raio', modelo: 'i-lapis' };

function registro(e, comDesfazerBotao = true) {
  const meta = el('div', { class: 'registro-meta' },
    el('span', { 'data-quando': e.quando.getTime() }, R.haQuanto(e.quando)),
    e.origem === 'voz' ? el('span', { class: 'selo voz' }, icone('i-mic'), 'por voz') : el('span', { class: 'selo' }, 'painel'));
  const lado = !comDesfazerBotao ? el('span')
    : e.desfeita ? el('span', { class: 'desfeito-em' }, icone('i-desfazer'), 'Desfeito')
      : el('button', { class: 'botao fantasma pequeno', onclick: async (ev) => {
        ev.currentTarget.classList.add('carregando');
        if (!(await desfazer([e.id]))) ev.currentTarget?.classList.remove('carregando');
      } }, icone('i-desfazer'), 'Desfazer');
  return el('div', { class: `registro${e.desfeita ? ' desfeita' : ''}` },
    el('span', { class: `tipo-icone t-${e.tipo}` }, icone(ICONE_DO_TIPO[e.tipo])),
    el('div', { class: 'registro-corpo' },
      el('div', { class: 'registro-titulo' }, el('b', {}, e.acao), el('span', {}, e.alvo)),
      e.mudancas.length > 0 && el('div', { class: 'mudancas' }, e.mudancas.map((m) => el('span', { class: 'mudanca' },
        el('em', {}, m.rotulo),
        m.cor ? [el('i', { style: { '--c': m.de } }), icone('i-flecha'), el('i', { style: { '--c': m.para } })]
          : [m.de && el('s', {}, m.de), m.de && m.para && icone('i-flecha'), m.para && el('b', {}, m.para)]))),
      meta),
    lado);
}

setInterval(() => document.querySelectorAll('[data-quando]').forEach((x) => { x.textContent = R.haQuanto(Number(x.dataset.quando)); }), 30_000);

function telaHistorico() {
  const todas = estado.alteracoes.map((a) => R.entradaDoHistorico(a, produto));
  const conta = Object.fromEntries(R.FILTROS_DO_HISTORICO.map(([v]) => [v, R.filtrarHistorico(todas, v).length]));
  const lista = el('div', { class: 'dias' });
  const desenharLista = () => {
    const filtradas = R.filtrarHistorico(todas, estado.filtroHistorico, estado.buscaHistorico);
    if (!estado.carregado) { lista.replaceChildren(el('div', { class: 'esqueleto', style: { height: '240px', 'border-radius': '20px' } })); return; }
    if (!filtradas.length) {
      lista.replaceChildren(el('div', { class: 'cartao vazio' }, icone('i-historico'), el('b', {}, todas.length ? 'Nada com esse filtro' : 'Nada mudou ainda'), todas.length ? 'Tente outro filtro ou limpe a busca.' : 'Cada preço, venda e promoção vai aparecer aqui, com o botão de desfazer.'));
      return;
    }
    lista.replaceChildren(...R.agruparHistorico(filtradas).map((dia) => el('section', { class: 'dia' },
      el('h2', { class: 'dia-rotulo' }, dia.rotulo),
      dia.lotes.map((lote) => {
        const pendentes = lote.itens.filter((e) => !e.desfeita);
        return el('article', { class: 'cartao lote' },
          lote.itens.length > 1 && el('div', { class: 'lote-cabeca' },
            el('b', {}, lote.alvoBase), el('small', {}, `${lote.itens.length} alterações`),
            pendentes.length > 1 && el('button', { class: 'botao secundario pequeno', onclick: async (ev) => { ev.currentTarget.classList.add('carregando'); await desfazer(pendentes.map((e) => e.id)); } }, icone('i-desfazer'), 'Desfazer tudo')),
          lote.itens.map((e) => registro(e)));
      }))));
    if (estado.alteracoes.length >= estado.limiteHistorico) {
      lista.append(el('button', { class: 'botao secundario carregar-mais', onclick: async (ev) => { ev.currentTarget.classList.add('carregando'); estado.limiteHistorico += 120; await carregar(); } }, 'Carregar mais antigas'));
    }
  };
  const filtros = el('div', { class: 'filtros', role: 'group', 'aria-label': 'Filtrar' },
    R.FILTROS_DO_HISTORICO.map(([v, nome]) => el('button', { 'aria-pressed': String(estado.filtroHistorico === v), onclick: (e) => {
      estado.filtroHistorico = v;
      filtros.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === e.currentTarget)));
      desenharLista();
    } }, nome, el('span', {}, String(conta[v])))));
  desenharLista();
  return el('div', { class: 'pagina' },
    el('header', { class: 'cabeca' }, el('div', {}, el('h1', {}, 'Histórico'), el('p', {}, 'Tudo que mudou no catálogo, de quem e quando. "Desfazer" volta exatamente ao que era.'))),
    el('div', { class: 'ferramentas' },
      el('label', { class: 'busca' }, icone('i-busca'), el('input', { type: 'search', placeholder: 'Buscar por modelo ou ação', 'aria-label': 'Buscar no histórico', value: estado.buscaHistorico, oninput: (e) => { estado.buscaHistorico = e.target.value; desenharLista(); } }), el('kbd', {}, '/'))),
    filtros, lista);
}

/* ================= relógios e início ================= */

setInterval(() => {
  document.querySelectorAll('[data-fim]').forEach((e) => {
    const falta = Number(e.dataset.fim) - Date.now();
    e.textContent = R.restante(falta);
    if (falta <= 0 && !e.dataset.virou) { e.dataset.virou = '1'; carregar(); }
  });
}, 1000);

window.addEventListener('scroll', () => document.querySelector('.topo-movel')?.classList.toggle('rolou', window.scrollY > 4), { passive: true });
document.querySelectorAll('[data-sair]').forEach((b) => b.addEventListener('click', async () => {
  if (await confirmar('Sair do painel?', 'Você vai precisar do e-mail e da senha para entrar de novo.', 'Sair')) sair();
}));
['pointerdown', 'keydown'].forEach((t) => addEventListener(t, registrarAtividade, { passive: true }));
setInterval(verificarInatividade, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) verificarInatividade(); });
banco.auth.onAuthStateChange((evento) => { if (evento === 'SIGNED_OUT' && !$('telaPainel').hidden) sair(); });

(async () => {
  if (await verificarInatividade()) return;
  const { data } = await banco.auth.getSession();
  if (data.session) await abrirPainel();
  else mostrarEntrar();
})();
