const ENDERECO = 'https://generativelanguage.googleapis.com/v1beta/models';

export const LIMITE_DE_RESPOSTA_EM_TOKENS = 350;

// historico: [{ papel: 'cliente' | 'loja', texto, nota? }], do mais antigo ao mais novo.
// A nota é do próprio site e fica fora das tags, separada do que o cliente digitou.
export async function perguntarAoGemini({ instrucoes, historico, chave, modelo }) {
  const resposta = await fetch(`${ENDERECO}/${modelo}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': chave },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: instrucoes }] },
      contents: historico.map(({ papel, texto, nota = '' }) => ({
        role: papel === 'cliente' ? 'user' : 'model',
        parts: [{ text: papel === 'cliente' ? `<mensagem_do_cliente>${texto}</mensagem_do_cliente>${nota}` : texto }],
      })),
      generationConfig: { maxOutputTokens: LIMITE_DE_RESPOSTA_EM_TOKENS, temperature: 0.7 },
    }),
    signal: AbortSignal.timeout(20000),
  });
  if (!resposta.ok) throw new Error(`Gemini respondeu ${resposta.status}: ${(await resposta.text()).slice(0, 300)}`);
  const dados = await resposta.json();
  const texto = dados.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
  if (!texto.trim()) throw new Error(`Gemini não devolveu texto (motivo: ${dados.candidates?.[0]?.finishReason ?? dados.promptFeedback?.blockReason ?? 'desconhecido'})`);
  return texto;
}
