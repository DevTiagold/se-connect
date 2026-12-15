# Desempenho do compartilhamento de tela

Para as medições da Etapa 10, incluindo múltiplas salas e janelas mais longas de recuperação, consulte [Desempenho e estabilidade](PERFORMANCE_AND_STABILITY.md).

A Etapa 07.1 é experimental em desenvolvimento local. Usa LiveKit Server 1.13.11, LiveKit Client 2.26.2 e VP8 para o vídeo da tela. Equilibrado permanece o perfil padrão.

## Configuração

| Perfil | Captura anterior | Teto principal anterior | Camada inferior anterior | Captura solicitada na 07.1 | Teto principal 07.1 | Camada inferior 07.1 | Teto agregado de vídeo 07.1 |
| --- | --- | ---: | --- | --- | ---: | --- | ---: |
| Econômico | 720p / 15 FPS | 1,5 Mbit/s | 360p / 3 FPS / 0,2 Mbit/s | 720p / 30 FPS | 2,5 Mbit/s | 360p / 15 FPS / 0,65 Mbit/s | 3,15 Mbit/s |
| Equilibrado | 1080p / 30 FPS | 5 Mbit/s | 720p / 5 FPS / 0,8 Mbit/s | 1080p / 30 FPS | 5 Mbit/s | 720p / 24 FPS / 1,8 Mbit/s | 6,8 Mbit/s |
| Alta fluidez | — | — | — | 1080p / 60 FPS | 8 Mbit/s | 720p / 30 FPS / 3 Mbit/s | 11 Mbit/s |
| Alta nitidez | 1440p / 15 FPS | 6 Mbit/s | 720p / 15 FPS / 1,5 Mbit/s | 1440p / 30 FPS | 8 Mbit/s | 720p / 24 FPS / 2,5 Mbit/s | 10,5 Mbit/s |
| Ultra HD | 2160p / 15 FPS | 8 Mbit/s | 1080p / 15 FPS / 2,5 Mbit/s | 2160p / 30 FPS | 12 Mbit/s | 1080p / 24 FPS / 4 Mbit/s | 16 Mbit/s |

O teto agregado soma os dois limites quando ambas as camadas estão ativas. Cada espectador recebe a camada selecionada pelo LiveKit. Em tráfego contínuo, 1 Mbit/s equivale a cerca de 0,45 GB por hora. Por exemplo, o teto de 8 Mbit/s equivale a 3,6 GB/h de vídeo para um espectador, e 11 Mbit/s equivale a 4,95 GB/h de envio para o apresentador com ambas as camadas ativas. A estimativa exclui voz, cabeçalhos e retransmissões. O consumo observado varia com o conteúdo, o encoder, o congestionamento e a demanda dos espectadores.

Antes da 07.1 todos os perfis pediam `detail` e `maintain-resolution`. Econômico e Equilibrado passam a usar `balanced` com a indicação de conteúdo padrão do navegador. Alta fluidez pede `motion` e `maintain-framerate`, com camada inferior a até 30 FPS para fluxo de movimento em áreas menores. Alta nitidez e Ultra HD usam `detail` e `maintain-resolution` para priorizar desenhos e texto. `screenShareEncoding` define `maxFramerate` e `maxBitrate` da camada principal. O SDK calcula a escala relativa da camada inferior a partir da origem. [Captura do SDK 2.26.2](https://docs.livekit.io/reference/client-sdk-js/interfaces/ScreenShareCaptureOptions.html) · [Publicação do SDK 2.26.2](https://docs.livekit.io/reference/client-sdk-js/interfaces/TrackPublishOptions.html)

No Chromium, o preset de resolução do SDK 2.26.2 convertia largura e altura em preferências `ideal`. A opção `original.resolution` deixa o SDK repassar as restrições explícitas `max` de largura, altura e FPS ao seletor nativo. A origem pode entregar valores menores ou outra proporção.

## Seleção de camada

A área central divide o espaço com os painéis laterais e preserva a proporção do vídeo. A janela de 1920 px costuma produzir um elemento bem menor. Uma captura de 1440p pode então ser encaminhada pela camada de 720p. O SDK 2.26.2, com a configuração anterior padrão, usa fator 1 para DPR de até 2. Agora `pixelDensity: "screen"` usa o DPR do dispositivo. Ao entrar ou sair da tela cheia, o LiveKit observa a mudança do elemento anexado e atualiza a solicitação. O servidor decide a camada efetiva conforme disponibilidade e congestionamento. Dynacast pode suspender uma camada que ficou sem assinantes.

Foi avaliado o controle manual. No SDK 2.26.2, a combinação de `setVideoQuality` ou `setVideoDimensions` com Adaptive Stream limita a solicitação às dimensões adaptativas quando elas são menores. Um seletor de camada máxima pode limitar consumo, mas a ampliação já atende ao objetivo de solicitar mais pixels. A interface mantém a qualidade automática. [RemoteTrackPublication](https://docs.livekit.io/reference/client-sdk-js/classes/RemoteTrackPublication.html) · [Inscrição e Adaptive Stream](https://docs.livekit.io/transport/media/subscribe/)

## Medição

As amostras do painel vêm de `getRTCStatsReport()`. FPS e bitrate vêm de diferenças entre contadores da mesma entrada RTP. A dimensão codificada corresponde à maior camada que produziu quadros na janela. Uma imagem estática pode produzir zero novos quadros e conservar as últimas dimensões. A captura usa a entrada `media-source` para medir FPS, quando o navegador a expõe. O FPS configurado em `getSettings()` é exibido separadamente. Os quadros descartados e as perdas são contadores do navegador. O tempo médio de processamento por quadro e o RTT são exibidos quando disponíveis. A medição RTP de vídeo exclui voz e o custo adicional do transporte.

A referência histórica de Alta nitidez registrou captura e codificação em 2560 × 1440, com captura configurada em 15 FPS. No receptor, duas janelas locais registraram 1280 × 720, aproximadamente 12–13 FPS e 581–665 kbps. Na execução da main em `454f5bb`, a mesma configuração de captura entregou 1280 × 720, 16 FPS e 680 kbps na janela curta, com VP8 e 17 testes de integração aprovados. A tentativa de repetir a referência antes das mudanças encontrou o LiveKit indisponível no Windows. O Docker não estava acessível e o Controle de Aplicativo bloqueou o binário oficial do LiveKit, mesmo com o SHA-256 conferido. A suíte local confirmou 60,9 FPS em uma janela de 3 s na prévia direta do canvas Full HD sintético. Essa medição cobre a fonte antes da transmissão. [Validação da main](https://github.com/DevTiagold/se-connect/actions/runs/48123485546)

### Primeira execução da matriz no GitHub Actions

O receptor usou janela de 1920 × 1080, DPR 1 e área de vídeo de 1150 × 647 px CSS na vista convencional ou 1886 × 958 px CSS em tela cheia. Cada célula de recepção traz resolução, média de FPS com faixa entre janelas e média de bitrate, sem sobrecarga de transporte. A captura na tabela é o FPS medido pelo relatório da origem WebRTC. A coluna de codificação seleciona a maior camada que produziu quadros em cada janela.

| Perfil | FPS captura convencional / tela cheia | Codificação convencional / tela cheia | Recepção convencional | Recepção tela cheia |
| --- | --- | --- | --- | --- |
| Econômico | 30,0 / 30,0 | 720p a 30,1 / 720p a 30,0 FPS | 720p a 30,0 FPS (29,9–30,2), 2,55 Mbit/s | 720p a 29,9 FPS (29,9–30,0), 2,50 Mbit/s |
| Equilibrado | 26,0 / 30,0 | 720p–1080p a 18,5 / 1080p a 30,1 FPS | 720p a 23,8 FPS (23,1–24,3), 1,60 Mbit/s | 1080p a 29,9 FPS (29,7–30,1), 4,80 Mbit/s |
| Alta fluidez | 37,4 / 60,0 | 720p a 30,0 / 1080p a 52,4 FPS | 720p a 30,1 FPS (29,9–30,3), 2,05 Mbit/s | 1080p a 52,6 FPS (52,2–53,0), 3,10 Mbit/s |
| Alta nitidez | 26,7 / 30,0 | 720p–1440p a 22,1 / 1440p a 29,9 FPS | 720p a 24,0 FPS (23,9–24,1), 2,25 Mbit/s | 1440p a 29,9 FPS (29,9–29,9), 3,37 Mbit/s |
| Ultra HD | 25,9 / 24,0 | 1080p–2160p a 18,8 / 1080p a 24,0 FPS | 1080p a 24,4 FPS (24,0–25,0), 3,63 Mbit/s | 1080p a 23,9 FPS (23,8–23,9), 3,88 Mbit/s |

O segundo espectador de Alta fluidez manteve 720p a cerca de 30 FPS quando o primeiro ampliou para 1080p. Em Alta nitidez, a execução passou de 720p na vista convencional para 1440p em tela cheia. Ultra HD codificou 2160p em uma janela, com o primeiro espectador limitado à camada de 1080p. O canvas desta matriz inclui mais movimento do que o da referência histórica, o que também afeta o bitrate. A emulação via CDP produziu RTT de até 7 ms, perdas reportadas de zero e bitrate acima do teto solicitado durante a fase de restrição. A combinação indicou a necessidade de aplicar o limite à interface de mídia do contêiner. [Primeira execução com os cinco perfis](https://github.com/DevTiagold/se-connect/actions/runs/48126240752)

### Repetição com tetos explícitos, DPR 2 e NetEm

| Perfil | FPS captura convencional / tela cheia | Codificação convencional / tela cheia | Recepção convencional | Recepção tela cheia |
| --- | --- | --- | --- | --- |
| Econômico | 30,1 / 29,9 | 720p a 29,9 / 720p a 29,9 FPS | 720p a 30,1 FPS (29,8–30,6), 2,49 Mbit/s | 720p a 29,9 FPS (29,5–30,3), 2,51 Mbit/s |
| Equilibrado | 26,3 / 30,0 | 720p–1080p a 18,0 / 1080p a 29,2 FPS | 720p a 23,9 FPS (23,8–24,1), 1,54 Mbit/s | 1080p a 29,3 FPS (28,4–29,9), 4,58 Mbit/s |
| Alta fluidez | 36,3 / 58,7 | 720p a 30,0 / 1080p a 33,4 FPS | 720p a 30,1 FPS (29,8–30,3), 1,88 Mbit/s | 1080p a 33,4 FPS (32,2–35,5), 2,22 Mbit/s |
| Alta nitidez | 26,3 / 30,1 | 720p–1440p a 19,1 / 1440p a 29,6 FPS | 720p a 24,0 FPS (23,9–24,2), 2,24 Mbit/s | 1440p a 29,5 FPS (28,9–30,2), 3,39 Mbit/s |
| Ultra HD | 26,5 / 29,9 | 1080p–2160p a 13,1 / 2160p a 4,9 FPS | 1080p a 21,2 FPS (17,2–23,4), 3,03 Mbit/s | 1080p–2160p a 11,0 FPS (5,6–20,3), 1,51 Mbit/s |

A fonte Full HD gerou cerca de 60 FPS nas duas execuções. Em Alta fluidez, a codificação de 1080p ficou abaixo da cadência capturada em ambas. A diferença entre 52,6 e 33,4 FPS recebidos mostra a variação entre execuções do CI. Em Alta nitidez com DPR 2, a área de 1150 × 647 px CSS recebeu 1440p a 29,7 FPS e 2,77 Mbit/s na vista convencional. Com DPR 1, a mesma área recebeu 720p. Ultra HD chegou ao receptor em tela cheia com área de 2526 × 1318 px CSS, alternando entre 1080p e 2160p. Equilibrado continua como padrão para uso geral. A fluidez em 4K exige homologação com hardware físico. [Execução com NetEm e janela maior](https://github.com/DevTiagold/se-connect/actions/runs/48127882223)

| Rede de saída do LiveKit | UDP encaminhados / descartados pelo NetEm | Recepção do espectador em tela cheia | Áudio RTP recebido por janela em cada sentido |
| --- | ---: | --- | --- |
| Livre, antes da restrição | — | 1080p, 33,4 FPS, 2,22 Mbit/s | 126–127 pacotes |
| 1,6 Mbit/s agregados, 60 ± 15 ms, 2% de perda configurada | 1.522 / 3.192 | Nenhum quadro decodificado nas janelas medidas | 47–80 no espectador, 93–108 no apresentador |
| 1,6 Mbit/s agregados, 140 ± 15 ms, 2% de perda configurada | 1.560 / 1.956 | Nenhum quadro decodificado nas janelas medidas. O segundo espectador decodificou uma amostra de 720p a 0,4 FPS. | 55–91 no espectador, 97–110 no apresentador |
| Depois de remover a restrição | — | 720p, 7,4 FPS, 0,87 Mbit/s durante a janela de recuperação | 125–126 pacotes |

Os descartes da fila incluem o excesso causado pelo teto agregado, além da perda configurada. O RTT ICE observado no emissor chegou a 332 ms durante a restrição. O áudio manteve progressão bilateral, com queda no número de pacotes. O vídeo retomou em camada inferior. A suíte mede transporte com frequências sintéticas. A inteligibilidade sob perda e a recuperação sustentada requerem escuta e janelas mais longas. [Integração LiveKit com contadores NetEm](https://github.com/DevTiagold/se-connect/actions/runs/48127882223/job/147695759346)

### Validação

| Suíte | Referência | Etapa 07.1 |
| --- | ---: | ---: |
| Unitária | 66 | 73 |
| Navegador, build de produção | 12 | 12 |
| Visual | 6 | 6 |
| Integração | 17 | 23 |
| Total | 101 | 114 |

Cobertura de linhas de 80,12% (referência de 78,22%), build de produção, lint e tipos aprovados. A auditoria npm retornou zero vulnerabilidades. A execução visual local reutilizou a instância Next.js na porta 3000, pois uma segunda instância no mesmo diretório encontrou o bloqueio de desenvolvimento. Os dois jobs do GitHub Actions passaram. A suíte de integração confirmou a exclusividade coordenada, a troca de apresentador após revogação, o áudio simultâneo, o isolamento e a liberação da captura. [Validação do código e da integração](https://github.com/DevTiagold/se-connect/actions/runs/48127882223)

### Reproduzir a matriz

1. Inicie o LiveKit com `npm.cmd run infra:up` e confira `npm.cmd run infra:status`.
2. Execute a matriz e o teste isolado de cadência com o Chromium instalado. O Playwright inicia uma instância de desenvolvimento na porta 3102. Encerre outra instância Next.js do mesmo diretório antes de rodar a suíte.

   ```powershell
   npm.cmd run test:integration -- tests/integration/screen-sharing.spec.ts
   ```

3. Procure por `Desempenho sintético` no log. Cada perfil roda com movimento em três intervalos de aproximadamente 2,5 s em cada modo de exibição. Depois, duas janelas observam o conteúdo estático. O canvas identificado como teste combina texto, planilha, desenho, rolagem, movimento, rotação e alterações rápidas. O log apresenta média, mínimo e máximo das janelas e dimensões por amostra. Acrescente `--reporter=html` ao comando para consultar os anexos JSON com camadas do emissor, tempos de processamento, perdas, descartes e os contadores do áudio. Ultra HD usa uma janela de 2560 × 1440 para permitir seleção acima da camada de 1080p durante a ampliação.
4. Alta fluidez adiciona um segundo espectador em janela menor. No CI Linux, o NetEm afeta somente a saída UDP de mídia do contêiner do LiveKit, com 1,6 Mbit/s agregados, 2% de perda e atraso de 60 ou 140 ms com variação de 15 ms. O teste registra pacotes encaminhados e descartados na fila e verifica progressão de RTP de áudio nos dois sentidos. Para reproduzir em um host Linux com Docker e `sudo` sem interação, use o PID do contêiner de testes. No Windows, a matriz roda sem essas fases de rede. [Referência do NetEm](https://www.man7.org/linux/man-pages/man8/tc-netem.8.html)

   ```bash
   export SE_CONNECT_TEST_LIVEKIT_PID="$(docker inspect --format '{{.State.Pid}}' "$(docker compose --env-file .env.local ps -q livekit)")"
   npm run test:integration -- tests/integration/screen-sharing.spec.ts
   ```

5. Para homologação com origem física, use a interface em `127.0.0.1:3000`. Escolha a tela em dois cliques. Teste monitor, janela e aba. Compare texto pequeno e rotação de modelos nos dois modos, com DPR e janelas diferentes. Use uma tela 4K ou outra origem que ofereça 2160p para avaliar Ultra HD. Faça uma conversa com outro participante em paralelo, verifique a troca de titular e confirme a liberação da captura ao parar ou sair.

A validação de áudio sintético cobre progressão de RTP. Percepção de fluidez, inteligibilidade e legibilidade, comportamento em redes físicas e suporte de outros navegadores permanecem em homologação. A [limitação de JWTs renovados no LiveKit self-hosted](EXCLUSIVE_SCREEN_SHARING.md#validação-e-limites) continua aplicável.
