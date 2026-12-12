# Zapin — Continuidade

Ponto de retomada para Claude e Codex. Atualize ao fim de cada tarefa, com o registro mais recente no topo do histórico. Nunca grave senhas, tokens ou chaves.

## Leia primeiro
`CLAUDE.md` (regras, valem para qualquer agente), `AGENTS.md`, `docs/ARQUITETURA.md`, `docs/BANCO_DE_DADOS.md`, `docs/PROBLEMAS_E_PENDENCIAS.md` e `docs/AVALIACAO_ARQUITETURA.md`.

## Estado atual (12/12/2026)
- **Produção:** https://zapin.superitelecom.com.br, com o código do commit `c70fc95`, já na `main` (depois dele, só documentação).
- **Banco:** migrations aplicadas até `0013_usuario_desativado_sem_acesso`.
- **Lovable:** não é mais usado.
- **Branch `fix/admin-nao-vira-super-admin`:** P19 corrigido (só a migration 0014, sem mudar telas). Aguarda o OK para publicar e juntar na `main`.

## Exige autorização do usuário
Publicar em produção, push na `main`, mudar o banco, regra de negócio ou dependência, e remover arquivos. Migrations só aditivas.

## Comandos
- **Testar:** copie `src` e `supabase` para `E:\dev\zapin-build` e, lá, rode `node node_modules/typescript/bin/tsc --noEmit` e `node node_modules/vitest/vitest.mjs run` (93 testes).
- **Publicar:** `powershell -ExecutionPolicy Bypass -File deploy\build-local.ps1` (já envia ao servidor) e depois, no servidor, `bash /opt/zapin/deploy/install-zapin.sh` (aplica migrations pendentes e reinicia).
- **Servidor:** `root@189.91.128.237`, por chave SSH. App no serviço `zapin`; banco no contêiner `zapin-db`; webhooks em `zapin-functions`.
- **Detalhes:** `docs/INSTALACAO_DEPLOY.md`.

## Cuidados
- `deploy/install-zapin.sh` tem uma linha local não commitada (`include snippets/zapin-pesquisa*.conf`), de outro serviço. Não commitar nem apagar.
- Arquivos com CRLF e LF misturados: preserve o fim de linha.
- O mesmo servidor hospeda NEXOP e OLT Manager.
- IA e transcrição estão desligadas e dependem do serviço do Lovable.

## Pendências
1. **Próximo passo:** publicar a `fix/admin-nao-vira-super-admin` (com o OK do usuário). Até lá, não criar usuário `admin`. Em seguida, a ordem da `docs/AVALIACAO_ARQUITETURA.md`. Backup externo depende de resposta do usuário.
2. Menu real do chatbot da MarAzul Telecom: o usuário precisa informar opções e filas.
3. Teste da API oficial da Meta, quando houver conta (`docs/META_CLOUD_API.md`).
4. Usuário: conferir a aba Actions do GitHub e desconectar o projeto no painel do Lovable.

## Histórico
### 12/12/2026 — Claude
- P19: testado em banco temporário já apagado, 18 casos antes e depois da migration: as trocas indevidas são barradas e as legítimas (próprio nome, admin gerindo subordinados, super admin, servidor) continuam.
- P18: testado numa cópia isolada do sistema (banco, login e telas), já apagada: entrar, renovar a sessão, token antigo, tela aberta (cai em ~4 s) e reativar. Na mesma cópia passaram pela tela: atendente sem a lixeira em Contatos, supervisor apagando conversa e aviso de telefone repetido (P17). O teste revelou o P19. Importação de lista em outro formato segue sem teste pela tela. Publicado em 12/12/2026 às 11:58.
- Permissão para apagar (autorizada): testada por cargo em banco temporário já apagado, antes e depois da migration. Telas só com tipos e build, sem teste no navegador. Apagar mensagens avulsas pela tela continua só para super admin. Publicado em 12/12/2026 às 11:37; em produção, o banco recusou a exclusão com o perfil de atendente (teste desfeito).
- Contatos duplicados "Isabela" e "Isabela Alves" unidos no banco com o OK do usuário: agendamento transferido e "Isabela" apagado. Não há outros duplicados conhecidos.
- P17: webhook testado em banco temporário já apagado (formatos, empresas separadas, grupo, duplicado antigo). Importação, cadastro e "Nova conversa" usam a mesma regra, com testes só da lógica.
- P15 e P16: testados com 567 eventos reais reprocessados (só leitura), gravação em banco temporário já apagado, e download real de 5 mídias de álbum. Teste real em produção às 10:42: agendamento gravado na conversa com origem `campaign` e reação ligada à mensagem. Também chegou um modelo de empresa, gravado como texto. Álbum de fotos ainda sem teste ponta a ponta.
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
