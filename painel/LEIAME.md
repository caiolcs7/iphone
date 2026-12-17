# Painel da LCA Store

Onde o dono muda preço, estoque, fotos e textos do site. Separado do site (outro endereço),
sem link nenhum a partir dele, fora do Google (`noindex` e `robots.txt`).

## Segurança

- Login do Supabase (e-mail e senha) com CAPTCHA do Cloudflare Turnstile.
- Só quem está na tabela `admins` edita. Quem não está, entra e sai na hora. Cadastro novo fica desligado no Supabase.
- As regras ficam no banco (RLS): mesmo com a chave pública na página, sem login de admin nada muda.
- A sessão termina depois de 2 dias sem uso.
- Os textos não aceitam `<` nem `>`. O banco também recusa esses sinais.
- A CSP só deixa rodar scripts do próprio painel e do Turnstile. A biblioteca do Supabase fica em `vendor/`, sem CDN.

## Estrutura

```
index.html        telas (entrar, produtos, histórico, editor)
css/painel.css    visual
js/painel.js      telas, login, envio de fotos e tempo real
js/regras.js      regras sem tela: sessão, preço, desfazer, histórico (testadas)
vendor/           supabase-js 2.120.1
testes/           npm run testar
```

## Promoções relâmpago

Aba "Promoções": escolha o modelo e o armazenamento, o preço no Pix (o cartão cai na mesma
proporção se ficar vazio), o texto da faixa, a cor e a duração (1 h a 24 h ou até 23:59 de hoje),
agora ou agendada. Uma promoção por modelo: publicar outra encerra a anterior. "Encerrar agora"
tira do site na hora. Sem modelo, ela vira só um aviso no topo do site.

## Assistente de voz

O botão de microfone (canto de baixo) abre o assistente. O dono fala ("baixa o 17 Pro de 256 pra 8.999",
"vendi o 16 rosa", "relâmpago no Air por 7.499 até o fim do dia", "encerra a promoção do Air") ou digita.

1. O áudio é convertido no navegador para WAV mono 16 kHz e vai para `/api/voz` (a Vercel repassa
   para o projeto do site, onde fica a chave do Gemini).
2. O servidor confere o login (token do Supabase + tabela `admins`), limita 40 pedidos a cada
   10 minutos, e pede ao Gemini que escolha uma de 6 ações fechadas. A resposta é conferida contra o
   catálogo real (modelo existe, valor positivo, promoção menor que o preço de hoje).
3. O painel mostra um cartão com o antes e depois. Nada muda sem o toque em Confirmar; mudança acima
   de 30% pede um segundo toque.
4. A gravação usa a função `aplicar_por_voz` do banco, que segue as mesmas regras de admin e marca a
   alteração como "por voz" no histórico. Logo depois aparece o botão Desfazer.
5. A resposta é falada com a voz em português do próprio aparelho.

Troca de foto continua pelo editor do modelo: a voz não envia imagem.

## Fotos

Cada foto vira no máximo 2400 px no lado maior, em WebP 92% (JPEG 92% no Safari antigo),
com uma miniatura de 640 px ao lado (`nome-t.webp`). Limite de 5 MB por arquivo e 700 MB na pasta.

## Turnstile (CAPTCHA)

1. Em dash.cloudflare.com → Turnstile, crie um widget para o domínio do painel.
2. A chave do site (pública) vai em `TURNSTILE_SITE_KEY`, no topo do `js/painel.js`.
3. A chave secreta vai no Supabase: Authentication → Attack Protection → CAPTCHA → Turnstile.
