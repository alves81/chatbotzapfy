# Avaliação da arquitetura (12/12/2026)

Pergunta: começando do zero, o Zapin seria feito do mesmo jeito? Base: leitura do código e consulta ao servidor de produção. Não houve teste de carga nem teste de invasão.

**Resposta curta:** a base seria a mesma (React + TypeScript + PostgreSQL com RLS). O que mudaria é o miolo do backend: filas, permissões por papel no banco e tempo real. **Não compensa reescrever**; os pontos abaixo se corrigem por etapas.

## O que manteria
- **PostgreSQL multiempresa com RLS.** Todas as tabelas públicas têm RLS e nenhuma política vale para anônimos. Tokens da Evolution e da Meta não são legíveis pelo usuário logado.
- **React, TypeScript, Tailwind e shadcn.**
- **Evolution e Meta atrás da mesma camada** (`src/lib/whatsapp`).
- **Servidor próprio.** Só as portas 22, 80 e 443 estão abertas; há backup diário e cabeçalhos HTTP básicos.

## O que faria diferente
| Tema | Hoje | Do zero |
|---|---|---|
| Backend | Regras em três lugares: app, Edge Functions (Deno) e SQL/cron; parte duplicada | Uma API em TypeScript e um worker, com regras compartilhadas |
| Envio e bot | Cron por minuto envia em sequência; o bot espera com `setTimeout` | Fila com trava, repetição e limite por número (ex.: `pg-boss`, no próprio Postgres) |
| Permissões | O banco isola por empresa; nas tabelas centrais, não por papel | Papel e fila também no RLS |
| Tela de Atendimento | Consulta a cada 3, 5 e 10 s, além do Realtime | Só Realtime, com consulta de reserva espaçada |
| Supabase | Pilha completa, com vários contêineres | Postgres, login e armazenamento; o resto só se usado |
| Código | Telas de até 2.116 linhas e ~460 linhas com `any` | Módulos por assunto e tipos gerados do banco |

## Achados, por prioridade
### Alta
1. **Envio duplicado possível.** `run-schedules.ts` lê até 50 agendamentos `pending` e só muda o status depois de enviar, sem reservar a linha. Se uma rodada passar de 1 minuto, a seguinte pode pegar os mesmos. Solução: reservar com `FOR UPDATE SKIP LOCKED` antes de enviar. **CORRIGIDO no código em 12/12/2026** (migration 0010): cada agendamento é reservado (`locked_until`) antes do envio.
2. **`messages` sem índice por conversa.** Abrir uma conversa lê a tabela inteira (confirmado com `EXPLAIN`), e a tela repete isso a cada 3 s. Com ~900 mensagens leva cerca de 3 ms, mas cresce com a tabela. Solução: índice `(conversation_id, timestamp desc)`. **CORRIGIDO no código em 12/12/2026** (migration 0010): com 100 mil mensagens de teste, de 19 ms para 0,7 ms.
3. **Backup só no mesmo servidor.** Se o disco falhar, perdem-se os dados e as cópias. Solução: cópia diária cifrada em outro local e teste de restauração. **CORRIGIDO em 14/12/2026:** cópia diária criptografada no servidor de e-mail, com restauração testada (`INSTALACAO_DEPLOY.md`).
4. **Atendente tem poder demais no banco.** `tenant_all` libera todas as operações em `messages`, `conversations`, `contacts` e `instances` para qualquer usuário da empresa. Pela API, um atendente pode apagar conversas, mesmo sem botão na tela. Solução: políticas por papel. **PARTE CORRIGIDA no código em 12/12/2026** (migration 0012): só supervisor, admin e super admin apagam contatos, conversas e mensagens. Falta restringir `instances`.

### Média
5. **Mensagem recebida pode duplicar.** A deduplicação é consultar e depois inserir, sem índice único. Não há duplicatas hoje. Solução: índice único `(conversation_id, remote_message_id)`. **PRONTO em 14/12/2026, falta publicar** (migration 0015).
6. **RLS recalculado por linha.** As políticas chamam `get_company_id(auth.uid())` sem `(select …)`; a tabela `users`, com 4 linhas, já teve ~313 mil buscas por índice. Solução: envolver a chamada em `(select …)`. **MEDIDO em 14/12/2026: o ganho é pequeno.** Nas consultas das telas o banco já usa o índice e quase não repete a conferência: abrir conversa, listar conversas e listar contatos ficaram em torno de 1 ms antes e depois; só contagens em 50 mil mensagens caíram (cerca de 21 para 15 ms). A migration está pronta e testada na branch `feat/regras-de-acesso-mais-rapidas`, mas a recomendação é não publicar agora.
7. **Outros índices ausentes** em `conversations`, `chatbot_blocks`, `chatbot_connections`, `chatbot_sessions` e `internal_notes`. **CORRIGIDO no código em 12/12/2026** (migration 0010). O de `schedules` (status, próxima execução) já existia; a primeira versão deste documento errou ao listá-lo.
8. **SSH aceita senha.** O root só entra por chave e o fail2ban está ativo, mas os outros usuários podem usar senha. Solução: só chave, depois de conferir quem usa.
9. **Sem segundo fator** no login nem política de segurança de conteúdo (CSP).
10. **Dependência do Lovable:** pacote de build e serviço de IA.

### Baixa
11. Lista limitada a 300 conversas e 500 mensagens, sem paginação.
12. Telas grandes e `any`: dividir quando forem alteradas.
13. Sem alerta automático de queda ou erro.

## Capacidade
Banco de 25 MB, 8 CPUs e cerca de 4,5 GB de memória livre, divididos com NEXOP e OLT Manager. Há folga para o uso atual. O limite prático não foi medido; antes de vender para muitos provedores, corrigir os itens 1 a 7 e fazer teste de carga.

## Ordem sugerida
1. Políticas com `(select …)` (6): adiado, porque o ganho medido foi pequeno. Rever com 100 mil mensagens ou mais.
2. Índice único contra mensagem recebida duplicada (5): pronto, falta publicar.
3. Backup externo (3).
4. Permissões por papel (4): exige definir o que cada papel pode fazer.
5. Menos consultas repetidas no Atendimento.
6. SSH só com chave, segundo fator e CSP (8, 9).
7. Fila com worker, quando houver campanhas grandes.
