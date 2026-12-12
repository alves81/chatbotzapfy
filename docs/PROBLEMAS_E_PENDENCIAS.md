# Problemas, pendências e pontos críticos

> Levantamento estático do código em 04/12/2026 (commit `39909ca`). **P1–P5 foram corrigidos em 04/12/2026** (commit `a80c536`, migration `drizzle/migrations/0004_corrige_chatbot_automacoes_rls.sql`), com autorização do usuário. Os demais itens continuam abertos e precisam de autorização. "Confirmado no código" = lido no fonte. "PRECISA DE VALIDAÇÃO" = depende do banco ou do ambiente real.

## 1. Problemas encontrados

### Alta prioridade
| # | Problema | Evidência | Status |
|---|---|---|---|
| P1 | **Chatbot incompatível com o CHECK de `chatbot_blocks.type`.** O código grava `start`, `send_text`, `transfer`; o banco só aceita `message, media, menu, question, condition, delay, add_tag, remove_tag, transfer_queue, transfer_operator, move_funnel, ai_response, end`. `createFlow` ignora o erro do bloco `start`; `saveFlowGraph` deve falhar; o runtime não encontra o `start` → fluxos nunca disparam | `chatbots.functions.ts:61,98`; migration com o CHECK; `BANCO_DE_DADOS.md` §3 | **CORRIGIDO** — confirmado no banco do Zapin; o CHECK passou a aceitar também `start`, `send_text`, `transfer`; `createFlow` desfaz o fluxo se o bloco inicial falhar. Testado no banco |
| P2 | **Respostas por palavra-chave com `starts_with`/`regex` violam o CHECK** (`exact, contains`) | `automations.functions.ts:15` | **CORRIGIDO** — CHECK aceita `exact, contains, starts_with, regex`. Testado no banco |
| P3 | **Log de respostas automáticas nunca é gravado**: `automation_logs.automation_id` tem FK para `automations` (recebe id de `keyword_responses`) e `result='sent'` viola o CHECK | `evolution-webhook/index.ts:776` | **CORRIGIDO** — nova coluna `automation_logs.keyword_response_id`, `automation_id` opcional, webhook grava `result='success'` e loga erro. Testado no banco |
| P4 | **Autorização por papel só no menu.** Rotas de admin/supervisor (templates, campanhas, chatbots, automações, IA, filas, auditoria) não checam papel na página nem na maioria das server functions; RLS só isola por empresa. Um `operator` acessa pela URL | `app-sidebar.tsx`; `*.functions.ts` sem checagem | **CORRIGIDO** — server functions dessas telas chamam `requireRole` (`src/lib/authz.ts`) e a RLS restringe a escrita (leitura segue liberada na empresa). Testado no banco: operator lê, mas não escreve; continua criando agendamento pelo chat. As páginas ainda abrem pela URL, mas as ações dão "Sem permissão" |
| P5 | **Cron e buckets não reproduzíveis**: job `consolidate-groups-hourly` e buckets de Storage não estão nas migrations; o cron de agendamentos tem a URL do Lovable fixa | migrations | **CORRIGIDO em parte** — buckets agora na migration 0004. Os jobs de cron dependem da URL de cada ambiente e são criados por `deploy/install-zapin.sh` (o job antigo do Lovable continua na migration histórica e é reagendado pelo instalador) |

### Média prioridade
| # | Problema |
|---|---|
| P6 | Limites de campanha (`daily_limit`, janela de horário, pausa a cada N) são gravados mas **não aplicados** pelo `run-schedules`; só o delay aleatório é aplicado **CORRIGIDO 11/12/2026** — `createCampaign` calcula os horários com `planCampaignSchedule` (`src/lib/campaign-plan.ts`, testado): intervalo aleatório entre mínimo e máximo, limite por dia e janela de horário (fuso de Brasília; padrão 08:00–20:00 no formulário). Pausa a cada N é suportada pelo cálculo, mas não tem campo na tela |
| P7 | Gatilhos de chatbot `new_contact` e `out_of_hours` existem no CHECK/UI, mas o runtime não os trata **CORRIGIDO 11/12/2026** — `out_of_hours` tem tela (horário + dias; `trigger_value` = `"HH:MM-HH:MM|d,d"`, fuso de Brasília, `_shared/business-hours.ts`, testado) e dispara no máximo 1 vez a cada 6 h por contato; `new_contact` dispara quando o contato nunca escreveu antes (só no runtime, sem opção na tela). Prioridade: fora do horário > palavra-chave > contato novo > primeira mensagem > qualquer mensagem |
| P8 | Bloco `delay` do chatbot faz `setTimeout` de até 30 s **dentro da requisição do webhook**, que fica presa enquanto isso  **CORRIGIDO 11/12/2026** — o chatbot roda em segundo plano (`EdgeRuntime.waitUntil` em `_shared/inbound.ts`); o webhook responde na hora e o "Aguardar" segue funcionando |
| P9 | `keyword_responses.response_media_url` é enviado como **texto** (link), não como mídia **CORRIGIDO 11/12/2026** — `sendMediaUrl` (`_shared/send.ts`) envia como foto, vídeo, áudio ou documento conforme a extensão do link (`_shared/media-kind.ts`, testado), na Evolution e na Meta; se o provedor recusar, manda o link como texto, como antes. **Testado no WhatsApp real em 11/12/2026** (chatbot com "Aguardar" e condição, e resposta com imagem); sites que bloqueiam download automático (ex.: Wikimedia, 403) caem no link |
| P10 | `runChatbot` usa `maybeSingle()` em `chatbot_sessions` ativas: com 2 sessões ativas para o mesmo contato dá erro e o bot para (o próprio código evita esse padrão em `findConversation`)  **CORRIGIDO 11/12/2026** — usa a sessão ativa mais recente (`updated_at`) e encerra as demais como `completed` |
| P11 | Cadastro público em `/auth` cria uma **empresa nova com o usuário como admin**. Qualquer pessoa com a URL cria um workspace. Pode ser intencional (SaaS), mas precisa de decisão  **RESOLVIDO 11/12/2026** — decisão: cadastro fechado. No Zapin a aba "Criar conta" não aparece (`VITE_SIGNUP_ENABLED=false`) e o Auth recusa (`GOTRUE_DISABLE_SIGNUP=true`, conferido: `signup_disabled`). Usuários são criados pela tela Usuários |
| P12 | `ai_config.default_model` tem default `gpt-4o-mini` no banco; o gateway espera nomes como `google/gemini-2.5-flash`. Linha criada sem modelo explícito pode falhar — PRECISA DE VALIDAÇÃO  **CORRIGIDO 11/12/2026** — migration 0007 troca o default para `google/gemini-2.5-flash` e corrige linhas sem "provedor/"; o webhook também cai no Gemini se o nome não tiver "/" |
| P13 | Credenciais Evolution por instância (`instances.evolution_url/apikey`) só são usadas pelo webhook; as server functions usam sempre a configuração global . **[04/12/2026]** Instâncias da Meta já têm credenciais próprias (`meta_*`); para a Evolution continua igual **CORRIGIDO 11/12/2026 (envio)** — `getSender` usa `instances.evolution_url/apikey` quando os dois estão preenchidos (envio do inbox, agendamentos, campanhas, verificação de número), igual ao webhook. QR code, status e configuração do webhook da instância seguem a configuração global |
| P14 | "Responder" no chat é só um prefixo de citação no texto, não uma resposta citada (`quoted`) da Evolution; não existe `reply_to_message_id` (diferente do `.lovable/plan.md` Bloco 3a) **CORRIGIDO 11/12/2026** — migration 0008 (`messages.reply_to_message_id`); "Responder" envia citação real (Evolution `quoted`, Meta `context.message_id`) e mostra a citação na bolha; citações recebidas do cliente também são ligadas (Evolution `contextInfo.stanzaId`, Meta `context.id`) |
| P15 | Agendamentos e campanhas enviados **não aparecem na conversa** do Atendimento: `run-schedules` envia, mas não grava em `messages` (confirmado em teste real, 12/12/2026) | `run-schedules.ts` **CORRIGIDO no código em 12/12/2026**: `src/lib/scheduled-message.server.ts` grava com origem `campaign` ("Campanha ou agendamento"). Sem conversa anterior, ela nasce fechada e reabre como pendente se o cliente responder (migration 0011) |
| P16 | Eventos internos do WhatsApp (`senderKeyDistributionMessage`, `messageContextInfo`), reações, contatos e modelos viram mensagem `unknown` com **JSON cru na tela** (49 casos em 12/12/2026) | `evolution-webhook/index.ts` (`extractMessage`) **CORRIGIDO no código em 12/12/2026**: `_shared/evolution-parse.ts` ignora avisos técnicos e mostra reações, contatos, modelos, enquetes e fotos de álbum. As mensagens antigas não foram alteradas |
| P17 | O mesmo número pode virar **dois contatos**: o webhook compara o telefone exato, então `+55…` (importado/cadastrado) e `55…` (WhatsApp), ou com e sem o nono dígito, não se juntam, e a resposta do cliente cai em outra conversa. Corrigir muda a deduplicação de contato: exige autorização | `_shared/inbound.ts` (`ensureContact`) **CORRIGIDO no código em 12/12/2026** (autorizado): `_shared/phone-match.ts` reconhece o número com ou sem `+`, 55 e nono dígito no webhook, em "Nova conversa", no cadastro e na importação. Duplicados antigos não são juntados |
| P18 | **Usuário desativado continua com acesso.** A chave "ativo" da tela Usuários só muda `users.is_active`; o login não é bloqueado e `get_company_id` não confere esse campo. Ele ainda lê e edita os dados da empresa (confirmado em banco de teste, 12/12/2026; não há usuário desativado hoje). Corrigir muda o acesso: exige autorização | `users.functions.ts` (`updateUser`), `app_private.get_company_id` **CORRIGIDO no código em 12/12/2026** (autorizado): desativar bloqueia o login (`ban_duration`), `get_company_id` ignora inativos (migration 0013), `requireSupabaseAuth` recusa as server functions e a tela aberta volta ao login. Reativar desfaz tudo |
| P19 | **Administrador de empresa pode virar super admin sozinho.** Pela API, um `admin` altera o próprio `role` (e `company_id`): `users_update_self` permite editar a própria linha e o trigger `prevent_user_self_privilege_escalation` libera quem já é admin. Troca de `role` confirmada em banco de teste, 12/12/2026; hoje não há usuário `admin` em produção. Corrigir exige autorização | trigger em `users`, políticas `users_update_self` e `users_update_admin` **CORRIGIDO no código em 12/12/2026** (autorizado, migration 0014): pela API, ninguém altera o próprio cargo, empresa, situação ou criador; as telas mudam pelo servidor, que checa o cargo |

### Baixa prioridade / higiene
- `README.md` original tinha texto residual ("Implement exactly the screenshot and nothing else").
- ~~`src/lib/api/example.functions.ts` e `src/lib/config.server.ts` eram sobras do template~~ **removidos em 12/12/2026.**
- Tabelas `automations` e `ai_knowledge_docs` e buckets `knowledge`/`imports` sem uso.
- Sem script `test` nem CI; tipos (`tsc`) e testes não foram executados nesta análise.
- `.env` está versionado. Hoje só tem chave pública, mas **nunca** coloque segredos nele (use `.env.local`).
- `package.json` ainda se chama `tanstack_start_ts`.

## 2. Pontos críticos para manutenção
1. **`evolution-webhook/index.ts`** é o coração do recebimento: duplica lógica que também existe em `src/lib` (dedupe de conversa, mapa de status, cliente Evolution). Mudanças precisam ser feitas nos dois lados.
2. **Unicidade de conversa** (`conversations_unique_contact_instance`) + select→insert→reselect. Não troque por `maybeSingle()`/upsert sem testes (`conversation-dedupe.test.ts`, `conversation-concurrency.test.ts`).
3. **TTL das URLs de mídia** (`MEDIA_SIGNED_URL_TTL_SECONDS` = `SIGNED_URL_TTL` do webhook = 5 anos): manter iguais.
4. **`activity_logs` alimenta métricas e notificações**: novas ações de conversa devem usar `logConvEvent`; não renomeie `action`s existentes.
5. **Telefone** (`phone.ts`): regra do 9º dígito BR e DDI internacional; contatos são únicos por `(company_id, phone)`.
6. **Column grants** em `instances`/`ai_config`: uma coluna nova nessas tabelas fica invisível para `authenticated` até receber `GRANT`.
7. **`routeTree.gen.ts`** é gerado: não editar à mão.
8. Leitura de `process.env` dentro dos handlers (alvo Workers).

## 3. Pendências para finalizar (do `.lovable/plan.md` e do código)
| Item | Situação real |
|---|---|
| Bloco 1 — dashboard com dados reais | implementado (`dashboard.functions.ts`) |
| Bloco 1b/1c — casos de contatos específicos | sem evidência no código; investigar com dados |
| Bloco 2 — Pendente/Aberto/Fechado | implementado (webhook, `claimConversation`, abas) |
| Bloco 3a — responder com citação real | **feito** em 11/12/2026 (P14) |
| Bloco 3b/3c — encaminhar, agendar pelo chat | implementado |
| Bloco 4 — `/audit` | implementado |
| Bloco 5 — `docs/testes-manuais.md` | **não existe** |
| Consolidação de grupos (o plano dizia para pular) | **implementada** (cron + manutenção manual) |
| Push com aba fechada (Web Push) | não implementado (AGENTS.md) |
| Corrigir P1–P5 | **feito** em 04/12/2026 (aplicado no servidor zapin; **não** aplicado no banco do Lovable) |

### Interface (crítica de design, 08/12/2026: 21/40 → ~31/40)
- **Feito em 11/12/2026:** rótulo de quem enviou cada mensagem (migration 0006), nome padrão "Empresa de <nome>", ações em massa em Contatos, Dashboard reorganizado, "Como funciona" em Chatbots e Campanhas, direção visual "padrão da categoria".
- **"Escolheu: …" — feito em 12/12/2026 (migration 0009):** no bloco Condição do chatbot, cada conexão ganha um "nome da opção" opcional; quando a resposta do cliente casa com ela, o bot grava `messages.bot_choice` e o Atendimento mostra "Escolheu: …" na mensagem. Sem nome preenchido, nada muda.
- **Celular — feito em 12/12/2026:** barra inferior (`src/components/mobile-nav.tsx`) com Atender, Contatos, Funil, Avisos e Menu; some com a conversa aberta.
- **Corrigido junto:** no editor de chatbot, salvar um bloco novo já conectado era recusado pelo servidor (id temporário não é UUID); agora a ligação vai na segunda gravação.
- **IA e transcrição dependem do Lovable AI Gateway** (`LOVABLE_API_KEY`). Estão desligadas no Zapin; sem o Lovable, ligá-las exige trocar de provedor (OpenAI, Gemini ou Anthropic direto).

## 4. Ainda a investigar (precisa de acesso ao ambiente real)
- Estado real dos CHECKs de `chatbot_blocks` e `keyword_responses` no banco (P1, P2) e se há fluxos/respostas gravados.
- `select * from cron.job` para obter o job `consolidate-groups-hourly` exato.
- Lista real de buckets e políticas.
- Segredos configurados no Lovable Cloud (EVOLUTION_WEBHOOK_TOKEN, LOVABLE_API_KEY, EVOLUTION_API_*).
- Versão da Evolution API em uso.
- Se a conta Lovable dá acesso direto ao painel/connection string do Supabase (necessário para sair do Lovable).
- Rodar `npx vitest run` e `npx tsc --noEmit` depois de instalar as dependências.
