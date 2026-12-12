# Zapin — Continuidade

Ponto de retomada para Claude e Codex. Atualize ao fim de cada tarefa, com o registro mais recente no topo do histórico. Nunca grave senhas, tokens ou chaves.

## Leia primeiro
`CLAUDE.md` (regras, valem para qualquer agente), `AGENTS.md`, `docs/ARQUITETURA.md`, `docs/BANCO_DE_DADOS.md`, `docs/PROBLEMAS_E_PENDENCIAS.md` e `docs/AVALIACAO_ARQUITETURA.md`.

## Estado atual (12/12/2026)
- **Produção:** https://zapin.superitelecom.com.br, com o código do commit `62c8320`, igual à `main`.
- **Banco:** migrations Drizzle até `0009_escolha_do_menu`, todas aplicadas.
- **Branch `docs/continuidade-avaliacao`:** só documentação, ainda fora da `main`.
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
1. Correções da `docs/AVALIACAO_ARQUITETURA.md`, na ordem sugerida lá. **Próximo passo:** índices e políticas; aguarda o OK do usuário.
2. Menu real do chatbot da MarAzul Telecom: o usuário precisa informar opções e filas.
3. Teste da API oficial da Meta, quando houver conta (`docs/META_CLOUD_API.md`).
4. Usuário: conferir a aba Actions do GitHub e desconectar o projeto no painel do Lovable.

## Histórico
### 12/12/2026 — Claude
- Avaliação da arquitetura, só leitura no servidor, e criação deste arquivo.
- "Escolheu: …" nos menus do bot (migration 0009): testado com WhatsApp real.
- Barra inferior no celular: conferida em 375x812 no navegador, não em aparelho.
- Editor de chatbot: corrigido o salvamento de blocos novos já conectados.
- CI no GitHub (tipos, testes e build): resultado ainda não conferido.
### 11/12/2026 — Claude
- "Responder" com citação real (migration 0008): testado com WhatsApp real.
- Credenciais da Evolution por número no envio: sem teste real, nenhum número usa.
