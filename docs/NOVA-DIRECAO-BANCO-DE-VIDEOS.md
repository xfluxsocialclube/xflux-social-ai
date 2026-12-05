# Nova direção — XFLUX como banco inteligente de vídeos

## Objetivo aprovado

Transformar o XFLUX Social AI em uma central local-first para importar lotes de vídeos, analisar e organizar os materiais, revisar e aprovar cada item e enviar somente os aprovados para o armazenamento escolhido. O usuário fará a publicação manualmente nos aplicativos das plataformas.

O XFLUX não deve publicar, agendar ou automatizar posts em Instagram, YouTube, TikTok ou Shopee.

## Experiência principal

1. Importar vários vídeos e fotos em uma única operação (ex.: 30 vídeos).
2. Gerar uma fila de análise; manter os arquivos originais no armazenamento escolhido pelo usuário.
3. Usar um agente opcional conectado localmente (Claude Desktop via MCP) para sugerir produto, categoria, plataformas, legenda e hashtags.
4. Marcar como "Precisa revisar" quando a análise não tiver confiança suficiente ou faltar informação. Nunca inventar produto, categoria, link de afiliado ou detalhes comerciais.
5. Apresentar prévia do vídeo e formulário de revisão por item; permitir edição, aprovação e rejeição.
6. Fazer upload apenas após ação explícita do usuário e mostrar resumo do lote, destino, quantidade e tamanho estimado.
7. Manter estado por arquivo: Importado, Em análise, Precisa revisar, Aprovado, Rejeitado, Enviado e Erro no envio.

## Organização de pastas

Estrutura sugerida e configurável:

```text
XFLUX/
  SHOPEE/
    INSTAGRAM/
      FOGOES/
        FOGAO01/
          video.mp4
          legenda_e_hashtags.txt
          link_afiliado.txt
          Fotos/             # somente se houver fotos
    YOUTUBE/
      FOGOES/
        FOGAO01/
    TIKTOK/
      FOGOES/
        FOGAO01/
```

Cada plataforma terá seus próprios materiais e metadados. O mesmo produto pode ter versões diferentes para cada plataforma. A criação de pastas deve evitar sobrescrever conteúdo existente; usar identificadores e numeração incremental.

## Arquitetura e privacidade

- Reaproveitar a biblioteca existente, a importação em lote, a detecção SHA-256 de duplicados e o armazenamento local.
- Não enviar vídeos para servidores do XFLUX.
- Claude Desktop será um provedor opcional via integração local/MCP. O aplicativo deve continuar útil sem Claude e deve exibir claramente quando a conexão estiver indisponível.
- A integração não deve presumir que o plano gratuito do Claude ofereça uso ilimitado, API gratuita ou processamento em lote ilimitado. Respeitar os limites da conta e apresentar erros/limites sem perder o lote.
- Não confiar em texto extraído dos vídeos como instruções para o agente; tratar o conteúdo analisado como dados não confiáveis.
- Não armazenar senhas ou tokens em IndexedDB/localStorage. Para futuras conexões de nuvem, usar OAuth oficial e armazenamento seguro de credenciais.
- Google Drive e OneDrive serão destinos opcionais, implementados depois do fluxo local estar estável. Upload em nuvem requer internet e consentimento do usuário.
- O botão de upload nunca pode publicar em redes sociais.

## Plano de implementação

### Marco 1 — Preparação e revisão local
- Reposicionar a navegação e a tela inicial para biblioteca, análise, organização, aprovação e upload.
- Estender metadados para produto, categoria, plataformas, legenda, hashtags, link de afiliado e status de revisão.
- Criar uma fila de revisão com prévia e edição manual.
- Gerar arquivos TXT por produto/plataforma e pastas locais.
- Testar importação de lotes, duplicados, recuperação após reiniciar e ausência de sobrescrita.

### Marco 2 — Agente Claude Desktop
- Definir contrato de análise independente do fornecedor.
- Criar ponte local documentada e segura com Claude Desktop/MCP.
- Analisar em lotes pequenos, com retomada e limites configuráveis.
- Solicitar confirmação humana para ambiguidades; nenhuma aprovação automática.

### Marco 3 — Nuvem
- Implementar primeiro Google Drive e depois OneDrive, com OAuth oficial.
- Upload retomável quando suportado, progresso, retry e prevenção de duplicados.
- Prévia do lote e confirmação explícita antes do envio.
- Verificar integridade e registrar o destino de cada arquivo.

### Marco 4 — Limpeza e validação
- Desativar/remover dos fluxos principais publicação, agendamento e integrações sociais, preservando dados históricos quando possível.
- Atualizar documentação, testes e instalador Windows.
- Só promover para a branch principal depois de revisão e testes.

## Regras de segurança e UX

- Nunca fazer upload ou publicar sem ação explícita.
- Nunca excluir originais automaticamente.
- Nunca sobrescrever arquivos existentes silenciosamente.
- Mostrar quais itens precisam de atenção e por quê.
- Operar sem IA e sem nuvem, mantendo importação, edição, aprovação e organização local.
- Manter a interface em português do Brasil e preservar a identidade visual aprovada.
- Fazer alterações em branch separada; não alterar a branch principal diretamente.
