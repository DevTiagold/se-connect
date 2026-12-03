# LiveKit local

Instale o Docker Desktop seguindo o guia oficial e inicie o Engine com containers Linux. Em Windows, confirme os pré-requisitos de WSL 2 ou Hyper-V e os requisitos de licença aplicáveis ao seu ambiente. [Guia Docker Desktop para Windows](https://docs.docker.com/desktop/setup/install/windows-install/)

```powershell
docker --version
docker compose version
docker info --format '{{.ServerVersion}}'
npm.cmd ci
npx.cmd playwright install chromium
```

Crie `.env.local` a partir do modelo com credenciais descartáveis. O trecho abaixo preserva um arquivo local preexistente. Em uma instalação que já usava Redis, adicione as novas variáveis ao arquivo existente e remova as antigas localmente. O endereço de mídia deve pertencer a uma interface IPv4 do host que o navegador consiga alcançar.

```powershell
if (-not (Test-Path -LiteralPath .env.local)) {
    $livekitMediaIP = Find-NetRoute -RemoteIPAddress '192.0.2.1' |
        Where-Object IPAddress | Select-Object -First 1 -ExpandProperty IPAddress
    if (-not $livekitMediaIP) { throw 'Configure um IPv4 local alcançável para o LiveKit.' }
    $livekitLocalEnv = Get-Content -Raw -LiteralPath .env.example
    $livekitLocalEnv = $livekitLocalEnv -replace '(?m)^SE_CONNECT_LIVEKIT_ICE_IP=\r?$', ('SE_CONNECT_LIVEKIT_ICE_IP=' + $livekitMediaIP)
    $livekitLocalEnv = $livekitLocalEnv -replace '(?m)^LIVEKIT_API_KEY=\r?$', ('LIVEKIT_API_KEY=dev_' + [Guid]::NewGuid().ToString('N'))
    $livekitLocalEnv = $livekitLocalEnv -replace '(?m)^LIVEKIT_API_SECRET=\r?$', ('LIVEKIT_API_SECRET=' + (node -p "require('node:crypto').randomBytes(32).toString('hex')"))
    $livekitLocalEnv = $livekitLocalEnv -replace '(?m)^SE_CONNECT_SESSION_SECRET=\r?$', ('SE_CONNECT_SESSION_SECRET=' + (node -p "require('node:crypto').randomBytes(32).toString('hex')"))
    Set-Content -LiteralPath .env.local -Value $livekitLocalEnv -Encoding ascii
}
docker compose --env-file .env.local config --quiet
npm.cmd run infra:up
npm.cmd run infra:status
npm.cmd run dev
```

| Variável | Uso |
| --- | --- |
| `LIVEKIT_URL` | Origem HTTP usada pelo backend para chamadas administrativas. Localmente `http://127.0.0.1:7880`. |
| `NEXT_PUBLIC_LIVEKIT_URL` | Origem WebSocket entregue ao navegador. Localmente `ws://127.0.0.1:7880`. |
| `SE_CONNECT_LIVEKIT_ICE_IP` | IPv4 do host anunciado e usado para publicar somente portas de mídia. Escolha um IPv4 da interface do host, como a interface Wi-Fi, acessível ao navegador. |
| `LIVEKIT_API_KEY` / `LIVEKIT_API_SECRET` | Credenciais administrativas pareadas. O Compose configura o servidor com as mesmas credenciais. Use valores alfanuméricos, com hífen ou sublinhado quando necessário, e segredo de pelo menos 32 caracteres. |
| `SE_CONNECT_SESSION_SECRET` | Segredo da aplicação para assinar a sessão. Use valor independente com pelo menos 32 caracteres e mantenha-o somente no backend. |
| `SE_CONNECT_ROOM_CAPACITY` | Capacidade solicitada ao criar salas pela aplicação, entre 1 e 100, padrão 10. |

`.env.local` fica fora do Git. Use `docker compose config --quiet` para evitar imprimir a configuração resolvida. No Windows, execute o Compose na raiz do repositório.

| Porta local | Uso |
| --- | --- |
| 3000/TCP | Next.js em desenvolvimento. |
| 7880/TCP | HTTP administrativo e sinalização WebSocket. |
| 7881/TCP | Transporte ICE/TCP de contingência. |
| 7882/UDP | Transporte ICE com multiplexação de portas. |
| 3100–3102/TCP | Testes E2E, visuais e integração, respectivamente. |

O Compose restringe sinalização e API a `127.0.0.1`. Anuncia e publica somente as portas de transporte no IPv4 de mídia configurado. A tentativa com candidatos de loopback no Docker Desktop para Windows completou sinalização e falhou ao negociar WebRTC no Chromium. O IPv4 de mídia evita anunciar o endereço interno do contêiner. Se o endereço do host mudar, atualize a variável e execute `infra:up` para recriar o serviço. A descoberta de IP público está desativada. A prova de conceito usa candidatos locais e desativa STUN/TURN no cliente. O UDP mux evita a exposição de um intervalo de portas. O healthcheck HTTP confirma que o processo responde. A troca bidirecional de sinais no canal de dados da suíte é a verificação WebRTC. [Portas do LiveKit](https://docs.livekit.io/transport/self-hosting/ports-firewall/)

```powershell
npm.cmd run test:integration
npm.cmd run infra:logs
npm.cmd run infra:down
```

Em [127.0.0.1:3000](http://127.0.0.1:3000), crie uma reunião e abra o convite em outro perfil ou janela privada no mesmo computador. A sessão e a credencial são emitidas na criação e no ingresso. Atualize a página para recuperar a sessão e teste a saída individual e o encerramento confirmado pelo criador. Os navegadores conectam ao WebSocket local na porta 7880. Os controles de captura e envio permanecem desabilitados nesta etapa.

O teste de integração abre contextos Chromium separados em [127.0.0.1:3102](http://127.0.0.1:3102). Ele exercita a interface pública com as APIs administrativas e a sinalização reais. A prova de conceito complementa a suíte com troca bidirecional de sinais de teste via WebRTC e rejeição de token antigo após excluir uma sala. Os testes excluem suas próprias salas. O cenário de indisponibilidade da interface é executado no E2E de produção com um destino local sem a API LiveKit.

Se o Compose indicar um contêiner saudável e a porta 7880 recusar conexão, confirme em `infra:status` que os mapeamentos incluem as portas do host. Compare o endereço de mídia em `.env.local` com o IPv4 atual do host e execute `infra:up` após atualizar o valor. Em falhas WebRTC, verifique os candidatos ICE no Chromium. O ambiente Linux do CI e o Docker Desktop no Windows têm configurações de rede próprias.

O build de produção exige WSS para o navegador. Para a configuração local por loopback com WS, use `npm.cmd run dev`. Consulte a [estratégia futura de hospedagem](DEPLOYMENT.md) para HTTPS, WSS e topologia em VPS.
