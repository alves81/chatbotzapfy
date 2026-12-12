# CLAUDE.md — Chatbot Zapfy

Instruções permanentes para qualquer trabalho neste repositório. Responder sempre em **pt-BR**.

## Contexto
- Projeto criado no Lovable; desde 04/12/2026 o **Claude Code é o ambiente principal**.
- Antes de mexer, leia `docs/ARQUITETURA.md`, `docs/BANCO_DE_DADOS.md` e `docs/PROBLEMAS_E_PENDENCIAS.md`. As notas do `AGENTS.md` continuam válidas.
- Stack: TanStack Start (React 19, Vite 8, rotas por arquivo), Supabase (RLS multiempresa), Edge Function Deno `evolution-webhook`, Evolution API, Lovable AI Gateway.
- **O Lovable não é mais usado** (decisão de 12/12/2026). Produção: https://zapin.superitelecom.com.br, publicada com `deploy/build-local.ps1` + `deploy/install-zapin.sh`, só com autorização. Push na `main` também só com autorização; o GitHub Actions (`.github/workflows/ci.yml`) confere tipos, testes e build.

## Regras obrigatórias
1. **Preservar todas as funcionalidades existentes.**
2. **Não remover componentes, rotas, tabelas, colunas ou arquivos sem autorização.**
3. **Não alterar regras de negócio sem autorização** (ciclo pending/open/closed, reabertura de fechadas, deduplicação de conversa/contato, permissões por papel, TTL de mídia, ações em `activity_logs`).
4. **Não modificar o banco de produção sem autorização.** Isso inclui migrations, SQL direto, cron, buckets, segredos e dados. Migrations só aditivas; tabela nova sempre com GRANT + RLS + políticas.
5. **Não substituir tecnologias nem atualizar dependências** sem justificativa e aprovação.
6. **Alterações pequenas e controladas:** uma mudança por vez, escopo mínimo, sem refatoração oportunista.
7. **Testar cada funcionalidade modificada:** `npx vitest run` para lógica em `src/lib`; testar a tela no navegador quando houver UI; criar teste vitest para lógica pura nova.
8. **Documentar novas funcionalidades** em `docs/` (e no `BANCO_DE_DADOS.md` se tocar no schema) no mesmo commit.
9. **Manter compatibilidade com os módulos existentes**, inclusive o webhook, que duplica lógica de `src/lib`.
10. **Commits organizados no Git:** branch por tarefa (`feat/…`, `fix/…`, `docs/…`), mensagens em pt-BR no imperativo, um assunto por commit, sem segredos.

## Convenções técnicas
- Server functions em `src/lib/<modulo>.functions.ts` com `createServerFn` + `requireSupabaseAuth` + `inputValidator` zod. Use o cliente do contexto (RLS); `supabaseAdmin` só após checar papel no servidor.
- Código só de servidor em `*.server.ts`; leia `process.env` **dentro** do handler.
- Rotas novas em `src/routes/_authenticated/<nome>.tsx` + item no `app-sidebar.tsx`. **Não editar `routeTree.gen.ts`.** Para tela restrita, cheque o papel também no servidor (o menu não é proteção).
- UI com componentes de `src/components/ui` (shadcn) e Tailwind; textos em pt-BR; toasts com `sonner`.
- Conversas: sempre select→insert→reselect (índice único); nunca `maybeSingle()` onde pode haver duplicata.
- Ações de conversa: registrar com `logConvEvent` (métricas e notificações dependem disso).
- Telefones: usar `src/lib/phone.ts` (`toWaNumber`, `buildStoredPhone`).
- Mídia: bucket privado `media/<company_id>/…`, URL assinada com `MEDIA_SIGNED_URL_TTL_SECONDS`.
- Colunas novas em `instances`/`ai_config` precisam de GRANT de coluna explícito.
- Segredos nunca no `.env` versionado; use `.env.local` ou os segredos do Supabase.

## Fluxo de trabalho
1. Entender e citar os arquivos afetados → 2. Propor a mudança se ela tocar em regra de negócio, banco ou dependência, e aguardar o OK → 3. Implementar o mínimo → 4. Testar → 5. Atualizar a documentação e o `CONTINUIDADE.md` → 6. Commit na branch da tarefa → 7. Reportar o que foi feito, o que foi testado e o que não foi.
