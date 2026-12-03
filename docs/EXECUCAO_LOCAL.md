# Execução local no Windows

Na raiz do projeto, confirme as ferramentas. O Node.js deve ser da série 24 LTS, a partir de 24.15.0, e o npm deve ser da série 11.

```powershell
git --version
node -v
npm.cmd -v
docker compose version
docker info --format '{{.ServerVersion}}'
```

Use o [guia do LiveKit](LIVEKIT_SETUP.md) para gerar `.env.local` e identificar o IPv4 de mídia. Preserve os segredos no arquivo local ignorado pelo Git. Use o Docker Desktop com contêineres Linux.

```powershell
npm.cmd ci
npm.cmd run infra:up
npm.cmd run infra:status
npm.cmd run dev
```

O Next.js atende em [127.0.0.1:3000](http://127.0.0.1:3000) e o LiveKit em [127.0.0.1:7880](http://127.0.0.1:7880). O Compose publica as portas de transporte 7881/TCP e 7882/UDP no IPv4 de mídia. Use outro perfil ou uma janela privada para testar o convite no mesmo computador. O desenvolvimento local usa uma origem de loopback compatível com captura de microfone. Uma implantação por endereço de rede requer HTTPS no app e WSS na sinalização.

## Testes

Pare o servidor de homologação com `Ctrl+C` antes de rodar as suítes de navegador, pois elas iniciam o Next.js na mesma árvore de trabalho. Mantenha o LiveKit ativo para a integração. Instale o Chromium completo e seu headless shell com o comando abaixo. Execute as suítes em sequência.

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run test:coverage
npx.cmd playwright install chromium
npm.cmd run test:integration
npm.cmd run build
npm.cmd run test:e2e
npm.cmd run test:visual
npm.cmd audit
```

- `test:integration` usa Next.js em 3102, LiveKit real em 7880 e Chromium com fontes sintéticas de teste para áudio e tela. O Chromium completo em modo headless fornece a captura no teste de voz.
- `test:e2e` usa o build de produção em 3100. O cenário de indisponibilidade aponta para um serviço local sem a API LiveKit.
- `test:visual` usa Next.js em 3101 e salva capturas em `artifacts/visual/`. A integração também salva capturas dos controles de áudio em salas reais com dispositivos sintéticos de teste.
- `test:coverage` gera o relatório em `coverage/index.html`. Os testes unitários isolam dispositivos e chamadas administrativas.

## Diagnóstico e encerramento

Use `npm.cmd run infra:status` para confirmar os mapeamentos e `npm.cmd run infra:logs` para acompanhar o contêiner. Se o Docker Desktop estiver pausado ou fechado, inicie o Engine Linux e tente novamente. Se o PowerShell bloquear o script `npm.ps1`, use `npm.cmd`. Se `node` estiver ausente do PATH, abra um novo terminal após a instalação. Para identificar uma porta em uso, execute `Get-NetTCPConnection -LocalPort 3000 -State Listen` e confira o processo indicado.

Quando o Wi-Fi, a VPN ou a interface Ethernet alterar o IPv4 do host, atualize `SE_CONNECT_LIVEKIT_ICE_IP` e execute `npm.cmd run infra:up` novamente. Se o contêiner estiver saudável, verifique se `infra:status` mostra a porta 7880 publicada em loopback e as portas de mídia publicadas no IPv4 configurado. Para permissões, captura, seleção de dispositivos e bloqueio de reprodução, consulte o [guia de áudio](AUDIO.md).

Pressione `Ctrl+C` no terminal que executa o Next.js. Depois pare o LiveKit.

```powershell
npm.cmd run infra:down
```

Ao parar o LiveKit, suas salas e conexões em memória são descartadas. Inicie novamente os serviços para criar novas salas.
