# Se Connect

O Se Connect é uma plataforma de reuniões temporárias pelo navegador, sem contas. Na Etapa 04, a página inicial cria salas reais no LiveKit self-hosted. Convidados entram com nome e link ou código da sala. O navegador mostra a presença pelos eventos do LiveKit e recupera a mesma identidade após atualizar a página com uma sessão válida.

## Desenvolvimento

Use Node.js 24.15.0 ou superior dentro da versão 24 LTS, npm 11 e Git. Para o LiveKit, use Docker Desktop com containers Linux e Docker Compose v2. Siga a [configuração local do LiveKit](docs/LIVEKIT_SETUP.md) para gerar `.env.local`.

```powershell
npm.cmd ci
npm.cmd run infra:up
npm.cmd run dev
```

`infra:up` inicia o LiveKit em segundo plano. `dev` inicia o Next.js em [127.0.0.1:3000](http://127.0.0.1:3000). Use `Ctrl+C` no terminal do Next.js para parar a aplicação e `npm.cmd run infra:down` para parar o serviço do Compose.

Na página inicial, informe seu nome e clique em **Criar reunião**. Use **Copiar convite** e abra o link em outro perfil ou janela privada para entrar como convidado no mesmo computador. **Sair** encerra a conexão individual. O criador pode usar **Encerrar reunião** e confirmar a exclusão da sala para todos. Áudio, webcam, compartilhamento de tela e envio de mensagens ficam para etapas futuras. Consulte o [ciclo de vida das reuniões](docs/ROOM_LIFECYCLE.md) para conhecer os prazos de expiração e o efeito das reinicializações.

As prévias [de pré-entrada](http://127.0.0.1:3000/preview/pre-entry) e [de reunião](http://127.0.0.1:3000/preview/meeting) mostram a interface aprovada. A lista de exemplo na segunda prévia contém dados fictícios. A [prova de conceito](http://127.0.0.1:3000/preview/livekit) requer uma sessão de teste assinada, provisionada pela suíte de integração. As rotas de prévia são excluídas do build de produção.

## Validação

| Comando | Verificação |
| --- | --- |
| `npm.cmd run lint` / `npm.cmd run typecheck` | ESLint, tipos de rotas e TypeScript estrito. |
| `npm.cmd test` / `npm.cmd run test:coverage` | Testes unitários e cobertura em `coverage/index.html`. As chamadas administrativas dos unitários usam respostas HTTP simuladas. |
| `npm.cmd run build` | Build de produção. |
| `npx.cmd playwright install chromium` | Chromium para os testes de navegador. |
| `npm.cmd run test:e2e` | Página inicial, validações públicas, comunicação indisponível e exclusão de prévias, com o build na porta 3100. |
| `npm.cmd run test:visual` | Layouts em seis larguras e capturas em `artifacts/visual/`, com Next.js na porta 3101. |
| `npm.cmd run test:integration` | Criação, convites, presença, isolamento, atualização, saída e encerramento em Chromium, além da prova de conceito WebRTC. Usa LiveKit real em 7880 e Next.js em 3102. |
| `npm.cmd audit` | Auditoria das dependências npm. |

Execute as suítes de navegador sequencialmente. Rode o build antes de `test:e2e`. No Linux, instale Chromium com `npx playwright install --with-deps chromium` se forem necessárias bibliotecas do sistema. O GitHub Actions executa a validação padrão e um job independente para a integração com LiveKit local ao runner.

## Projeto

- [Requisitos do MVP](docs/REQUIREMENTS.md) e [roteiro](docs/ROADMAP.md).
- [Arquitetura](docs/ARCHITECTURE.md), [ADR 0001](docs/adr/0001-livekit-self-hosted-with-ephemeral-state.md) e [ciclo de vida](docs/ROOM_LIFECYCLE.md).
- [API](docs/API.md), [sistema de design](docs/DESIGN_SYSTEM.md) e [estratégia futura de hospedagem](docs/DEPLOYMENT.md).
- [Instruções do repositório](AGENTS.md) e [histórico de mudanças](CHANGELOG.md).

O Se Connect é um projeto proprietário de tiagocarvalho, com todos os direitos reservados. Consulte a [licença](LICENSE).
