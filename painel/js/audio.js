// Gravação do microfone. Cada navegador grava num formato (WebM no Chrome, MP4 no Safari),
// então o áudio é convertido para WAV mono de 16 kHz, que o Gemini aceita sempre.

const TAXA = 16000;
export const DURACAO_MAXIMA_MS = 25_000;

export async function abrirMicrofone() {
  const fluxo = await navigator.mediaDevices.getUserMedia({
    audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const contexto = new AudioContext();
  const analisador = contexto.createAnalyser();
  analisador.fftSize = 512;
  contexto.createMediaStreamSource(fluxo).connect(analisador);
  const amostras = new Uint8Array(analisador.fftSize);

  const pedacos = [];
  const gravador = new MediaRecorder(fluxo);
  gravador.ondataavailable = (e) => { if (e.data.size) pedacos.push(e.data); };
  gravador.start();

  return {
    // 0 a 1, para a animação do botão acompanhar a voz
    volume() {
      analisador.getByteTimeDomainData(amostras);
      let soma = 0;
      for (const v of amostras) soma += ((v - 128) / 128) ** 2;
      return Math.min(1, Math.sqrt(soma / amostras.length) * 4);
    },
    parar() {
      return new Promise((pronto) => {
        gravador.onstop = () => {
          fluxo.getTracks().forEach((t) => t.stop());
          contexto.close();
          pronto(new Blob(pedacos, { type: gravador.mimeType }));
        };
        gravador.state === 'inactive' ? gravador.onstop() : gravador.stop();
      });
    },
  };
}

export async function paraWavBase64(blob) {
  const decodificador = new AudioContext();
  const original = await decodificador.decodeAudioData(await blob.arrayBuffer());
  decodificador.close();
  const offline = new OfflineAudioContext(1, Math.ceil(original.duration * TAXA), TAXA);
  const fonte = offline.createBufferSource();
  fonte.buffer = original;
  fonte.connect(offline.destination);
  fonte.start();
  const pcm = (await offline.startRendering()).getChannelData(0);
  return { base64: bytesParaBase64(wav(pcm)), segundos: original.duration };
}

function wav(pcm) {
  const dados = new DataView(new ArrayBuffer(44 + pcm.length * 2));
  const texto = (pos, s) => [...s].forEach((c, i) => dados.setUint8(pos + i, c.charCodeAt(0)));
  texto(0, 'RIFF'); dados.setUint32(4, 36 + pcm.length * 2, true); texto(8, 'WAVE');
  texto(12, 'fmt '); dados.setUint32(16, 16, true); dados.setUint16(20, 1, true); dados.setUint16(22, 1, true);
  dados.setUint32(24, TAXA, true); dados.setUint32(28, TAXA * 2, true); dados.setUint16(32, 2, true); dados.setUint16(34, 16, true);
  texto(36, 'data'); dados.setUint32(40, pcm.length * 2, true);
  pcm.forEach((v, i) => dados.setInt16(44 + i * 2, Math.max(-1, Math.min(1, v)) * 0x7fff, true));
  return new Uint8Array(dados.buffer);
}

function bytesParaBase64(bytes) {
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binario += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binario);
}

// Resposta falada com a voz em português do aparelho, quando existir.
export function falar(texto) {
  if (!('speechSynthesis' in window) || !texto) return;
  speechSynthesis.cancel();
  const fala = new SpeechSynthesisUtterance(texto.replace(/→/g, 'para'));
  fala.lang = 'pt-BR';
  fala.voice = speechSynthesis.getVoices().find((v) => v.lang === 'pt-BR') ?? null;
  fala.rate = 1.05;
  speechSynthesis.speak(fala);
}
