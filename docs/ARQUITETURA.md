# Arquitetura — Chatbot Zapfy

> Escrito em 04/12/2026 pelo Claude Code a partir da leitura do código-fonte (commit `39909ca`). Descreve o que **existe**, não o que foi planejado.

## 1. Visão geral

Sistema **multiempresa de atendimento por WhatsApp** (inbox compartilhado, chatbot, campanhas, agendamentos, CRM leve). A estrela-guia (`.lovable/north-star/north-star.md`) é: *todo cliente que manda mensagem recebe uma resposta*.

```
WhatsApp ⇄ Evolution API ──webhook──▶ Supabase Edge Function `evolution-webhook` (Deno)
                 ▲                              │ grava contacts/conversations/messages/webhook_events
                 │ REST (sendText/sendMedia…)   │ roda chatbot → respostas por palavra-chave → IA (fallback)
                 │                              ▼
   App TanStack Start (SSR + server functions) ⇄ Supabase (Postgres + RLS, Auth, Storage, Realtime, pg_cron)
                 ▲                              │
   Navegador (React 19) ◀──── Realtime ─────────┘
   pg_cron ──POST /api/public/hooks/run-schedules (1/min) e consolidate-groups (1/h)──▶ App
```

**[04/12/2026] Dois provedores por instância** (`instances.provider`): `evolution` (acima) ou `meta` (WhatsApp Cloud API: Graph API para enviar, Edge Function `meta-webhook` para receber). O app envia sempre por `src/lib/whatsapp/sender.server.ts` (`getSender`). Os dois webhooks usam as mesmas regras de entrada (`supabase/functions/_shared/inbound.ts`). Guia completo: `docs/META_CLOUD_API.md`.

## 2. Stack real

| Camada | Tecnologia |
|---|---|
| Framework | **TanStack Start** 1.168 (React 19, Vite 8, roteamento por arquivos `src/routes`) — **não** é Next.js nem SPA Vite puro |
| Build/config | `@lovable.dev/vite-tanstack-config` (já inclui tanstackStart, react, tailwind, tsconfig-paths, **nitro com alvo Cloudflare** no build, alias `@`) |
| UI | Tailwind CSS 4, shadcn/ui (Radix), lucide-react, sonner, recharts, `@xyflow/react` (editor de chatbot) |
| Dados no cliente | `@tanstack/react-query` + server functions (`createServerFn`) |
| Backend | Supabase (Postgres 15+, RLS, Auth, Storage, Realtime, pg_cron, pg_net, pg_trgm, Vault) |
| Edge Functions | `supabase/functions/evolution-webhook/index.ts` e `meta-webhook/index.ts` (Deno), código comum em `supabase/functions/_shared/` |
| WhatsApp | **Evolution API** (v1/v2, autohospedada) e/ou **WhatsApp Cloud API** da Meta (por instância) |
| IA | **Lovable AI Gateway** (`ai.gateway.lovable.dev`): chat (fallback do chatbot) e transcrição de áudio (`@lovable.dev/ai-gateway`, modelo `openai/gpt-transcribe`) |
| Validação | zod |
| Importação | papaparse (CSV), xlsx |
| Testes | vitest (5 arquivos `src/lib/*.test.ts`; **não há script `test` no package.json**) |
| Gerenciador | bun (`bun.lock`, `bunfig.toml`); npm também funciona |
| ORM | nenhum. `drizzle/schema.ts` é vazio; drizzle-kit serve só para migrations |

## 3. Estrutura de pastas

```
src/
  routes/                  rotas (arquivo = URL); routeTree.gen.ts é gerado (não editar)
    __root.tsx             shell HTML, providers (Theme, Auth, QueryClient)
    index.tsx, auth.tsx, forgot-password.tsx, reset-password.tsx   públicas
    _authenticated/        layout que exige sessão (redireciona p/ /auth)
    api/public/hooks/      endpoints HTTP chamados pelo pg_cron
  lib/*.functions.ts       server functions por módulo (middleware requireSupabaseAuth)
  lib/*.server.ts          código só de servidor (Evolution, transcrição, config)
  lib/*.ts                 utilitários puros (phone, media, retry, dedupe, rename) + testes
  components/              componentes de domínio; components/ui = shadcn
  integrations/supabase/   clients (browser, server/admin), middleware de auth, types gerados
supabase/functions/evolution-webhook/   Edge Function
supabase/migrations/       31 migrations históricas (jun–jul/2026)
drizzle/migrations/        4 migrations recentes (0000–0003)
docs/                      documentação
.lovable/                  plano e estrela-guia gerados pelo Lovable
```

## 4. Autenticação e autorização

- Supabase Auth (e-mail/senha). Cadastro público em `/auth` (`signUp`) → trigger `handle_new_user` cria `public.users` **e uma empresa nova** com o usuário como `admin`.
- Recuperação: `/forgot-password` → e-mail → `/reset-password`.
- `auth-provider.tsx` carrega sessão e perfil (`users.role`, `company_id`); `hasAnyRole()` é usado no menu.
- Server functions: `requireSupabaseAuth` (`integrations/supabase/auth-middleware.ts`) valida o Bearer e cria um cliente Supabase **com o JWT do usuário** (RLS vale). `auth-attacher.ts` anexa o token nas chamadas.
- **Usuário desativado:** o login é bloqueado no Auth (`ban_duration`, em `updateUser`), a RLS deixa de reconhecer a empresa dele e `requireSupabaseAuth` responde `ACCESS_DISABLED_MSG` (`lib/access.ts`); o `AuthProvider` encerra a sessão ao receber essa mensagem.
- **Login em duas etapas (opcional, por usuário):** código TOTP do Supabase Auth. A pessoa liga e desliga no próprio nome, no menu lateral (`security-dialog.tsx`); desligar pede o código. No login, `needsCode` (`lib/mfa.ts`) mostra `SecondStep`. A tela só orienta: quem barra é o banco (migration 0017), e `requireSupabaseAuth` responde `SESSION_INCOMPLETE_MSG` quando o perfil não pode ser lido.
  - Perdeu o celular: gestor desliga em Usuários (`disableUserMfa`, mesmas regras de quem pode gerenciar quem). Se nenhum gestor puder entrar, no servidor: `docker exec zapin-db psql -U supabase_admin -d postgres -c "delete from auth.mfa_factors where user_id=(select id from auth.users where email='EMAIL')"`.
  - Limite de tentativas do código no nginx (`zapin-codigo.conf`, gerado pelo `install-zapin.sh`): 10 seguidas e depois 1 por minuto, por conta.
- `supabaseAdmin` (`client.server.ts`, service role) é usado só depois de checar o papel no código: usuários, empresas, visões entre empresas, cron, transcrição.
- Papéis: `super_admin` > `admin` > `supervisor` > `operator`. Admin só gerencia usuários `operator/supervisor` que **ele mesmo criou** (`users.created_by`).
- **Atenção:** o controle por papel das telas é feito **no menu**. RLS isola por empresa, não por papel (ver `PROBLEMAS_E_PENDENCIAS.md`).

## 5. Rotas (telas)

| URL | Menu / papéis (menu) | Módulo de servidor | Função |
|---|---|---|---|
| `/` | — | — | redireciona conforme a sessão |
| `/auth`, `/forgot-password`, `/reset-password` | público | Supabase Auth | login, cadastro, recuperação |
| `/dashboard` | todos | dashboard | pendentes agora (destaque), em atendimento, fechadas hoje, números conectados; bloco "Hoje" e últimas conversas |
| `/conversations` | Atendimento — todos | inbox | inbox: abas Pendente/Aberto/Fechado, chat, envio de texto/mídia/áudio, notas internas, transferir, pegar, fechar/reabrir, responder (citação real no WhatsApp, `reply_to_message_id`), encaminhar, agendar, renomear (com histórico/desfazer), selecionar e apagar mensagens (super_admin), transcrever áudio, nova conversa, salvar contato, mesclar duplicatas. Aceita `?c=<conversationId>&m=<messageId>` |
| `/messages` | todos | inbox (`searchMessageHistory`) | busca no histórico de mensagens |
| `/transcripts` | todos | inbox | busca em transcrições de áudio |
| `/pipeline` | Funil — todos | pipeline, schedules | kanban de negócios (etapas, deals, histórico de movimentos) |
| `/instances` | todos (ações de admin) | instances, webhooks | criar instância na Evolution, QR Code, status, desconectar, excluir, reconfigurar e testar webhook |
| `/contacts` | todos | contacts, tags, custom-fields | CRUD, tags, campos personalizados, importação CSV/XLSX, telefone internacional; seleção em massa (aplicar/retirar tag, excluir) |
| `/templates` | super_admin, admin, supervisor | templates | modelos de mensagem (com exemplos "seed") |
| `/schedules` | idem | schedules | agendamentos once/daily/weekly/monthly + histórico de execuções |
| `/campaigns` | idem | campaigns | campanhas para todos / tag / manual; geram 1 `schedule` por destinatário |
| `/chatbots` | idem | chatbots | editor visual de fluxos (xyflow) |
| `/automations` | idem | automations | **respostas por palavra-chave** (`keyword_responses`), não a tabela `automations` |
| `/reports` | idem | reports | relatórios de campanhas, contatos e atendentes (exportação) |
| `/metrics` | idem | company-insights | métricas de conversa a partir de `activity_logs` |
| `/notifications` | todos | team-insights | central de notificações (recebida/fechada/encaminhada/transferida) com leitura por usuário |
| `/assignments` | super_admin, admin, supervisor | inbox, team-insights | "Responsáveis": atribuir/trocar atendente |
| `/attendants` | idem | team-insights | estatísticas por atendente (Gantt com badges) |
| `/company-overview` | idem | company-insights | visão por empresa (super_admin vê todas) + contatos inativos + alertas |
| `/ai` | idem | ai | configuração do agente de IA (habilitar, nome, modelo, prompt, temperatura, tokens, histórico) |
| `/queues` | super_admin, admin | queues | filas e membros |
| `/users` | super_admin, admin | users | convidar, editar, resetar senha, excluir, vincular instâncias |
| `/audit` | super_admin, admin | webhooks | auditoria de `webhook_events` legível + auditoria de conversas |
| `/settings` | super_admin, admin | company, platform | dados da empresa, logo (bucket `logos`), empresas (super_admin), Evolution global (super_admin) |
| `POST /api/public/hooks/run-schedules` | pg_cron | — | executa agendamentos vencidos |
| `POST /api/public/hooks/consolidate-groups` | pg_cron | — | mescla conversas de grupo duplicadas |

### Atualização automática da tela
- O build grava um número de versão no navegador e no servidor (`__APP_VERSION__`, em `vite.config.ts`). A tela logada (`useAutoUpdate`, em `src/lib/auto-update.ts`) pergunta ao servidor a cada 60 s, e ao voltar para a aba, se a versão mudou, e recarrega sozinha.
- Só recarrega com 30 s sem uso, sem texto digitado, janela aberta, áudio tocando ou gravação em andamento. Tela nova com trabalho que se perderia ao recarregar deve usar `useUpdateGuard(ocupada, salvar)`. O Atendimento volta para a mesma conversa e aba, com os rascunhos.

### Rascunhos e gravação por conversa
- No Atendimento, texto digitado, mensagem citada e nota interna são guardados por conversa (`src/lib/by-conversation.ts`) e, a cada mudança, no `sessionStorage` (`src/lib/inbox-resume.ts`), junto com a aba e a conversa aberta. Sobrevivem à troca de tela e ao recarregar; somem ao fechar a aba do navegador ou ao sair da conta. No celular, voltar ao Atendimento mostra a lista. Nada do que o atendente começou pode depender apenas de `selectedId` na hora de enviar.
- A gravação de áudio guarda a conversa em que começou e é enviada para ela. Com outra conversa aberta, uma faixa no topo mostra para quem é.

### Mensagens que não saíram
- Texto e áudio gravado passam por uma fila fora da tela (`src/lib/outbox.ts`): o envio continua, e a falha fica guardada, mesmo que o atendente vá para outra tela. A lista mostra "Mensagem não enviada" e o balão tem "Tentar de novo" e "Descartar".
- Texto que falhou volta depois de recarregar. Áudio fica só na memória: enquanto houver um não enviado, a tela não se atualiza sozinha (`useOutboxGuard`) e o navegador avisa antes de fechar.
- Ao tentar de novo, o áudio que já subiu para o armazenamento não sobe outra vez (`audio.path`).
- Não cobre: arquivo anexado ainda não enviado e gravação em andamento, que se perdem ao sair do Atendimento.

### Cabeçalho estreito, botões da mensagem e número da nova conversa
- **Cabeçalho:** abaixo de 640px e entre 768 e 1024px a coluna da conversa é estreita. Ali, Transferir e Buscar ficam só no menu "⋯" e "Pegar atendimento" vai para cima do campo (`HEADER_WIDE` e `HEADER_NARROW`). O telefone some quando não cabe; continua nos dados do contato.
- **"(desconectado)"** só aparece quando o servidor informa o estado do número; enquanto a conversa carrega, a etiqueta fica neutra.
- **Lista pelo teclado:** é uma parada só no Tab (`tabStopId`); setas, Home e End andam sem abrir, porque abrir marca como lida. Enter abre e leva ao campo. O texto falado em cada linha vem de `conversationLabel` (`src/lib/conversation-label.ts`).
- **Leitor de tela:** a mensagem que o cliente manda na conversa aberta é falada por uma região `role="log"` escondida; a conversa que abre e as antigas não são.
- **Foco ao fechar janela:** volta a quem abriu (`src/lib/return-focus.ts`, usado em `ui/dialog`, `ui/alert-dialog` e no visualizador de fotos). Se a ação já levou o foco a outro lugar, ele fica lá.
- **Hora da mensagem:** fica ao lado do texto curto e desce sozinha quando não cabe (`metaInline`).
- **Menu lateral em tela baixa:** o fim esmaece e mostra uma seta enquanto houver itens abaixo (`moreBelow` em `app-sidebar.tsx`).
- **Largura da mensagem:** 75% da coluna, até 65 caracteres "0" (`65ch`), para não cansar em monitor largo.
- **Janela do contato:** o título repete o nome da ação do menu: Editar contato, Salvar contato (sem nome) ou Editar grupo.
- **Renomear** fica no menu "⋯" da conversa aberta, não mais em cada linha da lista. Vale para contato e grupo.
- **Responder e encaminhar:** 28px com mouse, 36 x 44px no toque.
- **Nova conversa:** já vem com o último número usado naquele navegador pelo usuário (`inbox:new-instance:<id>`), depois o da conversa aberta, depois o único conectado (`src/lib/default-instance.ts`). Com mais de um número, o botão diz "Enviar por X".

### Busca na lista e "Só as minhas"
- **Trecho encontrado:** na busca, `listConversations` devolve `match_text`, o trecho da mensagem mais recente que bateu, por texto ou transcrição de áudio (`searchExcerpt` em `src/lib/highlight.ts`). A lista mostra esse trecho marcado no lugar da última mensagem. Se o nome ou o telefone bateu, mostra a última mensagem, mesmo que alguma mensagem também contenha o termo.
- **Abrir na mensagem:** junto vem `match_id`. O clique no resultado abre a conversa nessa mensagem (`openAt`), buscando as páginas anteriores se preciso. "Ir para a última" aparece enquanto a tela está parada nela. Quem bateu pelo nome ou telefone abre no fim, como sempre.
- **Limpar:** botão "x" no campo ou Esc com o cursor nele.
- **Abas na busca:** contam os resultados (`countByStatus`), não o total geral.
- **"Apenas as minhas"** é lembrado por usuário e navegador (`inbox:mine:<id>`). Enquanto está ligado, o botão "Só as minhas" fica à vista na lista. Na aba Pendentes ele vira "Minhas e sem responsável": a lista, a contagem e a busca feita nessa aba trazem também as pendentes sem responsável (`with_unowned`, `src/lib/mine-filter.ts`). As de outro atendente ficam de fora. Abertas, Fechadas e Todas mostram só as da pessoa, então "Todas" pode ser menor que a soma das abas.

### Mensagem recusada pelo WhatsApp
- `failed` é a que nem saiu do Zapin; `error` é a que saiu e o WhatsApp avisou depois que não entregou (gravado por `updateMessageStatus`). Regras em `src/lib/refused.ts`.
- **Balão:** "Não entregue" em vermelho e "Enviar de novo". Texto volta pela fila de envio; foto, vídeo, áudio e documento saem por `forwardMessages` para o mesmo contato e número. A recusada fica na conversa, e o botão some quando a mesma mensagem é enviada outra vez. Robô, campanha e template mostram só "Não entregue".
- **Lista:** `listConversations` devolve `refused` quando a última mensagem enviada por uma pessoa foi recusada (nas 30 últimas da conversa). A marca sai quando outra mensagem é enviada ou a conversa é fechada.
- O motivo da recusa não é guardado em `messages`: precisaria de coluna nova.
- A recusada não conta como resposta em `waiting_since`: o cliente continua em "Esperando resposta", desde quando já esperava.

### Limite de texto, microfone, agendamento e barra de resposta
- **Texto longo:** o servidor aceita até 4.000 caracteres (`MESSAGE_MAX`, em `src/lib/message-limit.ts`). O campo mostra a contagem a partir de 3.800 e, acima do limite, diz quanto tirar e não envia. Erro de validação do servidor nunca aparece em JSON (`friendlyError`).
- **Microfone:** `micErrorText` (`src/lib/mic-error.ts`) separa bloqueio do navegador, bloqueio do sistema, falta de microfone e uso por outro programa.
- **Agendar:** data e hora sempre no horário de São Paulo (`src/lib/schedule-when.ts`), inclusive a sugestão inicial. A janela recusa horário que já passou, e `createSchedule` também, para as duas telas que agendam (o servidor tolera 1 minuto a mais). Depois de agendar, o rascunho da conversa é limpo.
- **"Respondendo a":** fica no fluxo, acima do campo, e empurra as mensagens; não cobre a última.

### Janelas, carregamento, respostas rápidas e busca
- **Janela com algo digitado:** clicar fora não fecha (`keepIfDirty`, em `src/lib/keep-dialog.ts`). Usada em Nova conversa, contato, Transferir, Agendar, Renomear e anexo com legenda ou em envio. Esc, "x" e Cancelar continuam fechando e descartam.
- **Conversa carregando:** sem `conv`, cabeçalho e painel mostram esqueleto e as ações ficam desativadas; nunca "Sem responsável" ou "Sem fila" por falta de dado. Se a carga falhar, aparece "Tentar de novo".
- **Respostas rápidas:** botão de raio no campo vazio, ou "/". Some com texto digitado, porque o modelo substitui o texto. Mostra até 50, e "/" sozinho não é enviado.
- **Fechar a busca da conversa** (Esc, "x" ou lupa) devolve o cursor ao campo de mensagem.

### Vários arquivos, agendadas, avisos e topo da lista
- **Vários arquivos:** escolher, colar ou arrastar até 10 de uma vez, 50 MB cada (`src/lib/attachments.ts`, `AttachmentDialog`). Cada um tem a própria legenda e vira uma mensagem, na ordem; a citação vai só no primeiro. Se um falhar, o envio para, e ele e os seguintes ficam na janela.
- **Agendadas:** o painel do contato lista o que ainda vai sair (`ContactSchedules`, `listContactSchedules`), com cancelar. Campanha não aparece ali. `cancelSchedule` só cancela o que está pendente e não está sendo enviado naquele instante.
- **Avisos:** no Atendimento, abrem sobre o começo das mensagens (ou da lista, no celular), não sobre o cabeçalho: `useToastsBelow` define `--toast-top` e `--toast-right`, usados no `Toaster`. Nas outras telas, no canto de sempre.
- **Topo da lista:** "Esperando" e as filas ficam numa linha só, que rola para o lado. Ao selecionar conversas, só os filtros ligados continuam à vista.

### Pegar e transferir várias conversas
- Em "Selecionar conversas". **Pegar** (`claimConversations`) só muda as que `canClaim` aceita e que continuam sem responsável no momento da gravação; as outras ficam como estão, e o aviso diz quantas.
- **Transferir** (`transferConversations`, mesma janela `TransferModal` com `bulk`) vai para um atendente ou uma fila. A janela avisa quantas já são de outro atendente. Cada uma ganha registro e nota interna, como na transferência de uma só; as que já estavam lá não.
- **Desfazer:** `releaseConversations` e `undoTransfers` só mexem no que ninguém mudou depois. Até 1000 por vez, em lotes de 50 (`inChunks`). Regras puras em `src/lib/bulk-assign.ts`.

### Responder numa conversa fechada
- Enviar texto, áudio, arquivo ou modelo aprovado reabre a conversa (`afterReply` em `inbox.functions.ts`), com `conversation_opened` em `activity_logs`. O responsável continua o mesmo; sem responsável, fica com quem respondeu, menos em grupo.
- Se o envio falhar, continua fechada. Encaminhar, agendar, campanha e robô não reabrem.
- A faixa "Conversa fechada", acima do campo, diz com quem ela fica (`reopenHint` em `src/lib/claim.ts`). O aviso "Conversa reaberta" traz "Fechar de novo".

### Espera do cliente até a resposta
- `listConversations` devolve `waiting_since`, calculado em `src/lib/waiting.ts`: a **primeira** mensagem do cliente que ninguém respondeu. Insistir não zera a espera. Olha as 30 últimas mensagens de cada conversa e o último fechamento em `activity_logs`, porque conversa reaberta não herda o que ficou para trás. Reação não puxa a espera. Se a consulta falhar, vale a última mensagem do cliente (`[espera]` no log). Sem coluna nova.
- Consultas com lista de ids: no máximo 50 por vez (`inChunks` e `chunk`, em `src/lib/in-chunks.ts`). Vale para ler, alterar e apagar. Para filtrar por etiqueta, usar a junção `contact_tags!inner`, sem lista de ids. Com cerca de 90, o cabeçalho `Content-Location` passa do limite do nginx e vem erro 502.
- "Aguardando há mais tempo" (padrão em Pendentes) segue essa espera (`waitingFirst`); as já respondidas ficam depois.
- A espera termina quando uma pessoa responde (Zapin ou celular) ou a conversa é fechada. Abrir a conversa não termina. Mensagens de robô, resposta automática, IA e campanha ou agendada não contam como resposta.
- Conta desde a última mensagem do cliente. "Próxima ao fechar" usa a mesma regra. Em grupo vale a não lida, como antes.
- **Filtro "Esperando resposta":** botão abaixo das abas, com a quantidade na aba e na fila abertas; ordena da espera mais longa para a mais curta (`onlyWaiting`). Some em Fechadas, durante a busca e quando ninguém espera (ligado, continua à vista mesmo com zero). Lembrado por atendente neste navegador (`inbox:waiting:<usuário>`).

### Lista compacta e dados do contato
- **Lista:** quem espera resposta mostra "há 14 min" no lugar do horário (o horário fica ao passar o mouse). Cor em `waitTone`: até 5 min neutro, até 1 h laranja, depois selo vermelho. "Pendente" e "Fechada" só aparecem na aba Todas e em "Em outras abas"; "Novo" continua. A terceira linha existe só quando há fila.
- **Painel:** `src/components/contact-details.tsx` mostra etiquetas, empresa, CPF/CNPJ (`src/lib/tax-id.ts`), cidade, e-mail e observações, só os preenchidos, com atalho para a janela de editar que já existia. Os dados vêm no `getConversation`, sem consulta a mais.

### Encaminhar, "atendente" e atalhos
- **Encaminhar:** uma janela só, `ForwardMessagesModal`, para uma ou várias mensagens (a antiga `ForwardModal` saiu). Sem busca, lista as conversas recentes do número escolhido; com busca, primeiro quem já tem conversa, depois os demais contatos (`src/lib/forward-targets.ts`). Até 20 contatos por vez. Mensagem não suportada não pode mais ser encaminhada.
- **Vocabulário:** o papel `operator` aparece como "Atendente". "Responsável" é quem cuida de uma conversa. As notas antigas de transferência continuam com "Operador:".
- **Atalhos:** "Atalhos do teclado" no menu "⋯" da lista e `Ctrl + /`, que funciona também durante a digitação.

### Desfazer a transferência e Esc na resposta
- **Painel do contato:** trocar responsável ou fila ali usa `transferConversation`, com a mesma nota e o mesmo registro da janela "Transferir".
- **Desfazer:** `undoTransfer` (`src/lib/inbox.functions.ts`) devolve a conversa só se ela ainda estiver com quem recebeu; senão, avisa e não mexe. A nota da transferência fica, e entra outra: "Transferência desfeita.". O evento `conversation_transferred` também fica, então a métrica "Transferidas" conta a que foi desfeita.
- **Esc:** cancela a resposta citada, mantendo o texto. Respostas rápidas, busca, menus e janelas abertas fecham primeiro.
- **Textos:** no Atendimento e nos erros de envio, "número de WhatsApp" no lugar de "instância". A tela "Instâncias" e as telas de administração mantêm o nome.

### Próxima conversa, textos do balão e gaveta do contato
- **Próxima ao fechar:** o aviso "Conversa fechada" oferece quem espera resposta há mais tempo na aba e fila abertas ou, sem ninguém esperando, a de baixo na lista. Nunca a de outro atendente (`src/lib/next-conversation.ts`).
- **Textos do balão:** `friendlyText` (`src/lib/message-text.ts`) troca, só na tela, "[mensagem não suportada: x]" e o JSON cru gravado até 12/12/2026. Localização vira link do Google Maps. O banco não muda.
- **Gaveta do contato:** com menos de 1200px livres ao lado do menu (`PANEL_BESIDE_MIN`, medido na tela e não pela largura da janela, porque o menu fixo aberto toma 208px), responsável, fila e notas abrem ao tocar no nome do contato, no botão de painel do cabeçalho (a partir de 1024px) ou em "Dados, fila e notas" no menu. É o mesmo `contextPanel` da coluna da direita.

### Busca em todas as abas e botão de mensagens novas
- **Busca:** com texto no campo, `listConversations` recebe `status: "all"` e olha as 1000 conversas mais recentes (sem busca, 300). A tela mostra primeiro as da aba e fila abertas e, abaixo, "Em outras abas". Comparação em `matchesSearch` (`src/lib/conv-search.ts`): ignora acento e aceita telefone formatado. O texto das mensagens antigas ainda diferencia acento, porque é procurado no banco.
- **Mensagens novas:** quem está lendo as antigas vê "2 novas" acima do campo. Conta só as do cliente depois da última vista (`countNewAfter`); some ao chegar ao fim.

### Arrastar arquivo, aviso de mensagem e desfazer
- **Arrastar:** soltar sobre a conversa aberta abre a mesma prévia de colar. Fora dela, soltar não faz nada; sem esse bloqueio o navegador abriria o arquivo no lugar do Zapin. Pasta e áudio são recusados com aviso.
- **Aviso de mensagem:** um por conversa (`id` `msg-<conversa>`), com nome, fila e contagem; "Abrir" leva à conversa. Texto em `inboundAlertText` (`src/lib/inbound-alert.ts`).
- **Quem é avisado:** `createInboundNotifier` avisa das conversas da pessoa e das sem responsável (`concernsMe`), consultando o responsável a cada mensagem. Não avisa da conversa aberta com a aba visível, nem de grupo com "Mostrar grupos" desmarcado. Conversa ainda "fechada" avisa todos: o webhook grava a mensagem antes de mandá-la para Pendentes sem responsável. Se a consulta falhar, avisa.
- **Som:** `src/lib/alert-sound.ts` e `SoundToggle`, no topo do Atendimento; a escolha fica no navegador (`inbox:sound_off`). Silenciar não tira o aviso da tela.
- **Desfazer:** `closeConversations` devolve a situação anterior e `undoCloseConversations` a restaura, só nas que continuam fechadas, com `conversation_opened` em `activity_logs`. Os avisos com "Desfazer" ficam 10 s.
- **`markOwnChange`** (`company-alerts.tsx`): quem fechou ou desfez não recebe também o aviso geral "Uma conversa foi fechada", que cobria o botão. Os outros gestores continuam recebendo.

### Campo de digitar, colar arquivo e apagar
- **Campo:** cresce até 6 linhas e depois rola. A altura vem de uma cópia invisível do texto, sem cálculo em JavaScript; as duas precisam ter o mesmo espaçamento e a mesma fonte.
- **Colar:** `src/lib/paste-file.ts`. Imagem, vídeo, documento e áudio abrem a prévia; o áudio pode ser ouvido antes e não tem legenda. Se houver texto junto (Word, Excel), cola o texto. Na legenda, Enter envia e Shift+Enter quebra a linha.
- **Apagar:** toda confirmação de exclusão usa o botão vermelho (`buttonVariants({ variant: "destructive" })`). Em conversas, mostra a quantidade e até 5 nomes.

### Responsável, filtro por fila e datas no Atendimento
- **Responsável:** aparece em cada linha da lista ("Você" ou o nome curto, de `src/lib/owner-name.ts`). Some com "Apenas as minhas" ligado, menos em Pendentes.
- **Filtro por fila:** a legenda da barra filtra a lista e os números das abas (`src/lib/queue-filter.ts`, `queue_id` em `conversationStatusCounts`). Fica em `localStorage` (`inbox:queue:<usuário>`), por navegador. A barra só aparece com conversas em mais de uma fila, contando "Sem fila", ou com filtro ativo.
- **Datas:** `groupByDay` em `src/lib/conversation-time.ts` separa as mensagens por dia, no horário do navegador; o nome do dia acompanha a rolagem.

### Carregando, sem internet e falha
- `src/lib/load-state.ts` decide o que mostrar no lugar dos dados. Texto de "vazio" só aparece depois de um carregamento que deu certo.
- Com dados já na tela, a falha vira uma faixa no topo e a lista continua visível.

### Padrão de tela (UI)
- Toda tela usa `<AppShell title="…">` (título obrigatório, aparece na barra superior) e, no topo do conteúdo, `<PageHeader title description actions />` (`src/components/app-shell.tsx`). O botão principal ("Novo <item>") vai em `actions`, à direita. Exceções: Atendimento e editor de chatbot, que são áreas de trabalho de altura total.
- O espaçamento vem só do `<main>` do AppShell (`p-4 md:p-6`). As telas não acrescentam padding próprio. Formulários (Configurações, IA) limitam a largura a `max-w-3xl`, alinhados à esquerda.
- Menu lateral (`app-sidebar.tsx`) em grupos por tarefa: Atender, Engajar, Automatizar, Acompanhar e Configurar. Cada item mantém seus papéis; o grupo some quando o usuário não tem nenhum item.
- O menu lateral fica reduzido por padrão (`src/lib/sidebar-pin.ts`, preferência por navegador em `menu:pinned`). Abre por cima da página ao passar o mouse ou navegar pelo teclado, sem mover os itens de altura, e recolhe ao escolher uma função ou ao sair. Fica aberto só pelo alfinete, pelo botão do topo ou Ctrl+B. Reduzido, um ponto no ícone avisa pendências. No celular não mudou.
- Identidade visual "padrão da categoria" (ver `DESIGN.md`): marca Zapin (`zapin-mark.tsx`), fonte Inter, tokens em `src/styles.css` (fundo branco, menu cinza-claro, ação em verde #16A34A). Tema padrão claro.
- Filas aparecem sempre como `QueueChip` (ponto colorido + nome); 12 cores sugeridas em `src/lib/fibers.ts`. A lista de Atendimento mostra `QueueFiberBar` com a proporção de conversas por fila quando há mais de uma fila.
- Atendimento: topo da lista com busca, "Filtros" (ordenação, só minhas, grupos) e menu ⋯ (selecionar, mesclar). Linha mostra horário relativo (`formatListTime`) e espera do cliente com cor por prazo (`src/lib/conversation-time.ts`: até 5 min, até 1 h, atrasado). Em Pendentes, a ordem padrão é quem espera há mais tempo.
- Clique duplo: o botão principal do cabeçalho ignora cliques por 800 ms depois de trocar de ação (`SWAP_GUARD_MS`), porque todas as ações ocupam o mesmo lugar.
- Cabeçalho do chat: uma ação principal (Pegar atendimento, Iniciar atendimento, Fechar ou Reabrir), Transferir e o resto no menu ⋯.
- Abrir uma conversa põe o cursor no campo de mensagem (só com mouse; no toque não, para o teclado não subir) e mostra a última mensagem, mesmo quando fotos e vídeos terminam de carregar depois. Clicar de novo na conversa aberta volta ao fim. Um `ResizeObserver` na lista (`messagesRef`) acompanha qualquer mudança de altura; só rolar para cima tira a tela do fim, nunca o crescimento do conteúdo.
- **Fotos dos contatos** (lista e topo da conversa): `listContactPhotos` (`contact-photos.functions.ts`) devolve o link por conversa que o usuário enxerga. Usa o que a Evolution já guarda (`/chat/findContacts`, releitura a cada 10 min) e só consulta o WhatsApp (`/chat/fetchProfilePictureUrl`) para link ausente ou perto de vencer, até 20 por chamada e 4 ao mesmo tempo; contato sem foto pública é consultado de novo em 24 h. O cache fica na memória do serviço. Nada vai para o banco nem para o disco: o navegador baixa a foto direto do WhatsApp. Sem foto, aparece a inicial. A API oficial da Meta não fornece foto.
- Responder: vale para texto, foto, áudio, vídeo, documento, figurinha e localização. A resposta pode ser texto, arquivo ou áudio. `quotedContent` (`src/lib/whatsapp/quoted.ts`) monta a citação no formato da Evolution; na Meta vai só o id (`context.message_id`).
- Busca dentro da conversa: lupa no cabeçalho (no celular, no menu "...") ou Ctrl+F. Usa `searchMessageHistory` com `conversation_id` (texto, legenda e transcrição; até 200 resultados, da mais nova para a mais antiga). Enter vai para a mais antiga, Shift+Enter para a mais recente, Esc fecha. A mensagem atual ganha contorno âmbar e o termo é marcado em todas as mensagens da tela (`lib/highlight.ts`). Se a mensagem ainda não foi carregada, a tela busca páginas anteriores até achá-la.
- Atalhos: Ctrl+K busca, Ctrl+F busca nesta conversa, Alt+↓/↑ troca de conversa, Alt+P pega ou inicia, Alt+C fecha, Alt+T transfere, Alt+N vai para os avisos na tela (o padrão do sonner era Alt+T), "?" mostra a legenda. "/" no campo de mensagem abre as respostas rápidas (modelos de texto locais, `listQuickReplies`; `{{nome}}` vira o primeiro nome).
- Telefones na tela: `formatPhoneDisplay` e `contactDisplayName` de `src/lib/phone.ts`. Plural: `plural()` de `src/lib/utils.ts`.

## 6. Módulos de servidor (`src/lib`)

| Arquivo | Principais funções |
|---|---|
| `inbox.functions.ts` (1477 linhas) | listConversations, conversationStatusCounts, getConversation, getMessages, markConversationRead, sendInboxMessage/Media/Audio, setConversationStatus, claimConversation, transferConversation, startNewConversation, forwardMessages, deleteMessages, closeConversations, deleteConversations, renameConversation, listRenameHistory, undoLastRename, scanDuplicateConversations, mergeDuplicateGroup, listConversationAudit, transcribeMessage, searchMessageHistory, notas, listas auxiliares |
| `evolution.server.ts` | cliente da Evolution: createInstance, connect, connectionState, logout, delete, sendText, sendMedia, sendWhatsAppAudio, whatsappNumbers, setWebhook. Credenciais: `platform_settings` → fallback `EVOLUTION_API_URL/KEY` |
| `evolution-errors.ts` | traduz erros da Evolution para pt-BR |
| `instances.functions.ts` | CRUD de instâncias, QR (`readInstanceQr`: não conecta se já estiver conectada e espera a volta automática antes de abrir conexão; a janela relê o código a cada 4 s e fecha ao conectar), status, configureWebhook (URL = `SUPABASE_URL/functions/v1/evolution-webhook` + token) |
| `webhooks.functions.ts` | listagem/auditoria de webhook_events, testWebhook, consolidateGroupConversations |
| `contacts.functions.ts` | CRUD, normalizePhone, bulkImportContacts, bulkTagContacts, bulkDeleteContacts |
| `phone.ts` | países/DDI, `toWaNumber`, regra do 9º dígito brasileiro (`isLegacyBrazilian`) |
| `campaigns.functions.ts` | cria campanha + destinatários + schedules escalonados (delay aleatório entre min/max) |
| `schedules.functions.ts` | CRUD e `computeNextRunAt` (usado também pelo cron) |
| `chatbots.functions.ts` | fluxos, salvar grafo (blocos e conexões) |
| `automations.functions.ts` | respostas por palavra-chave |
| `ai.functions.ts` | get/update `ai_config` |
| `pipeline.functions.ts`, `queues.functions.ts`, `tags.functions.ts`, `custom-fields.functions.ts`, `templates.functions.ts` | CRUDs |
| `users.functions.ts`, `company.functions.ts`, `platform.functions.ts` | administração (service role após checagem de papel) |
| `company-insights.functions.ts`, `team-insights.functions.ts`, `dashboard.functions.ts`, `reports.functions.ts` | leituras agregadas |
| `transcribe.server.ts` | baixa o áudio do bucket `media` e transcreve pelo AI Gateway |
| `media.ts` | `MEDIA_SIGNED_URL_TTL_SECONDS` (5 anos) e `planForward` |
| `conversation-dedupe.ts`, `retry.ts`, `conversation-rename.ts` | lógica pura testada |

## 7. Fluxos principais

### 7.1 Mensagem recebida (`evolution-webhook`; `meta-webhook` segue os passos 4–8 via `_shared/inbound.ts` → `storeInbound`)
1. Valida o header `apikey` / `Authorization: Bearer` = `EVOLUTION_WEBHOOK_TOKEN` (sem o token → 401).
2. Localiza a instância por `instance_name` (desconhecida → grava `webhook_events` com `unknown_instance` e responde 200).
3. `MESSAGES_UPSERT`: ignora `status@broadcast`; grupo = JID `@g.us` (o contato do grupo usa o JID como "telefone"; o nome vem de `groupMetadata.subject` ou de `group/findGroupInfos`).
4. `ensureContact` (único por empresa+telefone) → `ensureConversation` (único por empresa+instância+contato; select→insert→reselect com retry). Conversa nova: `pending` (individual) ou `open` (grupo).
5. Deduplica por `remote_message_id`. Mídia: base64 inline ou `getBase64FromMediaMessage` → bucket `media/<company_id>/…` → URL assinada de 5 anos. No self-host a função troca o endereço interno (`SUPABASE_URL` = `http://api-gw:8000`) pelo público (`SUPABASE_PUBLIC_URL`) antes de gravar o link (`toPublicUrl`).
6. Insere a mensagem (`received` / `sent` se fromMe) e atualiza `last_message`, `unread_count` e `last_inbound_at` (janela de 24h da Meta). Entrada em conversa `closed` → volta para `pending` e perde o responsável (exceto grupos).
7. Trigger `log_conversation_received` grava `activity_logs` (métricas/notificações).
8. Inbound individual → **runChatbot**: retoma sessão ativa ou procura fluxo ativo (`any_message`, `keyword`, `first_message`); sem fluxo → **respostas por palavra-chave** → **IA** (se `ai_config.enabled` e `LOVABLE_API_KEY`).
9. `MESSAGES_UPDATE` → status (delivered/read, sem regredir; também em `campaign_recipients` pelo `remote_message_id`); `CONNECTION_UPDATE` → status/telefone da instância (aviso com `date_time` mais antigo que o último já aplicado é registrado, mas ignorado: a Evolution reenvia avisos atrasados; `_shared/connection-order.ts`); `QRCODE_UPDATED` → `connecting`.
   - **Mensagem editada:** o texto novo chega no próprio `MESSAGES_UPSERT`, criptografado (`secretEncryptedMessage`, tipo 2). `_shared/edited-message.ts` abre com o segredo que veio na mensagem original, buscado em `webhook_events` perto da hora dela: **apagar esses eventos com menos de 1 dia impede ler a edição**. Edição sem criptografia vem em `MESSAGES_EDITED`. Os dois caminhos usam `storeEdit`, que não dispara o robô. Sem o segredo (mensagem enviada pelo Zapin e editada no celular), só marca como editada.
10. Sempre grava `webhook_events` e `instances.webhook_last_event_at`.

### 7.2 Mensagem enviada pelo atendente
`sendInboxMessage` → `toWaNumber(phone)` → `getSender(instância)` (Evolution `sendText` ou Meta `POST /{phone_number_id}/messages`; na Meta, fora da janela de 24h só `sendInboxTemplate`) → insere em `messages` com `remote_message_id` (com retry e checagem idempotente; o webhook depois deduplica). Mídia/áudio: upload no bucket `media` e `sendMedia`/`sendWhatsAppAudio`.

### 7.3 Ciclo da conversa
`pending` (nova, sem responsável) → **Pegar atendimento** (`claimConversation`: `open` + `assigned_user_id`) ou **Transferir** → **Fechar** (`closed`) → nova mensagem do cliente → `pending`. Ações gravam `activity_logs` (`conversation_opened/closed/transferred`, `messages_forwarded`) por `logConvEvent`.

Regras de quem atende (`src/lib/claim.ts`):
- **Iniciar atendimento** aparece, no lugar do Pegar, para o responsável de uma conversa ainda pendente (transferida a ele). `startConversation` só abre se ela continuar pendente e com ele; "Desfazer" devolve para Pendentes, com o mesmo responsável (`canStart` em `src/lib/claim.ts`).
- **Pegar** aparece em toda conversa sem responsável, pendente ou aberta (o robô transfere para a fila como aberta). Grupo só quando pendente. Em Abertas, a linha mostra "Sem dono".
- Só pega se ninguém pegou: a condição vai no próprio UPDATE. Quem perde a disputa vê o nome de quem pegou.
- **Responder a uma pendente que já é da pessoa também inicia** (`startOwn`, o mesmo do botão), com "Desfazer". Resposta de quem não é o responsável não muda nada.
- **Responder a uma pendente sem dono já pega** (texto, áudio, arquivo e template), depois de a mensagem sair (`claimOnReply`). Em aberta sem dono, responder não pega.
- Os dois têm "Desfazer" (`releaseConversation`), que só vale se a conversa ainda for de quem pegou. No template da Meta não há aviso nem Desfazer.

### 7.4 Agendamentos e campanhas
Campanha → linhas em `campaign_recipients` + um `schedule` (`once`) por contato, com `next_run_at` escalonado. pg_cron (1/min) → `run-schedules` (até 50 por vez): envia pelo provedor da instância (Meta: só template aprovado, `buildTemplateComponents`), grava `schedule_executions`, marca `sent`/`error` ou calcula o próximo `next_run_at` (recorrentes); atualiza contadores/status da campanha.

### 7.5 Chatbot
Blocos suportados pelo editor e pelo runtime: `start`, `send_text`, `question` (salva a resposta em `config.save_var`), `condition` (por `condition_value` contido no texto), `delay` (até 30 s), `transfer` (define `queue_id`, status `open`), `end`. Variáveis em `chatbot_sessions.variables`. **Ver divergência com o CHECK do banco em `BANCO_DE_DADOS.md` §3.**

### 7.6 Realtime no cliente
- `conversations.tsx`: canal `inbox-<company_id>` (conversations/messages) e `webhook-failures` (webhook_events).
- `company-alerts.tsx`: canal único `company-alerts`, montado uma vez na sidebar; as páginas só leem o store.

## 8. Dependências externas e configuração

| Item | Onde | Obrigatório |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` (+ `VITE_*`) | `.env` (versionado, chave pública) | sim |
| `SUPABASE_SERVICE_ROLE_KEY` | servidor da app e Edge Function | sim (não está no `.env`; o Lovable injeta) |
| `EVOLUTION_WEBHOOK_TOKEN` | servidor da app **e** Edge Function (mesmo valor) | sim |
| `EVOLUTION_API_URL`, `EVOLUTION_API_KEY` | fallback se `platform_settings` estiver vazio | opcional |
| `LOVABLE_API_KEY` | Edge Function (IA). A transcrição usa `@lovable.dev/ai-gateway` no servidor; a variável que a lib lê **PRECISA DE VALIDAÇÃO** (node_modules não instalado na análise) | só para IA/transcrição |
| Segredo Vault `cron_run_schedules` + jobs pg_cron | banco | sim, para agendamentos |
| Buckets `media`, `logos` (+ `knowledge`, `imports`) | Storage | sim |
| Evolution API acessível e apontando o webhook | externo | sim |

Detalhes para rodar fora do Lovable: `docs/INSTALACAO_DEPLOY.md`.
