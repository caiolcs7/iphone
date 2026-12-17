const ENDERECO = 'https://generativelanguage.googleapis.com/v1beta/models';

export const LIMITE_DE_RESPOSTA_EM_TOKENS = 350;

// O Gemini às vezes responde 503 ("alta demanda") ou 429 por alguns segundos.
// Nesses casos vale tentar de novo antes de mostrar erro ao cliente.
const ERROS_PASSAGEIROS = new Set([429, 500, 503]);
const ESPERAS_EM_MS = [700, 1800];

const esperar = (ms) => new Promise((pronto) => setTimeout(pronto, ms));

// Chamada crua ao generateContent, com as novas tentativas. Devolve o JSON da resposta.
export async function gerarConteudo({ corpo, chave, modelo, limiteEmMs = 15000 }) {
  for (let tentativa = 0; ; tentativa++) {
    const resposta = await postar({ corpo, chave, modelo, limiteEmMs });
    if (resposta.ok) return resposta.json();
    const erro = await resposta.text();
    // Modelo que não aceita ajuste de raciocínio: repete a chamada sem ele.
    if (resposta.status === 400 && corpo.generationConfig?.thinkingConfig && /thinking/i.test(erro)) {
      const { thinkingConfig, ...resto } = corpo.generationConfig;
      corpo = { ...corpo, generationConfig: resto };
      tentativa--;
      continue;
    }
    if (!ERROS_PASSAGEIROS.has(resposta.status) || tentativa === ESPERAS_EM_MS.length) {
      throw new Error(`Gemini respondeu ${resposta.status}: ${erro.slice(0, 300)}`);
    }
    await esperar(ESPERAS_EM_MS[tentativa]);
  }
}

function postar({ corpo, chave, modelo, limiteEmMs }) {
  return fetch(`${ENDERECO}/${modelo}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave },
    body: JSON.stringify(corpo),
    signal: AbortSignal.timeout(limiteEmMs),
  });
}

// historico: [{ papel: 'cliente' | 'loja', texto, nota? }], do mais antigo ao mais novo.
// A nota é do próprio site e fica fora das tags, separada do que o cliente digitou.
export async function perguntarAoGemini({ instrucoes, historico, chave, modelo }) {
  const dados = await gerarConteudo({
    chave,
    modelo,
    corpo: {
      systemInstruction: { parts: [{ text: instrucoes }] },
      contents: historico.map(({ papel, texto, nota = '' }) => ({
        role: papel === 'cliente' ? 'user' : 'model',
        parts: [{ text: papel === 'cliente' ? `<mensagem_do_cliente>${texto}</mensagem_do_cliente>${nota}` : texto }],
      })),
      generationConfig: { maxOutputTokens: LIMITE_DE_RESPOSTA_EM_TOKENS, temperature: 0.7 },
    },
  });
  const texto = dados.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!texto.trim()) throw new Error(`Gemini não devolveu texto (motivo: ${dados.candidates?.[0]?.finishReason ?? dados.promptFeedback?.blockReason ?? 'desconhecido'})`);
  return texto;
}
