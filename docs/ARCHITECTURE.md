# Arquitetura do Se Connect

O Next.js usa App Router, React e TypeScript estrito. Tailwind CSS, Geist e Lucide sustentam o [sistema de design](DESIGN_SYSTEM.md). A implantação inicial prevê um processo de coordenação do backend e um nó LiveKit, sem armazenamento permanente. O navegador conecta diretamente ao LiveKit para sinalização e WebRTC. Consulte o [ADR 0001](adr/0001-livekit-self-hosted-with-ephemeral-state.md).

| Componente | Responsabilidade na Etapa 03.1 |
| --- | --- |
| `src/app` e `src/components` | Marca, formulário público, prévias e mensagens de erro. Criação e admissão públicas estão indisponíveis. |
| `src/server/rooms` | IDs aleatórios de 128 bits, erros e validações de requisição reutilizadas. |
| `src/server/livekit` | Configuração, cliente administrativo, CRUD mínimo de salas, assinatura de sessões de teste, permissões e tokens. Módulos com segredos são protegidos por `server-only`. |
| `src/app/preview/livekit` | Cliente oficial e endpoint de token em desenvolvimento. Os eventos do SDK atualizam a lista de participantes. |
| LiveKit Server | Estado temporário de sala, participantes, sinalização e transporte. |
| Teste Playwright de integração | Processo confiável que cria e exclui salas de teste e provisiona sessões assinadas para contextos independentes. |

A infraestrutura fixa LiveKit Server **1.13.11**. O `livekit-server-sdk` **2.20.1** fornece a API Twirp e assinatura de JWT. O `livekit-client` **2.26.2** conecta navegadores e fornece os eventos de sala, com a interface própria. O lockfile fixa a resolução das dependências. Referências oficiais do [servidor](https://github.com/livekit/livekit/releases/tag/v1.13.11), [SDK de servidor](https://www.npmjs.com/package/livekit-server-sdk/v/2.20.1) e [SDK de navegador](https://www.npmjs.com/package/livekit-client/v/2.26.2).

## Coordenação temporária

O LiveKit mantém em memória a sala, a presença conectada e os metadados do nó. A sessão de teste consiste em um cookie assinado de cinco minutos, provisionado fora do navegador, e o JWT dura até dois minutos. O backend valida a existência da sala antes da emissão. A consulta e a emissão são operações distintas. O controle de recriação depende da configuração do LiveKit e da proibição de reutilizar nomes de sala. Consulte o [ciclo de vida](ROOM_LIFECYCLE.md).

A prova de conceito dispensa mapas globais, bloqueios distribuídos, polling e novos serviços. Chromium descarta os sinais de teste ao desconectar. O app mantém provisoriamente apenas a identidade do último remetente na interface de teste, em memória. A suíte exclui as salas que criou. Uma sala órfã expira pela configuração de ocupação.

Na Etapa 04, a coordenação deverá ter ciclo de vida explícito em um processo único. Autorizações do criador, revogação, vagas pendentes e operações concorrentes deverão compartilhar a mesma autoridade. O Next.js ainda precisa demonstrar o compartilhamento dessa autoridade entre handlers antes que o código possa depender de exclusão mútua em memória.
