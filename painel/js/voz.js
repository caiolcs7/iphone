// Assistente de voz do painel, em formato de conversa.
// Caminho rápido: o próprio navegador transcreve enquanto o dono fala (as palavras aparecem na hora)
// e só o texto vai para a IA. Sem esse recurso, grava o áudio e manda quando ele para de falar.
// Nada muda no banco sem o toque em Confirmar; mudança grande pede um segundo toque.
import { abrirMicrofone, paraWavBase64, falar, DURACAO_MAXIMA_MS } from './audio.js';

const SUGESTOES = [
  'Baixa o 17 Pro de 256 pra 8.999',
  'Vendi o iPhone 16 rosa',
  'Relâmpago no Air por 7.499 até o fim do dia',
  'Quanto tá o 16 Pro Max?',
];

const ERROS = {
  401: 'Sua sessão terminou. Entre de novo no painel.',
  413: 'O áudio ficou longo demais. Fale um pedido mais curto.',
  429: 'Muitos pedidos seguidos. Espere alguns minutos.',
  503: 'O assistente ainda não foi ligado no servidor.',
};

const TIPOS = {
  alterar_preco: ['i-etiqueta', 'Mudança de preço'],
  marcar_vendido: ['i-caixa', 'Estoque'],
  visibilidade: ['i-olho', 'Aparece no site'],
  criar_promocao: ['i-raio', 'Promoção relâmpago'],
  encerrar_promocao: ['i-raio', 'Encerrar promoção'],
};

const Reconhecimento = window.SpeechRecognition || window.webkitSpeechRecognition;

export function ligarVoz({ banco, el, icone, aviso, mensagemDeErro, desfazer, aoMudar }) {
  const $ = (id) => document.getElementById(id);
  const dialogo = $('voz');
  const conversa = $('conversa');
  const mic = $('vozMic');
  const estadoTexto = $('vozEstado');
  let ouvindo = null; // { parar(), cancelar() }
  let ocupado = false;

  // Osciloscópio: linha parada quando espera, oscila com a voz quando ouve, corre devagar quando pensa.
  const osc = $('vozOsc');
  const parado = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let quadroOsc = 0, fase = 0, amp = 0;
  function desenharOsc() {
    const ctx = osc.getContext('2d');
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const w = osc.clientWidth, h = osc.clientHeight;
    if (osc.width !== Math.round(w * dpr)) { osc.width = Math.round(w * dpr); osc.height = Math.round(h * dpr); }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cor = getComputedStyle(osc).getPropertyValue('--sinal').trim() || '#7fd3f0';
    const escutando = mic.classList.contains('ouvindo');
    const pensando = mic.classList.contains('ocupado');
    const nivel = parseFloat(mic.style.getPropertyValue('--nivel')) || 0;
    const alvo = escutando ? (mic.classList.contains('sem-nivel') ? 0.45 + 0.25 * Math.sin(fase * 0.7) : Math.min(1, 0.12 + nivel * 2.2)) : pensando ? 0.18 : 0.02;
    amp += (alvo - amp) * 0.18;
    fase += escutando ? 0.16 : pensando ? 0.06 : 0.02;
    ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, h / 2 + 0.5); ctx.lineTo(w, h / 2 + 0.5); ctx.stroke();
    ctx.strokeStyle = cor; ctx.lineWidth = 1.6; ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let x = 0; x <= w; x += 2) {
      const t = x / w;
      const envelope = Math.sin(Math.PI * t);
      const y = h / 2 + envelope * amp * (h * 0.42) * (Math.sin(t * 22 + fase * 3) * 0.6 + Math.sin(t * 51 - fase * 5) * 0.3 + Math.sin(t * 9 + fase) * 0.1);
      x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
    }
    ctx.stroke();
    if (dialogo.open && !parado) quadroOsc = requestAnimationFrame(desenharOsc);
  }
  new MutationObserver(() => { if (parado) desenharOsc(); }).observe(mic, { attributes: true, attributeFilter: ['class'] });

  document.addEventListener('click', (e) => { if (e.target.closest('[data-abrir-voz]')) abrir(true); });
  $('vozFechar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('close', () => { ouvindo?.cancelar(); window.speechSynthesis?.cancel(); cancelAnimationFrame(quadroOsc); });
  mic.addEventListener('click', () => (ouvindo ? ouvindo.parar() : ouvir()));
  $('vozTeclado').addEventListener('click', () => {
    const mostrar = $('vozDigitar').hidden;
    $('vozDigitar').hidden = !mostrar;
    $('vozTeclado').setAttribute('aria-pressed', String(mostrar));
    if (mostrar) { ouvindo?.cancelar(); $('vozTexto').focus(); }
  });
  $('vozDigitar').addEventListener('submit', (e) => {
    e.preventDefault();
    const texto = $('vozTexto').value.trim();
    if (!texto || ocupado) return;
    $('vozTexto').value = '';
    balao('dono', texto);
    enviar({ texto });
  });

  function abrir(comecarOuvindo) {
    if (!dialogo.open) { dialogo.showModal(); cancelAnimationFrame(quadroOsc); requestAnimationFrame(desenharOsc); }
    if (!conversa.children.length) {
      balao('ia', 'Diga o que quer mudar. Pode ser um preço, uma cor que acabou ou uma promoção.');
      conversa.append(el('div', { class: 'sugestoes' }, SUGESTOES.map((t) => el('button', { type: 'button', onclick: () => { if (ocupado) return; balao('dono', t); enviar({ texto: t }); } }, t))));
    }
    if (comecarOuvindo && !ouvindo && !ocupado && $('vozDigitar').hidden) ouvir();
  }

  function rolar() { requestAnimationFrame(() => { conversa.scrollTop = conversa.scrollHeight; }); }
  function balao(quem, texto, parcial = false) {
    const b = el('div', { class: `fala ${quem}${parcial ? ' parcial' : ''}` }, texto);
    conversa.append(b);
    rolar();
    return b;
  }
  function estado(texto, modo) {
    estadoTexto.textContent = texto;
    mic.classList.toggle('ouvindo', modo === 'ouvindo' || modo === 'ouvindo-sem-nivel');
    mic.classList.toggle('sem-nivel', modo === 'ouvindo-sem-nivel');
    mic.classList.toggle('ocupado', modo === 'ocupado');
    mic.setAttribute('aria-label', modo?.startsWith('ouvindo') ? 'Parar e enviar' : 'Falar');
  }

  /* ---------- ouvir ---------- */

  function ouvir() {
    if (ocupado) return;
    window.speechSynthesis?.cancel();
    if (Reconhecimento) ouvirComTranscricao();
    else ouvirGravando();
  }

  // Transcrição do próprio navegador: rápida e mostra as palavras enquanto ele fala.
  function ouvirComTranscricao() {
    const r = new Reconhecimento();
    r.lang = 'pt-BR';
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;
    let parcial = null;
    let final = '';
    let cancelado = false;
    let falhou = null;
    r.onresult = (e) => {
      let texto = '';
      final = '';
      for (const res of e.results) { texto += res[0].transcript; if (res.isFinal) final += res[0].transcript; }
      if (!parcial) parcial = balao('dono', '', true);
      parcial.textContent = texto;
      rolar();
    };
    r.onerror = (e) => { falhou = e.error; };
    r.onend = () => {
      ouvindo = null;
      estado('Toque para falar');
      const texto = (final || parcial?.textContent || '').trim();
      if (cancelado) { parcial?.remove(); return; }
      if (texto) { parcial.classList.remove('parcial'); parcial.textContent = texto; enviar({ texto }); return; }
      parcial?.remove();
      if (falhou === 'not-allowed' || falhou === 'service-not-allowed') { balao('ia', 'O microfone está bloqueado. Libere nas configurações do navegador ou toque no teclado para digitar.'); return; }
      if (falhou === 'network' || falhou === 'language-not-supported') { ouvirGravando(); return; }
      balao('ia', 'Não ouvi nada. Toque de novo e fale perto do microfone.');
    };
    try { r.start(); } catch { ouvirGravando(); return; }
    estado('Ouvindo… pode falar', 'ouvindo-sem-nivel');
    if (navigator.vibrate) navigator.vibrate(12);
    ouvindo = { parar: () => r.stop(), cancelar: () => { cancelado = true; r.abort(); } };
  }

  // Sem transcrição no navegador: grava, e envia sozinho depois de ~1 s de silêncio.
  async function ouvirGravando() {
    let g;
    try { g = await abrirMicrofone(); }
    catch (erro) {
      balao('ia', erro.name === 'NotAllowedError' ? 'O microfone está bloqueado. Libere nas configurações do navegador ou toque no teclado para digitar.' : 'Não consegui usar o microfone. Toque no teclado para digitar.');
      return;
    }
    estado('Ouvindo… pode falar', 'ouvindo');
    const inicio = Date.now();
    let falou = false;
    let silencioDesde = 0;
    let quadro = 0;
    let fim = false;
    const terminar = async (enviarAudio) => {
      if (fim) return;
      fim = true;
      cancelAnimationFrame(quadro);
      ouvindo = null;
      const blob = await g.parar();
      estado('Toque para falar');
      if (!enviarAudio) return;
      if (!falou || Date.now() - inicio < 700) { balao('ia', 'Não ouvi nada. Toque de novo e fale perto do microfone.'); return; }
      const aguarde = balao('dono', 'Áudio enviado', true);
      try {
        const { base64 } = await paraWavBase64(blob);
        aguarde.remove();
        enviar({ audio: base64 }, true);
      } catch {
        aguarde.remove();
        balao('ia', 'Não consegui ler o áudio. Tente de novo ou digite.');
      }
    };
    const animar = () => {
      const v = g.volume();
      mic.style.setProperty('--nivel', v.toFixed(2));
      if (v > 0.08) { falou = true; silencioDesde = 0; } else if (falou && !silencioDesde) silencioDesde = Date.now();
      if (falou && silencioDesde && Date.now() - silencioDesde > 1100) { terminar(true); return; }
      if (Date.now() - inicio > DURACAO_MAXIMA_MS) { terminar(true); return; }
      quadro = requestAnimationFrame(animar);
    };
    animar();
    ouvindo = { parar: () => terminar(true), cancelar: () => terminar(false) };
  }

  /* ---------- entender ---------- */

  async function enviar(pedido, foiAudio = false) {
    ocupado = true;
    estado('Entendendo…', 'ocupado');
    const pensando = el('div', { class: 'pensando', 'aria-label': 'Entendendo' }, el('i'), el('i'), el('i'));
    conversa.append(pensando);
    rolar();
    let r;
    try {
      const { data } = await banco.auth.getSession();
      const resposta = await fetch('/api/voz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
        body: JSON.stringify(pedido),
      });
      if (!resposta.ok) throw Object.assign(new Error('http'), { status: resposta.status });
      r = await resposta.json();
    } catch (erro) {
      pensando.remove();
      balao('ia', ERROS[erro.status] ?? (erro.status ? 'A IA não respondeu agora. Tente de novo.' : 'Sem conexão. Confira a internet e tente de novo.'));
      ocupado = false;
      estado('Toque para falar');
      return;
    }
    pensando.remove();
    ocupado = false;
    estado('Toque para falar');
    if (foiAudio && r.ouvi) balao('dono', r.ouvi);
    falar(r.fala);
    if (r.tipo === 'proposta') ticket(r);
    else balao('ia', r.fala);
  }

  /* ---------- proposta ---------- */

  function ticket(r) {
    const [nomeIcone, rotulo] = TIPOS[r.acao] ?? ['i-check', 'Alteração'];
    const tipo = el('div', { class: 'ticket-tipo' }, icone(nomeIcone), rotulo);
    const confirmar = el('button', { class: 'btn tinta' }, icone('i-check'), 'Confirmar');
    const cancelar = el('button', { class: 'btn' }, 'Cancelar');
    const acoes = el('div', { class: 'ticket-acoes' }, cancelar, confirmar);
    const cartao = el('div', { class: `ticket${r.grande ? ' grande' : ''}` },
      tipo,
      el('div', { class: 'ticket-resumo' }, r.resumo),
      r.grande && el('div', { class: 'ticket-alerta' }, icone('i-alerta'), 'Mudança acima de 30%. Confira os valores.'),
      acoes);
    conversa.append(cartao);
    rolar();

    let segundaVez = false;
    cancelar.addEventListener('click', () => {
      window.speechSynthesis?.cancel();
      cartao.classList.add('fechado');
      tipo.lastChild.textContent = `${rotulo}, cancelado`;
      acoes.remove();
      cartao.querySelector('.ticket-alerta')?.remove();
    });
    confirmar.addEventListener('click', async () => {
      if (r.grande && !segundaVez) {
        segundaVez = true;
        confirmar.replaceChildren(icone('i-check'), 'Sim, tenho certeza');
        falar('Mudança grande. Toque de novo para confirmar.');
        return;
      }
      confirmar.classList.add('carregando');
      cancelar.disabled = true;
      const ultima = await banco.from('alteracoes').select('id').order('id', { ascending: false }).limit(1);
      const desde = ultima.data?.[0]?.id ?? 0;
      const { error } = await banco.rpc('aplicar_por_voz', { acao: r.acao, dados: r.dados });
      if (error) {
        confirmar.classList.remove('carregando');
        cancelar.disabled = false;
        aviso(mensagemDeErro(error), { tipo: 'erro' });
        return;
      }
      const feitas = ((await banco.from('alteracoes').select('id').eq('origem', 'voz').gt('id', desde).order('id', { ascending: false })).data ?? []).map((a) => a.id);
      if (navigator.vibrate) navigator.vibrate([10, 40, 10]);
      falar('Pronto. Já está no site.');
      cartao.classList.remove('grande');
      cartao.classList.add('feito');
      cartao.querySelector('.ticket-alerta')?.remove();
      tipo.replaceChildren(icone('i-check'), 'Feito. Já aparece no site.');
      const desfazerBotao = el('button', { class: 'btn' }, icone('i-desfazer'), 'Desfazer');
      desfazerBotao.addEventListener('click', async () => {
        desfazerBotao.classList.add('carregando');
        if (await desfazer(feitas)) {
          cartao.classList.remove('feito');
          cartao.classList.add('fechado');
          tipo.replaceChildren(icone('i-desfazer'), 'Desfeito');
          desfazerBotao.remove();
        } else desfazerBotao.classList.remove('carregando');
      });
      acoes.replaceChildren(desfazerBotao, el('button', { class: 'btn tinta', onclick: () => ouvir() }, icone('i-mic'), 'Outro pedido'));
      aoMudar?.();
    });
  }
}
