# Homologação local do ambiente de produção

O desenvolvimento usa `compose.yaml`, `.env.local` e `npm run dev`. A homologação usa `compose.production.yml`, um arquivo de variáveis próprio e o build otimizado do Next.js. Os projetos Compose têm nomes diferentes e podem coexistir.

## Serviços e portas

| Serviço | Execução e conectividade |
| --- | --- |
| Next.js 16.4.6 | Node.js 24.23.0. O build multi-stage instala pelo lockfile e copia o servidor standalone, os assets estáticos e `public` quando presente. O processo é iniciado como usuário `node` e recebe os sinais de parada pelo init do contêiner. |
| LiveKit 1.13.11 | API Twirp e sinalização em `7880/TCP` na rede Docker. Os três contêineres compartilham o namespace de rede do Caddy na bridge do projeto. O Caddy alcança Next.js e LiveKit por loopback. O Next.js usa `http://127.0.0.1:7880` para a API administrativa. |
| Caddy 2.11.9 | Publica a aplicação em `https://localhost:3443` e a sinalização em `wss://rtc.localhost:3443`. A porta HTTP local é `3080/TCP`. Os volumes `caddy_data` e `caddy_config` conservam certificados e a configuração de execução. |
| Mídia WebRTC | O Docker publica `17882/UDP` para ICE/UDP multiplexado e `17881/TCP` para ICE/TCP no namespace compartilhado. A porta externa de mídia deve coincidir com a porta anunciada internamente. O proxy encaminha a sinalização WebSocket e o navegador estabelece o caminho de mídia direto com o LiveKit. |

A API administrativa fica sem porta publicada. No host de sinalização, apenas `/rtc`, `/rtc/validate`, `/rtc/v1` e `/rtc/v1/validate` são encaminhados. O healthcheck do Next.js solicita `/`, o do LiveKit usa `/` em `7880` e o do Caddy usa seu listener de loopback em `2016`. O healthcheck do Caddy verifica o processo, e a suíte de produção verifica o caminho completo pelo proxy. [Rotas do LiveKit 1.13.11](https://raw.githubusercontent.com/livekit/livekit/v1.13.11/pkg/service/rtcservice.go) · [WebSocket no Caddy](https://caddyserver.com/docs/caddyfile/directives/reverse_proxy)

## Configuração para Windows

1. Inicie o Docker Desktop no contexto `desktop-linux` e verifique `docker info`. Em uma instalação por usuário, o executável pode estar em `%LOCALAPPDATA%\Programs\DockerDesktop\resources\bin`.
2. Copie `.env.production.example` para `.env.production.compose`. Gere uma chave LiveKit própria e dois segredos diferentes, com pelo menos 32 caracteres alfanuméricos. Use `Get-NetIPConfiguration` para identificar o IPv4 da interface ativa.
3. Para testar no mesmo computador, mantenha `APP_SITE=localhost:3443`, `LIVEKIT_SITE=rtc.localhost:3443` e `WEB_BIND_IP=127.0.0.1`. Configure o IPv4 atual da interface em `SE_CONNECT_LIVEKIT_ICE_IP` e `MEDIA_BIND_IP`. O Chromium resolve os nomes `.localhost` para loopback. Para testar o host de sinalização no `curl`, use `--resolve rtc.localhost:3443:127.0.0.1`. Se o IPv4 da interface mudar, atualize as duas variáveis de mídia e recrie a pilha.

| Variável | Uso |
| --- | --- |
| `APP_SITE` | Host e porta públicos do Next.js no Caddy. O navegador usa essa origem para gerar o convite. |
| `LIVEKIT_SITE` | Host e porta de sinalização no Caddy. O Compose injeta `wss://<LIVEKIT_SITE>` como `NEXT_PUBLIC_LIVEKIT_URL`. A aplicação atualmente lê essa variável por meio de um objeto no servidor e entrega a URL nas respostas de admissão em tempo de execução. |
| `LIVEKIT_URL` | Endpoint administrativo, definido apenas no contêiner da aplicação em `http://127.0.0.1:7880`. |
| `WEB_BIND_IP`, `HTTP_PORT`, `HTTPS_PORT` | Interface e portas do navegador. Quando mudar a porta HTTPS local, use a mesma porta nos dois nomes de site. |
| `SE_CONNECT_LIVEKIT_ICE_IP`, `MEDIA_BIND_IP` | IPv4 anunciado pelo LiveKit e interface do host que recebe conexões de mídia. Podem ser distintos se houver NAT, com roteamento direto até o host. |
| `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`, `SE_CONNECT_SESSION_SECRET` | Credenciais de execução e assinatura. O segredo de sessão pertence ao Next.js. |
| `SE_CONNECT_ROOM_CAPACITY` | Limite por reunião, de 1 a 100. O padrão 10 é um limite de admissão. Capacidade operacional depende de ensaio de mídia e concorrência. |
| `SE_CONNECT_IMAGE` | Nome e tag da imagem do Next.js. O padrão é `se-connect-app:local`. |

O build usa `SE_CONNECT_STANDALONE=1` para gerar a saída empacotada e `NEXT_TELEMETRY_DISABLED=1` para desativar a telemetria do Next.js. O contexto do Docker contém o código e os manifests necessários. As variáveis de execução entram pelo Compose depois do build. [Saída standalone do Next.js](https://nextjs.org/docs/app/api-reference/config/next-config-js/output) · [Variáveis do Next.js](https://nextjs.org/docs/app/guides/environment-variables)

## Iniciar e verificar

```powershell
$env:COMPOSE_FILE = 'compose.production.yml'
$env:COMPOSE_ENV_FILES = '.env.production.compose'
docker compose config --quiet
docker compose up -d --build --wait
docker compose ps
docker compose images
docker stats --no-stream $(docker compose ps -q)
docker compose logs --tail 50
```

Exporte apenas o certificado público da CA local do Caddy. Use `curl --cacert` para uma verificação independente e importe essa CA no perfil ou repositório de confiança usado pelo navegador de homologação. A mesma CA valida `localhost` e `rtc.localhost`. O Caddy gera essa autoridade para os nomes locais, e a configuração para VPS usará DNS e certificados públicos. [Confiança local com Docker](https://caddyserver.com/docs/running#local-https-with-docker)

```powershell
New-Item -ItemType Directory -Force artifacts/production | Out-Null
docker compose cp caddy:/data/caddy/pki/authorities/local/root.crt artifacts/production/root.crt
curl.exe --cacert artifacts/production/root.crt https://localhost:3443/
$env:NODE_EXTRA_CA_CERTS = (Resolve-Path artifacts/production/root.crt).Path
npm.cmd run test:production
docker compose down
Remove-Item Env:COMPOSE_FILE,Env:COMPOSE_ENV_FILES,Env:NODE_EXTRA_CA_CERTS
```

Para executar o teste automatizado sem importar a CA no Windows, copie também `caddy:/data/caddy/pki/authorities/local/intermediate.crt` para `artifacts/production/intermediate.crt`. Defina `SE_CONNECT_TEST_TLS_ISSUER` com o caminho desse certificado antes do teste. O Chromium do teste aceita o emissor local indicado, e as requisições Node.js validam TLS pela CA em `NODE_EXTRA_CA_CERTS`.

O teste automatizado usa participantes e áudio sintéticos em salas reais do LiveKit. Para homologação manual, crie uma reunião e abra o convite em outro perfil do navegador. Experimente a entrada por código, o microfone com fones, o chat, o convite, a perda de conexão, a saída individual e o encerramento pelo criador. Use `docker compose logs -f` para acompanhar os serviços e `docker compose restart` seguido de `docker compose up -d --wait` em uma janela sem reuniões válidas.

## Estado efêmero e reinício

- Reiniciar o Next.js descarta o coordenador, incluindo os registros de criador, reservas e admissões pendentes. A conexão WebRTC de uma aba pode permanecer ativa enquanto o LiveKit segue no ar. A retomada que depende do coordenador perde o estado anterior. Oriente os participantes a criar uma reunião nova se a operação anterior não puder ser recuperada.
- Reiniciar o LiveKit encerra as conexões e perde as salas em memória. Um SID novo representa uma sala diferente. Durante a indisponibilidade, as chamadas de admissão podem falhar e a mídia é interrompida. Quando a pilha recuperar a saúde, teste a criação de uma nova sala.
- O Caddy mantém o namespace de rede compartilhado. Quando houver substituição do contêiner Caddy, recrie também o Next.js e o LiveKit com `docker compose up -d --force-recreate --wait` durante a janela de manutenção.
- Os volumes do Caddy conservam TLS. A aplicação mantém chat e outras informações de reunião temporariamente em memória. Um `docker compose down` encerra a pilha e conserva os volumes nomeados.

No ensaio local com salas de teste, a sala antiga retornou `404` após reiniciar o Next.js. Com o LiveKit parado, a criação retornou `503`. Ao subir o LiveKit novamente com o Next.js ainda ativo, a sala anterior retornou `410` e a criação de outra sala retornou `201`.

## Compartilhamento de tela

O backend habilita a apresentação somente quando `NODE_ENV=development` e os endpoints administrativo e de sinalização do LiveKit são loopback. Em produção, mesmo com HTTPS local, `screenSharing` vale `false`, a barra mostra o controle desabilitado e o JWT de ingresso permite publicar microfone e dados de chat, além de receber tracks. A implementação mantém o controle experimental de apresentação por reserva da conexão corrente, com permissão temporária aplicada no LiveKit.

A habilitação futura exige aprovação do proprietário e um desenho que trate reconexão, revogação e JWT renovado no LiveKit self-hosted. As alternativas são homologar a concessão e revogação por conexão com os cenários de renovação, ou usar uma arquitetura de emissão/revogação que imponha a exclusividade no servidor ao longo de todo o ciclo da sessão. Teste também `getDisplayMedia` com HTTPS, seleção de tela em dispositivos físicos e adaptação da mídia. [Limites atuais da exclusividade](EXCLUSIVE_SCREEN_SHARING.md) · [Preparação da VPS e TURN](DEPLOYMENT.md)
