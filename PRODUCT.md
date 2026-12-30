# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- **Atendente de provedor de internet (ISP):** passa o dia no desktop, no escritório, atendendo várias conversas de WhatsApp ao mesmo tempo. Picos acontecem em quedas de rede, quando dezenas de clientes perguntam a mesma coisa. O trabalho é triar, responder rápido e encaminhar para a fila certa (Suporte, Financeiro, Comercial).
- **Supervisor/admin do provedor:** configura filas, chatbots, respostas automáticas, campanhas e modelos; acompanha métricas e a carga de cada atendente.
- **Super admin da plataforma:** opera o sistema para várias empresas (multiempresa).

## Product Purpose
Central de atendimento por WhatsApp para provedores: um número compartilhado pela equipe, com filas, chatbot de triagem 24h, respostas automáticas, campanhas em massa, funil de vendas e métricas. Sucesso é o cliente do provedor ser atendido rápido e pela pessoa certa, sem a equipe se perder no volume.

## Positioning
Feito primeiro para provedor de internet (vocabulário e fluxos de ISP: 2ª via, queda/LOS, viabilidade, instalação, planos), com conexão por QR Code (Evolution) ou pela API oficial da Meta na mesma instalação. Outros segmentos podem vir depois; onde não custar clareza, os termos ficam neutros.

## Operating Context
- Uso atual: somente desktop, em escritório, sessões longas. Celular está planejado para o futuro (não é prioridade agora, mas o layout não deve impedir).
- Instalação própria em zapin.superitelecom.com.br (Supabase próprio, Evolution API interna). Multiempresa com RLS por empresa.
- Idioma: português do Brasil.

## Capabilities and Constraints
- Telas: Dashboard, Atendimento (inbox em 3 colunas), Contatos, Funil, Agendamentos, Mensagens, Notificações, Campanhas, Modelos, Chatbots (editor visual), Automações (palavra-chave), IA, Métricas, Relatórios, Responsáveis, Atendentes, Visão por empresa, Instâncias, Filas, Usuários, Auditoria, Configurações.
- Papéis: super_admin, admin, supervisor, atendente (`operator` no banco); o menu esconde itens por papel, e o servidor também confere.
- Stack fixa: TanStack Start + React 19 + Tailwind + shadcn/ui. Regras do repositório em CLAUDE.md (sem mudar banco, regras de negócio ou dependências sem autorização).
- Em aberto: dados de provedor no painel do cliente (plano, situação financeira, endereço, OS) exigem colunas novas ou integração com ERP — depende de autorização.

## Brand Commitments
- Nome do produto: **Zapin** (decidido em 08/12/2026; substitui "Zapfy" nas telas).
- Público-alvo comercial: provedores de internet.

## Evidence on Hand
- Capturas reais com empresa demo "Conecta Fibra (Demo)" e vídeo de divulgação em E:\dev\zapin-video (feito com a marca antiga "Zapfy").
- Não há depoimentos, clientes citáveis, números de resultado nem preços confirmados: não inventar.

## Product Principles
1. Quem está esperando vem primeiro: o sistema deve deixar óbvio qual cliente precisa de resposta agora.
2. Falar a língua do provedor e do atendente, em português, sem jargão técnico de integração.
3. Errar é barato: ações destrutivas pedem confirmação ou permitem desfazer.
4. Densidade com clareza: muita informação para quem atende o dia todo, organizada para escanear rápido.
