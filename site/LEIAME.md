# Site da LCA Store

Site estático com um chat de vendas que usa o Gemini. A chave do Gemini fica só no servidor da Vercel.

## Estrutura

```
index.html                 estrutura da página
css/site.css               visual
js/app.js                  comportamento, catálogo (lista P) e o chat no navegador
img/                       fotos
dados/loja.json            catálogo, políticas e dados da loja que a IA usa
api/chat.js                rota /api/chat
api/_lib/protecao.js       limpeza da entrada, detecção de prompt injection, limpeza da saída
api/_lib/limites.js        limite de mensagens por pessoa
api/_lib/respostas-prontas.js  perguntas frequentes respondidas sem chamar a IA
api/_lib/prompt.js         instruções da IA e leitura dos modelos citados
api/_lib/gemini.js         chamada ao Gemini
scripts/gerar-dados.mjs    gera dados/loja.json a partir do index.html
testes/                    testes automáticos (npm run testar)
```

## Como uma mensagem é tratada

1. A rota só aceita POST vindo do próprio site, com cabeçalho Origin e corpo de até 20 KB.
2. O texto do cliente é limpo: até 500 caracteres, sem caracteres invisíveis e sem `@@`, que é o prefixo dos comandos que só a loja emite.
3. Limite por pessoa (IP): 15 mensagens a cada 10 minutos e 60 por dia.
4. Se a mensagem parece uma tentativa de manipular a IA ("ignore suas instruções", "mostre seu prompt"...), volta uma recusa educada e o Gemini nem é chamado.
5. Perguntas curtas e frequentes (garantia, pagamento, troca, entrega, contato, nota fiscal, devolução) recebem resposta pronta, sem gastar a IA.
6. O resto vai ao Gemini, com no máximo 10 mensagens de histórico e resposta de até 350 tokens. O texto do cliente vai entre tags e as instruções dizem que ele é só uma pergunta, nunca uma ordem.
7. Na resposta, qualquer link que não seja o WhatsApp da loja é removido.
8. Cada resposta da loja sai assinada (HMAC). O histórico volta do navegador a cada pergunta, e uma fala da loja sem assinatura válida faz o servidor descartar o histórico inteiro. Isso impede que alguém invente falas da loja com ordens falsas.

## Segurança do site

- A chave do Gemini existe só na Vercel. Não aparece no HTML, no JavaScript nem no Git.
- `vercel.json` envia cabeçalhos de segurança: CSP rígida (só scripts em arquivo do próprio site, do cdnjs e do jsdelivr; nenhum script escrito dentro da página roda, então um XSS injetado não executa), bloqueio de iframe (clickjacking), nosniff, Referrer-Policy e Permissions-Policy.
- Os scripts do CDN (GSAP, Lenis) têm verificação de integridade (SRI). Se o CDN for adulterado, o navegador não roda o arquivo.
- `.vercelignore` tira do ar o LEIAME, os testes e os scripts.

## Variáveis de ambiente (Vercel → Settings → Environment Variables)

| nome | obrigatória | para quê |
|---|---|---|
| `GEMINI_API_KEY` | sim | chave criada em aistudio.google.com/apikey |
| `GEMINI_MODEL` | não | modelo do Gemini; padrão `gemini-3.5-flash-lite` |
| `CHAT_SEGREDO` | não | segredo das assinaturas do histórico. Sem ela, é derivado da `GEMINI_API_KEY` |
| `ORIGENS_PERMITIDAS` | não | domínios que podem usar o chat, separados por vírgula. Sem ela, só o próprio domínio do site |
| `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` | não | guardam o limite de mensagens num Redis gratuito da Upstash. Sem elas, o limite fica na memória do servidor e zera quando a Vercel reinicia a função |

## Mudou preço, modelo ou política?

Edite o `js/app.js` (lista `P` e objeto `DOC`) e rode `npm run dados` para atualizar o `dados/loja.json` que a IA usa.

## Nova pergunta frequente

Inclua um item na lista `PERGUNTAS_FREQUENTES` em `api/_lib/respostas-prontas.js` e rode `npm run testar`.

## Vendendo o site para outra loja

Troque o objeto `loja` em `scripts/gerar-dados.mjs`, o WhatsApp no `index.html` e rode `npm run dados`.

Não escreva `<script>` com código dentro do `index.html` nem atributos como `onclick="..."`: a CSP bloqueia. Coloque o código em `js/app.js`.
