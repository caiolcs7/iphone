# Loja de iPhone MVP — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Vitrine estática de iPhones (lacrados + seminovos) que leva o cliente ao WhatsApp com mensagem pronta.

**Architecture:** Lógica pura (catálogo, preço, filtro, link do WhatsApp) em módulos ES testados com `node:test`. Cada tela é primeiro um artefato HTML autocontido para iteração com o dono; ao final, as telas aprovadas viram `site/` estático que importa os mesmos módulos.

**Tech Stack:** HTML/CSS/JS vanilla (ES modules), GSAP 3 + ScrollTrigger via CDN, `node --test`. Sem build.

**Spec:** `docs/superpowers/specs/2026-12-15-loja-iphone-mvp-design.md`

## Global Constraints
- Seminovo exibe **apenas** saúde da bateria (`bateria: number` 0–100). Lacrado não exibe bateria.
- Preço em BRL, `Intl.NumberFormat('pt-BR', {style:'currency', currency:'BRL'})`; parcelamento padrão 12x sem juros sobre `precoParcelado`.
- WhatsApp via `https://wa.me/<numero>?text=<encodeURIComponent(msg)>`; número só dígitos com DDI 55.
- Depoimentos marcados visivelmente como "exemplo" no MVP.
- `prefers-reduced-motion: reduce` desliga ScrollTrigger/scrub e mantém conteúdo visível.
- Nada de imagens/layout oficiais da Apple; aparelhos desenhados em CSS/SVG próprios.
- Alvo de toque ≥ 44px; CTA WhatsApp sempre alcançável com o polegar no mobile.

## Review Focus
- Modelo sem estoque em uma cor/GB: seletor desabilita a opção, nunca mostra preço de combinação inexistente.
- Mensagem do WhatsApp com acentos/“+”/“&”: chega intacta (encode correto).
- Filtro sem resultados: mostra estado vazio com CTA "Me avisa no WhatsApp quando chegar".
- Tela 320px de largura: cards e preço não quebram nem estouram.
- JS/GSAP falhando ao carregar do CDN: catálogo e botões continuam visíveis e funcionais.

---

### Task 1: Núcleo de dados e lógica

**Files:** Create `src/catalogo.js`, `src/loja.js`, `src/config.js`; Test `tests/loja.test.js`

**Interfaces — Produces:**
- `config = { nomeLoja: string, whatsapp: string, cidade: string, parcelas: 12 }`
- `catalogo: Produto[]`, `Produto = { id, modelo, condicao: 'lacrado'|'seminovo', variantes: Variante[], destaque?: string }`, `Variante = { cor, corHex, gb, precoPix, precoParcelado, bateria?: number, disponivel: boolean }`
- `formatarBRL(n: number): string`
- `parcela(precoParcelado: number, n = 12): string` → ex. `"12x de R$ 541,58"`
- `filtrar(catalogo, { condicao?, modelo?, precoMax? }): Produto[]` (considera menor `precoPix` disponível)
- `menorPreco(produto): number | null`
- `mensagemWhats(produto, variante): string` e `linkWhats(numero, texto): string`

- [ ] Step 1: testes — `formatarBRL(6499)` contém `"6.499,00"`; `parcela(6499)` === `"12x de R$ 541,58"`; `filtrar` por `condicao:'seminovo'` só retorna seminovos; `precoMax` exclui produto cujo menor preço disponível excede; variante `disponivel:false` ignorada em `menorPreco`; `mensagemWhats` de seminovo inclui `"bateria 89%"`, de lacrado não inclui `"bateria"`; `linkWhats('5511999999999','Olá & tchau')` termina com `text=Ol%C3%A1%20%26%20tchau`.
- [ ] Step 2: `node --test tests/` → FAIL (módulos inexistentes).
- [ ] Step 3: implementar; catálogo com ~8 produtos (iPhone 13 ao 17 Pro Max), mistura lacrado/seminovo, preços realistas de mercado BR.
- [ ] Step 4: `node --test tests/` → PASS.
- [ ] Step 5: commit.

### Task 2: Artefato Tela 1 — Hero + Vitrine
**Files:** Create `telas/01-home.html` (autocontido, catálogo inline copiado de `src/`)
- [ ] Direção visual (impeccable/frontend-design/ui-ux-pro-max): tokens de cor, tipografia, grão; iPhone em CSS com tilt no scroll (GSAP ScrollTrigger, emil/apple-design para molas).
- [ ] Vitrine: chips de filtro (Todos/Lacrados/Seminovos + faixa de preço), cards com selo de bateria só em seminovo, estado vazio.
- [ ] Verificar com Playwright em 390px e 1440px (screenshots), reduced-motion e 320px.
- [ ] Publicar como artefato; coletar feedback do dono.

### Task 3: Artefato Tela 2 — Página do aparelho
**Files:** Create `telas/02-produto.html`
- [ ] Seletor cor/GB que desabilita combinações indisponíveis; preço e parcela trocam com animação de número; anel de bateria (seminovo).
- [ ] CTA WhatsApp fixo no rodapé mobile / lateral sticky desktop com `linkWhats(mensagemWhats(...))`.
- [ ] Playwright: clicar variante, conferir href do WhatsApp decodificado. Publicar e iterar.

### Task 4: Artefato Tela 3 — Confiança
**Files:** Create `telas/03-confianca.html`
- [ ] Garantia, "como comprar em 3 passos", depoimentos (com selo "exemplo"), FAQ acordeão acessível. Copy passada pelo humanizer + marketing:brand-review.
- [ ] Publicar e iterar.

### Task 5: Montagem do site
**Files:** Create `site/index.html`, `site/produto.html`, `site/styles.css`, `site/app.js` (importa `src/*.js`)
- [ ] Unir telas aprovadas; `produto.html?id=<id>`; fallback sem JS do CDN.
- [ ] QA (gstack:qa / design-review) mobile + desktop, Lighthouse ≥ 90 perf/a11y.
- [ ] README de como editar `src/catalogo.js` e `src/config.js`. Commit + push.
