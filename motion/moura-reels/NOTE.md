# Moura Experience · Reels (1080x1920, 21 s, 30 fps) · versão 2 (mais energia)

## A ideia
O vídeo é a bio da loja encenada, uma promessa por cena, todas tiradas do Instagram real dela
(aceita seu iPhone, 18x no cartão, 1 ano de garantia no seminovo, entrega em todo o RJ) e mostradas acontecendo:
o iPhone velho sai e o novo entra; o seletor de parcelas gira e trava no 18x; pessoas reais usando o celular;
fecha no perfil @moura.experience com o logo verdadeiro.

## Cenas e o que cada uma compra
1. 0-3,2 s  gancho: homem fazendo selfie com iPhone; a câmera mergulha no aparelho. "Seu iPhone tá pedindo pra se aposentar?"
2. 3,2-7,2 s  virada: o iPhone 11 Pro sai, o 17 Pro laranja entra. "Traz ele pra Moura: ele entra na troca."
3. 7,2-11 s  prova: seletor de parcelas gira até 18x (tique a cada linha). "Parcela em até 18x no cartão."
4. 11-15 s  prova: mulher mostrando o iPhone numa chamada de vídeo. "Seminovo com 1 ano de garantia."
5. 15-18,7 s  prova: mulher ao telefone, à vontade em casa. "Entrega em todo o RJ."
6. 18,7-22,5 s  fecho: logo da loja no anel do Instagram, @moura.experience, "Chama no direct."

## O que é real e o que é ilustrativo
- Real: promessas e @ tirados do perfil (print enviado pelo cliente); logo recortado do mesmo print (baixa resolução, 116 px na origem).
- Fotos de pessoas: Wikimedia Commons, CC BY 2.0, fotógrafo Shixart1985 (créditos em assets/CREDITOS.txt). Exigem crédito ao publicar.
- Fotos de iPhone: imagens oficiais da Apple (direitos da Apple): ok para apresentação; para anúncio pago, trocar por fotos da própria loja.
- O seletor de parcelas é ilustração (não é a maquininha real da loja).
- Som: sintetizado em código (audio.py). Narração: ainda não; roteiro em ROTEIRO-VOZ.md.

## Medições (look.py / lint.mjs, render final)
- G0 PASS: 22,51 s, áudio presente. G2 PASS: nenhum trecho vazio. G3 PASS: final parado 1,23 s; última cena 17% do filme.
- G5 PASS (lint, sem rótulos de canto, contadores ou blocos de slide).
- G1/G4 por olho: legendas de 88-112 px (>= 0,04 da altura), um assunto por quadro.
- Loudness -14,7 LUFS, pico -2,2 dBTP.
- Movimento médio 1,8/255, abaixo da faixa humana (6,8): é um filme de fotos com câmera lenta; com a narração o ritmo melhora, e vídeos reais da loja subiriam isso.

## O que eu ainda melhoraria
- Trocar as fotos de banco de imagem por fotos/vídeos reais da loja e dos clientes da Moura.
- Logo em vetor (pedir o arquivo original à loja).
- Gravar a narração e mixar com a voz em primeiro plano.

## Versão 2
- 11 planos (média 2,05 s), zoom em soco a cada frase, corte seco de 3 iPhones em 0,8 s, pulso de 128 bpm.
- Nova cena: perfil @moura.experience com 140 mil seguidores e o toque em Seguir.
- Final: logo grande + "Chama no Whats." + botão com o WhatsApp real da bio (21) 97215-2070.
- Fotos de pessoas mantidas: não há fotos livres boas de brasileiros com celular nas fontes liberadas; o ideal é usar fotos/vídeos reais da loja.
