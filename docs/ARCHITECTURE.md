# Arquitetura do Se Connect

O Next.js usa App Router, React e TypeScript estrito. Tailwind CSS, Geist e Lucide sustentam o [sistema de design](DESIGN_SYSTEM.md). A implantação inicial prevê um processo de coordenação do backend e um nó LiveKit, sem armazenamento permanente. O navegador conecta diretamente ao LiveKit para sinalização e WebRTC. Consulte o [ADR 0001](adr/0001-livekit-self-hosted-with-ephemeral-state.md).

| Componente | Responsabilidade |
| --- | --- |
| `src/app` e `src/components` | Página inicial, pré-entrada, sala pública, controles de áudio e mensagens de erro. A interface acompanha presença, microfone e atividade de voz. |
| `src/lib/meeting-audio.ts` | Captura explícita, publicação, inscrição nas tracks remotas de microfone, seleção de dispositivos e limpeza da mídia na conexão existente. |
| `src/lib/meeting-chat.ts` | Validação, limites, deduplicação e histórico local do chat na conexão LiveKit existente. |
| `src/lib/meeting-screen.ts` | Coordenação do fluxo de captura, perfis, publicação VP8 e inscrição na apresentação indicada pelo backend. |
| `src/server/rooms` | IDs aleatórios de 128 bits, validação das requisições e autoridade efêmera para criador, sessões e vagas pendentes. |
| `src/server/rooms/presentation.ts` | Reserva por conexão e sala, autorização temporária de tela e verificação administrativa da liberação. Opera dentro da serialização existente. |
| `src/server/livekit` | Configuração, administração de salas, assinatura de sessões e emissão de JWT com privilégios mínimos. Módulos com segredos usam `server-only`. |
| `src/app/preview/livekit` | Cliente oficial e endpoint de token em desenvolvimento. Os eventos do SDK atualizam a lista de participantes. |
| LiveKit Server | Estado temporário de sala, participantes, sinalização e transporte. |
| Teste Playwright de integração | Processo confiável que cria e exclui salas de teste e provisiona sessões assinadas para contextos independentes. |

A infraestrutura fixa LiveKit Server **1.13.11**. O `livekit-server-sdk` **2.20.1** fornece a API Twirp e assinatura de JWT. O `livekit-client` **2.26.2** conecta navegadores e fornece os eventos de sala, com a interface própria. O lockfile fixa a resolução das dependências. Referências oficiais do [servidor](https://github.com/livekit/livekit/releases/tag/v1.13.11), [SDK de servidor](https://www.npmjs.com/package/livekit-server-sdk/v/2.20.1) e [SDK de navegador](https://www.npmjs.com/package/livekit-client/v/2.26.2).

## Topologia Docker de produção

O Caddy termina TLS e encaminha HTTPS ao Next.js e WebSocket ao LiveKit. Os três contêineres usam o namespace de rede do Caddy na bridge do projeto. O proxy alcança Next.js e LiveKit por loopback, e a API administrativa em `127.0.0.1:7880` fica sem publicação no host. O navegador envia ICE/UDP e ICE/TCP às portas do LiveKit publicadas nesse namespace. [Configuração e execução](PRODUCTION_SETUP.md)

## Coordenação temporária

O LiveKit mantém salas e conexões em memória. Um coordenador no processo Node.js é compartilhado pelos handlers da aplicação via `globalThis`. As operações sobre a mesma sala são serializadas. A capacidade considera participantes já conectados e credenciais pendentes com janela curta, e o LiveKit aplica o limite na conexão. O backend verifica o SID LiveKit correspondente antes de emitir credenciais. A autorização do criador vem do registro de criação no backend.

A interface lê a identidade local e os participantes remotos do SDK após conectar e atualiza a lista pelos eventos da sala. O coordenador usa consultas administrativas durante a admissão e uma reconciliação periódica dos SIDs para descartar registros expirados. A arquitetura exige uma única instância de coordenação. Consulte o [ciclo de vida](ROOM_LIFECYCLE.md).

A interface carrega o cliente da reunião após a admissão. A lista de participantes e a apresentação publicam mudanças quando o conteúdo exibido muda. Na criação inicial, o coordenador usa o SID e a capacidade retornados pelo próprio `CreateRoom`. Em retentativas e admissões posteriores, ele consulta o LiveKit para confirmar o SID e a capacidade atual. [Medições e metodologia](PERFORMANCE_AND_STABILITY.md)

O cliente acompanha os eventos de conexão e qualidade do LiveKit e deixa o SDK conduzir a reconexão automática. Após desconexão definitiva, a API valida a sessão e a sala antes de emitir uma credencial de retorno. [Estados e recuperação](RECONNECTION.md)

A suíte de integração exercita criação, admissão e encerramento em handlers distintos com o mesmo processo Next.js, usando navegadores independentes e o LiveKit real. A prova de conceito mantém cookies e permissões próprios para o transporte de dados de teste.

As credenciais de ingresso permitem inscrição na sala, publicação de microfone e publicação de dados. Em desenvolvimento com endpoints LiveKit em loopback, o backend pode adicionar a fonte experimental de tela à conexão do titular. O navegador publica voz em Opus e associa cada track remota de áudio a um participante. O vídeo de tela usa VP8, simulcast, Adaptive Stream e Dynacast. O chat usa pacotes confiáveis em um tópico próprio na mesma sala, com autoria identificada pelo LiveKit e com histórico mantido pelo navegador. Consulte os guias de [áudio](AUDIO.md), [tela](SCREEN_SHARING.md), [coordenação](EXCLUSIVE_SCREEN_SHARING.md) e [chat](CHAT.md).
