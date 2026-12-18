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
  413: 'O áudio ou o arquivo ficou grande demais. Mande algo menor.',
  429: 'Muitos pedidos seguidos. Espere alguns minutos.',
  503: 'O assistente ainda não foi ligado no servidor.',
};

const TIPOS = {
  alterar_preco: ['i-etiqueta', 'Mudança de preço'],
  marcar_vendido: ['i-caixa', 'Estoque'],
  visibilidade: ['i-olho', 'Aparece no site'],
  criar_promocao: ['i-raio', 'Promoção relâmpago'],
  encerrar_promocao: ['i-raio', 'Encerrar promoção'],
  precos_lote: ['i-etiqueta', 'Preços em lote'],
  estoque_lote: ['i-caixa', 'Estoque em lote'],
  cadastrar_modelo: ['i-mais', 'Modelo novo'],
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
    if (dialogo.open && !parado && !osc.hidden) quadroOsc = requestAnimationFrame(desenharOsc);
  }
  new MutationObserver(() => { if (parado) desenharOsc(); }).observe(mic, { attributes: true, attributeFilter: ['class'] });

  document.addEventListener('click', (e) => { if (e.target.closest('[data-abrir-voz]')) abrir(true); });
  $('vozFechar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('close', () => { ouvindo?.cancelar(); window.speechSynthesis?.cancel(); cancelAnimationFrame(quadroOsc); desligarOrbe(); });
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
    if ((!texto && !anexo) || ocupado) return;
    $('vozTexto').value = '';
    if (texto) balao('dono', texto);
    enviar(texto ? { texto } : {});
  });

  /* ---------- anexo: planilha, foto ou PDF ---------- */
  // Nó 3D do assistente (Three.js, carregado só quando o assistente abre).
  let orbe = null;
  async function ligarOrbe(tela) {
    try {
      const { montarOrbe } = await import('/vendor/orbe.js');
      if (!tela.isConnected) return;
      orbe = montarOrbe(tela);
      new MutationObserver(() => orbe?.definirEstado(mic.classList.contains('ocupado') ? 'pensando' : mic.classList.contains('ouvindo') ? 'ouvindo' : 'parado')).observe(mic, { attributes: true, attributeFilter: ['class'] });
    } catch { tela.remove(); }
  }
  function desligarOrbe() { orbe?.destruir(); orbe = null; }
  const historico = []; // conversa recente, para a IA entender respostas às perguntas dela
  let anexo = null; // { nome, planilha } ou { nome, arquivo: { tipo, dados } }
  const caixaAnexo = $('vozAnexo');
  function mostrarAnexo() {
    caixaAnexo.hidden = !anexo;
    caixaAnexo.replaceChildren(...(anexo ? [icone('i-clipe'), el('span', {}, anexo.nome), el('button', { type: 'button', 'aria-label': 'Tirar anexo', onclick: () => { anexo = null; mostrarAnexo(); } }, icone('i-fechar'))] : []));
  }
  const paraBase64 = (blob) => new Promise((ok, falha) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.onerror = falha; r.readAsDataURL(blob); });
  let leitorExcel;
  const carregarExcel = () => (leitorExcel ??= new Promise((ok, falha) => {
    const sc = document.createElement('script'); sc.src = '/vendor/xlsx.mini.min.js'; sc.onload = () => ok(window.XLSX); sc.onerror = falha; document.head.append(sc);
  }));
  async function lerArquivo(f) {
    const nome = f.name;
    if (/\.(csv|tsv|txt)$/i.test(nome)) return { nome, planilha: (await f.text()).slice(0, 60000) };
    if (/\.(xlsx|xls|ods)$/i.test(nome)) {
      const XLSX = await carregarExcel();
      const livro = XLSX.read(await f.arrayBuffer(), { type: 'array' });
      const texto = livro.SheetNames.map((n) => `# ${n}\n${XLSX.utils.sheet_to_csv(livro.Sheets[n], { blankrows: false })}`).join('\n\n');
      return { nome, planilha: texto.slice(0, 60000) };
    }
    if (f.type === 'application/pdf') {
      if (f.size > 2_800_000) throw new Error('PDF grande demais. Mande até 2,8 MB ou uma foto da página.');
      return { nome, arquivo: { tipo: f.type, dados: await paraBase64(f) } };
    }
    if (f.type.startsWith('image/')) {
      const img = await createImageBitmap(f, { imageOrientation: 'from-image' });
      const escala = Math.min(1, 2000 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * escala); c.height = Math.round(img.height * escala);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img.close?.();
      const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.85));
      return { nome, arquivo: { tipo: 'image/jpeg', dados: await paraBase64(blob) } };
    }
    throw new Error('Mande Excel, CSV, foto ou PDF.');
  }
  $('vozArquivo').addEventListener('change', async (e) => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    try { anexo = await lerArquivo(f); mostrarAnexo(); $('vozTexto').focus(); }
    catch (erro) { balao('ia', erro.message || 'Não consegui abrir esse arquivo.'); }
  });

  function abrir(comecarOuvindo) {
    if (!dialogo.open) { dialogo.showModal(); cancelAnimationFrame(quadroOsc); }
    if (!conversa.children.length) {
      const tela = el('canvas', { class: 'orbe', 'aria-hidden': 'true' });
      conversa.append(el('div', { class: 'vazio-assistente' }, tela, el('h3', {}, 'O que vamos mudar?'), el('p', {}, 'Preço, estoque ou promoção. Fale, escreva ou mande uma planilha.')));
      ligarOrbe(tela);
    } else if (!orbe && conversa.querySelector('.orbe')) ligarOrbe(conversa.querySelector('.orbe'));
    if (!comecarOuvindo || matchMedia('(hover: hover)').matches) setTimeout(() => $('vozTexto').focus(), 50);
    if (comecarOuvindo && !ouvindo && !ocupado && $('vozDigitar').hidden) ouvir();
  }

  function rolar() { requestAnimationFrame(() => { conversa.scrollTop = conversa.scrollHeight; }); }
  function balao(quem, texto, parcial = false) {
    if (conversa.querySelector('.vazio-assistente')) { desligarOrbe(); conversa.querySelector('.vazio-assistente').remove(); }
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
      estado('');
      const texto = (final || parcial?.textContent || '').trim();
      if (cancelado) { parcial?.remove(); return; }
      if (texto) { parcial.classList.remove('parcial'); parcial.textContent = texto; enviar({ texto }); return; }
      parcial?.remove();
      if (falhou === 'not-allowed' || falhou === 'service-not-allowed') { balao('ia', 'O microfone está bloqueado. Libere nas configurações do navegador ou toque no teclado para digitar.'); return; }
      if (falhou === 'network' || falhou === 'language-not-supported') { ouvirGravando(); return; }
      balao('ia', 'Não ouvi nada. Toque de novo e fale perto do microfone.');
    };
    try { r.start(); } catch { ouvirGravando(); return; }
    estado('Ouvindo. Toque no microfone para enviar.', 'ouvindo-sem-nivel');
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
    estado('Ouvindo. Toque no microfone para enviar.', 'ouvindo');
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
      estado('');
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
    if (anexo) {
      pedido = { ...pedido, ...(anexo.planilha ? { planilha: anexo.planilha } : { arquivo: anexo.arquivo }) };
      if (conversa.querySelector('.vazio-assistente')) { desligarOrbe(); conversa.querySelector('.vazio-assistente').remove(); }
      conversa.append(el('div', { class: 'fala dono arquivo' }, icone('i-clipe'), anexo.nome));
      anexo = null; mostrarAnexo();
    }
    ocupado = true;
    estado('', 'ocupado');
    const pensando = el('div', { class: 'pensando', 'aria-label': 'Entendendo' }, el('i'), el('i'), el('i'));
    conversa.append(pensando);
    rolar();
    let r;
    try {
      const { data } = await banco.auth.getSession();
      const resposta = await fetch('/api/voz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
        body: JSON.stringify({ ...pedido, historico: historico.slice(-8) }),
      });
      if (!resposta.ok) throw Object.assign(new Error('http'), { status: resposta.status });
      r = await resposta.json();
    } catch (erro) {
      pensando.remove();
      balao('ia', ERROS[erro.status] ?? (erro.status ? 'A IA não respondeu agora. Tente de novo.' : 'Sem conexão. Confira a internet e tente de novo.'));
      ocupado = false;
      estado('');
      return;
    }
    pensando.remove();
    ocupado = false;
    estado('');
    if (foiAudio && r.ouvi) balao('dono', r.ouvi);
    historico.push({ papel: 'dono', texto: pedido.texto || r.ouvi || (pedido.planilha || pedido.arquivo ? 'Mandei um arquivo.' : '') },
      { papel: 'assistente', texto: r.tipo === 'proposta' ? `Proposta: ${r.resumo}. ${(r.linhas ?? []).slice(0, 6).join('; ')}` : r.fala });
    historico.splice(0, Math.max(0, historico.length - 12));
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
      r.linhas?.length && el('ul', { class: 'ticket-linhas' }, r.linhas.map((l) => el('li', {}, l))),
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
