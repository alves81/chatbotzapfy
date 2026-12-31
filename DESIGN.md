# DESIGN.md — Zapin

Sistema visual do Zapin, atendimento por WhatsApp para provedores de internet. Modo **Operate**: o atendente usa a tela o dia todo no desktop, então clareza, densidade e consistência vêm antes de expressão. A marca aparece em detalhes precisos.

## Tese
"Padrão da categoria": o helpdesk SaaS limpo que o mercado espera, feito com capricho. Familiar para quem já usou outras ferramentas de atendimento, sem ruído. (Substituiu em 11/12/2026 a direção "cores da fibra óptica".)

## Colors — cores (tokens em `src/styles.css`)
| Papel | Claro | Escuro | Uso |
|---|---|---|---|
| `background` | #FFFFFF | #0B0F14 | fundo das telas |
| `foreground` | #111827 | #F3F4F6 | texto |
| `muted` / `muted-foreground` | #F3F4F6 / #6B7280 | #1F2937 / #9CA3AF | áreas secundárias, texto de apoio |
| `primary` | #15803D (verde; o logo segue #16A34A) | #22C55E | ação principal, foco, "online" |
| `accent` | #F0FDF4 / #166534 | #14281C | item selecionado |
| `success` | #15803D | — | conectado, aprovado |
| `warning` | #D97706 (texto: #B45309) | — | atenção |
| `destructive` | #DC2626 | — | erro, atraso, exclusão |
| `border` / `input` | #E5E7EB / #D1D5DB | — | fios e campos |
| `sidebar` | #F3F4F6, texto #374151, ativo branco | #0F141B | menu lateral |

Regras:
- Verde é a cor de ação e de "online". Na conversa, só Enviar e Pegar atendimento são verdes; Fechar, Reabrir e Transferir têm contorno. Status em selos tingidos em pílula, nunca em cor sólida.
- Vermelho e âmbar são urgência operacional (cliente esperando, erro).
- Cor semântica só quando o valor pede ação: "0 erros" fica neutro.
- Bolha enviada verde-clara (#DCFCE7, borda #BBF7D0); recebida branca com borda; fundo do chat neutro.
- Conversa selecionada: fundo `accent` com barra verde de 3px à esquerda.

## Filas
Cada fila tem uma cor escolhida pelo gestor (12 sugestões em `src/lib/fibers.ts`), mostrada como ponto colorido **sempre com o nome** (`QueueChip`). `readableOn(hex)` escolhe texto escuro ou branco quando a cor vira fundo.

## Typography — tipografia
- **Inter** 400/500/600/700 em toda a interface.
- Piso de **12px** (`text-xs`); nada de 9–11px.
- Números em tabelas, horários e contadores com `tabular-nums`.

## Forma
- Cantos 8px (`--radius: 0.5rem`), fios de 1px cinza-claro, sombra só em menus, diálogos e no botão flutuante.
- Densidade: linhas da lista com ~52px (~74px quando há fila); cabeçalho do chat em uma linha.
- Lista de conversas no estilo do WhatsApp Web: sem fios entre contatos; o realce é um bloco de cantos 8px (aberta: `primary` a 10–15%; mouse: `muted`). Não lida: contador em verde e nome em negrito. Cliente sem resposta, lida ou não: tempo de espera no lugar do horário. A situação só aparece na linha quando a aba não a diz. Mídia sem legenda: ícone + nome (`LastMessage`), nunca "[audio]".
- Mensagem enviada aguardando o WhatsApp: balão normal com ícone de relógio no lugar do status. Se falhar: "Não enviada" em vermelho, com "Descartar" e "Tentar de novo".
- Contato esperando atendimento: âmbar `#F59E0B` com texto `#111827` nos dois temas, em todas as telas (`PENDING_COLOR` em `src/lib/labels.ts`). Vale para o número da aba Pendentes (some quando é zero) e para a etiqueta "Novo" (pendente e não lida). Não lida: nome em negrito e prévia na cor do texto; lida: peso normal.
- Atendimento ocupa a altura toda, com 12px de margem (`AppShell compact`).

## Components — componentes próprios
- `ZapinMark`: balão de conversa branco em quadrado verde de cantos suaves (menu e login).
- `QueueChip`: ponto colorido + nome da fila. Usado na lista, no seletor de fila e na tela de Filas.
- `QueueFiberBar`: faixa segmentada com a proporção de conversas por fila (aparece com 2+ filas).
- `PageHeader`: título, descrição e ações à direita, em toda tela (`app-shell.tsx`).
- `ConfirmAction`: confirmação com nome do item e impacto antes de excluir/desconectar/cancelar.
- `ErrorState`: falha ao carregar com mensagem em português e "Tentar de novo".
- `friendlyError()`: traduz erros técnicos para pt-BR com o que fazer.
- Rótulos de status em `src/lib/labels.ts`.

## Padrões de interação
- Ações reversíveis da conversa (responsável, fila, status) mostram aviso com **Desfazer**.
- Avisos (`sonner`) seguem o tema do Zapin: verde e vermelho nas versões clara e escura do próprio componente; os neutros usam `popover` e `border`.
- Som e aviso de mensagem nova só para o que pede ação da pessoa: as conversas dela e as sem responsável. O som tem botão de silenciar.
- Ações destrutivas pedem confirmação; o que é leve usa Desfazer.
- Botões só com ícone sempre têm `aria-label` com o item ("Excluir Paula Rodrigues").
- Atendimento: Ctrl+K busca, Alt+↓/↑ troca, Alt+P pega, Alt+C fecha, Alt+T transfere, Alt+N avisos, "?" legenda, "/" respostas rápidas.
- Tempo de espera: até 5 min neutro, até 1 h laranja, depois selo vermelho tingido. O vermelho é só do pior nível.

## Tema escuro
Disponível pelo botão do topo; padrão é o claro. Editor de chatbot (React Flow) segue o tema via `colorMode`.

## Celular
Uso atual é desktop. Já previsto: lista em largura total e botão flutuante "Nova conversa". Barra inferior de navegação fica para quando o celular entrar em uso.
