// O catálogo que vem do banco precisa virar exatamente o formato da vitrine,
// senão o site mostra uma coisa na primeira pintura e outra quando o banco responde.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const app = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const banco = readFileSync(new URL('../js/banco.js', import.meta.url), 'utf8');

const contexto = {};
const inicio = app.indexOf('const P=[');
vm.runInNewContext(`${app.slice(inicio, app.indexOf('\n];', inicio) + 3)}\n${banco}\nthis.P=P;this.Banco=Banco;`, contexto);
const { P: embutido, Banco } = contexto;

// Monta a linha como o PostgREST devolve: números com casas decimais e listas fora de ordem.
function comoNoBanco(p) {
  return {
    id: p.id, linha: p.ln, nome: p.n, condicao: p.c, lancamento: !!p.novo, descricao: p.d,
    tamanho: p.sz, notas_quiz: p.a, ficha: p.sp,
    precos: p.gb.map(([g, pix, cartao]) => ({ armazenamento_gb: g, pix: pix.toFixed(2), cartao: cartao.toFixed(2) })).reverse(),
    cores: p.cores.map((c, ordem) => ({ nome: c[0], hex: c[1], fotos: c[2], bateria: c[3] ?? null, vendido: false, ordem })).reverse(),
  };
}

const semReferencias = (x) => JSON.parse(JSON.stringify(x));

test('cada modelo do banco vira o mesmo objeto do catálogo embutido', () => {
  for (const p of embutido) {
    assert.deepEqual(semReferencias(Banco.paraVitrine(comoNoBanco(p))), semReferencias(p), p.id);
  }
});

test('unidade vendida some da vitrine', () => {
  const linha = comoNoBanco(embutido.find((p) => p.id === '16'));
  linha.cores.find((c) => c.nome === 'Rosa').vendido = true;
  assert.deepEqual(semReferencias(Banco.paraVitrine(linha).cores.map((c) => c[0])), ['Ultramarino', 'Preto']);
});

test('modelo sem unidade ou sem preço não aparece', () => {
  const semUnidade = comoNoBanco(embutido.find((p) => p.id === '16p'));
  semUnidade.cores.forEach((c) => { c.vendido = true; });
  assert.equal(Banco.paraVitrine(semUnidade), null);

  const semPreco = comoNoBanco(embutido.find((p) => p.id === '13'));
  semPreco.precos = [];
  assert.equal(Banco.paraVitrine(semPreco), null);
});
