import { createHmac, timingSafeEqual } from 'node:crypto';

// As falas da loja voltam do navegador a cada mensagem, junto com o histórico.
// Para ninguém inventar uma "fala da loja" com ordens falsas, cada resposta sai
// assinada e só é aceita de volta se a assinatura bater.
function segredo() {
  return process.env.CHAT_SEGREDO || process.env.GEMINI_API_KEY || 'segredo-local-de-desenvolvimento';
}

export function assinar(texto) {
  return createHmac('sha256', segredo()).update(texto).digest('base64url');
}

export function assinaturaValida(texto, assinatura) {
  if (typeof assinatura !== 'string') return false;
  const esperada = Buffer.from(assinar(texto));
  const recebida = Buffer.from(assinatura);
  return esperada.length === recebida.length && timingSafeEqual(esperada, recebida);
}
