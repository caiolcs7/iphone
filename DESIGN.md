# DESIGN.md — LCA Store

Direção atual (v3, 15/12/2026): gramática de loja de tecnologia premium, aprendida medindo a loja da Apple. Nenhum código, imagem ou texto da Apple foi copiado; só princípios.

## O que foi aprendido e aplicado

| Princípio observado | Medida | Como aplicamos |
|---|---|---|
| Fundo branco e cinza claro alternados | #fff / #f5f5f7 | Seções alternam branco e `--field` |
| Fonte do sistema, peso 600, tracking negativo | h1 80px/600, -0.02em | Pilha SF → Helvetica Neue → Inter |
| Trilho de modelos com miniaturas | ~70px | `.rail` com renders 3D próprios |
| Cards grandes com fundo tingido pela cor do aparelho | raio ~28px | `tint(hex)` gera o gradiente de cada card |
| Produto grande, cortado pela borda do card | — | Render 3D sangrando pela base |
| Bolinhas de cor, nome, frase, "A partir de" | — | Mesmo esqueleto, com Pix + 12x |
| Fluxo de compra "Modelo. / Acabamento. / Armazenamento." | — | Configurador com etapa extra "Bateria." nos seminovos |
| Carrossel "Motivos para comprar" | — | "Por que comprar na LCA." |
| Nav translúcida | saturate(180%) blur(20px) | Igual, com fallback para transparência reduzida |

## Tokens

- Tinta `#1d1d1f`, texto secundário `#6e6e73`, linhas `#d2d2d7`
- Acento da marca (links): `#8a5a1c` (latão). Sem azul Apple, sem roxo, sem preto puro de fundo
- Bateria: `#2f7a4f`
- Botões: pílula escura `#1d1d1f`; `:active` scale .97 (resposta no toque)

## Movimento (Emil + GSAP)

- Arrastar o iPhone acompanha o dedo 1:1, com inércia e rubber-band na inclinação
- Troca de cor anima o material, partindo do valor atual (interrompível)
- Entrada com `expo.out`; giro amarrado ao scroll com ScrollTrigger `scrub`
- `prefers-reduced-motion`: sem giro automático nem scrub

## v4: fotos reais e scroll

- O 3D saiu. Agora são fotos reais do Wikimedia Commons (CC0 e CC BY-SA). Os créditos estão no rodapé
- Os aparelhos foram recortados com rembg e tiveram a cor ajustada; as fotos de ambiente servem de fundo editorial
- Rolagem suave com Lenis. GSAP ScrollTrigger cuida de:
  - parallax no hero;
  - frase que acende palavra por palavra;
  - destaque do Air fixado na tela;
  - câmera que abre por recorte;
  - entrada dos elementos em lote

## Pendências

- Trocar pelas fotos do estoque da loja quando houver; faltam fotos livres do 17, 17e e 17 Pro
- Nomes de cores e preços são de exemplo
