# Compartilhamento de tela

A Etapa 06, experimental para desenvolvimento local, foi integrada à main pelo PR #5 em `dab7729`. A Etapa 07 integrou [reserva e autorização por sala](EXCLUSIVE_SCREEN_SHARING.md) no PR #6 em `454f5bb`. A Etapa 07.1 atualiza os perfis de transmissão e a medição.

## Captura, publicação e recepção

Selecione **Qualidade da tela**, clique em **Compartilhar tela** para reservar a apresentação e depois em **Selecionar tela** para escolher uma origem no seletor nativo. O navegador e o sistema determinam a disponibilidade de monitor, janela e aba. O SDK chama `getDisplayMedia` a partir do segundo clique, com áudio de sistema desligado. O cancelamento libera a reserva. [Compartilhamento de tela no LiveKit](https://docs.livekit.io/transport/media/screenshare/) · [Opções de captura do SDK 2.26.2](https://docs.livekit.io/reference/client-sdk-js/interfaces/ScreenShareCaptureOptions.html) · [Especificação Screen Capture](https://www.w3.org/TR/screen-capture/).

O servidor concede publicação da fonte `screen_share` à conexão que detém a reserva, somente quando o Next.js roda em desenvolvimento e os endpoints administrativo e de sinalização do LiveKit usam loopback. O JWT de ingresso da aplicação concede microfone. Vídeo de webcam e áudio de tela ficam fora da concessão. A apresentação e a voz usam a mesma conexão LiveKit.

O cliente se inscreve na apresentação indicada pelo backend e continua recebendo o microfone dos demais participantes. Enquanto a sala estiver ocupada, o controle informa o nome do titular e bloqueia nova solicitação na interface. O backend também rejeita novos pedidos. Os limites da garantia no LiveKit self-hosted estão descritos no [controle de apresentação](EXCLUSIVE_SCREEN_SHARING.md).

## Qualidade e adaptação

O seletor aplica o perfil na próxima captura. As dimensões e os FPS são tetos solicitados. O navegador pode entregar uma origem menor ou outro enquadramento, conforme o monitor, a janela, a aba e o suporte da plataforma. O cliente usa o vídeo da origem sem ampliar artificialmente sua resolução.

| Perfil | Dimensões solicitadas | FPS | Teto da camada principal | Referência para camada inferior |
| --- | --- | ---: | ---: | --- |
| Econômico | 1280 × 720 | 30 | 2,5 Mbit/s | 640 × 360, 15 FPS e 0,65 Mbit/s |
| Equilibrado, padrão | 1920 × 1080 | 30 | 5 Mbit/s | 1280 × 720, 24 FPS e 1,8 Mbit/s |
| Alta fluidez | 1920 × 1080 | 60 | 8 Mbit/s | 1280 × 720, 30 FPS e 3 Mbit/s |
| Alta nitidez | 2560 × 1440 | 30 | 8 Mbit/s | 1280 × 720, 24 FPS e 2,5 Mbit/s |
| Ultra HD | 3840 × 2160 | 30 | 12 Mbit/s | 1920 × 1080, 24 FPS e 4 Mbit/s |

Os tetos de bitrate são parâmetros iniciais. Alta fluidez solicita prioridade de cadência. Alta nitidez e Ultra HD priorizam a resolução. Econômico e Equilibrado usam degradação balanceada. Se uma origem ou perfil falhar, selecione **Econômico** ou outra origem e reinicie a captura.

O vídeo usa VP8 e simulcast. Adaptive Stream usa as dimensões do elemento e a densidade de pixels do dispositivo para solicitar uma camada. Dynacast reduz o trabalho nas camadas sem assinantes. A camada inferior efetiva é dimensionada a partir da resolução e proporção da captura. O codec da voz permanece Opus. [Opções do SDK 2.26.2](https://docs.livekit.io/reference/client-sdk-js/interfaces/TrackPublishOptions.html) · [Inscrição e Adaptive Stream](https://docs.livekit.io/transport/media/subscribe/).

O painel recolhível **Métricas da apresentação** funciona na vista normal e em tela cheia. O emissor vê o teto solicitado, a captura e a maior camada ativa codificada. O receptor vê vídeo decodificado, dimensões do elemento, janela e DPR. A disponibilidade de FPS da captura, perdas, descartes, tempo por quadro, limitação e RTT depende dos relatórios do navegador. O bitrate do emissor soma as camadas medidas. O receptor mede seu próprio RTP. Nenhum quadro ou amostra é armazenado pela aplicação.

## Exibição, tela cheia e ciclo de vida

A apresentação ocupa a área central e usa `object-fit: contain` para preservar a proporção. O nome e a indicação de apresentação acompanham a publicação. O painel de participantes pode ser recolhido, e o chat visual continua disponível. O botão **Tela cheia** usa a API do navegador. **Sair da tela cheia** ou Esc devolve a vista normal. Quando a API é indisponível ou recusa a solicitação, a aplicação amplia a apresentação dentro da página.

Use **Parar compartilhamento** ou o controle do navegador para liberar a origem. A captura também é interrompida ao sair, encerrar a sala, atualizar a página ou desmontar a interface. Uma tentativa de reconexão completa interrompe o compartilhamento local. Uma nova captura requer novo clique.

Use Chrome ou Edge para a primeira homologação. Firefox, Safari e dispositivos móveis exigem validação própria de captura, seletor, resolução e tela cheia. A captura requer contexto seguro. O loopback local é a configuração desta etapa. Uma implantação por endereço externo exigiria HTTPS e WSS, além dos requisitos de publicação exclusiva e operação previstos no roteiro.

## Validação

A integração usa Chromium e LiveKit real no Docker. A entrada do seletor é substituída por um canvas explicitamente sintético. A suíte verifica a publicação administrativa, vídeo recebido e decodificado, dimensões RTP, VP8, áudio simultâneo, tela cheia, isolamento, saída e encerramento. A matriz de desempenho e os resultados ficam no [relatório da Etapa 07.1](STREAMING_PERFORMANCE.md).

Para homologar manualmente, compartilhe um documento com texto pequeno, uma planilha, código ou um desenho técnico em monitor, janela e aba. Compare a nitidez no painel e em tela cheia, e observe as métricas com redes e monitores diferentes. Confirme voz nos dois sentidos e pare a tela pelo controle nativo e pelo botão do Se Connect. Teste as transições de saída, atualização e reconexão. As medições sintéticas cobrem transporte e comportamento observável. A legibilidade percebida, o desempenho em 4K e os demais navegadores ainda precisam de validação com pessoas e dispositivos reais.
