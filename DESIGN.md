# DESIGN.md — Zapin

Sistema visual do Zapin, atendimento por WhatsApp para provedores de internet. Modo **Operate**: o atendente usa a tela o dia todo no desktop, então clareza, densidade e consistência vêm antes de expressão. A marca aparece em detalhes precisos.

## Tese
"Cores da fibra óptica". As filas usam o código de 12 cores de fibras/tubos que o técnico de provedor já conhece, **sempre com o nome escrito** (cor nunca é a única informação). Recusa o helpdesk verde-WhatsApp onde tudo é verde.

## Cores (tokens em `src/styles.css`)
| Papel | Claro | Escuro | Uso |
|---|---|---|---|
| `background` | #F5F6F4 | #15181A | fundo das telas e do chat |
| `foreground` | #1C1F22 | — | texto |
| `card` | #FFFFFF | #1C2023 | painéis, bolhas recebidas |
| `primary` | #1E5BB8 (azul fibra) | #4A8BE8 | ação principal, foco, links |
| `accent` | #E6EDF8 / #163F80 | — | item selecionado, bolha enviada |
| `success` | #24803F | — | online, conectado, aprovado |
| `warning` | #F07D1A | — | atenção (texto: #A14E0A no claro) |
| `destructive` | #C8282E | — | erro, atraso, exclusão |
| `sidebar` | #1C1F22 (capa do cabo) | — | menu lateral, texto #C9CED1 |

Regras:
- Verde só para "online/sucesso". Ação é azul.
- Vermelho e laranja são urgência operacional (cliente esperando, erro), não decoração.
- Status em selos tingidos discretos (`bg-x/15`), não em cor sólida.
- Cor semântica só quando o valor pede ação: "0 erros" fica neutro.

## Código de fibras (`src/lib/fibers.ts`)
Azul #1E5BB8 · Laranja #F07D1A · Verde #2E9E4F · Marrom #7A4B2A · Cinza #8A9399 · Branco #E8EAE6 · Vermelho #D7262F · Preto #2B2F33 · Amarelo #E9C21B · Violeta #7B4FB0 · Rosa #E07AA0 · Água #2BB3C0.
`readableOn(hex)` escolhe texto escuro ou branco pela luminância quando a cor vira fundo.

## Tipografia
- Corpo: **Barlow** 400/500/600/700. Marca e números grandes: **Barlow Condensed** 600/700 (`font-display`).
- Piso de **12px** (`text-xs`) em toda a interface; nada de 9–11px.
- Números em tabelas, horários e contadores com `tabular-nums`.

## Forma
- Cantos 6px (`--radius: 0.375rem`), fios de 1px, cores chapadas, sombra só em menus e no botão flutuante.
- Densidade: linhas da lista com ~64px; cabeçalho do chat em uma linha.

## Componentes próprios
- `ZapinMark`: corte do cabo com tubos azul, laranja e verde (menu e login).
- `QueueChip`: tubo colorido + nome da fila. Usado na lista, no seletor de fila e na tela de Filas.
- `QueueFiberBar`: faixa segmentada com a proporção de conversas por fila (aparece com 2+ filas).
- `PageHeader`: título, descrição e ações à direita, em toda tela (`app-shell.tsx`).
- `ConfirmAction`: confirmação com nome do item e impacto antes de excluir/desconectar/cancelar.
- `ErrorState`: falha ao carregar com mensagem em português e "Tentar de novo".
- `friendlyError()`: traduz erros técnicos para pt-BR com o que fazer.
- Rótulos de status em `src/lib/labels.ts`.

## Padrões de interação
- Ações reversíveis da conversa (responsável, fila, status) mostram aviso com **Desfazer**.
- Ações destrutivas pedem confirmação; o que é leve usa Desfazer.
- Botões só com ícone sempre têm `aria-label` com o item ("Excluir Paula Rodrigues").
- Atendimento: Ctrl+K busca, Alt+↓/↑ troca, Alt+P pega, Alt+C fecha, Alt+T transfere, "?" legenda, "/" respostas rápidas.
- Tempo de espera: até 5 min neutro, até 15 min laranja, depois vermelho.

## Tema escuro
Disponível pelo botão do topo; padrão é o claro. Editor de chatbot (React Flow) segue o tema via `colorMode`.

## Celular
Uso atual é desktop. Já previsto: lista em largura total e botão flutuante "Nova conversa". Barra inferior de navegação fica para quando o celular entrar em uso.
