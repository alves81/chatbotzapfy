
# Plano — 5 blocos, pausa entre cada um

Vou pausar após cada bloco para você validar antes do próximo. Se algo quebrar, reverto o bloco isoladamente sem afetar o resto do sistema.

---

## Bloco 1 — Bugs críticos (diagnóstico + fix)

**1a) Dashboard quebrado**
- Reproduzir o erro no `/dashboard`, ver o log real e corrigir. Hoje os widgets só mostram "—". Vou ligar aos dados reais (instâncias ativas, contatos, conversas hoje, campanhas em curso) via server functions já existentes.

**1b) "Amor" — mensagens chegam mas não abre**
- Consultar `conversations` + `messages` desse contato via `supabase--read_query` para diagnosticar. Hipótese principal: `remote_jid` inconsistente, ou `contact_id` nulo/duplicado. Vou identificar a causa e corrigir só esse caso; se for padrão recorrente, aplico patch no webhook.

**1c) Contatos que não recebem mensagem**
- Preciso de exemplos (nome/telefone). Vou olhar logs `webhook_events` do período e ver se a msg chegou ao webhook mas não foi persistida, ou se nunca chegou.

**Risco:** baixo. Só leituras + fixes pontuais.

---

## Bloco 2 — Fluxo Pendente / Aberto / Fechado

**Regra (decidida por mim):**
- Toda conversa **nova sem `assigned_to`** entra como `status='pending'`.
- Quando um agente clica **"Pegar atendimento"** ou é atribuído via modal Transferir → vira `open` e `assigned_to = agente`.
- Botão **"Fechar atendimento"** → `status='closed'`.
- **Mensagens novas em conversa `closed`** reabrem como `pending` (para não perder atendimento).
- **Grupos:** entram sempre como `open` sem responsável (não fazem sentido em pendente).

**Mudanças:**
- Migração: default `status='pending'` para conversas sem assigned_to; backfill opcional (só toco em conversas sem mensagens nas últimas 24h para não bagunçar em produção).
- Webhook `evolution-webhook`: nova conversa individual → `pending`; reabertura de `closed` → `pending`.
- UI `/conversations`:
  - Tabs: **Pend** / **Aberto** / **Fech** com contagem cada.
  - Botão **"Pegar atendimento"** no header da conversa quando `status=pending` e sem `assigned_to`.
  - Botão **"Fechar"** (já existe? verificar) — se não, adicionar.
- Server functions `inbox.functions.ts`: `claimConversation`, `closeConversation`, `reopenConversation`.

**Risco:** médio. Muda comportamento visível. Fica atrás de feature-flag? — Não; é o que você pediu. Mas garanto que conversas atuais em `open` continuam em `open`.

---

## Bloco 3 — Ações no chat

**3a) Responder mensagem (quote)** — clicar em uma mensagem → aparece preview acima do input → ao enviar, a msg leva referência à original (Evolution API suporta `quoted`). Salvar `reply_to_message_id` em `messages`.

**3b) Encaminhar mensagem** — botão nas ações da bolha → modal escolhe contato → envia via Evolution mantendo mídia/texto.

**3c) Agendar mensagem** — botão ao lado do anexo → modal com data/hora, texto e (opcional) template → cria linha em `schedules` já existente. Reusa o pg_cron atual.

**Risco:** baixo-médio. Adição pura, sem tocar em envio de texto/mídia atual.

---

## Bloco 4 — Tela de auditoria de webhook

- Nova rota `/audit` (admin/super_admin).
- Mostra `webhook_events` com colunas legíveis: **hora, instância, evento, contato, participant (grupo), ação tomada, resultado, erro**.
- Sem JSON cru — extraio os campos relevantes já no render.
- Filtros: instância, tipo de evento, sucesso/erro, período.
- Para grupos: mostra `participant_jid` e `participant_name` como colunas dedicadas.

**Risco:** baixíssimo. Só leitura.

---

## Bloco 5 — Roteiro de testes manual

Arquivo `docs/testes-manuais.md` com passos numerados que você executa:

1. **Envio EUA (+1)** — cadastrar contato com número US real, enviar msg, receber resposta, validar bolhas.
2. **Envio Portugal (+351)** — idem.
3. **Edição de telefone internacional** — mudar contato de BR para US, ver que o número persiste com `+`.
4. **Fluxo pendente→aberto→fechado** — receber msg de contato novo, ver em Pend, clicar Pegar → move para Aberto → Fechar → move para Fech.
5. **Nova msg em conversa fechada** — msg nova reabre em Pend.
6. **Responder/encaminhar/agendar** — 1 caso cada.

Cada passo com "resultado esperado" e "o que fazer se falhar".

**Risco:** zero.

---

## Não farei nesta rodada (pulados por sua ordem)

- Consolidação de grupos duplicados (você pediu para pular)
- Testes automatizados Vitest/Playwright (você preferiu roteiro manual)

---

## Ordem de entrega e checkpoints

1. **Bloco 1** → você valida dashboard + "Amor" + contatos citados
2. **Bloco 2** → você valida Pend/Aberto/Fech em conversas reais
3. **Bloco 3** → você valida reply/forward/schedule
4. **Bloco 4** → você valida a tela de auditoria
5. **Bloco 5** → você executa o roteiro

Se aprovar, começo pelo Bloco 1 agora. **Para 1c, me passe o nome ou telefone de 1-2 contatos que não recebem** — sem isso vou só olhar padrão geral em `webhook_events`.
