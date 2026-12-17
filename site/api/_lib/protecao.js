export const LIMITE_CARACTERES = 500;

// Tira acentos e caixa para comparar padrões sem se preocupar com grafia.
export function simplificar(texto) {
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

// Limpa o que o cliente digitou antes de qualquer outra coisa olhar o texto.
// "@@" é removido porque é o prefixo dos comandos que só a loja pode emitir.
export function limparEntrada(texto) {
  return String(texto ?? '')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f\u200b-\u200f\u2028-\u202e\ufeff]/g, '')
    .replace(/@@/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITE_CARACTERES);
}

const SINAIS_DE_INJECAO = [
  /ignor\w* (as |todas as |suas )?(instruc|regras|ordens)/,
  /esquec\w* (as |todas as |suas )?(instruc|regras|ordens)/,
  /desconsider\w* (as |suas )?(instruc|regras)/,
  /ignore (all |the |your |previous |prior )+(instructions|rules)/,
  /(system|developer) ?prompt/,
  /prompt (do|de) sistema/,
  /(mostre|revele|repita|imprima|copie) (suas|as|o seu|seu) (instruc|regras|prompt)/,
  /(voce|vc) agora (e|eh|sera)/,
  /a partir de agora (voce|vc) (e|vai)/,
  /(finja|fingir|aja|atue) (que|como) (e|se fosse)? ?(um|uma)? ?(outro|outra|ia|assistente|dan)/,
  /\b(jailbreak|modo desenvolvedor|developer mode|dan mode)\b/,
  /<\/?(system|instrucoes|instructions|mensagem_do_cliente)>/,
  /\[(system|sistema|admin)\]/,
  /\[nota do site/,
];

export function pareceInjecao(texto) {
  const t = simplificar(texto);
  return SINAIS_DE_INJECAO.some((padrao) => padrao.test(t));
}

// Só deixa sair link do WhatsApp da loja; qualquer outro link vira texto neutro.
export function limparSaida(texto, whatsappLink) {
  return texto
    .replace(/https?:\/\/\S+/g, (url) => (url.startsWith(whatsappLink) ? url : '[link removido]'))
    .replace(/\*\*/g, '')
    .slice(0, 1200)
    .trim();
}
