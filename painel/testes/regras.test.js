import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  sessaoExpirada, INATIVIDADE_MAXIMA_MS, mudancaGrande, lerPreco, textoLimpo, idDoModelo,
  textoDaFicha, fichaDoTexto, miniaturaDe, caminhoNoBucket, planoDeDesfazer, descrever,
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

test('desfazer mudança de preço volta só o que mudou', () => {
  const plano = planoDeDesfazer({
    tabela: 'precos', acao: 'UPDATE',
    antes: { produto_id: '17p', armazenamento_gb: 256, pix: 9499, cartao: 10499 },
    depois: { produto_id: '17p', armazenamento_gb: 256, pix: 8999, cartao: 10499 },
  });
  assert.deepEqual(plano, { tabela: 'precos', tipo: 'atualizar', filtro: { produto_id: '17p', armazenamento_gb: 256 }, valores: { pix: 9499 } });
});

test('desfazer unidade apagada recria sem o id automático; desfazer criação apaga', () => {
  const unidade = { id: 7, produto_id: '16', nome: 'Rosa', hex: '#f1b5cf', fotos: [], bateria: 96, vendido: false, ordem: 2 };
  const recriar = planoDeDesfazer({ tabela: 'cores', acao: 'DELETE', antes: unidade, depois: null });
  assert.equal(recriar.tipo, 'inserir');
  assert.equal('id' in recriar.valores, false);
  assert.deepEqual(planoDeDesfazer({ tabela: 'cores', acao: 'INSERT', antes: null, depois: unidade }),
    { tabela: 'cores', tipo: 'apagar', filtro: { id: 7 } });
});

test('desfazer ignora mudança só da data automática', () => {
  assert.equal(planoDeDesfazer({ tabela: 'produtos', acao: 'UPDATE',
    antes: { id: '16', atualizado_em: 'a' }, depois: { id: '16', atualizado_em: 'b' } }), null);
});

test('histórico em português claro', () => {
  const espacos = (t) => t.replace(/\s/g, ' ');
  const nome = (id) => ({ '17p': 'iPhone 17 Pro', '16': 'iPhone 16' })[id];
  assert.equal(espacos(descrever({ tabela: 'precos', acao: 'UPDATE',
    antes: { produto_id: '17p', armazenamento_gb: 256, pix: 9499, cartao: 10499 },
    depois: { produto_id: '17p', armazenamento_gb: 256, pix: 8999, cartao: 10499 } }, nome)),
  'iPhone 17 Pro 256 GB: Pix R$ 9.499 → R$ 8.999');
  const rosa = { produto_id: '16', nome: 'Rosa', fotos: ['a'], vendido: false };
  assert.equal(descrever({ tabela: 'cores', acao: 'UPDATE', antes: rosa, depois: { ...rosa, vendido: true } }, nome),
    'iPhone 16 Rosa: marcado como vendido');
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
