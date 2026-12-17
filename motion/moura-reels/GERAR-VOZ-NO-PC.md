# Gerar a narração com o VoiceStudio (no seu PC)

O VoiceStudio roda só no seu computador (127.0.0.1:3900), então a voz é gerada pelo Claude Code rodando no seu PC.

1. No PC, com o VoiceStudio aberto, clone/atualize este repositório e entre na pasta:
   `git pull` na branch `claude/fervent-euler-jdmew9`
2. Abra o Claude Code na raiz do repositório (`claude`). Ele lê o `.mcp.json` e conecta no VoiceStudio. Aprove o servidor "voicestudio" quando perguntar.
3. Cole este pedido:

> Usando o VoiceStudio, gere uma voz masculina brasileira, carioca, jovem, animada e natural (vendedor simpático, sorrindo, nada de locutor de rádio). Gere cada fala abaixo em um WAV separado em `motion/moura-reels/audio/vo/`, com os nomes indicados, sem silêncio no começo. Depois faça commit e push.
>
> - linha01.wav: "Seu iPhone tá pedindo arrego?"  (até 2,0 s)
> - linha02.wav: "Traz pra Moura:"  (até 1,3 s)
> - linha03.wav: "entra na troca!"  (até 1,3 s)
> - linha04.wav: "Parcela em até dezoito vezes."  (até 2,4 s)
> - linha05.wav: "Seminovo com um ano de garantia."  (até 2,6 s)
> - linha06.wav: "Entrega em todo o Rio."  (até 2,0 s)
> - linha07.wav: "Cento e quarenta mil já seguem."  (até 2,0 s)
> - linha08.wav: "Moura Experience. Chama no Whats!"  (até 2,6 s)

4. Volte aqui e me avise: eu puxo os arquivos, encaixo cada fala na legenda, abaixo a música por baixo da voz e gero o vídeo final.
