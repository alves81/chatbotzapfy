# Zapin — Continuidade

Ponto de retomada para Claude e Codex. Atualize ao fim de cada tarefa, com o registro mais recente no topo do histórico. Nunca grave senhas, tokens ou chaves.

## Leia primeiro
`CLAUDE.md` (regras, valem para qualquer agente), `AGENTS.md`, `docs/ARQUITETURA.md`, `docs/BANCO_DE_DADOS.md`, `docs/PROBLEMAS_E_PENDENCIAS.md` e `docs/AVALIACAO_ARQUITETURA.md`.

## Estado atual (31/12/2026 UTC)
- **Produção:** https://zapin.superitelecom.com.br, com o código do commit `5ba37eb` (troca pelo painel deixa registro, publicado em 31/12/2026 às 18:50 UTC, 15:50 em Brasília), já na `main`.
- **Banco:** migrations aplicadas até `0017_login_duas_etapas`.
- **Lovable:** não é mais usado.
- **Backup externo:** ativo desde 14/12/2026 (`zapin-backup-externo.timer`, 04:30 UTC) para o servidor de e-mail, 189.91.142.130. Como usar e restaurar: `docs/INSTALACAO_DEPLOY.md`. O usuário confirmou que guardou a senha fora do servidor.

## Como retomar (atualizado em 31/12/2026)
- **Pronto e não publicado:** branch `feat/itens-leves-1` (F10, F35, F36 e F40). Falta o OK para publicar e juntar na `main`. O banco e as funções não mudam.
- **Próximo sugerido (sem OK ainda):** os itens que mudam regra acabaram. Restam os leves da segunda crítica: F28, F37, F38, F39, F41 e F62.
- **Decisões em aberto do usuário:** guardar o motivo da recusa pede coluna nova em `messages`; responder em conversa aberta sem dono também deve pegar o atendimento? (hoje só em pendente).
- **Limite conhecido, não corrigido:** o banco devolve no máximo 1000 linhas por consulta (`PGRST_DB_MAX_ROWS`). Campanha para "todos" ou por etiqueta com mais de 1000 contatos pegaria só os 1000 primeiros, sem aviso. A maior empresa tem 150 contatos em 30/12.
- **Aguardando o usuário:** servidor novo para a rádio (ver `../radio-canais/CONTINUIDADE.md`); ver no celular do cliente como aparece a resposta a uma foto; testar resposta a um áudio; ativar as duas etapas no login.
- **Segunda crítica do Atendimento (30/12/2026):** nota 25/40 (era 22), 66 achados em `.impeccable/critique/2026-12-30T19-19-30Z__src-routes-authenticated-conversations-tsx.md` (só neste PC, fora do Git). Os números F desta são outros, não os da primeira. Corrigidos e publicados: F5, F6, F8 e F13. Também publicados: F2, F3, F4, F7, F9 (Desfazer), F16 e F22. Graves que faltam: "Pegar" ausente ou disputado por dois (F2, F3, F7) e espera que zera quando o cliente insiste (F4), que mexem em regra de negócio e pedem OK; entrega recusada que parece enviada (F1, sem casos em 30 dias; publicada em 31/12).
- **Crítica do Atendimento (30/12/2026):** nota 22/40, 61 achados em `.impeccable/critique/2026-12-30T12-43-25Z__src-routes-authenticated-conversations-tsx.md` (só neste PC, fora do Git). Corrigidos e publicados: F1 a F8, F9, F12, F11 (falta silenciar), F13, F14, F15 (só desfazer), F18, F26, F10 (até 1000 conversas), F32 (verde), F34, F35 (menos o texto das mensagens), F36, F20, F21, F38, F16, F17, F22 (só no Atendimento), F23, F24, F27, F28, F29 (sem opção de densidade), F37 e F30. Também publicados às 16:25 UTC: F40, F41, F48, F51, F52, F54 e parte do F39 (cabeçalho). Publicados às 17:06 UTC: F19, F33, F57. Publicados às 17:17 UTC: F42, F49, F53. Publicados às 17:30 UTC: F50, F56, F60. Publicados às 17:41 UTC: F25, F55, F58. Publicados às 17:58 UTC: F43 a F47, F59, F61. Publicado às 18:15 UTC: F39. Publicado às 18:25 UTC: F31. **Crítica encerrada.** Só se o usuário pedir: silenciar avisos (F11), opção de densidade da lista (F29), busca sem acento no texto das mensagens (F35) e busca além de 1000 conversas (F10).
- Tarefa nova: criar uma branch a partir da `main`. Se houver commits locais só deste arquivo depois dela, parta da branch atual para não perdê-los.

## Exige autorização do usuário
Publicar em produção, push na `main`, mudar o banco, regra de negócio ou dependência, e remover arquivos. Migrations só aditivas.

## Comandos
- **Testar:** copie `src` e `supabase` para `E:\dev\zapin-build` e, lá, rode `node node_modules/typescript/bin/tsc --noEmit` e `node node_modules/vitest/vitest.mjs run` (252 testes).
- **Publicar:** `powershell -ExecutionPolicy Bypass -File deploy\build-local.ps1` (já envia ao servidor) e depois, no servidor, `bash /opt/zapin/deploy/install-zapin.sh` (aplica migrations pendentes e reinicia).
- **Servidor:** `root@189.91.128.237`, por chave SSH. App no serviço `zapin`; banco no contêiner `zapin-db`; webhooks em `zapin-functions`.
- **Detalhes:** `docs/INSTALACAO_DEPLOY.md`.

## Cuidados
- Build: em 20/12/2026 o `npx bun@1` passou para o bun 1.5.0 e a primeira execução falhou ao limpar o cache (EBUSY). Rodar de novo resolveu.
- `deploy/install-zapin.sh` tem uma linha local não commitada (`include snippets/zapin-pesquisa*.conf`), de outro serviço. Não commitar nem apagar.
- Arquivos com CRLF e LF misturados: preserve o fim de linha.
- O mesmo servidor hospeda NEXOP e OLT Manager.
- IA e transcrição estão desligadas e dependem do serviço do Lovable.

## Pendências
0. **Velocidade do Atendimento** (`docs/DESEMPENHO_ATENDIMENTO.md`): etapas 1 e 2 publicadas em 20/12/2026; etapa 3 (abrir conversa rápido) publicada em 20/12/2026 às 15:42 UTC. Falta a 4 (rádio). A etapa 4 (rádio) envolve outro projeto.
1. **Próximo passo:** o usuário ativa as duas etapas na conta dele (nome, embaixo no menu lateral) e testa entrar com um aplicativo autenticador de verdade. Conferir então mensagem ao vivo e abertura de arquivos com a proteção ligada. O usuário disse em 15/12/2026 que já testou edição e encaminhamento com o WhatsApp real.
   - **Disco em 28/12/2026: 88% usado, 6,8 GB livres de 58 GB.** `/srv/radio` ocupa 19 GB (radio70 9,0; anos80 4,9; modao 4,4). A estimativa a seguir não vale mais. Decisão do usuário em 28/12/2026: não mexer por enquanto; em 29/12 ele vai tentar arrumar outro servidor para a rádio. Não apagar nada dela.
   - Atenção ao disco: os arquivos crescem de 50 a 100 MB por dia, e o servidor guarda o original mais 2 cópias locais. Com 33 GB livres, estimativa de 4 a 5 meses. Depois, será preciso mais disco ou uma regra para apagar mídia antiga (regra de negócio: decisão do usuário).
2. Menu real do chatbot da MarAzul Telecom: o usuário precisa informar opções e filas. **Pediu para ser lembrado.**
3. Teste da API oficial da Meta, quando houver conta (`docs/META_CLOUD_API.md`).
4. Usuário: conferir a aba Actions do GitHub e desconectar o projeto no painel do Lovable. **Pediu para ser lembrado.**
5. Backup externo do NEXOP e do OLT Manager (opcional, precisa de OK). **Pediu para ser lembrado.**

## Histórico
### 31/12/2026 — Clique duplo, busca e janela de transferir (NÃO PUBLICADO)
- **Clique duplo (F10):** o botão principal do cabeçalho ignora cliques por 800 ms depois de trocar de ação na mesma conversa. Pegar e Iniciar ficam travados até a tela mostrar a situação nova. Alt+C não tem espera.
- **Busca (F35, F36):** o campo diz "Nome, nº, mensagem", com reticências quando não cabe e a frase inteira na dica. Durante a busca, as abas contam os resultados.
- **Transferir (F40):** filas com a cor; responsável e fila atuais aparecem marcados e não podem ser escolhidos. Em massa, não há marca.
- **Testado:** com servidor falso, clique duplo em Pegar (120 e 450 ms), Iniciar e Reabrir, fechar logo depois, busca com e sem resultado, limpar, e as listas da janela. Tipos, 262 testes e build ok.

### 31/12/2026 — Trocar responsável ou fila pelo painel deixa registro (PUBLICADO)
- **Decisão do usuário em 31/12:** o painel grava a mesma nota interna e o mesmo `conversation_transferred` de "Transferir" (F18). As trocas passam a contar em "Transferidas" no relatório e a aparecer em Notificações.
- **Como:** o painel usa `transferConversation` e `undoTransfer`, que agora também desfaz quando a troca foi para "sem responsável" ou "sem fila". `assignConversation` ficou sem uso e saiu.
- **Desfazer** só vale se ninguém mexeu depois; senão, avisa.
- **Testado:** com servidor falso, trocar responsável e fila, tirar a fila, desfazer cada um, mudança no meio, notas e registros. Tipos, 261 testes e build ok.
- **Não testado:** no banco real.

### 31/12/2026 — Responder também inicia a pendente transferida (PUBLICADO)
- **Decisão do usuário em 31/12:** quando o responsável responde a uma pendente que já é dele, ela vai para Abertas, com "Desfazer", como já acontecia com a sem responsável.
- **Não inicia:** se o envio falhar, se a conversa já passou para outro ou se quem responde não é o responsável.
- **Testado:** com servidor falso, cada caso acima, dois textos seguidos, desfazer e o botão "Iniciar". Tipos, 261 testes e build ok.
- **Não testado:** áudio, arquivo e modelo da Meta, que passam pela mesma função (`afterReply`), e envio real.

### 31/12/2026 — "Iniciar atendimento" na pendente transferida (PUBLICADO)
- **Decisão do usuário em 31/12:** quem recebe uma pendente transferida vê "Iniciar atendimento", que a leva para Abertas, com "Desfazer" (F19). Alt+P faz o mesmo. Transferir não abre sozinho, para dar para ver o que ainda não começou.
- **Não mudou:** responder a essa pendente sem clicar em "Iniciar" não a tira de Pendentes.
- **Testado:** com servidor falso, minha, de colega e sem responsável; iniciar, desfazer, Alt+P, conversa que mudou de responsável antes do clique; celular e tema escuro. Tipos, 261 testes e build ok.
- **Não testado:** com dois atendentes reais.

### 31/12/2026 — Pegar e transferir várias conversas de uma vez (PUBLICADO)
- **Decisão do usuário em 31/12:** "Pegar" em massa só as sem responsável; "Transferir" em massa para atendente ou fila; os dois com "Desfazer" (F17). Responder em massa ficou para depois, pelo risco de o WhatsApp bloquear o número.
- **Pendente transferida a alguém** continua em Pendentes, sem "Pegar" para o novo dono, igual à transferência de uma só. É o F19, próxima decisão.
- **Testado:** com servidor falso, pegar com mistura de livre, minha, de colega e fechada; só de colega; transferir para atendente e para fila; já estava lá; desfazer de cada um; Esc mantém a seleção; transferência de uma conversa só; celular e tema escuro. Tipos, 260 testes e build ok.
- **Não testado:** no banco real, com dezenas de conversas, e duas pessoas pegando as mesmas ao mesmo tempo.

### 31/12/2026 — O filtro "Esperando" fica lembrado (PUBLICADO)
- **Decisão do usuário em 31/12:** manter Abertas por mais recente e lembrar o filtro "Esperando" por atendente neste navegador (F15).
- **Testado:** com servidor falso, ligar, recarregar, passar por Fechadas, sair da tela e voltar, celular e desligar. Tipos, 257 testes e build ok.

### 31/12/2026 — Som e aviso só das minhas e das sem responsável (PUBLICADO)
- **Decisão do usuário em 31/12:** tocar e avisar só nas conversas da pessoa e nas sem responsável; não avisar da conversa aberta com a tela visível; botão no topo do Atendimento para silenciar o som, lembrado por navegador (F34). Silenciado, o aviso na tela continua.
- **Cuidado na regra:** cliente que volta numa conversa fechada avisa todos, porque a mensagem é gravada antes de a conversa perder o responsável antigo. Sem conseguir consultar a conversa, avisa.
- **Não mudou:** os avisos gerais dos gestores (conversa nova, fechada, reaberta), que não tocam som.
- **Testado:** com servidor falso, conversa à vista, minha, sem responsável, de outro, fechada de outro, grupo escondido, aberta com a tela escondida, silenciar, recarregar e religar. Tipos, 257 testes e build ok.
- **Não testado:** o som de verdade numa caixa de som (contei os bipes disparados) e dois atendentes reais ao mesmo tempo.

### 31/12/2026 — Responder numa conversa fechada reabre (PUBLICADO)
- **Decisão do usuário em 31/12:** faixa "Conversa fechada" acima do campo, e enviar reabre. O responsável continua; sem responsável, fica com quem respondeu (F31).
- **Não reabrem:** encaminhar, agendar, campanha e robô. Reenviar um arquivo recusado usa o encaminhar, então também não reabre.
- **Testado:** com servidor falso, conversa de outro, sem dono e própria; falha no envio (continua fechada), dois textos seguidos, dois arquivos, "Fechar de novo", celular e tema escuro. Tipos, 252 testes e build ok.
- **Não testado:** envio real pelo WhatsApp, áudio, modelo da Meta e grupo fechado (só a regra, nos testes automáticos).

### 31/12/2026 — Pendentes sem responsável aparecem com "Apenas as minhas" (PUBLICADO)
- **Decisão do usuário em 31/12:** com o filtro ligado, a aba Pendentes (lista, contagem e busca feita nela) mostra as da pessoa e as sem responsável (F26). As de outro atendente continuam escondidas, e as outras abas não mudam.
- **Por quê:** as 11 pendentes da MarAzul estavam todas sem responsável, e o filtro mostrava "Pendentes 0".
- **Testado:** com servidor falso, as quatro abas com e sem o filtro e a busca. O PostgREST de produção aceitou o filtro (só leitura). Tipos, 250 testes e build ok.
- **Não testado:** com um atendente real usando o filtro.

### 31/12/2026 — Vermelho só para quem espera há mais de 1 hora (PUBLICADO)
- **Decisão do usuário em 31/12:** de 5 min a 1 h, laranja; acima de 1 h, selo vermelho. Antes, tudo acima de 15 min era vermelho (F14). A ordem da lista e o filtro "Esperando" não mudaram.
- **Testado:** com servidor falso, temas claro e escuro. Tipos, 249 testes e build ok.

### 31/12/2026 — Vários arquivos, agendadas do contato, avisos e topo da lista (PUBLICADO)
- **Feito:** até 10 arquivos por vez, com legenda em cada um (F23); agendadas do contato no painel, com cancelar (F25); avisos abaixo do cabeçalho (F33); topo da lista de cerca de 215 para 156 px, e de 335 para 228 px na seleção (F29).
- **Mudança em Agendamentos:** cancelar algo que já saiu agora dá aviso; antes, marcava como cancelado.
- **Testado:** com servidor falso, envio de 3, falha no meio e reenvio, 12 arquivos, agendar e cancelar, seleção em massa, celular. Tipos, 249 testes e build ok.
- **Não testado:** envio real de vários arquivos pelo WhatsApp e cancelar um agendamento real.

### 31/12/2026 — Janelas, carregamento, respostas rápidas e busca (PUBLICADO)
- **Feito:** clicar fora não apaga o que foi digitado nas janelas (F24); conversa carregando não mostra dados falsos nem ações ativas (F30); botão de respostas rápidas (F27); fechar a busca devolve o cursor (F21).
- **Corrigido junto:** a lista de respostas rápidas mostrava só 8 modelos e não acompanhava as setas; "/" sozinho podia ser enviado ao cliente.
- **Testado:** com servidor falso, todas as janelas, carga lenta, falha e nova tentativa, 14 modelos, celular e tema escuro. Tipos, 244 testes e build ok.
- **Não testado:** toque num celular de verdade.

### 31/12/2026 — Limite de texto, microfone, agendamento e barra de resposta (PUBLICADO)
- **Feito:** aviso e bloqueio acima de 4.000 caracteres (F11); orientação para liberar o microfone (F12); agendamento recusa horário que já passou, confirma com dia e hora e limpa o rascunho (F20); "Respondendo a" não cobre mais a última mensagem (F32).
- **Mudança na tela Agendamentos:** a recusa no servidor vale lá também. Antes, "uma vez" com horário passado era aceito e saía na próxima execução.
- **Testado:** com servidor falso, os quatro pontos, com recusa também no servidor, tema escuro e celular. Tipos, 244 testes e build ok.
- **Não testado:** microfone realmente bloqueado (o erro foi simulado) e a tela Agendamentos com data passada.
- **Não feito:** botão "Editar" no balão de envio que falhou, sugerido em F11.

### 31/12/2026 — Resposta recusada mantém o cliente esperando (PUBLICADO)
- **Decisão do usuário em 31/12:** resposta que o WhatsApp recusou não encerra a espera. A contagem segue desde a primeira mensagem sem resposta, não recomeça.
- **Feito:** `waitingSince` ignora mensagem nossa com status `error`. Vale para a lista, o filtro, a ordem e "Próxima ao fechar".
- **Testado:** com servidor falso, responder, recusar ao vivo e reenviar. Tipos, 232 testes e build ok.
- **Não testado:** recusa real do WhatsApp (não há nenhuma no banco).

### 31/12/2026 — Aviso de mensagem recusada pelo WhatsApp (PUBLICADO)
- **Causa:** o webhook grava `error` quando o WhatsApp recusa a entrega, mas a tela só tratava `failed`; a recusada aparecia em cinza, como uma enviada.
- **Feito:** `src/lib/refused.ts`; "Não entregue" e "Enviar de novo" no balão; "Mensagem não entregue" na lista, também para leitor de tela e ao vivo.
- **Testado:** com servidor falso, recusa ao vivo na conversa aberta e em outra, reenvio de texto e foto, recusa repetida, falha no reenvio, robô, tema escuro e celular. Custo da consulta no banco real, só leitura: 22 ms para 138 conversas. Tipos, 231 testes e build ok.
- **Não testado:** recusa real do WhatsApp (não há nenhuma no banco); reenvio de áudio, vídeo, documento e em grupo.

### 30/12/2026 — Listas grandes em campanhas, contatos e ações em massa (PUBLICADO)
- **Causa:** a mesma das Notificações: muitos ids numa consulta dão 502. Na importação, cada celular vira 6 telefones na consulta; com lotes de 60, uma planilha com mais de uns 35 contatos passaria do limite.
- **Feito:** `inChunks` em campanhas (contatos escolhidos), ações em massa de contatos, relatório por etiqueta, auditoria, fechar/desfazer/excluir/juntar conversas e excluir mensagens; no máximo 5 lotes ao mesmo tempo. Filtro e campanha por etiqueta usam junção no banco. Importação em lotes de 20.
- **Testado:** consultas novas no banco real, só leitura (18 contatos da etiqueta, igual ao banco); com servidor falso, campanhas de 220 a 300 contatos, 200 etiquetas, importar 120, excluir 150 contatos, fechar e desfazer 200, excluir 100 conversas, juntar 90, auditoria com 200. Tipos, 224 testes e build ok. Nenhuma campanha foi enviada.
- **Não testado:** excluir mensagens em massa (só super admin) e os botões na tela com listas grandes.

### 30/12/2026 — Notificações que não ficavam lidas (PUBLICADO)
- **Causa:** a tela e o contador do menu pediam até 200 ids por consulta; com cerca de 90, o cabeçalho da resposta passa do limite do nginx e vem 502. O erro era ignorado: tudo aparecia não lido, sem nome do contato e com avisos de grupo. A última marcação guardada é de 16/12.
- **Feito:** consultas em lotes de 50 (`src/lib/in-chunks.ts`), também no tempo de resposta do relatório de atendentes. Agora uma falha aparece como erro, não como dado errado.
- **Testado:** no banco real, só leitura, 50 ids respondem e 200 dão 502; com servidor falso, 200 avisos, nomes, lidas, grupos ocultos e "Marcar todas como lidas". Tipos, 224 testes e build ok.
- **Não testado:** relatório de atendentes na tela.

### 30/12/2026 — Regras de quem atende e da espera (PUBLICADO)
- **Autorizado pelo usuário** ("Pode mudar", 30/12): Pegar em toda conversa sem dono; o segundo não toma a conversa; responder pendente já pega, com Desfazer; espera desde a primeira mensagem sem resposta.
- **Decidido na implementação:** grupo aberto não mostra Pegar (todos ficam sem dono); responder a aberta sem dono não pega; a ordem "Aguardando há mais tempo" passou a seguir a espera.
- **Efeito esperado:** cerca de 9 conversas passam a mostrar espera de dias, porque o cliente escreveu várias vezes sem resposta.
- **Consulta conferida no banco real (leitura):** 12 ms no banco; lotes de 50 ids por causa do 502 do nginx.
- **Testado com servidor falso:** pegar, desfazer, disputa, outro pegando ao vivo, responder pendente, Alt+P, robô no meio, conversa reaberta, 390px. Envio, áudio e rolagem repetidos. Tipos, 221 testes e build ok.
- **Não testado:** dois atendentes reais, template da Meta e celular real.

### 30/12/2026 — Trabalho do atendente que se perdia (PUBLICADO)
- **Causa:** rascunhos, notas e mensagens com falha viviam só na memória da tela de Atendimento; o áudio que falhava era descartado.
- **Feito:** rascunho, nota, citação, aba e conversa aberta voltam ao trocar de tela ou recarregar (`src/lib/inbox-resume.ts`); fila de envio fora da tela (`src/lib/outbox.ts`); "Mensagem não enviada" em vermelho na lista; áudio aparece na hora com relógio e, se falhar, fica com ouvir, tentar de novo e descartar.
- **Corrigido junto:** ao voltar de outra tela, a conversa já carregada não buscava as mensagens anteriores.
- **Testado com servidor falso:** troca de tela, recarregar, falha no meio da troca, falha ao subir o arquivo e no WhatsApp, reenviar, descartar, sair da conta, temas claro e escuro, 390px. Rascunho, gravação e rolagem repetidos. Tipos, 217 testes e build ok.
- **Não testado:** WhatsApp real e celular real.

### 30/12/2026 — Claude (botão Fechar com contorno) — PUBLICADO 18:25 UTC
- Branch `fix/fechar-contorno`, escolha do usuário. Só o estilo muda; a ação e o Alt+C são os mesmos.
- **Testado com servidor falso:** temas claro e escuro, 390 e 1400px, e o fechamento da conversa. Tipos, 210 testes e build ok.

### 30/12/2026 — Claude (painel do contato em gaveta) — PUBLICADO 18:15 UTC
- Branch `feat/painel-em-gaveta`, com OK do usuário. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Também:** de 1024 a 1280px, Transferir e Buscar voltaram ao cabeçalho; ao fechar qualquer gaveta (`ui/sheet`) o foco volta a quem abriu.
- **Testado com servidor falso:** de 390 a 1400px, com o menu reduzido e fixo, nos dois temas; editar o contato pela gaveta; alargar a janela com ela aberta. Rascunho, gravação e rolagem repetidos. Tipos, 210 testes e build ok.
- **Resta da crítica:** F31 ("Fechar" em contorno), que depende do usuário.

### 30/12/2026 — Claude (teclado e leitor de tela) — PUBLICADO 17:58 UTC
- Branch `feat/teclado-leitor-de-tela`, com OK do usuário. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Também:** rótulos ligados aos campos das janelas e do painel, botão "Pular para o campo de mensagem" (só aparece com Tab), textos de 11px para 12px e etiqueta do número com respiro.
- **Vale no app todo:** o foco que volta e o botão "Fechar" das janelas (o leitor dizia "Close").
- **Testado com servidor falso:** da busca ao campo em 16 Tabs (eram mais de 80 na mesma tela); setas, Home, End, Enter e seleção com espaço; aviso de texto e foto; foco em 9 janelas; nova conversa. Rascunho, gravação e rolagem repetidos. Tipos, 210 testes e build ok.
- **Não testado:** um leitor de tela de verdade (NVDA) e as janelas das outras telas.
- **Restam da crítica:** F31 ("Fechar" em contorno, depende do usuário) e F39 (painel do contato em gaveta abaixo de 1280px).

### 30/12/2026 — Claude (hora, menu lateral e cor de Pendentes) — PUBLICADO 17:41 UTC
- Branch `fix/hora-menu-pendentes`, com OK do usuário. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Pendentes:** a mesma cor no menu, na aba, no menu do celular (era vermelho) e no Dashboard (era verde).
- **Testado com servidor falso:** texto curto, duas linhas, longo, link sem espaços e foto com legenda, em 1400 e 390px; menu em 800 e 1300 de altura, reduzido, aberto e rolado até o fim; as quatro cores. Rascunho, gravação e rolagem repetidos. Tipos, 205 testes e build ok.
- **Não testado:** mensagem editada e escolha do menu do bot com o novo arranjo da hora.

### 30/12/2026 — Claude (largura, atalhos e título) — PUBLICADO 17:30 UTC
- Branch `fix/largura-atalhos-titulo`, com OK do usuário. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Testado com servidor falso:** mensagem longa em 1920 (574px, antes cerca de 860), 1400, 1100 e 390px; título para contato com nome, sem nome e grupo; lista de atalhos. Rascunho, gravação e rolagem repetidos. Tipos, 205 testes e build ok.
- **Se parecer que não chegam mensagens:** comparar a tabela `messages` do Zapin com `"Message"` do banco `evolution` (mesmo container `zapin-db`). Em 30/12 houve 8 minutos sem entrada após um deploy, e a Evolution também não tinha recebido nada: era só falta de movimento.

### 30/12/2026 — Claude (contraste, plural e renomear) — PUBLICADO 17:17 UTC
- Branch `fix/contraste-plural-renomear`, com OK do usuário. Sem mudança no banco.
- **Contraste medido:** abas e contagens 6,29:1 no claro e 7,3:1 no escuro; tempo de espera em vermelho 5:1 ou mais nos dois, inclusive na conversa aberta. O mínimo é 4,5:1.
- **Plural:** também em Auditoria e em Mesclar duplicatas. Usar sempre `plural()` de `src/lib/utils.ts`.
- **Testado com servidor falso:** seleção de 0, 1 e 3 conversas, renomear pelo menu, temas claro e escuro. Rascunho, gravação e rolagem repetidos. Tipos, 205 testes e build ok.
- **Não testado:** os textos novos de Auditoria e Mesclar duplicatas na tela; renomear um grupo.

### 30/12/2026 — Claude (áudio, atalho e "desconectado") — PUBLICADO 17:06 UTC
- Branch `fix/audio-atalho-desconectado`, com OK do usuário. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Causa do "(desconectado)" falso:** o cabeçalho usa os dados da lista enquanto carrega, e a lista não traz o estado do número; a falta dele contava como desconectado.
- **Testado com servidor falso:** áudio pelo clipe e colado, ouvir, cancelar e enviar; foto continua com legenda; Alt+T e Alt+N; etiqueta ao abrir e com o número realmente desconectado. Rascunho, gravação e rolagem repetidos. Tipos, 205 testes e build ok.
- **Não testado:** arrastar um áudio e enviar um arquivo de áudio pelo WhatsApp de verdade.

### 30/12/2026 — Claude (abrir na mensagem encontrada) — PUBLICADO 16:36 UTC
- Branch `feat/abrir-na-mensagem`, com OK do usuário. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- Enviar uma mensagem com a tela parada numa antiga agora desce até o fim; antes, vindo de um link, ficava parada.
- **Testado com servidor falso:** mensagem recente e antiga (busca páginas anteriores), conversa já aberta, clicar de novo, "Ir para a última", enviar, mensagem nova chegando, busca por nome, celular. Rascunho, gravação e rolagem repetidos. Tipos, 205 testes e build ok.
- **Não testado:** conversa real com fotos acima da mensagem encontrada, que podem mover a tela ao carregar.

### 30/12/2026 — Claude (busca e "Só as minhas") — PUBLICADO 16:25 UTC
- Branch `feat/busca-trecho-minhas`, criada sobre a `feat/cabecalho-botoes-numero`, com OK do usuário. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- A busca passou a ler as mensagens da mais nova para a mais antiga: 35 ms na produção, com 11 mil mensagens (medido só com leitura).
- **Testado com servidor falso:** busca por texto, nome e sem resultado; limpar com Esc e "x"; filtro ligado, recarregado e desligado; Pendentes vazia; computador e celular. Rascunho, gravação e rolagem repetidos. Tipos, 205 testes e build ok.
- **Não testado:** trecho vindo da transcrição de um áudio real, na tela.

### 30/12/2026 — Claude (cabeçalho, botões e número) — PUBLICADO 16:25 UTC
- Branch `feat/cabecalho-botoes-numero`, com OK do usuário. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Testado com servidor falso:** larguras 390, 700, 800, 1100, 1280 e 1400; toque; transferir pelo menu e pegar atendimento no celular; nova conversa sem pista, com conversa aberta e com o último número usado. Rascunho, gravação e rolagem repetidos. Tipos, 202 testes e build ok.
- **Não testado:** celular de verdade.

### 30/12/2026 — Claude (avisos no tema escuro) — PUBLICADO 30/12 15:48 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros.
- Branch `fix/avisos-tema-escuro`, com OK do usuário. Causa: o `Toaster` não recebia o tema e ficava sempre claro. Correção só em `src/components/ui/sonner.tsx`; vale para todas as telas.
- **Testado com servidor falso:** aviso verde, vermelho e neutro no escuro; verde e neutro no claro; trocar o tema com o aviso aberto; recarregar. Tipos, 199 testes e build ok.

### 30/12/2026 — Claude (filtro "Esperando resposta") — PUBLICADO 30/12 15:38 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros.
- Branch `feat/filtro-esperando`, com OK do usuário para fazer. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Testado com servidor falso:** as quatro abas, busca, responder com o filtro ligado, fechar todas as visíveis e desfazer, lista vazia, celular e tema escuro. Rascunho, gravação e rolagem repetidos. Tipos, 199 testes e build ok.
- **Não testado:** dados reais e o filtro junto com uma fila escolhida.

### 30/12/2026 — Claude (espera até a resposta) — PUBLICADO 30/12 15:26 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros.
- Branch `feat/espera-ate-responder`. Mudança de regra autorizada pelo usuário. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Efeito em produção (medido em 30/12):** 78 conversas passam a mostrar espera (64 abertas, 14 pendentes), contra 7 antes; 55 delas há mais de 1 dia.
- **Testado com servidor falso:** abrir sem responder, responder pelo Zapin e pelo celular, só robô, campanha depois da resposta, próxima ao fechar. Rascunho, gravação e rolagem repetidos. Tipos, 198 testes e build ok. Consultas por origem conferidas no banco de produção (só leitura).
- **Limite conhecido:** 1 conversa aberta importada em 05/12 tem as duas datas iguais e vai aparecer esperando mesmo já respondida.

### 30/12/2026 — Claude (cor do tempo de espera) — PUBLICADO 30/12 15:14 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros.
- Branch `feat/cor-tempo-espera`, com OK do usuário para fazer. Só aparência; sem mudança no banco nem nos outros limites.
- **Testado com servidor falso:** aba Pendentes no computador (claro) e no celular (escuro). Contraste calculado, tipos, 190 testes e build ok.
- **Observado, não alterado:** a espera depende de `unread_count`. Abrir a conversa zera o contador, e o cliente sai da conta de espera mesmo sem resposta. Sugerido ao usuário como próximo item.

### 30/12/2026 — Claude (lista compacta e dados do contato) — PUBLICADO 30/12 14:50 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros.
- Branch `feat/lista-compacta-painel`, com OK do usuário para fazer. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md` e `DESIGN.md`.
- **Testado com servidor falso:** as quatro abas, contato completo e vazio, editar pelo painel e pela gaveta, celular e tema escuro. Rascunho, gravação e rolagem repetidos. Tipos, 190 testes e build ok. A consulta das etiquetas funcionou no banco de produção (só leitura).
- **Não testado:** salvar o contato pelo painel com dados reais e editar um grupo.

### 30/12/2026 — Claude (encaminhar em uma janela, "atendente" e atalhos) — PUBLICADO 30/12 14:37 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros.
- Branch `feat/encaminhar-atendente-atalhos`, criada a partir da `feat/transferir-esc-palavras`, com OK do usuário para fazer. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Testado com servidor falso:** encaminhar foto, texto e 3 mensagens; busca sem acento e por telefone; tirar escolhido; limite de 20; celular e tema escuro; atalhos pelo menu e por Ctrl + /; "Atendente" em Usuários, Atendentes e Relatórios. Rascunho, gravação, rolagem e Esc repetidos. Tipos, 188 testes e build ok.
- **Não testado:** dados reais, escolha entre dois números na janela de encaminhar e o aviso de contato fora das 24 horas (API oficial).

### 30/12/2026 — Claude (desfazer transferência, Esc na resposta e textos) — PUBLICADO 30/12 14:37 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros.
- Branch `feat/transferir-esc-palavras`, com OK do usuário para fazer. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Testado com servidor falso:** transferir para atendente e fila, desfazer, e desfazer depois de alguém mexer; Esc no campo, fora dele e com respostas rápidas, busca, menu e janela abertos; selo "desconectado" e janela Nova conversa. Rascunho, gravação e rolagem repetidos. Tipos, 184 testes e build ok.
- **Não testado:** dados reais, a gravação das notas no banco e o aviso de falha ao receber mensagem.

### 30/12/2026 — Claude (próxima conversa, textos do balão e gaveta do contato) — PUBLICADO 30/12 14:18 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros.
- Branch `feat/proxima-balao-painel`, com OK do usuário para fazer. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- No banco há 51 mensagens antigas com JSON cru, 5 "não suportada" e 30 localizações: agora aparecem com texto claro.
- **Testado com servidor falso:** Próxima, Desfazer e pular a de outro atendente; localização, não suportada, JSON e foto sem arquivo; gaveta em 820px e no celular, com a nota mantida ao alargar a tela. Rascunho, gravação e rolagem repetidos. Tipos, 184 testes e build ok.
- **Não testado:** dados reais.

### 30/12/2026 — Claude (botão de novas, busca em todas as abas e verde) — PUBLICADO 30/12 14:02 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros.
- Branch `feat/novas-busca-verde`, com OK do usuário para fazer. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- Verde do tema claro: `--primary` de #16a34a para #15803d (texto branco passa de 3,3:1 para 5:1). Logo e tema escuro iguais.
- **Testado com servidor falso:** busca sem acento, por telefone formatado, com fila, sem resultado e trocando de aba; novas ao ler as antigas, ao clicar, ao rolar até o fim, com histórico e ao trocar de conversa; celular e tema escuro; Dashboard e Contatos com o verde novo. Rascunho, gravação e rolagem repetidos. Tipos, 177 testes e build ok.
- **Não testado:** dados reais.

### 30/12/2026 — Claude (arrastar arquivo, aviso com nome e desfazer) — PUBLICADO 30/12 13:50 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros.
- Branch `feat/arrastar-aviso-desfazer`, com OK do usuário para fazer. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Testado com servidor falso:** arquivo solto na conversa, no campo, na lista e sem conversa aberta; dois arquivos, pasta e áudio; envio do arquivo; aviso somando mensagens, dois contatos, grupo oculto, "Abrir" e celular; fechar 4 (abertas e pendentes) e desfazer; conversa que mudou antes do desfazer. Rascunho, gravação e rolagem repetidos. Tipos, 172 testes e build ok.
- **Não testado:** banco e WhatsApp reais.

### 30/12/2026 — Claude (campo que cresce, colar imagem e botão vermelho) — PUBLICADO 30/12 13:37 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros.
- Branch `feat/campo-colar-apagar`, com OK do usuário para fazer. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- Junto: Enter envia na legenda; Esc na pergunta de apagar não desfaz mais a seleção; botão vermelho também em Contatos, Modelos, Chatbots, Usuários e Instâncias.
- **Testado com servidor falso:** campo no computador e no celular, colar imagem, PDF, dois arquivos, áudio e texto com imagem, envio da imagem colada, apagar 1 e 7 conversas (sem confirmar), tema escuro. Rascunho, gravação e rolagem repetidos. Tipos, 169 testes e build ok.
- **Não testado:** Ctrl+V de verdade (o teste simula o evento), WhatsApp real, e o botão vermelho em Modelos, Chatbots e Usuários (sem dados falsos; é a mesma troca de classe).

### 30/12/2026 — Claude (responsável, filtro por fila e datas) — PUBLICADO 30/12 13:25 UTC
- Publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, sem reinícios nem erros, BORA e PESSOAL conectadas.
- Branch `feat/responsavel-fila-datas`, com OK do usuário para fazer. Sem mudança no banco. Detalhes em `docs/ARQUITETURA.md`.
- **Em produção, hoje, o filtro por fila não vai aparecer:** nenhuma conversa da BORA nem da PESSOAL tem fila (só existe "FILA TESTE", vazia). Ele surge quando o usuário criar as filas e ligá-las ao menu do bot, item que já está nos lembretes.
- **Testado com servidor falso:** três atendentes, cinco filas e "Sem fila", filtro lembrado após F5, fila excluída, aba vazia, Alt+seta dentro da fila, conversa de vários dias, histórico ao rolar, celular e tema escuro. Rascunho, gravação e rolagem repetidos. Tipos, 166 testes e build ok.
- **Falta ver** com dados reais na tela.

### 30/12/2026 — Claude (backup que parava quando chegava mídia) — NO SERVIDOR
- Branch `fix/backup-arquivo-mudando`. `deploy/zapin-backup.sh` aceita a saída 1 do `tar` (arquivo mudou durante a leitura), continua falhando com 2 ou mais e apaga cópias `.tmp` interrompidas, que ocupavam até 1,5 GB.
- **Testado** numa pasta isolada do servidor: o script antigo falhou com arquivo mudando, o novo concluiu com arquivo íntegro, e um erro real do `tar` ainda dá falha.
- Script instalado em `/usr/local/sbin/zapin-backup` e em `/opt/zapin/deploy`. Junto na `main` em 30/12/2026, com OK do usuário.

### 30/12/2026 — Claude (rascunho por conversa e falso "vazio") — PUBLICADO 30/12 13:02 UTC
- `fix/rascunho-por-conversa`, publicada e juntada na `main` com OK do usuário. Sem mudança no banco. Site 200, serviço sem reinícios nem erros, BORA e PESSOAL conectadas, mensagem de cliente recebida já na versão nova.
- **Backup:** a primeira tentativa antes de publicar falhou (`tar: file changed as we read it`: chegou uma mídia durante a cópia); a segunda deu certo. `deploy/zapin-backup.sh` trata esse aviso do `tar` como erro, então o backup diário pode falhar pelo mesmo motivo. Corrigido no registro acima.
- **Causa:** `draft`, `noteDraft` e a gravação eram um estado só para a tela inteira e usavam a conversa aberta na hora do envio; trocar de cliente levava junto o que estava digitado. O defeito esteve em produção até 30/12 às 13:02 UTC.
- **Agora:** texto, citação, nota e gravação ficam presos à conversa de origem; a lista mostra "Rascunho:". Falha ao salvar nota passa a avisar. Sair da tela desliga o microfone.
- **Lista e mensagens:** carregando, sem internet e falha do servidor têm aviso próprio; antes, tudo aparecia como "Ninguém esperando atendimento agora" ou "Sem mensagens ainda.". Com o tempo real ligado, a falha do servidor pode levar até uns 40 s para aparecer (consulta a cada 30 s mais as tentativas).
- **Testado com servidor falso:** troca por clique e por Alt+seta, envio para o número certo (texto e áudio), nota, celular 390 px, lentidão, sem internet, erro 500 na lista e nas mensagens, tema escuro, rolagem. Tipos, 156 testes e build ok.
- **Não testado:** WhatsApp real; rascunhos voltando numa atualização automática de verdade (só a restauração foi simulada).

### 29/12/2026 — Claude (celular, fotos e atualização automática) — PUBLICADO 30/12 01:21 UTC
- `feat/fotos-e-atualizacao-automatica`, publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, serviço sem reinícios nem erros, mesma versão na tela e no servidor. A próxima publicação é a primeira em que a tela deve se atualizar sozinha: conferir.
- **Defeito que ficou em produção de 28/12 às 23:43 UTC até esta publicação:** em telas com menos de 1024 px, abrir uma conversa mostra "Esta página não carregou". Causa: `CollapseSidebarOnChat` chamava `setOpen(false)`, que desde o menu reduzido alterna o "fixar"; o efeito repetia sem parar ("Maximum update depth"). Correção: só fecha o menu do celular (`setOpenMobile`). Achado no teste das fotos; reproduzido no código publicado, com dados simulados. O teste de celular de 28/12 só abriu o menu, não uma conversa.
- **Fotos dos contatos** (pedido do usuário): lista e topo da conversa (no celular, só na lista). Sem migration e sem gastar disco; detalhes em `docs/ARQUITETURA.md`. Medido em produção, só leitura: a Evolution já tem link válido para 115 das 138 conversas da PESSOAL e 9 das 15 da BORA; as demais consultadas (8) devolveram link novo em cerca de 0,2 s cada.
- **Atualização automática** (pedido do usuário para todos os projetos): ver "Atualização automática da tela" em `docs/ARQUITETURA.md`. Quem estiver com a tela antiga aberta precisa de um último F5 para receber esse recurso.
- **Testado com servidor falso:** fotos válidas, vencidas, quebradas e ausentes; recarregar não repete consultas; celular (390 px) e janela de 900 px abrem conversa. Troca real entre dois builds com a tela aberta: não recarregou com texto digitado, com resposta em andamento nem em uso; recarregou após 30 s parada, na mesma conversa, uma vez só. 150 testes, tipos e build OK. **Falta** o usuário conferir as fotos reais e o celular.
### 29/12/2026 — Claude (conversa abrir na última mensagem) — PUBLICADO 12:04 UTC
- `fix/abrir-na-ultima-mensagem`, publicada e juntada na `main` com OK do usuário. Backup antes com sucesso; site 200, serviço sem reinícios nem erros, código novo no ar. Disco do servidor em 89% (6,6 GB livres).
- Relato do usuário, com imagem: ao clicar num contato, a conversa parava um pouco antes da última mensagem.
- **Causa:** `onMessagesScroll` media só a distância até o fim. Se uma foto crescia junto com um evento de rolagem, a tela entendia que o atendente tinha subido e deixava de acompanhar o fim.
- **Correção** (`conversations.tsx`): só rolar para cima tira a tela do fim; um `ResizeObserver` acompanha qualquer mudança de altura (foto, reação, campo de digitar), no lugar dos avisos de carga de mídia.
- **Testado com servidor falso:** antes, 1 de 14 aberturas com 8 fotos lentas parou 896 px acima, e o caso forçado parou 338 px acima; depois, 0 nas 14 e no forçado. Sem regressão: histórico de 130 mensagens sem pular, quem lê antigas não é puxado, subir com a roda durante a carga, enviar, link para mensagem antiga, cursor e respostas a mídia. 141 testes, tipos e build OK. **Falta** o usuário conferir com conversas reais.
### 28/12/2026 — Claude (conexão, cursor, menu reduzido e responder mídia) — PUBLICADO 23:43 UTC
- Branch `feat/atendimento-ergonomia` (inclui os commits de `fix/reconexao-instancia`), publicada e juntada na `main` com OK do usuário. Backup antes da troca com sucesso; site 200, serviço sem reinícios nem erros, webhook novo no ar.
- **Conexão:** avisos `CONNECTION_UPDATE`/`QRCODE_UPDATED` atrasados são ignorados; QR Code/Reconectar não conectam se já estiver `open` e esperam até 6 s a volta automática; janela do QR renova o código e fecha ao conectar. Correção de um registro anterior: a Evolution não abre segunda conexão se estiver `open` ou `connecting`; o risco é só em `close`, enquanto ela mesma tenta voltar.
- **Atendimento:** cursor no campo e última mensagem ao abrir; responder foto, áudio, vídeo, documento, figurinha e localização, também com arquivo ou áudio.
- **Menu:** reduzido por padrão, abre ao usar, fixa pelo alfinete/botão do topo/Ctrl+B.
- **Testado:** 141 testes, tipos, build; tela com servidor falso (desktop e menu no celular); citação montada com o Baileys da Evolution de produção, sem enviar; consulta de ordem dos avisos no banco real (só leitura, 0,13 s). **Não testado:** resposta a mídia num WhatsApp real, leitura de QR real, webhook novo em execução.
- **Conferido em produção às 23:48 UTC:** o usuário atualizou o status e BORA e PESSOAL estão `connected`; mensagem recebida e gravada; 2 respostas de texto a foto entregues (falta confirmar no celular do cliente como a citação aparece, e testar com áudio). Sem mudança no banco.
### 28/12/2026 — Claude (PESSOAL conectada; status errado na tela)
- Conferido às 23:21 UTC: BORA e PESSOAL estão `open` na Evolution, sem "replaced" em 24 h, recebendo; envios da PESSOAL entregues e lidos.
- **Defeito encontrado (corrigido na entrada acima):** `instances.status` está `connecting` nas duas. Às 13:05–13:08 UTC a rede/DNS oscilou (EAI_AGAIN); a Evolution reenviou avisos `CONNECTION_UPDATE` antigos ("connecting") depois do "open", e `handleConnectionUpdate` (evolution-webhook) grava o último que chega, sem olhar `date_time`. Efeito: "(offline)" no Atendimento, contagem do Dashboard errada e botão "QR Code" no lugar de "Reconectar" (clicar chama `connect` numa instância aberta: risco de "conflict replaced").
- Contorno sem deploy: botão de atualizar status em Instâncias (`refreshInstanceStatus`).
- Corrigido e publicado em 28/12 (entrada acima): ignorar aviso de conexão mais antigo que o último aplicado; `getInstanceQR` não chamar `connect` se já estiver `open`; QR que se renova e fecha ao conectar.
### 21/12/2026 — Claude (instâncias sem conectar: DNS)
- A partir de 21/12 por volta das 14:00 (Brasília), BORA e PESSOAL não conectam. Causa: o DNS do servidor (189.91.128.7, via systemd-resolved; a Evolution usa o mesmo pelo DNS do Docker) responde SERVFAIL para toda a zona whatsapp.net; 8.8.8.8 e 1.1.1.1 resolvem normal. A Evolution fica tentando a cada 5 s e cai para uma versão antiga do WhatsApp Web.
- A PESSOAL teve "conflict replaced" entre 13:59 e 14:12 e depois "device_removed" (401): vai precisar de QR novo. Provável origem: o botão "Reconectar" chama `/instance/connect` mesmo com a instância conectada, abrindo uma segunda conexão.
- 14:52 (Brasília): o usuário arrumou o DNS (agora resolve), mas as instâncias seguem sem conectar: a rede 189.91.128.0/24 (servidor .237 e o PC do usuário .126) não alcança a maior parte da Meta (TCP 443 falha para 57.144.x, 157.240.x, 31.13.x; só 57.145.31.x responde). Não era queda geral da Meta. É rota/link do provedor até a Meta (AS32934); a falha do DNS era sintoma disso. Nada a fazer no Zapin até a rota voltar.
- 17:59 (Brasília): rota até a Meta corrigida pela equipe do usuário (antes havia laço entre 172.25.25.162 e 172.25.24.109). Por alguns minutos o 189.91.128.7 deu SERVFAIL para todo .br (inclusive zapin.superitelecom.com.br, e os webhooks da Evolution deram timeout); voltou sozinho às 18:01. BORA reconectou sozinha às 18:00:46 e voltou a receber. PESSOAL aguarda QR novo.
- **Decisão do usuário:** ele mesmo arruma o DNS 189.91.128.7. Nada foi alterado no servidor. Alternativa oferecida e não usada: `dns: [8.8.8.8, 1.1.1.1]` só no serviço da Evolution em `/opt/evolution/docker-compose.yml`.
- Conferir depois: `dig @189.91.128.7 g.whatsapp.net` deve responder NOERROR; `curl -H "apikey: …" http://127.0.0.1:8080/instance/connectionState/<instância>` deve dar `open` (a chave fica no ambiente do contêiner `zapin-evolution`).
- Corrigido e publicado em 28/12: a janela do QR mostra imagem fixa (vence em ~40 s), não se atualiza nem fecha ao conectar; "Reconectar" não deve chamar `connect` numa instância conectada.
### 21/12/2026 — Claude (busca dentro da conversa)
- **Publicado** em 21/12/2026 às 11:21 UTC (commit `d9dfcd7`), com backup antes. Site 200, serviço sem reinícios nem erros; depois da troca entraram e saíram mensagens, e as chamadas da tela responderam 200 (270 na hora).
- `feat/busca-na-conversa`. Pedido do usuário: buscar dentro da conversa do contato.
  - Lupa no cabeçalho (no celular, item no menu "...") ou Ctrl+F abre uma barra: digita o termo (a partir de 2 letras), mostra "1 de N", setas e Enter/Shift+Enter navegam, Esc fecha. Trocar de conversa fecha a busca.
  - Reaproveita `searchMessageHistory` (já existente, com RLS) filtrando pela conversa; nada mudou no servidor nem no banco. A navegação usa o mesmo mecanismo do link direto da etapa 3: carrega páginas anteriores até achar a mensagem.
  - Termo marcado nas mensagens (`lib/highlight.ts`, com testes); mensagem atual com contorno âmbar.
  - Limite: a busca não diferencia maiúsculas, mas diferencia acentos ("boleto" não acha "bolêto"), como a busca de conversas.
  - Testes: 129 automáticos, tipos e build OK. Na tela, com servidor falso (conversa de 130 mensagens, termo em 3): 1 de 3 → 2 de 3 → 3 de 3 carregando as antigas, volta ao 1, Shift+Enter, setas, "Nada encontrado", Esc, Ctrl+F, troca de conversa e celular (390 px) conferidos.
### 20/12/2026 — Claude (abrir conversa rápido)
- **Publicado** em 20/12/2026 às 15:42 UTC (commit `c5d9e85`), com backup antes. Site 200, serviço sem reinícios nem erros. Ninguém usou a tela nem chegou mensagem nos minutos seguintes (domingo): falta ver com os atendentes.
- Etapa 3 de velocidade:
  - `getMessages` agora pagina: sem filtro traz as últimas 50; `before` (hora + id) traz a página anterior; `since` relê da mais antiga na tela até agora (teto 1000), para a releitura não apagar as antigas já carregadas. Ordem por hora e id, para empates de horário não repetirem nem sumirem. Ajudantes em `lib/message-history.ts`, com testes.
  - Na tela: carrega anteriores ao chegar perto do topo (ou pelo botão), sem a tela pular; conversa visitada guardada 30 min; pré-carga ao passar o mouse na lista (150 ms); cabeçalho com dados da lista enquanto carrega; "Carregando mensagens…" no lugar de "Sem mensagens ainda"; quem está lendo antigas não é puxado para baixo (desce ao abrir, ao enviar ou se já estava no fim). Link direto para mensagem antiga busca páginas até achá-la.
  - Limite: a galeria de fotos da conversa só mostra as fotos das mensagens já carregadas.
  - Testes: 126 automáticos, tipos e build OK. Paginação conferida no banco real (só leitura, chave de serviço só no servidor, script removido): 445 e 408 mensagens inteiras, na ordem, com horários repetidos. Na tela, com servidor falso lento (0,7 s): cabeçalho na hora, 50 → 100 → 130 sem repetir, sem pular, voltar à conversa em 1 ms mantendo as antigas, pré-carga ao passar o mouse, link para a 5ª mensagem achado em 3 páginas.
### 20/12/2026 — Claude (recebidas na hora)
- **Publicado** em 20/12/2026 às 15:11 UTC (commit `a826923`), com backup antes. Site 200, serviço sem reinícios nem erros. Falta ver com os atendentes.
- Etapa 2 de velocidade:
  - Mensagens novas e mudanças de status (entregue, lida, editada) entram na conversa aberta direto pelo tempo real, sem nova consulta (`lib/realtime-messages.ts`, com testes). Lista e abas são relidas uma vez por rajada (300 ms).
  - Com o tempo real conectado, a consulta periódica passa para 30 s. Sem ele, volta a 3, 5 e 10 s. Ao reconectar, relê tudo.
  - Corrigido junto: em produção, `getMessages` não traz `conversation_id`, então trocar de conversa ainda podia avisar "Nova mensagem" falso (o teste de 17/12 usou dados que traziam o campo). Agora usa a conversa aberta.
  - Tempo real conferido no servidor: um ouvinte só de leitura recebeu os eventos de `messages` 0,15 a 0,57 s depois de gravados. Na tela, com tempo real simulado: recebida em 0,1 s, "Lida" em 0,05 s; parado, 1 consulta em 20 s (eram cerca de 13). 120 testes, tipos e build OK.
### 20/12/2026 — Claude (envio na hora)
- Etapa 1 de velocidade (`perf/envio-na-hora`, publicado em 20/12/2026 às 13:43 UTC): a mensagem de texto do atendente aparece na hora, com relógio, e a caixa de texto não trava. Os envios saem numa fila, na ordem digitada. Se falhar, o balão fica "Não enviada", com "Tentar de novo" e "Descartar"; o texto não volta para a caixa. Fechar a aba com envio em andamento pede confirmação. A regra está em `lib/pending-send.ts`, com testes. Conferido no Chrome com WhatsApp simulado lento e com falha. 115 testes, tipos e build OK. Foto, áudio e arquivo continuam como antes.
### 20/12/2026 — Claude
- Levantamento de velocidade do Atendimento, só leitura: `docs/DESEMPENHO_ATENDIMENTO.md`. Banco e rede rápidos. O que pesa: envio que trava até o WhatsApp confirmar; recebidas esperando a consulta de 3 a 5 s; abrir conversa recarregando do zero; servidor sobrecarregado pela rádio. Proposta de 4 etapas aguardando escolha do usuário.
### 17/12/2026 — Claude
- Áudio e avisos (`fix/audio-unico-e-avisos-de-grupo`, publicado em 17/12/2026 às 12:24 UTC). Sem mudança no banco.
  - Um áudio ou vídeo por vez: ao iniciar um, os outros pausam (`_authenticated/route.tsx`). O botão do `AudioPlayer` acompanha o estado real.
  - "Mostrar grupos" desmarcado (o padrão) também silencia os grupos: mensagem nova, conversa nova ou fechada e contador de Notificações. Encaminhamento e transferência continuam avisando. A preferência fica em `lib/show-groups.ts`, por navegador.
  - Corrigido junto: abrir outra conversa disparava um "Nova mensagem" falso, e a mensagem da conversa aberta avisava duas vezes (`lib/inbound-alert.ts`).
  - Conferido no Chrome com dados e tempo real simulados, grupos ocultos e visíveis. 110 testes, tipos e build OK. Não testado com mensagens reais.
### 16/12/2026 — Claude
- Destaque de contato novo (`feat/destaque-contato-novo`, publicado em 16/12/2026 às 12:39 UTC): número de "Pendentes" em âmbar, etiqueta "Novo" em pendente não lida, nome em negrito nas não lidas. Só tela (`conversations.tsx`), sem mudar banco nem regras. Conferido com dados falsos de 390 a 1554 px, claro e escuro, com 0, 3 e 128 pendentes. 106 testes, tipos e build OK.
### 15/12/2026 — Claude
- Servidor: SSH só com chave, aplicado em produção (autorizado). Conferido: `root` e `emerson` entram com a chave deste PC; por senha, os dois são recusados. O `emerson` não tinha chave e recebeu a mesma do `root`. Detalhes em `docs/INSTALACAO_DEPLOY.md`.
- Login em duas etapas (publicado em 15/12/2026 às 20:34 UTC; nginx anterior em `/root/zapin-nginx-antes-2etapas.conf`): opcional, por usuário. Testado em cópia isolada do banco, já apagada. Só com a senha: 0 linhas nas 34 tabelas, não grava, não troca a senha, não desliga as duas etapas nem cadastra outro celular. Limite de tentativas conferido com o nginx do servidor. Para quem não ativou, 175 comparações com os usuários atuais, 0 diferenças. Tela conferida no Chrome, computador e celular. Não testado: Realtime e download de arquivo com as duas etapas ligadas, e um aplicativo autenticador de verdade. 106 testes, tipos e build OK.
- Atendimento (`feat/lista-estilo-whatsapp`, publicado em 15/12/2026 às 18:28 UTC): tela ocupa a altura toda, lista no estilo do WhatsApp Web. A faixa vermelha lateral de conversa atrasada saiu; o atraso continua em "há X min" em vermelho. Conferido com dados falsos em 1554x740, 1024x700 e 390x800, claro e escuro. 102 testes, tipos e build OK.
- Backup automático conferido: local 03:30 e externo 04:36 UTC, os dois sem erro.
### 14/12/2026 — Claude
- Edição, encaminhamento e foto ampliada (migration 0016), publicado em 14/12/2026 às 21:02 UTC. `MESSAGES_EDITED` incluído no webhook das duas instâncias da Evolution, e as 25 edições guardadas foram reenviadas: 24 com o texto novo, 1 ilegível. Mensagens reais entrando e saindo depois da troca, nenhuma perdida:
  - Edição: testada com os 25 avisos reais guardados, numa cópia isolada: 23 com texto trocado, 1 igual, 1 ilegível. Todos menos 1 são de grupos; edição de cliente em conversa direta só foi testada em simulação.
  - Encaminhar: o botão agora aparece em foto, vídeo, áudio e documento e envia o arquivo (antes só texto; em foto com legenda, ia só a legenda). Corrigido o envio para grupos antigos, cujo id tem hífen (`toWaNumber`). Testado na tela com WhatsApp falso, não com o real.
  - Foto: `image-viewer.tsx`, tela cheia com zoom, arrastar, setas, miniaturas, baixar e encaminhar. Conferido em computador e em tela de celular (zoom por pinça não existe; usar toque ou botões).
  - 102 testes, tipos e build OK. Cópia de teste apagada.
- Mensagem sem duplicar (migration 0015, publicada em 14/12/2026 às 19:31 UTC): testado numa cópia isolada do banco, já apagada. A mesma mensagem 8 vezes ao mesmo tempo gerava 6 cópias e 6 respostas do robô; agora gera 1 de cada. Também passaram: envio do atendente e da campanha antes ou depois do webhook, e junção de conversas. 96 testes, tipos e build OK; as telas não foram testadas no navegador. Em produção: 4 mensagens recebidas, uma com foto, e 2 enviadas por atendente logo depois; comparado com a Evolution, nenhuma se perdeu na troca.
- Deploy: chamado pelo Git Bash, o `build-local.ps1` usava o `tar` GNU, falhava ao empacotar e reenviou o pacote antigo de 12/12 (corrigido em minutos, sem perda). O script agora usa o `tar` do Windows por caminho fixo e para se empacotar ou enviar falhar. Testado só o empacotamento.
- Regras de acesso com `(select …)`: 2.703 combinações de usuário, tabela e ação com resultado igual, mas ganho pequeno. Ficou na branch `feat/regras-de-acesso-mais-rapidas`, sem publicar. Quem publicar deve renumerar a migration.
- Backup local dos arquivos reduzido de 7 para 2 cópias (autorizado), depois de ler a cópia externa inteira sem erros e confirmar que ela contém todos os arquivos das cópias apagadas. Os bancos continuam com 7.
- Backup externo: primeiro envio de 228 MB, segundo de 55 KB. Restauração testada do zero em contêiner sem rede, já apagado: arquivos, contagens, donos, permissões, cofre e sessões da Evolution iguais. O procedimento antigo de restauração (`--no-owner`) expunha chaves ao usuário logado; trocado por `restaurar-banco.sh`. O envio pelo timer ainda não rodou sozinho (o serviço foi testado à mão); conferir em 15/12/2026.
- Backup externo: `destino.sh` testado em contêiner Ubuntu 24.04 descartável, com o mesmo firewall do servidor de e-mail: só transfere arquivos, sem terminal, sem túnel e preso na pasta. O backup atual não inclui a chave do cofre do banco (`pgsodium_root.key`) nem os segredos; o externo inclui.
### 12/12/2026 — Claude
- P19: testado em banco temporário já apagado, 18 casos antes e depois da migration: as trocas indevidas são barradas e as legítimas (próprio nome, admin gerindo subordinados, super admin, servidor) continuam. Publicado em 12/12/2026 às 12:08 e conferido em produção (teste desfeito).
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
