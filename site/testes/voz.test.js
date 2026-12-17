import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validarComando, montarInstrucoesDeVoz, FERRAMENTAS } from '../api/_lib/comandos-de-voz.js';

const catalogo = [
  { id: '17p', nome: 'iPhone 17 Pro', condicao: 'lacrado', visivel: true,
    precos: [{ armazenamento_gb: 256, pix: '9499.00', cartao: '10499.00' }, { armazenamento_gb: 512, pix: '10999.00', cartao: '12199.00' }],
    cores: [{ id: 1, nome: 'Laranja-cósmico', bateria: null, vendido: false }] },
  { id: '16', nome: 'iPhone 16', condicao: 'seminovo', visivel: true,
    precos: [{ armazenamento_gb: 128, pix: '4199.00', cartao: '4699.00' }],
    cores: [{ id: 7, nome: 'Rosa', bateria: 96, vendido: false }, { id: 8, nome: 'Preto', bateria: 94, vendido: true }] },
];
const promocoes = [{ id: 3, titulo: 'Relâmpago', produto_id: '16', armazenamento_gb: 128, preco_pix: '3999.00' }];
const espacos = (t) => t.replace(/\s/g, ' ');

test('alterar preço: cartão cai na mesma proporção e a proposta descreve antes e depois', () => {
  const p = validarComando({ name: 'alterar_preco', args: { ouvi: 'baixa o 17 pro 256 pra 8999', produto_id: '17p', armazenamento_gb: 256, pix: 8999 } }, catalogo, promocoes);
  assert.equal(p.tipo, 'proposta');
  assert.deepEqual(p.dados, { produto_id: '17p', armazenamento_gb: 256, pix: 8999, cartao: 9946 });
  assert.equal(espacos(p.resumo), 'iPhone 17 Pro 256 GB: Pix R$ 9.499 → R$ 8.999, cartão R$ 10.499 → R$ 9.946');
  assert.equal(p.grande, false);
  assert.equal(p.ouvi, 'baixa o 17 pro 256 pra 8999');
});

test('mudança acima de 30% é marcada como grande (zero a menos)', () => {
  const p = validarComando({ name: 'alterar_preco', args: { produto_id: '17p', armazenamento_gb: 256, pix: 949 } }, catalogo, promocoes);
  assert.equal(p.grande, true);
});

test('modelo ou armazenamento inventado vira pergunta, nunca proposta', () => {
  assert.equal(validarComando({ name: 'alterar_preco', args: { produto_id: '15pm', armazenamento_gb: 256, pix: 5000 } }, catalogo, promocoes).tipo, 'resposta');
  assert.equal(validarComando({ name: 'alterar_preco', args: { produto_id: '17p', armazenamento_gb: 128, pix: 5000 } }, catalogo, promocoes).tipo, 'resposta');
  assert.equal(validarComando({ name: 'alterar_preco', args: { produto_id: '17p', armazenamento_gb: 256, pix: -1 } }, catalogo, promocoes).tipo, 'resposta');
  assert.equal(validarComando({ name: 'apagar_tudo', args: {} }, catalogo, promocoes).tipo, 'resposta');
  assert.equal(validarComando(null, catalogo, promocoes).tipo, 'resposta');
});

test('marcar vendido e pedido repetido', () => {
  const p = validarComando({ name: 'marcar_vendido', args: { unidade_id: 7, vendido: true } }, catalogo, promocoes);
  assert.deepEqual(p.dados, { cor_id: 7, vendido: true });
  assert.equal(p.resumo, 'iPhone 16 Rosa (bateria 96%): vendido, sai do site');
  const repetido = validarComando({ name: 'marcar_vendido', args: { unidade_id: 8, vendido: true } }, catalogo, promocoes);
  assert.equal(repetido.tipo, 'resposta');
  assert.match(repetido.fala, /já está como vendido/);
});

test('promoção: precisa ser menor que o preço de hoje; "só hoje" termina 23:59 em Brasília', () => {
  const agora = Date.parse('2026-12-17T18:00:00Z'); // 15h em Brasília
  const cara = validarComando({ name: 'criar_promocao', args: { produto_id: '17p', armazenamento_gb: 256, preco_pix: 9999 } }, catalogo, promocoes, agora);
  assert.equal(cara.tipo, 'resposta');

  const hoje = validarComando({ name: 'criar_promocao', args: { produto_id: '17p', armazenamento_gb: 256, preco_pix: 8999, ate_fim_do_dia: true } }, catalogo, promocoes, agora);
  assert.equal(hoje.dados.fim, '2026-12-18T02:59:00.000Z');
  assert.equal(espacos(hoje.dados.texto), 'iPhone 17 Pro 256 GB por R$ 8.999 no Pix');

  const semPrazo = validarComando({ name: 'criar_promocao', args: { produto_id: '17p', armazenamento_gb: 256, preco_pix: 8999 } }, catalogo, promocoes, agora);
  assert.equal(Date.parse(semPrazo.dados.fim) - agora, 3 * 3600_000, 'sem prazo falado, dura 3 horas');
});

test('encerrar promoção só se ela existe', () => {
  assert.deepEqual(validarComando({ name: 'encerrar_promocao', args: { promocao_id: 3 } }, catalogo, promocoes).dados, { promocao_id: 3 });
  assert.equal(validarComando({ name: 'encerrar_promocao', args: { promocao_id: 99 } }, catalogo, promocoes).tipo, 'resposta');
});

test('instruções listam ids, unidades e promoções; toda ferramenta pede a transcrição', () => {
  const texto = montarInstrucoesDeVoz(catalogo, promocoes);
  assert.match(texto, /\[17p\] iPhone 17 Pro/);
  assert.match(texto, /#7 Rosa bateria 96%/);
  assert.match(texto, /#8 Preto bateria 94% \(vendido\)/);
  assert.match(texto, /#3 16 128 GB/);
  for (const f of FERRAMENTAS) assert.ok(f.parameters.required.includes('ouvi'), f.name);
});

import handler from '../api/voz.js';

function chamar({ origem = 'https://lca-store-painel.vercel.app', token = 'tok', corpo = { texto: 'baixa o 17 pro 256 pra 8999' } } = {}) {
  return new Promise((resolve) => {
    const res = {
      statusCode: 200, setHeader() {},
      status(c) { this.statusCode = c; return this; },
      json(d) { resolve({ status: this.statusCode, dados: d }); return this; },
    };
    handler({ method: 'POST', headers: { origin: origem, authorization: token ? `Bearer ${token}` : undefined }, body: corpo }, res);
  });
}

function bancoFalso({ admin = true, chamadaDoGemini } = {}) {
  const pedidos = [];
  globalThis.fetch = async (url, opcoes) => {
    pedidos.push({ url, opcoes });
    const json = (d, status = 200) => new Response(JSON.stringify(d), { status });
    if (url.endsWith('/auth/v1/user')) return opcoes.headers.Authorization === 'Bearer tok' ? json({ id: 'u1' }) : json({}, 401);
    if (url.includes('/rest/v1/admins')) return json(admin ? [{ usuario: 'u1' }] : []);
    if (url.includes('/rest/v1/produtos')) return json(catalogo.map((p) => ({ ...p, cores: p.cores.map((c, ordem) => ({ ...c, ordem })) })));
    if (url.includes('/rest/v1/promocoes')) return json(promocoes);
    if (url.includes('generativelanguage')) return json({ candidates: [{ content: { parts: [{ functionCall: chamadaDoGemini }] } }] });
    return json({}, 404);
  };
  return pedidos;
}

test('rota de voz: origem, login e admin', async () => {
  const original = globalThis.fetch;
  Object.assign(process.env, { SUPABASE_URL: 'https://b.supabase.co', SUPABASE_CHAVE_PUBLICA: 'pub', GEMINI_API_KEY: 'g' });
  try {
    bancoFalso();
    assert.equal((await chamar({ origem: 'https://lca-store.vercel.app' })).status, 403, 'só o painel chama');
    assert.equal((await chamar({ token: null })).status, 401);
    assert.equal((await chamar({ token: 'outro' })).status, 401, 'token inválido');
    bancoFalso({ admin: false });
    assert.equal((await chamar()).status, 401, 'logado mas não é admin');
  } finally {
    globalThis.fetch = original;
    for (const k of ['SUPABASE_URL', 'SUPABASE_CHAVE_PUBLICA', 'GEMINI_API_KEY']) delete process.env[k];
  }
});

test('rota de voz: áudio vai ao Gemini com ferramentas obrigatórias e volta proposta conferida', async () => {
  const original = globalThis.fetch;
  Object.assign(process.env, { SUPABASE_URL: 'https://b.supabase.co', SUPABASE_CHAVE_PUBLICA: 'pub', GEMINI_API_KEY: 'g' });
  try {
    const pedidos = bancoFalso({ chamadaDoGemini: { name: 'alterar_preco', args: { ouvi: 'baixa o 17 pro', produto_id: '17p', armazenamento_gb: 256, pix: 8999 } } });
    const r = await chamar({ corpo: { audio: 'UklGR'.padEnd(2000, 'A') } });
    assert.equal(r.status, 200);
    assert.equal(r.dados.acao, 'alterar_preco');
    assert.equal(r.dados.dados.pix, 8999);
    const ida = JSON.parse(pedidos.find((p) => p.url.includes('generativelanguage')).opcoes.body);
    assert.equal(ida.contents[0].parts[0].inlineData.mimeType, 'audio/wav');
    assert.equal(ida.toolConfig.functionCallingConfig.mode, 'ANY');
    assert.match(ida.systemInstruction.parts[0].text, /\[17p\] iPhone 17 Pro/);
    assert.equal((await chamar({ corpo: { audio: 123 } })).status, 400);
  } finally {
    globalThis.fetch = original;
    for (const k of ['SUPABASE_URL', 'SUPABASE_CHAVE_PUBLICA', 'GEMINI_API_KEY']) delete process.env[k];
  }
});

import { gerarConteudo } from '../api/_lib/gemini.js';

test('modelo que não aceita ajuste de raciocínio: repete sem ele', async () => {
  const original = globalThis.fetch;
  const corpos = [];
  globalThis.fetch = async (_url, opcoes) => {
    const corpo = JSON.parse(opcoes.body);
    corpos.push(corpo);
    if (corpo.generationConfig.thinkingConfig) return new Response('{"error":{"message":"thinking_level is not supported"}}', { status: 400 });
    return new Response('{"candidates":[]}', { status: 200 });
  };
  try {
    await gerarConteudo({ chave: 'k', modelo: 'm', corpo: { generationConfig: { temperature: 0.1, thinkingConfig: { thinkingLevel: 'minimal' } } } });
    assert.equal(corpos.length, 2);
    assert.deepEqual(corpos[1].generationConfig, { temperature: 0.1 });
  } finally {
    globalThis.fetch = original;
  }
});
