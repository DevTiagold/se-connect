# Se Connect

O Se Connect é uma plataforma de reuniões temporárias pelo navegador, sem contas. Crie uma sala no LiveKit self-hosted e convide participantes por link ou código. A sala exibe quem está conectado e quem está falando. O microfone começa desligado, com opção de ativá-lo na pré-entrada ou durante a reunião.

Na reunião, a barra fixa reúne **Microfone**, **Compartilhar tela**, **Chat**, **Convite**, **Configurações** e **Sair**. As configurações de áudio e o link de convite abrem acima da barra. Na tela cheia, os mesmos controles continuam disponíveis. O botão vermelho **Sair** desconecta apenas você. O criador pode usar **Encerrar reunião** para encerrar a sala para todos depois da confirmação.

O botão **Chat** abre ou recolhe o painel da reunião. Use **Enter** para enviar e **Shift + Enter** para quebrar a linha. O indicador conta mensagens recebidas com o painel fechado. Cada aba guarda temporariamente suas últimas mensagens em memória. [Chat e ciclo do histórico](docs/CHAT.md)

Ao perder a conexão, aguarde a tentativa automática do LiveKit. Se ela terminar sem recuperação, use **Tentar novamente** para recuperar a sessão da reunião. O microfone começa desligado nesse retorno manual. [Estados da conexão e comportamento da mídia](docs/RECONNECTION.md)

Em desenvolvimento local, a sala também oferece compartilhamento experimental de tela. Selecione **Qualidade da tela**, use **Compartilhar tela** para reservar a apresentação e **Selecionar tela** para escolher a origem no navegador. O padrão Equilibrado solicita até 1080p a 30 FPS. Alta fluidez solicita até 1080p a 60 FPS. Os demais participantes podem abrir a apresentação em tela cheia e consultar as métricas do navegador. [Guia de compartilhamento](docs/SCREEN_SHARING.md) · [Desempenho e homologação](docs/STREAMING_PERFORMANCE.md) · [Controle de apresentação e seus limites](docs/EXCLUSIVE_SCREEN_SHARING.md).

## Pré-requisitos no Windows

- Git, Node.js 24 LTS a partir de 24.15.0 e npm 11.
- Docker Desktop em execução com contêineres Linux e o subcomando `docker compose`. Os comandos foram validados no Windows com Docker Compose 5.8.1.
- Arquivo `.env.local` com credenciais locais próprias e o IPv4 de mídia atual do computador. Siga o [passo a passo do LiveKit](docs/LIVEKIT_SETUP.md).

## Primeira instalação

```powershell
npm.cmd ci
```

## Inicialização cotidiana

```powershell
npm.cmd run infra:up
npm.cmd run infra:status
npm.cmd run dev
```

Abra [127.0.0.1:3000](http://127.0.0.1:3000). Para testar com dois participantes, crie uma sala e abra o convite em outro perfil ou janela privada no mesmo computador. Use fones de ouvido para evitar realimentação no teste manual.

## Encerramento

Pressione `Ctrl+C` no terminal do Next.js. Em seguida, execute na raiz do projeto.

```powershell
npm.cmd run infra:down
```

## Monitoramento

```powershell
npm.cmd run infra:status
npm.cmd run infra:logs
```

As prévias [de pré-entrada](http://127.0.0.1:3000/preview/pre-entry) e [de reunião](http://127.0.0.1:3000/preview/meeting) mostram a interface aprovada. A lista de exemplo na segunda prévia contém dados fictícios. A [prova de conceito](http://127.0.0.1:3000/preview/livekit) requer uma sessão de teste assinada, provisionada pela suíte de integração. As rotas de prévia são excluídas do build de produção.

## Homologação local do build de produção

A pilha Docker com Next.js, LiveKit e Caddy oferece HTTPS e WSS locais. No Windows, faça o Edge ou Chrome confiar na CA da pilha antes de criar uma reunião. O [guia de homologação](docs/PRODUCTION_SETUP.md) traz os comandos para verificar os dois endereços e ativar opcionalmente o compartilhamento experimental no build de produção local.

## Testes

| Comando | Verificação |
| --- | --- |
| `npm.cmd run lint` / `npm.cmd run typecheck` | ESLint, tipos de rotas e TypeScript estrito. |
| `npm.cmd test` / `npm.cmd run test:coverage` | Testes unitários e cobertura em `coverage/index.html`. As chamadas administrativas dos unitários usam respostas HTTP simuladas. |
| `npm.cmd run build` | Build de produção. |
| `npx.cmd playwright install chromium` | Chromium para os testes de navegador. |
| `npm.cmd run test:e2e` | Página inicial, validações públicas, comunicação indisponível e exclusão de prévias, com o build na porta 3100. |
| `npm.cmd run test:production` | Testa a pilha Docker já iniciada, com salas reais, áudio sintético e TLS local. O modo com tela usa os cinco perfis e vídeo sintético. |
| `npm.cmd run test:visual` | Layouts em seis larguras e capturas em `artifacts/visual/`, com Next.js na porta 3101. |
| `npm.cmd run test:integration` | Salas reais, chat de ponta a ponta, sinais sintéticos de voz e tela, estatísticas RTP e ciclo de vida em Chromium. Usa LiveKit real em 7880 e Next.js em 3102. |
| `npm.cmd audit` | Auditoria das dependências npm. |

Após `npm.cmd ci`, execute lint, tipos e testes unitários. Instale o Chromium antes das suítes de navegador. Pare o servidor de desenvolvimento para que elas possam iniciar suas instâncias do Next.js, mantenha o LiveKit ativo durante a integração e rode o build antes de `test:e2e`. Execute as suítes de navegador sequencialmente. O GitHub Actions roda a validação e a integração em jobs separados.

## Solução de problemas

| Sintoma | Ação no Windows |
| --- | --- |
| Docker Desktop indisponível | Abra o Docker Desktop, aguarde o Engine Linux e confira `docker info`. |
| Node.js não reconhecido | Após instalar o Node, reabra o terminal e confira `node -v`. |
| PowerShell bloqueia o npm | Use `npm.cmd` no lugar de `npm`. |
| Porta 3000 ocupada | Identifique o processo com `Get-NetTCPConnection -LocalPort 3000 -State Listen`. Encerre a instância anterior do projeto ou use `npm.cmd run dev -- --port 3001` e acesse a nova origem. |
| LiveKit indisponível ou mudança de IPv4 | Confira `infra:status`, atualize `SE_CONNECT_LIVEKIT_ICE_IP` em `.env.local` se o endereço mudou e execute `infra:up`. |
| Microfone indisponível ou acesso negado | Confira o dispositivo no Windows e a permissão do site no navegador. Na sala, abra **Configurações de áudio** para selecionar outra entrada. |
| Áudio remoto bloqueado | Clique em **Habilitar áudio da reunião** quando o navegador bloquear a reprodução. |
| Chat indisponível em uma conexão aberta antes da Etapa 08 | Abra a reunião com o código atualizado e recarregue a página para solicitar um JWT de ingresso atualizado. O histórico temporário daquela aba é descartado ao recarregar. |
| Captura de tela indisponível ou com baixa nitidez | Use o endereço local com `npm.cmd run dev`. Confirme a origem no seletor nativo e escolha um perfil adequado. As métricas da apresentação mostram a resolução observada. |

Consulte o [guia de execução local](docs/EXECUCAO_LOCAL.md), a [configuração do LiveKit](docs/LIVEKIT_SETUP.md) e o [guia de áudio](docs/AUDIO.md).

## Projeto

- [Requisitos do MVP](docs/REQUIREMENTS.md) e [roteiro](docs/ROADMAP.md).
- [Arquitetura](docs/ARCHITECTURE.md), [ADR 0001](docs/adr/0001-livekit-self-hosted-with-ephemeral-state.md) e [ciclo de vida](docs/ROOM_LIFECYCLE.md).
- [Desempenho e estabilidade](docs/PERFORMANCE_AND_STABILITY.md), com medições da Etapa 10 e comandos para repetir os ensaios de carga.
- [API](docs/API.md), [sistema de design](docs/DESIGN_SYSTEM.md) e [estratégia futura de hospedagem](docs/DEPLOYMENT.md).
- [Instruções do repositório](AGENTS.md) e [histórico de mudanças](CHANGELOG.md).

O Se Connect é um projeto proprietário de tiagocarvalho, com todos os direitos reservados. Consulte a [licença](LICENSE).
