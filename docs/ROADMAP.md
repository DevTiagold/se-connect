# Roteiro do Se Connect

| Etapa | Escopo | Estado |
| --- | --- | --- |
| 01 | Fundação do projeto | Integrada à main |
| 02 | Identidade visual e interface inicial | Integrada à main |
| 03 | Gerenciamento de salas com Upstash | Integrada no histórico do PR #3 e substituída pela migração para LiveKit |
| 03.1 | LiveKit self-hosted, infraestrutura local e prova de conceito | Integrada à main pelo PR #3 em `d8fdcf6` |
| 04 | Integração pública de salas, convites, sessões, presença e encerramento autorizado | Integrada à main em `d8fdcf6` |
| 05 | Áudio, microfone, seleção de dispositivos e identificação de quem está falando | Integrada à main em `a4ff866`. Homologação auditiva e dispositivos físicos pendentes. |
| 06 | Compartilhamento de tela em alta resolução e tela cheia | Integrada à main pelo PR #5 em `dab7729`. Experimental local. Homologação visual pendente. |
| 07 | Controle exclusivo de compartilhamento aplicado no servidor | Integrada à main pelo PR #6 em `454f5bb`. Reserva e autorização na conexão corrente. Garantia com JWT renovado self-hosted pendente. |
| 07.1 | Resolução e fluidez da transmissão | Integrada à main pelo PR #7 em `5e26a92` e homologada manualmente. A adaptação sob congestionamento severo segue em investigação. [Desempenho e homologação](STREAMING_PERFORMANCE.md). |
| 08 | Chat temporário em tempo real | Integrada à main pelo PR #9 em `202f5e0`. O PR #8 foi encerrado sem merge. [Chat da reunião](CHAT.md). |
| 09 | Experiência do usuário e reconexão | Integrada à main pelo PR #10 em `1420df5`. Homologação em dispositivos e redes físicas pendente. [Reconexão](RECONNECTION.md). |
| 10 | Estabilidade e desempenho | Integrada à main pelo PR #11 em `9bde096`. [Medições e capacidade observada](PERFORMANCE_AND_STABILITY.md). |
| 10.1 | Barra fixa de controles, responsividade e tela cheia | Integrada à main pelo PR #11 em `9bde096`. |
| 11.1 | Preparação para produção | Pilha Docker e roteiro de homologação local em `feat/production-readiness`. [Configuração](PRODUCTION_SETUP.md). |
| 11.1.1 | Homologação em navegador convencional e tela experimental no build de produção | Procedimento TLS e opção de apresentação restrita a loopback em `feat/production-readiness`. Exclusividade integral e habilitação pública pendentes. |
| 11.2 | Publicação em VPS própria | Pendente |
| 12 | Homologação em ambiente real | Pendente |

Cada etapa passa por revisão humana antes do início da seguinte.
