# Implantação futura em VPS

Use Ubuntu 24.04 LTS como referência, com Docker Engine e o plugin Docker Compose. A topologia executa Caddy, um processo Next.js e um nó LiveKit no mesmo host. Os arquivos da Etapa 11.1 permitem homologar a mesma pilha em um computador local. [Guia de homologação](PRODUCTION_SETUP.md)

## Preparar a primeira publicação

1. Obtenha o checkout privado de uma revisão aprovada em uma conta com acesso ao repositório. Registre o SHA completo e confira o espaço em disco para imagens e cache de build.
2. Crie o arquivo `.env.production.compose` a partir do modelo. Use `APP_SITE` e `LIVEKIT_SITE` com dois nomes DNS distintos, sem esquema ou porta, e `WEB_BIND_IP=0.0.0.0`, `HTTP_PORT=80` e `HTTPS_PORT=443`. Use o IPv4 público da VPS em `SE_CONNECT_LIVEKIT_ICE_IP` e o endereço da interface local do host em `MEDIA_BIND_IP`. Mantenha `SE_CONNECT_LOCAL_SCREEN_SHARING=0`. O compartilhamento público depende da homologação da exclusividade com JWT renovado. [Limites da apresentação](EXCLUSIVE_SCREEN_SHARING.md#validação-e-limites)
3. Aponte os registros A dos dois nomes para o IPv4 da VPS. Se houver NAT, encaminhe as portas à interface indicada. Configure AAAA apenas se o IPv6 para HTTPS estiver operacional e inclua IPv4 para a mídia desta configuração.
4. Disponibilize 80/TCP e 443/TCP para o Caddy, e 17881/TCP e 17882/UDP para o LiveKit. O Caddy pede e renova os certificados públicos quando DNS e conectividade estiverem prontos. Preserve os volumes do Caddy durante atualizações. [HTTPS automático do Caddy](https://caddyserver.com/docs/automatic-https) · [Portas do LiveKit](https://docs.livekit.io/transport/self-hosting/ports-firewall/)
5. Execute os comandos do guia de produção. Verifique certificados, origem HTTPS, a sinalização WSS e o ICE/UDP e ICE/TCP a partir de redes externas antes de aceitar reuniões reais. Refaça as verificações com navegadores e dispositivos físicos.

TURN é uma etapa de homologação para redes que bloqueiam os caminhos diretos. O LiveKit pode oferecer TURN/UDP e TURN/TLS com domínio, certificados e portas próprios. Para TURN/TLS em 443/TCP, considere outro IP ou roteamento de camada 4 para coexistir com o HTTPS do Caddy. Dimensione banda adicional para relé. [Opções de TURN no LiveKit](https://docs.livekit.io/transport/self-hosting/deployment/)

## Escolher a estratégia de atualização

**Build na VPS.** Para a primeira publicação, use uma revisão Git aprovada e configure `SE_CONNECT_IMAGE=se-connect-app:<SHA>`, substituindo `<SHA>` pelo commit aprovado. Registre revisão, tag e resultado. Valide a página inicial, a criação de sala, a entrada de outro cliente, o áudio e o encerramento. Guarde a imagem e a revisão anteriores para retorno. Reserve memória e disco para o build fora de uma janela com reuniões ativas.

```bash
export COMPOSE_FILE=compose.production.yml
export COMPOSE_ENV_FILES=.env.production.compose
docker compose config --quiet
docker compose build
docker compose up -d --no-build --wait
docker compose ps
```

**Imagem versionada.** Em uma etapa futura, o GitHub Actions pode construir a imagem e publicá-la no GitHub Container Registry privado por commit ou versão. Na VPS, use `SE_CONNECT_IMAGE=ghcr.io/<namespace>/<imagem>@sha256:<digest>`, autentique com acesso de leitura, obtenha a imagem e suba o Compose com `up -d --no-build --wait`. Mantenha a configuração compatível com a revisão da imagem. A publicação no registry e o fluxo de deploy ficam para uma etapa posterior.

Para retornar a uma versão anterior, restaure os arquivos de configuração compatíveis, selecione a tag ou digest guardado e execute `up -d --no-build --wait`. Repita o teste de uma reunião nova. Planeje janela de manutenção e avise os participantes. A reversão da imagem recupera o software, enquanto as salas e sessões continuam sujeitas ao ciclo de vida em memória. [Efeitos de reinicialização](PRODUCTION_SETUP.md#estado-efêmero-e-reinício)

## Dimensionamento inicial

| Perfil para ensaio | VPS e disco | Banda e tráfego de saída estimado na Etapa 10 |
| --- | --- | --- |
| Inicial | 2 vCPU, 4 GiB, 25 GB SSD | 20 Mbit/s, 90 GB/mês |
| Intermediário | 4 vCPU, 8 GiB, 40 GB SSD | 60 Mbit/s, 720 GB/mês |
| Expansão | 8 vCPU, 16 GiB, 60 GB SSD | 150 Mbit/s, 2.592 GB/mês |

Os números de transferência representam cenários de vídeo da Etapa 10, com 20, 40 e 60 horas por sala, respectivamente. Como referência medida, Next.js e LiveKit juntos usaram em média 634 MiB de memória residente com mídia sintética ativa, e o LiveKit usou cerca de 0,15 CPU lógica naquela execução. Use o perfil inicial para ensaiar a carga real e acompanhe CPU, RAM, espaço para imagens e builds, consumo por reunião, UDP e saída mensal. Teste a latência da região da VPS a partir das redes dos participantes. [Cenários, premissas e dados medidos na Etapa 10](PERFORMANCE_AND_STABILITY.md#projeções-para-vps)
