import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sessaoExpirada, INATIVIDADE_MAXIMA_MS, mudancaGrande, lerPreco, textoLimpo, idDoModelo,
  textoDaFicha, fichaDoTexto, miniaturaDe, caminhoNoBucket,
  entradaDoHistorico, agruparHistorico, filtrarHistorico, rotuloDoDia, haQuanto,
} from '../js/regras.js';

test('sessão expira só depois de 2 dias sem uso', () => {
  const agora = 10 * INATIVIDADE_MAXIMA_MS;
  assert.equal(sessaoExpirada(agora - INATIVIDADE_MAXIMA_MS + 1000, agora), false);
  assert.equal(sessaoExpirada(agora - INATIVIDADE_MAXIMA_MS - 1000, agora), true);
  assert.equal(sessaoExpirada(NaN, agora), true, 'sem registro de uso, pede login de novo');
});

test('mudança de preço acima de 30% pede confirmação', () => {
  assert.equal(mudancaGrande(9499, 8999), false);
  assert.equal(mudancaGrande(9499, 949), true, 'zero a menos');
  assert.equal(mudancaGrande(9499, 94990), true, 'zero a mais');
  assert.equal(mudancaGrande(undefined, 5000), false, 'preço novo não compara');
});

test('preço digitado em qualquer formato brasileiro', () => {
  assert.equal(lerPreco('9.499'), 9499);
  assert.equal(lerPreco('R$ 9.499,90'), 9499.9);
  assert.equal(lerPreco('9499.5'), 9499.5);
  assert.equal(lerPreco('12.649'), 12649);
  assert.ok(Number.isNaN(lerPreco('abc')));
});

test('texto com < ou > é recusado', () => {
  assert.equal(textoLimpo('iPhone 17 Pro'), true);
  assert.equal(textoLimpo('<script>'), false);
});

test('id do modelo nasce do nome e não repete', () => {
  assert.equal(idDoModelo('iPhone 17 Pro Max'), '17pm');
  assert.equal(idDoModelo('iPhone 16e'), '16e');
  assert.equal(idDoModelo('iPhone 15 Pro', ['15p']), '15p-2');
});

test('ficha técnica vai e volta como texto', () => {
  const ficha = [['Tela', '6,3" OLED'], ['Chip', 'A19 Pro: rápido']];
  assert.deepEqual(fichaDoTexto(textoDaFicha(ficha)), ficha);
  assert.deepEqual(fichaDoTexto('linha sem dois pontos\n\n'), [['Extra', 'linha sem dois pontos']]);
});

test('fotos do bucket: miniatura e caminho para apagar', () => {
  const base = 'https://abc.supabase.co';
  const url = `${base}/storage/v1/object/public/fotos/17p/x.webp`;
  assert.equal(miniaturaDe(url), `${base}/storage/v1/object/public/fotos/17p/x-t.webp`);
  assert.equal(caminhoNoBucket(url, base), '17p/x.webp');
  assert.equal(caminhoNoBucket('https://outro.com/fotos/x.webp', base), null);
});

const modelo = (id) => ({ '17p': { nome: 'iPhone 17 Pro', condicao: 'lacrado' }, '16': { nome: 'iPhone 16', condicao: 'seminovo' } })[id];
const espacos = (t) => t?.replace(/\s/g, ' ');

test('histórico: preço vira "Preço baixou" com de/para', () => {
  const e = entradaDoHistorico({ id: 1, tabela: 'precos', acao: 'UPDATE', origem: 'voz', criada_em: '2026-12-17T18:05:00Z',
    antes: { produto_id: '17p', armazenamento_gb: 256, pix: 9499, cartao: 10499 },
    depois: { produto_id: '17p', armazenamento_gb: 256, pix: 8999, cartao: 9946 } }, modelo);
  assert.equal(e.tipo, 'preco');
  assert.equal(e.alvo, 'iPhone 17 Pro 256 GB');
  assert.equal(e.acao, 'Preço baixou');
  assert.deepEqual(e.mudancas.map((m) => [m.rotulo, espacos(m.de), espacos(m.para)]), [['Pix', 'R$ 9.499', 'R$ 8.999'], ['Cartão', 'R$ 10.499', 'R$ 9.946']]);
  assert.equal(e.desfeita, false);
});

test('histórico: unidade de seminovo, vendido, fotos e promoção encerrada', () => {
  const rosa = { produto_id: '16', nome: 'Rosa', fotos: ['a'], vendido: false, bateria: 96 };
  const vendido = entradaDoHistorico({ tabela: 'cores', acao: 'UPDATE', antes: rosa, depois: { ...rosa, vendido: true }, criada_em: 0 }, modelo);
  assert.deepEqual([vendido.tipo, vendido.alvo, vendido.acao], ['estoque', 'iPhone 16, Rosa', 'Vendido']);
  assert.equal(entradaDoHistorico({ tabela: 'cores', acao: 'INSERT', depois: rosa, criada_em: 0 }, modelo).acao, 'Unidade adicionada');
  assert.equal(entradaDoHistorico({ tabela: 'cores', acao: 'UPDATE', antes: rosa, depois: { ...rosa, fotos: ['a', 'b', 'c'] }, criada_em: 0 }, modelo).acao, '2 fotos adicionadas');
  const promo = { produto_id: '17p', armazenamento_gb: 256, titulo: 'X', ativa: true };
  assert.equal(entradaDoHistorico({ tabela: 'promocoes', acao: 'UPDATE', antes: promo, depois: { ...promo, ativa: false }, criada_em: 0 }, modelo).acao, 'Promoção encerrada');
  assert.equal(entradaDoHistorico({ tabela: 'precos', acao: 'UPDATE', antes: {}, depois: {}, criada_em: 0, desfeita_em: '2026-12-17' }, modelo).desfeita, true);
});

test('histórico: dias e lotes', () => {
  const agora = new Date(2026, 11, 17, 15, 0).getTime();
  const e = (min, alvo, tipo = 'preco', origem = 'painel') => ({ alvo, tipo, origem, acao: 'x', quando: new Date(agora - min * 60_000), modelo: alvo.replace(/ \d+ (GB|TB)$/, '').split(',')[0] });
  const dias = agruparHistorico([
    e(1, 'iPhone 17 Pro 256 GB'), e(2, 'iPhone 17 Pro 512 GB'), e(3, 'iPhone 17 Pro 1 TB'),
    e(10, 'iPhone 16, Rosa', 'estoque'), e(60 * 24, 'iPhone Air 256 GB'),
  ], agora);
  assert.deepEqual(dias.map((d) => d.rotulo), ['Hoje', 'Ontem']);
  assert.deepEqual(dias[0].lotes.map((l) => l.itens.length), [3, 1], 'os 3 preços do 17 Pro viram um lote');
  assert.equal(rotuloDoDia(new Date(2026, 11, 15), agora), 'Terça-feira, 15 de dezembro');
  assert.equal(haQuanto(agora - 20_000, agora), 'agora');
  assert.equal(haQuanto(agora - 5 * 60_000, agora), 'há 5 min');
});

test('histórico: filtros e busca', () => {
  const lista = [{ tipo: 'preco', origem: 'voz', alvo: 'iPhone 17 Pro', acao: 'Preço baixou' }, { tipo: 'estoque', origem: 'painel', alvo: 'iPhone 16, Rosa', acao: 'Vendido' }];
  assert.equal(filtrarHistorico(lista, 'voz').length, 1);
  assert.equal(filtrarHistorico(lista, 'estoque').length, 1);
  assert.equal(filtrarHistorico(lista, 'todos', 'rosa').length, 1);
  assert.equal(filtrarHistorico(lista, 'todos', 'vendido')[0].alvo, 'iPhone 16, Rosa');
});

import { fimDaPromocao, estadoDaPromocao, restante, cartaoProporcional, desconto, textoDaOferta } from '../js/regras.js';

test('duração da promoção', () => {
  const inicio = new Date(2026, 11, 17, 15, 30).getTime();
  assert.equal(fimDaPromocao(inicio, '3'), inicio + 3 * 3600_000);
  assert.equal(new Date(fimDaPromocao(inicio, 'hoje')).getHours(), 23);
  const quaseMeiaNoite = new Date(2026, 11, 17, 23, 59, 30).getTime();
  assert.ok(fimDaPromocao(quaseMeiaNoite, 'hoje') > quaseMeiaNoite, 'nunca termina antes de começar');
});

test('situação da promoção', () => {
  const agora = Date.parse('2026-12-17T15:00:00Z');
  const pr = { ativa: true, inicio: '2026-12-17T14:00:00Z', fim: '2026-12-17T16:00:00Z' };
  assert.equal(estadoDaPromocao(pr, agora), 'no ar');
  assert.equal(estadoDaPromocao({ ...pr, inicio: '2026-12-17T15:30:00Z' }, agora), 'agendada');
  assert.equal(estadoDaPromocao({ ...pr, ativa: false }, agora), 'encerrada');
  assert.equal(estadoDaPromocao({ ...pr, fim: '2026-12-17T15:00:00Z' }, agora), 'encerrada');
});

test('contagem regressiva e contas da oferta', () => {
  assert.equal(restante(65_000), '01:05');
  assert.equal(restante(2 * 3600_000 + 14 * 60_000), '2h 14min');
  assert.equal(restante(26 * 3600_000), '1d 2h');
  assert.equal(restante(-5), '00:00');
  assert.equal(cartaoProporcional(8999, 9499, 10499), 9946);
  assert.equal(desconto(9499, 8999), 5);
  assert.equal(textoDaOferta('iPhone 17 Pro', 256, 8999).replace(/\s/g, ' '), 'iPhone 17 Pro 256 GB por R$ 8.999 no Pix');
});
