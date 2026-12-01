# Se Connect

O Se Connect é um projeto independente para realizar reuniões em tempo real pelo navegador, sem exigir instalação de aplicativos ou criação de contas. O produto prevê convites por link, áudio, compartilhamento de tela e chat, com isolamento por sala.

A Etapa 01 entrega uma página inicial temporária em português brasileiro e a infraestrutura de desenvolvimento e validação. As funcionalidades de reunião estão previstas no [roteiro](docs/ROADMAP.md).

## Stack

- Next.js com App Router, React, TypeScript em modo estrito e Tailwind CSS.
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
| `npm audit` | Consulta a auditoria de dependências do npm. |

Rode `npm run build` e instale o Chromium antes da primeira execução dos testes de navegador. Em Linux, use `npx playwright install --with-deps chromium` quando for necessário instalar as bibliotecas do sistema. Se o PowerShell bloquear o script `npm.ps1`, use `npm.cmd` e `npx.cmd` nos comandos correspondentes.

## Estrutura

```text
.github/workflows/  Integração contínua
docs/               Requisitos, arquitetura e roteiro
src/app/            Layout, estilos globais e página inicial
tests/unit/         Testes de componentes e configuração da React Testing Library
tests/e2e/          Testes de navegador sobre o build de produção
```

Componentes compartilhados, bibliotecas internas e arquivos públicos terão diretórios próprios quando surgirem os primeiros usos. Consulte as [instruções do repositório](AGENTS.md), os [requisitos](docs/REQUIREMENTS.md), a [arquitetura](docs/ARCHITECTURE.md) e o [histórico de mudanças](CHANGELOG.md).

## Direitos autorais

O Se Connect é um projeto proprietário de tiagocarvalho, com todos os direitos reservados. Consulte o [aviso de direitos autorais](LICENSE).
