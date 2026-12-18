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
const CHAVE_ULTIMO_USO = 'lca-painel-ultimo-uso';
const ARMAZENAMENTOS = [64, 128, 256, 512, 1024, 2048];

const banco = window.supabase.createClient(URL_BANCO, CHAVE_PUBLICA, { auth: { persistSession: true, autoRefreshToken: true } });
const $ = (id) => document.getElementById(id);
const conteudo = $('conteudo');

const estado = {
  produtos: [], promocoes: [], alteracoes: [], carregado: false, erro: null,
  busca: '', limiteHistorico: 150,
  selecionados: new Set(),
  rascunhoPrecos: new Map(), // "id|gb" -> { pix, cartao }
};
let gaveta = null; // { tipo: 'produto', id, aba, rascunho } | { tipo: 'novo' } | { tipo: 'promo' }
let canal = null;

/* ================= utilidades ================= */

function el(tag, props = {}, ...filhos) {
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

function icone(nome) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'ico');
  const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
  use.setAttribute('href', `#${nome}`);
  svg.append(use);
  return svg;
}

function aviso(texto, { tipo = 'ok', acao } = {}) {
  const caixa = $('avisos');
  caixa.replaceChildren();
  const item = el('div', { class: `aviso ${tipo}`, role: tipo === 'erro' ? 'alert' : 'status' },
    icone(tipo === 'erro' ? 'i-alerta' : 'i-check'), el('span', {}, texto),
    acao && el('button', { onclick: () => { fechar(); acao.fn(); } }, acao.rotulo));
  caixa.append(item);
  let tempo = setTimeout(fechar, acao ? 8000 : tipo === 'erro' ? 6500 : 3500);
  item.addEventListener('pointerenter', () => clearTimeout(tempo));
  item.addEventListener('pointerleave', () => { tempo = setTimeout(fechar, 2500); });
  function fechar() { clearTimeout(tempo); item.classList.add('sai'); setTimeout(() => item.remove(), 240); }
}

function confirmar(titulo, texto, rotulo = 'Confirmar', perigo = false) {
  const d = $('dialogoConfirmar');
  $('confirmarTitulo').textContent = titulo;
  $('confirmarTexto').textContent = texto;
  $('confirmarSim').textContent = rotulo;
  d.classList.toggle('perigo', perigo);
  d.returnValue = '';
  d.showModal();
  return new Promise((ok) => d.addEventListener('close', () => ok(d.returnValue === 'sim'), { once: true }));
}

function mensagemDeErro(erro) {
  const m = String(erro?.message ?? erro);
  if (/texto_limpo/.test(m)) return 'Os textos não podem ter os sinais < ou >.';
  if (/já foi desfeita/.test(m)) return 'Essa alteração já tinha sido desfeita.';
  if (/duplicate key|already exists/.test(m)) return 'Isso já está cadastrado.';
  if (/row-level security|permission|sem permissão/i.test(m)) return 'Sua conta não tem permissão para isso. Entre de novo.';
  if (/Failed to fetch|NetworkError|Load failed/i.test(m)) return 'Sem conexão com a internet. Tente de novo em instantes.';
  return `Não deu certo: ${m}`;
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

// Executa e oferece "Desfazer" no aviso; quem desfaz é o próprio banco.
async function comDesfazer(acao, texto) {
  const ultima = await banco.from('alteracoes').select('id').order('id', { ascending: false }).limit(1);
  const desde = ultima.data?.[0]?.id ?? 0;
  const ok = await rodar(acao);
  if (!ok) return false;
  const novas = (await banco.from('alteracoes').select('id').gt('id', desde).neq('origem', 'desfazer').order('id', { ascending: false })).data ?? [];
  aviso(texto, novas.length ? { acao: { rotulo: 'Desfazer', fn: () => desfazer(novas.map((a) => a.id)) } } : {});
  carregar();
  return true;
}

async function desfazer(ids) {
  for (const id of ids) {
    const { error } = await banco.rpc('desfazer_alteracao', { alteracao_id: id });
    if (error && !/já foi desfeita/.test(error.message)) { aviso(mensagemDeErro(error), { tipo: 'erro' }); return false; }
  }
  aviso('Desfeito. O site voltou ao que era.');
  await carregar();
  return true;
}

const fotoParaTela = (f, mini = true) => (R.fotoEnviada(f) ? (mini ? R.miniaturaDe(f) : f) : `${SITE}/img/${mini ? 't-' : ''}${f}.webp`);
const produto = (id) => estado.produtos.find((p) => p.id === id);
const capaDe = (p) => (p.cores.find((c) => !c.vendido && c.fotos.length) ?? p.cores.find((c) => c.fotos.length))?.fotos[0];
const disponiveis = (p) => p.cores.filter((c) => !c.vendido);
const noSite = (p) => p.visivel && p.precos.length > 0 && disponiveis(p).length > 0;
const promoDe = (id) => estado.promocoes.find((x) => x.produto_id === id && R.estadoDaPromocao(x) === 'no ar');
const corDaBateria = (b) => (b >= 90 ? 'var(--color-ok)' : b >= 80 ? 'var(--color-warn)' : 'var(--color-err)');
const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;

function fotoMini(f, alt = '') {
  return el('span', { class: 'foto-mini' }, f ? el('img', { src: fotoParaTela(f), alt, loading: 'lazy', decoding: 'async', width: 40, height: 40 }) : icone('i-catalogo'));
}

function situacaoDoProduto(p) {
  if (!p.visivel) return ['neutra', 'Escondido'];
  if (!p.precos.length) return ['erro', 'Sem preço'];
  if (!disponiveis(p).length) return ['erro', 'Esgotado'];
  if (p.condicao === 'seminovo' && disponiveis(p).length === 1) return ['alerta', 'Última unidade'];
  return ['ok', 'No site'];
}
const situ = ([tipo, texto], extra) => el('span', { class: `situ ${tipo}`, ...extra }, texto);

function procurar(valor, aoMudar, rotulo = 'Buscar modelo') {
  return el('label', { class: 'procurar' }, icone('i-busca'),
    el('input', { type: 'search', placeholder: rotulo, 'aria-label': rotulo, value: valor, oninput: (e) => aoMudar(e.target.value) }));
}

function sulco(opcoes, atual, aoEscolher, rotulo) {
  const g = el('div', { class: 'sulco', role: 'group', 'aria-label': rotulo });
  for (const [valor, texto, n] of opcoes) {
    g.append(el('button', { 'aria-pressed': String(valor === atual), onclick: () => {
      g.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === valor)));
      aoEscolher(valor);
    }, 'data-v': valor }, texto, n != null && el('span', { class: 'fig' }, String(n))));
  }
  return g;
}

function chave(rotulo, ajuda, ligada, aoMudar) {
  const input = el('input', { type: 'checkbox', role: 'switch', checked: ligada, 'aria-label': rotulo });
  input.addEventListener('change', async () => {
    input.disabled = true;
    const ok = await aoMudar(input.checked);
    input.disabled = false;
    if (!ok) input.checked = !input.checked;
  });
  if (!rotulo) return input;
  return el('label', { class: 'chave' }, el('span', {}, el('b', {}, rotulo), ajuda && el('small', {}, ajuda)), input);
}

/* ================= barra de ações (lote ou salvar) ================= */

function mostrarBarra(...todos) {
  const filhos = todos.filter((f) => f != null && f !== false);
  const barra = $('barraAcoes');
  if (!filhos.length) { barra.hidden = true; barra.replaceChildren(); document.body.classList.remove('com-barra'); return; }
  barra.replaceChildren(...filhos);
  barra.hidden = false;
  document.body.classList.add('com-barra');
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
    await sair('A sessão terminou porque o painel ficou 2 dias sem uso. Entre de novo.');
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
  estado.rascunhoPrecos.clear();
  mostrarBarra();
  mostrarEntrar(motivo);
}

let tokenDoCaptcha = null;
function mostrarEntrar(motivo = '') {
  $('telaEntrar').hidden = false;
  $('erroEntrar').textContent = motivo;
  document.title = 'Entrar, painel da LCA Store';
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
  $('verSenha').setAttribute('aria-pressed', String(ver));
  $('verSenha').setAttribute('aria-label', ver ? 'Esconder senha' : 'Mostrar senha');
  $('verSenha').querySelector('use').setAttribute('href', ver ? '#i-olho-off' : '#i-olho');
});
['keydown', 'keyup'].forEach((t) => $('senha').addEventListener(t, (e) => { if (e.getModifierState) $('capsLock').hidden = !e.getModifierState('CapsLock'); }));

$('formEntrar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const botao = $('botaoEntrar');
  const erro = $('erroEntrar');
  const email = $('email').value.trim();
  erro.textContent = '';
  if (!email || !$('senha').value) { erro.textContent = 'Preencha o e-mail e a senha.'; return; }
  if (TURNSTILE_SITE_KEY && !tokenDoCaptcha) { erro.textContent = 'Marque a verificação antes de entrar.'; return; }
  botao.classList.add('carregando');
  const { error } = await banco.auth.signInWithPassword({ email, password: $('senha').value, options: tokenDoCaptcha ? { captchaToken: tokenDoCaptcha } : undefined });
  botao.classList.remove('carregando');
  if (window.turnstile) { window.turnstile.reset('#captcha'); tokenDoCaptcha = null; }
  if (error) {
    erro.textContent = /invalid login/i.test(error.message) ? 'E-mail ou senha incorretos.'
      : error.status === 429 ? 'Muitas tentativas seguidas. Espere alguns minutos.'
      : /captcha/i.test(error.message) ? 'A verificação falhou. Tente de novo.'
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
    ligarVoz({ banco, el, icone, aviso, mensagemDeErro, desfazer, aoMudar: carregar });
  }
}

/* ================= dados ================= */

let carregando = null;
async function carregar() {
  if (carregando) return carregando;
  carregando = (async () => {
    const [{ data, error }, promos, alteracoes] = await Promise.all([
      banco.from('produtos').select('*, precos(*), cores(*)').order('ordem'),
      banco.from('promocoes').select('*').order('inicio', { ascending: false }).limit(60),
      banco.from('alteracoes').select('*').neq('origem', 'desfazer').order('id', { ascending: false }).limit(estado.limiteHistorico),
    ]);
    if (error) { falhas.banco = true; mostrarFalha(); estado.erro = error; if (!estado.carregado) desenhar(); aviso(mensagemDeErro(error), { tipo: 'erro' }); return; }
    estado.erro = null;
    if (falhas.banco) { falhas.banco = false; mostrarFalha(); }
    estado.produtos = data.map((p) => ({ ...p,
      precos: p.precos.sort((a, b) => a.armazenamento_gb - b.armazenamento_gb),
      cores: p.cores.sort((a, b) => a.ordem - b.ordem || a.id - b.id) }));
    estado.promocoes = promos.data ?? [];
    estado.alteracoes = alteracoes.data ?? [];
    estado.carregado = true;
    atualizarContagens();
    redesenharSeguro();
  })().finally(() => { carregando = null; });
  return carregando;
}

// Redesenha sem atrapalhar quem está editando: rascunho de preço ou gaveta com mudança fica como está.
function redesenharSeguro() {
  if (gaveta?.tipo === 'produto' && $('gaveta').open) {
    if (contarMudancasGaveta() === 0) desenharGaveta();
  }
  if (rotaAtual().nome === 'precos' && estado.rascunhoPrecos.size) return;
  desenhar({ manterRolagem: true });
}

const falhas = { canal: false, banco: false };
// O aviso só aparece quando algo quebra: sem internet, banco fora do ar ou atualização em tempo real caída.
function mostrarFalha() {
  const texto = !navigator.onLine ? 'Sem internet' : falhas.banco ? 'Banco fora do ar' : falhas.canal ? 'Atualização parada' : '';
  document.querySelectorAll('[data-ao-vivo]').forEach((x) => {
    x.hidden = !texto;
    x.querySelector('span').textContent = texto;
    x.title = texto ? 'O painel tenta de novo sozinho.' : '';
  });
}

function escutarMudancas() {
  if (canal) return;
  let espera;
  const recarregar = () => { clearTimeout(espera); espera = setTimeout(carregar, 300); };
  canal = banco.channel('painel');
  for (const table of ['produtos', 'precos', 'cores', 'promocoes']) canal.on('postgres_changes', { event: '*', schema: 'public', table }, recarregar);
  canal.subscribe((s) => {
    falhas.canal = s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED';
    mostrarFalha();
  });
  addEventListener('online', () => { mostrarFalha(); recarregar(); });
  addEventListener('offline', mostrarFalha);
  addEventListener('focus', recarregar);
  setInterval(() => { if (!document.hidden) recarregar(); }, 60_000);
}

function atualizarContagens() {
  const n = estado.promocoes.filter((x) => R.estadoDaPromocao(x) === 'no ar').length;
  document.querySelectorAll('[data-contagem="promocoes"]').forEach((x) => { x.textContent = n; x.hidden = !n; });
}

/* ================= rotas ================= */

function rotaAtual() {
  const [caminho, busca = ''] = location.hash.slice(2).split('?');
  return { nome: caminho || 'inicio', params: new URLSearchParams(busca) };
}
function trocarParametro(chaveP, valor) {
  const { nome, params } = rotaAtual();
  if (valor && valor !== 'todos') params.set(chaveP, valor); else params.delete(chaveP);
  const q = params.toString();
  history.replaceState(null, '', `#/${nome}${q ? `?${q}` : ''}`);
}

let rotaAnterior = location.hash;
window.addEventListener('hashchange', async () => {
  const saindoDePrecos = rotaAnterior.startsWith('#/precos') && !location.hash.startsWith('#/precos');
  if (saindoDePrecos && estado.rascunhoPrecos.size) {
    const sim = await confirmar('Sair sem salvar os preços?', `${plural(estado.rascunhoPrecos.size, 'preço alterado', 'preços alterados')} ainda não foi para o site.`, 'Sair sem salvar', true);
    if (!sim) { history.replaceState(null, '', rotaAnterior); return; }
    estado.rascunhoPrecos.clear();
  }
  if (rotaAnterior.split('?')[0] !== location.hash.split('?')[0]) { estado.selecionados.clear(); estado.busca = rotaAtual().params.get('q') ?? ''; }
  rotaAnterior = location.hash;
  desenhar();
  window.scrollTo({ top: 0 });
});

const TITULOS = { inicio: 'Visão geral', produtos: 'Produtos', estoque: 'Estoque', precos: 'Preços', promocoes: 'Promoções', historico: 'Histórico' };
const TELAS = { inicio: telaInicio, produtos: telaProdutos, estoque: telaEstoque, precos: telaPrecos, promocoes: telaPromocoes, historico: telaHistorico };

function desenhar({ manterRolagem = false } = {}) {
  if ($('telaPainel').hidden) return;
  const { nome } = rotaAtual();
  const tela = TELAS[nome] ? nome : 'inicio';
  document.querySelectorAll('[data-rota]').forEach((a) => (a.dataset.rota === tela ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  document.title = `${TITULOS[tela]}, painel da LCA Store`;
  const y = window.scrollY;
  const foco = document.activeElement?.matches?.('.procurar input') ? document.activeElement.selectionStart : null;
  conteudo.replaceChildren(estado.erro && !estado.carregado ? telaErro() : TELAS[tela]());
  if (foco != null) { const i = conteudo.querySelector('.procurar input'); i?.focus(); i?.setSelectionRange(foco, foco); }
  if (manterRolagem) window.scrollTo({ top: y });
  barraDaTela(tela);
}

function telaErro() {
  return el('div', { class: 'folha estado' }, icone('i-alerta'), el('b', {}, 'Não consegui carregar os dados'), 'Confira a internet. O painel tenta de novo sozinho a cada minuto.',
    el('button', { class: 'btn', onclick: carregar }, 'Tentar agora'));
}

function barraDaTela(tela) {
  if (tela === 'precos' && estado.rascunhoPrecos.size) return barraDePrecos();
  if ((tela === 'estoque' || tela === 'produtos') && estado.selecionados.size) return barraDeLote(tela);
  mostrarBarra();
}

function linhasCarregando(colunas, n = 6) {
  return Array.from({ length: n }, () => el('tr', { class: 'linha-carregando' }, Array.from({ length: colunas }, (_, i) => el('td', {}, el('span', { class: 'barra-cinza', style: { width: i === 0 ? '70%' : '50%' } })))));
}

/* ================= visão geral ================= */

function pendencias() {
  const itens = [];
  for (const p of estado.produtos) {
    if (!p.visivel) itens.push({ p, situ: ['neutra', 'Escondido do site'], acao: ['Mostrar no site', () => comDesfazer(() => banco.from('produtos').update({ visivel: true }).eq('id', p.id), `${p.nome} voltou para o site.`)] });
    else if (!p.precos.length) itens.push({ p, situ: ['erro', 'Sem preço'], acao: ['Definir preço', () => abrirProduto(p.id, 'precos')] });
    else if (!disponiveis(p).length) itens.push({ p, situ: ['erro', 'Esgotado'], acao: ['Repor estoque', () => abrirProduto(p.id, 'estoque')] });
    else if (p.condicao === 'seminovo' && disponiveis(p).length === 1) itens.push({ p, situ: ['alerta', 'Última unidade'], acao: ['Ver estoque', () => { location.hash = `#/estoque?q=${encodeURIComponent(p.nome)}`; }] });
    else if (disponiveis(p).some((c) => !c.fotos.length)) itens.push({ p, situ: ['alerta', 'Cor sem foto'], acao: ['Enviar foto', () => abrirProduto(p.id, 'estoque')] });
  }
  return itens;
}

function telaInicio() {
  const hoje = new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });
  const total = estado.produtos.length;
  const visiveis = estado.produtos.filter(noSite).length;
  const seminovos = estado.produtos.filter((p) => p.condicao === 'seminovo').reduce((n, p) => n + disponiveis(p).length, 0);
  const esgotadas = estado.produtos.reduce((n, p) => n + p.cores.filter((c) => c.vendido).length, 0);
  const noAr = estado.promocoes.filter((x) => R.estadoDaPromocao(x) === 'no ar');
  const lista = pendencias();
  const numero = (valor, de) => (estado.carregado ? [String(valor), de != null && el('span', {}, ` de ${de}`)] : '…');

  return el('div', { class: 'pagina' },
    el('header', { class: 'cabeca' }, el('div', {}, el('h1', {}, 'Visão geral'), el('p', {}, hoje.charAt(0).toUpperCase() + hoje.slice(1)))),
    el('nav', { class: 'folha numeros', 'aria-label': 'Números da loja' },
      el('a', { href: '#/produtos?f=site' }, el('small', {}, 'Modelos no site'), el('b', {}, numero(visiveis, total))),
      el('a', { href: '#/estoque?c=seminovo&f=dentro' }, el('small', {}, 'Seminovos à venda'), el('b', {}, numero(seminovos))),
      el('a', { href: '#/estoque?f=fora' }, el('small', {}, 'Cores esgotadas'), el('b', {}, numero(esgotadas))),
      el('a', { href: '#/promocoes' }, el('small', {}, 'Promoções no ar'), el('b', {}, numero(noAr.length)))),
    el('div', { class: 'atalhos' },
      el('a', { class: 'btn', href: '#/precos' }, icone('i-etiqueta'), 'Atualizar preços'),
      el('a', { class: 'btn', href: '#/estoque' }, icone('i-caixa'), 'Dar baixa no estoque'),
      el('button', { class: 'btn', onclick: abrirNovaPromocao }, icone('i-raio'), 'Nova promoção'),
      el('button', { class: 'btn', onclick: abrirNovoProduto }, icone('i-mais'), 'Cadastrar produto')),
    el('div', { class: 'duas-colunas' },
      el('section', { class: 'secao' },
        el('div', { class: 'secao-cabeca' }, el('h2', {}, 'Pendências'), el('p', {}, 'Modelos fora do site ou perto de acabar.')),
        el('div', { class: 'folha tabela-caixa' }, !estado.carregado ? el('table', { class: 'tabela' }, el('tbody', {}, linhasCarregando(3, 4)))
          : lista.length ? el('table', { class: 'tabela' },
            el('thead', {}, el('tr', {}, el('th', {}, 'Produto'), el('th', {}, 'O que houve'), el('th', { class: 'num' }, 'Ação'))),
            el('tbody', {}, lista.map(({ p, situ: s, acao: [rotulo, fn] }) => el('tr', {},
              el('td', { class: 'principal' }, el('div', { class: 'item' }, fotoMini(capaDe(p)), el('button', { class: 'ligar', onclick: () => abrirProduto(p.id) }, el('b', {}, p.nome), el('small', {}, p.condicao === 'lacrado' ? 'Lacrado' : 'Seminovo')))),
              el('td', {}, situ(s)),
              el('td', { class: 'acoes' }, el('button', { class: 'btn mini', onclick: fn }, rotulo))))))
            : el('div', { class: 'estado' }, el('b', {}, 'Nenhuma pendência'), 'Todos os modelos estão no site, com preço e estoque.'))),
      el('div', { class: 'coluna' },
        el('section', { class: 'secao' },
          el('div', { class: 'secao-cabeca' }, el('h2', {}, 'Promoção no ar')),
          noAr.length ? noAr.map(cartaoPromoNoAr) : el('div', { class: 'folha estado' }, 'Nenhuma promoção no ar agora.', el('button', { class: 'btn', onclick: abrirNovaPromocao }, icone('i-raio'), 'Criar promoção'))),
        el('section', { class: 'secao' },
          el('div', { class: 'secao-cabeca' }, el('h2', {}, 'Últimas alterações'), el('a', { class: 'ligacao', href: '#/historico' }, 'Ver histórico')),
          el('div', { class: 'folha' }, estado.alteracoes.length
            ? estado.alteracoes.slice(0, 5).map((a) => registro(R.entradaDoHistorico(a, produto), false))
            : el('div', { class: 'estado' }, estado.carregado ? 'Nenhuma alteração ainda.' : 'Carregando…'))))));
}

/* ================= produtos ================= */

function telaProdutos() {
  const { params } = rotaAtual();
  const f = params.get('f') ?? 'todos';
  const c = params.get('c') ?? 'todos';
  const busca = params.get('q') ?? '';
  const termo = busca.trim().toLowerCase();
  const filtroF = (p) => f === 'todos' || (f === 'site' ? noSite(p) : f === 'fora' ? !noSite(p) : Boolean(promoDe(p.id)));
  const lista = estado.produtos.filter((p) => (c === 'todos' || p.condicao === c) && filtroF(p) && p.nome.toLowerCase().includes(termo));
  const conta = (fn) => estado.produtos.filter((p) => (c === 'todos' || p.condicao === c) && fn(p)).length;

  const corpo = el('tbody', {}, !estado.carregado ? linhasCarregando(7) : lista.length ? lista.map(linhaProduto)
    : el('tr', {}, el('td', { colspan: 7 }, el('div', { class: 'vazio-tabela' }, el('b', {}, 'Nenhum produto encontrado'), termo ? `Nada com "${busca}".` : 'Mude os filtros ou cadastre um produto.'))));
  return el('div', { class: 'pagina' },
    el('header', { class: 'cabeca' },
      el('div', {}, el('h1', {}, 'Produtos'), el('p', {}, estado.carregado ? `${plural(estado.produtos.length, 'modelo', 'modelos')}, ${estado.produtos.filter(noSite).length} aparecendo no site.` : 'Carregando…')),
      el('div', { class: 'cabeca-acoes' }, el('button', { class: 'btn tinta', onclick: abrirNovoProduto }, icone('i-mais'), 'Cadastrar produto'))),
    el('div', { class: 'ferramentas' },
      procurar(busca, (v) => { trocarParametro('q', v); desenhar({ manterRolagem: true }); }),
      sulco([['todos', 'Todos', conta(() => true)], ['site', 'No site', conta(noSite)], ['fora', 'Fora do site', conta((p) => !noSite(p))], ['oferta', 'Em oferta', conta((p) => promoDe(p.id))]], f, (v) => { trocarParametro('f', v); desenhar({ manterRolagem: true }); }, 'Situação'),
      sulco([['todos', 'Lacrados e seminovos'], ['lacrado', 'Lacrados'], ['seminovo', 'Seminovos']], c, (v) => { trocarParametro('c', v); desenhar({ manterRolagem: true }); }, 'Condição')),
    el('div', { class: 'folha tabela-caixa' }, el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {},
        el('th', { class: 'check' }, el('input', { type: 'checkbox', 'aria-label': 'Selecionar todos', checked: lista.length > 0 && lista.every((p) => estado.selecionados.has(p.id)), onchange: (e) => { lista.forEach((p) => (e.target.checked ? estado.selecionados.add(p.id) : estado.selecionados.delete(p.id))); desenhar({ manterRolagem: true }); } })),
        el('th', {}, 'Produto'), el('th', {}, 'Cores em estoque'), el('th', { class: 'num' }, 'Pix a partir de'), el('th', {}, 'Situação'), el('th', {}))),
      corpo)));
}

function linhaProduto(p) {
  const promo = promoDe(p.id);
  const preco = promo ? p.precos.find((x) => x.armazenamento_gb === promo.armazenamento_gb) : p.precos[0];
  const livres = disponiveis(p).length;
  const marcado = estado.selecionados.has(p.id);
  return el('tr', { class: marcado ? 'selecionada' : '' },
    el('td', { class: 'check' }, el('input', { type: 'checkbox', 'aria-label': `Selecionar ${p.nome}`, checked: marcado, onchange: (e) => { e.target.checked ? estado.selecionados.add(p.id) : estado.selecionados.delete(p.id); desenhar({ manterRolagem: true }); } })),
    el('td', { class: 'principal' }, el('div', { class: 'item' }, fotoMini(capaDe(p)), el('button', { class: 'ligar', onclick: () => abrirProduto(p.id) }, el('b', {}, p.nome), el('small', {}, p.condicao === 'lacrado' ? 'Lacrado' : 'Seminovo')))),
    el('td', { 'data-rotulo': 'Cores em estoque' }, el('span', { class: 'item' }, el('span', { class: 'amostras' }, p.cores.slice(0, 6).map((c) => el('i', { class: `amostra${c.vendido ? ' fora' : ''}`, style: { '--c': c.hex }, title: `${c.nome}${c.vendido ? ', esgotada' : ''}` }))), el('span', { class: 'fig mudo' }, `${livres} de ${p.cores.length}`))),
    el('td', { class: 'num', 'data-rotulo': 'Pix a partir de' }, preco ? el('span', { class: `preco-celula${promo ? ' oferta' : ''}` }, promo && el('s', {}, R.brl(preco.pix)), el('b', {}, R.brl(promo ? promo.preco_pix : preco.pix))) : el('span', { class: 'mudo' }, 'sem preço')),
    el('td', { 'data-rotulo': 'Situação' }, promo ? situ(['oferta', 'Em oferta'], { style: { '--promo': promo.cor_destaque } }) : situ(situacaoDoProduto(p))),
    el('td', { class: 'acoes' }, el('div', { class: 'acoes-linha' }, el('button', { class: `btn mini${p.visivel ? '' : ' positivo'}`, onclick: (e) => { e.currentTarget.disabled = true; comDesfazer(() => banco.from('produtos').update({ visivel: !p.visivel }).eq('id', p.id), p.visivel ? `${p.nome} saiu do site.` : `${p.nome} voltou para o site.`); } }, p.visivel ? 'Esconder do site' : 'Mostrar no site'), el('button', { class: 'btn mini', onclick: () => abrirProduto(p.id) }, 'Editar'))));
}

function barraDeLote(tela) {
  const n = estado.selecionados.size;
  const limpar = el('button', { class: 'btn leve mini', onclick: () => { estado.selecionados.clear(); desenhar({ manterRolagem: true }); } }, 'Limpar');
  if (tela === 'produtos') {
    const ids = [...estado.selecionados];
    const mudar = (visivel) => comDesfazer(async () => {
      const r = await banco.from('produtos').update({ visivel }).in('id', ids);
      estado.selecionados.clear();
      return r;
    }, visivel ? `${plural(ids.length, 'modelo voltou', 'modelos voltaram')} para o site.` : `${plural(ids.length, 'modelo saiu', 'modelos saíram')} do site.`);
    const sel = estado.produtos.filter((p) => estado.selecionados.has(p.id));
    return mostrarBarra(el('span', {}, plural(n, 'modelo selecionado', 'modelos selecionados')),
      sel.some((p) => !p.visivel) && el('button', { class: 'btn mini', onclick: () => mudar(true) }, 'Mostrar no site'),
      sel.some((p) => p.visivel) && el('button', { class: 'btn mini', onclick: () => mudar(false) }, 'Esconder do site'), limpar);
  }
  const ids = [...estado.selecionados].map(Number);
  const mudar = (vendido) => comDesfazer(async () => {
    const r = await banco.from('cores').update({ vendido }).in('id', ids);
    estado.selecionados.clear();
    return r;
  }, vendido ? `${plural(ids.length, 'cor marcada', 'cores marcadas')} como esgotada.` : `${plural(ids.length, 'cor voltou', 'cores voltaram')} ao estoque.`);
  const cores = estado.produtos.flatMap((p) => p.cores).filter((c) => ids.includes(c.id));
  return mostrarBarra(el('span', {}, plural(n, 'cor selecionada', 'cores selecionadas')),
    cores.some((c) => !c.vendido) && el('button', { class: 'btn mini', onclick: () => mudar(true) }, 'Marcar esgotado'),
    cores.some((c) => c.vendido) && el('button', { class: 'btn mini', onclick: () => mudar(false) }, 'Voltar ao estoque'), limpar);
}

/* ================= estoque (o livro) ================= */

function alternarEstoque(c, rotuloItem) {
  const g = el('div', { class: 'estoque-alternar', role: 'group', 'aria-label': `Estoque de ${rotuloItem}` });
  const marcar = async (vendido) => {
    if (c.vendido === vendido) return;
    g.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    await comDesfazer(() => banco.from('cores').update({ vendido }).eq('id', c.id), vendido ? `${rotuloItem} marcado como esgotado. Saiu do site.` : `${rotuloItem} voltou ao estoque.`);
  };
  g.append(
    situ(c.vendido ? ['erro', 'Esgotado'] : ['ok', 'Em estoque']),
    el('button', { class: `btn mini${c.vendido ? ' positivo' : ''}`, onclick: () => marcar(!c.vendido) }, c.vendido ? 'Repor' : 'Esgotar'));
  return g;
}

function telaEstoque() {
  const { params } = rotaAtual();
  const f = params.get('f') ?? 'todos';
  const c = params.get('c') ?? 'todos';
  const busca = params.get('q') ?? '';
  const termo = busca.trim().toLowerCase();
  const todasCores = estado.produtos.filter((p) => c === 'todos' || p.condicao === c).flatMap((p) => p.cores.map((cor) => ({ p, cor })));
  const conta = (fn) => todasCores.filter(fn).length;
  const grupos = estado.produtos
    .filter((p) => (c === 'todos' || p.condicao === c) && `${p.nome} ${p.cores.map((x) => x.nome).join(' ')}`.toLowerCase().includes(termo))
    .map((p) => ({ p, cores: p.cores.filter((cor) => (f === 'todos' || (f === 'fora' ? cor.vendido : !cor.vendido)) && (!termo || p.nome.toLowerCase().includes(termo) || cor.nome.toLowerCase().includes(termo))) }))
    .filter((g) => g.cores.length);

  const linhas = [];
  for (const { p, cores } of grupos) {
    const livres = disponiveis(p).length;
    const todosMarcados = cores.every((x) => estado.selecionados.has(String(x.id)));
    linhas.push(el('tr', { class: 'grupo' },
      el('td', { class: 'check' }, el('input', { type: 'checkbox', 'aria-label': `Selecionar cores do ${p.nome}`, checked: todosMarcados, onchange: (e) => { cores.forEach((x) => (e.target.checked ? estado.selecionados.add(String(x.id)) : estado.selecionados.delete(String(x.id)))); desenhar({ manterRolagem: true }); } })),
      el('td', { class: 'principal', colspan: 3 }, el('div', { class: 'item' }, fotoMini(capaDe(p)), el('button', { class: 'ligar', onclick: () => abrirProduto(p.id, 'estoque') }, el('b', {}, p.nome), el('small', {}, `${p.condicao === 'lacrado' ? 'Lacrado' : 'Seminovo'}, ${livres} de ${p.cores.length} disponíveis`)))),
      el('td', { class: 'acoes' },
        livres && livres < p.cores.length && el('button', { class: 'btn mini positivo', onclick: () => comDesfazer(() => banco.from('cores').update({ vendido: false }).eq('produto_id', p.id), `${p.nome} voltou ao estoque.`) }, 'Repor tudo'),
        livres ? el('button', { class: 'btn mini', onclick: async () => {
          if (!(await confirmar(`Esgotar o ${p.nome} inteiro?`, 'Todas as cores saem do site agora. Dá para desfazer em seguida.', 'Esgotar tudo', true))) return;
          comDesfazer(() => banco.from('cores').update({ vendido: true }).eq('produto_id', p.id), `${p.nome} esgotado. Saiu do site.`);
        } }, 'Esgotar tudo')
          : el('button', { class: 'btn mini positivo', onclick: () => comDesfazer(() => banco.from('cores').update({ vendido: false }).eq('produto_id', p.id), `${p.nome} voltou ao estoque.`) }, 'Repor tudo'))));
    for (const cor of cores) {
      const marcado = estado.selecionados.has(String(cor.id));
      const rotuloItem = `${p.nome} ${cor.nome}`;
      linhas.push(el('tr', { class: marcado ? 'selecionada' : '' },
        el('td', { class: 'check' }, el('input', { type: 'checkbox', 'aria-label': `Selecionar ${rotuloItem}`, checked: marcado, onchange: (e) => { e.target.checked ? estado.selecionados.add(String(cor.id)) : estado.selecionados.delete(String(cor.id)); desenhar({ manterRolagem: true }); } })),
        el('td', { class: 'principal' }, el('span', { class: 'item' }, el('i', { class: `amostra${cor.vendido ? ' fora' : ''}`, style: { '--c': cor.hex } }), el('span', {}, cor.nome))),
        el('td', { 'data-rotulo': 'Bateria' }, cor.bateria ? el('span', { class: 'bateria-celula' }, el('i', { style: { '--b': `${cor.bateria}%`, '--cor-b': corDaBateria(cor.bateria) } }), `${cor.bateria}%`) : el('span', { class: 'mudo' }, p.condicao === 'lacrado' ? 'nova' : '')),
        el('td', { 'data-rotulo': 'Fotos' }, cor.fotos.length ? el('span', { class: 'mudo' }, plural(cor.fotos.length, 'foto', 'fotos')) : situ(['alerta', 'Sem foto'])),
        el('td', { class: 'acoes' }, alternarEstoque(cor, rotuloItem))));
    }
  }

  return el('div', { class: 'pagina' },
    el('header', { class: 'cabeca' },
      el('div', {}, el('h1', {}, 'Estoque'), el('p', {}, 'Marque o que acabou. O site tira na hora e volta quando você repõe.'))),
    el('div', { class: 'ferramentas' },
      procurar(busca, (v) => { trocarParametro('q', v); desenhar({ manterRolagem: true }); }, 'Buscar modelo ou cor'),
      sulco([['todos', 'Todas', conta(() => true)], ['dentro', 'Em estoque', conta((x) => !x.cor.vendido)], ['fora', 'Esgotadas', conta((x) => x.cor.vendido)]], f, (v) => { trocarParametro('f', v); desenhar({ manterRolagem: true }); }, 'Situação'),
      sulco([['todos', 'Lacrados e seminovos'], ['lacrado', 'Lacrados'], ['seminovo', 'Seminovos']], c, (v) => { trocarParametro('c', v); desenhar({ manterRolagem: true }); }, 'Condição')),
    el('div', { class: 'folha tabela-caixa' }, el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, el('th', { class: 'check' }), el('th', {}, 'Cor'), el('th', {}, 'Bateria'), el('th', {}, 'Fotos'), el('th', { class: 'num' }, 'Estoque'))),
      el('tbody', {}, !estado.carregado ? linhasCarregando(5) : linhas.length ? linhas
        : el('tr', {}, el('td', { colspan: 5 }, el('div', { class: 'vazio-tabela' }, el('b', {}, 'Nada por aqui'), f === 'fora' ? 'Nenhuma cor esgotada.' : 'Nenhuma cor com esses filtros.')))))));
}

/* ================= preços ================= */

// 10999 vira 10.999 ao sair do campo; centavos ficam como foram digitados.
const formatar = (t) => { const n = R.lerPreco(t); return Number.isInteger(n) && n > 0 ? n.toLocaleString('pt-BR') : t; };

function telaPrecos() {
  const { params } = rotaAtual();
  const c = params.get('c') ?? 'todos';
  const busca = params.get('q') ?? '';
  const termo = busca.trim().toLowerCase();
  const lista = estado.produtos.filter((p) => (c === 'todos' || p.condicao === c) && p.nome.toLowerCase().includes(termo));
  const linhas = [];
  for (const p of lista) {
    const promo = promoDe(p.id);
    linhas.push(el('tr', { class: 'grupo' },
      el('td', { class: 'principal', colspan: 5 }, el('div', { class: 'item' }, fotoMini(capaDe(p)),
        el('button', { class: 'ligar', onclick: () => abrirProduto(p.id, 'precos') }, el('b', {}, p.nome), el('small', {}, p.condicao === 'lacrado' ? 'Lacrado' : 'Seminovo')),
        promo && situ(['oferta', `Em oferta no ${R.nomeGb(promo.armazenamento_gb)}`], { style: { '--promo': promo.cor_destaque } })))));
    if (!p.precos.length) linhas.push(el('tr', {}, el('td', { colspan: 5 }, el('span', { class: 'mudo' }, 'Sem preço cadastrado. '), el('button', { class: 'ligacao', onclick: () => abrirProduto(p.id, 'precos') }, 'Adicionar armazenamento'))));
    for (const x of p.precos) linhas.push(linhaDePreco(p, x));
  }
  return el('div', { class: 'pagina' },
    el('header', { class: 'cabeca' }, el('div', {}, el('h1', {}, 'Preços'), el('p', {}, 'Edite direto na tabela. O site só muda quando você salva.'))),
    el('div', { class: 'ferramentas' },
      procurar(busca, (v) => { trocarParametro('q', v); desenhar({ manterRolagem: true }); }),
      sulco([['todos', 'Lacrados e seminovos'], ['lacrado', 'Lacrados'], ['seminovo', 'Seminovos']], c, (v) => { trocarParametro('c', v); desenhar({ manterRolagem: true }); }, 'Condição')),
    el('div', { class: 'folha tabela-caixa' }, el('table', { class: 'tabela' },
      el('thead', {}, el('tr', {}, el('th', {}, 'Armazenamento'), el('th', {}, 'Pix'), el('th', {}, 'Cartão (total)'), el('th', { class: 'num' }, 'Parcela em 12x'), el('th', { class: 'num' }, 'Variação'))),
      el('tbody', {}, !estado.carregado ? linhasCarregando(5) : linhas.length ? linhas : el('tr', {}, el('td', { colspan: 5 }, el('div', { class: 'vazio-tabela' }, el('b', {}, 'Nenhum modelo encontrado'), 'Mude a busca ou o filtro.')))))));
}

function linhaDePreco(p, x) {
  const k = `${p.id}|${x.armazenamento_gb}`;
  const orig = { pix: Number(x.pix), cartao: Number(x.cartao) };
  const r = estado.rascunhoPrecos.get(k) ?? { pix: String(orig.pix), cartao: String(orig.cartao) };
  const variacao = el('span');
  const parcela = el('span', { class: 'fig mudo' });
  const inputs = {};
  const atualizar = () => {
    const pix = R.lerPreco(r.pix);
    const cartao = R.lerPreco(r.cartao);
    const mudou = pix !== orig.pix || cartao !== orig.cartao;
    inputs.pix.classList.toggle('mudou', pix !== orig.pix);
    inputs.cartao.classList.toggle('mudou', cartao !== orig.cartao);
    if (mudou) estado.rascunhoPrecos.set(k, r); else estado.rascunhoPrecos.delete(k);
    parcela.textContent = cartao > 0 ? (cartao / 12).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }) : '';
    if (pix > 0 && pix !== orig.pix) {
      const pct = Math.round(((pix - orig.pix) / orig.pix) * 100);
      variacao.textContent = `${pct > 0 ? '+' : ''}${pct}%`;
      variacao.className = `var ${R.mudancaGrande(orig.pix, pix) ? 'grande' : pct < 0 ? 'desce' : 'sobe'}`;
    } else { variacao.textContent = ''; variacao.className = ''; }
    barraDePrecos();
  };
  const campo = (nome, rotulo) => {
    inputs[nome] = el('input', { inputmode: 'decimal', value: formatar(r[nome]), 'aria-label': `${rotulo} do ${p.nome} ${R.nomeGb(x.armazenamento_gb)}`, oninput: (e) => { r[nome] = e.target.value; atualizar(); },
      onblur: (e) => { const v = formatar(e.target.value); if (v !== e.target.value) { e.target.value = v; r[nome] = v; } },
      onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); const todos = [...conteudo.querySelectorAll('.moeda input')]; todos[todos.indexOf(e.target) + 1]?.focus(); } } });
    return el('span', { class: 'moeda' }, inputs[nome]);
  };
  const linha = el('tr', {},
    el('td', { class: 'principal' }, el('span', { class: 'fig' }, R.nomeGb(x.armazenamento_gb))),
    el('td', { 'data-rotulo': 'Pix' }, campo('pix', 'Pix')),
    el('td', { 'data-rotulo': 'Cartão (total)' }, campo('cartao', 'Cartão')),
    el('td', { class: 'num', 'data-rotulo': '12x de' }, parcela),
    el('td', { class: 'num' }, variacao));
  queueMicrotask(atualizar);
  return linha;
}

function barraDePrecos() {
  const n = estado.rascunhoPrecos.size;
  if (!n) { if (rotaAtual().nome === 'precos') mostrarBarra(); return; }
  mostrarBarra(el('span', {}, plural(n, 'preço alterado', 'preços alterados')),
    el('button', { class: 'btn leve mini', onclick: () => { estado.rascunhoPrecos.clear(); desenhar({ manterRolagem: true }); } }, 'Descartar'),
    el('button', { class: 'btn ouro mini', id: 'salvarPrecos', onclick: salvarPrecos }, 'Salvar no site'));
}

async function salvarPrecos() {
  const itens = [...estado.rascunhoPrecos].map(([k, r]) => {
    const [id, gb] = k.split('|');
    const p = produto(id);
    const x = p?.precos.find((y) => y.armazenamento_gb === Number(gb));
    return { p, x, pix: R.lerPreco(r.pix), cartao: R.lerPreco(r.cartao) };
  }).filter((i) => i.p && i.x);
  const ruim = itens.find((i) => !(i.pix > 0) || !(i.cartao > 0));
  if (ruim) { aviso(`Confira o preço do ${ruim.p.nome} ${R.nomeGb(ruim.x.armazenamento_gb)}.`, { tipo: 'erro' }); return; }
  const grandes = itens.filter((i) => R.mudancaGrande(Number(i.x.pix), i.pix) || R.mudancaGrande(Number(i.x.cartao), i.cartao));
  if (grandes.length && !(await confirmar('Mudança grande de preço', `Confira antes de publicar: ${grandes.map((i) => `${i.p.nome} ${R.nomeGb(i.x.armazenamento_gb)} de ${R.brl(i.x.pix)} para ${R.brl(i.pix)}`).join('; ')}.`, 'Publicar mesmo assim'))) return;
  $('salvarPrecos')?.classList.add('carregando');
  const ok = await comDesfazer(async () => {
    for (const i of itens) {
      const r = await banco.from('precos').update({ pix: i.pix, cartao: i.cartao }).match({ produto_id: i.p.id, armazenamento_gb: i.x.armazenamento_gb });
      if (r.error) return r;
    }
    return true;
  }, `${plural(itens.length, 'preço salvo', 'preços salvos')}. O site já mostra os valores novos.`);
  if (ok) { estado.rascunhoPrecos.clear(); mostrarBarra(); }
  else $('salvarPrecos')?.classList.remove('carregando');
}

/* ================= promoções ================= */

function faixaPrevia({ titulo, texto, fim, cor_destaque: cor, produto_id: produtoId }) {
  return el('div', { class: 'faixa-previa', style: { '--promo': cor } },
    el('b', {}, titulo || 'Promoção relâmpago'), texto && el('span', {}, texto),
    fim && el('span', {}, 'termina em ', el('span', { class: 'fig', 'data-fim': Date.parse(fim) }, R.restante(Date.parse(fim) - Date.now()))),
    produtoId && el('span', { class: 'ver' }, 'Ver oferta'));
}

function cartaoPromoNoAr(pr) {
  const p = produto(pr.produto_id);
  const original = p?.precos.find((x) => x.armazenamento_gb === pr.armazenamento_gb);
  return el('article', { class: 'folha' },
    faixaPrevia(pr),
    el('div', { class: 'item', style: { padding: 'var(--space-sm) var(--space-md)' } },
      p && fotoMini(capaDe(p)),
      el('span', { style: { flex: '1' } }, el('b', {}, p ? `${p.nome} ${R.nomeGb(pr.armazenamento_gb)}` : pr.titulo),
        el('small', {}, original && pr.preco_pix ? `De ${R.brl(original.pix)} por ${R.brl(pr.preco_pix)} no Pix, ${R.desconto(original.pix, pr.preco_pix)}% a menos` : 'Só o aviso no topo do site')),
      el('button', { class: 'btn mini perigo', onclick: () => encerrarPromocao(pr) }, 'Encerrar agora')));
}

async function encerrarPromocao(pr) {
  if (!(await confirmar('Encerrar a promoção?', 'Ela sai do site agora e o preço volta ao normal.', 'Encerrar', true))) return;
  await comDesfazer(() => banco.from('promocoes').update({ ativa: false }).eq('id', pr.id), 'Promoção encerrada. O site voltou ao preço normal.');
}

function telaPromocoes() {
  const agora = Date.now();
  const ordem = { 'no ar': 0, agendada: 1, encerrada: 2 };
  const todas = [...estado.promocoes].sort((a, b) => ordem[R.estadoDaPromocao(a, agora)] - ordem[R.estadoDaPromocao(b, agora)]);
  const noAr = todas.filter((x) => R.estadoDaPromocao(x, agora) === 'no ar');
  const quando = (d) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const situacoes = { 'no ar': ['ok', 'No ar'], agendada: ['alerta', 'Agendada'], encerrada: ['neutra', 'Encerrada'] };
  return el('div', { class: 'pagina' },
    el('header', { class: 'cabeca' },
      el('div', {}, el('h1', {}, 'Promoções'), el('p', {}, 'A promoção aparece no topo do site com contagem regressiva e sai sozinha no fim do prazo.')),
      el('div', { class: 'cabeca-acoes' }, el('button', { class: 'btn tinta', onclick: abrirNovaPromocao }, icone('i-raio'), 'Nova promoção'))),
    noAr.length > 0 && el('section', { class: 'secao' }, el('h2', {}, 'No ar agora'), noAr.map(cartaoPromoNoAr)),
    el('section', { class: 'secao' }, el('h2', {}, 'Todas'),
      el('div', { class: 'folha tabela-caixa' }, el('table', { class: 'tabela' },
        el('thead', {}, el('tr', {}, el('th', {}, 'Produto'), el('th', {}, 'Preço'), el('th', {}, 'Começa'), el('th', {}, 'Termina'), el('th', {}, 'Situação'), el('th', {}))),
        el('tbody', {}, !estado.carregado ? linhasCarregando(6, 3) : todas.length ? todas.map((pr) => {
          const st = R.estadoDaPromocao(pr, agora);
          const p = produto(pr.produto_id);
          const original = p?.precos.find((x) => x.armazenamento_gb === pr.armazenamento_gb);
          return el('tr', {},
            el('td', { class: 'principal' }, el('div', { class: 'item' }, el('i', { class: 'amostra', style: { '--c': pr.cor_destaque } }), el('span', {}, el('b', {}, p ? `${p.nome} ${R.nomeGb(pr.armazenamento_gb)}` : pr.titulo), el('small', {}, pr.texto)))),
            el('td', { 'data-rotulo': 'Preço' }, original && pr.preco_pix ? el('span', { class: 'preco-celula oferta' }, el('s', {}, R.brl(original.pix)), el('b', {}, R.brl(pr.preco_pix))) : el('span', { class: 'mudo' }, 'só aviso')),
            el('td', { 'data-rotulo': 'Começa' }, el('span', { class: 'fig' }, quando(pr.inicio))),
            el('td', { 'data-rotulo': 'Termina' }, st === 'no ar' ? el('span', { class: 'fig', 'data-fim': Date.parse(pr.fim) }, R.restante(Date.parse(pr.fim) - agora)) : el('span', { class: 'fig mudo' }, pr.ativa || st === 'agendada' ? quando(pr.fim) : 'encerrada antes')),
            el('td', { 'data-rotulo': 'Situação' }, situ(situacoes[st])),
            el('td', { class: 'acoes' }, st !== 'encerrada' && el('button', { class: 'btn mini perigo', onclick: () => encerrarPromocao(pr) }, st === 'agendada' ? 'Cancelar' : 'Encerrar')));
        }) : el('tr', {}, el('td', { colspan: 6 }, el('div', { class: 'vazio-tabela' }, el('b', {}, 'Nenhuma promoção ainda'), 'Crie a primeira em "Nova promoção".'))))))));
}

/* ================= histórico ================= */

const ICONE_DO_TIPO = { preco: 'i-etiqueta', estoque: 'i-caixa', promocao: 'i-raio', modelo: 'i-lapis' };

function registro(e, comBotao = true) {
  return el('div', { class: `registro${e.desfeita ? ' desfeita' : ''}` },
    el('span', { class: 'hora' }, e.quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })),
    el('div', { class: 'registro-corpo' },
      el('div', { class: 'registro-titulo' }, el('b', {}, e.acao), ` ${e.alvo}`),
      e.mudancas.length > 0 && el('div', { class: 'mudancas' }, e.mudancas.map((m) => el('span', { class: 'mudanca' }, el('em', {}, m.rotulo),
        m.cor ? [el('i', { style: { '--c': m.de } }), icone('i-flecha'), el('i', { style: { '--c': m.para } })]
          : [m.de && el('s', {}, m.de), m.de && m.para && icone('i-flecha'), m.para && el('b', {}, m.para)]))),
      el('span', { class: `origem${e.origem === 'voz' ? ' voz' : ''}` }, e.origem === 'voz' ? 'Pelo assistente de voz' : 'Pelo painel')),
    !comBotao ? el('span') : e.desfeita ? el('span', { class: 'desfeito' }, 'Desfeito')
      : el('button', { class: 'btn mini leve', onclick: async (ev) => { const b = ev.currentTarget; b.classList.add('carregando'); if (!(await desfazer([e.id]))) b.classList.remove('carregando'); } }, icone('i-desfazer'), 'Desfazer'));
}

function telaHistorico() {
  const { params } = rotaAtual();
  const f = params.get('f') ?? 'todos';
  const busca = params.get('q') ?? '';
  const todas = estado.alteracoes.map((a) => R.entradaDoHistorico(a, produto));
  const filtradas = R.filtrarHistorico(todas, f, busca);
  const conteudoLista = !estado.carregado ? el('div', { class: 'folha estado' }, 'Carregando…')
    : !filtradas.length ? el('div', { class: 'folha estado' }, el('b', {}, todas.length ? 'Nada com esse filtro' : 'Nenhuma alteração ainda'), todas.length ? 'Mude o filtro ou a busca.' : 'Cada mudança de preço, estoque ou promoção aparece aqui, com a opção de desfazer.')
      : R.agruparHistorico(filtradas).map((dia) => el('section', {},
        el('h2', { class: 'dia-rotulo' }, dia.rotulo),
        el('div', { class: 'folha' }, dia.lotes.flatMap((lote) => {
          const pendentes = lote.itens.filter((e) => !e.desfeita);
          const cabeca = lote.itens.length > 1 && pendentes.length > 1 && el('div', { class: 'registro', style: { background: 'var(--color-paper)' } },
            el('span'), el('span', { class: 'registro-titulo' }, el('b', {}, lote.alvoBase), ` ${plural(lote.itens.length, 'alteração seguida', 'alterações seguidas')}`),
            el('button', { class: 'btn mini', onclick: async (ev) => { ev.currentTarget.classList.add('carregando'); await desfazer(pendentes.map((e) => e.id)); } }, icone('i-desfazer'), `Desfazer as ${pendentes.length}`));
          return [cabeca, ...lote.itens.map((e) => registro(e))];
        }))));
  return el('div', { class: 'pagina' },
    el('header', { class: 'cabeca' }, el('div', {}, el('h1', {}, 'Histórico'), el('p', {}, 'Cada mudança feita pelo painel ou pelo assistente, com a opção de desfazer.'))),
    el('div', { class: 'ferramentas' },
      procurar(busca, (v) => { trocarParametro('q', v); desenhar({ manterRolagem: true }); }, 'Buscar modelo ou ação'),
      sulco(R.FILTROS_DO_HISTORICO.map(([v, nome]) => [v, nome, R.filtrarHistorico(todas, v).length]), f, (v) => { trocarParametro('f', v); desenhar({ manterRolagem: true }); }, 'Tipo')),
    conteudoLista,
    estado.alteracoes.length >= estado.limiteHistorico && el('button', { class: 'btn', style: { 'justify-self': 'center' }, onclick: async (ev) => { ev.currentTarget.classList.add('carregando'); estado.limiteHistorico += 150; await carregar(); } }, 'Mostrar mais antigas'));
}

/* ================= gaveta do produto ================= */

function abrirGaveta(conteudoGaveta, aoFechar) {
  const d = $('gaveta');
  d.replaceChildren(...conteudoGaveta);
  if (!d.open) d.showModal();
  d.onclose = aoFechar ?? null;
}
$('gaveta').addEventListener('cancel', async (e) => {
  if (gaveta?.tipo === 'produto' && contarMudancasGaveta() > 0) {
    e.preventDefault();
    if (await confirmar('Fechar sem salvar?', 'As mudanças desta ficha ainda não foram para o site.', 'Fechar sem salvar', true)) { gaveta = null; $('gaveta').close(); }
  }
});
async function fecharGaveta() {
  if (gaveta?.tipo === 'produto' && contarMudancasGaveta() > 0 && !(await confirmar('Fechar sem salvar?', 'As mudanças desta ficha ainda não foram para o site.', 'Fechar sem salvar', true))) return;
  gaveta = null;
  $('gaveta').close();
}

function novoRascunho(p) {
  return {
    precos: p.precos.map((x) => ({ gb: x.armazenamento_gb, pix: String(Number(x.pix)), cartao: String(Number(x.cartao)), origPix: Number(x.pix), origCartao: Number(x.cartao), nova: false })),
    removidos: new Set(),
    unidades: Object.fromEntries(p.cores.map((c) => [c.id, { nome: c.nome, hex: c.hex, bateria: c.bateria == null ? '' : String(c.bateria) }])),
    detalhes: { nome: p.nome, linha: p.linha, tamanho: p.tamanho, descricao: p.descricao, ficha: R.textoDaFicha(p.ficha) },
  };
}

function contarMudancasGaveta() {
  if (gaveta?.tipo !== 'produto') return 0;
  const p = produto(gaveta.id);
  const r = gaveta.rascunho;
  if (!p || !r) return 0;
  let n = r.removidos.size;
  for (const x of r.precos) if (x.nova || R.lerPreco(x.pix) !== x.origPix || R.lerPreco(x.cartao) !== x.origCartao) n++;
  for (const c of p.cores) {
    const u = r.unidades[c.id];
    if (u && (u.nome !== c.nome || u.hex.toLowerCase() !== c.hex.toLowerCase() || (p.condicao === 'seminovo' && Number(u.bateria) !== c.bateria))) n++;
  }
  const d = r.detalhes;
  if (d.nome !== p.nome || d.linha !== p.linha || d.tamanho !== p.tamanho || d.descricao !== p.descricao || d.ficha !== R.textoDaFicha(p.ficha)) n++;
  return n;
}

function abrirProduto(id, aba = 'precos') {
  const p = produto(id);
  if (!p) return;
  gaveta = { tipo: 'produto', id, aba, rascunho: novoRascunho(p) };
  desenharGaveta();
}

function desenharGaveta() {
  const p = produto(gaveta.id);
  if (!p) { $('gaveta').close(); return; }
  if (contarMudancasGaveta() === 0) gaveta.rascunho = novoRascunho(p);
  const promo = promoDe(p.id);
  const abas = [['precos', 'Preços'], ['estoque', 'Cores, estoque e fotos'], ['detalhes', 'Detalhes']];
  const status = el('span', {});
  const salvar = el('button', { class: 'btn tinta', onclick: salvarProduto }, 'Salvar no site');
  const atualizarPe = () => {
    const n = contarMudancasGaveta();
    status.textContent = n ? plural(n, 'alteração não salva', 'alterações não salvas') : 'Tudo salvo';
    status.className = n ? 'pendente' : '';
    salvar.disabled = n === 0;
  };
  const corpo = el('div', { class: 'gaveta-corpo', oninput: atualizarPe, onchange: atualizarPe },
    gaveta.aba === 'precos' ? abaPrecos(p, atualizarPe) : gaveta.aba === 'estoque' ? abaEstoque(p) : abaDetalhes(p));
  abrirGaveta([
    el('header', { class: 'gaveta-topo' }, fotoMini(capaDe(p), p.nome),
      el('div', {}, el('h2', { id: 'gavetaTitulo' }, p.nome),
        el('p', {}, el('span', { class: 'cond' }, p.condicao === 'lacrado' ? 'Lacrado' : 'Seminovo'), promo ? situ(['oferta', 'Em oferta'], { style: { '--promo': promo.cor_destaque } }) : situ(situacaoDoProduto(p)))),
      el('button', { class: 'icone-btn', 'aria-label': 'Fechar', onclick: fecharGaveta }, icone('i-fechar'))),
    el('div', { class: 'gaveta-abas', role: 'tablist' }, abas.map(([v, nome]) => el('button', { role: 'tab', 'aria-selected': String(gaveta.aba === v), onclick: () => { gaveta.aba = v; desenharGaveta(); } }, nome))),
    corpo,
    el('footer', { class: 'gaveta-pe' }, status,
      el('button', { class: 'btn leve', onclick: () => { gaveta.rascunho = novoRascunho(p); desenharGaveta(); } }, 'Descartar'), salvar)]);
  atualizarPe();
}

function abaPrecos(p, aoMudar) {
  const r = gaveta.rascunho;
  const linhas = el('div', { class: 'lista-precos' });
  const redesenhar = () => { linhas.replaceChildren(...r.precos.map(linha)); adicionar(); aoMudar(); };
  function linha(x) {
    const parcela = el('small', {});
    const variacao = el('span');
    const att = () => {
      const pix = R.lerPreco(x.pix); const cartao = R.lerPreco(x.cartao);
      parcela.textContent = cartao > 0 ? `12x de ${(cartao / 12).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : '';
      if (!x.nova && pix > 0 && pix !== x.origPix) {
        const pct = Math.round(((pix - x.origPix) / x.origPix) * 100);
        variacao.textContent = `${pct > 0 ? '+' : ''}${pct}%`;
        variacao.className = `var ${R.mudancaGrande(x.origPix, pix) ? 'grande' : pct < 0 ? 'desce' : 'sobe'}`;
      } else { variacao.textContent = ''; variacao.className = ''; }
    };
    const input = (k) => el('span', { class: 'moeda' }, el('input', { inputmode: 'decimal', value: x[k], class: !x.nova && R.lerPreco(x[k]) !== x[k === 'pix' ? 'origPix' : 'origCartao'] ? 'mudou' : '', oninput: (e) => { x[k] = e.target.value; e.target.classList.toggle('mudou', x.nova || R.lerPreco(x[k]) !== x[k === 'pix' ? 'origPix' : 'origCartao']); att(); } }));
    att();
    return el('div', { class: 'linha-preco' },
      el('b', {}, R.nomeGb(x.gb)),
      el('label', { class: 'campo' }, el('span', {}, 'Pix', variacao), input('pix'), el('small', {}, 'à vista')),
      el('label', { class: 'campo' }, el('span', {}, 'Cartão (total)'), input('cartao'), parcela),
      el('button', { class: 'icone-btn', 'aria-label': `Remover ${R.nomeGb(x.gb)}`, title: 'Remover', onclick: () => { r.precos = r.precos.filter((y) => y !== x); if (!x.nova) r.removidos.add(x.gb); redesenhar(); } }, icone('i-lixo')));
  }
  const areaAdd = el('div', { class: 'ferramentas' });
  function adicionar() {
    const livres = ARMAZENAMENTOS.filter((g) => !r.precos.some((x) => x.gb === g));
    if (!livres.length) { areaAdd.replaceChildren(); return; }
    const escolha = el('select', { 'aria-label': 'Armazenamento', style: { width: 'auto' } }, livres.map((g) => el('option', { value: g }, R.nomeGb(g))));
    areaAdd.replaceChildren(escolha, el('button', { class: 'btn', onclick: () => {
      const g = Number(escolha.value);
      r.removidos.delete(g);
      r.precos.push({ gb: g, pix: '', cartao: '', origPix: NaN, origCartao: NaN, nova: true });
      r.precos.sort((a, b) => a.gb - b.gb);
      redesenhar();
    } }, icone('i-mais'), 'Adicionar armazenamento'));
  }
  linhas.replaceChildren(...r.precos.map(linha));
  adicionar();
  return [el('p', { class: 'mudo' }, 'Pix à vista e total no cartão. O site muda quando você salva.'), linhas, areaAdd];
}

function abaEstoque(p) {
  const r = gaveta.rascunho;
  const seminovo = p.condicao === 'seminovo';
  const itens = p.cores.map((c) => {
    const u = r.unidades[c.id] ?? (r.unidades[c.id] = { nome: c.nome, hex: c.hex, bateria: c.bateria == null ? '' : String(c.bateria) });
    const bola = el('i', { class: 'amostra', style: { '--c': u.hex } });
    return el('article', { class: `unidade${c.vendido ? ' fora' : ''}` },
      el('div', { class: 'unidade-topo' }, bola, el('b', {}, c.nome), alternarEstoque(c, `${p.nome} ${c.nome}`)),
      el('div', { class: `unidade-campos${seminovo ? ' bateria' : ''}` },
        el('label', { class: 'campo' }, el('span', {}, 'Nome da cor'), el('input', { value: u.nome, maxlength: 40, oninput: (e) => { u.nome = e.target.value; } })),
        el('label', { class: 'campo' }, el('span', {}, 'Cor'), el('input', { type: 'color', value: u.hex, oninput: (e) => { u.hex = e.target.value; bola.style.setProperty('--c', u.hex); } })),
        seminovo && el('label', { class: 'campo' }, el('span', {}, 'Bateria %'), el('input', { type: 'number', min: 1, max: 100, inputmode: 'numeric', value: u.bateria, oninput: (e) => { u.bateria = e.target.value; } }))),
      galeria(p, c),
      el('div', { class: 'ferramentas', style: { 'justify-content': 'flex-end' } }, el('button', { class: 'btn mini leve perigo', onclick: async () => {
        if (!(await confirmar(`Apagar ${c.nome}?`, 'Some do site e do painel. Dá para desfazer em seguida ou pelo histórico.', 'Apagar', true))) return;
        comDesfazer(() => banco.from('cores').delete().eq('id', c.id), `${c.nome} apagada.`);
      } }, icone('i-lixo'), 'Apagar cor')));
  });
  return [
    el('div', { class: 'ferramentas', style: { 'justify-content': 'space-between' } },
      el('p', { class: 'mudo' }, seminovo ? 'Cada seminovo é uma unidade com cor, bateria e fotos.' : 'Cada cor vira uma bolinha no site.'),
      el('button', { class: 'btn', onclick: () => {
        const ordem = Math.max(-1, ...p.cores.map((c) => c.ordem)) + 1;
        comDesfazer(() => banco.from('cores').insert({ produto_id: p.id, nome: seminovo ? 'Nova unidade' : 'Nova cor', ordem, bateria: seminovo ? 100 : null }), seminovo ? 'Unidade criada. Coloque nome, bateria e fotos.' : 'Cor criada. Coloque nome e fotos.');
      } }, icone('i-mais'), seminovo ? 'Adicionar unidade' : 'Adicionar cor')),
    itens.length ? itens : el('div', { class: 'estado' }, el('b', {}, 'Nenhuma cor cadastrada'), 'Sem cor em estoque o modelo não aparece no site.')];
}

function abaDetalhes(p) {
  const d = gaveta.rascunho.detalhes;
  const campo = (rotulo, k, attrs = {}) => el('label', { class: 'campo' }, el('span', {}, rotulo), el('input', { value: d[k], ...attrs, oninput: (e) => { d[k] = e.target.value; } }));
  return [
    el('div', { class: 'folha', style: { padding: 'var(--space-sm) var(--space-md)', display: 'grid', gap: 'var(--space-sm)' } },
      chave('Aparece no site', 'Desligado, o modelo some do site e do chat.', p.visivel, (v) => comDesfazer(() => banco.from('produtos').update({ visivel: v }).eq('id', p.id), v ? `${p.nome} voltou para o site.` : `${p.nome} saiu do site.`)),
      p.condicao === 'lacrado' && chave('Selo de lançamento', 'Mostra "Novo" no card do site.', p.lancamento, (v) => comDesfazer(() => banco.from('produtos').update({ lancamento: v }).eq('id', p.id), v ? 'Selo de lançamento ligado.' : 'Selo de lançamento desligado.'))),
    el('div', { class: 'grade-3' }, campo('Nome', 'nome', { maxlength: 60 }), campo('Linha', 'linha', { maxlength: 10 }),
      el('label', { class: 'campo' }, el('span', {}, 'Tamanho'), el('select', { onchange: (e) => { d.tamanho = e.target.value; } }, [['c', 'Compacto'], ['n', 'Normal'], ['g', 'Grande']].map(([v, t]) => el('option', { value: v, selected: d.tamanho === v }, t))))),
    el('label', { class: 'campo' }, el('span', {}, 'Descrição no card do site'), el('textarea', { maxlength: 160, rows: 2, oninput: (e) => { d.descricao = e.target.value; } }, d.descricao)),
    el('label', { class: 'campo' }, el('span', {}, 'Ficha técnica'), el('textarea', { rows: 10, oninput: (e) => { d.ficha = e.target.value; } }, d.ficha), el('small', {}, 'Uma linha por item, como "Tela: 6,3 polegadas".'))];
}

async function salvarProduto() {
  const p = produto(gaveta?.id);
  if (!p) return;
  const r = gaveta.rascunho;
  const lidas = r.precos.map((x) => ({ ...x, novoPix: R.lerPreco(x.pix), novoCartao: R.lerPreco(x.cartao) }));
  const invalida = lidas.find((x) => !(x.novoPix > 0) || !(x.novoCartao > 0));
  if (invalida) { aviso(`Preencha Pix e cartão do ${R.nomeGb(invalida.gb)}.`, { tipo: 'erro' }); gaveta.aba = 'precos'; desenharGaveta(); return; }
  const grandes = lidas.filter((x) => !x.nova && (R.mudancaGrande(x.origPix, x.novoPix) || R.mudancaGrande(x.origCartao, x.novoCartao)));
  if (grandes.length && !(await confirmar('Mudança grande de preço', `Confira antes de publicar: ${grandes.map((x) => `${R.nomeGb(x.gb)} de ${R.brl(x.origPix)} para ${R.brl(x.novoPix)}`).join('; ')}.`, 'Publicar mesmo assim'))) return;
  if (r.removidos.size && !(await confirmar('Remover armazenamento?', `${[...r.removidos].map(R.nomeGb).join(' e ')} sai do site.`, 'Remover', true))) return;
  const d = r.detalhes;
  if (!d.nome.trim() || !d.linha.trim()) { aviso('Nome e linha são obrigatórios.', { tipo: 'erro' }); return; }
  if (![d.nome, d.linha, d.descricao, d.ficha].every(R.textoLimpo)) { aviso('Os textos não podem ter os sinais < ou >.', { tipo: 'erro' }); return; }
  for (const c of p.cores) {
    const u = r.unidades[c.id];
    if (!u.nome.trim() || !R.textoLimpo(u.nome)) { aviso('Toda cor precisa de um nome, sem < ou >.', { tipo: 'erro' }); return; }
    if (p.condicao === 'seminovo' && !(Number(u.bateria) >= 1 && Number(u.bateria) <= 100)) { aviso(`A bateria de ${u.nome} vai de 1 a 100%.`, { tipo: 'erro' }); return; }
  }
  const ops = [];
  for (const x of lidas) {
    const valores = { pix: x.novoPix, cartao: x.novoCartao };
    if (x.nova) ops.push(() => banco.from('precos').insert({ produto_id: p.id, armazenamento_gb: x.gb, ...valores }));
    else if (x.novoPix !== x.origPix || x.novoCartao !== x.origCartao) ops.push(() => banco.from('precos').update(valores).match({ produto_id: p.id, armazenamento_gb: x.gb }));
  }
  for (const g of r.removidos) ops.push(() => banco.from('precos').delete().match({ produto_id: p.id, armazenamento_gb: g }));
  for (const c of p.cores) {
    const u = r.unidades[c.id];
    const valores = { nome: u.nome.trim(), hex: u.hex };
    if (p.condicao === 'seminovo') valores.bateria = Number(u.bateria);
    if (valores.nome !== c.nome || valores.hex.toLowerCase() !== c.hex.toLowerCase() || (p.condicao === 'seminovo' && valores.bateria !== c.bateria)) ops.push(() => banco.from('cores').update(valores).eq('id', c.id));
  }
  const detalhes = { nome: d.nome.trim(), linha: d.linha.trim(), tamanho: d.tamanho, descricao: d.descricao.trim(), ficha: R.fichaDoTexto(d.ficha) };
  if (detalhes.nome !== p.nome || detalhes.linha !== p.linha || detalhes.tamanho !== p.tamanho || detalhes.descricao !== p.descricao || JSON.stringify(detalhes.ficha) !== JSON.stringify(p.ficha)) {
    ops.push(() => banco.from('produtos').update(detalhes).eq('id', p.id));
  }
  const botao = $('gaveta').querySelector('.gaveta-pe .btn.tinta');
  botao?.classList.add('carregando');
  const ok = await comDesfazer(async () => { for (const op of ops) { const res = await op(); if (res.error) return res; } return true; }, `${p.nome} salvo. O site já mostra a versão nova.`);
  botao?.classList.remove('carregando');
  if (ok) { gaveta.rascunho = null; await carregar(); if (gaveta) desenharGaveta(); }
}

/* ---------- fotos ---------- */

function galeria(p, c) {
  const entrada = el('input', { type: 'file', accept: 'image/*', multiple: true });
  const adicionar = el('label', { class: 'add-foto', title: 'Enviar fotos' }, entrada, icone('i-camera'), el('span', {}, 'Enviar'));
  entrada.addEventListener('change', async () => {
    const arquivos = [...entrada.files];
    entrada.value = '';
    if (!arquivos.length) return;
    adicionar.classList.add('enviando');
    adicionar.querySelector('span').textContent = 'Enviando';
    await enviarFotos(p, c, arquivos);
    adicionar.classList.remove('enviando');
    adicionar.querySelector('span').textContent = 'Enviar';
  });
  return el('div', { class: 'fotos' },
    c.fotos.map((f, i) => el('div', { class: 'foto' },
      el('img', { src: fotoParaTela(f), alt: `${c.nome}, foto ${i + 1}`, loading: 'lazy', decoding: 'async', width: 76, height: 76 }),
      el('div', { class: 'foto-acoes' },
        i === 0 ? el('span', { class: 'capa' }, 'Capa') : el('button', { onclick: () => comDesfazer(() => banco.from('cores').update({ fotos: [f, ...c.fotos.filter((x) => x !== f)] }).eq('id', c.id), 'Capa trocada.') }, 'Tornar capa'),
        el('button', { class: 'tirar', 'aria-label': `Remover foto ${i + 1}`, onclick: () => tirarFoto(c, f) }, 'Remover')))),
    adicionar);
}

async function tirarFoto(c, f) {
  if (!(await confirmar('Remover esta foto?', 'Ela sai do site na hora.', 'Remover', true))) return;
  const ok = await rodar(() => banco.from('cores').update({ fotos: c.fotos.filter((x) => x !== f) }).eq('id', c.id));
  if (!ok) return;
  aviso('Foto removida.');
  carregar();
  const caminho = R.caminhoNoBucket(f, URL_BANCO);
  if (caminho) await banco.storage.from('fotos').remove([caminho, R.miniaturaDe(caminho)]);
}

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
  throw new Error('a foto ficou grande demais mesmo comprimida');
}

async function enviarFotos(p, c, arquivos) {
  const novas = await subirFotos(p.id, arquivos);
  if (novas.length) await comDesfazer(() => banco.from('cores').update({ fotos: [...c.fotos, ...novas] }).eq('id', c.id), novas.length > 1 ? `${novas.length} fotos enviadas.` : 'Foto enviada. Já aparece no site.');
}

async function subirFotos(produtoId, arquivos) {
  const novas = [];
  for (const arquivo of arquivos) {
    let imagem;
    try { imagem = await createImageBitmap(arquivo, { imageOrientation: 'from-image' }); }
    catch { aviso(`Não consegui abrir "${arquivo.name}". Use JPG, PNG ou WebP.`, { tipo: 'erro' }); continue; }
    try {
      const grande = await redimensionar(imagem, LADO_MAXIMO_DA_FOTO, [0.92, 0.88, 0.82]);
      const mini = await redimensionar(imagem, LADO_DA_MINIATURA, [0.85]);
      const ext = grande.type === 'image/webp' ? 'webp' : 'jpg';
      const caminho = `${produtoId}/${crypto.randomUUID()}.${ext}`;
      const opcoes = { contentType: grande.type, cacheControl: '31536000', upsert: false };
      const envio = await banco.storage.from('fotos').upload(caminho, grande, opcoes);
      if (envio.error) throw /policy|limit/i.test(envio.error.message) ? new Error('a pasta de fotos está cheia, fale com o suporte') : envio.error;
      const envioMini = await banco.storage.from('fotos').upload(R.miniaturaDe(caminho), mini, { ...opcoes, contentType: mini.type });
      if (envioMini.error) throw envioMini.error;
      novas.push(banco.storage.from('fotos').getPublicUrl(caminho).data.publicUrl);
    } catch (erro) {
      aviso(mensagemDeErro(erro), { tipo: 'erro' });
    } finally {
      imagem.close?.();
    }
  }
  return novas;
}

/* ---------- novo produto ---------- */

function abrirNovoProduto() {
  gaveta = { tipo: 'novo' };
  const erro = el('p', { class: 'erro', role: 'alert' });
  const arquivos = [];
  const previas = el('div', { class: 'fotos' });
  const amostra = el('i', { class: 'amostra grande', style: { '--c': '#1d1d1f' } });
  const entradaFoto = el('input', { type: 'file', accept: 'image/*', multiple: true, onchange: (e) => { arquivos.push(...e.target.files); e.target.value = ''; desenharPrevias(); } });
  function desenharPrevias() {
    previas.replaceChildren(
      ...arquivos.map((f, i) => {
        const url = URL.createObjectURL(f);
        return el('div', { class: 'foto' }, el('img', { src: url, alt: '', onload: () => URL.revokeObjectURL(url) }),
          el('div', { class: 'foto-acoes' }, i === 0 ? el('span', { class: 'capa' }, 'Capa') : el('button', { type: 'button', onclick: () => { arquivos.unshift(...arquivos.splice(i, 1)); desenharPrevias(); } }, 'Tornar capa'),
            el('button', { type: 'button', class: 'tirar', onclick: () => { arquivos.splice(i, 1); desenharPrevias(); } }, 'Remover')));
      }),
      el('label', { class: 'add-foto' }, entradaFoto, icone('i-camera'), el('span', {}, 'Enviar')));
  }
  desenharPrevias();
  const bateria = el('label', { class: 'campo', hidden: true }, el('span', {}, 'Bateria (%)'), el('input', { name: 'bateria', inputmode: 'numeric', placeholder: '92', maxlength: 3 }));
  const secao = (titulo, ...filhos) => el('fieldset', { class: 'secao' }, el('legend', {}, titulo), ...filhos);
  const form = el('form', { class: 'gaveta-corpo', novalidate: true },
    secao('Modelo',
      el('label', { class: 'campo' }, el('span', {}, 'Nome'), el('input', { name: 'nome', placeholder: 'iPhone 17 Pro Max', maxlength: 60, required: true })),
      el('div', { class: 'grade-2' },
        el('label', { class: 'campo' }, el('span', {}, 'Linha'), el('input', { name: 'linha', placeholder: '17', maxlength: 10 })),
        el('label', { class: 'campo' }, el('span', {}, 'Condição'), el('select', { name: 'condicao', onchange: (e) => { bateria.hidden = e.target.value !== 'seminovo'; } }, el('option', { value: 'lacrado' }, 'Lacrado'), el('option', { value: 'seminovo' }, 'Seminovo')))),
      el('label', { class: 'campo' }, el('span', {}, 'Descrição curta'), el('input', { name: 'descricao', maxlength: 120, placeholder: 'Uma frase sobre o modelo' }))),
    secao('Preço',
      el('div', { class: 'grade-3' },
        el('label', { class: 'campo' }, el('span', {}, 'Armazenamento'), el('select', { name: 'gb' }, [64, 128, 256, 512, 1024, 2048].map((g) => el('option', { value: g, selected: g === 256 }, R.nomeGb(g))))),
        el('label', { class: 'campo' }, el('span', {}, 'Pix'), el('span', { class: 'moeda' }, el('input', { name: 'pix', inputmode: 'decimal', placeholder: '7.999' }))),
        el('label', { class: 'campo' }, el('span', {}, 'Cartão (total)'), el('span', { class: 'moeda' }, el('input', { name: 'cartao', inputmode: 'decimal', placeholder: '8.799' })))),
      el('small', { class: 'mudo' }, 'Outros armazenamentos você adiciona depois, na aba Preços.')),
    secao('Cor e fotos',
      el('div', { class: 'grade-cor' },
        el('label', { class: 'campo' }, el('span', {}, 'Nome da cor'), el('input', { name: 'cor', placeholder: 'Titânio natural', maxlength: 40 })),
        el('label', { class: 'campo seletor-cor' }, el('span', {}, 'Cor'), el('span', { class: 'seletor-cor-caixa' }, amostra, el('input', { type: 'color', name: 'hex', value: '#1d1d1f', oninput: (e) => amostra.style.setProperty('--c', e.target.value) }))),
        bateria),
      previas,
      el('small', { class: 'mudo' }, 'A primeira foto é a capa. Mais cores você adiciona depois, na aba Cores.')),
    erro,
    el('div', { class: 'ferramentas', style: { 'justify-content': 'flex-end' } }, el('button', { type: 'button', class: 'btn leve', onclick: () => $('gaveta').close() }, 'Cancelar'), el('button', { class: 'btn tinta' }, 'Cadastrar')));
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    erro.textContent = '';
    const f = new FormData(form);
    const nome = String(f.get('nome')).trim();
    const linha = String(f.get('linha')).trim() || (nome.match(/\d+/)?.[0] ?? '');
    const descricao = String(f.get('descricao')).trim();
    const condicao = String(f.get('condicao'));
    const gb = Number(f.get('gb'));
    const pix = R.lerPreco(String(f.get('pix')));
    const cartaoTxt = String(f.get('cartao')).trim();
    const cartao = cartaoTxt ? R.lerPreco(cartaoTxt) : null;
    const cor = String(f.get('cor')).trim();
    const hex = String(f.get('hex'));
    const bat = Number(f.get('bateria'));
    if (!nome || !linha) { erro.textContent = 'Preencha o nome e a linha, por exemplo 17.'; return; }
    if (![nome, linha, descricao, cor].every(R.textoLimpo)) { erro.textContent = 'Os textos não podem ter os sinais < ou >.'; return; }
    if (String(f.get('pix')).trim() && !(pix > 0)) { erro.textContent = 'O preço no Pix não está certo.'; return; }
    if (pix > 0 && cartao !== null && !(cartao >= pix)) { erro.textContent = 'O cartão precisa ser igual ou maior que o Pix.'; return; }
    if (condicao === 'seminovo' && cor && f.get('bateria') && !(bat >= 1 && bat <= 100)) { erro.textContent = 'A bateria vai de 1 a 100.'; return; }
    if (arquivos.length && !cor) { erro.textContent = 'Dê um nome para a cor das fotos.'; return; }
    const botao = form.querySelector('.btn.tinta');
    botao.classList.add('carregando');
    const id = R.idDoModelo(nome, estado.produtos.map((p) => p.id));
    const ordem = Math.max(-1, ...estado.produtos.map((p) => p.ordem)) + 1;
    try {
      const fotos = arquivos.length ? await subirFotos(id, arquivos) : [];
      const falta = [!(pix > 0) && 'preço', !cor && 'cor'].filter(Boolean);
      const ok = await comDesfazer(async () => {
        let r = await banco.from('produtos').insert({ id, nome, linha, descricao, condicao, ordem, notas_quiz: { cam: 3, bat: 3, leve: 3, perf: 3 } });
        if (r.error) return r;
        if (pix > 0) { r = await banco.from('precos').insert({ produto_id: id, armazenamento_gb: gb, pix, cartao: cartao ?? Math.round(pix * 1.105) }); if (r.error) return r; }
        if (cor) r = await banco.from('cores').insert({ produto_id: id, nome: cor, hex, fotos, ordem: 0, bateria: condicao === 'seminovo' ? (bat || 100) : null });
        return r;
      }, falta.length ? `${nome} cadastrado. Falta ${falta.join(' e ')} para aparecer no site.` : `${nome} cadastrado e já no site.`);
      if (ok) { await carregar(); abrirProduto(id, falta.includes('preço') ? 'precos' : 'estoque'); }
    } finally { botao.classList.remove('carregando'); }
  });
  abrirGaveta([el('header', { class: 'gaveta-topo' }, el('div', {}, el('h2', { id: 'gavetaTitulo' }, 'Cadastrar produto')), el('button', { class: 'icone-btn', 'aria-label': 'Fechar', onclick: () => $('gaveta').close() }, icone('i-fechar'))), form]);
}

/* ---------- nova promoção ---------- */

function abrirNovaPromocao() {
  gaveta = { tipo: 'promo' };
  const comPreco = estado.produtos.filter((p) => p.precos.length);
  const st = { produto: comPreco.find(noSite)?.id ?? '', gb: null, pix: '', cartao: '', titulo: 'Promoção relâmpago', texto: '', textoEditado: false, cor: R.CORES_DE_DESTAQUE[0][0], duracao: '3', agora: true, inicio: '', fimData: '' };
  const erro = el('p', { class: 'erro', role: 'alert' });
  const previa = el('div', { class: 'folha' });
  const gbSelect = el('select', { onchange: (e) => { st.gb = Number(e.target.value); st.pix = ''; pixInput.value = ''; atualizar(); } });
  const pixInput = el('input', { inputmode: 'decimal', placeholder: '8.999', oninput: (e) => { st.pix = e.target.value; atualizar(); } });
  const cartaoInput = el('input', { inputmode: 'decimal', oninput: (e) => { st.cartao = e.target.value; atualizar(); } });
  const ajudaPix = el('small', {});
  const textoInput = el('input', { maxlength: 200, oninput: (e) => { st.texto = e.target.value; st.textoEditado = true; atualizar(); } });
  const camposPreco = el('div', { class: 'grade-2' },
    el('label', { class: 'campo' }, el('span', {}, 'Preço no Pix'), el('span', { class: 'moeda' }, pixInput), ajudaPix),
    el('label', { class: 'campo' }, el('span', {}, 'Cartão (total)'), el('span', { class: 'moeda' }, cartaoInput), el('small', {}, 'Vazio, cai na mesma proporção do Pix.')));
  const campoGb = el('label', { class: 'campo' }, el('span', {}, 'Armazenamento'), gbSelect);
  const inicioCampo = el('label', { class: 'campo', hidden: true }, el('span', {}, 'Começa em'), el('input', { type: 'datetime-local', oninput: (e) => { st.inicio = e.target.value; } }));
  const original = () => produto(st.produto)?.precos.find((x) => x.armazenamento_gb === st.gb);

  const fimCampo = el('label', { class: 'campo', hidden: true, style: { 'max-width': '260px', 'margin-top': 'var(--space-xs)' } }, el('span', {}, 'Termina em'),
    el('input', { type: 'datetime-local', oninput: (e) => { st.fimData = e.target.value; atualizar(); } }));
  function atualizar() {
    const p = produto(st.produto);
    camposPreco.hidden = !p; campoGb.hidden = !p;
    if (p && !p.precos.some((x) => x.armazenamento_gb === st.gb)) {
      st.gb = p.precos[0]?.armazenamento_gb;
      gbSelect.replaceChildren(...p.precos.map((x) => el('option', { value: x.armazenamento_gb, selected: x.armazenamento_gb === st.gb }, R.nomeGb(x.armazenamento_gb))));
    }
    const o = original();
    const pix = R.lerPreco(st.pix);
    ajudaPix.textContent = o ? `Hoje ${R.brl(o.pix)}${pix > 0 && pix < o.pix ? `, ${R.desconto(o.pix, pix)}% a menos` : ''}` : '';
    cartaoInput.placeholder = o && pix > 0 ? String(R.cartaoProporcional(pix, Number(o.pix), Number(o.cartao))) : '';
    if (!st.textoEditado) { st.texto = p && pix > 0 ? R.textoDaOferta(p.nome, st.gb, pix) : ''; textoInput.value = st.texto; }
    const fim = R.fimDaPromocao(Date.now(), st.duracao, st.fimData);
    fimCampo.hidden = st.duracao !== 'ate';
    previa.replaceChildren(faixaPrevia({ titulo: st.titulo, texto: st.texto, fim: new Date(Number.isFinite(fim) ? fim : Date.now() + 86400000).toISOString(), cor_destaque: st.cor, produto_id: st.produto }),
      el('p', { class: 'mudo', style: { padding: 'var(--space-xs) var(--space-md)', 'font-size': 'var(--text-xs)' } }, 'Assim a faixa aparece no topo do site.'));
  }

  const form = el('form', { class: 'gaveta-corpo', novalidate: true },
    previa,
    el('div', { class: 'grade-2' },
      el('label', { class: 'campo' }, el('span', {}, 'Modelo'), el('select', { onchange: (e) => { st.produto = e.target.value; st.gb = null; st.pix = ''; pixInput.value = ''; atualizar(); } },
        el('option', { value: '' }, 'Nenhum, só o aviso no topo'), comPreco.map((p) => el('option', { value: p.id, selected: p.id === st.produto }, p.nome)))),
      campoGb),
    camposPreco,
    el('div', { class: 'grade-2 empilha' },
      el('label', { class: 'campo' }, el('span', {}, 'Título'), el('input', { maxlength: 80, value: st.titulo, oninput: (e) => { st.titulo = e.target.value; atualizar(); } })),
      el('label', { class: 'campo' }, el('span', {}, 'Texto da faixa'), textoInput)),
    el('fieldset', { class: 'grupo' }, el('legend', {}, 'Cor da faixa'),
      el('div', { class: 'cores-promo' }, R.CORES_DE_DESTAQUE.map(([hex, nome]) => el('label', { title: nome },
        el('input', { type: 'radio', name: 'cor', value: hex, checked: hex === st.cor, 'aria-label': nome, onchange: () => { st.cor = hex; atualizar(); } }), el('span', { style: { '--c': hex } }))))),
    el('fieldset', { class: 'grupo' }, el('legend', {}, 'Duração'),
      el('div', { class: 'fichas' }, R.DURACOES.map(([v, nome]) => el('label', {}, el('input', { type: 'radio', name: 'duracao', value: v, checked: v === st.duracao, onchange: () => { st.duracao = v; atualizar(); } }), el('span', {}, nome)))), fimCampo),
    chave('Começar agora', 'Desligado, escolha data e hora.', true, async (v) => { st.agora = v; inicioCampo.hidden = v; return true; }),
    inicioCampo, erro,
    el('div', { class: 'ferramentas', style: { 'justify-content': 'flex-end' } }, el('button', { type: 'button', class: 'btn leve', onclick: () => $('gaveta').close() }, 'Cancelar'), el('button', { class: 'btn tinta' }, icone('i-raio'), 'Publicar')));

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
    if (![titulo, texto].every(R.textoLimpo)) { erro.textContent = 'Os textos não podem ter os sinais < ou >.'; return; }
    if (p && !(pix > 0)) { erro.textContent = 'Digite o preço da promoção no Pix.'; pixInput.focus(); return; }
    if (p && pix >= Number(o.pix)) { erro.textContent = `O preço da promoção precisa ser menor que o de hoje, ${R.brl(o.pix)}.`; pixInput.focus(); return; }
    if (p && cartao !== null && !(cartao > 0 && cartao < Number(o.cartao))) { erro.textContent = `O cartão precisa ser menor que o de hoje, ${R.brl(o.cartao)}.`; return; }
    const inicio = st.agora ? Date.now() : new Date(st.inicio).getTime();
    if (!Number.isFinite(inicio)) { erro.textContent = 'Escolha quando a promoção começa.'; return; }
    const fim = R.fimDaPromocao(inicio, st.duracao, st.fimData);
    if (!Number.isFinite(fim)) { erro.textContent = 'Escolha até quando a promoção vai.'; return; }
    if (fim <= inicio) { erro.textContent = 'O fim precisa ser depois do começo.'; return; }
    if (fim <= Date.now()) { erro.textContent = 'Esse horário já passou.'; return; }
    const resumo = p ? `${p.nome} ${R.nomeGb(o.armazenamento_gb)} de ${R.brl(o.pix)} por ${R.brl(pix)} no Pix.` : `Aviso no topo: "${titulo}".`;
    const ate = new Date(fim).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    if (!(await confirmar(p && R.mudancaGrande(Number(o.pix), pix) ? 'Desconto grande, confira' : 'Publicar a promoção?', `${resumo} ${st.agora ? 'Aparece agora no site' : `Começa ${new Date(inicio).toLocaleString('pt-BR')}`} e termina ${ate}.`, 'Publicar'))) return;
    const anteriores = p ? estado.promocoes.filter((x) => x.produto_id === p.id && R.estadoDaPromocao(x) !== 'encerrada') : [];
    const ok = await comDesfazer(async () => {
      for (const x of anteriores) { const r = await banco.from('promocoes').update({ ativa: false }).eq('id', x.id); if (r.error) return r; }
      return banco.from('promocoes').insert({ titulo, texto, cor_destaque: st.cor, produto_id: p?.id ?? null, armazenamento_gb: p ? o.armazenamento_gb : null,
        preco_pix: p ? pix : null, preco_cartao: p ? cartao : null, inicio: new Date(inicio).toISOString(), fim: new Date(fim).toISOString(), ativa: true });
    }, st.agora ? 'Promoção no ar. Já aparece no site.' : 'Promoção agendada.');
    if (ok) $('gaveta').close();
  });
  atualizar();
  abrirGaveta([el('header', { class: 'gaveta-topo' }, el('div', {}, el('h2', { id: 'gavetaTitulo' }, 'Nova promoção')), el('button', { class: 'icone-btn', 'aria-label': 'Fechar', onclick: () => $('gaveta').close() }, icone('i-fechar'))), form]);
}

/* ================= busca rápida (Ctrl K) ================= */

const paleta = $('paleta');
let paletaItens = [];
let paletaIndice = 0;
function abrirPaleta() {
  $('paletaBusca').value = '';
  desenharPaleta();
  paleta.showModal();
  $('paletaBusca').focus();
}
function desenharPaleta() {
  const termo = $('paletaBusca').value.trim().toLowerCase();
  const paginas = Object.entries(TITULOS).map(([k, t]) => ({ rotulo: t, tipo: 'Página', fn: () => { location.hash = `#/${k}`; } }));
  const acoes = [
    { rotulo: 'Nova promoção', tipo: 'Ação', fn: abrirNovaPromocao },
    { rotulo: 'Cadastrar produto', tipo: 'Ação', fn: abrirNovoProduto },
    { rotulo: 'Falar com o assistente', tipo: 'Ação', fn: () => document.querySelector('.assistente-btn')?.click() },
  ];
  const produtos = estado.produtos.map((p) => ({ rotulo: p.nome, tipo: p.condicao === 'lacrado' ? 'Lacrado' : 'Seminovo', fn: () => abrirProduto(p.id) }));
  paletaItens = [...produtos, ...acoes, ...paginas].filter((i) => !termo || i.rotulo.toLowerCase().includes(termo)).slice(0, 12);
  paletaIndice = 0;
  $('paletaLista').replaceChildren(...(paletaItens.length ? paletaItens.map((i, n) => el('li', {}, el('button', { role: 'option', 'aria-selected': String(n === 0), onclick: () => escolherPaleta(n) }, i.rotulo, el('small', {}, i.tipo))))
    : [el('li', { class: 'mudo', style: { padding: 'var(--space-sm)' } }, 'Nada encontrado.')]));
}
function escolherPaleta(n) { const item = paletaItens[n]; paleta.close(); item?.fn(); }
$('paletaBusca').addEventListener('input', desenharPaleta);
$('paletaBusca').addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    paletaIndice = (paletaIndice + (e.key === 'ArrowDown' ? 1 : -1) + paletaItens.length) % Math.max(1, paletaItens.length);
    $('paletaLista').querySelectorAll('button').forEach((b, n) => b.setAttribute('aria-selected', String(n === paletaIndice)));
  }
  if (e.key === 'Enter') { e.preventDefault(); escolherPaleta(paletaIndice); }
});
paleta.addEventListener('click', (e) => { if (e.target === paleta) paleta.close(); });
document.addEventListener('click', (e) => { if (e.target.closest('[data-abrir-paleta]')) { $('menuLista').hidden = true; abrirPaleta(); } });

document.addEventListener('keydown', (e) => {
  if ($('telaPainel').hidden) return;
  const digitando = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName);
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); abrirPaleta(); return; }
  if (digitando || document.querySelector('dialog[open]')) return;
  if (e.key === '/') { e.preventDefault(); const i = conteudo.querySelector('.procurar input'); i ? i.focus() : abrirPaleta(); }
  if (e.key.toLowerCase() === 'j') { e.preventDefault(); document.querySelector('.assistente-btn')?.click(); }
});

/* ================= menu, relógios, sessão ================= */

$('menuBotao').addEventListener('click', () => {
  const abrir = $('menuLista').hidden;
  $('menuLista').hidden = !abrir;
  $('menuBotao').setAttribute('aria-expanded', String(abrir));
});
document.addEventListener('click', (e) => { if (!e.target.closest('.menu')) { $('menuLista').hidden = true; $('menuBotao').setAttribute('aria-expanded', 'false'); } });
document.querySelectorAll('[data-sair]').forEach((b) => b.addEventListener('click', async () => {
  $('menuLista').hidden = true;
  if (await confirmar('Sair do painel?', 'Para entrar de novo, use o e-mail e a senha.', 'Sair')) sair();
}));

setInterval(() => {
  if (document.hidden) return;
  document.querySelectorAll('[data-fim]').forEach((x) => {
    const falta = Number(x.dataset.fim) - Date.now();
    const t = R.restante(falta);
    if (x.textContent !== t) x.textContent = t;
    if (falta <= 0 && !x.dataset.virou) { x.dataset.virou = '1'; carregar(); }
  });
}, 1000);

['pointerdown', 'keydown'].forEach((t) => addEventListener(t, registrarAtividade, { passive: true }));
setInterval(verificarInatividade, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) verificarInatividade(); });
banco.auth.onAuthStateChange((evento) => { if (evento === 'SIGNED_OUT' && !$('telaPainel').hidden) sair(); });
window.addEventListener('beforeunload', (e) => { if (estado.rascunhoPrecos.size || contarMudancasGaveta() > 0) e.preventDefault(); });

// Painel publicado de novo: recarrega sozinho quando não há nada sendo editado.
(function vigiarVersaoNova() {
  const arquivos = ['/', '/js/painel.js', '/js/voz.js', '/css/painel.css'];
  let marca = null;
  const conferir = async () => {
    if (document.hidden) return;
    try {
      const atual = (await Promise.all(arquivos.map((a) => fetch(a, { method: 'HEAD', cache: 'no-store' }).then((r) => r.headers.get('etag') || '')))).join('|');
      if (marca === null) { marca = atual; return; }
      if (atual !== marca && !document.querySelector('dialog[open]') && !estado.rascunhoPrecos.size && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) location.reload();
    } catch { /* sem rede: confere na próxima */ }
  };
  conferir();
  setInterval(conferir, 120_000);
  document.addEventListener('visibilitychange', conferir);
})();

(async () => {
  if (await verificarInatividade()) return;
  const { data } = await banco.auth.getSession();
  if (data.session) await abrirPainel();
  else mostrarEntrar();
})();

// Aplicativo (PWA): registra o service worker para instalar e abrir rápido.
if ('serviceWorker' in navigator) addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));

// Botão "Instalar como aplicativo": no Chrome/Edge abre o pedido de instalação;
// no iPhone (Safari) explica o caminho, que a Apple não deixa automatizar.
(function instalarComoApp() {
  const botao = $('instalarApp');
  const instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  const iphone = /iPhone|iPad|iPod/.test(navigator.userAgent);
  let pedido = null;
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); pedido = e; botao.hidden = false; });
  addEventListener('appinstalled', () => { botao.hidden = true; aviso('Painel instalado. Abra pelo ícone LCA.'); });
  if (iphone && !instalado) botao.hidden = false;
  botao.addEventListener('click', async () => {
    if (pedido) { pedido.prompt(); await pedido.userChoice; pedido = null; botao.hidden = true; return; }
    aviso('No iPhone: toque em Compartilhar e depois em "Adicionar à Tela de Início".');
  });
})();
