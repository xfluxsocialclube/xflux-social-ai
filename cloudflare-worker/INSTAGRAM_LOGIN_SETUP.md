# Configuração do Instagram Login (sem Página do Facebook)

O fluxo de Instagram Login é independente do OAuth Facebook já existente. Ele usa o produto **Instagram** / **Instagram API with Instagram Login** no mesmo aplicativo Meta, mas tem credenciais e URI de redirecionamento próprias.

## Configuração necessária no painel Meta

1. Abra o aplicativo Meta usado pelo XFLUX.
2. Adicione/configure o produto **Instagram** com **Instagram Login** (não Facebook Login).
3. Cadastre como OAuth Redirect URI exatamente:
   `https://xflux-social-ai.shopeexflux.workers.dev/oauth/instagram/callback`
4. Habilite os escopos `instagram_business_basic` e `instagram_business_content_publish`.
5. Copie o **Instagram App ID** e o **Instagram App Secret** mostrados na configuração do produto Instagram. Eles não devem ser confundidos automaticamente com as credenciais do Facebook Login.

## Variáveis do Cloudflare Worker

Configure no Worker de produção `xflux-social-ai`:

- `INSTAGRAM_APP_ID`: Instagram App ID do produto Instagram.
- `INSTAGRAM_APP_SECRET`: Instagram App Secret (segredo).
- `INSTAGRAM_REDIRECT_URI`: `https://xflux-social-ai.shopeexflux.workers.dev/oauth/instagram/callback`.

Configure os mesmos valores no ambiente de Preview se for testar um deploy de preview. Não publique o App Secret em código, issues, prints ou mensagens.

O Worker troca o código por um token curto e solicita a troca por token de longa duração. A credencial é criptografada apenas durante a entrega temporária e depois fica no cofre seguro do Windows. A descoberta do perfil usa `graph.instagram.com`.

## Limites desta etapa

- Não cria nem exige uma Página do Facebook.
- Não altera nem remove a autorização Facebook já salva.
- Não publica conteúdo. A conexão e identificação do perfil são etapas anteriores à implementação/teste real de publicação.
- O primeiro teste precisa ser feito com uma conta profissional Instagram (Business ou Creator) e com o produto/permissões configurados no painel Meta.
