# Instagram API com Login Unificado

O XFLUX usa a configuração **API do Instagram (login unificado)** do aplicativo Meta. O login é compartilhado com a autorização Meta existente e permite que o cliente entre com Instagram ou Facebook, selecione o portfólio empresarial e compartilhe a conta profissional do Instagram. **Não exige uma Página do Facebook.**

## Configuração no painel Meta

1. Abra o app **XFLUX Social AI** em Meta for Developers.
2. Acesse **Casos de uso** → **Gerencie mensagens e conteúdos do Instagram** → **Personalizar**.
3. Em **API do Instagram (login unificado)**, selecione a configuração que será usada pelo XFLUX. A configuração atual informada para este projeto é `1869324621158680`.
4. Confira se a configuração solicita a conta do Instagram e as permissões `instagram_basic` e `instagram_content_publish`. A configuração padrão também pode solicitar permissões adicionais; não habilite permissões que o XFLUX não usa.
5. Em **URL de redirecionamento**, mantenha exatamente:
   `https://xflux-social-ai.shopeexflux.workers.dev/oauth/meta/callback`
6. Salve a configuração e mantenha o `config_id` correspondente em `META_CONFIG_ID` no Worker.

O app Meta precisa pertencer a um portfólio empresarial. A conta profissional do Instagram deve estar no portfólio empresarial escolhido pelo usuário ou ser compartilhada com ele. No fluxo de login, o usuário escolhe o portfólio e a conta do Instagram a compartilhar.

## Como o XFLUX realiza a conexão

1. O XFLUX abre a URL oficial do Login do Facebook para Empresas com `client_id`, `config_id`, `redirect_uri`, `response_type=code`, `display=popup` e `prompt=login`.
2. O usuário escolhe entrar com Instagram ou Facebook, seleciona o portfólio empresarial e marca a conta profissional do Instagram.
3. O Worker troca o código por um **Business Integration System User Access Token**, usando o App ID e App Secret Meta já existentes.
4. O token é entregue uma única vez, criptografado, ao aplicativo e guardado no Cofre de Credenciais do Windows.
5. O XFLUX consulta `GET /me/assigned_instagram_accounts?fields=id,username` em `graph.facebook.com` para confirmar as contas do Instagram compartilhadas.

Não são necessárias credenciais separadas `INSTAGRAM_APP_ID` ou `INSTAGRAM_APP_SECRET`, nem um callback `/oauth/instagram/callback`.

## Variáveis do Cloudflare Worker

O Worker continua usando as variáveis existentes:

- `META_APP_ID`
- `META_APP_SECRET` (segredo)
- `META_CONFIG_ID` — ID da configuração de Login Unificado
- `META_REDIRECT_URI` — `https://xflux-social-ai.shopeexflux.workers.dev/oauth/meta/callback`
- `TOKEN_ENCRYPTION_KEY` (segredo já existente; não rotacionar nesta etapa)
- `META_GRAPH_VERSION`

Não altere nem substitua os segredos atuais. O `config_id` não é segredo.

## Teste e limites

- Para testar em modo Desenvolvimento, use uma conta profissional do Instagram real; a documentação da Meta informa que contas de teste do Instagram não são aceitas neste fluxo.
- O usuário precisa selecionar e compartilhar a conta do Instagram durante o Login Unificado. Autorizar apenas o perfil do Facebook não compartilha automaticamente a conta profissional.
- Para conectar clientes que não tenham função no app, será necessário solicitar Acesso Avançado e concluir a Análise do App para as permissões necessárias.
- Esta etapa autoriza e identifica a conta. **Não implementa nem confirma publicação automática.**
- A autorização Meta já salva no Windows só é substituída se uma nova autorização terminar com sucesso. Nenhuma credencial é apagada ao iniciar ou cancelar uma tentativa.
