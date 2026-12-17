// Lê o catálogo (P) e as páginas institucionais (DOC) direto do index.html
// e grava dados/loja.json, que é o que o servidor usa para responder.
// Rode de novo sempre que mudar preço, modelo ou política no site:
//   node scripts/gerar-dados.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

function trecho(inicio, fim) {
  const a = html.indexOf(inicio);
  const b = html.indexOf(fim, a);
  if (a < 0 || b < 0) throw new Error(`não achei "${inicio}" no index.html`);
  return html.slice(a, b + fim.length);
}

const contexto = {};
vm.runInNewContext(`${trecho('const P=[', '\n];')}\n${trecho('const DOC={', '\n};')}\nthis.P=P;this.DOC=DOC;`, contexto);

const semTags = (t) => t.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const nomeGb = (g) => (g >= 1024 ? `${g / 1024} TB` : `${g} GB`);

const loja = {
  nome: 'LCA Store',
  cidade: 'Itaguaí',
  uf: 'RJ',
  regiao: 'Itaguaí e região',
  whatsapp: '(21) 97154-0785',
  whatsappLink: 'https://wa.me/5521971540785',
};

const catalogo = contexto.P.map((p) => ({
  id: p.id,
  nome: p.n,
  condicao: p.c === 'lacrado' ? (p.novo ? 'lacrado, lançamento' : 'lacrado') : 'seminovo revisado',
  descricao: p.d,
  precos: p.gb.map(([gb, pix, cartao]) => ({ armazenamento: nomeGb(gb), pix, cartao12x: cartao })),
  cores: p.cores.map((c) => (c[3] ? `${c[0]} (bateria ${c[3]}%)` : c[0])),
  ficha: p.sp.map(([nome, valor]) => `${nome}: ${valor}`),
}));

const politicas = Object.values(contexto.DOC)
  .filter(([titulo]) => !/créditos|cookies/i.test(titulo))
  .map(([titulo, corpo]) => ({ titulo, texto: semTags(corpo).slice(0, 1800) }));

writeFileSync(new URL('../dados/loja.json', import.meta.url), JSON.stringify({ loja, catalogo, politicas }, null, 2) + '\n');
console.log(`${catalogo.length} modelos e ${politicas.length} políticas gravados em dados/loja.json`);
