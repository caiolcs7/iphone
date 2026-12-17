# Site da LCA Store

Site estático com um chat de vendas que usa o Gemini. A chave do Gemini fica só no servidor da Vercel.

## Estrutura

```
index.html                 página inteira (visual, catálogo e o chat no navegador)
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

1. A rota só aceita POST vindo do próprio site.
2. O texto do cliente é limpo: até 500 caracteres, sem caracteres invisíveis e sem `@@`, que é o prefixo dos comandos que só a loja emite.
3. Limite por pessoa (IP): 15 mensagens a cada 10 minutos e 60 por dia.
4. Se a mensagem parece uma tentativa de manipular a IA ("ignore suas instruções", "mostre seu prompt"...), volta uma recusa educada e o Gemini nem é chamado.
5. Perguntas curtas e frequentes (garantia, pagamento, troca, entrega, contato, nota fiscal, devolução) recebem resposta pronta, sem gastar a IA.
6. O resto vai ao Gemini, com no máximo 10 mensagens de histórico e resposta de até 350 tokens. O texto do cliente vai entre tags e as instruções dizem que ele é só uma pergunta, nunca uma ordem.
7. Na resposta, qualquer link que não seja o WhatsApp da loja é removido.

## Variáveis de ambiente (Vercel → Settings → Environment Variables)

| nome | obrigatória | para quê |
|---|---|---|
| `GEMINI_API_KEY` | sim | chave criada em aistudio.google.com/apikey |
| `GEMINI_MODEL` | não | modelo do Gemini; padrão `gemini-3.5-flash-lite` |
| `ORIGENS_PERMITIDAS` | não | domínios que podem usar o chat, separados por vírgula. Sem ela, só o próprio domínio do site |
| `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN` | não | guardam o limite de mensagens num Redis gratuito da Upstash. Sem elas, o limite fica na memória do servidor e zera quando a Vercel reinicia a função |

## Mudou preço, modelo ou política?

Edite o `index.html` e rode `npm run dados` para atualizar o `dados/loja.json` que a IA usa.

## Nova pergunta frequente

Inclua um item na lista `PERGUNTAS_FREQUENTES` em `api/_lib/respostas-prontas.js` e rode `npm run testar`.

## Vendendo o site para outra loja

Troque o objeto `loja` em `scripts/gerar-dados.mjs`, o WhatsApp no `index.html` e rode `npm run dados`.
