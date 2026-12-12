# Zapin — Continuidade

Ponto de retomada para Claude e Codex. Atualize ao fim de cada tarefa, com o registro mais recente no topo do histórico. Nunca grave senhas, tokens ou chaves.

## Leia primeiro
`CLAUDE.md` (regras, valem para qualquer agente), `AGENTS.md`, `docs/ARQUITETURA.md`, `docs/BANCO_DE_DADOS.md`, `docs/PROBLEMAS_E_PENDENCIAS.md` e `docs/AVALIACAO_ARQUITETURA.md`.

## Estado atual (12/12/2026)
- **Produção:** https://zapin.superitelecom.com.br, com o código do commit `3869930`, já na `main` (depois dele, só documentação).
- **Banco:** migrations aplicadas até `0010_indices_e_reserva_envio`.
- **Lovable:** não é mais usado.

## Exige autorização do usuário
Publicar em produção, push na `main`, mudar o banco, regra de negócio ou dependência, e remover arquivos. Migrations só aditivas.

## Comandos
- **Testar:** copie `src` e `supabase` para `E:\dev\zapin-build` e, lá, rode `node node_modules/typescript/bin/tsc --noEmit` e `node node_modules/vitest/vitest.mjs run` (77 testes).
- **Publicar:** `powershell -ExecutionPolicy Bypass -File deploy\build-local.ps1` (já envia ao servidor) e depois, no servidor, `bash /opt/zapin/deploy/install-zapin.sh` (aplica migrations pendentes e reinicia).
- **Servidor:** `root@189.91.128.237`, por chave SSH. App no serviço `zapin`; banco no contêiner `zapin-db`; webhooks em `zapin-functions`.
- **Detalhes:** `docs/INSTALACAO_DEPLOY.md`.

## Cuidados
- `deploy/install-zapin.sh` tem uma linha local não commitada (`include snippets/zapin-pesquisa*.conf`), de outro serviço. Não commitar nem apagar.
- Arquivos com CRLF e LF misturados: preserve o fim de linha.
- O mesmo servidor hospeda NEXOP e OLT Manager.
- IA e transcrição estão desligadas e dependem do serviço do Lovable.

## Pendências
1. **Próximo passo:** corrigir P15 e P16 (`docs/PROBLEMAS_E_PENDENCIAS.md`), na branch `fix/mensagens-no-atendimento`; aguarda o OK do usuário. Depois, seguir a ordem da `docs/AVALIACAO_ARQUITETURA.md`. Backup externo e permissões por papel dependem de respostas do usuário (onde guardar; o que o atendente pode fazer).
2. Menu real do chatbot da MarAzul Telecom: o usuário precisa informar opções e filas.
3. Teste da API oficial da Meta, quando houver conta (`docs/META_CLOUD_API.md`).
4. Usuário: conferir a aba Actions do GitHub e desconectar o projeto no painel do Lovable.

## Histórico
### 12/12/2026 — Claude
- Teste real de agendamento PESSOAL → BORA: enviado às 10:03, uma única vez, reserva liberada. O teste revelou P15 e P16, ainda sem correção.
- Envio duplicado: `run-schedules.ts` reserva cada agendamento antes de enviar, com rodada de até 45 s. Se o processo cair entre enviar e gravar, o agendamento é reenviado depois de 15 min (risco aceito para não perder envios). Publicado em 12/12/2026.
- Índices (migration 0010). Testado num banco temporário, já apagado: 30 tentativas simultâneas geram 1 reserva.
- Avaliação da arquitetura, só leitura no servidor, e criação deste arquivo.
- "Escolheu: …" nos menus do bot (migration 0009): testado com WhatsApp real.
- Barra inferior no celular: conferida em 375x812 no navegador, não em aparelho.
- Editor de chatbot: corrigido o salvamento de blocos novos já conectados.
- CI no GitHub (tipos, testes e build): resultado ainda não conferido.
### 11/12/2026 — Claude
- "Responder" com citação real (migration 0008): testado com WhatsApp real.
- Credenciais da Evolution por número no envio: sem teste real, nenhum número usa.
