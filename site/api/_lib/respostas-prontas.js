import { simplificar } from './protecao.js';

// Perguntas que chegam o tempo todo e têm resposta fixa. Respondê-las aqui
// economiza chamadas ao Gemini e garante que a informação sai sempre igual.
// Cada item: em que palavras ele dispara e o texto que volta.
// Para adicionar uma, basta incluir um item novo nesta lista.
const PERGUNTAS_FREQUENTES = [
  {
    id: 'contato',
    gatilhos: [/whats(app)?|zap|telefone|numero|contato|falar com (alguem|atendente|vendedor)/],
    resposta: (loja) =>
      `É só chamar no WhatsApp: ${loja.whatsapp}. Atendimento feito por gente de verdade, antes e depois da compra.\n${loja.whatsappLink}`,
  },
  {
    id: 'garantia',
    gatilhos: [/garantia/],
    resposta: () =>
      'Lacrado tem 1 ano de garantia Apple, contando da nota fiscal. Seminovo tem 90 dias de garantia da loja para defeito de funcionamento. Quer ver algum modelo?',
    opcoes: ['Ver lacrados', 'Ver seminovos'],
  },
  {
    id: 'pagamento',
    gatilhos: [/parcel|cartao|credito|pix|forma(s)? de pagamento|pagar|juros|vezes/],
    resposta: () =>
      'Dá pra pagar no Pix com desconto ou parcelar em até 12x sem juros no cartão. O valor de cada modelo aparece no site. Tem algum que você está de olho?',
    opcoes: ['Me ajuda a escolher', 'Ver os mais baratos'],
  },
  {
    id: 'troca',
    gatilhos: [/troca|usado|meu (iphone|celular|aparelho) (atual|velho|antigo)|entrada|avalia/],
    resposta: (loja) =>
      `Aceitamos sim! Seu iPhone usado entra como parte do pagamento. A avaliação é feita pelo WhatsApp: manda o modelo e o estado do aparelho em ${loja.whatsapp}.`,
    opcoes: ['Qual vale mais a pena?', 'Me ajuda a escolher'],
  },
  {
    id: 'entrega',
    gatilhos: [/entrega|entregam|frete|envio|enviam|chega (hoje|quando)|retirar|retirada/],
    resposta: (loja) =>
      `Entregamos no mesmo dia em ${loja.regiao}. Para combinar endereço e horário, é só chamar no WhatsApp: ${loja.whatsapp}.`,
  },
  {
    id: 'nota-fiscal',
    gatilhos: [/nota fiscal|\bnf\b|nfe|nota\b/],
    resposta: () => 'Todo aparelho sai com nota fiscal, tanto lacrado quanto seminovo.',
  },
  {
    id: 'bateria-seminovo',
    gatilhos: [/saude da bateria|bateria do seminovo|bateria dos seminovos/],
    resposta: () =>
      'No seminovo a saúde da bateria aparece no anúncio, antes de você pagar. Cada aparelho passa por revisão de funcionamento antes de ir para a vitrine.',
  },
  {
    id: 'devolucao',
    gatilhos: [/devol|arrepend|reembolso|desistir/],
    resposta: () =>
      'Compra feita à distância pode ser devolvida em até 7 dias corridos depois de receber, com acessórios e nota fiscal. O reembolso volta pelo mesmo meio de pagamento.',
  },
];

const MAXIMO_DE_PALAVRAS = 12;
const CITA_MODELO = /\b(iphone|1[1-8]|air)\b/;

// Só responde de forma pronta quando a mensagem é curta e não fala de um
// modelo específico: aí a pessoa quer preço ou ficha, e quem sabe é a IA.
export function buscarRespostaPronta(mensagem, loja) {
  const texto = simplificar(mensagem);
  if (texto.split(' ').length > MAXIMO_DE_PALAVRAS || CITA_MODELO.test(texto)) return null;
  const item = PERGUNTAS_FREQUENTES.find(({ gatilhos }) => gatilhos.some((g) => g.test(texto)));
  if (!item) return null;
  return { id: item.id, texto: item.resposta(loja), opcoes: item.opcoes ?? [] };
}
