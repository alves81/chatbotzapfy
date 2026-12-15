# Banco de dados

Banco PostgreSQL gerenciado pelo Lovable Cloud (Supabase por baixo). Todos os dados de aplicação ficam no schema `public`. Funções de segurança ficam em `app_private` (não expostas pela API).

> Levantamento feito por consulta direta ao catálogo do banco em 03/12/2026. Nenhum dado pessoal foi copiado para esta documentação.
>
> **Revisado em 04/12/2026 (Claude Code)** comparando com `supabase/migrations/`, `drizzle/migrations/`, `src/integrations/supabase/types.ts` e o código. As 34 tabelas e todas as colunas conferem com `types.ts`. Correções e divergências estão marcadas com **[REVISÃO]**. Ver também `docs/PROBLEMAS_E_PENDENCIAS.md`.

## 1. Modelo multiempresa (multi-tenant)

- Quase toda tabela tem `company_id uuid NOT NULL` → `companies.id`.
- O isolamento é feito por **RLS**: a política padrão `tenant_all` (FOR ALL, `authenticated`) exige `company_id = app_private.get_company_id(auth.uid())`.
- `public.users` (perfil do sistema, 1:1 com `auth.users`) guarda `company_id` e `role`.
- O papel `super_admin` enxerga tudo em algumas tabelas (`companies`, `users`, `activity_logs` leitura, `webhook_events` leitura, `platform_settings`). Nas demais tabelas o super admin **também** fica limitado à própria empresa pela RLS; as telas que cruzam empresas (Visão por empresa, Métricas) usam o cliente administrativo no servidor **depois** de checar o papel (`src/lib/company-insights.functions.ts`, `src/lib/team-insights.functions.ts`).

## 2. Diagrama ER (principais relações)

```mermaid
erDiagram
  companies ||--o{ users : "company_id"
  companies ||--o{ instances : ""
  companies ||--o{ contacts : ""
  companies ||--o{ conversations : ""
  companies ||--o{ activity_logs : ""
  users ||--o{ users : "created_by"
  contacts ||--o{ conversations : "contact_id"
  instances ||--o{ conversations : "instance_id"
  users ||--o{ conversations : "assigned_user_id"
  queues ||--o{ conversations : "queue_id"
  conversations ||--o{ messages : "conversation_id"
  conversations ||--o{ internal_notes : ""
  conversations ||--o{ deals : ""
  contacts ||--o{ contact_tags : ""
  tags ||--o{ contact_tags : ""
  contacts ||--o{ contact_custom_values : ""
  custom_fields ||--o{ contact_custom_values : ""
  queues ||--o{ queue_users : ""
  users ||--o{ queue_users : ""
  pipeline_stages ||--o{ deals : ""
  deals ||--o{ deal_history : ""
  templates ||--o{ campaigns : ""
  instances ||--o{ campaigns : ""
  tags ||--o{ campaigns : "recipient_tag_id"
  campaigns ||--o{ campaign_recipients : ""
  campaigns ||--o{ schedules : ""
  schedules ||--o{ campaign_recipients : "schedule_id"
  schedules ||--o{ schedule_executions : ""
  contacts ||--o{ schedules : ""
  templates ||--o{ schedules : ""
  chatbot_flows ||--o{ chatbot_blocks : ""
  chatbot_flows ||--o{ chatbot_connections : ""
  chatbot_blocks ||--o{ chatbot_connections : "from/to_block_id"
  chatbot_flows ||--o{ chatbot_sessions : ""
  contacts ||--o{ chatbot_sessions : ""
  instances ||--o{ keyword_responses : ""
  automations ||--o{ automation_logs : ""
  instances ||--o{ webhook_events : ""
  activity_logs ||--o{ notification_reads : "log_id (sem FK)"
```

## 3. Restrições de domínio (CHECK)

| Tabela.coluna | Valores aceitos |
|---|---|
| users.role | super_admin, admin, supervisor, operator |
| instances.status | connected, disconnected, connecting, qrcode |
| conversations.status | pending, open, closed |
| messages.message_type | text, image, audio, document, video, sticker, location |
| messages.status | pending, sent, delivered, read, error, received |
| templates.media_type | text, image, document, audio |
| campaigns.status | draft, scheduled, running, paused, completed, cancelled, error |
| campaigns.recipient_type | all, tag, manual |
| campaign_recipients.status | pending, sent, delivered, read, error, cancelled |
| schedules.schedule_type | once, daily, weekly, monthly |
| schedules.status | pending, sent, error, cancelled |
| schedule_executions.status | success, error |
| custom_fields.field_type | text, number, date, select, checkbox |
| chatbot_blocks.type | message, media, menu, question, condition, delay, add_tag, remove_tag, transfer_queue, transfer_operator, move_funnel, ai_response, end |
| chatbot_flows.status | draft, active, paused, inactive |
| chatbot_flows.trigger_type | any_message, keyword, new_contact, first_message, out_of_hours |
| chatbot_sessions.status | active, completed, transferred |
| keyword_responses.match_type | exact, contains |
| automations.event_type | new_contact, tag_added, deal_moved, keyword_received, contact_inactive |
| automation_logs.result | success, error |
| platform_settings.id | sempre `true` (tabela de linha única) |

**[ATUALIZADO 04/12/2026 — migration 0004]** As divergências abaixo foram corrigidas: `chatbot_blocks.type` aceita também `start, send_text, transfer`; `keyword_responses.match_type` aceita `exact, contains, starts_with, regex`; `automation_logs` ganhou `keyword_response_id` (FK `keyword_responses`, ON DELETE CASCADE), `automation_id` passou a ser opcional e o CHECK `automation_logs_origem_check` exige um dos dois. Histórico do problema:

**[REVISÃO] CHECKs que divergiam do que o código grava** (as constraints acima vêm das migrations e do catálogo; o código usa outros valores):

| Constraint | Banco aceita | Código grava | Efeito provável |
|---|---|---|---|
| `chatbot_blocks.type` | message, media, menu, … , end | `start`, `send_text`, `question`, `condition`, `delay`, `transfer`, `end` (`src/lib/chatbots.functions.ts`, editor `chatbots.tsx`, runtime no webhook) | Insert de `start`/`send_text`/`transfer` viola o CHECK → `createFlow` não cria o bloco inicial (erro ignorado) e `saveFlowGraph` falha. **PRECISA DE VALIDAÇÃO no banco real** |
| `keyword_responses.match_type` | exact, contains | também `starts_with`, `regex` (`automations.functions.ts`) | Criar resposta com esses tipos falha |
| `automation_logs.result` | success, error | `"sent"` (webhook `runKeywordResponses`) | Insert falha silenciosamente |
| `automation_logs.automation_id` | FK NOT NULL → `automations.id` | id de `keyword_responses` | Insert falha (FK) — o log de respostas automáticas nunca é gravado |

**[ATUALIZADO 04/12/2026 — migration 0005, API oficial da Meta]**
- `instances`: `provider` (`evolution` | `meta`, default `evolution`), `meta_phone_number_id` (único quando preenchido), `meta_waba_id`, `meta_display_phone`, `meta_access_token`. O token **não tem GRANT** para `authenticated`; só o servidor (service role) lê.
- `platform_settings`: `meta_app_secret`, `meta_verify_token`, `meta_graph_version` (default `v21.0`).
- `templates`: `source` (`local` | `meta`), `meta_template_id` (único por empresa), `meta_name`, `meta_language`, `meta_status`, `meta_category`, `meta_waba_id`, `meta_components` (jsonb da Meta), `meta_variables` (jsonb: lista do que preenche `{{1}}`, `{{2}}`…).
- `conversations.last_inbound_at`: última mensagem recebida do cliente, usada pela janela de 24h. Preenchida retroativamente a partir de `messages`.
- `messages.message_type` aceita também `template, reaction, interactive, unknown`.
- `campaign_recipients.remote_message_id`: id da mensagem enviada, usado para gravar entregue/lido vindos do webhook. Índices parciais novos em `campaign_recipients.remote_message_id` e `messages.remote_message_id`.
- `messages_conversation_remote_uidx` (migration 0015): índice único `(conversation_id, remote_message_id)`. A mesma mensagem entra uma vez por conversa; em conversas diferentes pode repetir (grupo com dois números da empresa). Quem grava mensagem enviada usa `saveSentMessage` (`_shared/save-sent.ts`), que completa a origem se o webhook gravou antes.
- **Migration `0016_mensagem_editada`:** `messages.edited_at` e `messages.original_text` (primeiro texto). `edited_at` preenchido com `original_text` nulo = editada, mas o texto novo não pôde ser lido.
- **Migration `0017_login_duas_etapas`:** `app_private.mfa_ok()` (verdadeira se o token é `aal2` ou se a pessoa não ativou as duas etapas) e a política RESTRICTIVE `login_duas_etapas` em todas as tabelas de `public` e em `storage.objects`. **Toda tabela nova precisa criar essa política.** `public.users_with_mfa()`, só para `service_role`, lista quem ativou.

- **Migration `0006_origem_mensagem_nome_empresa` (11/12/2026):**
  - `messages.origin` (`agent`, `bot`, `automation`, `ai`, `campaign`, `phone`; nulo em mensagens antigas) e `messages.sent_by_user_id` (FK `users`, `ON DELETE SET NULL`). Gravados pelas server functions do inbox (atendente), por `_shared/send.ts` (bot/automação/IA) e por `_shared/inbound.ts` em mensagens nossas que chegam pelo webhook (campanha se o id bate com `campaign_recipients.remote_message_id`, senão celular). A tela mostra o rótulo acima da bolha.
  - `handle_new_user()`: cadastro sem nome de empresa cria "Empresa de <nome>" (antes "<nome>'s Workspace"); as empresas existentes com o nome antigo foram renomeadas.

- **Migration `0007_ai_modelo_padrao` (11/12/2026):** `ai_config.default_model` passa a ter default `google/gemini-2.5-flash` (era `gpt-4o-mini`, que o gateway não reconhece); linhas sem "provedor/" foram corrigidas.

- **Migration `0008_resposta_citada` (11/12/2026):** `messages.reply_to_message_id` (FK `messages`, `ON DELETE SET NULL`): mensagem que responde a outra, enviada pelo Zapin ou recebida com citação.
- **Migration `0009_escolha_do_menu` (12/12/2026):** `chatbot_connections.option_label` (nome da opção do menu) e `messages.bot_choice` (opção escolhida pelo cliente, gravada pelo bot).
- **Migration `0010_indices_e_reserva_envio` (12/12/2026):** `schedules.locked_until` (reserva de 15 min feita pelo `run-schedules` antes de enviar) e índices em `messages`, `conversations`, `internal_notes` e tabelas do chatbot.
- **Migration `0011_conversa_criada_por_envio` (12/12/2026):** `log_conversation_received` não registra conversa que nasce `closed` (criada por campanha/agendamento); o registro é feito quando o cliente responde.

## 4. Índices relevantes (além das chaves primárias)

- `contacts (company_id, phone)` **UNIQUE** — deduplicação de contatos por telefone. O índice só compara o texto exato; formatos diferentes do mesmo número são reconhecidos no código (`_shared/phone-match.ts`).
- `conversations (company_id, instance_id, contact_id)` **UNIQUE** (`conversations_unique_contact_instance`) — impede conversas duplicadas; o código trata a corrida com select→insert→reselect (`src/lib/conversation-dedupe.ts` e `ensureConversation` no webhook).
- `conversations (company_id, is_group)`.
- `messages (participant_jid)`; `messages USING gin (transcript gin_trgm_ops) WHERE transcript IS NOT NULL` — busca em transcrições.
- `activity_logs (company_id, action, created_at DESC)` — métricas e notificações.
- `schedules (status, next_run_at)` — fila de agendamentos vencidos.
- `webhook_events (company_id, created_at DESC)` e `(instance_id, created_at DESC)`.
- UNIQUE: `users.email`, `custom_fields (company_id, field_key)`, `contact_tags (contact_id, tag_id)`, `contact_custom_values (contact_id, custom_field_id)`, `queue_users (queue_id, user_id)`, `ai_config.company_id`, `notification_reads (user_id, log_id)`.

Views: **nenhuma**.

## 5. Funções e triggers

| Função | Tipo | Finalidade |
|---|---|---|
| `app_private.get_company_id(uuid)` | SECURITY DEFINER | Empresa do usuário **ativo** (nulo para desativado, migration 0013); usada em todas as políticas RLS. **[REVISÃO]** criadas em `public` e movidas para `app_private` por migration posterior (`ALTER FUNCTION … SET SCHEMA`) |
| `app_private.get_role(uuid)` | SECURITY DEFINER | Papel do usuário |
| `app_private.has_role(uuid, text)` / `has_any_role(uuid, text[])` | SECURITY DEFINER | Checagem de papel nas políticas |
| `public.handle_new_user()` | trigger em `auth.users` (`on_auth_user_created`) | Cria `public.users` e uma empresa própria ("<nome>'s Workspace") como `admin` para cada novo cadastro. Ignora `role`/`company_id` vindos do metadata do cliente (proteção contra escalonamento). Usuários criados pela tela Usuários são depois reatribuídos pelo servidor. |
| `public.prevent_user_self_privilege_escalation()` | trigger em `users` | Pela API, ninguém altera o próprio `role`, `company_id`, `is_active` ou `created_by`, nem admin ou super_admin (migration 0014). Chamadas do servidor (sem `auth.uid()`) passam |
| `public.move_conversation_messages(p_keep, p_from)` | SECURITY INVOKER | Junta conversas: passa as mensagens para a mantida e descarta a repetida, religando as respostas (migration 0015). Nunca mover com `UPDATE messages SET conversation_id` direto: o índice único recusaria e a conversa antiga seria apagada com as mensagens. |
| `public.set_updated_at()` | trigger | Atualiza `updated_at` |
| `public.verify_cron_secret(text)` | SECURITY DEFINER | Valida o segredo enviado pelo pg_cron às rotas `/api/public/hooks/*`. **[REVISÃO]** compara com o segredo do **Supabase Vault** `cron_run_schedules` (não há variável de ambiente `CRON_SECRET`). Execução revogada de anon/authenticated; chamada pelo servidor com service role |
| `app_private.log_conversation_received()` | trigger `trg_conversation_received` em `conversations` (AFTER INSERT OR UPDATE OF status) | Grava `activity_logs.action = 'conversation_received'` quando a conversa entra ou quando passa de `closed` para `pending` |

## 6. Políticas RLS (resumo)

- **[ATUALIZADO 04/12/2026 — migration 0004] Escrita por papel:** em `templates, campaigns, campaign_recipients, chatbot_flows, chatbot_blocks, chatbot_connections, chatbot_sessions, keyword_responses, ai_config` o `tenant_all` foi trocado por `tenant_select` (leitura: empresa toda) + `tenant_insert/update/delete_by_role` (super_admin, admin, supervisor). Em `queues` e `queue_users`, escrita só super_admin/admin. As demais tabelas continuam com `tenant_all`.
- **Padrão `tenant_all`** (ALL, authenticated, por `company_id`): contacts, contact_tags, contact_custom_values, custom_fields, tags, templates, instances, campaigns, campaign_recipients, schedules, schedule_executions, activity_logs, queues, queue_users, conversations, messages, internal_notes, pipeline_stages, deals, deal_history, chatbot_*, keyword_responses, automations, automation_logs, ai_config, ai_knowledge_docs.
- **[12/12/2026 — migration 0012] Apagar por papel:** em `contacts`, `conversations` e `messages`, a política RESTRICTIVE `delete_by_role` soma-se à `tenant_all`: só super_admin, admin e supervisor ativos apagam. Ler, criar e editar continuam liberados para a empresa. Sem permissão, o `DELETE` direto não dá erro: apaga 0 linhas.
- **companies**: SELECT própria empresa ou super_admin; UPDATE admin/super_admin da própria empresa ou super_admin; INSERT/DELETE negados pela API (feitos no servidor com cliente admin após checagem — `src/lib/company.functions.ts`).
- **users**: SELECT próprio, mesma empresa ou super_admin; UPDATE próprio (sem trocar papel — trigger) ou admin (apenas usuários que ele criou, da própria empresa, papéis operator/supervisor) ou super_admin; INSERT/DELETE no mesmo critério.
- **activity_logs**: extra "Super admin reads all activity logs".
- **webhook_events**: SELECT própria empresa ou super_admin; escrita só pelo servidor/Edge Function.
- **platform_settings**: somente super_admin.
- **notification_reads**: cada usuário lê/insere/apaga apenas as próprias linhas.
- **GRANTs de coluna** **[REVISÃO — validado nas migrations]**:
  - `instances` (authenticated): SELECT `id, company_id, name, instance_name, status, phone_number, assigned_user_id, last_activity, created_at, updated_at, webhook_url, webhook_last_event_at`; INSERT `id, company_id, name, instance_name, status, phone_number, assigned_user_id, webhook_url`; UPDATE `name, instance_name, status, phone_number, assigned_user_id, last_activity, webhook_url, webhook_last_event_at, updated_at`; DELETE liberado. **`evolution_url` e `evolution_apikey` ficam ocultas** (só service role).
  - `ai_config` (authenticated, migration mais recente): SELECT `id, company_id, enabled, agent_name, default_model, system_prompt, temperature, max_tokens, history_limit, created_at, updated_at`; INSERT/UPDATE nas colunas editáveis; **DELETE revogado**; `openai_api_key` oculta. `service_role` tem ALL.
- **[REVISÃO]** As políticas RLS restringem por empresa, **não por papel**, na maioria das tabelas. Telas como Modelos, Campanhas, Chatbots, Automações, IA, Filas e Auditoria são escondidas só no menu (`app-sidebar.tsx`); um `operator` que acesse a URL direto consegue usar as server functions dessas telas dentro da própria empresa.

## 7. Storage (buckets)

Todos **privados**: `media`, `logos`, `knowledge`, `imports`.
- **[ATUALIZADO]** Desde a migration 0004 os quatro buckets são criados por migration (`ON CONFLICT DO NOTHING`).
- **[REVISÃO]** Antes disso os buckets **não eram criados por nenhuma migration** (só as políticas de `storage.objects` estão versionadas). Num Supabase novo é preciso criá-los manualmente.
- Uso real no código: `media` (webhook, envio de mídia/áudio, transcrição) e `logos` (Configurações). `knowledge` e `imports` **não são usados** pelo código atual.
- Caminho dos arquivos: `<company_id>/...` — a política de `storage.objects` só permite ler/gravar quando a primeira pasta é a empresa do usuário.
- Mídias do chat são servidas por **URLs assinadas de 5 anos** (`MEDIA_SIGNED_URL_TTL_SECONDS` em `src/lib/media.ts`, igual ao `SIGNED_URL_TTL` do webhook). O link fica salvo em `messages.media_url`.

## 8. Realtime

Publicação `supabase_realtime` inclui: `conversations`, `messages`, `webhook_events`. **[REVISÃO]** `messages` **e** `conversations` usam `REPLICA IDENTITY FULL`.

## 9. Rotinas agendadas (pg_cron + pg_net)

| Job | Agenda | Ação |
|---|---|---|
| `run-schedules-every-minute` | `* * * * *` | POST em `/api/public/hooks/run-schedules` (envia agendamentos e campanhas vencidos) |
| `consolidate-groups-hourly` | `17 * * * *` | POST em `/api/public/hooks/consolidate-groups` |

Os jobs chamam a URL do projeto publicado (`project--<id>.lovable.app`) com o segredo do Vault `cron_run_schedules` (header `Authorization: Bearer`). **Fora do Lovable essa URL precisa ser trocada** (ver `docs/INSTALACAO_DEPLOY.md`).

**[REVISÃO]**
- Só o job `run-schedules-every-minute` está nas migrations (com a URL fixa `https://project--b452035d-dd02-49e9-855e-30c1a88182fc.lovable.app`). O job `consolidate-groups-hourly` existe no banco mas **não está versionado** e precisa ser recriado à mão num ambiente novo.
- `run-schedules` processa no máximo 50 agendamentos por execução. Das regras de campanha, só `delay_min/delay_max` são aplicadas (escalonando `next_run_at` na criação). `daily_limit`, `allowed_start_time/end_time`, `pause_every/pause_duration` são gravados mas **não são aplicados** pelo executor.

## 10. Migrations

- Histórico antigo: `supabase/migrations/*.sql` (31 arquivos, junho–julho 2026).
- Atuais: `drizzle/migrations/0000..0005_*.sql` (0004 = correções P1–P5; 0005 = API oficial da Meta, 04/12/2026), aplicadas pela ferramenta do Lovable (Drizzle Kit, journal em `drizzle/migrations/meta/`). `drizzle/schema.ts` é um placeholder vazio — **não** há modelos ORM; o código usa `@supabase/supabase-js`.
- **[REVISÃO]** `drizzle.config.ts` lê `LOVABLE_DB_MIGRATION_URL`. Fora do Lovable, use outra connection string ou aplique os `.sql` na ordem: primeiro `supabase/migrations` (por data), depois `drizzle/migrations` 0000→0003.
- **[REVISÃO]** Uma migration antiga executou `UPDATE public.conversations SET status='closed'` (todas as conversas da época foram fechadas na troca para pending/open/closed). Isso é histórico, mas não rode de novo num banco com dados.
- **[REVISÃO]** Tabelas sem uso no código: `automations`, `ai_knowledge_docs` (nenhuma leitura ou escrita). `automation_logs` só recebe o insert que falha (ver seção 3). `conversations.queue_id` é gravado (transferência e chatbot), mas não há distribuição automática por fila.
- Regra: mudanças devem ser aditivas (nunca DROP/RENAME sem autorização). Toda tabela nova precisa de `GRANT` + RLS + políticas.

## 11. Tabelas e colunas (inventário completo)

### `activity_logs`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `user_id` | uuid |
| `action` | text NOT NULL |
| `entity_type` | text |
| `entity_id` | uuid |
| `details` | jsonb |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `ai_config`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `openai_api_key` | text |
| `default_model` | text NOT NULL DEFAULT 'google/gemini-2.5-flash'::text |
| `temperature` | numeric NOT NULL DEFAULT 0.7 |
| `max_tokens` | integer NOT NULL DEFAULT 500 |
| `system_prompt` | text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `enabled` | boolean NOT NULL DEFAULT false |
| `agent_name` | text NOT NULL DEFAULT 'Assistente IA'::text |
| `history_limit` | integer NOT NULL DEFAULT 10 |

### `ai_knowledge_docs`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `name` | text NOT NULL |
| `file_url` | text |
| `content_text` | text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `automation_logs`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `automation_id` | uuid (opcional desde 0004) |
| `contact_id` | uuid |
| `executed_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `result` | text |
| `details` | text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `keyword_response_id` | uuid → `keyword_responses.id` ON DELETE CASCADE (desde 0004) |

### `automations`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `name` | text NOT NULL |
| `event_type` | text NOT NULL |
| `conditions` | jsonb |
| `actions` | jsonb |
| `is_active` | boolean NOT NULL DEFAULT true |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `campaign_recipients`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `campaign_id` | uuid NOT NULL |
| `contact_id` | uuid |
| `resolved_message` | text |
| `status` | text NOT NULL DEFAULT 'pending'::text |
| `error_message` | text |
| `sent_at` | timestamp with time zone |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `schedule_id` | uuid |

### `campaigns`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `name` | text NOT NULL |
| `instance_id` | uuid |
| `template_id` | uuid |
| `recipient_type` | text |
| `recipient_tag_id` | uuid |
| `status` | text NOT NULL DEFAULT 'draft'::text |
| `delay_min` | integer NOT NULL DEFAULT 5 |
| `delay_max` | integer NOT NULL DEFAULT 30 |
| `daily_limit` | integer NOT NULL DEFAULT 500 |
| `allowed_start_time` | time without time zone |
| `allowed_end_time` | time without time zone |
| `pause_every` | integer |
| `pause_duration` | integer |
| `total_recipients` | integer NOT NULL DEFAULT 0 |
| `sent_count` | integer NOT NULL DEFAULT 0 |
| `error_count` | integer NOT NULL DEFAULT 0 |
| `scheduled_at` | timestamp with time zone |
| `created_by` | uuid |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `description` | text |
| `message` | text |
| `started_at` | timestamp with time zone |
| `completed_at` | timestamp with time zone |

### `chatbot_blocks`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `flow_id` | uuid NOT NULL |
| `type` | text NOT NULL |
| `config` | jsonb |
| `position_x` | numeric NOT NULL DEFAULT 0 |
| `position_y` | numeric NOT NULL DEFAULT 0 |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `chatbot_connections`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `flow_id` | uuid NOT NULL |
| `from_block_id` | uuid NOT NULL |
| `to_block_id` | uuid NOT NULL |
| `condition_value` | text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `chatbot_flows`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `instance_id` | uuid |
| `name` | text NOT NULL |
| `description` | text |
| `status` | text NOT NULL DEFAULT 'inactive'::text |
| `trigger_type` | text |
| `trigger_value` | text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `chatbot_sessions`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `contact_id` | uuid NOT NULL |
| `flow_id` | uuid NOT NULL |
| `current_block_id` | uuid |
| `variables` | jsonb NOT NULL DEFAULT '{}'::jsonb |
| `status` | text NOT NULL DEFAULT 'active'::text |
| `started_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `companies`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `name` | text NOT NULL |
| `cnpj` | text |
| `logo_url` | text |
| `address` | text |
| `plan` | text NOT NULL DEFAULT 'free'::text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `contact_custom_values`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `contact_id` | uuid NOT NULL |
| `custom_field_id` | uuid NOT NULL |
| `value` | text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `contact_tags`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `contact_id` | uuid NOT NULL |
| `tag_id` | uuid NOT NULL |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `contacts`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `name` | text NOT NULL |
| `phone` | text NOT NULL |
| `cpf_cnpj` | text |
| `email` | text |
| `city` | text |
| `state` | text |
| `company_name` | text |
| `birth_date` | date |
| `notes` | text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `username` | text |
| `bsuid` | text |

### `conversations`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `contact_id` | uuid NOT NULL |
| `instance_id` | uuid |
| `last_message` | text |
| `last_message_at` | timestamp with time zone |
| `unread_count` | integer NOT NULL DEFAULT 0 |
| `status` | text NOT NULL DEFAULT 'pending'::text |
| `assigned_user_id` | uuid |
| `queue_id` | uuid |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `is_group` | boolean NOT NULL DEFAULT false |
| `remote_jid` | text |

### `custom_fields`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `name` | text NOT NULL |
| `field_key` | text NOT NULL |
| `field_type` | text NOT NULL |
| `options` | jsonb |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `deal_history`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `deal_id` | uuid NOT NULL |
| `from_stage_id` | uuid |
| `to_stage_id` | uuid |
| `moved_by_user_id` | uuid |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `deals`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `contact_id` | uuid NOT NULL |
| `conversation_id` | uuid |
| `pipeline_stage_id` | uuid |
| `title` | text NOT NULL |
| `value` | numeric NOT NULL DEFAULT 0 |
| `assigned_user_id` | uuid |
| `notes` | text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `instances`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `name` | text NOT NULL |
| `instance_name` | text NOT NULL |
| `evolution_url` | text |
| `evolution_apikey` | text |
| `status` | text NOT NULL DEFAULT 'disconnected'::text |
| `phone_number` | text |
| `assigned_user_id` | uuid |
| `last_activity` | timestamp with time zone |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `webhook_url` | text |
| `webhook_last_event_at` | timestamp with time zone |

### `internal_notes`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `conversation_id` | uuid NOT NULL |
| `user_id` | uuid |
| `content` | text NOT NULL |
| `mentioned_user_id` | uuid |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `keyword_responses`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `instance_id` | uuid |
| `keyword` | text NOT NULL |
| `match_type` | text NOT NULL DEFAULT 'contains'::text |
| `response_text` | text |
| `response_media_url` | text |
| `is_active` | boolean NOT NULL DEFAULT true |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `messages`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `conversation_id` | uuid NOT NULL |
| `from_me` | boolean NOT NULL |
| `message_type` | text NOT NULL DEFAULT 'text'::text |
| `content` | text |
| `media_url` | text |
| `media_mime_type` | text |
| `file_name` | text |
| `caption` | text |
| `status` | text NOT NULL DEFAULT 'pending'::text |
| `remote_message_id` | text |
| `timestamp` | timestamp with time zone |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `participant_jid` | text |
| `participant_name` | text |
| `transcript` | text |

### `notification_reads`

| Coluna | Tipo / restrições |
|---|---|
| `user_id` | uuid NOT NULL |
| `log_id` | uuid NOT NULL |
| `read_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `pipeline_stages`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `name` | text NOT NULL |
| `color` | text NOT NULL DEFAULT '#3b82f6'::text |
| `position` | integer NOT NULL |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `platform_settings`

| Coluna | Tipo / restrições |
|---|---|
| `id` | boolean NOT NULL DEFAULT true |
| `evolution_url` | text |
| `evolution_api_key` | text |
| `updated_by` | uuid |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `queue_users`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `queue_id` | uuid NOT NULL |
| `user_id` | uuid NOT NULL |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `queues`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `name` | text NOT NULL |
| `color` | text NOT NULL DEFAULT '#3b82f6'::text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `schedule_executions`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `schedule_id` | uuid NOT NULL |
| `executed_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `status` | text |
| `details` | text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `schedules`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `contact_id` | uuid |
| `campaign_id` | uuid |
| `instance_id` | uuid |
| `message` | text |
| `template_id` | uuid |
| `schedule_type` | text NOT NULL |
| `scheduled_date` | date |
| `scheduled_time` | time without time zone |
| `weekly_days` | jsonb |
| `monthly_day` | integer |
| `status` | text NOT NULL DEFAULT 'pending'::text |
| `next_run_at` | timestamp with time zone |
| `created_by` | uuid |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `tags`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `name` | text NOT NULL |
| `color` | text NOT NULL DEFAULT '#3b82f6'::text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `templates`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid NOT NULL |
| `name` | text NOT NULL |
| `category` | text |
| `body` | text NOT NULL |
| `media_type` | text NOT NULL DEFAULT 'text'::text |
| `media_url` | text |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |

### `users`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL |
| `company_id` | uuid |
| `name` | text NOT NULL |
| `email` | text NOT NULL |
| `role` | text NOT NULL DEFAULT 'operator'::text |
| `avatar_url` | text |
| `is_active` | boolean NOT NULL DEFAULT true |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `updated_at` | timestamp with time zone NOT NULL DEFAULT now() |
| `created_by` | uuid |

### `webhook_events`

| Coluna | Tipo / restrições |
|---|---|
| `id` | uuid NOT NULL DEFAULT gen_random_uuid() |
| `company_id` | uuid |
| `instance_id` | uuid |
| `instance_name` | text |
| `event_type` | text NOT NULL |
| `success` | boolean NOT NULL DEFAULT true |
| `error_message` | text |
| `payload` | jsonb |
| `created_at` | timestamp with time zone NOT NULL DEFAULT now() |
