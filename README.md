# Se Connect

O Se Connect é um projeto independente para realizar reuniões em tempo real pelo navegador, sem exigir instalação de aplicativos ou criação de contas. O produto prevê convites por link, áudio, compartilhamento de tela e chat, com isolamento por sala.

A Etapa 02 entrega a identidade visual, uma página inicial com validação local em português brasileiro e prévias de pré-entrada e sala. A criação de salas, a entrada em reuniões e a comunicação em tempo real estão previstas no [roteiro](docs/ROADMAP.md).

## Stack

- Next.js com App Router, React, TypeScript em modo estrito e Tailwind CSS.
- Geist para tipografia local e Lucide React para ícones. Consulte o [sistema de design](docs/DESIGN_SYSTEM.md).
- npm para gerenciar dependências e ESLint para verificar o código.
- Vitest e React Testing Library para testes unitários e Playwright com Chromium para testes de navegador.
- GitHub Actions para a integração contínua.

## Pré-requisitos e execução local

Use Git, Node.js 24 LTS a partir da versão 24.15.0 e npm 11. O CI lê o intervalo de versões do Node.js em `engines.node` no `package.json`. O campo `packageManager` registra a versão do npm usada na fundação.

```sh
npm ci
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000). Para executar em modo de produção, rode `npm run build` seguido de `npm run start`.

### Prévias de desenvolvimento

Com `npm run dev`, acesse [/preview/pre-entry](http://localhost:3000/preview/pre-entry) para ver a pré-entrada e [/preview/meeting](http://localhost:3000/preview/meeting) para ver a sala. Os controles futuros aparecem desabilitados e a sala identifica os participantes fictícios. O painel de chat abre e fecha localmente. As duas rotas são excluídas do build de produção.

## Validação

| Comando | Verificação |
| --- | --- |
| `npm run lint` | Executa o ESLint. |
| `npm run typecheck` | Gera os tipos de rotas e executa o TypeScript em modo estrito. |
| `npm run test` | Executa os testes unitários uma vez. |
| `npm run test:coverage` | Executa os testes unitários e gera cobertura no terminal e em `coverage/index.html`. |
| `npm run build` | Gera o build de produção. |
| `npx playwright install chromium` | Instala o Chromium necessário aos testes de navegador. |
| `npm run test:e2e` | Testa o build de produção com um servidor próprio na porta 3100. |
| `npm run test:visual` | Verifica os layouts em seis larguras e salva capturas locais em `artifacts/visual/`, usando um servidor de desenvolvimento na porta 3101. |
| `npm audit` | Consulta a auditoria de dependências do npm. |

Instale o Chromium antes de executar os testes de navegador. Rode `npm run build` antes de `npm run test:e2e`. Em Linux, use `npx playwright install --with-deps chromium` quando for necessário instalar as bibliotecas do sistema. Se o PowerShell bloquear o script `npm.ps1`, use `npm.cmd` e `npx.cmd` nos comandos correspondentes.

## Estrutura

```text
.github/workflows/  Integração contínua
docs/               Requisitos, arquitetura, roteiro e sistema de design
src/app/            Layout, tokens, favicon, página inicial e rotas de prévia
src/components/     Marca, controles de interface, formulário e telas de reunião
src/lib/            Validação local de nomes e convites
tests/unit/         Testes de componentes com React Testing Library
tests/e2e/          Testes de navegador sobre o build de produção
tests/visual/       Testes responsivos e capturas em desenvolvimento
```

Consulte as [instruções do repositório](AGENTS.md), os [requisitos](docs/REQUIREMENTS.md), a [arquitetura](docs/ARCHITECTURE.md) e o [histórico de mudanças](CHANGELOG.md).

## Direitos autorais

O Se Connect é um projeto proprietário de tiagocarvalho, com todos os direitos reservados. Consulte o [aviso de direitos autorais](LICENSE).
