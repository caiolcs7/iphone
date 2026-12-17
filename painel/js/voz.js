// Assistente de voz do painel: o dono fala, o servidor entende e devolve uma proposta,
// o dono confirma num toque e só então o banco muda (marcado como "voz" no histórico).
import { abrirMicrofone, paraWavBase64, falar, DURACAO_MAXIMA_MS } from './audio.js';
import { planoDeDesfazer } from './regras.js';

const EXEMPLOS = [
  'Baixa o 17 Pro de 256 pra 8.999',
  'Vendi o iPhone 16 rosa',
  'Relâmpago no Air de 256 por 7.499 até o fim do dia',
  'Encerra a promoção do Air',
  'Quanto tá o 16 Pro Max?',
];

const ERROS = {
  401: 'Sua sessão terminou. Entre de novo no painel.',
  413: 'O áudio ficou longo demais. Fale um pedido curto.',
  429: 'Muitos pedidos seguidos. Espere alguns minutos.',
  503: 'O assistente de voz ainda não foi ligado no servidor.',
};

const MICROFONE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15a3.5 3.5 0 0 0 3.5-3.5v-6a3.5 3.5 0 1 0-7 0v6A3.5 3.5 0 0 0 12 15Zm6-3.5a.9.9 0 1 0-1.8 0 4.2 4.2 0 0 1-8.4 0 .9.9 0 1 0-1.8 0 6 6 0 0 0 5.1 5.93V20H8.6a.9.9 0 1 0 0 1.8h6.8a.9.9 0 1 0 0-1.8h-2.5v-2.57A6 6 0 0 0 18 11.5Z"/></svg>';

export function ligarVoz({ banco, el, avisar, mensagemDeErro }) {
  const $ = (id) => document.getElementById(id);
  const dialogo = $('voz');
  const corpo = $('vozCorpo');
  let gravacao = null;
  let animacao = 0;
  let limite = 0;

  $('botaoVoz').hidden = false;
  $('botaoVoz').addEventListener('click', () => { inicio(); dialogo.showModal(); });
  $('vozFechar').addEventListener('click', () => dialogo.close());
  dialogo.addEventListener('close', () => { cancelarGravacao(); window.speechSynthesis?.cancel(); });
  $('vozDigitar').addEventListener('submit', (e) => {
    e.preventDefault();
    const texto = $('vozTexto').value.trim();
    if (!texto) return;
    $('vozTexto').value = '';
    entender({ texto });
  });

  const mostrar = (...filhos) => corpo.replaceChildren(...filhos.flat().filter(Boolean));

  function botaoMicrofone(gravando) {
    const b = el('button', { class: `microfone${gravando ? ' gravando' : ''}`, 'aria-label': gravando ? 'Parar e enviar' : 'Começar a falar' });
    b.innerHTML = MICROFONE; // SVG fixo do próprio painel, sem dado externo
    b.addEventListener('click', gravando ? enviarGravacao : gravar);
    return b;
  }

  function inicio(dica = 'Toque e fale o que você quer mudar.') {
    mostrar(botaoMicrofone(false), el('p', { class: 'voz-dica' }, dica),
      el('ul', { class: 'voz-exemplos', 'aria-label': 'Exemplos' }, EXEMPLOS.map((t) => el('li', {}, t))));
  }

  async function gravar() {
    try {
      gravacao = await abrirMicrofone();
    } catch (erro) {
      inicio(erro.name === 'NotAllowedError'
        ? 'O microfone está bloqueado. Libere nas configurações do navegador ou digite o pedido abaixo.'
        : 'Não consegui usar o microfone. Digite o pedido abaixo.');
      return;
    }
    const inicioEm = Date.now();
    const tempo = el('p', { class: 'voz-dica num' }, 'Ouvindo… toque para enviar');
    const botao = botaoMicrofone(true);
    mostrar(botao, tempo);
    const quadro = () => {
      if (!gravacao) return;
      botao.style.setProperty('--nivel', gravacao.volume().toFixed(2));
      tempo.textContent = `Ouvindo… ${Math.floor((Date.now() - inicioEm) / 1000)} s · toque para enviar`;
      animacao = requestAnimationFrame(quadro);
    };
    quadro();
    limite = setTimeout(enviarGravacao, DURACAO_MAXIMA_MS);
  }

  function cancelarGravacao() {
    cancelAnimationFrame(animacao);
    clearTimeout(limite);
    gravacao?.parar();
    gravacao = null;
  }

  async function enviarGravacao() {
    if (!gravacao) return;
    const atual = gravacao;
    gravacao = null;
    cancelAnimationFrame(animacao);
    clearTimeout(limite);
    mostrar(el('div', { class: 'carregando', role: 'progressbar', 'aria-label': 'Entendendo' }), el('p', { class: 'voz-dica' }, 'Entendendo…'));
    try {
      const { base64, segundos } = await paraWavBase64(await atual.parar());
      if (segundos < 0.6) { inicio('Não deu para ouvir. Segure um pouco mais e fale perto do microfone.'); return; }
      entender({ audio: base64 });
    } catch {
      inicio('Não consegui ler o áudio. Tente de novo ou digite o pedido abaixo.');
    }
  }

  async function entender(pedido) {
    mostrar(el('div', { class: 'carregando', role: 'progressbar', 'aria-label': 'Entendendo' }), el('p', { class: 'voz-dica' }, 'Entendendo…'));
    const { data } = await banco.auth.getSession();
    let resposta;
    try {
      resposta = await fetch('/api/voz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${data.session?.access_token ?? ''}` },
        body: JSON.stringify(pedido),
      });
    } catch {
      inicio('Sem conexão. Confira a internet e tente de novo.');
      return;
    }
    if (!resposta.ok) { inicio(ERROS[resposta.status] ?? 'A IA não respondeu agora. Tente de novo.'); return; }
    const r = await resposta.json();
    const ouvido = r.ouvi && el('p', { class: 'ouvido' }, 'Você disse: ', el('q', {}, r.ouvi));
    falar(r.fala);
    if (r.tipo !== 'proposta') {
      mostrar(ouvido, el('p', { class: 'proposta' }, el('b', {}, r.fala)), botaoMicrofone(false));
      return;
    }
    mostrarProposta(r, ouvido);
  }

  function mostrarProposta(r, ouvido) {
    let segundaVez = false;
    const confirmar = el('button', { class: 'botao principal' }, 'Confirmar');
    confirmar.addEventListener('click', async () => {
      if (r.grande && !segundaVez) {
        segundaVez = true;
        confirmar.textContent = 'Sim, tenho certeza';
        falar('Mudança grande. Toque de novo para confirmar.');
        return;
      }
      confirmar.disabled = true;
      await aplicar(r);
    });
    mostrar(ouvido,
      el('div', { class: `proposta${r.grande ? ' grande' : ''}` },
        el('b', {}, r.resumo),
        r.grande && el('p', { class: 'alerta' }, 'Mudança acima de 30%. Confira os valores.'),
        el('div', { class: 'voz-acoes' },
          el('button', { class: 'botao', onclick: () => { window.speechSynthesis?.cancel(); inicio('Cancelado. Nada foi mudado.'); } }, 'Cancelar'),
          confirmar)));
  }

  // Grava pelo banco (função aplicar_por_voz) e guarda o que mudou para o botão Desfazer.
  async function aplicar(r) {
    const ultima = await banco.from('alteracoes').select('id').order('id', { ascending: false }).limit(1);
    const desde = ultima.data?.[0]?.id ?? 0;
    const { error } = await banco.rpc('aplicar_por_voz', { acao: r.acao, dados: r.dados });
    if (error) { avisar(mensagemDeErro(error), 'erro'); inicio('Não deu certo. Nada foi mudado.'); return; }
    const feitas = (await banco.from('alteracoes').select('*').eq('origem', 'voz').gt('id', desde).order('id', { ascending: false })).data ?? [];
    falar('Pronto. Já está no site.');
    const desfazer = el('button', { class: 'botao', onclick: async () => {
      desfazer.disabled = true;
      for (const a of feitas) {
        const plano = planoDeDesfazer(a);
        if (!plano) continue;
        const t = banco.from(plano.tabela);
        const { error: e } = await (plano.tipo === 'atualizar' ? t.update(plano.valores).match(plano.filtro)
          : plano.tipo === 'apagar' ? t.delete().match(plano.filtro) : t.insert(plano.valores));
        if (e) { avisar(mensagemDeErro(e), 'erro'); return; }
      }
      falar('Desfeito.');
      inicio('Desfeito. O site voltou ao que era.');
    } }, 'Desfazer');
    mostrar(el('div', { class: 'proposta' }, el('b', {}, 'Pronto. Já está no site.'), el('span', { class: 'voz-dica' }, r.resumo)),
      el('div', { class: 'voz-acoes' }, desfazer, el('button', { class: 'botao principal', onclick: () => inicio() }, 'Falar outro pedido')));
  }
}
