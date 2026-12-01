# Se Connect

O Se Connect é um projeto independente para realizar reuniões em tempo real pelo navegador, sem exigir instalação de aplicativos ou criação de contas. O produto prevê convites por link, áudio, compartilhamento de tela e chat, com isolamento por sala.

A Etapa 03 conecta a interface à criação de salas, aos convites e à presença de participantes. Áudio, compartilhamento de tela e envio de mensagens seguem no [roteiro](docs/ROADMAP.md).

## Stack

- Next.js com App Router, React, TypeScript em modo estrito e Tailwind CSS.
- Geist para tipografia local e Lucide React para ícones. Consulte o [sistema de design](docs/DESIGN_SYSTEM.md).
- npm para gerenciar dependências e ESLint para verificar o código.
- Vitest e React Testing Library para testes unitários e Playwright com Chromium para testes de navegador.
- GitHub Actions para a integração contínua.
- Upstash Redis para o estado compartilhado das salas e Zod para validar as requisições no servidor.

## Pré-requisitos e execução local

Use Git, Node.js 24 LTS a partir da versão 24.15.0 e npm 11. O CI lê o intervalo de versões do Node.js em `engines.node` no `package.json`. O campo `packageManager` registra a versão do npm usada na fundação.

```sh
npm ci
npm run dev
```

Acesse [http://localhost:3000](http://localhost:3000). Para executar em modo de produção, rode `npm run build` seguido de `npm run start`.

### Redis para salas

1. No [console do Upstash](https://console.upstash.com/redis), selecione uma base Redis regional dedicada ao desenvolvimento ou crie uma no plano de sua escolha.
2. Na aba **REST** da seção **Connect**, copie o endpoint HTTPS e o token com permissão de escrita.
3. Copie `.env.example` para `.env.local` e preencha `UPSTASH_REDIS_REST_URL` e `UPSTASH_REDIS_REST_TOKEN`. No PowerShell, use `Copy-Item .env.example .env.local` se o arquivo local ainda não existir. O arquivo local é ignorado pelo Git.
4. Reinicie o servidor. Crie uma sala, copie o convite e abra-o em uma janela anônima para testar como convidado. O convite funciona no domínio e na porta a partir dos quais foi gerado.

Com o Redis sem configuração, a página inicial carrega e as ações de sala informam que o serviço está indisponível. Para hospedagem futura, configure as mesmas variáveis exclusivamente no servidor, com uma base dedicada ao ambiente.

Consulte os [contratos da API](docs/API.md) e o [ciclo de vida das salas](docs/ROOM_LIFECYCLE.md).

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
| `npm run test:e2e` | Testa o build de produção na porta 3100 com uma fixture HTTP isolada na porta 3199. |
| `npm run test:visual` | Verifica os layouts em seis larguras e salva capturas locais em `artifacts/visual/`, usando um servidor de desenvolvimento na porta 3101. |
| `npm audit` | Consulta a auditoria de dependências do npm. |

Instale o Chromium antes de executar os testes de navegador. Rode `npm run build` antes de `npm run test:e2e`. Em Linux, use `npx playwright install --with-deps chromium` quando for necessário instalar as bibliotecas do sistema. Se o PowerShell bloquear o script `npm.ps1`, use `npm.cmd` e `npx.cmd` nos comandos correspondentes.

Para a integração optativa, exporte as duas variáveis de uma base Upstash de teste e defina `SE_CONNECT_REDIS_INTEGRATION=1` no terminal. Execute `npm run test -- tests/unit/redis-live.test.ts`. A suíte usa um prefixo isolado e as chaves expiram por TTL. O CI padrão executa os testes unitários e E2E sem credenciais.

## Estrutura

```text
.github/workflows/  Integração contínua
docs/               Requisitos, arquitetura, roteiro e sistema de design
src/app/            Layout, páginas, Route Handlers e prévias
src/components/     Marca, controles de interface, formulário e telas de reunião
src/lib/            Contratos públicos e validação local
src/server/rooms/   Serviço, adaptador Redis, sessões e schemas de requisição
tests/unit/         Testes de componentes com React Testing Library
tests/e2e/          Testes de navegador sobre o build de produção
tests/visual/       Testes responsivos e capturas em desenvolvimento
```

Consulte as [instruções do repositório](AGENTS.md), os [requisitos](docs/REQUIREMENTS.md), a [arquitetura](docs/ARCHITECTURE.md) e o [histórico de mudanças](CHANGELOG.md).

## Direitos autorais

O Se Connect é um projeto proprietário de tiagocarvalho, com todos os direitos reservados. Consulte o [aviso de direitos autorais](LICENSE).
