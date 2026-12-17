import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { dadosDaLoja, paraCatalogo } from '../api/_lib/catalogo.js';
import doArquivo from '../dados/loja.json' with { type: 'json' };

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const contexto = {};
const inicio = app.indexOf('const P=[');
vm.runInNewContext(`${app.slice(inicio, app.indexOf('\n];', inicio) + 3)}\nthis.P=P;`, contexto);

// Linhas no formato da API do Supabase, montadas a partir do catálogo do site.
const linhas = JSON.parse(JSON.stringify(contexto.P)).map((p) => ({
  id: p.id, nome: p.n, condicao: p.c, lancamento: !!p.novo, descricao: p.d, ficha: p.sp,
  precos: p.gb.map(([g, pix, cartao]) => ({ armazenamento_gb: g, pix: `${pix}.00`, cartao: `${cartao}.00` })).reverse(),
  cores: p.cores.map((c, ordem) => ({ nome: c[0], bateria: c[3] ?? null, vendido: false, ordem })),
}));

test('catálogo do banco tem o mesmo formato do loja.json', () => {
  assert.deepEqual(paraCatalogo(linhas), doArquivo.catalogo);
});

test('sem variáveis do banco usa o arquivo; com elas usa o banco, guarda por 15 s e sobrevive a falha', async () => {
  const fetchOriginal = globalThis.fetch;
  try {
    assert.equal(await dadosDaLoja(), doArquivo);

    process.env.SUPABASE_URL = 'https://exemplo.supabase.co';
    process.env.SUPABASE_CHAVE_PUBLICA = 'chave-publica';
    let consultas = 0;
    const maisBarato = structuredClone(linhas);
    maisBarato.find((l) => l.id === '17p').precos.find((p) => p.armazenamento_gb === 256).pix = '8999.00';
    globalThis.fetch = async (url, opcoes) => {
      consultas++;
      assert.ok(url.startsWith('https://exemplo.supabase.co/rest/v1/produtos'));
      assert.equal(opcoes.headers.apikey, 'chave-publica');
      return new Response(JSON.stringify(maisBarato), { status: 200 });
    };

    const t0 = 1_000_000;
    const dados = await dadosDaLoja(t0);
    assert.equal(dados.catalogo.find((m) => m.id === '17p').precos[0].pix, 8999);
    assert.equal(dados.loja, doArquivo.loja);

    await dadosDaLoja(t0 + 10_000);
    assert.equal(consultas, 1, 'dentro de 15 s não consulta de novo');

    globalThis.fetch = async () => new Response('fora do ar', { status: 503 });
    const depoisDaFalha = await dadosDaLoja(t0 + 20_000);
    assert.equal(depoisDaFalha, dados, 'banco fora do ar: segue com o último catálogo bom');
  } finally {
    globalThis.fetch = fetchOriginal;
    delete process.env.SUPABASE_URL;
    delete process.env.SUPABASE_CHAVE_PUBLICA;
  }
});
