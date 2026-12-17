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

const banco = window.supabase.createClient(URL_BANCO, CHAVE_PUBLICA, {
  auth: { persistSession: true, autoRefreshToken: true },
});

const $ = (id) => document.getElementById(id);
let produtos = [];
let promocoes = [];
let espacoUsado = 0;
let editando = null; // id do modelo aberto no editor
let filtro = 'todos';
let canal = null;

/* ---------- utilidades de tela ---------- */

// Monta elementos sem innerHTML: texto do banco nunca vira HTML.
function el(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k in e && typeof v !== 'string') e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const f of filhos.flat()) if (f != null && f !== false) e.append(f);
  return e;
}

let tempoDoAviso;
function avisar(texto, tipo = '') {
  const a = $('aviso');
  a.textContent = texto;
  a.className = `aviso on ${tipo}`;
  clearTimeout(tempoDoAviso);
  tempoDoAviso = setTimeout(() => { a.className = 'aviso'; }, tipo === 'erro' ? 6000 : 3200);
}

function confirmar(titulo, texto, rotulo = 'Confirmar', perigo = false) {
  const d = $('dialogoConfirmar');
  $('confirmarTitulo').textContent = titulo;
  $('confirmarTexto').textContent = texto;
  $('confirmarSim').textContent = rotulo;
  $('confirmarSim').className = `botao ${perigo ? 'perigo' : 'principal'}`;
  d.returnValue = '';
  d.showModal();
  return new Promise((ok) => d.addEventListener('close', () => ok(d.returnValue === 'sim'), { once: true }));
}

function mensagemDeErro(erro) {
  const m = String(erro?.message ?? erro);
  if (/texto_limpo/.test(m)) return 'Não use os sinais < ou > nos textos.';
  if (/duplicate key|already exists/.test(m)) return 'Isso já existe.';
  if (/row-level security|permission/i.test(m)) return 'Sua conta não tem permissão para isso. Entre de novo.';
  if (/Failed to fetch|NetworkError/i.test(m)) return 'Sem conexão. Confira a internet e tente de novo.';
  return 'Não deu certo: ' + m;
}

async function tentar(acao, sucesso) {
  try {
    const r = await acao();
    if (r?.error) throw r.error;
    if (sucesso) avisar(sucesso);
    return r ?? true;
  } catch (erro) {
    console.error(erro);
    avisar(mensagemDeErro(erro), 'erro');
    return null;
  }
}

const fotoParaTela = (f, mini = true) =>
  R.fotoEnviada(f) ? (mini ? R.miniaturaDe(f) : f) : `${SITE}/img/${mini ? 't-' : ''}${f}.webp`;

/* ---------- sessão ---------- */

const marcarUso = () => localStorage.setItem(CHAVE_ULTIMO_USO, String(Date.now()));
const ultimoUso = () => Number(localStorage.getItem(CHAVE_ULTIMO_USO));

let ultimaMarca = 0;
function registrarAtividade() {
  if (Date.now() - ultimaMarca < 60_000) return;
  ultimaMarca = Date.now();
  marcarUso();
}

async function verificarInatividade() {
  const { data } = await banco.auth.getSession();
  if (data.session && R.sessaoExpirada(ultimoUso())) {
    await sair('Sua sessão terminou depois de 2 dias sem uso. Entre de novo.');
    return true;
  }
  return false;
}

async function sair(motivo) {
  $('telaPainel').hidden = true;
  $('botaoVoz').hidden = true;
  if ($('voz').open) $('voz').close();
  if (canal) { banco.removeChannel(canal); canal = null; }
  await banco.auth.signOut();
  localStorage.removeItem(CHAVE_ULTIMO_USO);
  if ($('editor').open) $('editor').close();
  mostrarEntrar(motivo);
}

let tokenDoCaptcha = null;
function mostrarEntrar(motivo = '') {
  $('telaEntrar').hidden = false;
  $('erroEntrar').textContent = motivo;
  if (TURNSTILE_SITE_KEY && !window.turnstile) {
    window.aoCarregarTurnstile = () => window.turnstile.render('#captcha', {
      sitekey: TURNSTILE_SITE_KEY, language: 'pt-br',
      callback: (t) => { tokenDoCaptcha = t; },
      'expired-callback': () => { tokenDoCaptcha = null; },
    });
    document.head.append(el('script', { src: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=aoCarregarTurnstile', async: true }));
  }
}

$('formEntrar').addEventListener('submit', async (e) => {
  e.preventDefault();
  const botao = $('botaoEntrar');
  const erro = $('erroEntrar');
  erro.textContent = '';
  if (TURNSTILE_SITE_KEY && !tokenDoCaptcha) { erro.textContent = 'Confirme que você não é um robô.'; return; }
  botao.disabled = true;
  botao.textContent = 'Entrando…';
  const { error } = await banco.auth.signInWithPassword({
    email: $('email').value.trim(),
    password: $('senha').value,
    options: tokenDoCaptcha ? { captchaToken: tokenDoCaptcha } : undefined,
  });
  botao.disabled = false;
  botao.textContent = 'Entrar';
  if (window.turnstile) { window.turnstile.reset('#captcha'); tokenDoCaptcha = null; }
  if (error) {
    erro.textContent = /invalid login/i.test(error.message) ? 'E-mail ou senha incorretos.'
      : error.status === 429 ? 'Muitas tentativas. Espere alguns minutos e tente de novo.'
      : /captcha/i.test(error.message) ? 'A verificação de robô falhou. Tente de novo.'
      : 'Não foi possível entrar agora. Tente de novo.';
    return;
  }
  $('senha').value = '';
  marcarUso();
  await abrirPainel();
});

async function abrirPainel() {
  const { data, error } = await banco.from('admins').select('usuario').maybeSingle();
  if (error || !data) { await sair('Esta conta não tem acesso ao painel.'); return; }
  $('telaEntrar').hidden = true;
  $('telaPainel').hidden = false;
  await carregar();
  escutarMudancas();
  if (!vozLigada) { vozLigada = true; ligarVoz({ banco, el, avisar, mensagemDeErro }); }
  $('botaoVoz').hidden = false;
}
let vozLigada = false;

/* ---------- dados ---------- */

async function carregar() {
  const [{ data, error }, espaco, promos] = await Promise.all([
    banco.from('produtos').select('*, precos(*), cores(*)').order('ordem'),
    banco.rpc('espaco_das_fotos'),
    banco.from('promocoes').select('*').order('inicio', { ascending: false }).limit(40),
  ]);
  if (error) { avisar(mensagemDeErro(error), 'erro'); return; }
  produtos = data.map((p) => ({
    ...p,
    precos: p.precos.sort((a, b) => a.armazenamento_gb - b.armazenamento_gb),
    cores: p.cores.sort((a, b) => a.ordem - b.ordem || a.id - b.id),
  }));
  espacoUsado = Number(espaco.data ?? 0);
  promocoes = promos.data ?? [];
  desenharLista();
  desenharPromocoes();
  if (editando && !$('editor').querySelector('[data-sujo]')) desenharEditor();
  if (!$('abaHistorico').hidden) carregarHistorico();
}

// Outro aparelho (ou o assistente de voz) mudou algo: a tela acompanha na hora.
function escutarMudancas() {
  if (canal) return;
  let espera;
  const recarregar = () => { clearTimeout(espera); espera = setTimeout(carregar, 300); };
  canal = banco.channel('painel');
  for (const table of ['produtos', 'precos', 'cores', 'promocoes']) {
    canal.on('postgres_changes', { event: '*', schema: 'public', table }, recarregar);
  }
  canal.subscribe((estado) => {
    const on = estado === 'SUBSCRIBED';
    $('aoVivo').classList.toggle('on', on);
    $('aoVivo').textContent = on ? 'ao vivo' : 'reconectando…';
  });
}

const produto = (id) => produtos.find((p) => p.id === id);
const nomeDoModelo = (id) => produto(id)?.nome ?? id;

/* ---------- lista ---------- */

function desenharLista() {
  const termo = $('busca').value.trim().toLowerCase();
  const visiveis = produtos.filter((p) => (filtro === 'todos' || p.condicao === filtro) && p.nome.toLowerCase().includes(termo));
  $('lista').replaceChildren(...visiveis.map((p) => {
    const disponiveis = p.cores.filter((c) => !c.vendido).length;
    const capa = p.cores.find((c) => c.fotos.length)?.fotos[0];
    const menor = p.precos[0];
    const unidades = p.condicao === 'seminovo'
      ? `${disponiveis} ${disponiveis === 1 ? 'unidade' : 'unidades'}`
      : `${disponiveis} ${disponiveis === 1 ? 'cor' : 'cores'}`;
    return el('li', {}, el('button', { class: 'item', onclick: () => abrirEditor(p.id) },
      capa ? el('img', { src: fotoParaTela(capa), alt: '', loading: 'lazy' }) : el('span'),
      el('span', {},
        el('b', {}, p.nome),
        el('small', {}, unidades),
        el('span', { class: 'selos' },
          el('span', { class: `selo ${p.condicao}` }, p.condicao === 'lacrado' ? 'Lacrado' : 'Seminovo'),
          p.lancamento && el('span', { class: 'selo' }, 'Lançamento'),
          !p.visivel && el('span', { class: 'selo oculto' }, 'Escondido'),
          (!menor || !disponiveis) && el('span', { class: 'selo oculto' }, 'Fora do site'))),
      el('span', { class: 'preco num' }, menor ? R.brl(menor.pix) : '—')));
  }));
  const mb = (n) => (n / 1024 / 1024).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
  $('espaco').textContent = `Fotos: ${mb(espacoUsado)} MB usados de ${mb(LIMITE_DA_PASTA)} MB`;
}

$('busca').addEventListener('input', desenharLista);
$('filtro').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  filtro = b.dataset.c;
  $('filtro').querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
  desenharLista();
});

/* ---------- editor ---------- */

function abrirEditor(id) {
  editando = id;
  desenharEditor();
  $('editor').showModal();
}

$('editor').addEventListener('close', () => { editando = null; });
document.querySelectorAll('[data-fechar]').forEach((b) => b.addEventListener('click', async () => {
  if ($('editor').querySelector('[data-sujo]') && !(await confirmar('Sair sem salvar?', 'Há mudanças que ainda não foram salvas.', 'Sair sem salvar', true))) return;
  b.closest('dialog').close();
}));

// Marca o bloco como "sujo" ao digitar e libera o botão de salvar dele.
function blocoEditavel(titulo, conteudo, aoSalvar, extra) {
  const salvar = el('button', { class: 'botao principal pequeno', disabled: true, onclick: async () => {
    salvar.disabled = true;
    const ok = await aoSalvar();
    if (ok) delete bloco.dataset.sujo; else salvar.disabled = false;
  } }, 'Salvar');
  const bloco = el('section', { class: 'bloco', oninput: (e) => {
    if (e.target.type === 'checkbox' || e.target.type === 'file') return; // esses salvam sozinhos
    bloco.dataset.sujo = '1';
    salvar.disabled = false;
  } },
    el('div', { class: 'bloco-topo' }, el('h3', {}, titulo), el('span', {}, extra, salvar)),
    conteudo);
  return bloco;
}

function desenharEditor() {
  const p = produto(editando);
  if (!p) { $('editor').close(); return; }
  $('editorTitulo').textContent = p.nome;
  $('editorCorpo').replaceChildren(
    blocoVitrine(p),
    blocoPrecos(p),
    blocoUnidades(p),
    blocoTextos(p),
  );
}

function chave(rotulo, ajuda, ligada, aoMudar) {
  const input = el('input', { type: 'checkbox', role: 'switch', checked: ligada, onchange: () => aoMudar(input.checked, input) });
  return el('label', { class: 'chave' }, el('span', {}, rotulo, ajuda && el('small', {}, ajuda)), input);
}

async function alternar(tabela, filtroDaLinha, campo, valor, input, sucesso) {
  input.disabled = true;
  const ok = await tentar(() => banco.from(tabela).update({ [campo]: valor }).match(filtroDaLinha), sucesso);
  input.disabled = false;
  if (!ok) input.checked = !valor;
}

function blocoVitrine(p) {
  return el('section', { class: 'bloco' },
    el('h3', {}, 'Na vitrine'),
    chave('Aparece no site', 'Desligado, o modelo some do site e do chat.', p.visivel,
      (v, i) => alternar('produtos', { id: p.id }, 'visivel', v, i, v ? 'Voltou para o site.' : 'Escondido do site.')),
    p.condicao === 'lacrado' && chave('Selo de lançamento', 'Mostra "Novo" no card do modelo.', p.lancamento,
      (v, i) => alternar('produtos', { id: p.id }, 'lancamento', v, i, 'Selo atualizado.')));
}

function blocoPrecos(p) {
  const opcoes = [64, 128, 256, 512, 1024, 2048];
  const linhas = el('div', { class: 'precos' });
  const removidos = new Set();

  const linhaDePreco = (pr, nova = false) => {
    const pix = el('input', { inputmode: 'decimal', class: 'num', value: pr.pix ? String(Number(pr.pix)) : '', 'aria-label': `Pix ${R.nomeGb(pr.armazenamento_gb)}` });
    const cartao = el('input', { inputmode: 'decimal', class: 'num', value: pr.cartao ? String(Number(pr.cartao)) : '', 'aria-label': `Cartão ${R.nomeGb(pr.armazenamento_gb)}` });
    const parcela = el('span', { class: 'parcela' });
    const atualizarParcela = () => { const v = R.lerPreco(cartao.value); parcela.textContent = v > 0 ? `12x de ${(v / 12).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}` : ''; };
    cartao.addEventListener('input', atualizarParcela);
    atualizarParcela();
    const linha = el('div', { class: 'linha-preco' },
      el('span', { class: 'gb' }, R.nomeGb(pr.armazenamento_gb)),
      el('label', {}, 'Pix', pix, el('span', { class: 'parcela' }, 'à vista')),
      el('label', {}, 'Cartão (total)', cartao, parcela),
      el('button', { class: 'remover', title: 'Remover opção', 'aria-label': `Remover ${R.nomeGb(pr.armazenamento_gb)}`, onclick: () => {
        if (!nova) removidos.add(pr.armazenamento_gb);
        linha.remove();
        linhas.dispatchEvent(new Event('input', { bubbles: true }));
      } }, '×'));
    linha.dados = { pr, nova, pix, cartao };
    return linha;
  };

  linhas.append(...p.precos.map((pr) => linhaDePreco(pr)));
  const escolha = el('select', { 'aria-label': 'Armazenamento' });
  const atualizarEscolha = () => {
    const usados = [...linhas.children].map((l) => l.dados.pr.armazenamento_gb);
    escolha.replaceChildren(...opcoes.filter((g) => !usados.includes(g)).map((g) => el('option', { value: g }, R.nomeGb(g))));
  };
  atualizarEscolha();
  const adicionar = el('div', { class: 'grade2' }, escolha, el('button', { class: 'botao pequeno', onclick: () => {
    if (!escolha.value) return;
    const g = Number(escolha.value);
    const depois = [...linhas.children].find((l) => l.dados.pr.armazenamento_gb > g);
    linhas.insertBefore(linhaDePreco({ armazenamento_gb: g }, true), depois ?? null);
    removidos.delete(g);
    atualizarEscolha();
    linhas.dispatchEvent(new Event('input', { bubbles: true }));
  } }, 'Adicionar armazenamento'));

  return blocoEditavel('Preços', [linhas, adicionar], async () => {
    const lidas = [...linhas.children].map((l) => ({ ...l.dados, novoPix: R.lerPreco(l.dados.pix.value), novoCartao: R.lerPreco(l.dados.cartao.value) }));
    if (lidas.some((l) => !(l.novoPix > 0) || !(l.novoCartao > 0))) { avisar('Preencha Pix e cartão com valores válidos.', 'erro'); return false; }
    const grandes = lidas.filter((l) => !l.nova && (R.mudancaGrande(Number(l.pr.pix), l.novoPix) || R.mudancaGrande(Number(l.pr.cartao), l.novoCartao)));
    if (grandes.length) {
      const lista = grandes.map((l) => `${R.nomeGb(l.pr.armazenamento_gb)}: ${R.brl(l.pr.pix)} → ${R.brl(l.novoPix)}`).join('; ');
      if (!(await confirmar('Mudança grande de preço', `Confira antes de publicar: ${lista}. É isso mesmo?`, 'Publicar preço'))) return false;
    }
    if (removidos.size && !(await confirmar('Remover armazenamento?', `${[...removidos].map(R.nomeGb).join(', ')} vai sair do site.`, 'Remover', true))) return false;

    const operacoes = [];
    for (const l of lidas) {
      const valores = { pix: l.novoPix, cartao: l.novoCartao };
      if (l.nova) operacoes.push(() => banco.from('precos').insert({ produto_id: p.id, armazenamento_gb: l.pr.armazenamento_gb, ...valores }));
      else if (Number(l.pr.pix) !== l.novoPix || Number(l.pr.cartao) !== l.novoCartao) {
        operacoes.push(() => banco.from('precos').update(valores).match({ produto_id: p.id, armazenamento_gb: l.pr.armazenamento_gb }));
      }
    }
    for (const g of removidos) operacoes.push(() => banco.from('precos').delete().match({ produto_id: p.id, armazenamento_gb: g }));
    for (const op of operacoes) if (!(await tentar(op))) return false;
    avisar('Preços salvos. Já estão no site.');
    return true;
  });
}

function blocoUnidades(p) {
  const seminovo = p.condicao === 'seminovo';
  const novaUnidade = el('button', { class: 'botao pequeno', onclick: async () => {
    const ordem = Math.max(-1, ...p.cores.map((c) => c.ordem)) + 1;
    await tentar(() => banco.from('cores').insert({ produto_id: p.id, nome: seminovo ? 'Nova unidade' : 'Nova cor', ordem, bateria: seminovo ? 100 : null }),
      seminovo ? 'Unidade criada. Dê um nome, a bateria e as fotos.' : 'Cor criada. Dê um nome e as fotos.');
  } }, seminovo ? 'Adicionar unidade' : 'Adicionar cor');

  return el('section', { class: 'bloco' },
    el('div', { class: 'bloco-topo' }, el('h3', {}, seminovo ? 'Unidades em estoque' : 'Cores'), novaUnidade),
    seminovo && el('p', { class: 'nota' }, 'Cada seminovo é uma unidade com sua cor, bateria e fotos. Vendeu? Ligue "Vendido" e ele sai do site na hora.'),
    p.cores.length ? p.cores.map((c) => cartaoDaUnidade(p, c)) : el('p', { class: 'nota' }, 'Nenhuma ainda.'));
}

function cartaoDaUnidade(p, c) {
  const seminovo = p.condicao === 'seminovo';
  const nome = el('input', { value: c.nome, maxlength: 40, 'aria-label': 'Nome da cor' });
  const hex = el('input', { type: 'color', value: c.hex, 'aria-label': 'Cor' });
  const bateria = seminovo && el('input', { type: 'number', min: 1, max: 100, value: c.bateria ?? '', class: 'num', 'aria-label': 'Saúde da bateria' });
  const amostra = el('span', { class: 'amostra' });
  amostra.style.background = c.hex;
  hex.addEventListener('input', () => { amostra.style.background = hex.value; });

  const conteudo = [
    chave('Vendido', seminovo ? 'Some do site, continua aqui.' : 'Esgotou: some do site.', c.vendido,
      (v, i) => alternar('cores', { id: c.id }, 'vendido', v, i, v ? 'Marcado como vendido. Saiu do site.' : 'Voltou para o site.')),
    el('div', { class: 'grade2' }, el('label', {}, 'Nome', nome), el('label', {}, 'Cor', hex), bateria && el('label', {}, 'Bateria (%)', bateria)),
    galeria(p, c),
  ];

  const remover = el('button', { class: 'botao perigo pequeno', onclick: async () => {
    if (!(await confirmar(`Remover ${c.nome}?`, 'A unidade sai do site e do painel. Dá para desfazer pelo histórico.', 'Remover', true))) return;
    await tentar(() => banco.from('cores').delete().eq('id', c.id), 'Removida.');
  } }, 'Remover');

  const bloco = blocoEditavel(c.nome, conteudo, async () => {
    const valores = { nome: nome.value.trim(), hex: hex.value };
    if (seminovo) valores.bateria = Number(bateria.value);
    if (!valores.nome || !R.textoLimpo(valores.nome)) { avisar('Dê um nome sem < ou >.', 'erro'); return false; }
    if (seminovo && !(valores.bateria >= 1 && valores.bateria <= 100)) { avisar('Bateria vai de 1 a 100%.', 'erro'); return false; }
    return tentar(() => banco.from('cores').update(valores).eq('id', c.id), 'Salvo. Já está no site.');
  }, remover);
  bloco.className = `unidade${c.vendido ? ' vendida' : ''}`;
  bloco.querySelector('h3').prepend(amostra, ' ');
  return bloco;
}

/* ---------- fotos ---------- */

function galeria(p, c) {
  const fotos = c.fotos.map((f, i) => el('div', { class: 'foto' },
    el('img', { src: fotoParaTela(f), alt: `${c.nome}, foto ${i + 1}`, loading: 'lazy' }),
    i === 0 && el('span', { class: 'capa' }, 'Capa'),
    el('div', { class: 'foto-acoes' },
      i > 0 ? el('button', { onclick: () => salvarFotos(c, [f, ...c.fotos.filter((x) => x !== f)], 'Nova capa definida.') }, 'Capa') : el('span'),
      el('button', { class: 'tirar', onclick: () => tirarFoto(c, f) }, 'Remover'))));

  const entrada = el('input', { type: 'file', accept: 'image/*', multiple: true });
  const adicionar = el('label', { class: 'adicionar-foto' }, entrada, '+ Foto');
  entrada.addEventListener('change', async () => {
    const arquivos = [...entrada.files];
    entrada.value = '';
    if (!arquivos.length) return;
    adicionar.classList.add('enviando');
    adicionar.lastChild.textContent = 'Enviando…';
    await enviarFotos(p, c, arquivos);
    adicionar.classList.remove('enviando');
    adicionar.lastChild.textContent = '+ Foto';
  });
  return el('div', { class: 'fotos' }, fotos, adicionar);
}

const salvarFotos = (c, fotos, sucesso) => tentar(() => banco.from('cores').update({ fotos }).eq('id', c.id), sucesso);

async function tirarFoto(c, f) {
  if (!(await confirmar('Remover esta foto?', 'Ela sai do site na hora.', 'Remover', true))) return;
  if (!(await salvarFotos(c, c.fotos.filter((x) => x !== f), 'Foto removida.'))) return;
  const caminho = R.caminhoNoBucket(f, URL_BANCO);
  if (caminho) await banco.storage.from('fotos').remove([caminho, R.miniaturaDe(caminho)]);
}

// Foto do celular (4000+ px) vira no máximo 2400 px no lado maior, em WebP 92%:
// nítida em tela retina e leve para abrir no 4G. Safari sem WebP cai para JPEG 92%.
function paraBlob(canvas, tipo, qualidade) {
  return new Promise((ok) => canvas.toBlob(ok, tipo, qualidade));
}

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
    try {
      imagem = await createImageBitmap(arquivo, { imageOrientation: 'from-image' });
    } catch {
      avisar(`Não consegui abrir "${arquivo.name}". Use JPG, PNG ou WebP.`, 'erro');
      continue;
    }
    try {
      const grande = await redimensionar(imagem, LADO_MAXIMO_DA_FOTO, [0.92, 0.88, 0.82]);
      const mini = await redimensionar(imagem, LADO_DA_MINIATURA, [0.85]);
      if (espacoUsado + grande.size + mini.size > LIMITE_DA_PASTA) { avisar('A pasta de fotos chegou ao limite de 700 MB. Remova fotos antigas.', 'erro'); break; }
      const ext = grande.type === 'image/webp' ? 'webp' : 'jpg';
      const caminho = `${p.id}/${crypto.randomUUID()}.${ext}`;
      const opcoes = { contentType: grande.type, cacheControl: '31536000', upsert: false };
      const envio = await banco.storage.from('fotos').upload(caminho, grande, opcoes);
      if (envio.error) throw envio.error;
      const envioMini = await banco.storage.from('fotos').upload(R.miniaturaDe(caminho), mini, { ...opcoes, contentType: mini.type });
      if (envioMini.error) throw envioMini.error;
      espacoUsado += grande.size + mini.size;
      novas.push(banco.storage.from('fotos').getPublicUrl(caminho).data.publicUrl);
    } catch (erro) {
      avisar(mensagemDeErro(erro), 'erro');
    } finally {
      imagem.close?.();
    }
  }
  if (novas.length) await salvarFotos(c, [...c.fotos, ...novas], novas.length > 1 ? `${novas.length} fotos adicionadas.` : 'Foto adicionada. Já está no site.');
}

/* ---------- textos do modelo ---------- */

function blocoTextos(p) {
  const nome = el('input', { value: p.nome, maxlength: 60 });
  const linha = el('input', { value: p.linha, maxlength: 10 });
  const tamanho = el('select', {}, [['c', 'Compacto'], ['n', 'Normal'], ['g', 'Grande']].map(([v, t]) => el('option', { value: v, selected: p.tamanho === v }, t)));
  const descricao = el('textarea', { maxlength: 160, rows: 2 }, p.descricao);
  const ficha = el('textarea', { rows: 10 }, R.textoDaFicha(p.ficha));
  return blocoEditavel('Nome, descrição e ficha técnica', [
    el('div', { class: 'grade2' }, el('label', {}, 'Nome', nome), el('label', {}, 'Linha', linha), el('label', {}, 'Tamanho', tamanho)),
    el('label', {}, 'Descrição no card', descricao),
    el('label', {}, 'Ficha técnica (uma linha por item, no formato "Tela: 6,3 polegadas")', ficha),
  ], () => {
    const valores = { nome: nome.value.trim(), linha: linha.value.trim(), tamanho: tamanho.value, descricao: descricao.value.trim(), ficha: R.fichaDoTexto(ficha.value) };
    if (!valores.nome || !valores.linha) { avisar('Nome e linha são obrigatórios.', 'erro'); return false; }
    if (![valores.nome, valores.linha, valores.descricao, ficha.value].every(R.textoLimpo)) { avisar('Não use os sinais < ou > nos textos.', 'erro'); return false; }
    return tentar(() => banco.from('produtos').update(valores).eq('id', p.id), 'Salvo. Já está no site.');
  });
}

/* ---------- novo modelo ---------- */

$('novoModelo').addEventListener('click', () => { $('formNovo').reset(); $('dialogoNovo').showModal(); });
$('dialogoNovo').addEventListener('close', async () => {
  if ($('dialogoNovo').returnValue !== 'criar') return;
  const f = new FormData($('formNovo'));
  const nome = String(f.get('nome')).trim();
  const linha = String(f.get('linha')).trim();
  const descricao = String(f.get('descricao')).trim();
  if (!nome || !linha) { avisar('Nome e linha são obrigatórios.', 'erro'); return; }
  if (![nome, linha, descricao].every(R.textoLimpo)) { avisar('Não use os sinais < ou > nos textos.', 'erro'); return; }
  const id = R.idDoModelo(nome, produtos.map((p) => p.id));
  const ordem = Math.max(-1, ...produtos.map((p) => p.ordem)) + 1;
  const ok = await tentar(() => banco.from('produtos').insert({
    id, nome, linha, descricao, condicao: f.get('condicao'), ordem,
    notas_quiz: { cam: 3, bat: 3, leve: 3, perf: 3 },
  }), 'Modelo criado. Agora coloque preço e cores.');
  if (ok) { await carregar(); abrirEditor(id); }
});

/* ---------- promoções ---------- */

function desenharPromocoes() {
  const agora = Date.now();
  const ordem = { 'no ar': 0, agendada: 1, encerrada: 2 };
  const lista = [...promocoes].sort((a, b) => ordem[R.estadoDaPromocao(a, agora)] - ordem[R.estadoDaPromocao(b, agora)]);
  const quando = (d) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  $('promocoes').replaceChildren(...(lista.length ? lista.map((pr) => {
    const estado = R.estadoDaPromocao(pr, agora);
    const original = produto(pr.produto_id)?.precos.find((x) => x.armazenamento_gb === pr.armazenamento_gb);
    const oferta = pr.preco_pix && original
      ? `${nomeDoModelo(pr.produto_id)} ${R.nomeGb(pr.armazenamento_gb)}: de ${R.brl(original.pix)} por ${R.brl(pr.preco_pix)} (−${R.desconto(original.pix, pr.preco_pix)}%)`
      : 'Só aviso no topo do site';
    const relogio = estado === 'no ar' ? ['termina em ', el('span', { 'data-fim': Date.parse(pr.fim) })]
      : estado === 'agendada' ? `começa ${quando(pr.inicio)}` : (pr.ativa ? `terminou ${quando(pr.fim)}` : 'encerrada antes do prazo');
    const item = el('li', { class: `promocao ${estado === 'encerrada' ? 'encerrada' : ''}` },
      el('span', {}, el('b', {}, pr.titulo), el('br'), el('small', {}, oferta)),
      estado !== 'encerrada' ? el('button', { class: 'botao perigo pequeno', onclick: () => encerrarPromocao(pr) }, 'Encerrar agora') : el('span'),
      el('small', {}, el('span', { class: `estado ${estado.replace(' ', '-')}` }, estado), relogio));
    item.style.setProperty('--promo', pr.cor_destaque);
    return item;
  }) : [el('li', { class: 'nota' }, 'Nenhuma promoção ainda.')]));
  atualizarRelogios();
}

function atualizarRelogios() {
  document.querySelectorAll('[data-fim]').forEach((e) => {
    const falta = Number(e.dataset.fim) - Date.now();
    e.textContent = R.restante(falta);
    if (falta <= 0 && !e.dataset.virou) { e.dataset.virou = '1'; desenharPromocoes(); }
  });
}
setInterval(atualizarRelogios, 1000);

async function encerrarPromocao(pr) {
  if (!(await confirmar('Encerrar a promoção?', `"${pr.titulo}" sai do site agora e o preço volta ao normal.`, 'Encerrar', true))) return;
  await tentar(() => banco.from('promocoes').update({ ativa: false }).eq('id', pr.id), 'Promoção encerrada. O site já voltou ao preço normal.');
}

const formPromo = $('formPromo');
const campo = (nome) => formPromo.elements[nome];
let textoEditado = false;

function precoOriginal() {
  return produto(campo('produto').value)?.precos.find((x) => x.armazenamento_gb === Number(campo('gb').value));
}

function atualizarFormPromo() {
  const p = produto(campo('produto').value);
  $('promoPrecos').hidden = !p;
  campo('gb').closest('label').hidden = !p;
  if (p && ![...campo('gb').options].some((o) => o.dataset.produto === p.id)) {
    campo('gb').replaceChildren(...p.precos.map((x) => el('option', { value: x.armazenamento_gb, 'data-produto': p.id }, R.nomeGb(x.armazenamento_gb))));
  }
  const original = precoOriginal();
  const pix = R.lerPreco(campo('pix').value);
  $('promoAtual').textContent = original ? `Hoje: ${R.brl(original.pix)}${pix > 0 && pix < original.pix ? ` · −${R.desconto(original.pix, pix)}%` : ''}` : '';
  const automatico = original && pix > 0 ? R.cartaoProporcional(pix, Number(original.pix), Number(original.cartao)) : null;
  campo('cartao').placeholder = automatico ? String(automatico) : '';
  $('promoCartao').textContent = automatico ? 'Vazio = cai na mesma proporção do Pix' : '';
  if (!textoEditado) campo('texto').value = p && pix > 0 ? R.textoDaOferta(p.nome, Number(campo('gb').value), pix) : '';
}

$('novaPromocao').addEventListener('click', () => {
  formPromo.reset();
  textoEditado = false;
  $('promoErro').textContent = '';
  campo('produto').replaceChildren(el('option', { value: '' }, 'Nenhum: só aviso no topo'),
    ...produtos.filter((p) => p.precos.length).map((p) => el('option', { value: p.id }, p.nome)));
  campo('gb').replaceChildren();
  $('promoCores').replaceChildren(...R.CORES_DE_DESTAQUE.map(([hex, nome], i) => {
    const bolinha = el('span');
    bolinha.style.setProperty('--c', hex);
    return el('label', { title: nome }, el('input', { type: 'radio', name: 'cor', value: hex, checked: i === 0, 'aria-label': nome }), bolinha);
  }));
  $('promoDuracoes').replaceChildren(...R.DURACOES.map(([v, nome], i) =>
    el('label', {}, el('input', { type: 'radio', name: 'duracao', value: v, checked: i === 1 }), el('span', {}, nome))));
  $('promoInicioCampo').hidden = true;
  atualizarFormPromo();
  $('dialogoPromo').showModal();
});

formPromo.addEventListener('input', (e) => {
  if (e.target.name === 'texto') textoEditado = true;
  if (e.target.name === 'agora') $('promoInicioCampo').hidden = e.target.checked;
  if (e.target.name === 'produto') campo('pix').value = '';
  atualizarFormPromo();
});

formPromo.addEventListener('submit', async (e) => {
  if (e.submitter?.value !== 'publicar') return;
  e.preventDefault();
  const erro = (t) => { $('promoErro').textContent = t; };
  const p = produto(campo('produto').value);
  const original = precoOriginal();
  const titulo = campo('titulo').value.trim();
  const texto = campo('texto').value.trim();
  const pix = R.lerPreco(campo('pix').value);
  const cartaoDigitado = campo('cartao').value.trim() ? R.lerPreco(campo('cartao').value) : null;

  if (!titulo) return erro('Dê um título para a promoção.');
  if (![titulo, texto].every(R.textoLimpo)) return erro('Não use os sinais < ou > nos textos.');
  if (p && !(pix > 0)) return erro('Digite o preço promocional no Pix.');
  if (p && pix >= Number(original.pix)) return erro(`O preço da promoção precisa ser menor que o de hoje (${R.brl(original.pix)}).`);
  if (p && cartaoDigitado !== null && !(cartaoDigitado > 0 && cartaoDigitado < Number(original.cartao))) {
    return erro(`O cartão precisa ser menor que o de hoje (${R.brl(original.cartao)}).`);
  }
  const inicio = campo('agora').checked ? Date.now() : new Date(campo('inicio').value).getTime();
  if (!Number.isFinite(inicio)) return erro('Escolha quando a promoção começa.');
  const fim = R.fimDaPromocao(inicio, formPromo.elements.duracao.value);
  if (fim <= Date.now()) return erro('Esse horário já passou.');

  const resumo = p
    ? `${p.nome} ${R.nomeGb(original.armazenamento_gb)} de ${R.brl(original.pix)} por ${R.brl(pix)} no Pix (−${R.desconto(original.pix, pix)}%).`
    : `Aviso no topo: "${titulo}".`;
  const quando = campo('agora').checked ? 'Aparece agora para todo mundo no site' : `Começa ${new Date(inicio).toLocaleString('pt-BR')}`;
  const grande = p && R.mudancaGrande(Number(original.pix), pix);
  if (!(await confirmar(grande ? 'Desconto grande, confira' : 'Publicar promoção?', `${resumo} ${quando} e termina ${new Date(fim).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}.`, 'Publicar'))) return;

  // Uma promoção por modelo: a que estava valendo para ele é encerrada.
  const anteriores = p ? promocoes.filter((x) => x.produto_id === p.id && R.estadoDaPromocao(x) !== 'encerrada') : [];
  for (const x of anteriores) await tentar(() => banco.from('promocoes').update({ ativa: false }).eq('id', x.id));

  $('promoPublicar').disabled = true;
  const ok = await tentar(() => banco.from('promocoes').insert({
    titulo, texto, cor_destaque: formPromo.elements.cor.value,
    produto_id: p?.id ?? null, armazenamento_gb: p ? original.armazenamento_gb : null,
    preco_pix: p ? pix : null, preco_cartao: p ? cartaoDigitado : null,
    inicio: new Date(inicio).toISOString(), fim: new Date(fim).toISOString(), ativa: true,
  }), campo('agora').checked ? 'Promoção no ar. Já aparece no site.' : 'Promoção agendada.');
  $('promoPublicar').disabled = false;
  if (ok) $('dialogoPromo').close();
});

/* ---------- histórico ---------- */

async function carregarHistorico() {
  const { data, error } = await banco.from('alteracoes').select('*').order('criada_em', { ascending: false }).limit(80);
  if (error) { avisar(mensagemDeErro(error), 'erro'); return; }
  const quando = (d) => new Date(d).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  $('historico').replaceChildren(...(data.length ? data.map((a) => {
    const plano = R.planoDeDesfazer(a);
    return el('li', {},
      el('span', {}, R.descrever(a, nomeDoModelo)),
      plano ? el('button', { class: 'botao pequeno', onclick: () => desfazer(a, plano) }, 'Desfazer') : el('span'),
      el('small', {}, quando(a.criada_em), el('span', { class: `origem ${a.origem}` }, a.origem === 'voz' ? 'por voz' : 'painel')));
  }) : [el('li', {}, el('span', {}, 'Nenhuma alteração ainda.'))]));
}

async function desfazer(alteracao, plano) {
  if (!(await confirmar('Desfazer?', `"${R.descrever(alteracao, nomeDoModelo)}" volta ao que era antes.`, 'Desfazer'))) return;
  const tabela = banco.from(plano.tabela);
  const acao = plano.tipo === 'atualizar' ? () => tabela.update(plano.valores).match(plano.filtro)
    : plano.tipo === 'apagar' ? () => tabela.delete().match(plano.filtro)
    : () => tabela.insert(plano.valores);
  if (await tentar(acao, 'Desfeito. O site já mostra a versão anterior.')) carregarHistorico();
}

/* ---------- abas ---------- */

document.querySelector('.abas').addEventListener('click', (e) => {
  const b = e.target.closest('button');
  if (!b) return;
  document.querySelectorAll('.abas button').forEach((x) => (x === b ? x.setAttribute('aria-current', 'page') : x.removeAttribute('aria-current')));
  for (const aba of ['produtos', 'promocoes', 'historico']) {
    $(`aba${aba[0].toUpperCase()}${aba.slice(1)}`).hidden = b.dataset.aba !== aba;
  }
  if (b.dataset.aba === 'historico') carregarHistorico();
});

$('sair').addEventListener('click', () => sair());

/* ---------- início ---------- */

['pointerdown', 'keydown'].forEach((t) => addEventListener(t, registrarAtividade, { passive: true }));
setInterval(verificarInatividade, 60_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) verificarInatividade(); });
// Sessão encerrada em outra aba ou expirada no servidor.
banco.auth.onAuthStateChange((evento) => { if (evento === 'SIGNED_OUT' && !$('telaPainel').hidden) sair(); });

(async () => {
  if (await verificarInatividade()) return;
  const { data } = await banco.auth.getSession();
  if (data.session) await abrirPainel();
  else mostrarEntrar();
})();
