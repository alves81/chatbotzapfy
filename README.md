# Chatbot Zapfy

Plataforma multiempresa de atendimento por WhatsApp (via Evolution API): inbox compartilhado, chatbot visual, respostas automáticas, IA, campanhas, agendamentos, contatos/CRM, funil de vendas, métricas e auditoria.

Criado no [Lovable](https://lovable.dev) (app publicado: https://chatbotzapfy.lovable.app). **Desde 04/12/2026 o desenvolvimento continua no Claude Code.** Regras de trabalho em [`CLAUDE.md`](CLAUDE.md).

> Atenção: o repositório ainda está ligado ao projeto Lovable. Um push na `main` sincroniza com o Lovable e pode publicar.

## Documentação

| Documento | Conteúdo |
|---|---|
| [docs/ARQUITETURA.md](docs/ARQUITETURA.md) | stack, estrutura, rotas, módulos, fluxos, configuração |
| [docs/BANCO_DE_DADOS.md](docs/BANCO_DE_DADOS.md) | tabelas, RLS, funções, storage, cron, migrations |
| [docs/INSTALACAO_DEPLOY.md](docs/INSTALACAO_DEPLOY.md) | rodar localmente e migrar para fora do Lovable |
| [docs/PROBLEMAS_E_PENDENCIAS.md](docs/PROBLEMAS_E_PENDENCIAS.md) | bugs conhecidos, pontos críticos, pendências |
| [AGENTS.md](AGENTS.md) | notas técnicas curtas deixadas pelo Lovable |

## Desenvolvimento

```sh
bun install        # ou npm install
bun run dev
npx vitest run     # testes unitários
```

Variáveis de servidor necessárias: veja `docs/INSTALACAO_DEPLOY.md`.
