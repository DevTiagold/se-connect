# Se Connect

O Se Connect é uma plataforma de reuniões temporárias pelo navegador, sem contas. A Etapa 03.1 substitui a infraestrutura Upstash da Etapa 03 por uma base LiveKit self-hosted. A página inicial e as prévias continuam disponíveis. Os fluxos públicos de criação e entrada exibem um aviso de indisponibilidade durante a migração. A prova de conceito usa salas e conexões reais com dados de teste.

## Desenvolvimento

Use Node.js 24.15.0 ou superior dentro da versão 24 LTS, npm 11 e Git. Para o LiveKit, use Docker Desktop com containers Linux e Docker Compose v2. Siga a [configuração local do LiveKit](docs/LIVEKIT_SETUP.md) para gerar `.env.local`.

```powershell
npm.cmd ci
npm.cmd run infra:up
npm.cmd run dev
```

`infra:up` inicia o LiveKit em segundo plano. `dev` inicia o Next.js em [127.0.0.1:3000](http://127.0.0.1:3000). Use `Ctrl+C` no terminal do Next.js para parar a aplicação e `npm.cmd run infra:down` para parar o serviço do Compose.

As prévias [de pré-entrada](http://127.0.0.1:3000/preview/pre-entry) e [de reunião](http://127.0.0.1:3000/preview/meeting) mostram a interface aprovada. A lista de exemplo na segunda prévia contém dados fictícios. A [prova de conceito](http://127.0.0.1:3000/preview/livekit) requer uma sessão de teste assinada, provisionada pela suíte de integração. As rotas de prévia são excluídas do build de produção.

## Validação

| Comando | Verificação |
| --- | --- |
| `npm.cmd run lint` / `npm.cmd run typecheck` | ESLint, tipos de rotas e TypeScript estrito. |
| `npm.cmd test` / `npm.cmd run test:coverage` | Testes unitários e cobertura em `coverage/index.html`. As chamadas administrativas dos unitários usam respostas HTTP simuladas. |
| `npm.cmd run build` | Build de produção. |
| `npx.cmd playwright install chromium` | Chromium para os testes de navegador. |
| `npm.cmd run test:e2e` | Página inicial, validações públicas, transição e exclusão de prévias, com o build na porta 3100. |
| `npm.cmd run test:visual` | Layouts em seis larguras e capturas em `artifacts/visual/`, com Next.js na porta 3101. |
| `npm.cmd run test:integration` | Prova de conceito com LiveKit real em 7880 e Next.js em 3102. Requer configuração e serviço ativos. |
| `npm.cmd audit` | Auditoria das dependências npm. |

Execute as suítes de navegador sequencialmente. Rode o build antes de `test:e2e`. No Linux, instale Chromium com `npx playwright install --with-deps chromium` se forem necessárias bibliotecas do sistema. O GitHub Actions executa a validação padrão e um job independente para a integração com LiveKit local ao runner.

## Projeto

- [Requisitos do MVP](docs/REQUIREMENTS.md) e [roteiro](docs/ROADMAP.md).
- [Arquitetura](docs/ARCHITECTURE.md), [ADR 0001](docs/adr/0001-livekit-self-hosted-with-ephemeral-state.md) e [ciclo de vida](docs/ROOM_LIFECYCLE.md).
- [API](docs/API.md), [sistema de design](docs/DESIGN_SYSTEM.md) e [estratégia futura de hospedagem](docs/DEPLOYMENT.md).
- [Instruções do repositório](AGENTS.md) e [histórico de mudanças](CHANGELOG.md).

O Se Connect é um projeto proprietário de tiagocarvalho, com todos os direitos reservados. Consulte a [licença](LICENSE).
