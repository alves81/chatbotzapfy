# Velocidade do Atendimento — levantamento de 20/12/2026

Medido em produção, só com leitura: nada foi alterado. As consultas do banco foram repetidas com a permissão de um atendente, dentro de uma transação desfeita.

## O que está rápido
| Item | Medição |
|---|---|
| Rede do PC do usuário até o servidor | ping de 1 ms; página de login em 40–50 ms |
| Banco: lista de conversas (86 conversas) | 23–31 ms |
| Banco: conversa mais longa (445 mensagens) | cerca de 30 ms |
| Caminho do app até o banco | 12–25 ms |
| Arquivos da tela | guardados no navegador por 1 ano; tela de Atendimento com 27 kB compactada |

O banco é pequeno (5.881 mensagens, 142 conversas) e não é o gargalo.

## O que deixa lento
1. **Envio trava a tela.** Ao enviar, o botão fica desligado e a mensagem só aparece depois que o WhatsApp confirma e a conversa é relida. Não há a mensagem "com relógio" na hora, como no WhatsApp. O tempo da Evolution não foi medido.
2. **Mensagem recebida espera a próxima consulta.** (Correção de 20/12: a tela já relia a conversa ao receber o aviso do tempo real; o que esperava a consulta eram os status entregue e lida e as abas.) Do WhatsApp ao banco: mediana de 1,4 s, e 90% em até 2,4 s (texto; vídeo, 4,6 s). O aviso chega na hora pelo tempo real, que funciona em produção. Mas a conversa aberta só é relida a cada 3 s, a lista a cada 5 s e as abas a cada 10 s. Somando, até cerca de 7 s.
3. **Abrir conversa recomeça do zero.** São 3 consultas (conversa, até 500 mensagens e marcar como lida), e a tela fica vazia até chegarem. Ao voltar a uma conversa, ela é recarregada. A conversa típica tem 8 mensagens; a maior tem 445 (159 kB).
4. **Consultas repetidas.** Em 19/12, com 2 atendentes, foram 3.194 chamadas ao app, quase todas de consultas periódicas.
5. **Servidor sobrecarregado.** Fila média de 12 processos para 8 núcleos (20/12, 13:28 UTC). Os 4 ffmpeg da Rádio Multicanal somam 2 a 3 núcleos, e 17% da CPU fica com o provedor da VPS ("steal"). Swap em uso: 1,2 GB. O contêiner `zapin-functions` usa 408 de 512 MB. Isso afeta todos os sistemas do servidor (Zapin, NEXOP, OLT Manager, rádio).

Também visto: a instância BORA entrou em reconexão 497 vezes em 14/12. Depois disso, 2 a 37 reconexões por dia nas duas instâncias. Vale acompanhar.

## Proposta, em ordem (cada uma publicada separadamente)
1. **Envio na hora** (publicado em 20/12/2026, só texto): a mensagem aparece com relógio assim que você envia, e o botão não trava. Se falhar, ela fica marcada com "tentar de novo".
2. **Recebidas na hora** (publicado em 20/12/2026): a conversa e a lista passam a ser atualizadas pelo tempo real, que já funciona. A consulta periódica continua, mais espaçada, como reserva.
3. **Abrir conversa rápido** (feito em `perf/abrir-conversa-rapido`): abre com as últimas 50 mensagens e busca as anteriores, 50 por vez, ao rolar para cima. A conversa já visitada fica guardada por 30 min e reabre na hora. Passar o mouse numa conversa da lista já busca as mensagens. O cabeçalho usa os dados da lista enquanto carrega. Quem está lendo mensagens antigas não é puxado para baixo quando chega mensagem nova. Paginação conferida no banco real (só leitura): a maior conversa, com 445 mensagens, veio inteira em 9 páginas, na ordem certa, inclusive com horários repetidos.
4. **Servidor (decisão do usuário, envolve outro projeto):** limitar a CPU da rádio, mudá-la de servidor ou aumentar a VPS.

Nenhuma delas muda banco ou regra de atendimento.
