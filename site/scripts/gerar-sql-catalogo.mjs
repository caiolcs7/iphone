// Gera o SQL que carrega no Supabase o catálogo que hoje está escrito em js/app.js.
// Uso único, para a migração: node scripts/gerar-sql-catalogo.mjs > supabase/003_catalogo_inicial.sql
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const codigo = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
const inicio = codigo.indexOf('const P=[');
const fim = codigo.indexOf('\n];', inicio) + 3;
const contexto = {};
vm.runInNewContext(`${codigo.slice(inicio, fim)}\nthis.P=P;`, contexto);

const texto = (v) => `'${String(v).replace(/'/g, "''")}'`;
const json = (v) => `${texto(JSON.stringify(v))}::jsonb`;
const lista = (v) => `array[${v.map(texto).join(',')}]::text[]`;

const linhas = ['begin;'];
contexto.P.forEach((p, ordem) => {
  linhas.push(
    `insert into public.produtos (id, linha, nome, condicao, lancamento, descricao, tamanho, notas_quiz, ficha, ordem) values (${[
      texto(p.id), texto(p.ln), texto(p.n), texto(p.c), p.novo ? 'true' : 'false', texto(p.d), texto(p.sz), json(p.a), json(p.sp), ordem,
    ].join(', ')});`,
  );
  for (const [gb, pix, cartao] of p.gb) {
    linhas.push(`insert into public.precos (produto_id, armazenamento_gb, pix, cartao) values (${texto(p.id)}, ${gb}, ${pix}, ${cartao});`);
  }
  p.cores.forEach(([nome, hex, fotos, bateria], i) => {
    linhas.push(
      `insert into public.cores (produto_id, nome, hex, fotos, bateria, ordem) values (${texto(p.id)}, ${texto(nome)}, ${texto(hex)}, ${lista(fotos)}, ${bateria ?? 'null'}, ${i});`,
    );
  });
});
linhas.push('commit;');
console.log(linhas.join('\n'));
