# Desempenho e estabilidade

A Etapa 10 parte de `1420df5`, integração da Etapa 09 pelo [PR #10](https://github.com/DevTiagold/se-connect/pull/10). A referência tem 87 testes unitários, 30 de integração, 13 E2E e 6 visuais, totalizando 136, com 84,47% de cobertura de linhas. [CI da main após o merge](https://github.com/DevTiagold/se-connect/actions/runs/49300845863)

## Ambiente e método

- Windows 11, build 26300, AMD Ryzen 7 8745HS, 16 processadores lógicos e 31,3 GiB de RAM. Node.js 24.23.0, npm 11.21.3, Next.js 16.4.6, LiveKit Server 1.13.11 e Chromium 159.0.8154.6 do Playwright 1.65.1. A execução local usou o binário Windows do LiveKit, com a configuração local do projeto, sinalização em loopback e mídia pelo IPv4 do host. O CI usa o contêiner Linux do Compose.
- A carga usa páginas independentes no mesmo Chromium headless, um apresentador Econômico por sala, dois microfones sintéticos por sala e chat real. Cada espectador deve receber vídeo. Os testes aguardam a reprodução e verificam progressão de quadros VP8 e de pacotes Opus durante as janelas medidas. Todos os nomes, mensagens, sinais de áudio e conteúdos da tela são dados de teste. O sinal percorre o SDK e o LiveKit reais.
- A matriz curta mede cerca de 10 s com participantes conectados e sem mídia, seguidos de cerca de 10 s de mídia e chat. A série prolongada amostra a cada minuto. O áudio é verificado nos dois interlocutores de cada sala. A reconexão derruba somente a sinalização de um espectador e verifica as salas independentes. O encerramento verifica a remoção no LiveKit e o descarte dos elementos locais de mídia.
- O test runner mede a latência da API do início da requisição até o primeiro byte. A latência de criação ou entrada pela UI engloba navegação, preparação do formulário e detecção de `Conectado`. O intervalo de sinalização começa no evento de WebSocket do Chromium e termina na detecção de `Conectado`. A apresentação vai do primeiro clique até todos os espectadores iniciarem a reprodução. A latência do chat vai do Enter ao texto aparecer no receptor.
- CPU do Chromium vem do tempo acumulado dos seus processos em CDP, com 100% equivalente a um núcleo lógico ocupado. Memória do navegador é o heap JS usado, somado entre as páginas. A instrumentação de teste conserva referências para amostrar peers. As medições do Next.js e LiveKit vêm de `Get-Process`, por PID, com amostras a cada 2 s e memória residente em MiB. No Next em desenvolvimento, a amostra cobre o processo que escuta na porta 3102. O tempo de CPU de processos filhos de compilação fica fora desse total.
- O tráfego HTTP é observado em contagem de consultas `screen-status`. A carga RTP usa diferenças de bytes nos receptores e no vídeo dos emissores, sem contabilizar cabeçalhos, sinalização, retransmissões fora dos contadores ou tráfego de outros processos. As taxas representam payload observado pelos clientes.
- Para bundles, some os tamanhos dos arquivos JavaScript referenciados por `<script src>` no HTML inicial de cada rota. O tempo até o primeiro HTTP 200 inclui lançamento do processo e sondagem. As medições locais são amostras pontuais, sujeitas a compilação a frio, estado do navegador e carga do host.

## Mudanças verificáveis

- A pré-entrada adia a importação de `LiveMeeting` até a admissão. A inicial mantém os mesmos fluxos de criação, convite e entrada. O build continua sem rotas `/preview`.
- As consultas de apresentação e os eventos de tracks podem repetir o mesmo conteúdo. O controlador conserva o estado nessas situações, a lista de participantes só publica mudanças visíveis e o palco reaproveita a renderização quando recebe a mesma apresentação. A leitura de dimensões do elemento de vídeo ocorre somente para o espectador quando as métricas estão abertas.
- A primeira criação reaproveita a capacidade e o SID retornados por `CreateRoom`, economizando um `ListRooms`. A contagem administrativa de participantes, o limite de vagas e a validação de SID nas operações posteriores continuam ativos. O coordenador conserva as janelas efêmeras de sessões e reservas. O chat conserva o limite de histórico por aba e as rotinas de descarte existentes.
- Os cinco perfis, Opus, cancelamento de eco, redução de ruído, áudio redundante, simulcast, Adaptive Stream e Dynacast seguem ativos. No SDK 2.26.2, a voz usa prioridade de rede `high` e o vídeo usa `medium` na configuração existente. Os ensaios de mídia avaliam essa configuração com os tetos de bitrate vigentes.

## Inicialização e build de produção

| Medida pontual | `1420df5` | Etapa 10 |
| --- | ---: | ---: |
| JavaScript bruto inicial, `/` | 597.546 bytes | 597.546 bytes |
| JavaScript bruto inicial, `/sala/[roomId]` | 1.250.167 bytes | 609.219 bytes |
| Primeiro HTTP 200 do Next em produção | 804 ms | 642 ms |

A pré-entrada passou a referenciar 640.948 bytes a menos, uma redução de 51,3%. O código de mídia é carregado quando a sessão é admitida. A primeira implementação com `Suspense` elevou a média de entrada na UI para 1.204 ms no ensaio de duas salas, ante 638 ms na referência. A versão final carrega o componente sob demanda, mantém o aviso de conexão enquanto a importação é resolvida e registrou 665 ms. Os recursos estáticos da build final somaram 1.372.032 bytes. O LiveKit 1.13.11 respondeu em 655 ms na inicialização local monitorada, com sondagem a cada 100 ms. A chamada de lançamento do Chromium headless retornou em 433 ms no teste da instância de homologação.

## Comparativo local de duas salas

Duas salas de cinco participantes cada, quatro espectadores por apresentação, perfil Econômico. A referência e a versão final tiveram aproximadamente 10 s por fase. CPU usa um núcleo lógico como base de 100%. As médias do Next e do LiveKit usam as amostras de processo dentro de cada janela. Para o browser, o heap tem leitura no final da janela.

| Medida | Ocioso em `1420df5` | Ocioso na Etapa 10 | Ativo em `1420df5` | Ativo na Etapa 10 |
| --- | ---: | ---: | ---: | ---: |
| CPU Chromium | 25,0% | 19,0% | 296,1% | 282,7% |
| CPU Next.js | 12,1% | 10,6% | 11,5% | 11,5% |
| CPU LiveKit | 0,4% | 2,1% | 16,8% | 14,6% |
| Heap JS Chromium, MiB | 143,1 | 152,8 | 165,7 | 173,7 |
| Memória residente Next.js, MiB | 451,6 | 480,4 | 424,2 | 497,7 |
| Memória residente LiveKit, MiB | 127,0 | 120,5 | 138,1 | 136,2 |
| Consultas HTTP `screen-status` | 50 | 50 | 50 | 51 |
| Vídeo RTP enviado ao LiveKit, Mbit/s agregados | 0 | 0 | 6,09 | 5,98 |
| Áudio e vídeo RTP recebidos pelos clientes, Mbit/s agregados | 0 | 0 | 20,80 | 20,63 |

O Chromium consumiu menos CPU nas duas janelas, com heap maior no final das amostras. A memória residente do Next em desenvolvimento também foi maior. Compilação, coleta de lixo e processos concorrentes no host variam entre execuções. A redução de trabalho está demonstrada pela contagem de RPC na criação, pelas atualizações de estado descartadas e pelo tamanho inicial do JavaScript. Mais repetições são necessárias para atribuir causalidade às diferenças de CPU e memória.

A consulta experimental continua a cada 2 s por cliente conectado. Cada `screen-status` consulta a sala e os participantes no LiveKit e reconcilia a reserva a partir das respostas atuais. Isso explica a atividade do Next em uma sala aparentemente ociosa. O encerramento libera o registro ativo e mantém temporariamente o motivo do encerramento por uma janela de cinco minutos, com remoção na varredura periódica.

| Latência média local | `1420df5` | Etapa 10 |
| --- | ---: | ---: |
| API de criação, 2 amostras, com a primeira compilação | 92 ms | 69 ms |
| Criação pela UI até `Conectado`, 2 amostras | 2.309 ms | 2.103 ms |
| API de entrada, 8 amostras | 14 ms | 12 ms |
| Entrada pela UI até `Conectado`, 8 amostras | 638 ms | 665 ms |
| WebSocket do LiveKit até `Conectado`, na entrada, 8 amostras | 166 ms | 213 ms |
| Dois cliques de apresentação até todos os espectadores receberem, 2 amostras | 2.695 ms | 2.852 ms |
| Enter até mensagem visível no receptor, 2 amostras | 34 ms | 32 ms |
| Interrupção de sinalização até vídeo novamente em reprodução, 1 amostra | 2.577 ms | 2.680 ms |

O tempo de conexão observado inclui a frequência de observação do Playwright. A UI continuou operável por teclado e sem rolagem horizontal nos seis tamanhos dos testes de layout. A latência de chat mede a interação até o conteúdo aparecer no receptor sob áudio e apresentação.

## Concorrência e capacidade observada

| Reuniões e participantes | Matriz de referência | Etapa 10 | Saída RTP agregada dos receptores na Etapa 10 |
| --- | --- | --- | ---: |
| 1 × 2 | Aprovado | Aprovado, 1 espectador | 2,45 Mbit/s |
| 1 × 5 | Aprovado | Aprovado, 4 espectadores | 10,39 Mbit/s |
| 1 × 10 | Entraram 10, com falha de vídeo para pelo menos um espectador em 20 s em duas execuções | Entraram 10, com falha de vídeo para pelo menos um espectador em 20 s | — |
| 2 × 5 | Aprovado | Aprovado, 8 espectadores | 20,57 Mbit/s |
| 3 × 5 | Aprovado | Aprovado, 12 espectadores | 31,27 Mbit/s |

O cenário mais amplo aprovado na janela curta usou 15 participantes e 12 espectadores em três reuniões Econômico simultâneas. Cada reunião usou dois microfones sintéticos, chat, entrada, saída e encerramento. A reconexão de um espectador preservou as outras salas. A CPU agregada do Chromium chegou a 432% de um núcleo lógico na janela ativa de 10 s de três salas, com 9,10 Mbit/s de vídeo de entrada observado nos publicadores.

No cenário de uma sala com dez participantes, a lista do anfitrião chegou a dez. O espectador diagnosticado estava com a página visível e elemento de vídeo associado, mas `readyState` igual a zero. O relatório dele continha RTP Opus e nenhum fluxo RTP de vídeo enquanto a apresentação estava ativa. A origem da falha de entrega permanece em investigação. Dez participantes com todos recebendo vídeo em uma única sala ainda precisam ser demonstrados.

## Ensaio prolongado

Duas salas de cinco participantes, cada uma com um apresentador Econômico, quatro espectadores e dois interlocutores. Foram 900,14 s de mídia ativa em 15 janelas, além da admissão, da reconexão do espectador e do encerramento. As duas salas trocaram 30 mensagens sintéticas, recebidas com 52 ms de média entre Enter e exibição. Nas janelas, o vídeo VP8 progrediu nos oito espectadores entre 29,8 e 30,0 FPS, e cada interlocutor recebeu cerca de 50 pacotes Opus por segundo. O vídeo enviado somou 5,99 Mbit/s e os receptores receberam 20,58 Mbit/s de mídia agregada em média.

| Componente | CPU média com mídia | Memória durante as janelas |
| --- | ---: | --- |
| Chromium | 309,9% de um núcleo lógico | Heap JS somado de 127,5 a 172,3 MiB, com 137,1 MiB no fim da mídia |
| Next.js | 11,5% de um núcleo lógico | Residente de 346,5 a 506,6 MiB, média de 404,7 MiB |
| LiveKit | 20,2% de um núcleo lógico | Residente de 137,7 a 146,8 MiB, média de 144,2 MiB |

O LiveKit confirmou a remoção das duas salas. A interface retirou os elementos de áudio e vídeo. A sondagem após o encerramento registrou zero fluxos RTP ativos e zero novas consultas de apresentação em 3,09 s. O heap JS somado ficou em 131,0 MiB nessa sondagem. Os testes unitários também verificam a remoção de listeners de mídia e conexão na desmontagem. O ensaio cobre o comportamento nesses 15 minutos e os processos permaneceram sujeitos à coleta de lixo e à retenção de memória do runtime.

## Áudio e compartilhamento na rede local

A tabela usa a média de três janelas de 2,5 s de vídeo em movimento, no primeiro espectador. A coluna de processamento usa tela cheia na Etapa 10, com média aritmética das amostras por camada ativa na codificação e da trilha recebida na decodificação. O RTT e as perdas do transporte variam com a rede de teste.

| Perfil | Convencional em `1420df5` | Convencional na Etapa 10 | Tela cheia em `1420df5` | Tela cheia na Etapa 10 | Codificação / decodificação, ms por quadro |
| --- | --- | --- | --- | --- | ---: |
| Econômico | 720p · 30,1 FPS · 2,49 Mbit/s | 720p · 30,1 FPS · 2,56 Mbit/s | 720p · 30,0 FPS · 2,48 Mbit/s | 720p · 30,0 FPS · 2,48 Mbit/s | 2,69 / 1,82 |
| Equilibrado | 720p · 24,0 FPS · 1,58 Mbit/s | 720p · 23,7 FPS · 1,52 Mbit/s | 1080p · 30,0 FPS · 4,74 Mbit/s | 1080p · 30,0 FPS · 4,71 Mbit/s | 6,47 / 3,99 |
| Alta fluidez | 720p · 30,1 FPS · 2,47 Mbit/s | 720p · 30,1 FPS · 2,10 Mbit/s | 1080p · 59,4 FPS · 6,79 Mbit/s | 1080p · 60,3 FPS · 4,90 Mbit/s | 5,59 / 3,68 |
| Alta nitidez | 720p · 23,9 FPS · 2,23 Mbit/s | 720p · 24,0 FPS · 2,19 Mbit/s | 1440p · 30,0 FPS · 3,53 Mbit/s | 1440p · 30,0 FPS · 3,08 Mbit/s | 6,20 / 5,83 |
| Ultra HD | 1080p · 23,7 FPS · 3,56 Mbit/s | 1080p · 23,6 FPS · 3,47 Mbit/s | 1080p–2160p · 9,4 FPS · 1,53 Mbit/s | 2160p · 11,1 FPS · 1,13 Mbit/s | 12,02 / 11,88 |

O contador do receptor registrou zero quadros descartados nas amostras de movimento da Etapa 10. O UHD chegou a 2160p em tela cheia, com cadência de 6,8–14,3 FPS. A camada codificada de 2160p também ficou abaixo da meta, entre 7,2 e 14,3 FPS. O código do SDK reportou `none` como limitação nessas janelas, portanto a origem exata do limite de cadência permanece em investigação. O perfil Alta nitidez variou de 720p em DPR 1 para 1440p em DPR 2, e a publicação expôs as duas camadas de simulcast esperadas. O Opus progrediu nos dois sentidos enquanto o vídeo estava ativo, com 125–128 pacotes por janela de 2,5 s nas amostras de movimento. O teste mede transporte de voz sintética e requer escuta humana para avaliar inteligibilidade.

## Como reproduzir

Inicie o LiveKit e instale o Chromium conforme o [guia local](EXECUCAO_LOCAL.md). Pare a instância de desenvolvimento antes de iniciar as suítes. No PowerShell, rode a matriz de carga e escolha a duração da execução prolongada.

```powershell
$env:SE_CONNECT_PERF = '1'
npm.cmd run test:integration -- --grep 'Carga sintética' --output artifacts/performance/carga
$env:SE_CONNECT_PERF_MINUTES = '15'
npm.cmd run test:integration -- --grep 'Carga sintética' --output artifacts/performance/estabilidade
Remove-Item Env:SE_CONNECT_PERF,Env:SE_CONNECT_PERF_MINUTES
npm.cmd run test:integration -- --grep 'Desempenho sintético' --output artifacts/performance/perfis
```

Use `30` ou `60` para sessões mais longas. A carga é opcional e conserva o conjunto padrão de testes de integração. Os relatórios `meeting-load.json` e `streaming-*.json` ficam no diretório de saída escolhido. Em CI Linux, a matriz de perfis usa `SE_CONNECT_TEST_LIVEKIT_PID` para aplicar NetEm exclusivamente à saída UDP do contêiner LiveKit. [Metodologia dos perfis](STREAMING_PERFORMANCE.md)

## Recuperação após congestionamento

A referência de `1420df5` ficou sem quadros decodificados no espectador principal nas duas fases de restrição NetEm. Nas duas janelas de 2,5 s após liberar a rede, o espectador recebeu 720p a 7,4–10,8 FPS e 124–128 pacotes de áudio por janela. A matriz atual registra cerca de 60 segundos de evolução, com os primeiros 10 s em janelas de 1 s e os 50 s seguintes em janelas de 5 s. O primeiro intervalo com quadros delimita a retomada, e as janelas seguintes mostram se a resolução e os FPS anteriores se sustentaram. [Integração de referência em `1420df5`](https://github.com/DevTiagold/se-connect/actions/runs/49300845863/job/151692420921)

| Fase do ensaio Alta fluidez em CI | Vídeo no espectador principal | Áudio RTP por interlocutor |
| --- | --- | --- |
| Antes da restrição, tela cheia | 1080p, 48,1–52,8 FPS, média de 7,37 Mbit/s | 125–126 pacotes por janela de 2,5 s |
| 60 ± 15 ms, 1,6 Mbit/s agregados, 2% de perda configurada | Zero quadros nas duas janelas | 59–75 no apresentador e 94–115 no espectador |
| 140 ± 15 ms, mesma banda e perda | Um quadro de 720p em uma janela de 2,5 s | 68–84 no apresentador e 110–118 no espectador |
| Até 10,1 s após liberar | 720p a 4,8 FPS até 1,02 s, depois 6,9–7,9 FPS | 50–52 por janela de cerca de 1 s |
| De 10,1 a 40,2 s | 720p, 7,4–7,6 FPS na maior parte do período e 12,8 FPS no último intervalo | 249–252 por janela de cerca de 5 s |
| De 40,2 a 60,3 s | 1080p observado até 45,2 s. Janelas de 18,0, 14,4, 24,5 e 39,6 FPS. | 250–251 por janela de cerca de 5 s |

O NetEm encaminhou e descartou, respectivamente, 1.547 e 4.057 pacotes UDP na primeira restrição, e 1.624 e 1.734 na segunda. O áudio permaneceu mensurável nos dois sentidos e retomou a cadência anterior após a liberação. O vídeo recuperou 1080p, com 39,6 FPS no último intervalo de 5 s, abaixo da faixa de 48,1–52,8 FPS medida antes de limitar a rede. A referência anterior observou apenas os primeiros 5 s. A janela nova evidencia a progressão até 60,3 s, com granularidade diferente para a primeira retomada. [Execução com NetEm](https://github.com/DevTiagold/se-connect/actions/runs/49542936610/job/152536632068)

## Projeções para VPS

Os cenários usam um nó LiveKit e um processo coordenador Next.js. Os valores são pontos de partida para um ensaio em Linux. A banda usa os tetos de vídeo por perfil e uma margem para voz, sinalização e sobrecarga. A transferência calcula apenas o vídeo de saída em GB decimais, com `Mbit/s × horas × 0,45`. Somar a entrada quando o provedor também a contabilizar. Em simulcast, a entrada pode somar as camadas simultâneas. A saída multiplica a camada entregue por espectador e soma as reuniões ativas.

| Cenário | Carga usada para dimensionar | vCPU / RAM / SSD para ensaio | Banda sugerida | Transferência mensal de saída, com as horas indicadas |
| --- | --- | --- | --- | --- |
| Inicial | 1 sala, 2 espectadores Equilibrado, 20 h/mês | 2 vCPU / 4 GiB / 25 GB | 20 Mbit/s | 90 GB |
| Intermediário | 2 salas, 4 espectadores por sala Equilibrado, 40 h/mês por sala | 4 vCPU / 8 GiB / 40 GB | 60 Mbit/s | 720 GB |
| Expansão | 3 salas, 4 espectadores por sala Alta nitidez, 60 h/mês por sala | 8 vCPU / 16 GiB / 60 GB | 150 Mbit/s | 2.592 GB |

Os tetos por espectador são 2,5 / 5 / 8 / 8 / 12 Mbit/s para Econômico, Equilibrado, Alta fluidez, Alta nitidez e Ultra HD. Somando as camadas do apresentador, os tetos de vídeo são 3,15 / 6,8 / 11 / 10,5 / 16 Mbit/s. O armazenamento considera SO, imagens e rotação de logs. As reuniões usam estado efêmero e a mídia fica em trânsito. A faixa de CPU/RAM reserva recursos para o sistema e variação de carga, tendo como referência os processos medidos localmente. Os cenários com Alta nitidez simultânea e as faixas de VPS precisam de validação no hardware e na rede de destino. [Perfis e seus limites](STREAMING_PERFORMANCE.md)

Como referência de escala, os receptores nas duas salas Econômico somaram 20,63 Mbit/s de payload observado. Manter essa taxa por 40 h projetaria cerca de 371 GB de saída antes da sobrecarga de transporte. A combinação Equilibrado do cenário intermediário reserva banda para as oito camadas de até 5 Mbit/s. No comparativo pareado, os residentes do Next e do LiveKit somaram em média 634 MiB com mídia ativa e o LiveKit usou aproximadamente 0,15 CPU lógica. O navegador rodou na mesma máquina para o ensaio, com codificadores, decodificadores e páginas fora da carga de processo da VPS.

## Validação técnica

| Categoria | Referência da Etapa 09 | Etapa 10, execução local |
| --- | ---: | ---: |
| Unitários e componentes | 87 | 88 |
| Integração padrão | 30 | 30 |
| E2E de produção | 13 | 13 |
| Visuais | 6 | 6 |
| Total das suítes padrão | 136 | 137 |
| Cobertura de linhas | 84,47% | 84,68% |
| Cobertura de instruções / ramificações / funções | 80,43% / 74,58% / 78,77% | 80,61% / 74,98% / 78,86% |

`npm ci --no-audit`, instalação do Chromium, lint, typecheck e build concluídos. O E2E confirmou a exclusão das rotas `/preview` e do endpoint de emissão de tokens de prévia no build de produção. As suítes visuais exercitaram três telas em seis larguras. O SDK registrou avisos ao fechar peers e durante interrupções provocadas nos cenários de reconexão. O `typecheck` rejeitou inicialmente a tipagem de uma asserção de teste e passou após a correção.

Os dois jobs do workflow da branch passaram no commit `bca770b`, incluindo integração com o Compose e NetEm no Linux. O workflow mantém os cenários padrão e instala dependências com a auditoria implícita do npm desativada para esta etapa. [GitHub Actions da Etapa 10](https://github.com/DevTiagold/se-connect/actions/runs/49542936610)

Para homologação, a instância de desenvolvimento respondeu em [127.0.0.1:3000](http://127.0.0.1:3000). O teste local verificou criação e entrada com dois contextos Chromium, presença, cinco perfis, chat e encerramento de uma sala de teste. Os relatórios brutos locais estão em `artifacts/stage10/`. O Docker CLI estava indisponível no Windows durante o ensaio. Por isso, a instância local usa o binário nativo LiveKit com o IPv4 atual indicado no lançamento. O Compose foi exercitado no CI.

## Limites e homologação pendente

- Repetir o teste de dez clientes com vídeo em uma única sala em hosts e redes independentes. A latência local contém o custo do Chromium no mesmo host que serve o Next.js e o LiveKit.
- Verificar inteligibilidade, microfones físicos, troca entre Wi-Fi e rede móvel, leitores de tela e navegadores móveis. O controle de apresentação continua experimental no desenvolvimento local, com a garantia sob JWT renovado ainda pendente para produção.
- Homologar fluidez em 4K, recuperação até a cadência anterior sob diferentes restrições e a capacidade dos perfis acima de Econômico em salas concorrentes.
- Repetir séries de 30 e 60 minutos e validar projeções de CPU, RAM e transferência em Linux com clientes distribuídos e o nível de carga planejado.
