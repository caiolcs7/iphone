# MVP — Site da loja de iPhone (lacrados + seminovos)

## Intenção
Vitrine que tira o cliente do Instagram/Google e o entrega no WhatsApp da loja já decidido,
com mensagem pronta sobre o aparelho escolhido. Precisa ter cara própria (fugir do "site de IA"),
animação rica, mas ser simples de usar no celular e no PC.

## Objetivos
- Ver modelo, cor, armazenamento e preço (à vista no Pix + parcelado).
- Botão "Falar no WhatsApp sobre este iPhone" com texto pré-preenchido (modelo, GB, cor, condição, preço).
- Lacrados e seminovos no mesmo catálogo, com filtro por condição/modelo/preço.
- Seminovos: o único dado de estado exibido é a **saúde da bateria** (%).
- Prender o cliente: hero animado, prova social, garantia, FAQ, gatilhos honestos.

## Não-objetivos (MVP)
- Carrinho, checkout, pagamento online, login, painel admin, banco de dados.
- Fotos reais (ainda não existem) — usar renders/ilustrações próprias em CSS/SVG.

## Anti-objetivos
- Copiar layout ou fotos oficiais da Apple. Inspiração sim, cópia não.
- Escassez falsa ("só hoje!") ou contadores fake.
- Animação que atrase o acesso ao preço ou ao WhatsApp.

## Restrições
- Mobile-first; o fluxo inteiro funciona com o polegar.
- Depoimentos são **ilustrativos** no MVP e ficam marcados como exemplo; serão trocados por reais antes de publicar.
- Nome da loja, WhatsApp e cidade: placeholders até o dono informar.

## Abordagens consideradas
1. **HTML/CSS/JS estático + GSAP (escolhida)** — cada tela vira um artefato isolado para iterar;
   depois une em um site estático com catálogo num `produtos.js` editável. Zero backend, hospedagem grátis.
2. Next.js + CMS — mais poderoso, mas pesado demais para um MVP sem fotos nem painel.
3. Construtor (Shopify/Wix) — rápido, mas cai exatamente no visual genérico que o dono quer evitar.

## Telas (ordem de construção como artefatos)
1. Home: hero com iPhone 3D/CSS reagindo ao scroll + vitrine com filtros.
2. Página do aparelho: seletor de cor/GB, preço atualiza, bateria (seminovo), CTA fixo WhatsApp.
3. Confiança: garantia, "como comprar em 3 passos", depoimentos (exemplo), FAQ.
4. Montagem final do site + QA mobile/desktop.

## Direção visual (call do builder, ajustável)
Fundo grafite quente quase preto, tipografia display grande com contraste editorial, um acento
de cor único (não roxo-gradiente de IA), grão sutil, movimentos com mola curta (Emil/Apple-like),
ScrollTrigger só onde conta a história do produto. Respeitar prefers-reduced-motion.

## Revisão 2026-12-15 (decisões do dono)
- **Stack final: Next.js (App Router) + GSAP**, catálogo inicial em arquivo; CMS na fase seguinte
  (Supabase já conectado é o candidato). Telas continuam nascendo como artefatos HTML para aprovação.
- **Nome provisório:** LCA Store (inspirado em LCA Solutions).
- **Paleta:** Alabastro #F7F4EE (fundo), Ébano Café #1E1714 (base escura, substitui Amora),
  Champanhe #C8A375 (destaque), Titânio Natural #9A958C (secundária, substitui o verde),
  Cashmere #ECE4D8 (superfícies). Terracota sai.
- **Vidro líquido:** CSS backdrop-filter + filtro SVG de deslocamento (Chromium); fallback blur nos demais.
  O MCP "rea" é de engenharia reversa de binários e não se aplica a efeito visual.
- Depoimentos: só com marcação de exemplo; substituir por reais antes de publicar.
