# Design — LCA Store

World: **Boutique de relógios** (escolhido pelo dono em 2026-12-15; alternativa guardada: "Certificado de origem").
Substitui por completo o visual da v1 (café escuro + iPhones vetoriais), tratado como anti-referência.

## Mundo
Uma relojoaria fina numa rua comercial: paredes em cashmere com painéis, vitrine de vidro com trilho de latão,
luz de spot vinda de cima, bandeja de veludo verde-garrafa sob a peça, etiqueta de preço escrita com cuidado.
O iPhone é a peça na vitrine — renderizado em 3D físico (titânio, vidro fosco, lentes com revestimento).

## Paleta
- Cashmere #ECE4D8 — parede, fundo dominante
- Alabastro #F7F4EE — superfícies, etiquetas
- Latão #B08D57 / Champanhe #C8A375 — filetes, trilhos, detalhes (nunca texto pequeno)
- Grafite quente #23211E — texto e botões primários (não é preto puro)
- Titânio #9A958C — texto secundário em fundos escuros, divisores
- Veludo #173A30 — só a bandeja da vitrine e a seção do avaliador

## Tipo
- Display: Bodoni Moda (títulos, nome do modelo na etiqueta)
- UI/corpo: Manrope; números de preço com tabular-nums

## Movimento
Um momento autoral: a peça assenta na vitrine (expo.out) e a luz acende. Depois, só resposta a gesto
(girar com o dedo, troca de cor interpolada no material). Sem bounce, sem fades em cada seção.
