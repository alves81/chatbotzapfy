# API oficial da Meta (WhatsApp Cloud API) no Zapin

Desde 04/12/2026 cada instância usa um de dois provedores:

| | Evolution (QR Code) | API oficial da Meta |
|---|---|---|
| Conexão | Lê o QR no celular | Phone Number ID + token, sem celular |
| Custo | Grátis (não oficial, risco de bloqueio) | Cobrança por conversa pela Meta |
| Iniciar conversa | Texto livre | **Só template aprovado** |
| Responder | Sempre | Texto livre até 24h após a última mensagem do cliente; depois, só template |
| Grupos | Sim | Não |

## 1. Preparar a conta na Meta (uma vez)
1. **Business Manager** em business.facebook.com. Verifique a empresa (Central de Segurança). Sem verificação o limite é baixo, e o número de teste funciona mesmo sem ela.
2. **App** em developers.facebook.com → Meus apps → Criar app → tipo **Empresa** → adicione o produto **WhatsApp**.
3. Em **WhatsApp → Configuração da API** a Meta dá um **número de teste grátis**, que manda mensagens para até 5 números cadastrados em "Para". Anote o **Phone Number ID** e o **WhatsApp Business Account ID (WABA)**.
4. **Token permanente**:
   - Business Manager → Usuários → **Usuários do sistema** → Adicionar (Admin).
   - Em **Atribuir ativos**, dê ao usuário o app e a conta do WhatsApp com controle total.
   - **Gerar token**, escolhendo o app e as permissões `whatsapp_business_messaging` e `whatsapp_business_management`, com validade **Nunca**.
   - O token temporário da tela "Configuração da API" expira em 24h e não serve.
5. **App Secret**: no app, em Configurações → Básico → Chave secreta do aplicativo.
6. Número de produção: em WhatsApp → Configuração da API → Adicionar número. Esse número **não pode estar ativo** no app WhatsApp do celular; se estiver, apague a conta nele antes.

## 2. Configurar no Zapin
1. **Super admin → Configurações → API oficial da Meta**:
   - cole o **App Secret**;
   - clique **Gerar** no token de verificação;
   - mantenha a versão da Graph (`v21.0`) e salve.
2. **No app da Meta → WhatsApp → Configuração → Webhook**:
   - URL de callback: `https://zapin.superitelecom.com.br/functions/v1/meta-webhook`;
   - token de verificação: o mesmo que você gerou no Zapin;
   - clique **Verificar e salvar**, depois em **Campos do webhook** assine **messages**.
3. **Instâncias → Nova instância → API oficial da Meta**:
   - informe o nome, o Phone Number ID, o WABA ID e o token permanente;
   - o Zapin valida tudo na Meta antes de salvar.
4. **Modelos → Sincronizar da Meta**:
   - traz os templates da conta;
   - em cada template (lápis), defina o que preenche `{{1}}`, `{{2}}`… (nome, telefone ou texto fixo) e, se o cabeçalho for imagem ou documento, a URL da mídia.

Templates são criados e aprovados no **WhatsApp Manager**, fora do Zapin (business.facebook.com → WhatsApp Manager → Modelos de mensagem). Depois de aprovados, sincronize de novo.

## 3. Como funciona no Zapin
- **Conversas**:
  - dentro da janela de 24h, o envio funciona normal (texto, imagem, vídeo, documento, áudio);
  - fora dela, aparece o aviso "Janela de 24h fechada" com o seletor de template;
  - **Nova conversa** numa instância Meta pede um template.
- **Campanhas e agendamentos** em instância Meta exigem template da Meta **aprovado** e da mesma conta (WABA). O status entregue/lido é gravado pelo webhook.
- **Chatbot, respostas automáticas e IA** funcionam igual: sempre respondem a uma mensagem recebida, então estão dentro da janela.
- **Mídia recebida**: o webhook baixa o arquivo pela Graph API e guarda no bucket `media`, em `<empresa>/meta/<instância>/`.
- **Status da instância**: "Conectado" quer dizer que o token e o número foram aceitos pela Meta (botão atualizar). Se o token for revogado, use **Credenciais** para trocar.

## 4. Peças técnicas
| Peça | Arquivo |
|---|---|
| Envio por provedor (inbox, agendamentos) | `src/lib/whatsapp/sender.server.ts` (`getSender`) |
| Cliente da Graph API e erros traduzidos | `src/lib/whatsapp/meta.server.ts` |
| Janela de 24h | `src/lib/whatsapp/window.ts` |
| Variáveis e parâmetros de template | `src/lib/whatsapp/meta-templates.ts`, `templates.server.ts` |
| Webhook | `supabase/functions/meta-webhook/index.ts` (GET: verificação; POST: assinatura `X-Hub-Signature-256`) |
| Parsing do webhook (testado) | `supabase/functions/_shared/meta-parse.ts` |
| Regras de entrada comuns aos dois webhooks | `supabase/functions/_shared/inbound.ts` |
| Envio do chatbot/automações | `supabase/functions/_shared/send.ts` |
| Banco | migration `drizzle/migrations/0005_meta_cloud_api.sql` (ver `BANCO_DE_DADOS.md`) |

Segurança:
- o token de cada instância (`instances.meta_access_token`) não tem GRANT para o navegador e só é lido pelo servidor;
- o webhook recusa eventos sem assinatura válida do App Secret.

## 5. Limitações atuais
- Não há cadastro embutido (Embedded Signup), então cada cliente informa os próprios IDs e token.
- Existe um único App Secret por plataforma: todos os números precisam estar em apps assinados pelo mesmo app. Números de apps diferentes exigiriam App Secret por instância.
- Reações, botões e listas recebidos viram texto. O envio de mensagens interativas (botões/listas) ainda não existe.
- Templates não são criados pelo Zapin, só sincronizados.
- Validado com payloads simulados no servidor em 04/12/2026: verificação, assinatura, texto, dedupe, status. **Ainda falta o teste com número real**: envio, mídia recebida, sync de templates e campanha.
